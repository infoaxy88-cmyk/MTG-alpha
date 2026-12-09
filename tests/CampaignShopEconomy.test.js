import { describe, expect, it } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { isBannedCard } from "../src/cards/BannedCards.js";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";
import { CampaignShop, BOOSTER_PRICE, SELL_PRICES, SHOP_PRICES } from "../src/campaign/CampaignShop.js";
import { DeckBuilder, isBasicLand } from "../src/campaign/DeckBuilder.js";

const KEY = "magic-alpha-shop-v1";

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const db = new CardDatabase(cardData);
const usable = db.getAll().filter(card => !isBannedCard(card));
const nonBasic = rarity => usable.filter(card => card.rarity === rarity && !isBasicLand(card));
const rare = nonBasic("rare")[0], uncommon = nonBasic("uncommon")[0], common = nonBasic("common")[0];
const basicLand = usable.find(isBasicLand);

function setup({ rng = Math.random, inventory = {}, shopData = {}, campaignStorage } = {}) {
  const storage = createStorage({ [KEY]: JSON.stringify({ version: 1, inventory, offers: [], nextOfferId: 1, starterInventoryInitialized: true, ...shopData }) });
  const campaign = new CampaignProgression({ storage: campaignStorage ?? createStorage() });
  const shop = new CampaignShop({ cardDatabase: db, storage, rng });
  return { storage, campaign, shop };
}

describe("CampaignProgression.addCredits", () => {
  it("adds credits and persists them", () => {
    const storage = createStorage();
    const campaign = new CampaignProgression({ storage });
    expect(campaign.addCredits(4).credits).toBe(4);
    expect(new CampaignProgression({ storage }).getProfile().credits).toBe(4);
  });

  it("rejects amounts that are not positive integers", () => {
    const campaign = new CampaignProgression({ storage: createStorage() });
    for (const amount of [0, -1, 1.5, "3", NaN, Infinity]) expect(() => campaign.addCredits(amount)).toThrow(TypeError);
    expect(campaign.getProfile().credits).toBe(0);
  });
});

describe("CampaignShop — sell prices", () => {
  it("sells uncommons and rares for less than they cost", () => {
    for (const rarity of Object.keys(SELL_PRICES)) expect(SELL_PRICES[rarity]).toBeLessThan(SHOP_PRICES[rarity]);
  });

  it("makes it impossible to profit by selling the contents of a booster", () => {
    const best = SELL_PRICES.rare * 1 + SELL_PRICES.uncommon * 3 + (SELL_PRICES.common ?? 0) * 11;
    expect(best).toBeLessThan(BOOSTER_PRICE);
  });

  it("does not buy commons, basic lands or banned cards", () => {
    const { shop } = setup();
    expect(shop.getSellPrice(common)).toBeNull();
    expect(shop.getSellPrice(basicLand)).toBeNull();
    expect(shop.getSellPrice(null)).toBeNull();
    const banned = db.getAll().find(isBannedCard);
    expect(shop.getSellPrice(banned)).toBeNull();
    expect(shop.getSellPrice(uncommon)).toBe(SELL_PRICES.uncommon);
    expect(shop.getSellPrice(rare)).toBe(SELL_PRICES.rare);
  });
});

