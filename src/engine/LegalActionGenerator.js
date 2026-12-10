import { isBannedCard } from "../cards/BannedCards.js";
import { getAlphaAuraDefinition, isSupportedAlphaAura } from "./AlphaAuraRegistry.js";
import { getCatalogSpell } from "./AlphaSpellCatalog.js";
import { canBlockCreature, getEffectiveDefinition, getEffectiveStats, getLandTypes, getLandwalkTypes, getProtectionColors, hasAbility, hasProtectionFrom, isCreature, isWall } from "./CombatStats.js";

function getManaAbilityColors(ability) {
  if (Array.isArray(ability.effect.colors)) return ability.effect.colors;
  return ability.effect.color === "any_color" ? ["W", "U", "B", "R", "G"] : [ability.effect.color];
}
/** Generates only the deliberately small, currently supported action set. */
const manaValueOf = (cost = "") => [...String(cost).matchAll(/\{(\d+|[WUBRGC])\}/g)].reduce((n, m) => n + (Number(m[1]) || 1), 0);

export class LegalActionGenerator {
  constructor(gameState, cardDatabase, manaManager, spellRegistry, activatedAbilityRegistry, preventionAbilityRegistry) {
    this.state = gameState;
    this.cardDatabase = cardDatabase;
    this.manaManager = manaManager;
    this.spellRegistry = spellRegistry;
    this.activatedAbilityRegistry = activatedAbilityRegistry;
    this.preventionAbilityRegistry = preventionAbilityRegistry;
  }

