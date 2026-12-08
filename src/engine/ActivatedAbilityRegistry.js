/** Explicit, auditable activated abilities. Card text is never parsed. */
export class ActivatedAbilityRegistry {
  constructor() { this.abilities = new Map(); }

  register(cardId, abilityKey, definition) {
    if (!cardId || !abilityKey || !definition || typeof definition !== "object") {
      throw new TypeError("Registrazione abilità attivata non valida.");
    }
    const effect = definition.effect;
    if (!effect || !["add_mana", "damage", "destroy_tapped_creature", "tap_permanent", "grant_regeneration", "untap_self", "destroy_global_artifacts_creatures_enchantments", "discard_opponent_choice", "pump_creature", "counter_spell_of_color", "destroy_wall", "destroy_color_permanent", "prevent_one_damage", "draw_card", "grant_temp_modifier", "pestilence_pulse", "untap_permanent", "prevent_life_loss", "destroy_land", "set_land_type", "extra_turn", "reveal_hand", "redirect_damage", "create_token", "grant_banding", "chaos_orb"].includes(effect.type)) {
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
    if (effect.type === "grant_regeneration" && !["enchanted_creature", "self"].includes(definition.targeting)) {
      throw new Error("Rigenerazione: bersaglio deve essere la creatura incantata o la fonte stessa.");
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
  // ---- Creature abilities (Alpha printed text) ----
  // "{B} Regenerates" and similar: the source regenerates itself.
  for (const [id, name, mana] of [["LEA-106", "Drudge Skeletons", "{B}"], ["LEA-132", "Wall of Bone", "{B}"], ["LEA-135", "Will-o'-the-Wisp", "{B}"],
      ["LEA-223", "Wall of Brambles", "{G}"], ["LEA-172", "Sedge Troll", "{B}"], ["LEA-180", "Uthden Troll", "{R}"], ["LEA-258", "Living Wall", "{1}"]]) {
    registry.register(id, "regenerate_self", { cost: { mana }, effect: { type: "grant_regeneration" }, targeting: "self", label: `${name}: rigenera` });
  }
  // Self pumps: Shivan Dragon {R} +1/+0, Dragon Whelp {R} +1/+0 (destroyed at end of turn if pumped more than three times),
  // Frozen Shade {B} +1/+1, Granite Gargoyle {R} +0/+1, Wall of Fire {R} +1/+0, Wall of Water {U} +1/+0.
  for (const [id, name, mana, power, toughness, limit] of [["LEA-174", "Shivan Dragon", "{R}", 1, 0], ["LEA-141", "Dragon Whelp", "{R}", 1, 0, 3],
      ["LEA-109", "Frozen Shade", "{B}", 1, 1], ["LEA-155", "Granite Gargoyle", "{R}", 0, 1], ["LEA-181", "Wall of Fire", "{R}", 1, 0], ["LEA-090", "Wall of Water", "{U}", 1, 0]]) {
    registry.register(id, "pump_self", { cost: { mana }, effect: { type: "pump_creature", power, toughness, ...(limit ? { limit } : {}) }, targeting: "self",
      label: `${name}: ${power >= 0 ? "+" : ""}${power}/${toughness >= 0 ? "+" : ""}${toughness} fino a fine turno` });
  }
  registry.register("LEA-143", "unblockable", { cost: { tap: true }, effect: { type: "grant_temp_modifier", modifier: { blockRestriction: "unblockable" }, maxPower: 2 },
    targeting: "own_creature", label: "Dwarven Warriors: non bloccabile (forza <= 2)" });
  registry.register("LEA-176", "flying_gift", { cost: { tap: true }, effect: { type: "grant_temp_modifier", modifier: { grantAbilities: ["Flying"] }, destroyAtEndOfTurn: true },
    targeting: "own_creature", label: "Stone Giant: volare (la creatura muore a fine turno)" });
  registry.register("LEA-240", "make_swamp", { cost: { mana: "{2}" }, effect: { type: "set_land_type", landType: "Swamp" },
    targeting: "non_swamp_land", label: "Cyclopean Tomb: una terra non-Palude diventa Palude" });
  registry.register("LEA-274", "extra_turn", { cost: { tap: true }, effect: { type: "extra_turn" }, targeting: null,
    label: "Time Vault: turno extra dopo questo" });
  registry.register("LEA-245", "look_hand", { cost: {}, effect: { type: "reveal_hand" }, targeting: null, label: "Glasses of Urza: guarda la mano avversaria" });
  registry.register("LEA-252", "redirect_damage", { cost: { mana: "{1}" }, effect: { type: "redirect_damage" }, targeting: "any_creature",
    label: "Jade Monolith: il danno alla creatura va a te (fino a fine turno)" });
  registry.register("LEA-272", "make_wasp", { cost: { mana: "{5}" }, effect: { type: "create_token", tokenId: "TOKEN-WASP" }, targeting: null,
    label: "The Hive: crea una Giant Wasp 1/1 volante" });
  registry.register("LEA-246", "give_banding", { cost: { mana: "{1}" }, effect: { type: "grant_temp_modifier", modifier: { grantAbilities: ["Banding"] } },
    targeting: "any_creature", label: "Helm of Chatzuk: una creatura ottiene il banding fino a fine turno" });
  registry.register("LEA-235", "chaos_orb", { cost: { mana: "{1}" }, effect: { type: "chaos_orb" }, targeting: null,
    label: "Chaos Orb: lancia (distrugge 2 permanenti casuali avversari e se stesso)" });
  registry.register("LEA-117", "force_attack", { cost: { tap: true }, effect: { type: "grant_temp_modifier", modifier: { mustAttack: true } },
    targeting: "non_wall_creature", label: "Nettling Imp: la creatura deve attaccare (altrimenti muore a fine turno)" });
  registry.register("LEA-153", "fly_self", { cost: { mana: "{R}" }, effect: { type: "grant_temp_modifier", modifier: { grantAbilities: ["Flying"] } },
    targeting: "self", label: "Goblin Balloon Brigade: volare" });
  registry.register("LEA-120", "pulse", { cost: { mana: "{B}" }, effect: { type: "pestilence_pulse" }, targeting: null, label: "Pestilence: 1 danno a ogni creatura e giocatore" });
  registry.register("LEA-205", "untap_land", { cost: { tap: true }, effect: { type: "untap_permanent" }, targeting: "tapped_land", label: "Ley Druid: stappa una terra" });
  registry.register("LEA-237", "conservator", { cost: { mana: "{3}" }, effect: { type: "prevent_life_loss", amount: 2 }, targeting: null, label: "Conservator: previeni la perdita di 2 vite" });
  registry.register("LEA-253", "animate", { cost: { mana: "{2}" }, effect: { type: "grant_temp_modifier", modifier: { animate: true, animateStats: { power: 3, toughness: 6 } } },
    targeting: "self", label: "Jade Statue: diventa una creatura 3/6 fino a fine turno" });
  registry.register("LEA-103", "destroy_land", { cost: { tap: true }, effect: { type: "destroy_land" }, targeting: "land", label: "Demonic Hordes: distruggi una terra" });
  registry.register("LEA-070", "ping", { cost: { tap: true }, effect: { type: "damage", amount: 1 }, targeting: "player_or_creature", label: "Pirate Ship: 1 danno" });
  registry.register("LEA-165", "artillery", { cost: { tap: true }, effect: { type: "damage", amount: 2, selfDamage: 3 }, targeting: "player_or_creature", label: "Orcish Artillery: 2 danni (3 a te)" });
  registry.register("LEA-142", "demolish_wall", { cost: { tap: true }, effect: { type: "destroy_wall" }, targeting: "wall", label: "Dwarven Demolition Team: distruggi un Muro" });
  registry.register("LEA-029", "destroy_black", { cost: { tap: true, mana: "{W}{W}" }, effect: { type: "destroy_color_permanent", color: "B" }, targeting: "permanent_of_color", label: "Northern Paladin: distruggi una carta nera" });
  registry.register("LEA-037", "prevent_one", { cost: { tap: true }, effect: { type: "prevent_one_damage" }, targeting: "player_or_creature", label: "Samite Healer: previeni 1 danno" });
  registry.register("LEA-254", "draw", { cost: { tap: true, mana: "{4}" }, effect: { type: "draw_card" }, targeting: null, label: "Jayemdae Tome: pesca una carta" });
  // Deathgrip (LEA-100) "{B}{B}: Destroy a green spell as it is being cast"; Lifeforce (LEA-206) "{G}{G}: ... a black spell".
  registry.register("LEA-100", "counter_green_spell", { cost: { mana: "{B}{B}" }, effect: { type: "counter_spell_of_color", color: "G" },
    targeting: "spell_of_color", label: "Deathgrip: neutralizza una magia verde" });
  registry.register("LEA-206", "counter_black_spell", { cost: { mana: "{G}{G}" }, effect: { type: "counter_spell_of_color", color: "B" },
    targeting: "spell_of_color", label: "Lifeforce: neutralizza una magia nera" });
  // Pump Auras — Alpha printed text: Blessing "{W} Target creature gets +1/+1 until end of turn",
  // Firebreathing "{R} +1/+0", Holy Armor "{W} Target creature gets extra +0/+1 until end of turn".
  for (const [id, name, mana, power, toughness] of [["LEA-007", "Blessing", "{W}", 1, 1], ["LEA-150", "Firebreathing", "{R}", 1, 0], ["LEA-023", "Holy Armor", "{W}", 0, 1]]) {
    registry.register(id, "pump_enchanted_creature", {
      cost: { mana }, effect: { type: "pump_creature", power, toughness }, targeting: "enchanted_creature",
      label: `${name}: ${power >= 0 ? "+" : ""}${power}/${toughness >= 0 ? "+" : ""}${toughness} fino a fine turno`
    });
  }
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
