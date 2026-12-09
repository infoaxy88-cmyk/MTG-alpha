import { describe, expect, it } from "vitest";
import { OpponentLadder } from "../src/campaign/OpponentLadder.js";
import { OPPONENTS } from "../src/campaign/OpponentRegistry.js";

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

const trio = [{ id: "a" }, { id: "b" }, { id: "c" }];
const KEY = "magic-alpha-opponents-v1";

describe("OpponentLadder", () => {
  it("starts with only the first opponent unlocked and selected", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    expect(ladder.getEntries().map(entry => entry.unlocked)).toEqual([true, false, false]);
    expect(ladder.getSelected().id).toBe("a");
  });

  it("uses the real registry by default", () => {
    const ladder = new OpponentLadder({ storage: createStorage() });
    expect(ladder.getEntries()).toHaveLength(OPPONENTS.length);
    expect(ladder.getSelected().id).toBe(OPPONENTS[0].id);
  });

  it("refuses to select locked or unknown opponents", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    expect(ladder.select("b")).toMatchObject({ ok: false, reason: "locked" });
    expect(ladder.select("zzz")).toMatchObject({ ok: false, reason: "unknown_opponent" });
    expect(ladder.getSelected().id).toBe("a");
  });

  it("unlocks the next opponent on the first victory and selects it", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    const result = ladder.recordVictory("a");
    expect(result).toMatchObject({ ok: true, firstVictory: true });
    expect(result.newlyUnlocked.id).toBe("b");
    expect(ladder.isUnlocked("b")).toBe(true);
    expect(ladder.isUnlocked("c")).toBe(false);
    expect(ladder.getSelected().id).toBe("b");
  });

  it("does not unlock again or change the selection on a repeated victory", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    ladder.recordVictory("a");
    expect(ladder.select("a").ok).toBe(true);
    const again = ladder.recordVictory("a");
    expect(again).toMatchObject({ ok: true, firstVictory: false, newlyUnlocked: null });
    expect(ladder.getSelected().id).toBe("a");
  });

  it("keeps the current selection when the beaten opponent was not the selected one", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    ladder.recordVictory("a");
    ladder.recordVictory("b");
    ladder.select("a");
    ladder.recordVictory("b");
    expect(ladder.getSelected().id).toBe("a");
  });

  it("has no next opponent to unlock after the last victory", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    ladder.recordVictory("a");
    ladder.recordVictory("b");
    const last = ladder.recordVictory("c");
    expect(last).toMatchObject({ ok: true, firstVictory: true, newlyUnlocked: null });
    expect(ladder.getSelected().id).toBe("c");
  });

  it("rejects victories over unknown opponents", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    expect(ladder.recordVictory("zzz")).toMatchObject({ ok: false, reason: "unknown_opponent" });
  });

  it("reports defeated, unlocked and selected state per entry", () => {
    const ladder = new OpponentLadder({ storage: createStorage(), opponents: trio });
    ladder.recordVictory("a");
    expect(ladder.getEntries().map(({ opponent, ...flags }) => ({ id: opponent.id, ...flags }))).toEqual([
      { id: "a", unlocked: true, defeated: true, selected: false },
      { id: "b", unlocked: true, defeated: false, selected: true },
      { id: "c", unlocked: false, defeated: false, selected: false }
    ]);
  });

  it("restores progress and selection from storage", () => {
    const storage = createStorage();
    const first = new OpponentLadder({ storage, opponents: trio });
    first.recordVictory("a");
    first.recordVictory("b");
    first.select("a");
    const restored = new OpponentLadder({ storage, opponents: trio });
    expect(restored.isDefeated("a")).toBe(true);
    expect(restored.isDefeated("b")).toBe(true);
    expect(restored.isUnlocked("c")).toBe(true);
    expect(restored.getSelected().id).toBe("a");
  });

  it("falls back to safe defaults for corrupted or outdated saves", () => {
    const cases = [
      "{not json",
      JSON.stringify({ version: 99, defeated: ["a"], selectedId: "b" }),
      JSON.stringify({ version: 1, defeated: ["ghost"], selectedId: "ghost" }),
      JSON.stringify({ version: 1, defeated: [], selectedId: "c" }) // selezionato ma ancora bloccato
    ];
    for (const raw of cases) {
      const ladder = new OpponentLadder({ storage: createStorage({ [KEY]: raw }), opponents: trio });
      expect(ladder.getSelected().id).toBe("a");
      expect(ladder.isUnlocked("b")).toBe(false);
    }
  });

  it("selects the last opponent by default once the whole ladder is beaten", () => {
    const storage = createStorage({ [KEY]: JSON.stringify({ version: 1, defeated: ["a", "b", "c"], selectedId: null }) });
    const ladder = new OpponentLadder({ storage, opponents: trio });
    expect(ladder.getSelected().id).toBe("c");
  });

  it("keeps working when storage is unavailable or throws", () => {
    const broken = { getItem() { throw new Error("no storage"); }, setItem() { throw new Error("no storage"); } };
    const ladder = new OpponentLadder({ storage: broken, opponents: trio });
    expect(ladder.recordVictory("a").ok).toBe(true);
    expect(ladder.getSelected().id).toBe("b");
    expect(new OpponentLadder({ storage: null, opponents: trio }).getSelected().id).toBe("a");
  });

  it("requires a non-empty opponent list", () => {
    expect(() => new OpponentLadder({ storage: createStorage(), opponents: [] })).toThrow(TypeError);
  });
});
