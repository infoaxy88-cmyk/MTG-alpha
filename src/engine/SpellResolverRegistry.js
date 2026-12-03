/**
 * Registry of explicitly implemented spell effects.
 * Card text is never interpreted as executable rules.
 */
export class SpellResolverRegistry {
  constructor() {
    this.handlers = new Map();
  }

  register(cardId, handler) {
    if (typeof cardId !== "string" || !cardId.trim()) {
      throw new TypeError("cardId non valido per il resolver.");
    }
    if (typeof handler !== "function") {
      throw new TypeError("Il resolver deve essere una funzione.");
    }
    if (this.handlers.has(cardId)) {
      throw new Error(`Resolver già registrato per ${cardId}.`);
    }
    this.handlers.set(cardId, handler);
    return this;
  }

  has(cardId) {
    return this.handlers.has(cardId);
  }

  resolve(cardId, context) {
    const handler = this.handlers.get(cardId);
    if (!handler) throw new Error(`Nessun effetto implementato per ${cardId}.`);
    const result = handler(context);
    if (result && typeof result.then === "function") {
      throw new TypeError("I resolver delle carte devono essere sincroni.");
    }
    return result ?? { events: [] };
  }
}
