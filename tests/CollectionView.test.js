import { describe, expect, it } from "vitest";
import { buildCollectionEntries, cardTypeKey, filterCollection, getCompletion } from "../src/campaign/CollectionView.js";
import { NewCardsTracker } from "../src/campaign/NewCardsTracker.js";

const card = (id, name, type, color, rarity, manaValue) => ({ id, name, type, color, rarity, manaValue });
const all = [
  card("a", "Serra Angel", "Creature — Angel", ["W"], "uncommon", 5),
  card("b", "Lightning Bolt", "Instant", ["R"], "common", 1),
  card("c", "Sol Ring", "Artifact", [], "uncommon", 1),
  card("d", "Wrath of God", "Sorcery", ["W"], "rare", 4),
  card("e", "Wall of Brambles", "Artifact Creature — Wall", [], "rare", 3)
];
const entries = ids => ids.map(id => ({ cardId: id, count: 1, card: all.find(c => c.id === id) }));

describe("CollectionView", () => {
  it("classifies types", () => {
    expect(all.map(cardTypeKey)).toEqual(["creature", "instant", "artifact", "sorcery", "creature"]);
    expect(cardTypeKey({ type: "Land" })).toBe("land");
  });

  it("filters by text, colour, rarity, type and cost", () => {
    const e = entries(["a", "b", "c", "d", "e"]);
    expect(filterCollection(e, {}).length).toBe(5);
    expect(filterCollection(e, { query: "bolt" }).map(x => x.cardId)).toEqual(["b"]);
    expect(filterCollection(e, { color: "W" }).map(x => x.cardId)).toEqual(["a", "d"]);
    expect(filterCollection(e, { color: "C" }).map(x => x.cardId)).toEqual(["c", "e"]);
    expect(filterCollection(e, { rarity: "rare" }).map(x => x.cardId)).toEqual(["d", "e"]);
    expect(filterCollection(e, { type: "creature" }).map(x => x.cardId)).toEqual(["a", "e"]);
    expect(filterCollection(e, { cost: "0-1" }).map(x => x.cardId)).toEqual(["b", "c"]);
    expect(filterCollection(e, { cost: "5+" }).map(x => x.cardId)).toEqual(["a"]);
    expect(filterCollection(e, { cost: "3" }).map(x => x.cardId)).toEqual(["e"]);
    expect(filterCollection(e, { color: "W", type: "sorcery" }).map(x => x.cardId)).toEqual(["d"]);
  });

  it("computes completion and lists missing cards on request", () => {
    const owned = entries(["a", "b"]);
    const completion = getCompletion(all, owned);
    expect(completion).toMatchObject({ have: 2, total: 5, percent: 40 });
    expect(completion.byRarity.rare).toEqual({ have: 0, total: 2 });
    expect(buildCollectionEntries({ inventory: owned, collectible: all }).length).toBe(2);
    const full = buildCollectionEntries({ inventory: owned, collectible: all, showMissing: true });
    expect(full.length).toBe(5);
    expect(full.filter(x => x.count === 0).length).toBe(3);
  });
});

describe("NewCardsTracker", () => {
  const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

  it("records first-time cards and extra copies", () => {
    const tracker = new NewCardsTracker({ storage: store() });
    const owned = { b: 2 };
    const summary = tracker.record([all[0], all[1], all[1]], id => owned[id] ?? 0);
    expect(summary).toEqual([{ cardId: "a", added: 1, fresh: true }, { cardId: "b", added: 2, fresh: false }]);
    expect(tracker.get("a")).toEqual({ added: 1, fresh: true });
    expect(tracker.get("b")).toEqual({ added: 2, fresh: false });
  });

  it("accumulates until seen and persists", () => {
    const storage = store();
    const tracker = new NewCardsTracker({ storage });
    tracker.record([all[0]], () => 0);
    tracker.record([all[0]], () => 1);
    expect(tracker.get("a")).toEqual({ added: 2, fresh: true });
    const again = new NewCardsTracker({ storage });
    expect(again.count()).toBe(1);
    expect(again.markSeen("a")).toBe(true);
    expect(again.markSeen("a")).toBe(false);
    expect(new NewCardsTracker({ storage }).count()).toBe(0);
  });

  it("counts only cards that are still owned", () => {
    const tracker = new NewCardsTracker({ storage: store() });
    tracker.record([all[0], all[1]], () => 0);
    expect(tracker.count(id => id === "a")).toBe(1);
    tracker.clear();
    expect(tracker.count()).toBe(0);
  });
});
