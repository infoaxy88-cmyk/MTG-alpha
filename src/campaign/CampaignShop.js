import { isBannedCard } from "../cards/BannedCards.js";
import { isBasicLand } from "./DeckBuilder.js";
import { readSave } from "./SaveMigration.js";
const SHOP_VERSION = 1;
export const SHOP_PRICES = Object.freeze({ common: 3, uncommon: 6, rare: 12 });
/**
 * Tipi di booster. `slots` indica quante carte contiene per ciascun gruppo: le rarità
 * (`common`, `uncommon`, `rare`) pescano solo carte non terra, mentre `land` pesca terre base.
 * I prezzi dei booster di carte stanno sotto la somma dei prezzi delle singole e lo sconto cresce
 * con la quantità di carte comuni: più il booster garantisce carte rare, meno conviene rispetto
 * alle singole. Nel booster Terre le carte si possono ripetere (le terre base nel catalogo sono
 * solo dieci) e ogni terra ha la stessa probabilità.
 */
export const BOOSTER_TYPES = Object.freeze({
  common: Object.freeze({ id: "common", name: "Booster Comuni", price: 11, slots: Object.freeze({ common: 10 }) }),
  uncommon: Object.freeze({ id: "uncommon", name: "Booster Non comuni", price: 9, slots: Object.freeze({ uncommon: 5 }) }),
  rare: Object.freeze({ id: "rare", name: "Booster Rare", price: 14, slots: Object.freeze({ rare: 2 }) }),
  mix: Object.freeze({ id: "mix", name: "Booster Misto", price: 15, slots: Object.freeze({ rare: 1, uncommon: 3, common: 6 }) }),
  lands: Object.freeze({ id: "lands", name: "Booster Terre", price: 5, slots: Object.freeze({ land: 15 }) })
});
export const DEFAULT_BOOSTER_TYPE = "mix";

/**
 * Booster a tema: tutte le carte sono del colore scelto (le carte multicolore non esistono in Alpha).
 * Come il Misto ma costano di più, perché si sceglie il colore. "artifact" raccoglie artefatti e terre
 * non base, che non hanno comuni: due rare e quattro non comuni.
 */
export const THEMED_BOOSTER = Object.freeze({
  id: "theme", name: "Booster a tema", price: 18,
  slots: Object.freeze({ rare: 1, uncommon: 3, common: 6 })
});
export const THEMES = Object.freeze({
  W: Object.freeze({ id: "W", name: "Bianco", price: 18, slots: THEMED_BOOSTER.slots }),
  U: Object.freeze({ id: "U", name: "Blu", price: 18, slots: THEMED_BOOSTER.slots }),
  B: Object.freeze({ id: "B", name: "Nero", price: 18, slots: THEMED_BOOSTER.slots }),
  R: Object.freeze({ id: "R", name: "Rosso", price: 18, slots: THEMED_BOOSTER.slots }),
  G: Object.freeze({ id: "G", name: "Verde", price: 18, slots: THEMED_BOOSTER.slots }),
  A: Object.freeze({ id: "A", name: "Artefatti e terre", price: 18, slots: Object.freeze({ rare: 2, uncommon: 4 }) })
});
function matchesTheme(card, theme) {
  const colors = card.color ?? [];
  return theme === "A" ? colors.length === 0 : colors.includes(theme);
}
/**
 * Prezzi di vendita, volutamente bassi (circa un sesto del prezzo di acquisto). I comuni e le terre
 * base non si vendono: ogni booster ne contiene molti e rivenderli renderebbe conveniente comprare
 * booster solo per rivenderli. Con questi valori nessun booster rende più di 5 crediti, contro un
 * prezzo di almeno 6 (vedi `getBoosterSellValue`).
 */
export const SELL_PRICES = Object.freeze({ common: 1, uncommon: 1, rare: 2 });

/** Il massimo che si può ricavare rivendendo tutte le carte di un booster, nel caso migliore. */
export function getBoosterSellValue(type) {
  return Object.entries(type.slots).reduce((sum, [rarity, count]) => sum + (SELL_PRICES[rarity] ?? 0) * count, 0);
}
const OFFER_COUNT = 3;

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

function safeInventory(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [id, count] of Object.entries(value)) {
    if (typeof id === "string" && Number.isSafeInteger(count) && count > 0) result[id] = count;
  }
  return result;
}

export class CampaignShop {
  constructor({ cardDatabase, storage, storageKey = "magic-alpha-shop-v1", rng = Math.random } = {}) {
    if (!cardDatabase || typeof cardDatabase.getAll !== "function") throw new TypeError("cardDatabase non valido.");
    if (typeof rng !== "function") throw new TypeError("rng deve essere una funzione.");
    this.db = cardDatabase;
    this.storage = storage === undefined ? browserStorage() : storage;
    this.storageKey = storageKey;
    this.rng = rng;
    this.cards = this.db.getAll().filter(card => !isBannedCard(card)); // banned cards are never offered or put in boosters
    this.inventory = {};
    this.offers = [];
    this.nextOfferId = 1;
    this.starterInventoryInitialized = false;
    this.refreshedAtMatch = null; // numero di duelli completati all'ultimo rinnovo delle offerte
    this.#load();
    this.#refillOffers();
  }

