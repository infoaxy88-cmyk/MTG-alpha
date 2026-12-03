import { isSupportedAlphaAura } from "./AlphaAuraRegistry.js";
import { canBlockCreature, hasAbility, hasProtectionFrom } from "./CombatStats.js";

function getManaAbilityColors(ability) {
  if (Array.isArray(ability.effect.colors)) return ability.effect.colors;
  return ability.effect.color === "any_color" ? ["W", "U", "B", "R", "G"] : [ability.effect.color];
}
/** Generates only the deliberately small, currently supported action set. */
export class LegalActionGenerator {
  constructor(gameState, cardDatabase, manaManager, spellRegistry, activatedAbilityRegistry, preventionAbilityRegistry) {
    this.state = gameState;
    this.cardDatabase = cardDatabase;
    this.manaManager = manaManager;
    this.spellRegistry = spellRegistry;
    this.activatedAbilityRegistry = activatedAbilityRegistry;
    this.preventionAbilityRegistry = preventionAbilityRegistry;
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
      if (/{X}/i.test(definition.manaCost ?? "") || !this.manaManager.canPay(playerId, definition.manaCost ?? "")) continue;
      if (this.state.priority?.stack.some(item => item.kind === "instant_spell" && item.payload.instanceId === instanceId)) continue;
      const targets = this.#getInstantTargets(definition.id, playerId);
      for (const target of targets) actions.push({ id: `cast_instant:${instanceId}:${this.#targetKey(target)}`, type: "cast_instant", playerId,
        instanceId, cardId: definition.id, manaCost: definition.manaCost ?? "", target,
        label: `Lancia ${definition.name}${target.label ? ` — ${target.label}` : ""}` });
    }
    // Mana abilities remain immediate and do not use the stack.
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (!ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.cost.tap && /^Creature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        const colors = getManaAbilityColors(ability);
        for (const chosenColor of colors) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${chosenColor}`, type: "activate_ability", playerId,
          instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey, chosenColor,
          label: ability.effect.color === "any_color" || Array.isArray(ability.effect.colors) ? `${ability.label} (${chosenColor})` : ability.label
        });
      }
    }
    // Artifact self-untap abilities are offered while their source is tapped.
    for (const sourceId of player.zones.battlefield) {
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
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const definition = this.cardDatabase.getById(source.cardId);
      const landMatch = String(definition?.type ?? "").match(/^Basic Land \u2014 (Plains|Island|Swamp|Mountain|Forest)$/i);
      if (!landMatch) continue;
      const color = basicLandColors.find(([name]) => name.toLowerCase() === landMatch[1].toLowerCase())?.[1];
      if (color) actions.push({ id: `tap_basic_land:${sourceId}:${color}`, type: "tap_basic_land_for_mana", playerId, instanceId: sourceId, color, label: `TAP ${definition.name}: aggiungi {${color}}` });
    }

    // Non-mana activated abilities use the same priority/stack path as spells.
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /^Creature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target,
          label: `${ability.label} — ${target.label}`
        });
      }
    }
    // Non-mana activated abilities can also be activated while the player has priority.
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /^Creature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target,
          label: `${ability.label}${target.label ? ` — ${target.label}` : ""}`
        });
      }
    }
    if (window === "after_blockers") {
      for (const artifactId of player.zones.battlefield) {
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
    for (const enchantmentId of player.zones.battlefield) {
      const enchantment = this.state.cards[enchantmentId];
      if (!enchantment || enchantment.controllerId !== playerId) continue;
      const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
      if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
      for (const sourceId of this.state.getOpponent(playerId).zones.battlefield) {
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
    return target.kind === "none" ? "none" : target.kind === "player" ? `player-${target.playerId}` :
      target.kind === "creature" ? `creature-${target.instanceId}` :
      target.kind === "permanent" ? `permanent-${target.instanceId}` : `spell-${target.stackItemId}`;
  }

  #getAbilityTargets(ability, sourceCardId, sourceInstanceId = null) {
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
      const definition = creature && this.cardDatabase.getById(creature.cardId);
      return creature?.zone === "battlefield" && /^Creature\b/i.test(definition?.type ?? "") &&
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
        if (/^Creature\b/i.test(definition.type ?? "") && instance.tapped) {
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
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      if (instance && /^Creature\b/i.test(definition?.type ?? "") && !hasProtectionFrom(definition, sourceDefinition)) {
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
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      if (!definition || !/^Creature\b/i.test(definition.type ?? "")) continue;
      // Protection prevents targeting as well as damage.
      if (hasProtectionFrom(definition, sourceDefinition)) continue;
      const toughness = Number(definition.toughness) + (instance.modifiers ?? []).reduce((n, m) => n + Number(m.toughness ?? 0), 0);
      if (Number.isFinite(toughness)) targets.push({ kind: "creature", instanceId, toughness, label: definition.name });
    }
    return targets;
  }

  #getInstantTargets(cardId, playerId) {
    if (cardId === "LEA-098") return [{ kind: "none" }];
    if (cardId === "LEA-017") return this.#getCreatureTargets(cardId);
    if (cardId === "LEA-161") return this.#getDamageTargets(cardId);
    if (cardId === "LEA-054") return this.state.priority.stack
      .filter(item => ["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind))
      .map(item => ({ kind: "spell", stackItemId: item.id, label: `magia ${item.payload.cardId}` }));
    return [];
  }

  getLegalActions(playerId) {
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
      for (const instanceId of player.zones.battlefield) {
        const instance = this.state.cards[instanceId];
        if (!instance || instance.controllerId !== playerId || instance.tapped) continue;
        for (const ability of this.activatedAbilityRegistry?.get(instance.cardId) ?? []) {
          if (!ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
          if (ability.cost.tap && /^Creature\b/i.test(this.cardDatabase.getById(instance.cardId)?.type ?? "") && instance.enteredBattlefieldTurn >= this.state.turn.number) continue;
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
    const mustDiscard = phase === "discard" && player.zones.hand.length > 7;
    const actions = mustDiscard ? [] : [{ id: "advance_phase", type: "advance_phase", playerId, label: "Avanza fase" }];
    // Basalt Monolith and Mana Vault can be untapped by paying their printed cost.
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || !source.tapped) continue;
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.effect.type !== "untap_self" || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        actions.push({ id: `activate:${sourceId}:${ability.abilityKey}`, type: "activate_ability", playerId,
          instanceId: sourceId, cardId: source.cardId, abilityKey: ability.abilityKey, label: ability.label });
      }
    }
    if (phase === "discard" && player.zones.hand.length > 7) {
      for (const instanceId of player.zones.hand) actions.push({ id: `discard:${instanceId}`, type: "discard_card", playerId, instanceId, label: "Scarta una carta" });
      return actions;
    }
    if (phase === "declare_attackers") {
      for (const instanceId of player.zones.battlefield) {
        const instance = this.state.cards[instanceId];
        const definition = instance && this.cardDatabase.getById(instance.cardId);
        if (definition && /^Creature\b/i.test(definition.type ?? "") &&
            !hasAbility(definition, "Defender") && !instance.tapped && instance.enteredBattlefieldTurn < this.state.turn.number &&
            !this.state.combat.attackers.includes(instanceId)) {
          actions.push({ id: `declare_attacker:${instanceId}`, type: "declare_attacker", playerId,
            instanceId, label: `Attacca con ${definition.name}` });
        }
      }
      actions.push({ id: "finish_attackers", type: "finish_attackers", playerId, label: "Conferma attaccanti" });
      return actions;
    }
    if (phase === "declare_blockers") {
      const opponent = player; // playerId is the defending player in this phase
      const usedBlockers = new Set(Object.values(this.state.combat.blockers).flatMap(value => Array.isArray(value) ? value : value ? [value] : []));
      for (const attackerId of this.state.combat.attackers) {
        for (const blockerId of opponent.zones.battlefield) {
          const blocker = this.state.cards[blockerId];
          const definition = blocker && this.cardDatabase.getById(blocker.cardId);
          const attacker = this.state.cards[attackerId];
          const attackerDefinition = attacker && this.cardDatabase.getById(attacker.cardId);
          if (definition && canBlockCreature(definition, attackerDefinition) && !blocker.tapped && !usedBlockers.has(blockerId)) {
            actions.push({ id: `block:${attackerId}:${blockerId}`, type: "declare_blocker", playerId,
              attackerInstanceId: attackerId, blockerInstanceId: blockerId,
              label: `Blocca ${attackerId} con ${definition.name}` });
          }
        }
      }
      // Circle of Protection: select one opposing source of its printed color.
      for (const enchantmentId of player.zones.battlefield) {
        const enchantment = this.state.cards[enchantmentId];
        if (!enchantment || enchantment.controllerId !== playerId) continue;
        const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
        if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
        for (const sourceId of this.state.getOpponent(playerId).zones.battlefield) {
          const source = this.state.cards[sourceId];
          const sourceDefinition = source && this.cardDatabase.getById(source.cardId);
          if (!source || !sourceDefinition?.color?.includes(prevention.sourceColor)) continue;
          actions.push({ id: `prevent_damage:${enchantmentId}:${sourceId}`, type: "activate_prevention", playerId,
            instanceId: enchantmentId, sourceInstanceId: sourceId, cardId: enchantment.cardId,
            manaCost: prevention.manaCost, sourceColor: prevention.sourceColor,
            label: `${prevention.label}: scegli ${sourceDefinition.name}` });
        }
      }
      actions.push({ id: "finish_blockers", type: "finish_blockers", playerId, label: "Conferma bloccanti" });
      return actions;
    }
    // Circle of Protection: select one opposing source of its printed color.
    for (const enchantmentId of player.zones.battlefield) {
      const enchantment = this.state.cards[enchantmentId];
      if (!enchantment || enchantment.controllerId !== playerId) continue;
      const prevention = this.preventionAbilityRegistry?.get(enchantment.cardId);
      if (!prevention || prevention.mode === "forcefield" || !this.manaManager.canPay(playerId, prevention.manaCost)) continue;
      for (const sourceId of this.state.getOpponent(playerId).zones.battlefield) {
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
    for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      if (!instance || instance.controllerId !== playerId || instance.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(instance.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(instance.cardId) ?? []) {
        if (!ability.isManaAbility || (ability.cost.tap && instance.tapped) || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.cost.tap && /^Creature\b/i.test(sourceDefinition?.type ?? "") && instance.enteredBattlefieldTurn >= this.state.turn.number) continue;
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
    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const definition = this.cardDatabase.getById(source.cardId);
      const landMatch = String(definition?.type ?? "").match(/^Basic Land \u2014 (Plains|Island|Swamp|Mountain|Forest)$/i);
      if (!landMatch) continue;
      const color = basicLandColors.find(([name]) => name.toLowerCase() === landMatch[1].toLowerCase())?.[1];
      if (color) actions.push({ id: `tap_basic_land:${sourceId}:${color}`, type: "tap_basic_land_for_mana", playerId, instanceId: sourceId, color, label: `TAP ${definition.name}: aggiungi {${color}}` });
    }

    if (phase !== "main") return actions;

    for (const sourceId of player.zones.battlefield) {
      const source = this.state.cards[sourceId];
      if (!source || source.controllerId !== playerId || source.tapped) continue;
      const sourceDefinition = this.cardDatabase.getById(source.cardId);
      for (const ability of this.activatedAbilityRegistry?.get(source.cardId) ?? []) {
        if (ability.isManaAbility || !this.manaManager.canPay(playerId, ability.cost.mana ?? "")) continue;
        if (ability.timing === "controller_turn" && this.state.turn.activePlayerId !== playerId) continue;
        if (ability.cost.tap && /^Creature\b/i.test(sourceDefinition?.type ?? "") && source.enteredBattlefieldTurn >= this.state.turn.number) continue;
        for (const target of this.#getAbilityTargets(ability, source.cardId, sourceId)) actions.push({
          id: `activate:${sourceId}:${ability.abilityKey}:${this.#targetKey(target)}`,
          type: "activate_ability", playerId, instanceId: sourceId, cardId: source.cardId,
          abilityKey: ability.abilityKey, target, label: `${ability.label} — ${target.label}`
        });
      }
    }

    const controlsFastbond = player.zones.battlefield.some(instanceId => {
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
      const cost = definition.manaCost ?? "";
      if (/{X}/i.test(cost)) continue;
      if (!this.manaManager.canPay(playerId, cost)) continue;
      actions.push({
        id: `cast_sorcery:${instanceId}`,
        type: "cast_sorcery",
        playerId,
        instanceId,
        cardId: definition.id,
        manaCost: cost,
        label: `Lancia ${definition.name}`
      });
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
      if (!supported || !definition || /{X}/i.test(definition.manaCost ?? "")) continue;
      const cost = definition.manaCost ?? "";
      if (!this.manaManager.canPay(playerId, cost)) continue;
      const targets = isAura ? this.#getCreatureTargets(definition.id) : [null];
      for (const target of targets) actions.push({
        id: `cast_permanent:${instanceId}${target ? `:${this.#targetKey(target)}` : ""}`, type: "cast_permanent", playerId,
        instanceId, cardId: definition.id, manaCost: cost, ...(target ? { target } : {}),
        label: `Gioca ${definition.name}${target ? ` — ${target.label}` : ""}`
      });
    }

    // Basic creature tapping only; summoning-sickness timing is provisional.
    for (const instanceId of player.zones.battlefield) {
      const instance = this.state.cards[instanceId];
      const definition = instance && this.cardDatabase.getById(instance.cardId);
      const hasTapAbility = (this.activatedAbilityRegistry?.get(instance?.cardId) ?? []).some(ability => ability.cost.tap);
      if (definition && /^Creature\b/i.test(definition.type ?? "") && !hasTapAbility &&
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
