import { describe, expect, it } from "vitest";
import { readSave } from "../src/campaign/SaveMigration.js";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), values };
}

describe("readSave", () => {
  it("returns empty when nothing is saved", () => {
    expect(readSave(storage(), "k", { version: 1 })).toEqual({ data: null, status: "empty" });
  });

  it("returns the data untouched when the version matches", () => {
    const s = storage({ k: JSON.stringify({ version: 2, a: 1 }) });
    expect(readSave(s, "k", { version: 2 })).toEqual({ data: { version: 2, a: 1 }, status: "ok" });
  });

  it("runs the migration chain from an old (or missing) version", () => {
    const migrations = { 0: d => ({ ...d, step0: true }), 1: d => ({ ...d, step1: true }) };
    const old = readSave(storage({ k: JSON.stringify({ version: 1, a: 1 }) }), "k", { version: 2, migrations });
    expect(old).toEqual({ data: { version: 2, a: 1, step1: true }, status: "migrated" });
    const legacy = readSave(storage({ k: JSON.stringify({ a: 1 }) }), "k", { version: 2, migrations });
    expect(legacy.data).toEqual({ version: 2, a: 1, step0: true, step1: true });
  });

  it("keeps a backup and returns no data for newer, unreadable or unmigratable saves", () => {
    for (const [raw, status, opts] of [
      [JSON.stringify({ version: 9, a: 1 }), "newer", { version: 1 }],
      ["{non json", "invalid", { version: 1 }],
      ["[1,2]", "invalid", { version: 1 }],
      [JSON.stringify({ version: 1 }), "invalid", { version: 2 }]
    ]) {
      const s = storage({ k: raw });
      expect(readSave(s, "k", opts)).toEqual({ data: null, status });
      expect(s.values.get("k.backup")).toBe(raw);
    }
  });

  it("does not throw when the backup cannot be written", () => {
    const s = { getItem: () => "{bad", setItem: () => { throw new Error("quota"); } };
    expect(readSave(s, "k", { version: 1 }).status).toBe("invalid");
  });
});

describe("campaign save compatibility", () => {
  it("still loads an old save without a version field", () => {
    const s = storage({ "magic-alpha-campaign-v1": JSON.stringify({ credits: 7, victories: 2 }) });
    expect(new CampaignProgression({ storage: s }).getProfile().credits).toBe(7);
  });

  it("backs up a save from a future version instead of silently overwriting it", () => {
    const raw = JSON.stringify({ version: 5, credits: 99 });
    const s = storage({ "magic-alpha-campaign-v1": raw });
    const campaign = new CampaignProgression({ storage: s });
    expect(campaign.getProfile().credits).toBe(0);
    expect(s.values.get("magic-alpha-campaign-v1.backup")).toBe(raw);
  });
});
