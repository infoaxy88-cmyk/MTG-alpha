import { describe, expect, it } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { isBannedCard } from "../src/cards/BannedCards.js";
import { CampaignProgression } from "../src/campaign/CampaignProgression.js";
import { CampaignShop, BOOSTER_TYPES, THEMES, THEMED_BOOSTER, SELL_PRICES, SHOP_PRICES, getBoosterSellValue } from "../src/campaign/CampaignShop.js";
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
  it("sells commons, uncommons and rares for at most a third of what they cost", () => {
    expect(Object.keys(SELL_PRICES).sort()).toEqual(["common", "rare", "uncommon"]);
    for (const rarity of Object.keys(SELL_PRICES)) {
      expect(SELL_PRICES[rarity]).toBeGreaterThan(0);
      expect(SELL_PRICES[rarity] * 3).toBeLessThanOrEqual(SHOP_PRICES[rarity]);
    }
    expect(SELL_PRICES.common).toBe(1);
  });

  it("makes it impossible to profit by selling the contents of any booster", () => {
    for (const type of Object.values(BOOSTER_TYPES)) {
      expect(getBoosterSellValue(type)).toBeLessThan(type.price);
    }
  });

  it("keeps the most common-heavy boosters unprofitable even though commons sell for 1", () => {
    expect(getBoosterSellValue(BOOSTER_TYPES.common)).toBe(10);
    expect(BOOSTER_TYPES.common.price).toBeGreaterThan(getBoosterSellValue(BOOSTER_TYPES.common));
    // Anche aprendo e rivendendo tutto, ogni booster costa più di quanto rende.
    for (const type of [...Object.values(BOOSTER_TYPES), ...Object.values(THEMES)]) {
      expect(getBoosterSellValue(type)).toBeLessThan(type.price);
    }
  });

  it("buys commons for 1 credit but not basic lands or banned cards", () => {
    const { shop } = setup();
    expect(shop.getSellPrice(common)).toBe(1);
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

  it("sells a common for 1 credit, one copy at a time", () => {
    const { shop, campaign } = setup({ inventory: { [common.id]: 2 } });
    expect(shop.sellCard(common.id, campaign)).toMatchObject({ ok: true, price: 1, credits: 1, remaining: 1 });
    expect(shop.sellCard(common.id, campaign, { keep: 1 })).toMatchObject({ ok: false, reason: "reserved" });
    expect(campaign.getProfile().credits).toBe(1);
  });

  it("refuses cards that are not owned, not sellable or banned, without touching credits", () => {
    const { shop, campaign } = setup({ inventory: { [common.id]: 2, [basicLand.id]: 5 } });
    expect(shop.sellCard(rare.id, campaign)).toMatchObject({ ok: false, reason: "not_owned" });
    expect(shop.sellCard("LEA-XXX", campaign)).toMatchObject({ ok: false, reason: "not_owned" });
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
      campaign.addCredits(BOOSTER_TYPES.uncommon.price);
      const pack = shop.buyBooster(campaign, "uncommon").cards;
      expect(new Set(pack.map(card => card.id)).size).toBe(pack.length);
      fromUnowned += pack.filter(card => unowned.has(card.id)).length;
    }
    // Senza pesi: 5 slot x 5/95 ≈ 0,26 per booster. Con i pesi è circa quattro volte tanto.
    expect(fromUnowned / packs).toBeGreaterThan(0.6);
  });
});

