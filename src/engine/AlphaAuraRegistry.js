/**
 * Explicit Alpha Aura implementations. Imported card text is never parsed.
 * Values below are transcribed from the catalogue's originalText field.
 */
const ward = (id, name, color, colorName) => [id, Object.freeze({
  cardId: id, name, enchant: "creature", staticModifier: Object.freeze({ protectionFrom: Object.freeze([color]) }),
  sourceText: `Target creature gains protection from ${colorName}.`
})];
const keyword = (id, name, modifier, sourceText, enchant = "creature") => [id, Object.freeze({
  cardId: id, name, enchant, staticModifier: Object.freeze(modifier), sourceText
})];

const KEYWORD_AURAS = Object.fromEntries([
  ward("LEA-005", "Black Ward", "B", "black"), ward("LEA-008", "Blue Ward", "U", "blue"),
  ward("LEA-020", "Green Ward", "G", "green"), ward("LEA-033", "Red Ward", "R", "red"),
  ward("LEA-044", "White Ward", "W", "white"),
  keyword("LEA-027", "Lance", { grantAbilities: ["First strike"] }, "Target creature gains first strike."),
  keyword("LEA-058", "Flight", { grantAbilities: ["Flying"] }, "Target creature is now a flying creature."),
  keyword("LEA-059", "Invisibility", { blockRestriction: "walls_only" }, "Target creature can be blocked only by walls."),
  keyword("LEA-108", "Fear", { blockRestriction: "artifact_or_black" }, "Target creature cannot be blocked by any creatures other than artifact creatures and black creatures."),
  keyword("LEA-138", "Burrowing", { grantAbilities: ["Mountainwalk"] }, "Target creature gains mountainwalk."),
  keyword("LEA-134", "Weakness", { power: -2, toughness: -1 }, "Target creature loses -2/-1; if this drops the creature's toughness below 1, it is dead."),
  keyword("LEA-228", "Web", { toughness: 2, grantAbilities: ["Reach"] }, "Target creature gains +0/+2 and can now block flying creatures, though it does not gain the power to fly."),
  ["LEA-052", Object.freeze({ cardId: "LEA-052", name: "Control Magic", enchant: "creature", controlChange: true, staticModifier: null,
    sourceText: "You control target creature until enchantment is discarded or game ends." })],
  ["LEA-081", Object.freeze({ cardId: "LEA-081", name: "Steal Artifact", enchant: "artifact", controlChange: true, staticModifier: null,
    sourceText: "You control target artifact until enchantment is discarded or game ends." })],
  ["LEA-092", Object.freeze({ cardId: "LEA-092", name: "Animate Dead", enchant: "graveyard_creature", animateDead: true,
    staticModifier: Object.freeze({ power: -1 }), sourceText: "Any creature in either graveyard comes into play on your side with -1 to its power." })],
  keyword("LEA-048", "Animate Artifact", { animate: true }, "Target artifact is now a creature with power and toughness equal to its casting cost.", "artifact"),
  keyword("LEA-202", "Instill Energy", { grantAbilities: ["Haste"] }, "Target creature may attack the turn it comes into play. (The extra untap is not implemented.)"),
  ["LEA-014", Object.freeze({ cardId: "LEA-014", name: "Consecrate Land", enchant: "land", staticModifier: null, sourceText: "All other enchantments on the land are destroyed; it cannot be enchanted again." })],
  ["LEA-019", Object.freeze({ cardId: "LEA-019", name: "Farmstead", enchant: "land", staticModifier: null, upkeepPayLife: { cost: "{W}{W}", life: 1 }, sourceText: "Controller gains 1 life each upkeep if {W}{W} is spent (paid automatically)." })],
  ["LEA-071", Object.freeze({ cardId: "LEA-071", name: "Power Leak", enchant: "enchantment", staticModifier: null, upkeepTax: 2, sourceText: "Target enchantment costs 2 extra each upkeep; 1 damage per unpaid mana." })],
  ["LEA-204", Object.freeze({ cardId: "LEA-204", name: "Kudzu", enchant: "land", staticModifier: null, sourceText: "When the land is tapped it is destroyed; Kudzu moves to another land of its controller (auto-chosen)." })],
  keyword("LEA-211", "Lure", {}, "All creatures able to block target creature must do so."),
  ["LEA-057", Object.freeze({ cardId: "LEA-057", name: "Feedback", enchant: "enchantment", staticModifier: null, upkeepDamage: 1,
    sourceText: "Feedback does 1 damage to controller of target enchantment during each upkeep." })],
  ["LEA-119", Object.freeze({ cardId: "LEA-119", name: "Paralyze", enchant: "creature", staticModifier: null, tapOnAttach: true,
    sourceText: "Target creature is tapped and is not untapped as normal during untap phase. (The option to pay {4} is not implemented.)" })],
  keyword("LEA-055", "Creature Bond", {}, "If target creature is destroyed, Creature Bond does damage equal to its toughness to its controller."),
  keyword("LEA-107", "Evil Presence", { setLandType: "Swamp" }, "Target land is now a swamp.", "land"),
  ["LEA-068", Object.freeze({ cardId: "LEA-068", name: "Phantasmal Terrain", enchant: "land", chooseLandType: true, staticModifier: null,
    sourceText: "Target land changes to any basic land type of caster's choice." })],
  keyword("LEA-229", "Wild Growth", {}, "When tapped, target land provides 1 green mana in addition to the mana it normally provides.", "land"),
  keyword("LEA-075", "Psychic Venom", {}, "Whenever target land is tapped, Psychic Venom does 2 damage to target land's controller.", "land"),
  ["LEA-097", Object.freeze({ cardId: "LEA-097", name: "Cursed Land", enchant: "land", staticModifier: null, upkeepDamage: 1,
    sourceText: "Cursed Land does 1 damage to target land's controller during each upkeep." })],
  ["LEA-226", Object.freeze({ cardId: "LEA-226", name: "Wanderlust", enchant: "creature", staticModifier: null, upkeepDamage: 1,
    sourceText: "Wanderlust does 1 damage to target creature's controller during upkeep." })],
  ["LEA-133", Object.freeze({ cardId: "LEA-133", name: "Warp Artifact", enchant: "artifact", staticModifier: null, upkeepDamage: 1,
    sourceText: "Warp Artifact does 1 damage to target artifact's controller at start of each turn." })],
  keyword("LEA-001", "Animate Wall", { removeAbilities: ["Defender"] }, "Target wall can now attack.", "wall"),
  keyword("LEA-184", "Aspect of Wolf", {}, "Target creature's power and toughness are increased by half the number of forests you have in play, rounding down for power and up for toughness.", "creature"),
  keyword("LEA-007", "Blessing", {}, "{W} Target creature gets +1/+1 until end of turn."),
  keyword("LEA-150", "Firebreathing", {}, "{R} +1/+0 until end of turn."),
  keyword("LEA-023", "Holy Armor", { toughness: 2 }, "Target creature gains +0/+2. (The {W} +0/+1 until end of turn ability is not implemented.)"),
  [ "LEA-145", Object.freeze({ cardId: "LEA-145", name: "Earthbind", enchant: "flying_creature", attachDamage: 2,
    staticModifier: Object.freeze({ removeAbilities: Object.freeze(["Flying"]) }),
    sourceText: "Earthbind does 2 damage to target flying creature, which also loses flying ability." })]
]);

const ALPHA_AURAS = Object.freeze({
  "LEA-024": Object.freeze({
    cardId: "LEA-024", name: "Holy Strength", enchant: "creature",
    staticModifier: Object.freeze({ power: 1, toughness: 2 }),
    sourceText: "Target creature gains +1/+2."
  }),
  "LEA-131": Object.freeze({
    cardId: "LEA-131", name: "Unholy Strength", enchant: "creature",
    staticModifier: Object.freeze({ power: 2, toughness: 1 }),
    sourceText: "Target creature gains +2/+1."
  }),
  "LEA-213": Object.freeze({
    cardId: "LEA-213", name: "Regeneration", enchant: "creature",
    staticModifier: null,
    sourceText: "{G} Target creature regenerates."
  }),
  ...KEYWORD_AURAS
});

export function getAlphaAuraDefinition(cardId) {
  return ALPHA_AURAS[cardId] ?? null;
}

export function isSupportedAlphaAura(cardId) {
  return Object.hasOwn(ALPHA_AURAS, cardId);
}

export function getSupportedAlphaAuraIds() {
  return Object.keys(ALPHA_AURAS);
}
