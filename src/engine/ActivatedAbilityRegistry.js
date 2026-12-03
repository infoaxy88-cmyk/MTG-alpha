/** Explicit, auditable activated abilities. Card text is never parsed. */
export class ActivatedAbilityRegistry {
  constructor() { this.abilities = new Map(); }

  register(cardId, abilityKey, definition) {
    if (!cardId || !abilityKey || !definition || typeof definition !== "object") {
      throw new TypeError("Registrazione abilità attivata non valida.");
    }
    const effect = definition.effect;
    if (!effect || !["add_mana", "damage", "destroy_tapped_creature", "tap_permanent", "grant_regeneration", "untap_self", "destroy_global_artifacts_creatures_enchantments", "discard_opponent_choice"].includes(effect.type)) {
      throw new Error("Effetto di abilità attivata non supportato.");
    }
    if (effect.type === "add_mana") {
      const validColors = ["W", "U", "B", "R", "G", "C"];
      const hasSingleColor = validColors.includes(effect.color) || effect.color === "any_color";
      const hasColorChoices = Array.isArray(effect.colors) && effect.colors.length >= 2 &&
        effect.colors.every(color => validColors.includes(color)) && new Set(effect.colors).size === effect.colors.length;
      if ((!hasSingleColor && !hasColorChoices) || !Number.isInteger(effect.amount) || effect.amount < 1) {
        throw new Error("Effetto mana di abilità attivata non valido.");
      }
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
    if (effect.type === "untap_self" && definition.targeting) {
      throw new Error("Untap self non accetta bersagli.");
    }
    if (effect.type === "destroy_global_artifacts_creatures_enchantments" && definition.targeting) {
      throw new Error("La distruzione globale non accetta bersagli.");
    }
    if (effect.type === "discard_opponent_choice" && definition.targeting !== "opponent_player") {
      throw new Error("Lo scarto richiede come bersaglio un avversario.");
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
  // Birds of Paradise (LEA-186): {T}: Add one mana of any color.
  registry.register("LEA-186", "birds_of_paradise_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color: "any_color", amount: 1 },
    label: "Birds of Paradise: aggiungi un mana di qualsiasi colore"
  });
  // Alpha dual lands: each tap ability offers exactly the two printed colors.
  const dualLands = [
    ["LEA-277", "Badlands", ["B", "R"]], ["LEA-278", "Bayou", ["B", "G"]],
    ["LEA-279", "Plateau", ["R", "W"]], ["LEA-280", "Savannah", ["W", "G"]],
    ["LEA-281", "Scrubland", ["W", "B"]], ["LEA-282", "Taiga", ["R", "G"]],
    ["LEA-283", "Tropical Island", ["G", "U"]], ["LEA-284", "Tundra", ["W", "U"]],
    ["LEA-285", "Underground Sea", ["U", "B"]]
  ];
  for (const [id, name, colors] of dualLands) registry.register(id, "tap_for_either_mana", {
    cost: { tap: true }, effect: { type: "add_mana", colors, amount: 1 },
    label: `${name}: aggiungi un mana di uno dei due colori`
  });
  // Celestial Prism (LEA-234): {2}, {T}: Add one mana of any color.
  registry.register("LEA-234", "celestial_prism_mana", {
    cost: { mana: "{2}", tap: true }, effect: { type: "add_mana", color: "any_color", amount: 1 },
    label: "Celestial Prism: aggiungi un mana di qualsiasi colore"
  });
  // Basalt Monolith (LEA-231): {T}: {C}{C}{C}; {3}: untap.
  registry.register("LEA-231", "basalt_monolith_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color: "C", amount: 3 },
    label: "Basalt Monolith: aggiungi tre mana incolori"
  });
  registry.register("LEA-231", "basalt_monolith_untap", {
    cost: { mana: "{3}" }, effect: { type: "untap_self" },
    label: "Basalt Monolith: paga {3} per STAP"
  });
  // Mana Vault (LEA-259): {T}: {C}{C}{C}; {4}: untap.
  registry.register("LEA-259", "mana_vault_mana", {
    cost: { tap: true }, effect: { type: "add_mana", color: "C", amount: 3 },
    label: "Mana Vault: aggiungi tre mana incolori"
  });
  registry.register("LEA-259", "mana_vault_untap", {
    cost: { mana: "{4}" }, effect: { type: "untap_self" },
    label: "Mana Vault: paga {4} per STAP"
  });
  // Nevinyrral's Disk (LEA-266): {1}, {T}: destroy all artifacts, creatures and enchantments.
  // Alpha text omits the tap symbol in its cost line but states that the Disk starts tapped
  // and can be untap normally; the normalized rules text makes the tap cost explicit.
  registry.register("LEA-266", "nevinyrrals_disk_destroy_all", {
    cost: { mana: "{1}", tap: true },
    effect: { type: "destroy_global_artifacts_creatures_enchantments" },
    label: "Nevinyrral's Disk: distruggi tutti gli artefatti, le creature e gli incantesimi"
  });
  // Disrupting Scepter (LEA-242): {3}, {T}: opponent chooses a card to discard, on your turn.
  registry.register("LEA-242", "disrupting_scepter_discard", {
    cost: { mana: "{3}", tap: true }, targeting: "opponent_player", timing: "controller_turn",
    effect: { type: "discard_opponent_choice" },
    label: "Disrupting Scepter: l'avversario sceglie una carta da scartare"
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
