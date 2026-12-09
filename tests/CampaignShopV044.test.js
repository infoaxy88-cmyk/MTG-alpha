import { describe, expect, it } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";
import { CampaignShop, BOOSTER_TYPES, SHOP_PRICES } from "../src/campaign/CampaignShop.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

function setup({ rng = Math.random } = {}) {
  const storage = createStorage();
  const db = new CardDatabase(cardData);
  const campaign = new CampaignProgression({ storage });
  const shop = new CampaignShop({ cardDatabase: db, storage, rng });
  return { storage, db, campaign, shop };
}

describe("CampaignShop v0.44", () => {
  it("creates three distinct random single-card offers with rarity prices", () => {
    const { shop, db } = setup({ rng: () => 0.37 });
    const offers = shop.getOffers();
    expect(offers).toHaveLength(3);
    expect(new Set(offers.map(offer => offer.cardId)).size).toBe(3);
    for (const offer of offers) expect(offer.price).toBe(SHOP_PRICES[db.getById(offer.cardId).rarity]);
  });

  it("rejects purchases when the player has insufficient credits", () => {
    const { shop, campaign } = setup();
    const result = shop.buySingle(shop.getOffers()[0].id, campaign);
    expect(result).toMatchObject({ ok: false, reason: "insufficient_credits" });
    expect(shop.getCollectionSize()).toBe(0);
  });

  it("purchases a single, adds it to the collection and replaces the offer", () => {
    const { shop, campaign } = setup({ rng: () => 0.42 });
    campaign.recordMatch({ playerWon: true });
    campaign.recordMatch({ playerWon: true });
    const before = shop.getOffers();
    const result = shop.buySingle(before[0].id, campaign);
    expect(result.ok).toBe(true);
    expect(shop.getCollectionSize()).toBe(1);
    expect(shop.getOffers()).toHaveLength(3);
    expect(shop.getOffers().some(offer => offer.id === before[0].id)).toBe(false);
    expect(campaign.getProfile().credits).toBe(20 - result.price);
  });

  it("opens the default (Misto) booster with the intended rarity distribution", () => {
    const { shop, campaign, db } = setup({ rng: () => 0.11 });
    campaign.recordMatch({ playerWon: true });
    campaign.recordMatch({ playerWon: true });
    const result = shop.buyBooster(campaign);
    expect(result.ok).toBe(true);
    expect(result.type.id).toBe("mix");
    expect(result.cards).toHaveLength(10);
    expect(result.cards.filter(card => card.rarity === "rare")).toHaveLength(1);
    expect(result.cards.filter(card => card.rarity === "uncommon")).toHaveLength(3);
    expect(result.cards.filter(card => card.rarity === "common")).toHaveLength(6);
    expect(shop.getCollectionSize()).toBe(10);
    expect(campaign.getProfile().credits).toBe(20 - BOOSTER_TYPES.mix.price);
    expect(result.cards.every(card => db.getById(card.id))).toBe(true);
  });

  it("persists offers and collection between shop instances", () => {
    const { storage, db, shop, campaign } = setup({ rng: () => 0.23 });
    campaign.recordMatch({ playerWon: true });
    campaign.recordMatch({ playerWon: true });
    shop.buySingle(shop.getOffers()[0].id, campaign);
    const restored = new CampaignShop({ cardDatabase: db, storage, rng: () => 0.9 });
    expect(restored.getInventory()).toEqual(shop.getInventory());
    expect(restored.getOffers()).toEqual(shop.getOffers());
  });
  it("seeds the starter deck into the collection only once and persists the marker", () => {
    const { storage, db, shop } = setup();
    const forest = db.getByName("Forest")[0].id;
    const elf = db.getByName("Llanowar Elves")[0].id;
    const starter = [...Array(20).fill(forest), ...Array(4).fill(elf)];
    expect(shop.ensureStarterInventory(starter)).toBe(true);
    expect(shop.getInventory().find(entry => entry.cardId === forest).count).toBe(20);
    expect(shop.getInventory().find(entry => entry.cardId === elf).count).toBe(4);
    expect(shop.ensureStarterInventory(starter)).toBe(false);
    const restored = new CampaignShop({ cardDatabase: db, storage });
    expect(restored.ensureStarterInventory(starter)).toBe(false);
    expect(restored.getInventory().find(entry => entry.cardId === forest).count).toBe(20);
  });

});