describe("CampaignShop — booster types", () => {
  const priceOfSingles = type => Object.entries(type.slots).reduce((sum, [group, count]) => sum + (SHOP_PRICES[group === "land" ? "common" : group]) * count, 0);
  // Le terre base sono un gruppo a parte, anche se hanno rarità comune.
  const groupCounts = cards => cards.reduce((acc, card) => {
    const group = isBasicLand(card) ? "land" : card.rarity;
    return { ...acc, [group]: (acc[group] ?? 0) + 1 };
  }, {});

  it("offers the five booster types with the requested contents", () => {
    expect(Object.keys(BOOSTER_TYPES)).toEqual(["common", "uncommon", "rare", "mix", "lands"]);
    expect(BOOSTER_TYPES.rare.slots).toEqual({ rare: 2 });
    expect(BOOSTER_TYPES.uncommon.slots).toEqual({ uncommon: 5 });
    expect(BOOSTER_TYPES.common.slots).toEqual({ common: 10 });
    expect(BOOSTER_TYPES.mix.slots).toEqual({ rare: 1, uncommon: 3, common: 6 });
    expect(BOOSTER_TYPES.lands.slots).toEqual({ land: 15 });
    expect(setup().shop.getBoosterTypes()).toHaveLength(5);
    expect(new Set(Object.values(BOOSTER_TYPES).map(type => type.name)).size).toBe(5);
  });

  it("prices every booster below the sum of its cards as singles, and keeps prices modest", () => {
    for (const type of Object.values(BOOSTER_TYPES)) {
      expect(Number.isSafeInteger(type.price) && type.price > 0).toBe(true);
      expect(type.price).toBeLessThan(priceOfSingles(type));
      expect(type.price).toBeLessThanOrEqual(15);
    }
  });

  it("charges the price of the booster type that was bought", () => {
    for (const type of Object.values(BOOSTER_TYPES)) {
      const { shop, campaign } = setup({ rng: mulberry(1) });
      campaign.addCredits(type.price + 3);
      const result = shop.buyBooster(campaign, type.id);
      expect(result).toMatchObject({ ok: true, price: type.price, credits: 3 });
      expect(campaign.getProfile().credits).toBe(3);
    }
  });

  it("opens each type with exactly its slots and nothing banned", () => {
    for (const type of Object.values(BOOSTER_TYPES)) {
      for (let seed = 1; seed <= 20; seed += 1) {
        const { shop, campaign } = setup({ rng: mulberry(seed) });
        campaign.addCredits(type.price);
        const { cards } = shop.buyBooster(campaign, type.id);
        expect(groupCounts(cards)).toEqual(type.slots);
        expect(cards.some(isBannedCard)).toBe(false);
        expect(shop.getCollectionSize()).toBe(cards.length);
      }
    }
  });

  it("never offers basic lands as single offers, even after refreshes and from old saves", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const { shop } = setup({ rng: mulberry(seed) });
      for (let i = 0; i < 5; i += 1) {
        expect(shop.getOffers().some(offer => isBasicLand(offer.card))).toBe(false);
        shop.refreshOffers();
      }
    }
    const old = JSON.stringify({ version: 1, inventory: {}, nextOfferId: 2, offers: [{ id: "single-1", cardId: basicLand.id, price: 1 }] });
    const shop = new CampaignShop({ cardDatabase: db, storage: createStorage({ [KEY]: old }), rng: mulberry(1) });
    expect(shop.getOffers().some(offer => isBasicLand(offer.card))).toBe(false);
  });

  it("never puts basic lands in a booster of cards, and keeps those cards distinct", () => {
    for (const id of ["common", "uncommon", "rare", "mix"]) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const { shop, campaign } = setup({ rng: mulberry(seed) });
        campaign.addCredits(BOOSTER_TYPES[id].price);
        const { cards } = shop.buyBooster(campaign, id);
        expect(cards.some(isBasicLand)).toBe(false);
        expect(new Set(cards.map(card => card.id)).size).toBe(cards.length);
      }
    }
  });

  it("opens 15 random basic lands in the Terre booster, repeats allowed", () => {
    const landIds = new Set(usable.filter(isBasicLand).map(card => card.id));
    const names = new Set();
    let repeats = 0;
    for (let seed = 1; seed <= 100; seed += 1) {
      const { shop, campaign } = setup({ rng: mulberry(seed) });
      campaign.addCredits(BOOSTER_TYPES.lands.price);
      const { cards } = shop.buyBooster(campaign, "lands");
      expect(cards).toHaveLength(15);
      for (const card of cards) { expect(landIds.has(card.id)).toBe(true); names.add(card.name); }
      if (new Set(cards.map(card => card.id)).size < cards.length) repeats += 1;
      expect(shop.getCollectionSize()).toBe(15);
    }
    expect(names).toEqual(new Set(["Plains", "Island", "Swamp", "Mountain", "Forest"]));
    expect(repeats).toBeGreaterThan(0); // 15 terre da 10 carte diverse: le ripetizioni sono inevitabili
  });

  it("draws every basic land with the same chance, ignoring what you already own", () => {
    const forest = usable.find(card => card.name === "Forest");
    const counts = {};
    for (let seed = 1; seed <= 200; seed += 1) {
      const { shop, campaign } = setup({ rng: mulberry(seed), inventory: { [forest.id]: 20 } });
      campaign.addCredits(BOOSTER_TYPES.lands.price);
      for (const card of shop.buyBooster(campaign, "lands").cards) counts[card.name] = (counts[card.name] ?? 0) + 1;
    }
    // 3000 terre su 5 nomi: ciascuno circa 600. Con i pesi delle altre estrazioni le Forest sparirebbero.
    for (const name of ["Plains", "Island", "Swamp", "Mountain", "Forest"]) {
      expect(counts[name]).toBeGreaterThan(450);
      expect(counts[name]).toBeLessThan(750);
    }
  });

  it("defaults to the Misto booster", () => {
    const { shop, campaign } = setup({ rng: mulberry(2) });
    campaign.addCredits(BOOSTER_TYPES.mix.price);
    expect(shop.buyBooster(campaign).type.id).toBe("mix");
  });

  it("rejects unknown types and missing credits without charging anything", () => {
    const { shop, campaign } = setup();
    campaign.addCredits(BOOSTER_TYPES.rare.price - 1);
    expect(shop.buyBooster(campaign, "gold")).toMatchObject({ ok: false, reason: "unknown_booster" });
    expect(shop.buyBooster(campaign, "constructor")).toMatchObject({ ok: false, reason: "unknown_booster" });
    expect(shop.buyBooster(campaign, "rare")).toMatchObject({ ok: false, reason: "insufficient_credits", price: BOOSTER_TYPES.rare.price });
    expect(campaign.getProfile().credits).toBe(BOOSTER_TYPES.rare.price - 1);
    expect(shop.getCollectionSize()).toBe(0);
  });
});

