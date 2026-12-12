import { readSave } from "./SaveMigration.js";

export const NEW_CARDS_KEY = "magic-alpha-newcards-v1";

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/**
 * Ricorda le carte aggiunte alla collezione con booster o acquisti, finché non vengono viste.
 * Per ogni carta: `added` = copie aggiunte e non ancora viste, `fresh` = prima volta che la possiedi.
 */
export class NewCardsTracker {
  constructor({ storage, storageKey = NEW_CARDS_KEY } = {}) {
    this.storage = storage === undefined ? browserStorage() : storage;
    this.storageKey = storageKey;
    this.cards = {};
    try {
      const { data } = readSave(this.storage, this.storageKey, { version: 1 });
      for (const [id, entry] of Object.entries(data?.cards ?? {})) {
        if (entry && Number.isSafeInteger(entry.added) && entry.added > 0) this.cards[id] = { added: entry.added, fresh: entry.fresh === true };
      }
    } catch { this.cards = {}; }
  }

  #save() {
    try { this.storage?.setItem(this.storageKey, JSON.stringify({ version: 1, cards: this.cards })); } catch { /* solo un aiuto visivo */ }
  }

  /** `cards`: carte aggiunte (anche ripetute); `ownedBefore(id)` = copie possedute prima dell'acquisto. */
  record(cards, ownedBefore = () => 0) {
    const added = new Map();
    for (const card of cards) added.set(card.id, (added.get(card.id) ?? 0) + 1);
    const summary = [];
    for (const [id, count] of added) {
      const fresh = (ownedBefore(id) ?? 0) === 0;
      const previous = this.cards[id];
      this.cards[id] = { added: (previous?.added ?? 0) + count, fresh: previous?.fresh === true || fresh };
      summary.push({ cardId: id, added: count, fresh });
    }
    this.#save();
    return summary;
  }

  get(cardId) { return this.cards[cardId] ?? null; }
  /** Numero di carte diverse ancora da vedere (solo quelle ancora possedute, se `isOwned` è dato). */
  count(isOwned = () => true) { return Object.keys(this.cards).filter(isOwned).length; }
  markSeen(cardId) { if (this.cards[cardId]) { delete this.cards[cardId]; this.#save(); return true; } return false; }
  clear() { this.cards = {}; this.#save(); }
}