describe("CampaignShop — sellCard", () => {
  it("sells one copy, credits the player and removes the card at zero copies", () => {
    const { shop, campaign } = setup({ inventory: { [rare.id]: 2 } });
    const first = shop.sellCard(rare.id, campaign);
    expect(first).toMatchObject({ ok: true, price: SELL_PRICES.rare, credits: SELL_PRICES.rare, remaining: 1 });
    expect(shop.getCollectionSize()).toBe(1);
    expect(shop.sellCard(rare.id, campaign).remaining).toBe(0);
    expect(shop.getInventory()).toEqual([]);
    expect(campaign.getProfile().credits).toBe(SELL_PRICES.rare * 2);
  });

  it("keeps the reserved copies", () => {
    const { shop, campaign } = setup({ inventory: { [uncommon.id]: 3 } });
    expect(shop.sellCard(uncommon.id, campaign, { keep: 2 }).ok).toBe(true);
    expect(shop.sellCard(uncommon.id, campaign, { keep: 2 })).toMatchObject({ ok: false, reason: "reserved" });
    expect(shop.getCollectionSize()).toBe(2);
    expect(campaign.getProfile().credits).toBe(SELL_PRICES.uncommon);
  });

  it("refuses cards that are not owned, not sellable or banned, without touching credits", () => {
    const { shop, campaign } = setup({ inventory: { [common.id]: 2, [basicLand.id]: 5 } });
    expect(shop.sellCard(rare.id, campaign)).toMatchObject({ ok: false, reason: "not_owned" });
    expect(shop.sellCard("LEA-XXX", campaign)).toMatchObject({ ok: false, reason: "not_owned" });
    expect(shop.sellCard(common.id, campaign)).toMatchObject({ ok: false, reason: "not_sellable" });
    expect(shop.sellCard(basicLand.id, campaign)).toMatchObject({ ok: false, reason: "not_sellable" });
    expect(campaign.getProfile().credits).toBe(0);
    expect(shop.getCollectionSize()).toBe(7);
  });

  it("rejects an invalid keep value", () => {
    const { shop, campaign } = setup({ inventory: { [rare.id]: 1 } });
    for (const keep of [-1, 1.5, "1"]) expect(() => shop.sellCard(rare.id, campaign, { keep })).toThrow(TypeError);
  });

  it("persists the sale", () => {
    const { shop, campaign, storage } = setup({ inventory: { [rare.id]: 2 } });
    shop.sellCard(rare.id, campaign);
    const restored = new CampaignShop({ cardDatabase: db, storage });
    expect(restored.getInventory().map(entry => [entry.cardId, entry.count])).toEqual([[rare.id, 1]]);
  });

  it("keeps the deck valid when selling with keep set to the copies in the deck", () => {
    const { shop, campaign, storage } = setup({ inventory: { [rare.id]: 3 } });
    const deckBuilder = new DeckBuilder({ cardDatabase: db, shop, storage: createStorage() });
    expect(deckBuilder.addCard(rare.id).ok).toBe(true);
    expect(deckBuilder.addCard(rare.id).ok).toBe(true);
    expect(shop.sellCard(rare.id, campaign, { keep: deckBuilder.getCount(rare.id) }).ok).toBe(true);
    expect(shop.sellCard(rare.id, campaign, { keep: deckBuilder.getCount(rare.id) }).reason).toBe("reserved");
    expect(deckBuilder.getValidation().reason).not.toBe("not_owned");
    expect(new DeckBuilder({ cardDatabase: db, shop: new CampaignShop({ cardDatabase: db, storage }), storage: createStorage(), initialDeck: deckBuilder.getDeck() }).getDeck()).toHaveLength(2);
  });
});

describe("CampaignShop — offer refresh", () => {
  it("replaces all three offers with new, distinct cards", () => {
    const { shop } = setup({ rng: mulberry(7) });
    const before = shop.getOffers();
    const after = shop.refreshOffers();
    expect(after).toHaveLength(3);
    expect(new Set(after.map(offer => offer.cardId)).size).toBe(3);
    for (const offer of after) expect(before.some(old => old.cardId === offer.cardId)).toBe(false);
    for (const offer of after) expect(offer.price).toBe(SHOP_PRICES[db.getById(offer.cardId).rarity]);
    expect(new Set([...before, ...after].map(offer => offer.id)).size).toBe(6);
  });

  it("persists the refreshed offers", () => {
    const { shop, storage } = setup({ rng: mulberry(11) });
    shop.refreshOffers();
    expect(new CampaignShop({ cardDatabase: db, storage }).getOffers()).toEqual(shop.getOffers());
  });

  it("refreshes once per completed match", () => {
    const { shop, campaign } = setup({ rng: mulberry(3) });
    expect(shop.syncWithCampaign(campaign)).toBe(false); // primo utilizzo: registra il punto di partenza
    const initial = shop.getOffers();
    expect(shop.syncWithCampaign(campaign)).toBe(false);
    expect(shop.getOffers()).toEqual(initial);

    campaign.recordMatch({ playerWon: false });
    expect(shop.syncWithCampaign(campaign)).toBe(true);
    const afterMatch = shop.getOffers();
    expect(afterMatch.map(o => o.cardId)).not.toEqual(initial.map(o => o.cardId));
    expect(shop.syncWithCampaign(campaign)).toBe(false);
    expect(shop.getOffers()).toEqual(afterMatch);

    campaign.recordMatch({ playerWon: true });
    expect(shop.syncWithCampaign(campaign)).toBe(true);
  });

  it("does not refresh again when the page is reloaded", () => {
    const { shop, campaign, storage } = setup({ rng: mulberry(5) });
    shop.syncWithCampaign(campaign);
    campaign.recordMatch({ playerWon: true });
    shop.syncWithCampaign(campaign);
    const offers = shop.getOffers();
    const reloaded = new CampaignShop({ cardDatabase: db, storage, rng: mulberry(99) });
    expect(reloaded.syncWithCampaign(campaign)).toBe(false);
    expect(reloaded.getOffers()).toEqual(offers);
  });

  it("does not refresh on a save created before this feature, even with matches already played", () => {
    const campaignStorage = createStorage();
    const campaign = new CampaignProgression({ storage: campaignStorage });
    campaign.recordMatch({ playerWon: true });
    campaign.recordMatch({ playerWon: false });
    const { shop } = setup({ campaignStorage }); // salvataggio senza refreshedAtMatch
    const offers = shop.getOffers();
    expect(shop.syncWithCampaign(campaign)).toBe(false);
    expect(shop.getOffers()).toEqual(offers);
  });

  it("does not refresh when the match counter goes down", () => {
    const { shop, campaign } = setup({ shopData: { refreshedAtMatch: 9 } });
    const offers = shop.getOffers();
    expect(shop.syncWithCampaign(campaign)).toBe(false);
    expect(shop.getOffers()).toEqual(offers);
  });
});