  #load() {
    try {
      const { data } = readSave(this.storage, this.storageKey, { version: SHOP_VERSION });
      if (!data) return;
      this.inventory = safeInventory(data.inventory);
      this.nextOfferId = Number.isSafeInteger(data.nextOfferId) && data.nextOfferId > 0 ? data.nextOfferId : 1;
      this.starterInventoryInitialized = data.starterInventoryInitialized === true;
      this.refreshedAtMatch = Number.isSafeInteger(data.refreshedAtMatch) && data.refreshedAtMatch >= 0 ? data.refreshedAtMatch : null;
      this.offers = Array.isArray(data.offers)
        ? data.offers.filter(o => this.db.getById(o?.cardId) && !isBannedCard(o.cardId) && !isBasicLand(this.db.getById(o.cardId)) && Number.isSafeInteger(o.price) && o.price > 0 && typeof o.id === "string").slice(0, OFFER_COUNT)
        : [];
    } catch {
      this.inventory = {};
      this.offers = [];
      this.nextOfferId = 1;
    }
  }

  #save() {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify({
        version: SHOP_VERSION, inventory: this.inventory, offers: this.offers, nextOfferId: this.nextOfferId,
        starterInventoryInitialized: this.starterInventoryInitialized, refreshedAtMatch: this.refreshedAtMatch
      }));
    } catch { /* Il negozio resta utilizzabile nella sessione corrente. */ }
  }

  /**
   * Estrae e rimuove da `pool` una carta a caso. Le carte che possiedi già hanno meno probabilità
   * di uscire (peso 1 / (1 + copie possedute)), così offerte e booster evitano i doppioni.
   */
  #randomCard(pool) {
    if (!pool.length) return null;
    const weights = pool.map(card => 1 / (1 + (this.inventory[card.id] ?? 0)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const roll = Math.min(Math.max(this.rng(), 0), 1 - Number.EPSILON) * total;
    let index = weights.length - 1;
    for (let i = 0, acc = 0; i < weights.length; i += 1) {
      acc += weights[i];
      if (roll < acc) { index = i; break; }
    }
    return pool.splice(index, 1)[0];
  }

  #makeOffer(excluded = new Set()) {
    const alreadyOffered = new Set(this.offers.map(offer => offer.cardId));
    // Le terre base si comprano solo nel booster Terre, mai come offerta singola.
    const eligible = this.cards.filter(card => SHOP_PRICES[card.rarity] && !isBasicLand(card) && !alreadyOffered.has(card.id));
    // Se possibile non ripropone le carte appena rimosse; se non ce ne sono altre, le riammette.
    const fresh = eligible.filter(card => !excluded.has(card.id));
    const card = this.#randomCard(fresh.length ? fresh : [...eligible]);
    if (!card) return null;
    return { id: `single-${this.nextOfferId++}`, cardId: card.id, price: SHOP_PRICES[card.rarity] };
  }

  #refillOffers(excluded) {
    while (this.offers.length < OFFER_COUNT) {
      const offer = this.#makeOffer(excluded);
      if (!offer) break;
      this.offers.push(offer);
    }
    this.#save();
  }

  getOffers() {
    return this.offers.map(offer => ({ ...offer, card: this.db.getById(offer.cardId) }));
  }

  getInventory() {
    return Object.entries(this.inventory)
      .map(([cardId, count]) => ({ cardId, count, card: this.db.getById(cardId) }))
      .filter(entry => entry.card && !isBannedCard(entry.card))
      .sort((a, b) => a.card.name.localeCompare(b.card.name, "it"));
  }

  /** Carte che si possono collezionare (booster e offerte): terre base e carte bandite escluse. */
  getCollectibleCards() {
    return this.cards.filter(card => SHOP_PRICES[card.rarity] && !isBasicLand(card));
  }

  getCollectionSize() { return Object.values(this.inventory).reduce((sum, count) => sum + count, 0); }

  ensureStarterInventory(cardIds) {
    if (this.starterInventoryInitialized) return false;
    if (!Array.isArray(cardIds) || cardIds.some(id => !this.db.getById(id))) {
      throw new TypeError("Il mazzo iniziale contiene carte non presenti nel catalogo.");
    }
    for (const id of cardIds) this.inventory[id] = (this.inventory[id] ?? 0) + 1;
    this.starterInventoryInitialized = true;
    this.#save();
    return true;
  }

  #addCards(cards) {
    for (const card of cards) this.inventory[card.id] = (this.inventory[card.id] ?? 0) + 1;
    this.#save();
  }

  /** Sostituisce tutte le offerte con carte nuove (diverse da quelle appena rimosse, se possibile). */
  refreshOffers() {
    const previous = new Set(this.offers.map(offer => offer.cardId));
    this.offers = [];
    this.#refillOffers(previous);
    return this.getOffers();
  }

  /**
   * Rinnova le offerte una volta per ogni duello completato dalla campagna. Il numero di duelli
   * dell'ultimo rinnovo è salvato, quindi ricaricare la pagina non cambia le offerte; al primo
   * utilizzo (anche con un salvataggio precedente) lo registra senza rinnovare.
   */
  syncWithCampaign(campaign) {
    const matches = campaign.getProfile().completedMatches;
    if (this.refreshedAtMatch === matches) return false;
    const shouldRefresh = this.refreshedAtMatch !== null && matches > this.refreshedAtMatch;
    this.refreshedAtMatch = matches;
    if (shouldRefresh) this.refreshOffers(); else this.#save();
    return shouldRefresh;
  }

  /** Prezzo di vendita di una carta, o null se la carta non si può vendere. */
  getSellPrice(card) {
    if (!card || isBannedCard(card) || isBasicLand(card)) return null;
    return SELL_PRICES[card.rarity] ?? null;
  }

  /**
   * Vende una copia. `keep` è il numero di copie da non toccare (ad esempio quelle nel mazzo),
   * così il mazzo resta sempre valido dopo una vendita.
   */
  sellCard(cardId, campaign, { keep = 0 } = {}) {
    if (!Number.isSafeInteger(keep) || keep < 0) throw new TypeError("keep deve essere un intero non negativo.");
    const card = this.db.getById(cardId);
    const owned = this.inventory[cardId] ?? 0;
    if (!card || owned <= 0) return { ok: false, reason: "not_owned" };
    const price = this.getSellPrice(card);
    if (price === null) return { ok: false, reason: "not_sellable" };
    if (owned - 1 < keep) return { ok: false, reason: "reserved" };
    campaign.addCredits(price);
    if (owned === 1) delete this.inventory[cardId]; else this.inventory[cardId] = owned - 1;
    this.#save();
    return { ok: true, card, price, credits: campaign.getProfile().credits, remaining: owned - 1 };
  }

  buySingle(offerId, campaign) {
    const index = this.offers.findIndex(offer => offer.id === offerId);
    if (index < 0) return { ok: false, reason: "offer_unavailable" };
    const offer = this.offers[index];
    if (!campaign.spendCredits(offer.price)) return { ok: false, reason: "insufficient_credits", price: offer.price };
    const card = this.db.getById(offer.cardId);
    this.#addCards([card]);
    this.offers.splice(index, 1);
    this.#refillOffers();
    return { ok: true, card, price: offer.price, credits: campaign.getProfile().credits };
  }

  getBoosterTypes() { return Object.values(BOOSTER_TYPES); }

  getThemes() { return Object.values(THEMES); }

  buyBooster(campaign, typeId = DEFAULT_BOOSTER_TYPE, { theme } = {}) {
    let type = Object.hasOwn(BOOSTER_TYPES, typeId) ? BOOSTER_TYPES[typeId] : null;
    if (typeId === THEMED_BOOSTER.id) {
      const chosen = typeof theme === "string" && Object.hasOwn(THEMES, theme) ? THEMES[theme] : null;
      if (!chosen) return { ok: false, reason: "unknown_theme" };
      type = { ...THEMED_BOOSTER, name: `${THEMED_BOOSTER.name}: ${chosen.name}`, price: chosen.price, slots: chosen.slots, theme: chosen.id };
    }
    if (!type) return { ok: false, reason: "unknown_booster" };
    if (!campaign.spendCredits(type.price)) return { ok: false, reason: "insufficient_credits", price: type.price };
    // Le terre base hanno rarità comune ma non escono nei booster di carte: hanno il loro booster.
    const remaining = this.cards.filter(card => SHOP_PRICES[card.rarity] && !isBasicLand(card) && (!type.theme || matchesTheme(card, type.theme)));
    const lands = this.cards.filter(isBasicLand);
    const pack = [];
    for (const [group, count] of Object.entries(type.slots)) {
      for (let i = 0; i < count; i += 1) {
        if (group === "land") {
          if (!lands.length) break;
          const roll = Math.min(Math.max(this.rng(), 0), 1 - Number.EPSILON);
          pack.push(lands[Math.floor(roll * lands.length)]);
          continue;
        }
        // Mai carte di un'altra rarità: se il pool fosse esaurito il booster resterebbe più corto.
        const card = this.#randomCard(remaining.filter(item => item.rarity === group));
        if (!card) break;
        pack.push(card);
        remaining.splice(remaining.findIndex(item => item.id === card.id), 1);
      }
    }
    this.#addCards(pack);
    return { ok: true, type, cards: pack, price: type.price, credits: campaign.getProfile().credits };
  }
}
