/**
 * Explicit Alpha Aura implementations. Imported card text is never parsed.
 * Values below are transcribed from the catalogue's originalText field.
 */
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
  })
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
