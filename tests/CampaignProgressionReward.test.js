import { describe, expect, it } from "vitest";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

describe("CampaignProgression — reward per match", () => {
  it("keeps the default reward when none is given", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    expect(campaign.recordMatch({ playerWon: true })).toMatchObject({ credits: 10, earnedCredits: 10 });
  });

  it("awards the reward passed for the opponent that was beaten", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    const result = campaign.recordMatch({ playerWon: true, reward: 20 });
    expect(result).toMatchObject({ credits: 20, earnedCredits: 20, victories: 1, completedMatches: 1 });
  });

  it("honours a custom default victory reward when no override is passed", () => {
    const campaign = new CampaignProgression({ storage: createStorage(), victoryReward: 7 });
    expect(campaign.recordMatch({ playerWon: true }).earnedCredits).toBe(7);
  });

  it("awards nothing on a defeat, whatever the reward", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    const result = campaign.recordMatch({ playerWon: false, reward: 20 });
    expect(result).toMatchObject({ credits: 0, earnedCredits: 0, defeats: 1 });
  });

  it("accepts a zero reward and persists the credits it awards", () => {
    const storage = createStorage();
    const campaign = new CampaignProgression({ storage });
    expect(campaign.recordMatch({ playerWon: true, reward: 0 }).earnedCredits).toBe(0);
    campaign.recordMatch({ playerWon: true, reward: 15 });
    expect(new CampaignProgression({ storage }).getProfile().credits).toBe(15);
  });

  it("rejects invalid rewards without recording the match", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    for (const reward of [-1, 1.5, "10", NaN, Infinity]) {
      expect(() => campaign.recordMatch({ playerWon: true, reward })).toThrow(TypeError);
    }
    expect(campaign.getProfile().completedMatches).toBe(0);
  });
});