  /** Definition of a battlefield instance seen through its modifiers (granted keywords, protection). */
  #effective(instance) {
    return instance ? getEffectiveDefinition(instance, this.cardDatabase.getById(instance.cardId), { state: this.state, cardDatabase: this.cardDatabase }) : null;
  }

  /** Basic land types controlled by a player (landwalk). */
  #landTypesOf(playerId) {
    const types = new Set();
    for (const id of this.#controlled(playerId)) {
      const land = this.state.cards[id];
      if (land) for (const type of getLandTypes(getEffectiveDefinition(land, this.cardDatabase.getById(land.cardId)))) types.add(type);
    }
    return types;
  }

  getPriorityResponseActions(playerId, window) {
    const player = this.state.getPlayer(playerId);
    if (!player) return [];
    const actions = [];
    // Only explicitly registered, non-X instants are offered while this player has priority.
    for (const instanceId of player.zones.hand) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      if (!definition || !/^Instant\b/i.test(definition.type ?? "") || !this.spellRegistry?.has(definition.id)) continue;
      if (this.state.priority?.stack.some(item => item.kind === "instant_spell" && item.payload.instanceId === instanceId)) continue;
      for (const target of this.#getInstantTargets(definition.id, playerId)) {
        for (const { cost, x } of this.#costVariants(definition, playerId, target)) {
          if (!this.manaManager.canPay(playerId, cost)) continue;
          actions.push({ id: `cast_instant:${instanceId}:${this.#targetKey(target)}${x === undefined ? "" : `:x${x}`}`, type: "cast_instant", playerId,
            instanceId, cardId: definition.id, manaCost: cost, target, ...(x === undefined ? {} : { x }),
            label: `Lancia ${definition.name}${x === undefined ? "" : ` (X=${x})`}${target.label ? ` — ${target.label}` : ""}` });
        }
      }
    }
    // Enchantments that counter spells of a colour (Deathgrip, Lifeforce) resolve immediately, like an interrupt.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId) continue;
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.effect.type !== "counter_spell_of_color" || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        for (const item of this.state.priority?.stack ?? []) {
          if (!["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind)) continue;
          const spellDefinition = this.cardDatabase.getById(item.payload.cardId);
          if (!(spellDefinition?.color ?? []).includes(ability.effect.color)) continue;
          actions.push({ id: `activate:${sourceId}:${ability.abilityKey}:${item.id}`, type: "activate_ability", playerId,
            instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey,
            target: { kind: "spell", stackItemId: item.id, label: `magia ${spellDefinition.name}` }, label: `${ability.label} — ${spellDefinition.name}` });
        }
      }
    }
    if (this.state.channelTurn?.turn === this.state.turn.number && this.state.channelTurn.playerId === playerId && this.state.getPlayer(playerId).life > 1) {
      actions.push({ id: "channel_mana", type: "channel_mana", playerId, label: "Channel: paga 1 vita per {C}" });
    }
    // Mana abilities remain immediate and do not use the stack.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (!ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        const colors = getManaAbilityColors(ability);
        for (const chosenColor of colors) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${chosenColor}`, type: "activate_ability", playerId,
          instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey, chosenColor,
          label: ability.effect.color === "any_color" || Array.isArray(ability.effect.colors) ? `${ability.label} (${chosenColor})` : ability.label
        });
      }
    }
    // Artifact self-untap abilities are offered while their source is tapped.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || !source.tapped) continue;
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.effect.type !== "untap_self" || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        actions.push({ id: `activate:${sourceId}:${ability.abilityKey}`, type: "activate_ability", playerId,
          instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey, label: ability.label });
      }
    }

    // Basic lands produce their printed color as mana abilities.
    const basicLandColors = [
      ["Plains", "W"], ["Island", "U"], ["Swamp", "B"], ["Mountain", "R"], ["Forest", "G"]
    ];
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const definition = getEffectiveDefinition(source, this.cardDatabase.getById(source.cardId));
      const landMatch = String(definition?.type ?? "").match(/^Basic Land \u2014 (Plains|Island|Swamp|Mountain|Forest)\b/i);
      if (!landMatch) continue;
      const color = basicLandColors.find(([name]) => name.toLowerCase() === landMatch[1].toLowerCase())?.[1];
      if (color) actions.push({ id: `tap_basic_land:${sourceId}:${color}`, type: "tap_basic_land_for_mana", playerId, instanceId: sourceId, color, label: `TAP ${definition.name}: aggiungi {${color}}` });
    }

    // Non-mana activated abilities use the same priority/stack path as spells.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target,
          label: `${ability.label} — ${target.label}`
        });
      }
    }
    // Non-mana activated abilities can also be activated while the player has priority.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target,
          label: `${ability.label}${target.label ? ` — ${target.label}` : ""}`
        });
      }
    }
    if (window === "after_blockers") {
      for (const artifactId of this.#controlled(player.id)) {
        const artifact = this.state.cards[artifactId];
        const prevention = artifact && this.preventionAbilityRegistry?.get(artifact.cardId);
        if (!artifact || artifact.controllerId !== playerId || prevention?.mode !== "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
        for (const attackerId of this.state.combat.attackers) {
          const assigned = this.state.combat.blockers[attackerId];
          const blockers = Array.isArray(assigned) ? assigned : assigned ? [assigned] : [];
          const attacker = this.state.cards[attackerId];
          if (blockers.length || !attacker || attacker.controllerId === playerId) continue;
          const definition = this.cardDatabase.getById(attacker.cardId);
          actions.push({ id: `forcefield:${artifactId}:${attackerId}`, type: "activate_forcefield", playerId,
            instanceId: artifactId, sourceInstanceId: attackerId, cardId: artifact.cardId,
            manaCost: prevention.manaCost, label: `${prevention.label}: ${definition?.name ?? "creatura"}` });
        }
      }
      return actions;
    }
    if (window !== "after_attackers") return actions;
    for (const enchantmentId of this.#controlled(player.id)) {
      const enchantment = this.state.cards[enchantmentId];
      if (!enchantment || enchantment.controllerId !== playerId) continue;
      const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
      if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
      for (const sourceId of this.#controlled(this.state.getOpponent(playerId).id)) {
        const source = this.state.cards[sourceId];
        const definition = source && this.cardDatabase.getById(source.cardId);
        if (!source || !definition?.color?.includes(prevention.sourceColor)) continue;
        actions.push({ id: `prevent_damage:${enchantmentId}:${sourceId}`, type: "activate_prevention", playerId,
          instanceId: enchantmentId, sourceInstanceId: sourceId, cardId: enchantment.cardId,
          manaCost: prevention.manaCost, sourceColor: prevention.sourceColor,
          label: `${prevention.label}: scegli ${definition.name}` });
      }
    }
    return actions;
  }

  #targetKey(target) {
    if (target.kind === "none") return "none";
    const id = target.instanceId ?? target.playerId ?? target.stackItemId ?? target.cardId ?? "x";
    return `${target.kind}-${id}${target.mode ? `-${target.mode}` : ""}`;
  }

  #getAbilityTargets(ability, sourceCardId, sourceInstanceId = null) {
    if (ability.targeting === "self") {
      const source = this.state.cards[sourceInstanceId];
      return source?.zone === "battlefield" ? [{ kind: "creature", instanceId: sourceInstanceId, label: this.cardDatabase.getById(source.cardId)?.name }] : [];
    }
    if (ability.targeting === "any_creature") return this.#getCreatureTargets(sourceCardId);
    if (ability.targeting === "non_swamp_land") {
      return this.#catalogTargets("land", sourceCardId, this.state.cards[sourceInstanceId]?.controllerId)
        .filter(t => t.instanceId !== undefined &&
          !getLandTypes(this.#effective(this.state.cards[t.instanceId])).includes("Swamp"));
    }
    if (ability.targeting === "non_wall_creature") {
      return this.#getCreatureTargets(sourceCardId).filter(t => !/\bWall\b/i.test(this.#effective(this.state.cards[t.instanceId])?.type ?? ""));
    }
    if (ability.targeting === "own_creature") {
      const me = this.state.cards[sourceInstanceId]?.controllerId;
      return this.#getCreatureTargets(sourceCardId).filter(t => {
        const inst = this.state.cards[t.instanceId];
        if (inst.controllerId !== me) return false;
        if (ability.effect.maxPower === undefined) return true;
        return (getEffectiveStats(inst, this.cardDatabase.getById(inst.cardId), { state: this.state, cardDatabase: this.cardDatabase })?.power ?? 99) <= ability.effect.maxPower;
      });
    }
    if (ability.targeting === "land") return this.#catalogTargets("land", sourceCardId, null);
    if (ability.targeting === "tapped_land") {
      const me = this.state.cards[sourceInstanceId]?.controllerId;
      return this.#catalogTargets("land", sourceCardId, me).filter(t => this.state.cards[t.instanceId].tapped && this.state.cards[t.instanceId].controllerId === me);
    }
    if (ability.targeting === "wall") return this.#getCreatureTargets(sourceCardId).filter(t => isWall(this.#effective(this.state.cards[t.instanceId])));
    if (ability.targeting === "permanent_of_color") {
      return this.#catalogTargets("blast:" + ability.effect.color, sourceCardId, null).filter(t => t.kind === "permanent");
    }
    if (!ability.targeting && ability.effect.type !== "untap_self") return [{ kind: "none", label: "" }];
    if (ability.targeting === "opponent_player") {
      const opponent = this.state.getOpponent(this.state.turn.activePlayerId);
      return opponent ? [{ kind: "player", playerId: opponent.id, label: opponent.name }] : [];
    }
    if (ability.effect.type === "destroy_global_artifacts_creatures_enchantments") {
      return [{ kind: "none", label: "tutti i permanenti interessati" }];
    }
    if (ability.targeting === "player_or_creature") return this.#getDamageTargets(sourceCardId);
    if (ability.targeting === "enchanted_creature") {
      const aura = sourceInstanceId && this.state.cards[sourceInstanceId];
      const creature = aura?.attachedToInstanceId && this.state.cards[aura.attachedToInstanceId];
      const definition = this.#effective(creature || null);
      return creature?.zone === "battlefield" && /\bCreature\b/i.test(definition?.type ?? "") &&
        !hasProtectionFrom(definition, this.cardDatabase.getById(sourceCardId))
        ? [{ kind: "creature", instanceId: creature.instanceId, label: definition.name }]
        : [];
    }
    const targets = [];
    for (const player of this.state.players) for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      if (!instance || !definition) continue;
      if (ability.targeting === "tapped_creature") {
        if (/\bCreature\b/i.test(definition.type ?? "") && instance.tapped) {
          targets.push({ kind: "creature", instanceId, label: definition.name });
        }
      } else if (ability.targeting === "artifact_creature_land") {
        if (/^(Artifact|Creature|Land)\b/i.test(definition.type ?? "")) {
          targets.push({ kind: "permanent", instanceId, label: definition.name });
        }
      }
    }
    return targets;
  }

  #getCreatureTargets(sourceCardId) {
    const targets = [];
    const sourceDefinition = this.cardDatabase.getById(sourceCardId);
    for (const player of this.state.players) for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      const definition = this.#effective(instance);
      if (instance && /\bCreature\b/i.test(definition?.type ?? "") && !hasProtectionFrom(definition, sourceDefinition)) {
        targets.push({ kind: "creature", instanceId, label: definition.name });
      }
    }
    return targets;
  }

  #getDamageTargets(sourceCardId) {
    const sourceDefinition = this.cardDatabase.getById(sourceCardId);
    const targets = this.state.players.map(player => ({ kind: "player", playerId: player.id, label: player.name }));
    for (const player of this.state.players) for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      const definition = this.#effective(instance);
      if (!definition || !/\bCreature\b/i.test(definition.type ?? "")) continue;
      // Protection prevents targeting as well as damage.
      if (hasProtectionFrom(definition, sourceDefinition)) continue;
      const toughness = Number(definition.toughness) + (instance.modifiers ?? []).reduce((n, m) => n + Number(m.toughness ?? 0), 0);
      if (Number.isFinite(toughness)) targets.push({ kind: "creature", instanceId, toughness, label: definition.name });
    }
    return targets;
  }

  /** Ids of the battlefield permanents a player controls (control may differ from ownership). */
  #controlled(playerId) {
    return Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.controllerId === playerId).map(c => c.instanceId);
  }

  /** Gloom (LEA-110): white spells cost {3} more. */
  #taxed(definition, cost) {
    const gloom = Object.values(this.state.cards).some(c => c.zone === "battlefield" && c.cardId === "LEA-110");
    return gloom && (definition.color ?? []).includes("W") ? `${cost}{3}` : cost;
  }

  #auraTargets(cardId, playerId) {
    const kind = getAlphaAuraDefinition(cardId)?.enchant ?? "creature";
    if (getAlphaAuraDefinition(cardId)?.chooseLandType) { // Phantasmal Terrain: one target per land and chosen basic type
      return this.#catalogTargets("land", cardId, playerId).flatMap(t => ["Plains", "Island", "Swamp", "Mountain", "Forest"]
        .map(landType => ({ ...t, landType, label: `${t.label} → ${landType}` })));
    }
    if (kind === "land" || kind === "artifact" || kind === "enchantment") {
      return this.#catalogTargets(kind, cardId, playerId).filter(t => t.instanceId !== undefined &&
        !(kind === "land" && Object.values(this.state.cards).some(c => c.zone === "battlefield" && c.cardId === "LEA-014" && c.attachedToInstanceId === t.instanceId))); // Consecrate Land: no further enchanting
    }
    if (kind === "graveyard_creature") {
      return this.state.players.flatMap(p => p.zones.graveyard).filter(id => isCreature(this.cardDatabase.getById(this.state.cards[id]?.cardId)))
        .map(id => ({ kind: "graveyard_card", instanceId: id, label: this.cardDatabase.getById(this.state.cards[id].cardId)?.name }));
    }
    const creatures = this.#getCreatureTargets(cardId);
    if (kind === "wall") return creatures.filter(t => isWall(this.#effective(this.state.cards[t.instanceId])));
    if (kind === "flying_creature") return creatures.filter(t => hasAbility(this.#effective(this.state.cards[t.instanceId]), "Flying"));
    return creatures;
  }

  /** Concrete {cost, x} options for a spell; X spells get one option per affordable X (max 10). */
  #costVariants(definition, playerId, target = null) {
    const printed = definition.manaCost ?? "";
    if (!/{X}/i.test(printed)) return [{ cost: this.#taxed(definition, printed), x: undefined }];
    const spell = getCatalogSpell(definition.id);
    if (!spell?.x) return [];
    const build = x => this.#taxed(definition, printed.replace(/\{X\}/i, (spell.x.color ? `{${spell.x.color}}` : "{1}").repeat(x)));
    if (spell.x.mode === "target_cost") {
      const item = target?.kind === "spell" && this.state.priority?.stack.find(i => i.id === target.stackItemId);
      const x = item ? manaValueOf(this.cardDatabase.getById(item.payload.cardId)?.manaCost) : -1;
      return x >= 0 && this.manaManager.canPay(playerId, build(x)) ? [{ cost: build(x), x }] : [];
    }
    const out = [];
    for (let x = 1; x <= 10 && this.manaManager.canPay(playerId, build(x)); x++) out.push({ cost: build(x), x });
    return out;
  }

  #catalogTargets(spec, cardId, playerId) {
    if (spec === "none") return [{ kind: "none" }];
    if (spec.startsWith("blast:")) {
      const color = spec.slice(6);
      const spells = this.#catalogTargets("spell", cardId, playerId).filter(t => {
        const item = this.state.priority.stack.find(i => i.id === t.stackItemId);
        return (this.cardDatabase.getById(item.payload.cardId)?.color ?? []).includes(color);
      });
      const permanents = [];
      for (const player of this.state.players) for (const instanceId of player.zones.battlefield) {
        const definition = this.#effective(this.state.cards[instanceId]);
        if (definition && (definition.color ?? []).includes(color) && !hasProtectionFrom(definition, this.cardDatabase.getById(cardId))) {
          permanents.push({ kind: "permanent", instanceId, label: definition.name });
        }
      }
      return [...spells, ...permanents];
    }
    if (spec === "library_card") {
      const seen = new Set();
      return (this.state.getPlayer(playerId)?.zones.library ?? []).filter(id => {
        const cardId2 = this.state.cards[id]?.cardId;
        if (seen.has(cardId2)) return false; seen.add(cardId2); return true;
      }).map(id => ({ kind: "library_card", instanceId: id, label: this.cardDatabase.getById(this.state.cards[id].cardId)?.name }));
    }
    if (spec === "instant_or_sorcery_spell") return (this.state.priority?.stack ?? []).filter(item => ["instant_spell", "sorcery_spell"].includes(item.kind))
      .map(item => ({ kind: "spell", stackItemId: item.id, label: `magia ${this.cardDatabase.getById(item.payload.cardId)?.name ?? item.payload.cardId}` }));
    if (spec === "creature_walk_change") {
      return this.#getCreatureTargets(cardId).flatMap(t => getLandwalkTypes(this.#effective(this.state.cards[t.instanceId])).flatMap(from =>
        ["Plains", "Island", "Swamp", "Mountain", "Forest"].filter(to => to !== from).map(to => ({ ...t, from, to, label: `${t.label}: ${from}walk → ${to}walk` }))));
    }
    if (spec === "creature_protection_change") {
      return this.#getCreatureTargets(cardId).flatMap(t => [...new Set(getProtectionColors(this.#effective(this.state.cards[t.instanceId])))].flatMap(from =>
        ["W", "U", "B", "R", "G"].filter(to => to !== from).map(to => ({ ...t, from, to, label: `${t.label}: protezione ${from} → ${to}` }))));
    }
    if (spec === "blocking_creature") {
      const blocking = new Set(Object.values(this.state.combat.blockers).flatMap(v => Array.isArray(v) ? v : v ? [v] : []));
      return [...blocking].filter(id => this.state.cards[id]?.zone === "battlefield")
        .map(id => ({ kind: "creature", instanceId: id, label: this.#effective(this.state.cards[id])?.name }));
    }
    if (spec === "player_mode") return this.state.players.flatMap(p => [["shuffle", "rimescola"], ["reverse", "inverti le prime tre"], ["keep", "lascia invariato"]]
      .map(([mode, text]) => ({ kind: "player", playerId: p.id, mode, label: `${p.name}: ${text}` })));
    if (spec === "player") return this.state.players.map(p => ({ kind: "player", playerId: p.id, label: p.name }));
    if (spec === "opponent") { const o = this.state.getOpponent(playerId); return [{ kind: "none", label: o.name }]; }
    if (spec === "spell") return (this.state.priority?.stack ?? [])
      .filter(item => ["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind))
      .map(item => ({ kind: "spell", stackItemId: item.id, label: `magia ${this.cardDatabase.getById(item.payload.cardId)?.name ?? item.payload.cardId}` }));
    if (spec === "player_or_creature") return this.#getDamageTargets(cardId);
    if (spec === "creature") return this.#getCreatureTargets(cardId);
    if (spec === "own_creature") return this.#getCreatureTargets(cardId).filter(t => this.state.cards[t.instanceId].controllerId === playerId);
    if (spec === "wall") return this.#getCreatureTargets(cardId).filter(t => isWall(this.#effective(this.state.cards[t.instanceId])));
    if (spec === "own_graveyard_creature" || spec === "own_graveyard_card") {
      return (this.state.getPlayer(playerId)?.zones.graveyard ?? []).filter(id => {
        const d = this.cardDatabase.getById(this.state.cards[id]?.cardId);
        return spec === "own_graveyard_card" || isCreature(d);
      }).map(id => ({ kind: "graveyard_card", instanceId: id, label: this.cardDatabase.getById(this.state.cards[id].cardId)?.name }));
    }
    const wanted = {
      land: d => /\bLand\b/i.test(d.type ?? ""),
      artifact: d => /\bArtifact\b/i.test(d.type ?? ""),
      artifact_or_enchantment: d => /\b(Artifact|Enchantment)\b/i.test(d.type ?? ""),
      any_permanent: () => true,
      enchantment: d => /\bEnchantment\b/i.test(d.type ?? ""),
      tappable: d => /\b(Land|Creature|Artifact)\b/i.test(d.type ?? "")
    }[spec];
    if (!wanted) return [];
    const sourceDefinition = this.cardDatabase.getById(cardId);
    const targets = [];
    for (const player of this.state.players) for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      const definition = this.#effective(instance);
      if (!definition || !wanted(definition) || hasProtectionFrom(definition, sourceDefinition)) continue;
      targets.push({ kind: "permanent", instanceId, label: definition.name });
    }
    return targets;
  }

  #getInstantTargets(cardId, playerId) {
    const catalog = getCatalogSpell(cardId);
    if (catalog) return this.#catalogTargets(catalog.targeting, cardId, playerId);
    if (cardId === "LEA-098") return [{ kind: "none" }];
    if (cardId === "LEA-017") return this.#getCreatureTargets(cardId);
    if (cardId === "LEA-161") return this.#getDamageTargets(cardId);
    if (cardId === "LEA-054") return this.state.priority.stack
      .filter(item => ["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind))
      .map(item => ({ kind: "spell", stackItemId: item.id, label: `magia ${item.payload.cardId}` }));
    return [];
  }

  getLegalActions(playerId) {
    const actions = this.#baseLegalActions(playerId).filter(a => !(typeof a.cardId === "string" && /^cast_/.test(a.type) && isBannedCard(a.cardId)));
    // Nether Shadow (LEA-116): back from the graveyard during upkeep if >= 3 creatures are above it.
    if (this.state.status === "in_progress" && this.state.turn.phase === "upkeep" && playerId === this.state.turn.activePlayerId && !this.state.pendingUpkeep?.length) {
      const grave = this.state.getPlayer(playerId).zones.graveyard;
      grave.forEach((instanceId, index) => {
        if (this.state.cards[instanceId]?.cardId !== "LEA-116") return;
        const above = grave.slice(index + 1).filter(id => isCreature(this.cardDatabase.getById(this.state.cards[id]?.cardId))).length;
        if (above >= 3 && this.manaManager.canPay(playerId, "{B}{B}")) {
          actions.push({ id: `return_nether_shadow:${instanceId}`, type: "return_nether_shadow", playerId, instanceId, manaCost: "{B}{B}", label: "Nether Shadow: torna in gioco ({B}{B})" });
        }
      });
    }
    if (this.state.status === "in_progress" && this.state.turn.phase === "upkeep" && playerId === this.state.turn.activePlayerId && !this.state.pendingUpkeep?.length &&
        this.#controlled(playerId).some(id => this.state.cards[id].cardId === "LEA-025") &&
        !(this.state.declineDraw?.playerId === playerId && this.state.declineDraw.turn === this.state.turn.number)) {
      actions.push({ id: "decline_draw", type: "decline_draw", playerId, label: "Island Sanctuary: rinuncia a pescare" });
    }
    if (this.state.status === "in_progress" && this.state.turn.phase === "upkeep" && playerId === this.state.turn.activePlayerId && !this.state.pendingUpkeep?.length &&
        this.#controlled(playerId).some(id => this.state.cards[id].cardId === "LEA-274" && this.state.cards[id].tapped)) {
      actions.push({ id: "skip_turn_untap_vault", type: "skip_turn_untap_vault", playerId, label: "Time Vault: salta questo turno per stappare" });
    }
    return actions;
  }

  #baseLegalActions(playerId) {
    const player = this.state.getPlayer(playerId);
    const defendingPlayerId = this.state.getOpponent(this.state.turn.activePlayerId)?.id;
    const isBlocker = this.state.turn.phase === "declare_blockers" && playerId === defendingPlayerId;
    if (!player || this.state.status !== "in_progress" ||
        (playerId !== this.state.turn.activePlayerId && !isBlocker)) return [];

    const phase = this.state.turn.phase;
    const pendingUpkeep = this.state.pendingUpkeep?.[0];
    if (pendingUpkeep) {
      if (playerId !== pendingUpkeep.controllerId || phase !== "upkeep") return [];
      const actions = [];
      if (this.manaManager.canPay(playerId, pendingUpkeep.manaCost)) {
        actions.push({ id: `pay_upkeep:${pendingUpkeep.id}`, type: "pay_upkeep", playerId,
          obligationId: pendingUpkeep.id, instanceId: pendingUpkeep.instanceId,
          manaCost: pendingUpkeep.manaCost, label: `Paga ${pendingUpkeep.manaCost} di mantenimento` });
      }
      actions.push({ id: `decline_upkeep:${pendingUpkeep.id}`, type: "decline_upkeep", playerId,
        obligationId: pendingUpkeep.id, instanceId: pendingUpkeep.instanceId,
        label: "Non pagare il mantenimento" });
      // Mana abilities may be needed to pay an upkeep cost.
      for (const instanceId of this.#controlled(player.id)) {
        const instance = this.state.cards[instanceId];
        if (!instance || instance.controllerId !== playerId || instance.tapped) continue;
        for (const ability of this.activatedAbilityRegistry?.get(instance.cardId) ?? []) {
          if (!ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
          if (ability.cost.tap && /\bCreature\b/i.test(this.cardDatabase.getById(instance.cardId)?.type ?? "") && instance.enteredBattlefieldTurn >= this.state.turn.number) continue;
          const colors = getManaAbilityColors(ability);
          for (const chosenColor of colors) actions.push({
            id: `activate:${instanceId}:${ability.abilityKey}:${chosenColor}`,
            type: "activate_ability", playerId, instanceId, cardId: instance.cardId,
            abilityKey: ability.abilityKey, chosenColor,
            label: ability.effect.color === "any_color" || Array.isArray(ability.effect.colors) ? `${ability.label} (${chosenColor})` : ability.label
          });
        }
      }
      return actions;
    }
    const noHandLimit = this.#controlled(playerId).some(id => this.state.cards[id].cardId === "LEA-257"); // Library of Leng
    const mustDiscard = phase === "discard" && !noHandLimit && player.zones.hand.length > 7;
    const actions = mustDiscard ? [] : [{ id: "advance_phase", type: "advance_phase", playerId, label: "Avanza fase" }];
    // Basalt Monolith and Mana Vault can be untapped by paying their printed cost.
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || !source.tapped) continue;
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.effect.type !== "untap_self" || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        actions.push({ id: `activate:${sourceId}:${ability.abilityKey}`, type: "activate_ability", playerId,
          instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey, label: ability.label });
      }
    }
    if (phase === "discard" && !noHandLimit && player.zones.hand.length > 7) {
      for (const instanceId of player.zones.hand) actions.push({ id: `discard:${instanceId}`, type: "discard_card", playerId, instanceId, label: "Scarta una carta" });
      return actions;
    }
    if (phase === "declare_attackers") {
      for (const instanceId of this.#controlled(player.id)) {
        const instance = this.state.cards[instanceId];
        const definition = this.#effective(instance);
        if (definition && /\bCreature\b/i.test(definition.type ?? "") &&
            !hasAbility(definition, "Defender") && !instance.tapped &&
            (!["LEA-070", "LEA-076"].includes(definition.id) || this.#landTypesOf(this.state.getOpponent(playerId).id).has("Island")) && (instance.enteredBattlefieldTurn < this.state.turn.number || hasAbility(definition, "Haste")) &&
            !this.state.combat.attackers.includes(instanceId)) {
          actions.push({ id: `declare_attacker:${instanceId}`, type: "declare_attacker", playerId,
            instanceId, label: `Attacca con ${definition.name}` });
        }
      }
      const sirens = this.state.sirenCall?.playerId === playerId && this.state.sirenCall.turn === this.state.turn.number;
      const forcedPending = actions.some(a => {
        if (a.type !== "declare_attacker") return false;
        const inst = this.state.cards[a.instanceId];
        return (sirens && !/\bWall\b/i.test(this.#effective(inst)?.type ?? "")) || (inst.modifiers ?? []).some(m => m.mustAttack);
      });
      if (!forcedPending) actions.push({ id: "finish_attackers", type: "finish_attackers", playerId, label: "Conferma attaccanti" });
      // Con attaccanti già dichiarati non si può «saltare» il combattimento avanzando di fase: si conferma.
      return this.state.combat.attackers.length ? actions.filter(a => a.type !== "advance_phase") : actions;
    }
    if (phase === "declare_blockers") {
      const opponent = player; // playerId is the defending player in this phase
      const riverOwner = Object.values(this.state.cards).some(c => c.zone === "battlefield" && c.cardId === "LEA-168" && c.controllerId === this.state.turn.activePlayerId);
      const riverSides = new Map(); // Raging River: balanced automatic division (defenders alternate), each attacker takes the emptier side
      if (riverOwner) {
        const defenders = this.#controlled(opponent.id).filter(id => !hasAbility(this.#effective(this.state.cards[id]), "Flying")).sort();
        const count = { left: 0, right: 0 };
        defenders.forEach((id, i) => { const side = i % 2 === 0 ? "left" : "right"; riverSides.set(id, side); count[side]++; });
        for (const attackerId of this.state.combat.attackers) riverSides.set(attackerId, count.left <= count.right ? "left" : "right");
      }
      const riverOk = (attackerId, blockerId) => !riverOwner || hasAbility(this.#effective(this.state.cards[blockerId]), "Flying") || riverSides.get(blockerId) === riverSides.get(attackerId);
      const blockCounts = {};
      for (const value of Object.values(this.state.combat.blockers)) for (const id of (Array.isArray(value) ? value : value ? [value] : [])) blockCounts[id] = (blockCounts[id] ?? 0) + 1;
      const usedBlockers = new Set(Object.keys(blockCounts).filter(id => blockCounts[id] >= ((this.state.cards[id]?.modifiers ?? []).some(m => m.blocksAll) ? Infinity : this.state.cards[id]?.cardId === "LEA-179" ? 2 : 1))); // Two-Headed Giant blocks two
      for (const attackerId of this.state.combat.attackers) {
        for (const blockerId of this.#controlled(opponent.id)) {
          const blocker = this.state.cards[blockerId];
          const definition = this.#effective(blocker);
          const attacker = this.state.cards[attackerId];
          const attackerDefinition = this.#effective(attacker);
          if (definition && canBlockCreature(definition, attackerDefinition, { defenderLandTypes: this.#landTypesOf(playerId),
            attackerPower: getEffectiveStats(attacker, attackerDefinition, { state: this.state, cardDatabase: this.cardDatabase })?.power }) && !blocker.tapped && !usedBlockers.has(blockerId) && riverOk(attackerId, blockerId) && !(this.state.combat.blockers[attackerId] ?? []).includes?.(blockerId)) {
            actions.push({ id: `block:${attackerId}:${blockerId}`, type: "declare_blocker", playerId,
              attackerInstanceId: attackerId, blockerInstanceId: blockerId,
              label: `Blocca ${attackerDefinition?.name ?? "attaccante"} #${String(attackerId).replace(/^card-/, "")} con ${definition.name} #${String(blockerId).replace(/^card-/, "")}` });
          }
        }
      }
      // Circle of Protection: select one opposing source of its printed color.
      for (const enchantmentId of this.#controlled(player.id)) {
        const enchantment = this.state.cards[enchantmentId];
        if (!enchantment || enchantment.controllerId !== playerId) continue;
        const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
        if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
        for (const sourceId of this.#controlled(this.state.getOpponent(playerId).id)) {
          const source = this.state.cards[sourceId];
          const sourceDefinition = source && this.cardDatabase.getById(source.cardId);
          if (!source || !sourceDefinition?.color?.includes(prevention.sourceColor)) continue;
          actions.push({ id: `prevent_damage:${enchantmentId}:${sourceId}`, type: "activate_prevention", playerId,
            instanceId: enchantmentId, sourceInstanceId: sourceId, cardId: enchantment.cardId,
            manaCost: prevention.manaCost, sourceColor: prevention.sourceColor,
            label: `${prevention.label}: scegli ${sourceDefinition.name}` });
        }
      }
      // Lure (LEA-211): while a creature that must be blocked still has an available blocker, blocks cannot be confirmed.
      const lured = new Set(Object.values(this.state.cards).filter(c => c.zone === "battlefield" && c.cardId === "LEA-211").map(c => c.attachedToInstanceId));
      const blazePending = actions.some(a => a.type === "declare_blocker" && (this.state.cards[a.blockerInstanceId]?.modifiers ?? []).some(m => m.blocksAll));
      const lureStillPending = actions.some(a => a.type === "declare_blocker" && lured.has(a.attackerInstanceId));
      if (!lureStillPending && !blazePending) actions.push({ id: "finish_blockers", type: "finish_blockers", playerId, label: "Conferma bloccanti" });
      // «Avanza fase» qui saltava il combattimento: i bloccanti vanno confermati (anche senza bloccare) per risolvere i danni.
      return actions.filter(a => a.type !== "advance_phase");
    }
    // Circle of Protection: select one opposing source of its printed color.
    for (const enchantmentId of this.#controlled(player.id)) {
      const enchantment = this.state.cards[enchantmentId];
      if (!enchantment || enchantment.controllerId !== playerId) continue;
      const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
      if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
      for (const sourceId of this.#controlled(this.state.getOpponent(playerId).id)) {
        const source = this.state.cards[sourceId];
        const sourceDefinition = source && this.cardDatabase.getById(source.cardId);
        if (!source || !sourceDefinition?.color?.includes(prevention.sourceColor)) continue;
        actions.push({ id: `prevent_damage:${enchantmentId}:${sourceId}`, type: "activate_prevention", playerId,
          instanceId: enchantmentId, sourceInstanceId: sourceId, cardId: enchantment.cardId,
          manaCost: prevention.manaCost, sourceColor: prevention.sourceColor,
          label: `${prevention.label}: scegli ${sourceDefinition.name}` });
      }
    }

    // Explicit mana abilities are available to the player holding priority and
    // during modeled upkeep choices; they resolve immediately without the stack.
    for (const instanceId of this.#controlled(player.id)) {
      const instance = this.state.cards[instanceId];
      if (!instance || instance.controllerId !== playerId || instance.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(instance.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(instance.cardId) ?? []) {
        if (!ability.isManaAbility || (ability.cost.tap && instance.tapped) || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && instance.enteredBattlefieldTurn >= this.state.turn.number) continue;
        if (ability.cost.sacrifice && instance.zone !== "battlefield") continue;
        const colors = getManaAbilityColors(ability);
        for (const chosenColor of colors) {
          actions.push({
            id: `activate:${instanceId}:${ability.abilityKey}:${chosenColor}`,
            type: "activate_ability", playerId, instanceId, cardId: instance.cardId,
            abilityKey: ability.abilityKey, chosenColor,
            label: ability.effect.color === "any_color" || Array.isArray(ability.effect.colors) ? `${ability.label} (${chosenColor})` : ability.label
          });
        }
      }
    }
    // Basic lands produce one mana of their printed color.
    const basicLandColors = [["Plains", "W"], ["Island", "U"], ["Swamp", "B"], ["Mountain", "R"], ["Forest", "G"]];
    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const definition = getEffectiveDefinition(source, this.cardDatabase.getById(source.cardId));
      const landMatch = String(definition?.type ?? "").match(/^Basic Land \u2014 (Plains|Island|Swamp|Mountain|Forest)\b/i);
      if (!landMatch) continue;
      const color = basicLandColors.find(([name]) => name.toLowerCase() === landMatch[1].toLowerCase())?.[1];
      if (color) actions.push({ id: `tap_basic_land:${sourceId}:${color}`, type: "tap_basic_land_for_mana", playerId, instanceId: sourceId, color, label: `TAP ${definition.name}: aggiungi {${color}}` });
    }

    if (this.state.channelTurn?.turn === this.state.turn.number && this.state.channelTurn.playerId === playerId && player.life > 1 &&
        !actions.some(x => x.type === "channel_mana")) {
      actions.push({ id: "channel_mana", type: "channel_mana", playerId, label: "Channel: paga 1 vita per {C}" });
    }
    if (phase !== "main") return actions;

    for (const sourceId of this.#controlled(player.id)) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /\bCreature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target, label: `${ability.label} — ${target.label}`
        });
      }
    }

    const controlsFastbond = this.#controlled(player.id).some(instanceId => {
      const permanent = this.state.cards[instanceId];
      return permanent?.zone === "battlefield" && permanent.controllerId === playerId && permanent.cardId === "LEA-192";
    });
    if (player.landsPlayedThisTurn < 1 || controlsFastbond) {
      for (const instanceId of player.zones.hand) {
        const instance = this.state.cards[instanceId];
        const definition = instance && this.cardDatabase.getById(instance.cardId);
        if (definition && /\bLand\b/i.test(definition.type ?? "")) {
          actions.push({
            id: `play_land:${instanceId}`, type: "play_land", playerId,
            instanceId, cardId: instance.cardId, label: `Gioca ${definition.name}`
          });
        }
      }
    }

    // Sorceries require an explicitly registered resolver.
    for (const instanceId of player.zones.hand) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      if (!definition || !/^Sorcery\b/i.test(definition.type ?? "")) continue;
      if (!this.spellRegistry?.has(definition.id)) continue;
      for (const target of (getCatalogSpell(definition.id) ? this.#getInstantTargets(definition.id, playerId) : [{ kind: "none" }])) {
        for (const { cost, x } of this.#costVariants(definition, playerId, target)) {
          if (!this.manaManager.canPay(playerId, cost)) continue;
          actions.push({
            id: `cast_sorcery:${instanceId}:${this.#targetKey(target)}${x === undefined ? "" : `:x${x}`}`,
            type: "cast_sorcery", playerId, instanceId, cardId: definition.id, manaCost: cost,
            ...(target.kind === "none" ? {} : { target }), ...(x === undefined ? {} : { x }),
            label: `Lancia ${definition.name}${x === undefined ? "" : ` (X=${x})`}${target.label ? ` — ${target.label}` : ""}`
          });
        }
      }
    }

    // Instants may also be cast proactively in a main phase when nothing is on the stack.
    if (/^main/.test(phase) && !this.state.priority?.open) {
      actions.push(...this.getPriorityResponseActions(playerId, null).filter(a => a.type === "cast_instant"));
    }

    // Supported permanent casting: creatures, artifacts, non-Aura enchantments,
    // and explicitly registered Alpha Auras.
    for (const instanceId of player.zones.hand) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      const type = definition?.type ?? "";
      const isAura = /^Enchantment\b/i.test(type) && /\bAura\b/i.test(type);
      const supported = /^(Creature|Artifact)\b/i.test(type) ||
        (/^Enchantment\b/i.test(type) && !isAura) || (isAura && isSupportedAlphaAura(definition?.id));
      if (definition?.id === "LEA-171") { // Rock Hydra: X heads
        for (let x = 1; x <= 10; x++) {
          const hydraCost = this.#taxed(definition, `{${"1"}}`.repeat(x) + "{R}{R}");
          if (!this.manaManager.canPay(playerId, hydraCost)) break;
          actions.push({ id: `cast_permanent:${instanceId}:x${x}`, type: "cast_permanent", playerId, instanceId, cardId: definition.id,
            manaCost: hydraCost, x, label: `Gioca ${definition.name} (X=${x})` });
        }
        continue;
      }
      if (!supported || !definition || /{X}/i.test(definition.manaCost ?? "")) continue;
      const cost = this.#taxed(definition, definition.manaCost ?? "");
      if (!this.manaManager.canPay(playerId, cost)) continue;
      const targets = isAura ? this.#auraTargets(definition.id, playerId)
        : ["LEA-051", "LEA-087"].includes(definition.id) ? this.#getCreatureTargets(definition.id)
        : definition.id === "LEA-053" ? this.#catalogTargets("artifact", definition.id, playerId) : [null];
      for (const target of targets) actions.push({
        id: `cast_permanent:${instanceId}${target ? `:${this.#targetKey(target)}` : ""}`, type: "cast_permanent", playerId,
        instanceId, cardId: definition.id, manaCost: cost, ...(target ? { target } : {}),
        label: `Gioca ${definition.name}${target ? ` — ${target.label}` : ""}`
      });
    }

    // Basic creature tapping only; summoning-sickness timing is provisional.
    for (const instanceId of this.#controlled(player.id)) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      const hasTapAbility = (this.activatedAbilityRegistry?.get(instance?.cardId) ?? []).some(ability => ability.cost.tap);
      if (definition && /\bCreature\b/i.test(definition.type ?? "") && !hasTapAbility &&
          !instance.tapped && instance.enteredBattlefieldTurn < this.state.turn.number) {
        actions.push({
          id: `tap_creature:${instanceId}`, type: "tap_creature", playerId,
          instanceId, cardId: definition.id, label: `Tappa ${definition.name}`
        });
      }
    }

    return actions;
  }
}
