import { describe, expect, it } from "vitest";
import { DeckBuilder, DECK_SIZE, isBasicLand } from "../src/campaign/DeckBuilder.js";

function fixture({ owned = { forest: 30, elf: 4, bear: 4, giant: 4 }, storage = null } = {}) {
  const cards = [
    { id: "forest", name: "Forest", type: "Basic Land — Forest" },
    { id: "elf", name: "Llanowar Elves", type: "Creature — Elf" },
    { id: "bear", name: "Grizzly Bears", type: "Creature — Bear" },
    { id: "giant", name: "Craw Wurm", type: "Creature — Wurm" }
  ];
  const db = { getById: id => cards.find(card => card.id === id) ?? null };
  const shop = { getInventory: () => Object.entries(owned).map(([cardId, count]) => ({ cardId, count })) };
  const memory = storage ?? new Map();
  const adapter = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  return { builder: new DeckBuilder({ cardDatabase: db, shop, storage: adapter, initialDeck: [] }), memory };
}

describe("DeckBuilder v0.45", () => {
  it("recognizes basic lands and enforces 40 cards and four non-basic copies", () => {
    expect(isBasicLand({ type: "Basic Land — Forest" })).toBe(true);
    expect(isBasicLand({ type: "Land" })).toBe(false);
    const { builder } = fixture();
    for (let i = 0; i < 30; i++) expect(builder.addCard("forest").ok).toBe(true);
    for (let i = 0; i < 4; i++) expect(builder.addCard("elf").ok).toBe(true);
    expect(builder.addCard("elf")).toMatchObject({ ok: false, reason: "copy_limit" });
    for (let i = 0; i < 4; i++) expect(builder.addCard("bear").ok).toBe(true);
    for (let i = 0; i < 2; i++) expect(builder.addCard("giant").ok).toBe(true);
    expect(builder.getValidation()).toMatchObject({ valid: true, count: DECK_SIZE });
    expect(builder.addCard("giant")).toMatchObject({ ok: false, reason: "deck_full" });
  });

  it("does not allow adding cards beyond owned quantity", () => {
    const { builder } = fixture({ owned: { forest: 1 } });
    expect(builder.addCard("forest").ok).toBe(true);
    expect(builder.addCard("forest")).toMatchObject({ ok: false, reason: "not_owned" });
  });

  it("persists edits and reloads the same deck", () => {
    const { builder, memory } = fixture();
    builder.addCard("forest");
    const saved = new DeckBuilder({
      cardDatabase: { getById: id => ({ forest: { id: "forest", name: "Forest", type: "Basic Land — Forest" } })[id] ?? null },
      shop: { getInventory: () => [{ cardId: "forest", count: 30 }] },
      storage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
    });
    expect(saved.getDeck()).toEqual(["forest"]);
  });
});
