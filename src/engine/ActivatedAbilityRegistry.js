/** Explicit, auditable activated abilities. Card text is never parsed. */
export class ActivatedAbilityRegistry {
  constructor() { this.abilities = new Map(); }

  register(cardId, abilityKey, definition) {
    if (!cardId || !abilityKey || !definition || typeof definition !== "object") {
      throw new TypeError("Registrazione abilità attivata non valida.");
    }
    const effect = definition.effect;
    if (!effect || !["add_mana", "damage", "destroy_tapped_creature", "tap_permanent", "grant_regeneration"].includes(effect.type)) {
      throw new Error("Effetto di abilità attivata non supportato.");
    }
    if (effect.type === "add_mana" &&
        (!["W", "U", "B", "R", "G", "C", "any_color"].includes(effect.color) || !Number.isInteger(effect.amount) || effect.amount < 1)) {
      throw new Error("Effetto mana di abilità attivata non valido.");
    }
    if (effect.type === "damage" && (!Number.isInteger(effect.amount) || effect.amount < 1 || definition.targeting !== "player_or_creature")) {
      throw new Error("Effetto danno: quantità o bersagli non supportati.");
    }
    if (effect.type === "destroy_tapped_creature" && definition.targeting !== "tapped_creature") {
      throw new Error("Distruzione: bersaglio deve essere una creatura TAP.");
    }
    if (effect.type === "tap_permanent" && definition.targeting !== "artifact_creature_land") {
      throw new Error("Tap: tipo di bersaglio permanente non supportato.");
    }
    if (effect.type === "grant_regeneration" && definition.targeting !== "enchanted_creature") {
      throw new Error("Rigenerazione: bersaglio deve essere la creatura incantata.");
    }
    const manaCost = definition.cost?.mana ?? "";
    if (typeof manaCost !== "string" || !/^(?:\{(?:\d+|[WUBRGC])\})*$/.test(manaCost)) {
      throw new Error("Costo di mana dell'abilità non valido: sono supportati costi generici e colorati semplici.");
    }
    const key = `${cardId}:${abilityKey}`;
    if (this.abilities.has(key)) throw new Error(`Abilità già registrata: ${key}`);
    this.abilities.set(key, Object.freeze({
      cardId, abilityKey,
      cost: Object.freeze({ tap: Boolean(definition.cost?.tap), sacrifice: Boolean(definition.cost?.sacrifice), mana: manaCost }),
      effect: Object.freeze({ ...effect }),
      targeting: definition.targeting ?? null,
      timing: definition.timing ?? "any_priority",
      label: definition.label ?? abilityKey,
      isManaAbility: effect.type === "add_mana"
    }));
    return this;
  }

  get(cardId) { return [...this.abilities.values()].filter(item => item.cardId === cardId); }
  getByKey(cardId, abilityKey) { return this.abilities.get(`${cardId}:${abilityKey}`) ?? null; }
}

/** Alpha mana artifacts whose original printed text is explicitly supported. */
export function createAlphaManaAbilityRegistry() {
  const registry = new ActivatedAbilityRegistry();
  registry.register("LEA-232", "black_lotus_mana", {
    cost: { tap: true, sacrifice: true }, effect: { type: "add_mana", color: "any_color", amount: 3 },
    label: "Aggiungi tre mana di un colore a scelta"
  });
  const moxes = [["LEA-261", "G", "Mox Emerald"], ["LEA-262", "B", "Mox Jet"], ["LEA-263", "W", "Mox Pearl"], ["LEA-264", "R", "Mox Ruby"], ["LEA-265", "U", "Mox Sapphire"]];
  for (const [id, color, name] of moxes) registry.register(id, "tap_for_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color, amount: 1 }, label: `${name}: aggiungi ${color}`
  });
  registry.register("LEA-269", "sol_ring_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color: "C", amount: 2 }, label: "Sol Ring: aggiungi due mana incolori"
  });
  // Llanowar Elves (LEA-210): printed tap ability adds one green mana.
  registry.register("LEA-210", "llanowar_elves_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color: "G", amount: 1 },
    label: "Llanowar Elves: aggiungi {G}"
  });
  return registry;
}

/** Combined default registry: mana abilities plus one non-mana Alpha example. */
export function createAlphaActivatedAbilityRegistry() {
  const registry = createAlphaManaAbilityRegistry();
  registry.register("LEA-073", "prodigal_sorcerer_damage", {
    cost: { tap: true }, effect: { type: "damage", amount: 1 }, targeting: "player_or_creature",
    label: "Prodigal Sorcerer: infligge 1 danno"
  });
  registry.register("LEA-123", "royal_assassin_destroy_tapped", {
    cost: { tap: true }, effect: { type: "destroy_tapped_creature" }, targeting: "tapped_creature",
    label: "Royal Assassin: distruggi una creatura TAP"
  });
  registry.register("LEA-248", "icy_manipulator_tap", {
    cost: { mana: "{1}", tap: true }, effect: { type: "tap_permanent" }, targeting: "artifact_creature_land",
    label: "Icy Manipulator: TAP un artefatto, una creatura o una terra"
  });
  registry.register("LEA-268", "rod_of_ruin_damage", {
    cost: { mana: "{3}", tap: true }, effect: { type: "damage", amount: 1 }, targeting: "player_or_creature",
    label: "Rod of Ruin: infligge 1 danno"
  });
  // Regeneration (LEA-213): Alpha printed text: "{G} Target creature regenerates."
  registry.register("LEA-213", "regenerate_enchanted_creature", {
    cost: { mana: "{G}" }, effect: { type: "grant_regeneration" }, targeting: "enchanted_creature",
    label: "Regeneration: rigenera la creatura incantata"
  });
  return registry;
}
