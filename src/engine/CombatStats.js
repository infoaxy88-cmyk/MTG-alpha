/** Base P/T plus explicitly registered numeric modifiers. */
export function getEffectiveStats(instance, definition) {
  if (!instance || !definition || !/^Creature\b/i.test(definition.type ?? "")) return null;
  const power = Number(definition.power);
  const toughness = Number(definition.toughness);
  if (!Number.isFinite(power) || !Number.isFinite(toughness)) return null;
  return (instance.modifiers ?? []).reduce((stats, modifier) => ({
    power: stats.power + Number(modifier.power ?? 0),
    toughness: stats.toughness + Number(modifier.toughness ?? 0)
  }), { power, toughness });
}

export function hasAbility(definition, ability) {
  const wanted = String(ability).trim().toLocaleLowerCase("en");
  return Array.isArray(definition?.abilities) && definition.abilities.some(value =>
    String(value).trim().toLocaleLowerCase("en") === wanted
  );
}

// The imported LEA ability field only says "Protection" and omits its quality.
// These two entries are explicitly transcribed from the printed Alpha text.
const ALPHA_PROTECTION = Object.freeze({
  "LEA-043": ["B"], // White Knight: protection from black
  "LEA-094": ["W"]  // Black Knight: protection from white
});

export function getProtectionColors(definition) {
  return ALPHA_PROTECTION[definition?.id] ?? [];
}

export function hasProtectionFrom(definition, sourceDefinition) {
  const protectedColors = getProtectionColors(definition);
  return (sourceDefinition?.color ?? []).some(color => protectedColors.includes(color));
}

export function canBlockCreature(blockerDefinition, attackerDefinition) {
  if (!/^Creature\b/i.test(blockerDefinition?.type ?? "") || !/^Creature\b/i.test(attackerDefinition?.type ?? "")) return false;
  if (hasAbility(attackerDefinition, "Flying") && !hasAbility(blockerDefinition, "Flying")) return false;
  if (hasProtectionFrom(attackerDefinition, blockerDefinition)) return false;
  return true;
}
