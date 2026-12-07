const CREATURE_RE = /\bCreature\b/i;

/** True for "Creature — …" and "Artifact Creature — …" definitions. */
export function isCreature(definition) {
  return CREATURE_RE.test(definition?.type ?? "");
}

export function isWall(definition) {
  return isCreature(definition) && /\bWall\b/i.test(definition.type ?? "");
}

const countLands = (ctx, playerId, type) => (ctx.state.getPlayer(playerId)?.zones.battlefield ?? []).filter(id => {
  const card = ctx.state.cards[id];
  return card && getLandTypes(ctx.cardDatabase.getById(card.cardId)).includes(type);
}).length;
const controlled = (ctx, playerId) => (ctx.state.getPlayer(playerId)?.zones.battlefield ?? []).map(id => ctx.state.cards[id]).filter(Boolean);
const isAttacking = (instance, ctx) => (ctx.state.combat?.attackers ?? []).includes(instance.instanceId);

// "*/*" creatures. Values are transcribed from the printed Alpha text.
const DYNAMIC_STATS = Object.freeze({
  "LEA-118": (instance, ctx) => { const n = countLands(ctx, instance.controllerId, "Swamp"); return { power: n, toughness: n }; }, // Nightmare
  "LEA-121": (_instance, ctx) => { // Plague Rats: Plague Rats in play, both sides
    const n = Object.values(ctx.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-121").length;
    return { power: n, toughness: n };
  },
  "LEA-160": (instance, ctx) => { // Keldon Warlord: non-wall creatures on your side
    const n = controlled(ctx, instance.controllerId).filter(c => { const d = ctx.cardDatabase.getById(c.cardId); return isCreature(d) && !isWall(d); }).length;
    return { power: n, toughness: n };
  },
  "LEA-196": (instance, ctx) => { // Gaea's Liege: forests you control (defending) / defending player's forests (attacking)
    const owner = isAttacking(instance, ctx) ? ctx.state.getOpponent(instance.controllerId)?.id : instance.controllerId;
    const n = countLands(ctx, owner, "Forest");
    return { power: n, toughness: n };
  }
});

// Static enchantment effects, transcribed from the printed Alpha text.
const STATIC_EFFECTS = Object.freeze({
  "LEA-016": { scope: "all", when: (_i, d) => (d.color ?? []).includes("W"), power: 1, toughness: 1 },   // Crusade
  "LEA-093": { scope: "all", when: (_i, d) => (d.color ?? []).includes("B"), power: 1, toughness: 1 },   // Bad Moon
  "LEA-009": { scope: "own", when: (i, _d, ctx) => !i.tapped && !isAttacking(i, ctx), toughness: 2 },   // Castle
  "LEA-172": { scope: "self", when: (i, _d, ctx) => countLands(ctx, i.controllerId, "Swamp") > 0, power: 1, toughness: 1 }, // Sedge Troll
  "LEA-062": { scope: "all", when: (_i, d) => /\bMerfolk\b/i.test(d.type ?? ""), power: 1, toughness: 1 },      // Lord of Atlantis (stats only)
  "LEA-154": { scope: "all", when: (_i, d) => /\bGoblin\b/i.test(d.type ?? ""), power: 1, toughness: 1 },       // Goblin King (stats only)
  "LEA-244": { scope: "all", when: (_i, d) => (d.color ?? []).includes("R"), power: 1, toughness: 1 },          // Gauntlet of Might (creature part)
  "LEA-166": { scope: "own", when: (i, _d, ctx) => isAttacking(i, ctx), power: 1 }                       // Orcish Oriflamme
});

function staticBonus(instance, definition, ctx) {
  let power = 0, toughness = 0;
  for (const source of Object.values(ctx.state.cards)) {
    if (source.zone !== "battlefield") continue;
    const effect = STATIC_EFFECTS[source.cardId];
    if (!effect || (effect.scope === "own" && source.controllerId !== instance.controllerId) ||
        (effect.scope === "self" && source.instanceId !== instance.instanceId)) continue;
    if (!effect.when(instance, definition, ctx)) continue;
    power += effect.power ?? 0; toughness += effect.toughness ?? 0;
  }
  for (const source of Object.values(ctx.state.cards)) {
    if (source.zone !== "battlefield" || source.cardId !== "LEA-184" || source.attachedToInstanceId !== instance.instanceId) continue;
    const forests = countLands(ctx, source.controllerId, "Forest");
    power += Math.floor(forests / 2); toughness += Math.ceil(forests / 2);
  }
  return { power, toughness };
}

/**
 * Base P/T (including "*" creatures when ctx is given) plus explicitly registered
 * numeric modifiers and static enchantment effects.
 * @param ctx optional { state, cardDatabase }; without it only printed numbers and modifiers apply.
 */
export function getEffectiveStats(instance, definition, ctx = null) {
  if (!instance || !definition || !isCreature(definition)) return null;
  let power = Number(definition.power);
  let toughness = Number(definition.toughness);
  if ((!Number.isFinite(power) || !Number.isFinite(toughness)) && ctx && DYNAMIC_STATS[definition.id]) {
    ({ power, toughness } = DYNAMIC_STATS[definition.id](instance, ctx));
  }
  if (!Number.isFinite(power) || !Number.isFinite(toughness)) return null;
  const bonus = ctx ? staticBonus(instance, definition, ctx) : { power: 0, toughness: 0 };
  return (instance.modifiers ?? []).reduce((stats, modifier) => ({
    power: stats.power + Number(modifier.power ?? 0),
    toughness: stats.toughness + Number(modifier.toughness ?? 0)
  }), { power: power + bonus.power, toughness: toughness + bonus.toughness });
}

export function hasAbility(definition, ability) {
  const wanted = String(ability).trim().toLocaleLowerCase("en");
  return Array.isArray(definition?.abilities) && definition.abilities.some(value =>
    String(value).trim().toLocaleLowerCase("en") === wanted
  );
}

const lower = value => String(value).trim().toLocaleLowerCase("en");

/**
 * Definition seen through the instance's modifiers. A modifier may carry:
 *   grantAbilities / removeAbilities  keyword abilities added or removed
 *   protectionFrom                    colour letters the creature gains protection from
 *   blockRestriction                  "walls_only" | "artifact_or_black" (who may block it)
 * Modifiers are applied in the order they were created. With no such modifier
 * the original definition object is returned unchanged.
 */
export function getEffectiveDefinition(instance, definition) {
  if (!definition) return definition;
  const modifiers = instance?.modifiers ?? [];
  if (!modifiers.some(m => m.grantAbilities || m.removeAbilities || m.protectionFrom || m.blockRestriction)) return definition;
  let abilities = [...(definition.abilities ?? [])];
  const extraProtection = [];
  const blockRestrictions = [];
  for (const modifier of modifiers) {
    for (const ability of modifier.grantAbilities ?? []) {
      if (!abilities.some(existing => lower(existing) === lower(ability))) abilities.push(ability);
    }
    for (const ability of modifier.removeAbilities ?? []) {
      abilities = abilities.filter(existing => lower(existing) !== lower(ability));
    }
    extraProtection.push(...(modifier.protectionFrom ?? []));
    if (modifier.blockRestriction) blockRestrictions.push(modifier.blockRestriction);
  }
  return { ...definition, abilities, extraProtection, blockRestrictions };
}

// The imported LEA ability field only says "Protection" and omits its quality.
// These two entries are explicitly transcribed from the printed Alpha text.
const ALPHA_PROTECTION = Object.freeze({
  "LEA-043": ["B"], // White Knight: protection from black
  "LEA-094": ["W"]  // Black Knight: protection from white
});

export function getProtectionColors(definition) {
  return [...(ALPHA_PROTECTION[definition?.id] ?? []), ...(definition?.extraProtection ?? [])];
}

export function hasProtectionFrom(definition, sourceDefinition) {
  const protectedColors = getProtectionColors(definition);
  return (sourceDefinition?.color ?? []).some(color => protectedColors.includes(color));
}

const BASIC_LAND_TYPES = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
// "Counts as both X and Y" — transcribed from the printed Alpha text of the dual lands.
const DUAL_LAND_TYPES = Object.freeze({
  "Badlands": ["Mountain", "Swamp"], "Bayou": ["Swamp", "Forest"], "Plateau": ["Mountain", "Plains"],
  "Savannah": ["Plains", "Forest"], "Scrubland": ["Plains", "Swamp"], "Taiga": ["Forest", "Mountain"],
  "Tropical Island": ["Forest", "Island"], "Tundra": ["Island", "Plains"], "Underground Sea": ["Swamp", "Island"],
  "Volcanic Island": ["Island", "Mountain"]
});

/** Basic land types of a Land definition (basic lands and the Alpha dual lands). */
export function getLandTypes(definition) {
  if (!/\bLand\b/i.test(definition?.type ?? "")) return [];
  if (DUAL_LAND_TYPES[definition.name]) return [...DUAL_LAND_TYPES[definition.name]];
  return BASIC_LAND_TYPES.includes(definition.name) ? [definition.name] : [];
}

/** Land types a creature is "walking": Swampwalk -> "Swamp", etc. */
export function getLandwalkTypes(definition) {
  const types = [];
  for (const ability of definition?.abilities ?? []) {
    const match = /^(plains|island|swamp|mountain|forest)walk$/i.exec(String(ability).trim());
    if (match) types.push(BASIC_LAND_TYPES.find(type => type.toLowerCase() === match[1].toLowerCase()));
  }
  return types;
}

/**
 * @param context.defenderLandTypes optional Set of basic land types controlled by the
 *   blocker's controller; needed to honour landwalk.
 */
export function canBlockCreature(blockerDefinition, attackerDefinition, context = {}) {
  if (!isCreature(blockerDefinition) || !isCreature(attackerDefinition)) return false;
  if (hasAbility(attackerDefinition, "Flying") && !hasAbility(blockerDefinition, "Flying") && !hasAbility(blockerDefinition, "Reach")) return false;
  if (hasProtectionFrom(attackerDefinition, blockerDefinition)) return false;
  if (blockerDefinition.id === "LEA-159" && Number(context.attackerPower) > 1) return false; // Ironclaw Orcs
  if (attackerDefinition.id === "LEA-255" && isWall(blockerDefinition)) return false;       // Juggernaut
  for (const restriction of attackerDefinition.blockRestrictions ?? []) {
    if (restriction === "walls_only" && !isWall(blockerDefinition)) return false;
    if (restriction === "artifact_or_black" &&
        !(/\bArtifact\b/i.test(blockerDefinition.type ?? "") || (blockerDefinition.color ?? []).includes("B"))) return false;
  }
  if (context.defenderLandTypes && getLandwalkTypes(attackerDefinition).some(type => context.defenderLandTypes.has(type))) return false;
  return true;
}
