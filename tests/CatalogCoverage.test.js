import { describe, it, expect } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { ALPHA_SPELLS } from "../src/engine/AlphaSpellCatalog.js";
import { getSupportedAlphaAuraIds } from "../src/engine/AlphaAuraRegistry.js";
import { BANNED_CARDS } from "../src/cards/BannedCards.js";
import { registerAlphaInstantResolvers } from "../src/engine/AlphaInstantResolvers.js";
import { SpellResolverRegistry } from "../src/engine/SpellResolverRegistry.js";

const cards = cardData.cards ?? cardData;
const isBasic = card => /Basic Land/.test(card.type);
const isSpell = card => /Instant|Sorcery|Interrupt/.test(card.type);
const isAura = card => /Aura/.test(card.type);

describe("Copertura del catalogo Alpha", () => {
  it("295 record = 285 carte non base (280 supportate + 5 bandite) + 10 terre base (5 nomi × 2 stampe)", () => {
    const basics = cards.filter(isBasic);
    const banned = cards.filter(card => card.id in BANNED_CARDS);
    expect(cards).toHaveLength(295);
    expect(basics).toHaveLength(10);
    expect(new Set(basics.map(card => card.name)).size).toBe(5);
    expect(cards.length - basics.length).toBe(285);
    expect(banned).toHaveLength(Object.keys(BANNED_CARDS).length);
    expect(banned.some(isBasic)).toBe(false);
    expect(cards.length - basics.length - banned.length).toBe(280);
  });

  it("ogni istantaneo/stregoneria non bandito ha un resolver (catalogo o istantanei dedicati)", () => {
    const registry = new SpellResolverRegistry();
    registerAlphaInstantResolvers(registry);
    const missing = cards.filter(card => isSpell(card) && !(card.id in BANNED_CARDS) && !(card.id in ALPHA_SPELLS) && !registry.has(card.id));
    expect(missing.map(card => card.name)).toEqual([]);
  });

  it("ogni Aura non bandita è nel registro delle Aure", () => {
    const supported = new Set(getSupportedAlphaAuraIds());
    const missing = cards.filter(card => isAura(card) && !(card.id in BANNED_CARDS) && !supported.has(card.id));
    expect(missing.map(card => card.name)).toEqual([]);
  });
});
