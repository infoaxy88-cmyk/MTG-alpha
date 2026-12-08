/**
 * Read-only facade over the static LEA catalogue.
 * Imported card text is data, not executable rules.
 */
/** Tokens are not part of the catalogue (never listed in the collection); they only exist as in-game instances. */
const TOKEN_DEFINITIONS = Object.freeze({
  "TOKEN-WASP": Object.freeze({ id: "TOKEN-WASP", name: "Giant Wasp", color: [], manaCost: "", manaValue: 0, type: "Artifact Creature \u2014 Insect",
    subtype: ["Insect"], power: "1", toughness: "1", abilities: ["Flying"], originalText: "Flying (token created by The Hive)", normalizedText: "Flying", effects: [] })
});

export class CardDatabase {
  constructor(database) {
    if (!database || !Array.isArray(database.cards)) {
      throw new TypeError("Database non valido: atteso un array cards.");
    }

    this.metadata = {
      schemaVersion: database.schemaVersion ?? null,
      set: database.set ?? null,
      dataStatus: database.dataStatus ?? null
    };

    this.cards = database.cards;
    this.byId = new Map();
    this.byCollectorNumber = new Map();
    this.byName = new Map();

    for (const card of this.cards) {
      if (!card.id || !card.name) {
        throw new TypeError("Ogni carta deve avere id e name.");
      }
      if (this.byId.has(card.id)) {
        throw new Error(`ID carta duplicato: ${card.id}`);
      }
      this.byId.set(card.id, card);
      this.byCollectorNumber.set(Number(card.collectorNumber), card);
      const key = card.name.trim().toLocaleLowerCase("it");
      const matches = this.byName.get(key) ?? [];
      matches.push(card);
      this.byName.set(key, matches);
    }
  }

  getById(id) {
    return this.byId.get(id) ?? TOKEN_DEFINITIONS[id] ?? null;
  }

  getByCollectorNumber(number) {
    return this.byCollectorNumber.get(Number(number)) ?? null;
  }

  getByName(name) {
    return [...(this.byName.get(String(name).trim().toLocaleLowerCase("it")) ?? [])];
  }

  search(query) {
    const needle = String(query).trim().toLocaleLowerCase("it");
    if (!needle) return [];
    return this.cards.filter(card =>
      card.name.toLocaleLowerCase("it").includes(needle)
    );
  }

  getAll() {
    return [...this.cards];
  }

  get size() {
    return this.cards.length;
  }
}