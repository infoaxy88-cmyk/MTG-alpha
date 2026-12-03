/**
 * Regeneration replacement effect for explicitly granted shields.
 * A shield replaces one destruction event: tap the creature, remove it from
 * combat, clear marked damage. It does not replace sacrifice or zero toughness.
 */
export function regenerateOrDestroyCreature({ state, zoneManager, instance, reason = "effect" }) {
  if (!instance || instance.zone !== "battlefield") return { destroyed: false, events: [] };
  if (Array.isArray(instance.regenerationShieldExpirations) && instance.regenerationShieldExpirations.length > 0) {
    instance.regenerationShieldExpirations = instance.regenerationShieldExpirations.filter(expiry => expiry >= state.turn.number);
    instance.regenerationShields = instance.regenerationShieldExpirations.length;
  }
  const shields = Number(instance.regenerationShields ?? 0);
  if (shields > 0) {
    if (Array.isArray(instance.regenerationShieldExpirations) && instance.regenerationShieldExpirations.length) {
      instance.regenerationShieldExpirations.shift();
      instance.regenerationShields = instance.regenerationShieldExpirations.length;
    } else {
      instance.regenerationShields = shields - 1;
    }
    instance.tapped = true;
    instance.markedDamage = 0;
    state.combat.removedFromCombat ??= [];
    if (!state.combat.removedFromCombat.includes(instance.instanceId)) state.combat.removedFromCombat.push(instance.instanceId);
    state.combat.attackers = state.combat.attackers.filter(id => id !== instance.instanceId);
    for (const [attackerId, blockerValue] of Object.entries(state.combat.blockers)) {
      const blockers = Array.isArray(blockerValue) ? blockerValue : blockerValue ? [blockerValue] : [];
      if (attackerId === instance.instanceId) {
        delete state.combat.blockers[attackerId];
        continue;
      }
      const remaining = blockers.filter(blockerId => blockerId !== instance.instanceId);
      if (remaining.length) state.combat.blockers[attackerId] = remaining;
      else delete state.combat.blockers[attackerId];
    }
    return { destroyed: false, regenerated: true, events: [{
      type: "creature_regenerated", instanceId: instance.instanceId, cardId: instance.cardId,
      reason, shieldsRemaining: instance.regenerationShields
    }] };
  }
  zoneManager.move(instance.instanceId, "graveyard");
  return { destroyed: true, regenerated: false, events: [{
    type: "creature_destroyed", instanceId: instance.instanceId, cardId: instance.cardId, reason
  }] };
}