describe("CampaignShop — fewer duplicates", () => {
  it("offers a card you already own much less often", () => {
    const pool = usable.filter(card => card.rarity === "common" && !isBasicLand(card)).slice(0, 4);
    const small = new CardDatabase({ cards: pool });
    const owned = pool[0].id;
    let appearances = 0;
    const trials = 300;
    for (let seed = 1; seed <= trials; seed += 1) {
      const storage = createStorage({ [KEY]: JSON.stringify({ version: 1, inventory: { [owned]: 9 }, offers: [], nextOfferId: 1, starterInventoryInitialized: true }) });
      const shop = new CampaignShop({ cardDatabase: small, storage, rng: mulberry(seed) });
      if (shop.getOffers().some(offer => offer.cardId === owned)) appearances += 1;
    }
    // Con 4 carte e 3 offerte, senza pesi la carta posseduta comparirebbe nel 75% dei casi.
    expect(appearances / trials).toBeLessThan(0.3);
  });

  it("favours cards you do not own when opening boosters, and never repeats a card inside a pack", () => {
    const uncommons = nonBasic("uncommon");
    const unowned = new Set(uncommons.slice(0, 5).map(card => card.id));
    const inventory = Object.fromEntries(uncommons.filter(card => !unowned.has(card.id)).map(card => [card.id, 4]));
    const packs = 150;
    let fromUnowned = 0;
    // Un booster per negozio nuovo: aprendone molti nello stesso negozio le carte appena ottenute
    // entrerebbero in collezione e il loro peso scenderebbe, falsando la media.
    for (let seed = 1; seed <= packs; seed += 1) {
      const { shop, campaign } = setup({ rng: mulberry(seed), inventory });
      campaign.addCredits(BOOSTER_PRICE);
      const pack = shop.buyBooster(campaign).cards;
      expect(new Set(pack.map(card => card.id)).size).toBe(pack.length);
      fromUnowned += pack.filter(card => unowned.has(card.id)).length;
    }
    // Senza pesi: 3 slot x 5/95 ≈ 0,16 per booster. Con i pesi è circa quattro volte tanto.
    expect(fromUnowned / packs).toBeGreaterThan(0.4);
  });

  it("still opens a correctly shaped booster", () => {
    const { shop, campaign } = setup({ rng: mulberry(8) });
    campaign.addCredits(BOOSTER_PRICE);
    const pack = shop.buyBooster(campaign).cards;
    expect(pack).toHaveLength(15);
    expect(pack.filter(card => card.rarity === "rare")).toHaveLength(1);
    expect(pack.filter(card => card.rarity === "uncommon")).toHaveLength(3);
    expect(pack.filter(card => card.rarity === "common")).toHaveLength(11);
    expect(pack.some(isBannedCard)).toBe(false);
  });
});
