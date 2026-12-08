import { absorbDamage, addAbsorbShield } from "./DamageShields.js";
import { getAlphaAuraDefinition, isSupportedAlphaAura } from "./AlphaAuraRegistry.js";
import { LegalActionGenerator } from "./LegalActionGenerator.js";
import { ManaManager } from "./ManaManager.js";
import { SpellResolverRegistry } from "./SpellResolverRegistry.js";
import { registerAlphaInstantResolvers } from "./AlphaInstantResolvers.js";
import { createAlphaActivatedAbilityRegistry } from "./ActivatedAbilityRegistry.js";
import { getEffectiveDefinition, getEffectiveStats, getLandTypes, hasAbility, hasProtectionFrom, isWall } from "./CombatStats.js";
import { createAlphaPreventionAbilityRegistry } from "./PreventionAbilityRegistry.js";
import { PriorityManager, StackResolverRegistry } from "./PriorityManager.js";
import { regenerateOrDestroyCreature } from "./Regeneration.js";
import { counterStackSpell, sweepCreatures } from "./AlphaSpellCatalog.js";

/** Single entry point: only generated legal actions may mutate game state. */
export class GameController {
  constructor({ gameState, zoneManager, turnManager, cardDatabase, manaManager, spellRegistry, activatedAbilityRegistry, preventionAbilityRegistry } = {}) {
    if (!gameState || !zoneManager || !turnManager || !cardDatabase) {
      throw new TypeError("GameController: dipendenze mancanti.");
    }
    this.state = gameState;
    this.zoneManager = zoneManager;
    this.turnManager = turnManager;
    this.turnManager.zoneManager ??= zoneManager;
    this.turnManager.manaManager = manaManager ?? this.turnManager.manaManager ?? new ManaManager(gameState);
    this.cardDatabase = cardDatabase;
    this.manaManager = this.turnManager.manaManager;
    this.spellRegistry = registerAlphaInstantResolvers(spellRegistry ?? new SpellResolverRegistry());
    this.activatedAbilityRegistry = activatedAbilityRegistry ?? createAlphaActivatedAbilityRegistry();
    this.preventionAbilityRegistry = preventionAbilityRegistry ?? createAlphaPreventionAbilityRegistry();
    this.stackResolverRegistry = new StackResolverRegistry();
    const resolveNonPermanentSpell = (item) => {
      const { cardId, instanceId, casterId } = item.payload;
      const definition = this.cardDatabase.getById(cardId);
      const instance = this.state.cards[instanceId];
      if (!definition || !instance || instance.zone !== "hand" || instance.ownerId !== casterId) {
        throw new Error("La magia in pila non è più disponibile.");
      }
      const resolution = this.spellRegistry.resolve(cardId, {
        state: this.state, card: definition, instance, casterId, cardDatabase: this.cardDatabase, targets: item.payload.targets ?? [], x: item.payload.x ?? 0, zoneManager: this.zoneManager
      });
      this.zoneManager.move(instanceId, "graveyard");
      return [
        { type: "spell_resolved", playerId: casterId, cardId, instanceId },
        ...(Array.isArray(resolution?.events) ? resolution.events : [])
      ];
    };
    this.stackResolverRegistry.register("instant_spell", resolveNonPermanentSpell);
    this.stackResolverRegistry.register("sorcery_spell", resolveNonPermanentSpell);
    this.stackResolverRegistry.register("permanent_spell", (item) => {
      const { cardId, instanceId, casterId, target } = item.payload;
      const definition = this.cardDatabase.getById(cardId);
      const instance = this.state.cards[instanceId];
      const isAura = /^Enchantment\b/i.test(definition?.type ?? "") && /\bAura\b/i.test(definition?.type ?? "");
      const supported = /^(Creature|Artifact)\b/i.test(definition?.type ?? "") || /^Enchantment\b/i.test(definition?.type ?? "");
      if (!definition || !instance || instance.zone !== "hand" || instance.ownerId !== casterId || !supported ||
          (isAura && !isSupportedAlphaAura(cardId))) {
        throw new Error("Il permanente in pila non è più disponibile.");
      }
      if (isAura && !this.#isCreatureTargetLegal(target, cardId)) {
        this.zoneManager.move(instanceId, "graveyard");
        return [{ type: "spell_fizzled", cardId, instanceId, reason: "illegal_aura_target" }];
      }
      const auraEvents = [];
      const moved = this.zoneManager.move(instanceId, "battlefield", { controllerId: casterId });
      if (/^Enchantment\b/i.test(definition.type ?? "")) { // Verduran Enchantress (LEA-222): draw when you cast an enchantment
        for (const e of Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-222" && c.controllerId === casterId)) {
          const top = this.state.getPlayer(casterId).zones.library[0];
          if (top) { this.zoneManager.move(top, "hand"); auraEvents.push({ type: "card_drawn", playerId: casterId, instanceId: top, reason: "verduran_enchantress" }); }
        }
      }
      if (cardId === "LEA-236") { moved.modifiers = [{ power: 7, duration: "permanent", clockworkCounters: true }]; } // seven +1/+0 counters
      if (cardId === "LEA-266") moved.tapped = true; // Nevinyrral's Disk enters tapped.
      if (cardId === "LEA-171") moved.modifiers = [{ power: item.payload.x ?? 0, toughness: item.payload.x ?? 0, duration: "permanent", hydraHeads: true }]; // Rock Hydra heads
      if (cardId === "LEA-274") moved.tapped = true; // Time Vault begins tapped
      if (cardId === "LEA-053" && target?.kind === "permanent") { // Copy Artifact: acts as a duplicate of the chosen artifact
        const model = this.state.cards[target.instanceId];
        if (model?.zone === "battlefield") { moved.originalCardId = cardId; moved.cardId = model.cardId; }
      }
      if (["LEA-051", "LEA-087"].includes(cardId) && target?.kind === "creature") { // Clone / Vesuvan Doppelganger copy a creature
        const model = this.state.cards[target.instanceId];
        if (model?.zone === "battlefield") { moved.originalCardId = cardId; moved.cardId = model.cardId; }
      }
      if (isAura) {
        const auraDefinition = getAlphaAuraDefinition(cardId);
        if (auraDefinition?.animateDead) { // Animate Dead: the creature enters play under the caster's control
          this.zoneManager.move(target.instanceId, "battlefield", { controllerId: casterId });
          moved.animateDead = true;
        }
        if (auraDefinition?.controlChange) {
          const stolen = this.state.cards[target.instanceId];
          stolen.controllerId = casterId; stolen.enteredBattlefieldTurn = this.state.turn.number; stolen.summoningSick = true;
          moved.controlAura = true;
          auraEvents.push({ type: "control_changed", instanceId: stolen.instanceId, controllerId: casterId });
        }
        moved.attachedToInstanceId = target.instanceId;
        if (auraDefinition?.staticModifier) {
          const enchanted = this.state.cards[target.instanceId];
          enchanted.modifiers ??= [];
          enchanted.modifiers.push({
            ...auraDefinition.staticModifier,
            duration: "while_attached",
            sourceAuraInstanceId: moved.instanceId
          });
        }
        if (auraDefinition?.chooseLandType && target.landType) {
          const land = this.state.cards[target.instanceId]; land.modifiers ??= [];
          land.modifiers.push({ setLandType: target.landType, duration: "while_attached", sourceAuraInstanceId: moved.instanceId });
        }
        if (cardId === "LEA-014") { // Consecrate Land: all other enchantments on the land are destroyed
          for (const other of Object.values(this.state.cards)) {
            if (other.zone === "battlefield" && other.attachedToInstanceId === target.instanceId && other.instanceId !== moved.instanceId) this.zoneManager.move(other.instanceId, "graveyard");
          }
        }
        if (auraDefinition?.tapOnAttach) this.state.cards[target.instanceId].tapped = true;
        if (auraDefinition?.attachDamage) this.state.cards[target.instanceId].markedDamage += auraDefinition.attachDamage;
        auraEvents.push(...sweepCreatures({ state: this.state, zoneManager: this.zoneManager, cardDatabase: this.cardDatabase }));
      }
      return [
        { type: "permanent_spell_resolved", playerId: casterId, cardId, instanceId },
        { type: "permanent_entered_battlefield", playerId: casterId, cardId, instanceId: moved.instanceId },
        ...(isAura ? [{ type: "aura_attached", auraInstanceId: moved.instanceId, targetInstanceId: target.instanceId }] : []),
        ...auraEvents
      ];
    });
    this.stackResolverRegistry.register("activated_ability", (item) => {
      const { cardId, sourceInstanceId, controllerId, abilityKey, target } = item.payload;
      const ability = this.activatedAbilityRegistry.getByKey(cardId, abilityKey);
      if (!ability || ability.isManaAbility) throw new Error("Abilità in pila non riconosciuta.");
      if (!this.#isActivatedTargetLegal(ability, cardId, target, sourceInstanceId)) {
        return [{ type: "activated_ability_fizzled", controllerId, sourceInstanceId, abilityKey, reason: "illegal_target" }];
      }
      if (ability.effect.type === "destroy_global_artifacts_creatures_enchantments") {
        const events = [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          effect: "destroy_global_artifacts_creatures_enchantments" }];
        const battlefield = Object.values(this.state.cards).filter(permanent => permanent.zone === "battlefield");
        for (const permanent of battlefield) {
          const definition = this.cardDatabase.getById(permanent.cardId);
          const type = definition?.type ?? "";
          const affected = /\bArtifact\b|\bCreature\b|\bEnchantment\b/i.test(type);
          if (!affected) continue;
          if (/\bCreature\b/i.test(type)) {
            const outcome = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager,
              instance: permanent, reason: "nevinyrrals_disk" });
            events.push(...outcome.events);
          } else if (permanent.zone === "battlefield") {
            this.zoneManager.move(permanent.instanceId, "graveyard");
            events.push({ type: "permanent_destroyed_by_nevinyrrals_disk", instanceId: permanent.instanceId,
              cardId: permanent.cardId, controllerId: permanent.controllerId });
          }
        }
        return events;
      }
      if (ability.effect.type === "discard_opponent_choice") {
        const targetPlayer = this.state.getPlayer(target.playerId);
        if (!targetPlayer || targetPlayer.id === controllerId) {
          return [{ type: "activated_ability_fizzled", controllerId, sourceInstanceId, abilityKey, reason: "illegal_target" }];
        }
        if (!targetPlayer.zones.hand.length) {
          return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
            targetPlayerId: targetPlayer.id, effect: "discard_no_card_available" }];
        }
        // The affected opponent chooses. The current single-player AI uses a transparent
        // heuristic: discard the highest mana-value card, preserving deterministic tests.
        const chosenId = [...targetPlayer.zones.hand].sort((a, b) => {
          const ca = this.cardDatabase.getById(this.state.cards[a]?.cardId);
          const cb = this.cardDatabase.getById(this.state.cards[b]?.cardId);
          return Number(cb?.manaValue ?? 0) - Number(ca?.manaValue ?? 0);
        })[0];
        const discarded = this.state.cards[chosenId];
        this.zoneManager.move(chosenId, "graveyard");
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetPlayerId: targetPlayer.id, effect: "discard", discardedInstanceId: chosenId,
          discardedCardId: discarded.cardId, choicePolicy: "opponent_ai_highest_mana_value" }];
      }
      if (ability.effect.type === "damage") {
        if (target.kind === "player") {
          const player = this.state.getPlayer(target.playerId);
          player.life -= absorbDamage(this.state, "player", player.id, ability.effect.amount);
          if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = controllerId; }
          const playerEvents = [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
            targetPlayerId: player.id, amount: ability.effect.amount }];
          if (ability.effect.selfDamage && this.state.status === "in_progress") this.#damagePlayer(controllerId, ability.effect.selfDamage, playerEvents, "self_damage");
          return playerEvents;
        }
        const creature = this.state.cards[target.instanceId];
        const creatureDefinition = this.cardDatabase.getById(creature.cardId);
        creature.markedDamage += absorbDamage(this.state, "creature", creature.instanceId, ability.effect.amount);
        const toughness = getEffectiveStats(creature, creatureDefinition, { state: this.state, cardDatabase: this.cardDatabase })?.toughness;
        const events = [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetInstanceId: creature.instanceId, amount: ability.effect.amount }];
        if (Number.isFinite(toughness) && toughness <= 0) {
          this.zoneManager.move(creature.instanceId, "graveyard");
          events.push({ type: "creature_put_into_graveyard_zero_toughness", instanceId: creature.instanceId, cardId: creature.cardId });
        } else if (Number.isFinite(toughness) && creature.markedDamage >= toughness) {
          const outcome = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager, instance: creature, reason: "ability_damage" });
          events.push(...outcome.events);
        }
        if (ability.effect.selfDamage) this.#damagePlayer(controllerId, ability.effect.selfDamage, events, "self_damage");
        return events;
      }
      if (ability.effect.type === "destroy_tapped_creature") {
        const creature = this.state.cards[target.instanceId];
        const outcome = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager, instance: creature, reason: "royal_assassin" });
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetInstanceId: creature.instanceId, effect: outcome.regenerated ? "regenerate" : "destroy" }, ...outcome.events];
      }
      if (ability.effect.type === "tap_permanent") {
        const permanent = this.state.cards[target.instanceId];
        permanent.tapped = true;
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetInstanceId: permanent.instanceId, effect: "tap" }];
      }
      if (ability.effect.type === "grant_regeneration") {
        const creature = this.state.cards[target.instanceId];
        creature.regenerationShieldExpirations ??= [];
        creature.regenerationShieldExpirations.push(this.state.turn.number);
        creature.regenerationShields = creature.regenerationShieldExpirations.length;
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetInstanceId: creature.instanceId, effect: "grant_regeneration", shields: creature.regenerationShields,
          expiresAtEndOfTurn: this.state.turn.number }];
      }
      if (ability.effect.type === "pump_creature") {
        const creature = this.state.cards[target.instanceId];
        creature.modifiers ??= [];
        creature.modifiers.push({ power: ability.effect.power, toughness: ability.effect.toughness, duration: "until_end_of_turn", pumpSource: cardId });
        if (ability.effect.limit && creature.modifiers.filter(m => m.pumpSource === cardId && m.duration === "until_end_of_turn").length > ability.effect.limit) {
          creature.destroyAtEndOfTurn = this.state.turn.number; // Dragon Whelp: pumped more than {R}{R}{R}
        }
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey,
          targetInstanceId: creature.instanceId, effect: "pump", power: ability.effect.power, toughness: ability.effect.toughness }];
      }
      if (ability.effect.type === "destroy_wall" || ability.effect.type === "destroy_color_permanent") {
        const permanent = this.state.cards[target.instanceId];
        const noRegen = ability.effect.type === "destroy_wall";
        const isCreatureTarget = /\bCreature\b/i.test(this.cardDatabase.getById(permanent.cardId)?.type ?? "");
        let outcomeEvents;
        if (isCreatureTarget && !noRegen) outcomeEvents = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager, instance: permanent, reason: "ability" }).events;
        else { this.zoneManager.move(permanent.instanceId, "graveyard"); outcomeEvents = [{ type: "permanent_destroyed", instanceId: permanent.instanceId, cardId: permanent.cardId }]; }
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, targetInstanceId: permanent.instanceId, effect: ability.effect.type }, ...outcomeEvents];
      }
      if (ability.effect.type === "prevent_one_damage") {
        if (target.kind === "player") addAbsorbShield(this.state, "player", target.playerId, 1);
        else addAbsorbShield(this.state, "creature", target.instanceId, 1);
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, effect: "prevent_one_damage", target }];
      }
      if (ability.effect.type === "chaos_orb") { // Simplified flip: the Orb and 2 random permanents on the opponent's side are destroyed.
        const victims = Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.instanceId !== sourceInstanceId && c.controllerId !== controllerId);
        const events = [];
        if (this.state.cards[sourceInstanceId]?.zone === "battlefield") this.zoneManager.move(sourceInstanceId, "graveyard");
        for (let n = 0; n < 2 && victims.length; n++) {
          const [v] = victims.splice(Math.floor(Math.random() * victims.length), 1);
          this.zoneManager.move(v.instanceId, "graveyard"); events.push({ type: "chaos_orb_destroyed", instanceId: v.instanceId, cardId: v.cardId });
        }
        return [{ type: "chaos_orb_landed", controllerId, sourceInstanceId }, ...events];
      }
      if (ability.effect.type === "create_token") {
        const token = this.zoneManager.createInstance(ability.effect.tokenId, controllerId, "battlefield");
        token.ephemeral = true; token.enteredBattlefieldTurn = this.state.turn.number; token.summoningSick = true;
        return [{ type: "token_created", controllerId, instanceId: token.instanceId, cardId: token.cardId }];
      }
      if (ability.effect.type === "redirect_damage") {
        this.state.preventionShields.push({ id: `redirect-${this.state.preventionShields.length + 1}`, type: "redirect", targetKind: "creature",
          targetId: target.instanceId, toPlayerId: controllerId, turn: this.state.turn.number, consumed: false });
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, targetInstanceId: target.instanceId, effect: "damage_redirected_to_controller" }];
      }
      if (ability.effect.type === "extra_turn") {
        this.state.extraTurns.push(controllerId);
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, effect: "extra_turn_granted" }];
      }
      if (ability.effect.type === "reveal_hand") {
        const opponent = this.state.getOpponent(controllerId);
        const names = opponent.zones.hand.map(id => this.cardDatabase.getById(this.state.cards[id].cardId)?.name);
        this.state.revealedHand = { viewerId: controllerId, playerId: opponent.id, turn: this.state.turn.number, cards: names };
        return [{ type: "hand_revealed", viewerId: controllerId, playerId: opponent.id, cards: names }];
      }
      if (ability.effect.type === "set_land_type") {
        const land = this.state.cards[target.instanceId]; land.modifiers ??= [];
        land.modifiers.push({ setLandType: ability.effect.landType, duration: "permanent", sourceInstanceId });
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, targetInstanceId: land.instanceId, effect: "land_type_changed" }];
      }
      if (ability.effect.type === "grant_temp_modifier") {
        const creature = this.state.cards[target.instanceId];
        creature.modifiers ??= [];
        creature.modifiers.push({ ...structuredClone(ability.effect.modifier), duration: "until_end_of_turn" });
        if (ability.effect.destroyAtEndOfTurn) creature.destroyAtEndOfTurn = this.state.turn.number;
        return [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, targetInstanceId: creature.instanceId, effect: "temporary_modifier" }];
      }
      if (ability.effect.type === "pestilence_pulse") {
        const events = [{ type: "activated_ability_resolved", controllerId, sourceInstanceId, abilityKey, effect: "pestilence_pulse" }];
        for (const c of Object.values(this.state.cards)) {
          if (c.zone === "battlefield" && /\bCreature\b/i.test(this.cardDatabase.getById(c.cardId)?.type ?? "")) c.markedDamage += absorbDamage(this.state, "creature", c.instanceId, 1);
        }
        for (const p of this.state.players) { p.life -= absorbDamage(this.state, "player", p.id, 1); }
        events.push(...sweepCreatures({ state: this.state, zoneManager: this.zoneManager, cardDatabase: this.cardDatabase }));
        const [me, opp] = [this.state.getPlayer(controllerId), this.state.getOpponent(controllerId)];
        if (this.state.status === "in_progress" && (me.life <= 0 || opp.life <= 0)) {
          this.state.status = "finished"; this.state.winnerId = opp.life <= 0 && me.life > 0 ? me.id : opp.life > 0 ? opp.id : null;
        }
        return events;
      }
      if (ability.effect.type === "destroy_land") {
        this.zoneManager.move(target.instanceId, "graveyard");
        return [{ type: "permanent_destroyed", instanceId: target.instanceId, reason: "demonic_hordes" }];
      }
      if (ability.effect.type === "untap_permanent") {
        this.state.cards[target.instanceId].tapped = false;
        return [{ type: "permanent_untapped_by_ability", controllerId, instanceId: target.instanceId }];
      }
      if (ability.effect.type === "prevent_life_loss") {
        addAbsorbShield(this.state, "player", controllerId, ability.effect.amount);
        return [{ type: "damage_shield_created", target: { kind: "player", playerId: controllerId }, amount: ability.effect.amount }];
      }
      if (ability.effect.type === "draw_card") {
        const player = this.state.getPlayer(controllerId);
        const top = player.zones.library[0];
        if (!top) { this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(controllerId).id; return [{ type: "draw_failed", playerId: controllerId }]; }
        this.zoneManager.move(top, "hand");
        return [{ type: "card_drawn", playerId: controllerId, instanceId: top, reason: "ability" }];
      }
      throw new Error("Effetto di abilità attivata non implementato.");
    });
    this.priorityManager = new PriorityManager(gameState, { resolverRegistry: this.stackResolverRegistry });
    this.actionGenerator = new LegalActionGenerator(
      gameState, cardDatabase, this.manaManager, this.spellRegistry, this.activatedAbilityRegistry, this.preventionAbilityRegistry
    );
  }

  /** Definition of an instance seen through its modifiers (granted keywords, protection). */
  #effective(instance) {
    return instance ? getEffectiveDefinition(instance, this.cardDatabase.getById(instance.cardId), { state: this.state, cardDatabase: this.cardDatabase }) : null;
  }

  /** Crystal Rod / Iron Star / Ivory Cup: a blue / red / white spell cast by anyone gives the artifact's controller 1 life, paying {1} if possible. */
  #onSpellCast(cardId) {
    const colors = this.cardDatabase.getById(cardId)?.color ?? [];
    const lifeSources = { "LEA-239": "U", "LEA-250": "R", "LEA-251": "W", "LEA-273": "B", "LEA-276": "G" };
    for (const artifact of Object.values(this.state.cards)) {
      const color = lifeSources[artifact.cardId];
      if (artifact.zone !== "battlefield" || !color || !colors.includes(color)) continue;
      const owner = this.state.getPlayer(artifact.controllerId);
      if (!this.manaManager.canPay(owner.id, "{1}") || !this.manaManager.pay(owner.id, "{1}").paid) continue;
      owner.life += 1;
      this.state.addLog({ type: "spell_life_gain", playerId: owner.id, sourceInstanceId: artifact.instanceId, amount: 1 });
    }
  }

  #damagePlayer(playerId, amount, events, type) {
    const player = this.state.getPlayer(playerId);
    player.life -= amount;
    events.push({ type, playerId, amount, remainingLife: player.life });
    if (player.life <= 0 && this.state.status === "in_progress") {
      this.state.status = "finished"; this.state.winnerId = this.state.getOpponent(playerId).id;
      events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId });
    }
  }

  /** Alpha triggers on a land becoming tapped for mana (Wild Growth, Mana Flare, Manabarbs, Psychic Venom, Lifetap). */
  #onLandTapped(playerId, land, color) {
    const events = [];
    const field = Object.values(this.state.cards).filter(c => c.zone === "battlefield");
    for (const kudzu of field.filter(c => c.cardId === "LEA-204" && c.attachedToInstanceId === land.instanceId)) {
      const next = field.find(c => c.instanceId !== land.instanceId && c.controllerId === land.controllerId && /\bLand\b/i.test(this.cardDatabase.getById(c.cardId)?.type ?? ""));
      if (next) { kudzu.attachedToInstanceId = next.instanceId; events.push({ type: "kudzu_moved", instanceId: kudzu.instanceId, toInstanceId: next.instanceId }); }
      this.zoneManager.move(land.instanceId, "graveyard");
      events.push({ type: "kudzu_destroyed_land", instanceId: land.instanceId });
    }
    for (const card of field) {
      if (card.cardId === "LEA-229" && card.attachedToInstanceId === land.instanceId) {
        this.manaManager.addMana(playerId, "G", 1); events.push({ type: "wild_growth_extra_mana", playerId, color: "G" });
      }
      if (card.cardId === "LEA-244" && this.cardDatabase.getById(land.cardId)?.name === "Mountain") {
        this.manaManager.addMana(playerId, "R", 1); events.push({ type: "gauntlet_extra_mana", playerId, color: "R" });
      }
      if (card.cardId === "LEA-162") { this.manaManager.addMana(playerId, color, 1); events.push({ type: "mana_flare_extra_mana", playerId, color }); }
      if (card.cardId === "LEA-163") this.#damagePlayer(playerId, 1, events, "manabarbs_damage");
      if (card.cardId === "LEA-075" && card.attachedToInstanceId === land.instanceId) this.#damagePlayer(playerId, 2, events, "psychic_venom_damage");
      if (card.cardId === "LEA-061" && card.controllerId !== playerId && this.cardDatabase.getById(land.cardId)?.name === "Forest") {
        this.state.getPlayer(card.controllerId).life += 1; events.push({ type: "lifetap_life_gained", playerId: card.controllerId, amount: 1 });
      }
    }
    return events;
  }

  #isCreatureTargetLegal(target, sourceCardId) {
    const kind = getAlphaAuraDefinition(sourceCardId)?.enchant;
    if (kind === "graveyard_creature") {
      const card = target?.kind === "graveyard_card" ? this.state.cards[target.instanceId] : null;
      return Boolean(card && card.zone === "graveyard" && /\bCreature\b/i.test(this.cardDatabase.getById(card.cardId)?.type ?? ""));
    }
    if (kind === "land" || kind === "artifact" || kind === "enchantment") {
      const permanent = target?.kind === "permanent" ? this.state.cards[target.instanceId] : null;
      const type = permanent && this.cardDatabase.getById(permanent.cardId)?.type;
      return Boolean(permanent && permanent.zone === "battlefield" && new RegExp(`\\b${kind === "land" ? "Land" : kind === "artifact" ? "Artifact" : "Enchantment"}\\b`, "i").test(type ?? ""));
    }
    if (!target || target.kind !== "creature") return false;
    if (kind === "wall" && !isWall(this.#effective(this.state.cards[target.instanceId]))) return false;
    const creature = this.state.cards[target.instanceId];
    const definition = this.#effective(creature);
    const sourceDefinition = this.cardDatabase.getById(sourceCardId);
    const needsFlying = getAlphaAuraDefinition(sourceCardId)?.enchant === "flying_creature";
    return Boolean(isSupportedAlphaAura(sourceCardId) && creature && creature.zone === "battlefield" && /\bCreature\b/i.test(definition?.type ?? "") &&
      (!needsFlying || hasAbility(definition, "Flying")) && !hasProtectionFrom(definition, sourceDefinition));
  }

  #isActivatedTargetLegal(ability, sourceCardId, target, sourceInstanceId = null) {
    if (!target) return false;
    if (ability.effect.type === "destroy_global_artifacts_creatures_enchantments") return target.kind === "none";
    if (!ability.targeting) return target.kind === "none";
    if (ability.targeting === "self") {
      const me = this.state.cards[sourceInstanceId];
      return Boolean(me && me.zone === "battlefield" && target.kind === "creature" && target.instanceId === sourceInstanceId);
    }
    if (ability.targeting === "any_creature") {
      const c = target.kind === "creature" && this.state.cards[target.instanceId];
      return Boolean(c && c.zone === "battlefield" && /\bCreature\b/i.test(this.#effective(c)?.type ?? ""));
    }
    if (ability.targeting === "non_swamp_land") {
      const land = target.kind === "permanent" && this.state.cards[target.instanceId];
      return Boolean(land && land.zone === "battlefield" && /\bLand\b/i.test(this.cardDatabase.getById(land.cardId)?.type ?? "") && !getLandTypes(this.#effective(land)).includes("Swamp"));
    }
    if (ability.targeting === "non_wall_creature") {
      const c = target.kind === "creature" && this.state.cards[target.instanceId];
      return Boolean(c && c.zone === "battlefield" && /\bCreature\b/i.test(this.#effective(c)?.type ?? "") && !/\bWall\b/i.test(this.#effective(c)?.type ?? ""));
    }
    if (ability.targeting === "own_creature") {
      const me = this.state.cards[sourceInstanceId]; const c = target.kind === "creature" && this.state.cards[target.instanceId];
      return Boolean(me && c && c.zone === "battlefield" && c.controllerId === me.controllerId && /\bCreature\b/i.test(this.cardDatabase.getById(c.cardId)?.type ?? ""));
    }
    if (ability.targeting === "land") {
      const land = target.kind === "permanent" && this.state.cards[target.instanceId];
      return Boolean(land && land.zone === "battlefield" && /\bLand\b/i.test(this.cardDatabase.getById(land.cardId)?.type ?? ""));
    }
    if (ability.targeting === "tapped_land") {
      const me = this.state.cards[sourceInstanceId]; const land = target.kind === "permanent" && this.state.cards[target.instanceId];
      return Boolean(me && land && land.zone === "battlefield" && land.tapped && land.controllerId === me.controllerId && /\bLand\b/i.test(this.cardDatabase.getById(land.cardId)?.type ?? ""));
    }
    if (ability.targeting === "wall") {
      const wall = target.kind === "creature" && this.state.cards[target.instanceId];
      return Boolean(wall && wall.zone === "battlefield" && isWall(this.#effective(wall)) && !hasProtectionFrom(this.#effective(wall), this.cardDatabase.getById(sourceCardId)));
    }
    if (ability.targeting === "permanent_of_color") {
      const permanent = target.kind === "permanent" && this.state.cards[target.instanceId];
      const definition = permanent && this.#effective(permanent);
      return Boolean(permanent && permanent.zone === "battlefield" && (definition.color ?? []).includes(ability.effect.color));
    }
    if (ability.targeting === "opponent_player") {
      return target.kind === "player" && target.playerId === this.state.getOpponent(this.state.turn.activePlayerId)?.id;
    }
    if (ability.targeting === "player_or_creature") {
      if (target.kind === "player") return Boolean(this.state.getPlayer(target.playerId));
      if (target.kind !== "creature") return false;
      const creature = this.state.cards[target.instanceId];
      const definition = this.#effective(creature);
      return Boolean(creature && creature.zone === "battlefield" && /\bCreature\b/i.test(definition?.type ?? "") &&
        !hasProtectionFrom(definition, this.cardDatabase.getById(sourceCardId)));
    }
    if (ability.targeting === "enchanted_creature") {
      const source = sourceInstanceId && this.state.cards[sourceInstanceId];
      const creature = target.kind === "creature" && this.state.cards[target.instanceId];
      const creatureDefinition = this.#effective(creature || null);
      return Boolean(source && source.zone === "battlefield" && source.cardId === sourceCardId &&
        creature && creature.zone === "battlefield" && /\bCreature\b/i.test(creatureDefinition?.type ?? "") &&
        !hasProtectionFrom(creatureDefinition, this.cardDatabase.getById(sourceCardId)) &&
        source.attachedToInstanceId === creature.instanceId);
    }
    if (target.kind !== "creature" && target.kind !== "permanent") return false;
    const instance = this.state.cards[target.instanceId];
    const definition = instance && this.cardDatabase.getById(instance.cardId);
    if (!instance || instance.zone !== "battlefield" || !definition) return false;
    if (ability.targeting === "tapped_creature") {
      return target.kind === "creature" && instance.tapped && /\bCreature\b/i.test(definition.type ?? "");
    }
    if (ability.targeting === "artifact_creature_land") {
      return target.kind === "permanent" && /^(Artifact|Creature|Land)\b/i.test(definition.type ?? "");
    }
    return false;
  }

  getLegalActions(playerId) {
    if (this.state.priority?.open) {
      const pass = this.priorityManager.getLegalActions(playerId);
      if (!pass.length) return [];
      return [...this.actionGenerator.getPriorityResponseActions(playerId, this.state.priority.window), ...pass];
    }
    return this.actionGenerator.getLegalActions(playerId);
  }

  dispatch(playerId, command) {
    if (!command || typeof command !== "object" || typeof command.type !== "string") {
      return this.#reject("Comando non valido.");
    }
    const action = this.getLegalActions(playerId).find(candidate =>
      candidate.type === command.type &&
      (candidate.type === "pay_upkeep" || candidate.type === "decline_upkeep"
        ? candidate.obligationId === command.obligationId
        : candidate.type === "play_land" || candidate.type === "cast_permanent" || candidate.type === "tap_creature" || candidate.type === "declare_attacker"
        ? candidate.instanceId === command.instanceId && (candidate.x ?? null) === (command.x ?? null) && (candidate.target ? JSON.stringify(candidate.target) === JSON.stringify(command.target) : !command.target)
        : candidate.type === "cast_instant" || candidate.type === "cast_sorcery"
          ? candidate.instanceId === command.instanceId && (candidate.x ?? null) === (command.x ?? null) && (candidate.target?.kind === "none" ? (!command.target || command.target.kind === "none") : JSON.stringify(candidate.target) === JSON.stringify(command.target))
        : candidate.type === "activate_ability"
          ? candidate.instanceId === command.instanceId && candidate.abilityKey === command.abilityKey && candidate.chosenColor === command.chosenColor &&
            (candidate.target ? JSON.stringify(candidate.target) === JSON.stringify(command.target) : !command.target)
          : candidate.type === "activate_prevention" || candidate.type === "activate_forcefield"
            ? candidate.instanceId === command.instanceId && candidate.sourceInstanceId === command.sourceInstanceId
          : candidate.type === "tap_basic_land_for_mana"
          ? candidate.instanceId === command.instanceId && candidate.color === command.color
        : candidate.type === "discard_card"
          ? candidate.instanceId === command.instanceId
          : candidate.type === "declare_blocker"
          ? candidate.attackerInstanceId === command.attackerInstanceId && candidate.blockerInstanceId === command.blockerInstanceId
          : true)
    );
    if (!action) return this.#reject("Azione non legale nello stato corrente.");

    if (action.type === "pass_priority") {
      try {
        const result = this.priorityManager.pass(playerId);
        const events = [{ type: "priority_passed", playerId, window: this.state.priority.window ?? result.window }];
        let combatResult = null;
        if (result.status === "stack_item_resolved") {
          events.push({ type: "stack_item_resolved", stackItemId: result.item.id, kind: result.item.kind });
          events.push(...(result.resolved ?? []));
        }
        if (result.status === "priority_window_closed") {
          events.push({ type: "priority_window_closed", window: result.window });
          if (result.window === "after_attackers") {
            this.state.turn.phase = "declare_blockers";
            this.state.turn.phaseIndex = this.state.phaseSequence.indexOf("declare_blockers");
            events.push({ type: "blockers_declaration_started", playerId: this.state.getOpponent(this.state.turn.activePlayerId).id });
          } else if (result.window === "after_blockers") {
            combatResult = this.#resolveCombat(this.state.getOpponent(this.state.turn.activePlayerId).id);
            if (!combatResult.ok) return combatResult;
            events.push(...combatResult.events);
          }
        }
        for (const event of events) this.state.addLog(event);
        const nextPlayer = this.state.priority.open ? this.state.priority.playerId :
          (this.state.turn.phase === "declare_blockers" ? this.state.getOpponent(this.state.turn.activePlayerId).id : this.state.turn.activePlayerId);
        return { ok: true, events, legalActions: combatResult?.legalActions ?? this.getLegalActions(nextPlayer) };
      } catch (error) { return this.#reject(error.message); }
    }

    if (action.type === "advance_phase") {
      try {
        const result = this.turnManager.advancePhase();
        return {
          ok: true,
          events: result.events ?? [{ type: result.newTurn ? "turn_changed" : "phase_changed", ...result }],
          legalActions: this.getLegalActions(this.state.turn.activePlayerId)
        };
      } catch (error) {
        return this.#reject(error.message);
      }
    }

    if (action.type === "pay_upkeep" || action.type === "decline_upkeep") {
      try {
        const events = this.turnManager.resolveUpkeep(playerId, action.obligationId, action.type === "pay_upkeep");
        return { ok: true, events, legalActions: this.getLegalActions(playerId) };
      } catch (error) { return this.#reject(error.message); }
    }

    if (action.type === "discard_card") {
      try {
        const event = this.turnManager.discard(playerId, action.instanceId);
        return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
      } catch (error) { return this.#reject(error.message); }
    }

    if (action.type === "play_land") {
      try {
        const player = this.state.getPlayer(playerId);
        const landsAlreadyPlayed = player.landsPlayedThisTurn;
        const instance = this.zoneManager.move(action.instanceId, "battlefield", { controllerId: playerId });
        player.landsPlayedThisTurn += 1;
        const events = [{ type: "land_played", playerId, instanceId: instance.instanceId, cardId: instance.cardId,
          landNumberThisTurn: player.landsPlayedThisTurn }];
        // Fastbond (LEA-192): each controlled copy deals 1 damage for each
        // land played beyond the first in the current turn. This prototype
        // resolves the trigger immediately after the land enters play.
        if (landsAlreadyPlayed >= 1) {
          const fastbonds = player.zones.battlefield
            .map(id => this.state.cards[id])
            .filter(permanent => permanent?.zone === "battlefield" && permanent.controllerId === playerId && permanent.cardId === "LEA-192");
          for (const fastbond of fastbonds) {
            player.life -= 1;
            events.push({ type: "fastbond_damage", playerId, instanceId: fastbond.instanceId,
              landInstanceId: instance.instanceId, amount: 1, life: player.life });
          }
          if (player.life <= 0) {
            this.state.status = "finished";
            this.state.winnerId = this.state.getOpponent(playerId).id;
            events.push({ type: "player_lost", playerId, winnerId: this.state.winnerId });
          }
        }
        // Ankh of Mishra (LEA-230): 2 damage to whoever puts a land into play.
        for (const ankh of Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-230")) {
          if (this.state.status === "in_progress") this.#damagePlayer(playerId, 2, events, "ankh_of_mishra_damage");
        }
        for (const event of events) this.state.addLog(event);
        return { ok: true, events, legalActions: this.getLegalActions(playerId) };
      } catch (error) {
        return this.#reject(error.message);
      }
    }

    if (action.type === "declare_attacker") {
      const instance = this.state.cards[action.instanceId];
      const attackerDefinition = this.#effective(instance);
      if (!hasAbility(attackerDefinition, "Vigilance")) instance.tapped = true;
      this.state.combat.attackers.push(action.instanceId);
      instance.attackedTurn = this.state.turn.number;
      const event = { type: "attacker_declared", playerId, instanceId: action.instanceId };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }
    if (action.type === "finish_attackers") {
      const event = { type: "attackers_confirmed", playerId, attackers: [...this.state.combat.attackers] };
      this.priorityManager.openWindow("after_attackers", this.state.getOpponent(playerId).id);
      this.state.addLog(event);
      const windowEvent = { type: "priority_window_opened", window: "after_attackers", firstPlayerId: this.state.priority.playerId };
      this.state.addLog(windowEvent);
      return { ok: true, events: [event, windowEvent], legalActions: this.getLegalActions(this.state.priority.playerId) };
    }
    if (action.type === "declare_blocker") {
      const existing = this.state.combat.blockers[action.attackerInstanceId];
      const assigned = Array.isArray(existing) ? existing : existing ? [existing] : [];
      this.state.combat.blockers[action.attackerInstanceId] = [...assigned, action.blockerInstanceId];
      const event = { type: "blocker_declared", playerId, attackerInstanceId: action.attackerInstanceId, blockerInstanceId: action.blockerInstanceId, blockerCount: assigned.length + 1 };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }
    if (action.type === "finish_blockers") {
      this.priorityManager.openWindow("after_blockers", this.state.turn.activePlayerId);
      const event = { type: "blockers_confirmed", playerId, blockers: Object.fromEntries(Object.entries(this.state.combat.blockers).map(([id, value]) => [id, Array.isArray(value) ? [...value] : value ? [value] : []])) };
      const windowEvent = { type: "priority_window_opened", window: "after_blockers", firstPlayerId: this.state.priority.playerId };
      this.state.addLog(event); this.state.addLog(windowEvent);
      return { ok: true, events: [event, windowEvent], legalActions: this.getLegalActions(this.state.priority.playerId) };
    }
    if (action.type === "cast_sorcery") return this.#castSorcery(playerId, action);
    if (action.type === "cast_instant") return this.#castInstant(playerId, action);
    if (action.type === "cast_permanent") return this.#castPermanent(playerId, action);
    if (action.type === "activate_ability") return this.#activateAbility(playerId, action);
    if (action.type === "activate_prevention") return this.#activatePrevention(playerId, action);
    if (action.type === "activate_forcefield") return this.#activateForcefield(playerId, action);
    if (action.type === "tap_basic_land_for_mana") {
      const land = this.state.cards[action.instanceId];
      if (!land || land.zone !== "battlefield" || land.controllerId !== playerId || land.tapped || !["W", "U", "B", "R", "G"].includes(action.color)) {
        return this.#reject("Terra base non disponibile per produrre mana.");
      }
      land.tapped = true;
      this.manaManager.addMana(playerId, action.color, 1);
      const event = { type: "basic_land_tapped_for_mana", playerId, instanceId: land.instanceId, color: action.color, amount: 1 };
      const events = [event, ...this.#onLandTapped(playerId, land, action.color)];
      for (const e of events) this.state.addLog(e);
      return { ok: true, events, legalActions: this.getLegalActions(playerId) };
    }

    if (action.type === "return_nether_shadow") {
      const shadow = this.state.cards[action.instanceId];
      if (!shadow || shadow.zone !== "graveyard" || !this.manaManager.pay(playerId, "{B}{B}").paid) return this.#reject("Nether Shadow non può tornare in gioco.");
      this.zoneManager.move(shadow.instanceId, "battlefield");
      shadow.controllerId = playerId; shadow.enteredBattlefieldTurn = this.state.turn.number;
      const event = { type: "nether_shadow_returned", playerId, instanceId: shadow.instanceId };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }
    if (action.type === "skip_turn_untap_vault") {
      for (const vault of Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-274" && c.controllerId === playerId)) vault.tapped = false;
      this.state.declineDraw = { playerId, turn: this.state.turn.number };
      const start = this.state.turn.number;
      for (let i = 0; i < 20 && this.state.turn.number === start && this.state.status === "in_progress"; i++) this.turnManager.advancePhase();
      const event = { type: "turn_skipped_time_vault", playerId };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(this.state.turn.activePlayerId) };
    }
    if (action.type === "decline_draw") {
      this.state.declineDraw = { playerId, turn: this.state.turn.number };
      this.state.sanctuary = { playerId, throughTurn: this.state.turn.number + 1 };
      const event = { type: "island_sanctuary_declined_draw", playerId };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }
    if (action.type === "channel_mana") {
      const channel = this.state.channelTurn;
      if (channel?.turn !== this.state.turn.number || channel.playerId !== playerId) return this.#reject("Channel non è attivo.");
      this.state.getPlayer(playerId).life -= 1;
      this.manaManager.addMana(playerId, "C", 1);
      const event = { type: "channel_mana_added", playerId, color: "C", life: this.state.getPlayer(playerId).life };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }

    if (action.type === "tap_creature") {
      const instance = this.state.cards[action.instanceId];
      instance.tapped = true;
      const event = { type: "creature_tapped", playerId, instanceId: instance.instanceId, cardId: instance.cardId };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    }
    return this.#reject("Tipo di azione non implementato.");
  }

  #activateAbility(playerId, action) {
    const before = this.state.snapshot();
    try {
      const ability = this.activatedAbilityRegistry.getByKey(action.cardId, action.abilityKey);
      const instance = this.state.cards[action.instanceId];
      if (!ability || !instance || instance.zone !== "battlefield" || instance.controllerId !== playerId ||
          (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) ||
          (ability.effect.type === "untap_self" ? !instance.tapped : (ability.cost.tap && instance.tapped))) throw new Error("Fonte o costo dell'abilità non valido.");
      if (ability.effect.type === "counter_spell_of_color") {
        const item = this.state.priority?.open && this.state.priority.stack.find(i => i.id === action.target?.stackItemId);
        const spellDefinition = item && this.cardDatabase.getById(item.payload.cardId);
        if (!item || !(spellDefinition?.color ?? []).includes(ability.effect.color)) throw new Error("Bersaglio non valido.");
        if (!this.manaManager.pay(playerId, ability.cost.mana).paid) throw new Error("Mana insufficiente per attivare l'abilità.");
        const events = counterStackSpell({ state: this.state, zoneManager: this.zoneManager, card: this.cardDatabase.getById(action.cardId) }, action.target);
        for (const event of events) this.state.addLog(event);
        return { ok: true, events, legalActions: this.getLegalActions(playerId) };
      }
      if (ability.effect.type === "untap_self") {
        if (!instance.tapped || ability.cost.tap || ability.cost.sacrifice) throw new Error("Il permanente non può essere STAPpato con questa abilità.");
        if (ability.cost.mana) {
          const payment = this.manaManager.pay(playerId, ability.cost.mana);
          if (!payment.paid) throw new Error("Mana insufficiente per STAPpare il permanente.");
        }
        instance.tapped = false;
        const event = { type: "permanent_untapped_by_ability", playerId, instanceId: instance.instanceId,
          cardId: instance.cardId, abilityKey: ability.abilityKey, manaCost: ability.cost.mana ?? "" };
        this.state.addLog(event);
        return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
      }
      if (ability.isManaAbility) {
        const sourceDefinition = this.cardDatabase.getById(instance.cardId);
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && instance.enteredBattlefieldTurn >= this.state.turn.number) {
          throw new Error("Una creatura non può attivare un'abilità con TAP nel turno in cui è entrata sotto il tuo controllo.");
        }
        if (ability.cost.sacrifice && instance.zone !== "battlefield") throw new Error("La fonte da sacrificare non è sul campo di battaglia.");
        if (!this.manaManager.canPay(playerId, ability.cost.mana ?? "")) throw new Error("Mana insufficiente per attivare l'abilità.");
        const allowedColors = Array.isArray(ability.effect.colors) ? ability.effect.colors :
          ability.effect.color === "any_color" ? ["W", "U", "B", "R", "G"] : [ability.effect.color];
        const color = action.chosenColor ?? ability.effect.color;
        if (!allowedColors.includes(color)) throw new Error("Scegli un colore di mana consentito dall'abilità.");
        if (ability.cost.mana) {
          const payment = this.manaManager.pay(playerId, ability.cost.mana);
          if (!payment.paid) throw new Error("Mana insufficiente per attivare l'abilità.");
        }
        if (ability.cost.tap) instance.tapped = true;
        if (ability.cost.sacrifice) this.zoneManager.move(action.instanceId, "graveyard");
        this.manaManager.addMana(playerId, color, ability.effect.amount);
        const event = { type: "mana_ability_resolved", playerId, instanceId: action.instanceId,
          cardId: action.cardId, abilityKey: action.abilityKey, cost: { ...ability.cost }, manaAdded: { color, amount: ability.effect.amount } };
        this.state.addLog(event);
        return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
      }
      if (!this.state.priority.open) this.priorityManager.openWindow("ability_resolution", playerId);
      if (this.state.priority.playerId !== playerId) throw new Error("Il giocatore non ha la priorità per attivare l'abilità.");
      if (!this.#isActivatedTargetLegal(ability, action.cardId, action.target, action.instanceId)) {
        throw new Error("Bersaglio dell'abilità non legale.");
      }
      if (ability.cost.mana) {
        const payment = this.manaManager.pay(playerId, ability.cost.mana);
        if (!payment.paid) throw new Error("Mana insufficiente per attivare l'abilità.");
      }
      if (ability.cost.tap) instance.tapped = true;
      if (ability.cost.sacrifice) this.zoneManager.move(action.instanceId, "graveyard");
      const item = this.priorityManager.addToStack(playerId, "activated_ability", {
        cardId: action.cardId, sourceInstanceId: action.instanceId, controllerId: playerId,
        abilityKey: action.abilityKey, target: action.target
      });
      const events = [
        { type: "activated_ability_activated", playerId, sourceInstanceId: action.instanceId, cardId: action.cardId,
          abilityKey: action.abilityKey, cost: { ...ability.cost } },
        { type: "activated_ability_added_to_stack", playerId, stackItemId: item.id, target: action.target }
      ];
      for (const event of events) this.state.addLog(event);
      return { ok: true, events, legalActions: this.getLegalActions(this.state.priority.playerId) };
    } catch (error) {
      this.state.restore(before);
      return this.#reject(error.message);
    }
  }

  #activatePrevention(playerId, action) {
    const before = this.state.snapshot();
    try {
      const ability = this.preventionAbilityRegistry.get(action.cardId);
      const enchantment = this.state.cards[action.instanceId];
      const source = this.state.cards[action.sourceInstanceId];
      const sourceDefinition = source && this.cardDatabase.getById(source.cardId);
      if (!ability || !enchantment || enchantment.zone !== "battlefield" || enchantment.controllerId !== playerId ||
          !source || source.zone !== "battlefield" || source.controllerId === playerId || !sourceDefinition?.color?.includes(ability.sourceColor)) {
        throw new Error("Fonte o abilità di prevenzione non valida.");
      }
      const payment = this.manaManager.pay(playerId, ability.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per attivare la prevenzione.");
      const shield = { id: `shield-${this.state.preventionShields.length + 1}`, playerId,
        sourceInstanceId: source.instanceId, sourceColor: ability.sourceColor, turn: this.state.turn.number, consumed: false };
      this.state.preventionShields.push(shield);
      const event = { type: "damage_prevention_activated", playerId, sourceInstanceId: source.instanceId,
        sourceColor: ability.sourceColor, manaCost: ability.manaCost, shieldId: shield.id };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    } catch (error) { this.state.restore(before); return this.#reject(error.message); }
  }

  #activateForcefield(playerId, action) {
    const before = this.state.snapshot();
    try {
      const ability = this.preventionAbilityRegistry.get(action.cardId);
      const artifact = this.state.cards[action.instanceId];
      const attacker = this.state.cards[action.sourceInstanceId];
      const assigned = this.state.combat.blockers[action.sourceInstanceId];
      const blockers = Array.isArray(assigned) ? assigned : assigned ? [assigned] : [];
      if (!ability || ability.mode !== "forcefield" || !artifact || artifact.zone !== "battlefield" ||
          artifact.controllerId !== playerId || !attacker || attacker.zone !== "battlefield" ||
          !this.state.combat.attackers.includes(attacker.instanceId) || blockers.length ||
          attacker.controllerId === playerId || playerId !== this.state.getOpponent(this.state.turn.activePlayerId).id ||
          this.state.priority.window !== "after_blockers") {
        throw new Error("Attivazione di Forcefield non legale: scegli una creatura attaccante non bloccata.");
      }
      const payment = this.manaManager.pay(playerId, ability.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per attivare Forcefield.");
      const shield = { id: `shield-${this.state.preventionShields.length + 1}`, playerId,
        sourceInstanceId: attacker.instanceId, turn: this.state.turn.number, consumed: false, reduceToOne: true };
      this.state.preventionShields.push(shield);
      const event = { type: "forcefield_activated", playerId, sourceInstanceId: attacker.instanceId,
        manaCost: ability.manaCost, shieldId: shield.id };
      this.state.addLog(event);
      return { ok: true, events: [event], legalActions: this.getLegalActions(playerId) };
    } catch (error) { this.state.restore(before); return this.#reject(error.message); }
  }

  #castInstant(playerId, action) {
    const before = this.state.snapshot();
    try {
      const proactive = !this.state.priority?.open;
      if (proactive ? (this.state.priority?.stack.length || playerId !== this.state.turn.activePlayerId)
                    : this.state.priority.playerId !== playerId) {
        throw new Error("Un istantaneo può essere lanciato soltanto quando il giocatore ha priorità.");
      }
      if (proactive) this.priorityManager.openWindow("spell_resolution", playerId);
      const definition = this.cardDatabase.getById(action.cardId);
      const instance = this.state.cards[action.instanceId];
      if (!definition || !/^Instant\b/i.test(definition.type ?? "") || !this.spellRegistry.has(action.cardId) ||
          !instance || instance.zone !== "hand" || instance.ownerId !== playerId ||
          this.state.priority.stack.some(item => item.kind === "instant_spell" && item.payload.instanceId === action.instanceId)) {
        throw new Error("Istantaneo non disponibile o non supportato.");
      }
      const payment = this.manaManager.pay(playerId, action.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per pagare il costo.");
      const item = this.priorityManager.addToStack(playerId, "instant_spell", {
        cardId: action.cardId, instanceId: action.instanceId, casterId: playerId,
        targets: action.target?.kind === "none" ? [] : [action.target], x: action.x
      });
      this.#onSpellCast(action.cardId);
      const events = [
        { type: "spell_cast", playerId, cardId: action.cardId, instanceId: action.instanceId, manaCost: action.manaCost },
        { type: "spell_added_to_stack", playerId, cardId: action.cardId, instanceId: action.instanceId, stackItemId: item.id, target: action.target }
      ];
      for (const event of events) this.state.addLog(event);
      return { ok: true, events, legalActions: this.getLegalActions(this.state.priority.playerId) };
    } catch (error) {
      this.state.restore(before);
      return this.#reject(error.message);
    }
  }

  #castSorcery(playerId, action) {
    const before = this.state.snapshot();
    try {
      const definition = this.cardDatabase.getById(action.cardId);
      const instance = this.state.cards[action.instanceId];
      if (!definition || !/^Sorcery\b/i.test(definition.type ?? "") || !this.spellRegistry.has(action.cardId) ||
          !instance || instance.zone !== "hand" || instance.ownerId !== playerId ||
          this.state.priority.stack.length !== 0 || this.state.priority.open) {
        throw new Error("La stregoneria non è disponibile o non può essere lanciata in questa situazione.");
      }
      const payment = this.manaManager.pay(playerId, action.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per pagare il costo.");
      this.priorityManager.openWindow("spell_resolution", playerId);
      const item = this.priorityManager.addToStack(playerId, "sorcery_spell", {
        cardId: action.cardId, instanceId: action.instanceId, casterId: playerId, targets: action.target ? [action.target] : [], x: action.x
      });
      this.#onSpellCast(action.cardId);
      const events = [
        { type: "spell_cast", playerId, cardId: action.cardId, instanceId: action.instanceId, manaCost: action.manaCost },
        { type: "spell_added_to_stack", playerId, cardId: action.cardId, instanceId: action.instanceId, stackItemId: item.id }
      ];
      for (const event of events) this.state.addLog(event);
      return { ok: true, events, legalActions: this.getLegalActions(this.state.priority.playerId) };
    } catch (error) {
      this.state.restore(before);
      return this.#reject(error.message);
    }
  }


  #resolveCombat(defendingPlayerId) {
    const attackingPlayerId = this.state.getOpponent(defendingPlayerId).id;
    const events = [];
    const getCombatant = id => {
      const instance = this.state.cards[id];
      if (!instance || instance.zone !== "battlefield" || this.state.combat.removedFromCombat?.includes(id)) return null;
      const definition = this.#effective(instance);
      const stats = getEffectiveStats(instance, definition, { state: this.state, cardDatabase: this.cardDatabase });
      return stats ? { instance, definition, stats } : null;
    };
    const destroyLethal = () => {
      for (const [id, instance] of Object.entries(this.state.cards)) {
        if (instance.zone !== "battlefield") continue;
        const definition = this.cardDatabase.getById(instance.cardId);
        const stats = getEffectiveStats(instance, definition, { state: this.state, cardDatabase: this.cardDatabase });
        if (stats && stats.toughness <= 0) {
          this.zoneManager.move(id, "graveyard");
          events.push({ type: "creature_put_into_graveyard_zero_toughness", instanceId: id, cardId: instance.cardId });
        } else if (stats && instance.markedDamage >= stats.toughness) {
          const outcome = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager, instance, reason: "combat_damage" });
          events.push(...outcome.events);
        }
      }
    };
    const applyDamage = (source, target, amount) => {
      if (amount <= 0) return;
      if (this.state.fogTurn === this.state.turn.number) return; // Fog: no combat damage this turn
      if (target.kind === "player" && this.state.sanctuary?.playerId === target.playerId && this.state.turn.number <= this.state.sanctuary.throughTurn &&
          !hasAbility(source.definition, "Flying") && !hasAbility(source.definition, "Islandwalk")) return; // Island Sanctuary
      if (target.kind === "player") { // Veteran Bodyguard (LEA-041): while untapped, damage from unblocked creatures goes to it instead
        const guard = Object.values(this.state.cards).find(c => c.zone === "battlefield" && c.cardId === "LEA-041" && c.controllerId === target.playerId && !c.tapped);
        if (guard) { target = { kind: "creature", instanceId: guard.instanceId }; events.push({ type: "damage_redirected_to_bodyguard", instanceId: guard.instanceId }); }
      }
      if (target.kind === "creature") {
        const targetInstance = this.state.cards[target.instanceId];
        const targetDefinition = targetInstance && this.cardDatabase.getById(targetInstance.cardId);
        if (targetDefinition && hasProtectionFrom(targetDefinition, source.definition)) return;
      }
      if (target.kind === "player") {
        const shield = this.state.preventionShields.find(item => !item.consumed && item.playerId === target.playerId && item.sourceInstanceId === source.instance.instanceId && item.turn === this.state.turn.number);
        if (shield) {
          shield.consumed = true;
          if (shield.reduceToOne) {
            const prevented = Math.max(0, amount - 1);
            const player = this.state.getPlayer(target.playerId);
            player.life -= Math.min(amount, 1);
            events.push({ type: "forcefield_damage_reduced", playerId: target.playerId, sourceInstanceId: source.instance.instanceId,
              damageDealt: Math.min(amount, 1), damagePrevented: prevented, shieldId: shield.id });
            if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = attackingPlayerId; }
            return;
          }
          events.push({ type: "combat_damage_prevented", playerId: target.playerId, sourceInstanceId: source.instance.instanceId, amount, shieldId: shield.id });
          return;
        }
        const player = this.state.getPlayer(target.playerId);
        amount = absorbDamage(this.state, "player", player.id, amount);
        player.life -= amount;
        events.push({ type: "combat_damage_to_player", playerId: target.playerId, amount, sourceInstanceId: source.instance.instanceId });
        if (source.instance.cardId === "LEA-112" && player.zones.hand.length) { // Hypnotic Specter: random discard
          const discardId = player.zones.hand[Math.floor(Math.random() * player.zones.hand.length)];
          this.zoneManager.move(discardId, "graveyard");
          events.push({ type: "card_discarded_at_random", playerId: target.playerId, instanceId: discardId, sourceInstanceId: source.instance.instanceId });
        }
        if (player.life <= 0) { this.state.status = "finished"; this.state.winnerId = attackingPlayerId; }
      } else {
        const targetInstance = this.state.cards[target.instanceId];
        if (targetInstance?.zone === "battlefield") {
          targetInstance.markedDamage += absorbDamage(this.state, "creature", targetInstance.instanceId, amount);
          if (source.instance.cardId === "LEA-127") (source.instance.damagedCreatureIds ??= []).push(targetInstance.instanceId);
          events.push({ type: "combat_damage_to_creature", sourceInstanceId: source.instance.instanceId, targetInstanceId: target.instanceId, amount });
        }
      }
    };

    const pairs = this.state.combat.attackers.map(attackerId => {
      const assigned = this.state.combat.blockers[attackerId];
      return { attackerId, blockerIds: Array.isArray(assigned) ? [...assigned] : assigned ? [assigned] : [] };
    });

    // Banding (attackers): banded attackers are blocked together and the attacking player assigns the blockers' damage among them.
    const bandBlockerTarget = new Map();
    const ctxStats = { state: this.state, cardDatabase: this.cardDatabase };
    const bandAttackers = pairs.filter(p => { const c = this.state.cards[p.attackerId]; return c && hasAbility(this.#effective(c), "Banding"); });
    if (bandAttackers.length > 1 && bandAttackers.some(p => p.blockerIds.length)) {
      const union = [...new Set(bandAttackers.flatMap(p => p.blockerIds))];
      for (const p of bandAttackers) p.blockerIds = [...union];
      const remain = new Map(bandAttackers.map(p => { const c = this.state.cards[p.attackerId]; return [p.attackerId, (getEffectiveStats(c, this.#effective(c), ctxStats)?.toughness ?? 0) - c.markedDamage]; }));
      for (const b of union) {
        const bc = this.state.cards[b]; const power = bc ? (getEffectiveStats(bc, this.#effective(bc), ctxStats)?.power ?? 0) : 0;
        const best = [...remain.entries()].sort((x, y) => y[1] - x[1])[0][0];
        bandBlockerTarget.set(b, best); remain.set(best, remain.get(best) - power);
      }
    }
    const bandSkip = (blocker, pair) => bandBlockerTarget.has(blocker.instance.instanceId) && bandBlockerTarget.get(blocker.instance.instanceId) !== pair.attackerId;

    // Damage assignment follows the order in which blockers were declared.
    // In the absence of a dedicated ordering UI this is a deterministic rule.
    const assignAttackerDamage = (attacker, blockerIds, amount) => {
      let remaining = Math.max(0, amount);
      const liveBlockers = blockerIds.map(getCombatant).filter(Boolean);
      if (!liveBlockers.length) {
        if (blockerIds.length === 0 || hasAbility(attacker.definition, "Trample")) {
          applyDamage(attacker, { kind: "player", playerId: defendingPlayerId }, remaining);
        }
        return;
      }
      if (liveBlockers.some(b => hasAbility(b.definition, "Banding"))) { // Banding (blockers): the defending player assigns the attacker's damage
        liveBlockers.sort((x, y) => (y.stats.toughness - y.instance.markedDamage) - (x.stats.toughness - x.instance.markedDamage));
      }
      let lastDamagedBlocker = liveBlockers[liveBlockers.length - 1];
      for (const blocker of liveBlockers) {
        if (remaining <= 0) break;
        const lethal = Math.max(0, blocker.stats.toughness - blocker.instance.markedDamage);
        const assigned = Math.min(remaining, lethal);
        if (assigned > 0) {
          applyDamage(attacker, { kind: "creature", instanceId: blocker.instance.instanceId }, assigned);
          remaining -= assigned;
        }
      }
      if (remaining > 0) {
        if (hasAbility(attacker.definition, "Trample")) {
          applyDamage(attacker, { kind: "player", playerId: defendingPlayerId }, remaining);
        } else if (lastDamagedBlocker) {
          applyDamage(attacker, { kind: "creature", instanceId: lastDamagedBlocker.instance.instanceId }, remaining);
        }
      }
    };

    // Cockatrice / Thicket Basilisk: non-wall creatures on the other side of a block are destroyed (decided from pre-damage power).
    const stoneKills = new Set();
    for (const pair of pairs) {
      const attacker = getCombatant(pair.attackerId);
      const blockers = pair.blockerIds.map(getCombatant).filter(Boolean);
      if (!attacker) continue;
      const stones = c => ["LEA-189", "LEA-218"].includes(c.instance.cardId) && c.stats.power > 0;
      if (stones(attacker)) for (const b of blockers) if (!isWall(b.definition)) stoneKills.add(b.instance.instanceId);
      if (!isWall(attacker.definition) && blockers.some(stones)) stoneKills.add(attacker.instance.instanceId);
    }

    // First-strike damage step: all first-strike sources assign damage together.
    const firstStrikeDamage = [];
    for (const pair of pairs) {
      const attacker = getCombatant(pair.attackerId);
      if (!attacker) continue;
      const blockers = pair.blockerIds.map(getCombatant).filter(Boolean);
      const attackerFirst = hasAbility(attacker.definition, "First strike");
      if (pair.blockerIds.length === 0) {
        if (attackerFirst) firstStrikeDamage.push({ source: attacker, target: { kind: "player", playerId: defendingPlayerId }, amount: Math.max(0, attacker.stats.power) });
      } else {
        if (attackerFirst) firstStrikeDamage.push({ source: attacker, assignTo: pair.blockerIds, amount: Math.max(0, attacker.stats.power) });
        for (const blocker of blockers) {
          if (hasAbility(blocker.definition, "First strike") && !bandSkip(blocker, pair)) {
            firstStrikeDamage.push({ source: blocker, target: { kind: "creature", instanceId: pair.attackerId }, amount: Math.max(0, blocker.stats.power) });
          }
        }
      }
    }
    for (const item of firstStrikeDamage) {
      if (item.assignTo) assignAttackerDamage(item.source, item.assignTo, item.amount);
      else applyDamage(item.source, item.target, item.amount);
    }
    if (firstStrikeDamage.length) destroyLethal();

    // Regular damage step. First-strike creatures do not deal damage again.
    for (const pair of pairs) {
      const attacker = getCombatant(pair.attackerId);
      const blockers = pair.blockerIds.map(getCombatant).filter(Boolean);
      const attackerFirst = attacker && hasAbility(attacker.definition, "First strike");
      if (pair.blockerIds.length === 0) {
        if (attacker && !attackerFirst) applyDamage(attacker, { kind: "player", playerId: defendingPlayerId }, Math.max(0, attacker.stats.power));
        continue;
      }
      for (const blocker of blockers) {
        if (!hasAbility(blocker.definition, "First strike") && attacker && !bandSkip(blocker, pair)) {
          let power = Math.max(0, blocker.stats.power);
          if (blocker.instance.cardId === "LEA-179" || (blocker.instance.modifiers ?? []).some(m => m.blocksAll)) { // Two-Headed Giant divides its damage between the attackers it blocks
            const mine = pairs.filter(p => p.blockerIds.includes(blocker.instance.instanceId)).map(p => p.attackerId);
            if (mine.length > 1) power = Math.floor(power / mine.length) + (mine[0] === pair.attackerId ? power % mine.length : 0);
          }
          applyDamage(blocker, { kind: "creature", instanceId: pair.attackerId }, power);
        }
      }
      if (attacker && !attackerFirst) assignAttackerDamage(attacker, pair.blockerIds, Math.max(0, attacker.stats.power));
    }
    destroyLethal();
    const participants = new Set([...this.state.combat.attackers, ...Object.values(this.state.combat.blockers).flatMap(v => Array.isArray(v) ? v : v ? [v] : [])]);
    for (const beast of Object.values(this.state.cards)) { // Clockwork Beast: lose one counter after attacking or blocking
      if (beast.zone !== "battlefield" || beast.cardId !== "LEA-236" || !(participants.has(beast.instanceId))) continue;
      const counters = beast.modifiers?.find(m => m.clockworkCounters);
      if (counters && counters.power > 0) counters.power -= 1;
    }
    for (const card of Object.values(this.state.cards)) {
      if (card.zone !== "battlefield") continue;
      card.modifiers ??= [];
      if (card.cardId === "LEA-127" && card.damagedCreatureIds?.length) { // Sengir Vampire: +1/+1 for each creature it damaged that died
        const n = card.damagedCreatureIds.filter(id => this.state.cards[id]?.zone !== "battlefield").length;
        if (n) { card.modifiers.push({ power: n, toughness: n, duration: "permanent" }); events.push({ type: "sengir_counters", instanceId: card.instanceId, amount: n }); }
      }
      card.damagedCreatureIds = [];
      if (card.cardId === "LEA-195" && card.markedDamage > 0) { // Fungusaur: damaged but not destroyed
        card.modifiers.push({ power: 1, toughness: 1, duration: "permanent" }); events.push({ type: "fungusaur_counter", instanceId: card.instanceId });
      }
    }
    for (const id of stoneKills) {
      const victim = this.state.cards[id];
      if (victim?.zone === "battlefield") events.push(...regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zoneManager, instance: victim, reason: "stoning" }).events);
    }
    this.state.combat = { attackers: [], blockers: {}, removedFromCombat: [] };
    this.state.turn.phase = "combat_damage";
    this.state.turn.phaseIndex = this.state.phaseSequence.indexOf("combat_damage");
    events.unshift({ type: "combat_damage_resolved" });
    for (const event of events) this.state.addLog(event);
    return { ok: true, events, legalActions: this.getLegalActions(attackingPlayerId) };
  }

  #castPermanent(playerId, action) {
    const before = this.state.snapshot();
    try {
      const definition = this.cardDatabase.getById(action.cardId);
      const instance = this.state.cards[action.instanceId];
      if (!definition || !instance || instance.zone !== "hand" || instance.ownerId !== playerId ||
          this.state.priority.open || this.state.priority.stack.length !== 0) {
        throw new Error("Il permanente non è disponibile o non può essere lanciato in questa situazione.");
      }
      const payment = this.manaManager.pay(playerId, action.manaCost);
      if (!payment.paid) throw new Error("Mana insufficiente per pagare il costo.");
      this.priorityManager.openWindow("spell_resolution", playerId);
      const item = this.priorityManager.addToStack(playerId, "permanent_spell", {
        cardId: action.cardId, instanceId: action.instanceId, casterId: playerId, target: action.target ?? null, x: action.x
      });
      this.#onSpellCast(action.cardId);
      const events = [
        { type: "permanent_cast", playerId, cardId: action.cardId, instanceId: action.instanceId, manaCost: action.manaCost },
        { type: "spell_added_to_stack", playerId, cardId: action.cardId, instanceId: action.instanceId, stackItemId: item.id }
      ];
      for (const event of events) this.state.addLog(event);
      return { ok: true, events, legalActions: this.getLegalActions(this.state.priority.playerId) };
    } catch (error) {
      this.state.restore(before);
      return this.#reject(error.message);
    }
  }

  #reject(message) {
    return { ok: false, error: { code: "ILLEGAL_ACTION", message }, events: [] };
  }
}
