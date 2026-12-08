import { ManaManager } from "./ManaManager.js";
import { UpkeepTriggerRegistry } from "./UpkeepTriggerRegistry.js";
import { getEffectiveStats, getLandTypes } from "./CombatStats.js";
import { getAlphaAuraDefinition } from "./AlphaAuraRegistry.js";

/** Turn lifecycle automation. Rules marked provisional are configurable and must be historically verified. */
export class TurnManager {
  constructor(gameState, { zoneManager, handLimit = 7, manaManager, upkeepRegistry, cardDatabase, clearManaOnPhaseChange = false } = {}) {
    this.state = gameState;
    this.zoneManager = zoneManager ?? null;
    this.handLimit = handLimit;
    this.manaManager = manaManager ?? new ManaManager(gameState);
    this.upkeepRegistry = upkeepRegistry ?? UpkeepTriggerRegistry.createAlphaDefaults();
    this.cardDatabase = cardDatabase ?? null;
    this.clearManaOnPhaseChange = Boolean(clearManaOnPhaseChange);
  }

  advancePhase() {
    if (this.state.status !== "in_progress") throw new Error("La partita non è in corso.");
    if (this.state.pendingUpkeep.length) throw new Error("Risolvi tutti i costi di mantenimento pendenti prima di avanzare.");
    const previousPlayerId = this.state.turn.activePlayerId;
    if (this.clearManaOnPhaseChange) {
      const pool = this.state.getPlayer(previousPlayerId).manaPool;
      if (Object.values(pool).some(amount => amount > 0)) this.manaManager.emptyPool(previousPlayerId);
    }
    const nextIndex = this.state.turn.phaseIndex + 1;
    let newTurn = false;
    if (nextIndex < this.state.phaseSequence.length) {
      this.state.turn.phaseIndex = nextIndex;
      this.state.turn.phase = this.state.phaseSequence[nextIndex];
    } else {
      const extraTurnPlayerId = this.state.extraTurns?.shift();
      const nextPlayer = extraTurnPlayerId ? this.state.getPlayer(extraTurnPlayerId) : this.state.getOpponent(this.state.turn.activePlayerId);
      this.state.turn.number += 1;
      this.state.turn.activePlayerId = nextPlayer.id;
      nextPlayer.landsPlayedThisTurn = 0;
      this.state.turn.phaseIndex = 0;
      this.state.turn.phase = this.state.phaseSequence[0];
      this.state.combat = { attackers: [], blockers: {} };
      newTurn = true;
    }
    const events = this.#processPhase(this.state.turn.phase);
    const phaseEvent = { type: newTurn ? "turn_changed" : "phase_changed", ...this.state.turn };
    this.state.addLog(phaseEvent);
    for (const event of events) this.state.addLog(event);
    return { newTurn, ...this.state.turn, events: [phaseEvent, ...events] };
  }

  /** Explicit discard action used during the configured cleanup phase. */
  discard(playerId, instanceId) {
    if (this.state.turn.phase !== "discard" || playerId !== this.state.turn.activePlayerId) {
      throw new Error("Lo scarto è consentito solo al giocatore attivo durante la fase discard.");
    }
    const player = this.state.getPlayer(playerId);
    const instance = this.state.cards[instanceId];
    if (!player || player.zones.hand.length <= this.handLimit || Object.values(this.state.cards).some(c => c.zone === "battlefield" && c.cardId === "LEA-257" && c.controllerId === playerId) || !instance || instance.zone !== "hand" || instance.ownerId !== playerId) {
      throw new Error("Carta non valida da scartare o limite mano già rispettato.");
    }
    if (!this.zoneManager) throw new Error("ZoneManager non configurato nel TurnManager.");
    this.zoneManager.move(instanceId, "graveyard");
    const event = { type: "card_discarded", playerId, instanceId };
    this.state.addLog(event);
    return event;
  }

  getPendingUpkeep() {
    return this.state.pendingUpkeep[0] ?? null;
  }

