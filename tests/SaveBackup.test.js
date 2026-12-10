import { describe, expect, it } from "vitest";
import { exportSaves, importSaves, SAVE_KEYS } from "../src/campaign/SaveBackup.js";

const store = (initial = {}) => { const m = new Map(Object.entries(initial)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

describe("SaveBackup", () => {
  it("round-trips every save and ignores missing keys", () => {
    const source = store({ [SAVE_KEYS[0]]: JSON.stringify({ version: 1, credits: 5 }), [SAVE_KEYS[2]]: JSON.stringify({ version: 2 }) });
    const text = exportSaves(source);
    const target = store();
    expect(importSaves(target, text)).toEqual({ ok: true, imported: [SAVE_KEYS[0], SAVE_KEYS[2]] });
    expect(target.getItem(SAVE_KEYS[0])).toBe(source.getItem(SAVE_KEYS[0]));
    expect(target.getItem(SAVE_KEYS[1])).toBeNull();
  });

  it("keeps a backup of what it overwrites", () => {
    const target = store({ [SAVE_KEYS[0]]: JSON.stringify({ version: 1, credits: 1 }) });
    const text = exportSaves(store({ [SAVE_KEYS[0]]: JSON.stringify({ version: 1, credits: 9 }) }));
    importSaves(target, text);
    expect(JSON.parse(target.getItem(`${SAVE_KEYS[0]}.backup`)).credits).toBe(1);
    expect(JSON.parse(target.getItem(SAVE_KEYS[0])).credits).toBe(9);
  });

  it("rejects bad files without writing anything", () => {
    const target = store({ [SAVE_KEYS[0]]: JSON.stringify({ version: 1 }) });
    const snapshot = [...target.m];
    const wrap = saves => JSON.stringify({ format: "magic-alpha-save", version: 1, saves });
    expect(importSaves(target, "{nope").reason).toBe("not_json");
    expect(importSaves(target, JSON.stringify({ hello: 1 })).reason).toBe("wrong_format");
    expect(importSaves(target, wrap({})).reason).toBe("empty");
    expect(importSaves(target, wrap({ "other-key": "{}" })).reason).toBe("unknown_key");
    expect(importSaves(target, wrap({ [SAVE_KEYS[0]]: "{}", [SAVE_KEYS[1]]: "{bad" })).reason).toBe("invalid_save");
    expect([...target.m]).toEqual(snapshot);
  });
});
