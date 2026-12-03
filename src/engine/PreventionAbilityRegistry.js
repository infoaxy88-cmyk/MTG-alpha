/** Explicit Alpha prevention abilities; never inferred from card text. */
export class PreventionAbilityRegistry {
  constructor() { this.abilities = new Map(); }
  register(cardId, definition) {
    if (!cardId || !definition) throw new TypeError("Definizione di prevenzione non valida.");
    const mode = definition.mode ?? "source_color";
    if (!(["source_color", "forcefield"].includes(mode)) || (mode === "source_color" && !["W", "U", "B", "R", "G"].includes(definition.sourceColor))) {
      throw new TypeError("Definizione di prevenzione non valida.");
    }
    if (this.abilities.has(cardId)) throw new Error(`Prevenzione già registrata: ${cardId}`);
    this.abilities.set(cardId, Object.freeze({ cardId, mode, sourceColor: definition.sourceColor ?? null,
      manaCost: definition.manaCost ?? "{1}", label: definition.label ?? "Previeni danno" }));
    return this;
  }
  get(cardId) { return this.abilities.get(cardId) ?? null; }
}
export function createAlphaPreventionAbilityRegistry() {
  const registry = new PreventionAbilityRegistry();
  for (const [id, color, name] of [["LEA-010","U","Circle of Protection: Blue"],["LEA-011","G","Circle of Protection: Green"],["LEA-012","R","Circle of Protection: Red"],["LEA-013","W","Circle of Protection: White"]]) registry.register(id, { sourceColor: color, manaCost: "{1}", label: name });
  registry.register("LEA-243", { mode: "forcefield", manaCost: "{1}", label: "Forcefield: riduci a 1 il danno della creatura non bloccata" });
  return registry;
}
