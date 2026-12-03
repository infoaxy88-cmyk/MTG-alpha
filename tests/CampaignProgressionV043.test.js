import { describe, expect, it } from "vitest";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

describe("CampaignProgression v0.43", () => {
  it("awards credits and increments victories after a win", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    const result = campaign.recordMatch({ playerWon: true });
    expect(result).toMatchObject({ credits: 10, victories: 1, defeats: 0, completedMatches: 1, earnedCredits: 10 });
  });

  it("preserves credits and increments defeats after a loss", () => {
    const storage = createStorage();
    const campaign = new CampaignProgression({ storage });
    campaign.recordMatch({ playerWon: true });
    const result = campaign.recordMatch({ playerWon: false });
    expect(result).toMatchObject({ credits: 10, victories: 1, defeats: 1, completedMatches: 2, earnedCredits: 0 });
  });

  it("restores progress from browser storage", () => {
    const storage = createStorage();
    new CampaignProgression({ storage }).recordMatch({ playerWon: true });
    const restored = new CampaignProgression({ storage });
    expect(restored.getProfile()).toEqual({ version: 1, credits: 10, victories: 1, defeats: 0, completedMatches: 1 });
  });

  it("spends credits only when the balance is sufficient", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    campaign.recordMatch({ playerWon: true });
    expect(campaign.spendCredits(11)).toBe(false);
    expect(campaign.getProfile().credits).toBe(10);
    expect(campaign.spendCredits(6).credits).toBe(4);
    expect(() => campaign.spendCredits(0)).toThrow();
  });

  it("rejects malformed result values", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    expect(() => campaign.recordMatch({ playerWon: 1 })).toThrow();
  });
});
