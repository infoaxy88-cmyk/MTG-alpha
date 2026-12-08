import { getEffectiveStats } from "./CombatStats.js";
const VALID_ZONES = new Set([
  "library", "hand", "battlefield", "graveyard", "exile"
]);

export class ZoneManager {
  constructor(gameState, cardDatabase) {
    this.state = gameState;
    this.cardDatabase = cardDatabase;
  }

  createInstance(cardId, ownerId, zone = "library") {
    const definition = this.cardDatabase.getById(cardId);
    const owner = this.state.getPlayer(ownerId);
    if (!definition) throw new Error(`Carta sconosciuta: ${cardId}`);
    if (!owner) throw new Error(`Proprietario sconosciuto: ${ownerId}`);
    this.#assertZone(zone);

    const instanceId = `card-${this.state.nextInstanceNumber++}`;
    this.state.cards[instanceId] = {
      instanceId,
      cardId,
      ownerId,
      controllerId: ownerId,
      zone,
      tapped: false,
      markedDamage: 0,
      regenerationShields: 0,
      regenerationShieldExpirations: [],
      counters: {},
      modifiers: [],
      enteredBattlefieldTurn: null,
      summoningSick: false,
      attachedToInstanceId: null
    };
    owner.zones[zone].push(instanceId);
    return this.state.cards[instanceId];
  }

  move(instanceId, destination, options = {}) {
    const result = this.#moveCore(instanceId, destination, options);
    const instance = this.state.cards[instanceId];
    // Tokens and spell copies cease to exist when they leave the battlefield / finish resolving.
    if (instance?.ephemeral && destination !== "battlefield" && destination !== "hand") {
      const owner = this.state.getPlayer(instance.ownerId);
      if (owner?.zones[destination]) owner.zones[destination] = owner.zones[destination].filter(id => id !== instanceId);
      delete this.state.cards[instanceId];
    }
    return result;
  }

  #moveCore(instanceId, destination, { controllerId } = {}) {
    this.#assertZone(destination);
    const instance = this.state.cards[instanceId];
    if (!instance) throw new Error(`Istanza sconosciuta: ${instanceId}`);

    if (controllerId !== undefined && !this.state.getPlayer(controllerId)) {
      throw new Error(`Controllore sconosciuto: ${controllerId}`);
    }

    const sourceZoneName = instance.zone;
    const priorController = instance.controllerId;
    if (sourceZoneName === "battlefield" && destination === "graveyard") { // Creature Bond (LEA-055)
      const bonds = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-055" && c.attachedToInstanceId === instanceId);
      const stats = bonds.length ? getEffectiveStats(instance, this.cardDatabase.getById(instance.cardId), { state: this.state, cardDatabase: this.cardDatabase }) : null;
      const victim = this.state.getPlayer(priorController);
      if (stats && victim && this.state.status === "in_progress") {
        victim.life -= bonds.length * Math.max(0, stats.toughness);
        this.state.addLog({ type: "creature_bond_damage", playerId: victim.id, amount: bonds.length * Math.max(0, stats.toughness), remainingLife: victim.life });
        if (victim.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(victim.id)?.id ?? null; }
      }
    }
    // Static modifiers granted by an Aura exist only while that Aura remains
    // attached on the battlefield. Remove the exact source modifier before
    // clearing the Aura's attachment metadata.
    let animatedToDestroy = null;
    if (sourceZoneName === "battlefield" && destination !== "battlefield" && instance.attachedToInstanceId) {
      const enchanted = this.state.cards[instance.attachedToInstanceId];
      // Control Magic / Steal Artifact: control returns to the owner when the Aura leaves.
      if (instance.controlAura && enchanted?.zone === "battlefield") enchanted.controllerId = enchanted.ownerId;
      // Animate Dead: the animated creature is destroyed when the Aura leaves play.
      if (instance.animateDead && enchanted?.zone === "battlefield") animatedToDestroy = enchanted.instanceId;
      if (enchanted?.zone === "battlefield" && Array.isArray(enchanted.modifiers)) {
        const before = enchanted.modifiers.length;
        enchanted.modifiers = enchanted.modifiers.filter(modifier => modifier.sourceAuraInstanceId !== instanceId);
        const removed = before - enchanted.modifiers.length;
        if (removed > 0) this.state.addLog({ type: "aura_modifier_removed", auraInstanceId: instanceId,
          targetInstanceId: enchanted.instanceId, count: removed });
      }
    }
    const sourceOwner = this.state.getPlayer(instance.ownerId);
    const sourceZone = sourceOwner?.zones[sourceZoneName];
    if (!sourceZone) throw new Error("Zona sorgente incoerente nello stato.");
    const index = sourceZone.indexOf(instanceId);
    if (index === -1) throw new Error("Istanza non presente nella zona dichiarata.");