describe("themed boosters", () => {
  const colorOf = card => card.color ?? [];

  it("only contains cards of the chosen colour, in the right rarities, never basic lands or banned cards", () => {
    for (const theme of Object.values(THEMES)) {
      for (let seed = 1; seed <= 25; seed += 1) {
        const { shop, campaign } = setup({ rng: mulberry(seed) });
        campaign.addCredits(theme.price);
        const result = shop.buyBooster(campaign, "theme", { theme: theme.id });
        expect(result.ok).toBe(true);
        expect(result.type.name).toContain(theme.name);
        const { cards } = result;
        expect(cards).toHaveLength(Object.values(theme.slots).reduce((a, b) => a + b, 0));
        for (const [rarity, count] of Object.entries(theme.slots)) expect(cards.filter(card => card.rarity === rarity)).toHaveLength(count);
        for (const card of cards) {
          expect(theme.id === "A" ? colorOf(card).length === 0 : colorOf(card).includes(theme.id)).toBe(true);
          expect(isBasicLand(card) || isBannedCard(card)).toBe(false);
        }
        expect(new Set(cards.map(card => card.id)).size).toBe(cards.length);
      }
    }
  });

  it("charges the theme price, adds the cards to the collection and never pays back more than it costs", () => {
    const { shop, campaign } = setup({ rng: mulberry(3) });
    campaign.addCredits(50);
    const before = campaign.getProfile().credits;
    const { cards, price } = shop.buyBooster(campaign, "theme", { theme: "U" });
    expect(campaign.getProfile().credits).toBe(before - price);
    for (const card of cards) expect(shop.getInventory().find(entry => entry.cardId === card.id)?.count).toBeGreaterThan(0);
    for (const theme of Object.values(THEMES)) expect(getBoosterSellValue({ slots: theme.slots })).toBeLessThan(theme.price);
    expect(THEMED_BOOSTER.price).toBeGreaterThan(BOOSTER_TYPES.mix.price);
  });

  it("refuses an unknown theme or insufficient credits without spending anything", () => {
    const { shop, campaign } = setup({ rng: mulberry(4) });
    campaign.addCredits(100);
    const before = campaign.getProfile().credits;
    expect(shop.buyBooster(campaign, "theme", { theme: "Z" })).toEqual({ ok: false, reason: "unknown_theme" });
    expect(shop.buyBooster(campaign, "theme")).toEqual({ ok: false, reason: "unknown_theme" });
    expect(campaign.getProfile().credits).toBe(before);
    const poor = setup({ rng: mulberry(5) });
    expect(poor.shop.buyBooster(poor.campaign, "theme", { theme: "R" }).reason).toBe("insufficient_credits");
    expect(Object.keys(BOOSTER_TYPES)).not.toContain("theme");
  });
});