  resolveUpkeep(playerId, obligationId, pay) {
    const obligation = this.getPendingUpkeep();
    if (!obligation || obligation.id !== obligationId || obligation.controllerId !== playerId ||
        playerId !== this.state.turn.activePlayerId || this.state.turn.phase !== "upkeep") {
      throw new Error("Obbligo di mantenimento non valido o non controllato dal giocatore.");
    }
    const events = [];
    if (pay) {
      const payment = this.manaManager.pay(playerId, obligation.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per pagare il mantenimento.");
      events.push({ type: "upkeep_cost_paid", playerId, instanceId: obligation.instanceId, cardId: obligation.cardId, manaCost: obligation.manaCost });
    } else {
      const failure = obligation.onFailure;
      if (["sacrifice_self", "destroy_self", "discard_self"].includes(failure.type)) {
        const instance = this.state.cards[obligation.instanceId];
        if (instance?.zone === "battlefield") this.zoneManager.move(obligation.instanceId, "graveyard");
        const eventType = failure.type === "destroy_self" ? "upkeep_cost_failed_permanent_destroyed" :
          failure.type === "discard_self" ? "upkeep_cost_failed_permanent_discarded" : "upkeep_cost_failed_permanent_sacrificed";
        events.push({ type: eventType, playerId, instanceId: obligation.instanceId, cardId: obligation.cardId });
      } else if (failure.type === "tap_and_lose_land") {
        const hordes = this.state.cards[obligation.instanceId];
        if (hordes?.zone === "battlefield") hordes.tapped = true;
        const lands = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.controllerId === playerId &&
          /\bLand\b/i.test(this.cardDatabase?.getById?.(c.cardId)?.type ?? "")).sort((a, b) => Number(b.tapped) - Number(a.tapped));
        if (lands[0]) this.zoneManager.move(lands[0].instanceId, "graveyard");
        events.push({ type: "upkeep_cost_failed_tap_and_lose_land", playerId, instanceId: obligation.instanceId, landInstanceId: lands[0]?.instanceId ?? null });
      } else if (failure.type === "damage_controller") {
        const player = this.state.getPlayer(playerId);
        player.life -= failure.amount;
        events.push({ type: "upkeep_cost_failed_damage", playerId, instanceId: obligation.instanceId, cardId: obligation.cardId, amount: failure.amount });
        if (player.life <= 0) {
          this.state.status = "finished";
          this.state.winnerId = this.state.getOpponent(playerId).id;
          events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId });
        }
      }
    }
    this.state.pendingUpkeep.shift();
    for (const event of events) this.state.addLog(event);
    return events;
  }

  setPhaseSequence(phases) {
    if (!Array.isArray(phases) || phases.length === 0 || phases.some(p => typeof p !== "string" || !p.trim())) {
      throw new TypeError("Sequenza fasi non valida.");
    }
    this.state.phaseSequence = [...phases];
    this.state.turn.phaseIndex = 0;
    this.state.turn.phase = phases[0];
  }

  #processPhase(phase) {
    const events = [];
    const playerId = this.state.turn.activePlayerId;
    const player = this.state.getPlayer(playerId);
    if (phase === "untap") {
      // Power Surge (LEA-167): before untapping, the active player takes 1 damage per untapped land he controls.
      const surges = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-167").length;
      if (surges) {
        const untappedLands = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.controllerId === playerId && !c.tapped &&
          /\bLand\b/i.test(this.cardDatabase?.getById?.(c.cardId)?.type ?? "")).length;
        const amount = untappedLands * surges;
        if (amount > 0) {
          player.life -= amount;
          events.push({ type: "power_surge_damage", playerId, amount, remainingLife: player.life });
          if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id; events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId }); }
        }
      }
      const stasisActive = Object.values(this.state.cards).some(instance => instance.zone === "battlefield" && this.upkeepRegistry.hasStaticEffect(instance.cardId, "skip_all_untap"));
      if (stasisActive) events.push({ type: "untap_phase_skipped_by_stasis", playerId });
      const battlefield = Object.values(this.state.cards).filter(instance => instance.zone === "battlefield");
      const winterOrbActive = battlefield.some(source => this.upkeepRegistry.hasStaticEffect(source.cardId, "skip_land_untap_except_one") && !source.tapped);
      let landsUntapped = 0;
      let creaturesUntapped = 0;
      const smokeActive = battlefield.some(source => source.cardId === "LEA-175");
      for (const instance of battlefield) {
        if (instance.controllerId !== playerId || !instance.tapped) continue;
        const paralyzed = battlefield.some(a => a.cardId === "LEA-119" && a.attachedToInstanceId === instance.instanceId);
        const skipsItsUntap = paralyzed || instance.cardId === "LEA-274" || this.upkeepRegistry.hasStaticEffect(instance.cardId, "skip_untap") ||
          this.upkeepRegistry.hasStaticEffect(instance.cardId, "skip_all_untap");
        const meekstoneActive = battlefield.some(source =>
          source.zone === "battlefield" && this.upkeepRegistry.hasStaticEffect(source.cardId, "skip_untap_power_greater_than_2"));
        const definition = this.cardDatabase?.getById?.(instance.cardId);
        const stats = getEffectiveStats(instance, definition, { state: this.state, cardDatabase: this.cardDatabase });
        const skipsForPower = meekstoneActive && stats?.power > 2 && /\bCreature\b/i.test(definition?.type ?? "");
        const isLand = /\bLand\b/i.test(definition?.type ?? "");
        const skipsForWinterOrb = winterOrbActive && isLand && landsUntapped >= 1;
        const smokeSkips = smokeActive && /\bCreature\b/i.test(definition?.type ?? "") && creaturesUntapped >= 1; // Smoke (LEA-175)
        if (!stasisActive && !skipsItsUntap && !skipsForPower && !skipsForWinterOrb && !smokeSkips) {
          instance.tapped = false;
          if (smokeActive && /\bCreature\b/i.test(definition?.type ?? "")) creaturesUntapped++;
          if (isLand && winterOrbActive) landsUntapped++;
          events.push({ type: "permanent_untapped", playerId, instanceId: instance.instanceId });
        } else if (skipsForPower) {
          events.push({ type: "permanent_untap_skipped_by_meekstone", playerId, instanceId: instance.instanceId, power: stats.power });
        } else if (skipsForWinterOrb) {
          events.push({ type: "land_untap_skipped_by_winter_orb", playerId, instanceId: instance.instanceId });
        }
      }
    }
    if (phase === "upkeep") {
      // Lord of the Pit (LEA-114): sacrifice another creature (the cheapest) or take 7 damage.
      for (const lord of Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-114" && c.controllerId === playerId)) {
        const mv = c => [...String(this.cardDatabase?.getById?.(c.cardId)?.manaCost ?? "").matchAll(/\{(\d+|[WUBRGC])\}/g)].reduce((n, m) => n + (Number(m[1]) || 1), 0);
        const fodder = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.controllerId === playerId && c.instanceId !== lord.instanceId &&
          /\bCreature\b/i.test(this.cardDatabase?.getById?.(c.cardId)?.type ?? "")).sort((a, b) => mv(a) - mv(b))[0];
        if (fodder) { this.zoneManager.move(fodder.instanceId, "graveyard"); events.push({ type: "lord_of_the_pit_sacrifice", instanceId: fodder.instanceId }); }
        else {
          player.life -= 7; events.push({ type: "lord_of_the_pit_damage", playerId, amount: 7, remainingLife: player.life });
          if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id; events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId }); }
        }
      }
      // Karma (LEA-026): 1 damage per Swamp the active player controls, for each Karma in play.
      const field = Object.values(this.state.cards).filter(c => c.zone === "battlefield");
      const karmas = field.filter(c => c.cardId === "LEA-026").length;
      const swamps = field.filter(c => c.controllerId === playerId && getLandTypes(this.cardDatabase?.getById?.(c.cardId)).includes("Swamp")).length;
      if (karmas && swamps && this.state.status === "in_progress") {
        player.life -= karmas * swamps;
        events.push({ type: "karma_damage", playerId, amount: karmas * swamps, remainingLife: player.life });
        if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id; events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId }); }
      }
      // Auras that damage the enchanted permanent's controller each upkeep (Cursed Land, Wanderlust, Warp Artifact).
      for (const aura of Object.values(this.state.cards)) {
        if (aura.zone !== "battlefield" || !aura.attachedToInstanceId) continue;
        const damage = getAlphaAuraDefinition(aura.cardId)?.upkeepDamage;
        const host = this.state.cards[aura.attachedToInstanceId];
        if (!damage || !host || host.controllerId !== playerId || this.state.status !== "in_progress") continue;
        player.life -= damage;
        events.push({ type: "aura_upkeep_damage", auraInstanceId: aura.instanceId, cardId: aura.cardId, playerId, amount: damage, remainingLife: player.life });
        if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id; events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId }); }
      }
      for (const aura of Object.values(this.state.cards)) { // Farmstead / Power Leak
        if (aura.zone !== "battlefield" || !aura.attachedToInstanceId) continue;
        const def = getAlphaAuraDefinition(aura.cardId); const host = this.state.cards[aura.attachedToInstanceId];
        if (!host || host.controllerId !== playerId || this.state.status !== "in_progress") continue;
        if (def?.upkeepPayLife && this.manaManager?.pay(playerId, def.upkeepPayLife.cost).paid) {
          player.life += def.upkeepPayLife.life; events.push({ type: "farmstead_life", playerId, amount: def.upkeepPayLife.life });
        }
        if (def?.upkeepTax) {
          let unpaid = def.upkeepTax;
          for (const color of ["C", "W", "U", "B", "R", "G"]) { const take = Math.min(unpaid, player.manaPool[color] ?? 0); player.manaPool[color] -= take; unpaid -= take; }
          if (unpaid > 0) { player.life -= unpaid; events.push({ type: "power_leak_damage", playerId, amount: unpaid, remainingLife: player.life });
            if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id; events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId }); } }
        }
      }
      const battlefield = Object.values(this.state.cards).filter(instance => instance.zone === "battlefield");
      for (const instance of battlefield) {
        const trigger = this.upkeepRegistry.get(instance.cardId);
        if (!trigger) continue;
        const applies = trigger.scope === "each_player_upkeep" ||
          (trigger.scope === "controller_upkeep" && instance.controllerId === playerId) ||
          (trigger.scope === "opponent_upkeep" && instance.controllerId !== playerId);
        if (!applies) continue;
        if (trigger.effect?.type === "damage_active_player" &&
            (!trigger.effect.requiresTappedSource || instance.tapped)) {
          const amount = trigger.effect.amount;
          player.life -= amount;
          events.push({ type: "upkeep_effect_resolved", cardId: instance.cardId, instanceId: instance.instanceId, playerId, effect: "damage_active_player", amount });
          if (player.life <= 0) {
            this.state.status = "finished";
            this.state.winnerId = this.state.getOpponent(playerId).id;
            events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId });
          }
        }
        if (trigger.effect?.type === "damage_opponent_excess_hand") {
          const amount = Math.max(0, player.zones.hand.length - 4);
          if (amount > 0) {
            player.life -= amount;
            events.push({ type: "black_vise_damage", cardId: instance.cardId, instanceId: instance.instanceId,
              playerId, sourceControllerId: instance.controllerId, amount, handSize: player.zones.hand.length });
            if (player.life <= 0) {
              this.state.status = "finished";
              this.state.winnerId = instance.controllerId;
              events.push({ type: "player_lost", playerId, winnerId: instance.controllerId });
            }
          }
        }
        if (trigger.upkeepCost) {
          this.state.pendingUpkeep.push({
            id: `upkeep:${this.state.turn.number}:${instance.instanceId}`,
            instanceId: instance.instanceId,
            cardId: instance.cardId,
            controllerId: instance.controllerId,
            manaCost: trigger.upkeepCost.manaCost,
            onFailure: trigger.upkeepCost.onFailure
          });
          events.push({ type: "upkeep_cost_pending", instanceId: instance.instanceId, cardId: instance.cardId, controllerId: instance.controllerId, manaCost: trigger.upkeepCost.manaCost });
        }
      }
    }
    if (phase === "draw") {
      const drawOne = (reason = "normal") => {
        const topId = player.zones.library[0];
        if (!topId) {
          this.state.status = "finished";
          this.state.winnerId = this.state.getOpponent(playerId).id;
          events.push({ type: "draw_failed", playerId, winnerId: this.state.winnerId, reason });
          return false;
        }
        if (!this.zoneManager) throw new Error("ZoneManager necessario per automatizzare la pescata.");
        this.zoneManager.move(topId, "hand");
        events.push({ type: reason === "normal" ? "card_drawn" : "extra_card_drawn", playerId, instanceId: topId, reason });
        return true;
      };
      const declined = this.state.declineDraw?.playerId === playerId && this.state.declineDraw.turn === this.state.turn.number; // Island Sanctuary
      if (declined) events.push({ type: "draw_declined_island_sanctuary", playerId });
      if (declined || drawOne("normal")) {
        const mines = declined ? [] : Object.values(this.state.cards).filter(instance => instance.zone === "battlefield" &&
          this.upkeepRegistry.get(instance.cardId)?.scope === "each_player_draw" &&
          this.upkeepRegistry.get(instance.cardId)?.effect?.type === "draw_extra_card" &&
          (!this.upkeepRegistry.get(instance.cardId)?.effect?.requiresUntappedSource || !instance.tapped));
        for (const mine of mines) {
          if (!drawOne("howling_mine")) break;
          events.push({ type: "howling_mine_extra_draw", playerId, instanceId: mine.instanceId, cardId: mine.cardId });
        }
      }
    }
    if (phase === "cleanup" || phase === "end") {
      for (const instance of Object.values(this.state.cards)) {
        if (instance.zone === "battlefield" && instance.markedDamage > 0) {
          const heads = (instance.modifiers ?? []).find(m => m.hydraHeads); // Rock Hydra: each point of damage destroys a head
          if (heads) { heads.power = heads.toughness = Math.max(0, heads.power - instance.markedDamage); if (heads.power === 0) this.zoneManager.move(instance.instanceId, "graveyard"); }
          instance.markedDamage = 0;
          events.push({ type: "marked_damage_cleared", instanceId: instance.instanceId });
        }
        if (instance.zone === "battlefield" && instance.cardId === "LEA-126" && this.state.creatureDeathsThisTurn?.turn === this.state.turn.number) {
          const n = this.state.creatureDeathsThisTurn.count; // Scavenging Ghoul: a counter per creature destroyed this turn
          instance.modifiers ??= []; instance.modifiers.push({ power: n, toughness: n, duration: "permanent" });
          this.state.creatureDeathsThisTurn.count = 0;
          events.push({ type: "ghoul_counters", instanceId: instance.instanceId, amount: n });
        }
        if (instance.zone === "battlefield" && instance.cardId === "LEA-120" &&
            !Object.values(this.state.cards).some(c => c.zone === "battlefield" && /\bCreature\b/i.test(this.cardDatabase?.getById?.(c.cardId)?.type ?? ""))) {
          this.zoneManager.move(instance.instanceId, "graveyard"); // Pestilence is discarded at end of turn if no creatures are in play
          events.push({ type: "pestilence_discarded", instanceId: instance.instanceId });
          continue;
        }
        if (instance.zone === "battlefield" && (instance.modifiers ?? []).some(m => m.mustAttack) && instance.attackedTurn !== this.state.turn.number) {
          this.zoneManager.move(instance.instanceId, "graveyard"); // Nettling Imp: did not attack
          events.push({ type: "creature_destroyed_end_of_turn", instanceId: instance.instanceId, cardId: instance.cardId });
          continue;
        }
        if (instance.zone === "battlefield" && instance.destroyAtEndOfTurn === this.state.turn.number) {
          instance.destroyAtEndOfTurn = null;
          this.zoneManager.move(instance.instanceId, "graveyard");
          events.push({ type: "creature_destroyed_end_of_turn", instanceId: instance.instanceId, cardId: instance.cardId });
          continue;
        }
        // "Until end of turn" modifiers (pumps, granted keywords) wear off in cleanup.
        if (instance.zone === "battlefield" && Array.isArray(instance.modifiers) &&
            instance.modifiers.some(modifier => modifier.duration === "until_end_of_turn")) {
          const before = instance.modifiers.length;
          instance.modifiers = instance.modifiers.filter(modifier => modifier.duration !== "until_end_of_turn");
          events.push({ type: "temporary_modifiers_expired", instanceId: instance.instanceId, count: before - instance.modifiers.length });
        }
        if (instance.zone === "battlefield" && Array.isArray(instance.regenerationShieldExpirations)) {
          const before = instance.regenerationShieldExpirations.length;
          instance.regenerationShieldExpirations = instance.regenerationShieldExpirations.filter(expiry => expiry > this.state.turn.number);
          instance.regenerationShields = instance.regenerationShieldExpirations.length;
          if (before > instance.regenerationShields) events.push({ type: "regeneration_shields_expired", instanceId: instance.instanceId, expired: before - instance.regenerationShields });
        }
      }
    }
    return events;
  }
}
