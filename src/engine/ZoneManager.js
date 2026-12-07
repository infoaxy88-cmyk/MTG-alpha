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

  move(instanceId, destination, { controllerId } = {}) {
    this.#assertZone(destination);
    const instance = this.state.cards[instanceId];
    if (!instance) throw new Error(`Istanza sconosciuta: ${instanceId}`);

    if (controllerId !== undefined && !this.state.getPlayer(controllerId)) {
      throw new Error(`Controllore sconosciuto: ${controllerId}`);
    }

    const sourceZoneName = instance.zone;
    // Static modifiers granted by an Aura exist only while that Aura remains
    // attached on the battlefield. Remove the exact source modifier before
    // clearing the Aura's attachment metadata.
    if (sourceZoneName === "battlefield" && destination !== "battlefield" && instance.attachedToInstanceId) {
      const enchanted = this.state.cards[instance.attachedToInstanceId];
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