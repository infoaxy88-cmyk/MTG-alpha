import { readSave } from "./SaveMigration.js";
import { isBannedCard } from "../cards/BannedCards.js";
export const DECK_SIZE = 40;
export const MAX_NON_BASIC_COPIES = 4;

export function isBasicLand(card) {
  return /\bBasic Land\b/i.test(String(card?.type ?? ""));
}

export class DeckBuilder {
  constructor({ cardDatabase, shop, storage, storageKey = "magic-alpha-deck-v1", initialDeck = [] } = {}) {
    if (!cardDatabase || typeof cardDatabase.getById !== "function") throw new TypeError("cardDatabase non valido.");
    if (!shop || typeof shop.getInventory !== "function") throw new TypeError("shop non valido.");
    this.db = cardDatabase;
    this.shop = shop;
    this.storage = storage === undefined ? this.#browserStorage() : storage;
    this.storageKey = storageKey;
    this.deck = this.#load(initialDeck);
  }

  #browserStorage() {
    try { return globalThis.localStorage; } catch { return null; }
  }

  #load(initialDeck) {
    try {
      const { data: parsed } = readSave(this.storage, this.storageKey, { version: 1, migrations: { 0: data => data } });
      if (Array.isArray(parsed?.cards) && this.#validatePartial(parsed.cards).ok) return [...parsed.cards];
    } catch { /* Usa il mazzo iniziale se il salvataggio non è leggibile. */ }
    const starter = Array.isArray(initialDeck) ? [...initialDeck] : [];
    return this.#validatePartial(starter).ok ? starter : [];
  }

  #save() {
    try { this.storage?.setItem(this.storageKey, JSON.stringify({ version: 1, cards: this.deck })); }
    catch { /* L'editor resta utilizzabile per la sessione corrente. */ }
  }

  #ownedCount(cardId) {
    return this.shop.getInventory().find(entry => entry.cardId === cardId)?.count ?? 0;
  }

  #validatePartial(cards) {
    if (!Array.isArray(cards)) return { ok: false, reason: "invalid_deck" };
    const counts = new Map();
    for (const id of cards) {
      const card = this.db.getById(id);
      if (!card) return { ok: false, reason: "unknown_card", cardId: id };
      if (isBannedCard(card)) return { ok: false, reason: "banned", cardId: id };
      const count = (counts.get(id) ?? 0) + 1;
      counts.set(id, count);
      if (count > this.#ownedCount(id)) return { ok: false, reason: "not_owned", cardId: id };
      if (!isBasicLand(card) && count > MAX_NON_BASIC_COPIES) return { ok: false, reason: "copy_limit", cardId: id };
    }
    if (cards.length > DECK_SIZE) return { ok: false, reason: "deck_too_large" };
    return { ok: true };
  }

  getDeck() { return [...this.deck]; }
  getCount(cardId) { return this.deck.filter(id => id === cardId).length; }
  getSize() { return this.deck.length; }

  getValidation() {
    const partial = this.#validatePartial(this.deck);
    if (!partial.ok) return { ...partial, valid: false, count: this.deck.length, required: DECK_SIZE };
    return { ok: true, valid: this.deck.length === DECK_SIZE, reason: this.deck.length === DECK_SIZE ? null : "deck_incomplete", count: this.deck.length, required: DECK_SIZE, remaining: DECK_SIZE - this.deck.length };
  }

  addCard(cardId) {
    const card = this.db.getById(cardId);
    if (!card) return { ok: false, reason: "unknown_card" };
    if (isBannedCard(card)) return { ok: false, reason: "banned" };
    if (this.deck.length >= DECK_SIZE) return { ok: false, reason: "deck_full" };
    const count = this.getCount(cardId);
    if (!isBasicLand(card) && count >= MAX_NON_BASIC_COPIES) return { ok: false, reason: "copy_limit" };
    if (count >= this.#ownedCount(cardId)) return { ok: false, reason: "not_owned" };
    this.deck.push(cardId);
    this.#save();
    return { ok: true, count: count + 1, validation: this.getValidation() };
  }

  removeCard(cardId) {
    const index = this.deck.lastIndexOf(cardId);
    if (index < 0) return { ok: false, reason: "not_in_deck" };
    this.deck.splice(index, 1);
    this.#save();
    return { ok: true, count: this.getCount(cardId), validation: this.getValidation() };
  }

  replaceDeck(cards) {
    const validation = this.#validatePartial(cards);
    if (!validation.ok) return validation;
    this.deck = [...cards];
    this.#save();
    return { ok: true, validation: this.getValidation() };
  }

  getDeckEntries() {
    const counts = new Map();
    for (const id of this.deck) counts.set(id, (counts.get(id) ?? 0) + 1);
    return [...counts.entries()].map(([cardId, count]) => ({ cardId, count, card: this.db.getById(cardId) }))
      .sort((a, b) => a.card.name.localeCompare(b.card.name, "it"));
  }
}
