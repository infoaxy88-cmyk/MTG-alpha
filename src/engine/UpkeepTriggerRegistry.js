/** Explicit registry of Alpha upkeep/draw behaviours. Card text is never parsed at runtime. */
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
    if (!["controller_upkeep", "each_player_upkeep", "opponent_upkeep", "each_player_draw"].includes(scope)) {
      throw new Error(`Scope upkeep non supportato: ${scope}`);
    }
    if (entry.upkeepCost) {
      if (typeof entry.upkeepCost.manaCost !== "string" || !entry.upkeepCost.manaCost) {
        throw new TypeError("Un costo di upkeep richiede manaCost.");
      }
      if (!["sacrifice_self", "destroy_self", "discard_self", "damage_controller", "tap_and_lose_land"].includes(entry.upkeepCost.onFailure?.type)) {
        throw new Error("Effetto di mancato pagamento non supportato.");
      }
      if (entry.upkeepCost.onFailure.type === "damage_controller" &&
          (!Number.isInteger(entry.upkeepCost.onFailure.amount) || entry.upkeepCost.onFailure.amount <= 0)) {
        throw new TypeError("damage_controller richiede amount intero positivo.");
      }
    }
    if (entry.effect && !["damage_active_player", "damage_opponent_excess_hand", "draw_extra_card"].includes(entry.effect.type)) {
      throw new Error(`Effetto upkeep non supportato: ${entry.effect.type}`);
    }
    if (entry.effect?.type === "damage_active_player" && (!Number.isInteger(entry.effect.amount) || entry.effect.amount <= 0)) {
      throw new TypeError("L'effetto upkeep richiede amount intero positivo.");
    }
    if (entry.effect?.requiresTappedSource !== undefined && typeof entry.effect.requiresTappedSource !== "boolean") {
      throw new TypeError("requiresTappedSource deve essere booleano.");
    }
    if (entry.effect?.requiresUntappedSource !== undefined && typeof entry.effect.requiresUntappedSource !== "boolean") {
      throw new TypeError("requiresUntappedSource deve essere booleano.");
    }
    const staticEffects = entry.staticEffects ?? [];
    if (!Array.isArray(staticEffects) || staticEffects.some(effect => !["skip_untap", "skip_all_untap", "skip_untap_power_greater_than_2", "skip_land_untap_except_one"].includes(effect))) {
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
      { cardId: "LEA-080", scope: "controller_upkeep", staticEffects: ["skip_all_untap"], upkeepCost: { manaCost: "{U}", onFailure: { type: "destroy_self" } } },
      { cardId: "LEA-194", scope: "controller_upkeep", upkeepCost: { manaCost: "{G}{G}{G}{G}", onFailure: { type: "damage_controller", amount: 8 } } },
      { cardId: "LEA-231", scope: "controller_upkeep", staticEffects: ["skip_untap"] },
      { cardId: "LEA-259", scope: "controller_upkeep", staticEffects: ["skip_untap"], effect: { type: "damage_active_player", amount: 1, requiresTappedSource: true } },
      // Black Vise (LEA-233): during the opponent's upkeep, damage scales with their hand above four.
      { cardId: "LEA-233", scope: "opponent_upkeep", effect: { type: "damage_opponent_excess_hand" } },
      // Howling Mine (LEA-247): each active player draws an additional card if it is untapped.
      { cardId: "LEA-247", scope: "each_player_draw", effect: { type: "draw_extra_card", requiresUntappedSource: true } },
      // Demonic Hordes (LEA-103): pay {B}{B}{B} each upkeep or it becomes tapped and you lose a land.
      { cardId: "LEA-103", scope: "controller_upkeep", upkeepCost: { manaCost: "{B}{B}{B}", onFailure: { type: "tap_and_lose_land" } } },
      // Meekstone (LEA-260): creatures with power greater than 2 do not untap normally.
      { cardId: "LEA-260", scope: "controller_upkeep", staticEffects: ["skip_untap_power_greater_than_2"] },
      // Winter Orb (LEA-275): while untapped, each player untaps at most one land.
      { cardId: "LEA-275", scope: "controller_upkeep", staticEffects: ["skip_land_untap_except_one"] }
    ]);
  }
}
