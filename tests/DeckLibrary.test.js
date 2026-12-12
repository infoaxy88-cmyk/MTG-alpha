import { describe, expect, it } from "vitest";
import { DeckLibrary, MAX_SAVED_DECKS } from "../src/campaign/DeckLibrary.js";

const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe("DeckLibrary", () => {
  it("saves, lists and reloads decks across instances", () => {
    const storage = store();
    const lib = new DeckLibrary({ storage });
    expect(lib.save("  Verde   veloce ", ["a", "a", "b"])).toMatchObject({ ok: true, replaced: false });
    const reloaded = new DeckLibrary({ storage });
    expect(reloaded.list()).toHaveLength(1);
    expect(reloaded.list()[0]).toMatchObject({ name: "Verde veloce", count: 3 });
  });

  it("overwrites a deck with the same name, ignoring case", () => {
    const lib = new DeckLibrary({ storage: store() });
    lib.save("Rosso", ["a"]);
    expect(lib.save("ROSSO", ["a", "b"])).toMatchObject({ ok: true, replaced: true });
    expect(lib.list()).toHaveLength(1);
    expect(lib.list()[0].count).toBe(2);
  });

  it("rejects empty names, empty decks and too many decks", () => {
    const lib = new DeckLibrary({ storage: store() });
    expect(lib.save("   ", ["a"]).reason).toBe("empty_name");
    expect(lib.save("X", []).reason).toBe("empty_deck");
    for (let i = 0; i < MAX_SAVED_DECKS; i += 1) expect(lib.save(`Mazzo ${i}`, ["a"]).ok).toBe(true);
    expect(lib.save("Uno di troppo", ["a"]).reason).toBe("too_many");
    expect(lib.save("Mazzo 3", ["b"]).ok).toBe(true);
  });

  it("removes decks and never reuses ids", () => {
    const lib = new DeckLibrary({ storage: store() });
    const first = lib.save("A", ["a"]).deck.id;
    expect(lib.remove(first).ok).toBe(true);
    expect(lib.remove(first).reason).toBe("not_found");
    expect(lib.save("B", ["a"]).deck.id).not.toBe(first);
  });

  it("ignores a corrupted save", () => {
    const storage = store();
    storage.setItem("magic-alpha-decklib-v1", "{broken");
    expect(new DeckLibrary({ storage }).list()).toEqual([]);
  });
});
