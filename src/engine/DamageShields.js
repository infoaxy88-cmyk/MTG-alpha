/**
 * Simple "prevent the next N damage to a target this turn" shields
 * (Guardian Angel, Samite Healer). They live in state.preventionShields with type "absorb".
 */
export function addAbsorbShield(state, targetKind, targetId, amount) {
  const shield = { id: `absorb:${state.turn.number}:${state.preventionShields.length}`, type: "absorb", targetKind, targetId,
    remaining: amount, turn: state.turn.number, consumed: false };
  state.preventionShields.push(shield);
  return shield;
}

/** Returns the damage left after the target's shields absorbed what they could. */
export function absorbDamage(state, targetKind, targetId, amount) {
  let remaining = amount;
  if (targetKind === "creature") { // Jade Monolith: all damage to the creature is taken by the shield's player instead
    const redirect = (state.preventionShields ?? []).find(s => s.type === "redirect" && s.turn === state.turn.number && s.targetId === targetId);
    if (redirect && remaining > 0) {
      const player = state.getPlayer(redirect.toPlayerId);
      player.life -= absorbDamage(state, "player", player.id, remaining);
      return 0;
    }
  }
  for (const shield of state.preventionShields ?? []) {
    if (remaining <= 0) break;
    if (shield.type !== "absorb" || shield.consumed || shield.turn !== state.turn.number ||
        shield.targetKind !== targetKind || shield.targetId !== targetId) continue;
    const used = Math.min(remaining, shield.remaining);
    shield.remaining -= used; remaining -= used;
    if (shield.remaining <= 0) shield.consumed = true;
  }
  if (targetKind === "player" && remaining > 0) { // tally of damage taken this turn (Reverse Damage, Simulacrum)
    if (state.damageTally?.turn !== state.turn.number) state.damageTally = { turn: state.turn.number, byPlayer: {} };
    state.damageTally.byPlayer[targetId] = (state.damageTally.byPlayer[targetId] ?? 0) + remaining;
  }
  return remaining;
}

export function takeDamageTally(state, playerId) {
  if (state.damageTally?.turn !== state.turn.number) return 0;
  const amount = state.damageTally.byPlayer[playerId] ?? 0;
  state.damageTally.byPlayer[playerId] = 0;
  return amount;
}
