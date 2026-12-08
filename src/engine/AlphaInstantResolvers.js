import { absorbDamage } from "./DamageShields.js";
import { getEffectiveStats, hasProtectionFrom } from "./CombatStats.js";
import { regenerateOrDestroyCreature } from "./Regeneration.js";
import { registerAlphaCatalogResolvers } from "./AlphaSpellCatalog.js";

/** Explicit Alpha instant effects; printed card text is never parsed. */
export function registerAlphaInstantResolvers(registry) {
  if (!registry.has("LEA-098")) {
    // Dark Ritual — Alpha printed text: "Add 3 black mana to your mana pool."
    registry.register("LEA-098", ({ state, casterId }) => {
      const player = state.getPlayer(casterId);
      if (!player) throw new Error("Giocatore di Dark Ritual non valido.");
      player.manaPool.B += 3;
      return { events: [{ type: "dark_ritual_resolved", playerId: casterId, manaAdded: { B: 3 } }] };
    });
  }
  if (!registry.has("LEA-161")) {
    // Lightning Bolt — Alpha printed text: "... does 3 damage to one target."
    registry.register("LEA-161", (context) => {
      const { state, casterId, card, cardDatabase, targets } = context;
      const target = targets?.[0];
      if (target?.kind === "player") {
        const player = state.getPlayer(target.playerId);
        if (!player) return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
        const dealt = absorbDamage(state, "player", player.id, 3);
        player.life -= dealt;
        if (player.life <= 0) { state.status = "finished"; state.winnerId = casterId; }
        return { events: [{ type: "lightning_bolt_damage_to_player", casterId, targetPlayerId: target.playerId, amount: dealt, remainingLife: player.life }] };
      }
      if (target?.kind === "creature") {
        const creature = state.cards[target.instanceId];
        const creatureDefinition = creature && cardDatabase?.getById(creature.cardId);
        if (!creature || creature.zone !== "battlefield" || hasProtectionFrom(creatureDefinition, card)) {
          return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
        }
        const toughness = getEffectiveStats(creature, creatureDefinition, context)?.toughness;
        if (!Number.isFinite(toughness)) return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "missing_target_stats" }] };
        creature.markedDamage += absorbDamage(state, "creature", creature.instanceId, 3);
        const events = [{ type: "lightning_bolt_damage_to_creature", casterId, targetInstanceId: creature.instanceId, amount: 3, markedDamage: creature.markedDamage }];
        if (toughness <= 0) {
          context.zoneManager.move(creature.instanceId, "graveyard");
          events.push({ type: "creature_put_into_graveyard_zero_toughness", instanceId: creature.instanceId, cardId: creature.cardId });
        } else if (creature.markedDamage >= toughness) {
          // Resolver context supplies the canonical ZoneManager in newer engines;
          // fallback is retained for direct legacy resolver callers.
          if (context.zoneManager) {
            const outcome = regenerateOrDestroyCreature({ state, zoneManager: context.zoneManager, instance: creature, reason: "spell_damage" });
            events.push(...outcome.events);
          } else {
            const owner = state.getPlayer(creature.ownerId);
            const index = owner.zones.battlefield.indexOf(creature.instanceId);
            if (index >= 0) owner.zones.battlefield.splice(index, 1);
            owner.zones.graveyard.push(creature.instanceId);
            creature.zone = "graveyard"; creature.controllerId = creature.ownerId;
            creature.markedDamage = 0; creature.tapped = false; creature.modifiers = [];
            events.push({ type: "creature_destroyed_by_spell_damage", instanceId: creature.instanceId, cardId: creature.cardId });
          }
        }
        return { events };
      }
      return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
    });
  }
  if (!registry.has("LEA-054")) {
    // Counterspell — Alpha printed text: "Counters target spell as it is being cast."
    registry.register("LEA-054", ({ state, card, targets }) => {
      const target = targets?.[0];
      if (!target || target.kind !== "spell") return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
      const index = state.priority.stack.findIndex(item => item.id === target.stackItemId &&
        ["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind));
      if (index < 0) return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
      const [countered] = state.priority.stack.splice(index, 1);
      const instance = state.cards[countered.payload.instanceId];
      if (!instance || instance.zone !== "hand") return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
      const owner = state.getPlayer(instance.ownerId);
      const handIndex = owner.zones.hand.indexOf(instance.instanceId);
      if (handIndex >= 0) owner.zones.hand.splice(handIndex, 1);
      owner.zones.graveyard.push(instance.instanceId);
      instance.zone = "graveyard"; instance.controllerId = instance.ownerId;
      return { events: [{ type: "spell_countered", counteredStackItemId: countered.id, cardId: instance.cardId, instanceId: instance.instanceId }] };
    });
  }
  if (!registry.has("LEA-017")) {
    // Death Ward — Alpha printed text: "Regenerates target creature."
    registry.register("LEA-017", ({ state, card, cardDatabase, targets }) => {
      const target = targets?.[0];
      const creature = target?.kind === "creature" ? state.cards[target.instanceId] : null;
      const creatureDefinition = creature && cardDatabase?.getById(creature.cardId);
      if (!creature || creature.zone !== "battlefield" || !/\bCreature\b/i.test(creatureDefinition?.type ?? "") || hasProtectionFrom(creatureDefinition, card)) {
        return { events: [{ type: "spell_fizzled", cardId: card.id, reason: "illegal_target" }] };
      }
      creature.regenerationShieldExpirations ??= [];
      creature.regenerationShieldExpirations.push(state.turn.number);
      creature.regenerationShields = creature.regenerationShieldExpirations.length;
      return { events: [{ type: "regeneration_shield_granted", cardId: card.id,
        targetInstanceId: creature.instanceId, shields: creature.regenerationShields, expiresAtEndOfTurn: state.turn.number }] };
    });
  }
  return registerAlphaCatalogResolvers(registry);
}
