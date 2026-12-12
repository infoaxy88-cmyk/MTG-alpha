import { describe, expect, it } from "vitest";
import { completeDeck } from "../src/campaign/DeckAutoComplete.js";
import { DeckBuilder, DECK_SIZE } from "../src/campaign/DeckBuilder.js";

const cards = [
  { id: "forest", name: "Forest", type: "Basic Land — Forest", color: [], manaValue: 0, rarity: "common" },
  { id: "island", name: "Island", type: "Basic Land — Island", color: [], manaValue: 0, rarity: "common" },
  { id: "elf", name: "Llanowar Elves", type: "Creature — Elf", color: ["G"], manaValue: 1, rarity: "common" },
  { id: "bear", name: "Grizzly Bears", type: "Creature — Bear", color: ["G"], manaValue: 2, rarity: "common" },
  { id: "wurm", name: "Craw Wurm", type: "Creature — Wurm", color: ["G"], manaValue: 6, rarity: "common" },
  { id: "growth", name: "Giant Growth", type: "Instant", color: ["G"], manaValue: 1, rarity: "common" },
  { id: "merfolk", name: "Merfolk of the Pearl Trident", type: "Creature — Merfolk", color: ["U"], manaValue: 1, rarity: "common" },
  { id: "lotus", name: "Black Lotus", type: "Artifact", color: [], manaValue: 0, rarity: "rare" },
  { id: "LEA-113", name: "Lich", type: "Enchantment", color: ["B"], manaValue: 4, rarity: "rare" }
];
const inv = owned => Object.entries(owned).map(([cardId, count]) => ({ cardId, count, card: cards.find(c => c.id === cardId) }));
const tally = deck => deck.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map());

describe("completeDeck", () => {
  it("fills to 40 with legal counts, keeping the existing cards", () => {
    const owned = { forest: 20, island: 10, elf: 4, bear: 4, wurm: 4, growth: 4, merfolk: 4, lotus: 1 };
    const start = ["elf", "bear", "forest"];
    const deck = completeDeck({ deck: start, inventory: inv(owned) });
    expect(deck).toHaveLength(DECK_SIZE);
    expect(deck.slice(0, 3)).toEqual(start);
    for (const [id, n] of tally(deck)) { expect(n).toBeLessThanOrEqual(owned[id]); if (!id.match(/forest|island/)) expect(n).toBeLessThanOrEqual(4); }
    expect(deck).not.toContain("merfolk"); // colore non presente nel mazzo
    expect(deck.filter(id => id === "forest").length).toBeGreaterThanOrEqual(15);
  });

  it("builds from an empty deck using the colours of the collection", () => {
    const deck = completeDeck({ deck: [], inventory: inv({ forest: 25, elf: 4, bear: 4, wurm: 4, growth: 4 }) });
    expect(deck).toHaveLength(40);
    expect(deck.filter(id => id === "forest").length).toBeGreaterThanOrEqual(17);
  });

  it("never uses banned cards and stops when nothing is left", () => {
    const deck = completeDeck({ deck: [], inventory: inv({ forest: 3, "LEA-113": 4, bear: 2 }) });
    expect(deck).not.toContain("LEA-113");
    expect(deck).toHaveLength(5);
  });

  it("leaves a full deck untouched", () => {
    const full = Array(40).fill("forest");
    expect(completeDeck({ deck: full, inventory: inv({ forest: 40 }) })).toEqual(full);
  });

  it("works through DeckBuilder.complete and DeckBuilder.loadSaved", () => {
    const owned = { forest: 30, elf: 4, bear: 4, wurm: 4, growth: 4 };
    const db = { getById: id => cards.find(c => c.id === id) ?? null };
    const shop = { getInventory: () => inv(owned) };
    const memory = new Map();
    const storage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
    const builder = new DeckBuilder({ cardDatabase: db, shop, storage, initialDeck: [] });
    builder.addCard("elf");
    expect(builder.complete()).toMatchObject({ ok: true });
    expect(builder.getValidation().valid).toBe(true);
    // Carta venduta nel frattempo: il mazzo salvato si carica senza quella.
    owned.elf = 1;
    const result = builder.loadSaved([...builder.getDeck()]);
    expect(result.ok).toBe(true);
    expect(result.dropped).toBeGreaterThan(0);
    expect(builder.getCount("elf")).toBe(1);
    expect(builder.loadSaved("no").ok).toBe(false);
  });
});