    sourceZone.splice(index, 1);
    sourceOwner.zones[destination].push(instanceId);

    instance.zone = destination;
    if (controllerId !== undefined) {
      instance.controllerId = controllerId;
    } else if (destination !== "battlefield") {
      instance.controllerId = instance.ownerId;
    }

    if (destination !== "battlefield") {
      if (instance.originalCardId) { instance.cardId = instance.originalCardId; instance.originalCardId = null; } // Clone stops being a copy
      instance.attachedToInstanceId = null;
      instance.tapped = false;
      instance.markedDamage = 0;
      instance.regenerationShields = 0;
      instance.regenerationShieldExpirations = [];
      instance.counters = {};
      instance.modifiers = [];
      instance.enteredBattlefieldTurn = null;
      instance.summoningSick = false;
    } else {
      instance.enteredBattlefieldTurn = this.state.turn.number;
      const definition = this.cardDatabase.getById(instance.cardId);
      instance.summoningSick = /\bCreature\b/i.test(definition?.type ?? "");
    }

    this.state.addLog({
      type: "zone_change",
      instanceId,
      from: sourceZoneName,
      to: destination
    });
    // State-based Aura cleanup: an Aura whose enchanted permanent leaves
    // the battlefield is put into its owner's graveyard.
    if (sourceZoneName === "battlefield" && destination !== "battlefield") {
      const attachedAuras = Object.values(this.state.cards).filter(candidate =>
        candidate.instanceId !== instanceId && candidate.zone === "battlefield" && candidate.attachedToInstanceId === instanceId);
      for (const aura of attachedAuras) this.move(aura.instanceId, "graveyard");
    }
    if (sourceZoneName === "battlefield" && destination === "graveyard") {
      const definition = this.cardDatabase.getById(instance.cardId);
      if (/\bCreature\b/i.test(definition?.type ?? "")) {
        if (this.state.creatureDeathsThisTurn?.turn !== this.state.turn.number) this.state.creatureDeathsThisTurn = { turn: this.state.turn.number, count: 0 };
        this.state.creatureDeathsThisTurn.count += 1;
      }
      if (instance.cardId === "LEA-031") { // Personal Incarnation: controller loses half of the remaining life, rounded up
        const owner = this.state.getPlayer(instance.controllerId ?? instance.ownerId);
        if (owner) { const loss = Math.ceil(Math.max(0, owner.life) / 2); owner.life -= loss; this.state.addLog({ type: "personal_incarnation_life_loss", playerId: owner.id, amount: loss });
          if (owner.life <= 0 && this.state.status === "in_progress") { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(owner.id).id; } }
      }
      if (/\bCreature\b/i.test(definition?.type ?? "")) { // Soul Net (LEA-270): pays {1} from the pool if available
        for (const net of Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-270")) {
          const owner = this.state.getPlayer(net.controllerId);
          const color = Object.keys(owner.manaPool).find(k => owner.manaPool[k] > 0);
          if (color) { owner.manaPool[color] -= 1; owner.life += 1; this.state.addLog({ type: "soul_net_life", playerId: owner.id, amount: 1 }); }
        }
      }
      if (/\bLand\b/i.test(definition?.type ?? "")) { // Dingus Egg (LEA-241): 2 damage per land lost
        const eggs = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-241").length;
        const victim = this.state.getPlayer(priorController);
        if (eggs && victim && this.state.status === "in_progress") {
          victim.life -= 2 * eggs;
          this.state.addLog({ type: "dingus_egg_damage", playerId: victim.id, amount: 2 * eggs, remainingLife: victim.life });
          if (victim.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(victim.id)?.id ?? null; }
        }
      }
    }
    if (animatedToDestroy && this.state.cards[animatedToDestroy]?.zone === "battlefield") this.move(animatedToDestroy, "graveyard");
    return instance;
  }

  getInstances(playerId, zone) {
    const player = this.state.getPlayer(playerId);
    if (!player) throw new Error(`Giocatore sconosciuto: ${playerId}`);
    this.#assertZone(zone);
    return player.zones[zone].map(id => this.state.cards[id]);
  }

  #assertZone(zone) {
    if (!VALID_ZONES.has(zone)) throw new Error(`Zona non supportata: ${zone}`);
  }
}