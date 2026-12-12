import { readSave } from "./SaveMigration.js";

export const DECK_LIBRARY_KEY = "magic-alpha-decklib-v1";
export const MAX_SAVED_DECKS = 10;
export const MAX_DECK_NAME = 30;

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export function cleanDeckName(name) {
  return String(name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_DECK_NAME);
}

/** Mazzi salvati con un nome: si possono ricaricare nell'editor in qualsiasi momento. */
export class DeckLibrary {
  constructor({ storage, storageKey = DECK_LIBRARY_KEY, now = () => Date.now() } = {}) {
    this.storage = storage === undefined ? browserStorage() : storage;
    this.storageKey = storageKey;
    this.now = now;
    this.decks = [];
    this.nextId = 1;
    this.#load();
  }

  #load() {
    try {
      const { data } = readSave(this.storage, this.storageKey, { version: 1 });
      if (!data || !Array.isArray(data.decks)) return;
      this.decks = data.decks
        .filter(deck => deck && typeof deck.id === "string" && typeof deck.name === "string" && Array.isArray(deck.cards) && deck.cards.every(id => typeof id === "string"))
        .slice(0, MAX_SAVED_DECKS)
        .map(deck => ({ id: deck.id, name: cleanDeckName(deck.name) || "Mazzo", cards: [...deck.cards], updatedAt: Number(deck.updatedAt) || 0 }));
      this.nextId = Number.isSafeInteger(data.nextId) && data.nextId > 0 ? data.nextId : this.decks.length + 1;
    } catch { this.decks = []; }
  }

  #save() {
    try { this.storage?.setItem(this.storageKey, JSON.stringify({ version: 1, decks: this.decks, nextId: this.nextId })); }
    catch { /* la libreria resta utilizzabile nella sessione */ }
  }

  list() {
    return this.decks.map(deck => ({ ...deck, cards: [...deck.cards], count: deck.cards.length }));
  }

  get(id) {
    const deck = this.decks.find(item => item.id === id);
    return deck ? { ...deck, cards: [...deck.cards], count: deck.cards.length } : null;
  }

  /** Salva il mazzo con quel nome; un nome già usato (senza distinguere le maiuscole) viene sovrascritto. */
  save(name, cards) {
    const clean = cleanDeckName(name);
    if (!clean) return { ok: false, reason: "empty_name" };
    if (!Array.isArray(cards) || !cards.length || cards.some(id => typeof id !== "string")) return { ok: false, reason: "empty_deck" };
    const existing = this.decks.find(deck => deck.name.toLocaleLowerCase("it") === clean.toLocaleLowerCase("it"));
    if (existing) {
      existing.cards = [...cards];
      existing.updatedAt = this.now();
      this.#save();
      return { ok: true, replaced: true, deck: this.get(existing.id) };
    }
    if (this.decks.length >= MAX_SAVED_DECKS) return { ok: false, reason: "too_many" };
    const deck = { id: `deck-${this.nextId++}`, name: clean, cards: [...cards], updatedAt: this.now() };
    this.decks.push(deck);
    this.#save();
    return { ok: true, replaced: false, deck: this.get(deck.id) };
  }

  remove(id) {
    const index = this.decks.findIndex(deck => deck.id === id);
    if (index < 0) return { ok: false, reason: "not_found" };
    this.decks.splice(index, 1);
    this.#save();
    return { ok: true };
  }
}
