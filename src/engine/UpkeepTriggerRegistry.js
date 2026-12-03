/** Explicit registry of Alpha upkeep behaviours. Card text is never parsed at runtime. */
export class UpkeepTriggerRegistry {
  constructor(entries = []) {
    this.entries = new Map();
    for (const entry of entries) this.register(entry);
  }

  register(entry) {
    if (!entry || typeof entry.cardId !== "string" || !entry.cardId.trim()) {
      throw new TypeError("Upkeep trigger: cardId non valido.");
    }
    if (this.entries.has(entry.cardId)) throw new Error(`Upkeep trigger già registrato: ${entry.cardId}`);
    const scope = entry.scope ?? "controller_upkeep";
    if (!["controller_upkeep", "each_player_upkeep"].includes(scope)) {
      throw new Error(`Scope upkeep non supportato: ${scope}`);
    }
    if (entry.upkeepCost) {
      if (typeof entry.upkeepCost.manaCost !== "string" || !entry.upkeepCost.manaCost) {
        throw new TypeError("Un costo di upkeep richiede manaCost.");
      }
      if (!["sacrifice_self", "destroy_self", "discard_self", "damage_controller"].includes(entry.upkeepCost.onFailure?.type)) {
        throw new Error("Effetto di mancato pagamento non supportato.");
      }
      if (entry.upkeepCost.onFailure.type === "damage_controller" &&
          (!Number.isInteger(entry.upkeepCost.onFailure.amount) || entry.upkeepCost.onFailure.amount <= 0)) {
        throw new TypeError("damage_controller richiede amount intero positivo.");
      }
    }
    if (entry.effect && !["damage_active_player"].includes(entry.effect.type)) {
      throw new Error(`Effetto upkeep non supportato: ${entry.effect.type}`);
    }
    if (entry.effect && (!Number.isInteger(entry.effect.amount) || entry.effect.amount <= 0)) {
      throw new TypeError("L'effetto upkeep richiede amount intero positivo.");
    }
    const staticEffects = entry.staticEffects ?? [];
    if (!Array.isArray(staticEffects) || staticEffects.some(effect => effect !== "skip_untap")) {
      throw new Error("Effetto statico upkeep non supportato.");
    }
    this.entries.set(entry.cardId, structuredClone({ ...entry, scope, staticEffects }));
    return this;
  }

  get(cardId) {
    const entry = this.entries.get(cardId);
    return entry ? structuredClone(entry) : null;
  }

  hasStaticEffect(cardId, effectType) {
    return this.entries.get(cardId)?.staticEffects?.includes(effectType) ?? false;
  }

  static createAlphaDefaults() {
    return new UpkeepTriggerRegistry([
      { cardId: "LEA-238", scope: "each_player_upkeep", effect: { type: "damage_active_player", amount: 1 } },
      { cardId: "LEA-015", scope: "controller_upkeep", upkeepCost: { manaCost: "{W}{W}", onFailure: { type: "discard_self" } } },
      { cardId: "LEA-067", scope: "controller_upkeep", upkeepCost: { manaCost: "{U}", onFailure: { type: "destroy_self" } } },
      { cardId: "LEA-080", scope: "controller_upkeep", staticEffects: ["skip_untap"], upkeepCost: { manaCost: "{U}", onFailure: { type: "destroy_self" } } },
      { cardId: "LEA-194", scope: "controller_upkeep", upkeepCost: { manaCost: "{G}{G}{G}{G}", onFailure: { type: "damage_controller", amount: 8 } } }
    ]);
  }
}
