import { regenerateOrDestroyCreature } from "./Regeneration.js";

/**
 * Data-driven executor for explicitly configured card effects.
 * It does not parse printed/Oracle text and does not infer rules from it.
 * Supported effects are intentionally atomic primitives; timing, target
 * legality and state-based actions remain the responsibility of later layers.
 */
export class EffectEngine {
  constructor({ gameState, zoneManager, cardDatabase } = {}) {
    if (!gameState || !zoneManager) {
      throw new TypeError("EffectEngine: gameState e zoneManager sono obbligatori.");
    }
    this.state = gameState;
    this.zones = zoneManager;
    this.cardDatabase = cardDatabase ?? zoneManager.cardDatabase ?? null;
  }

  register(registry, cardId, effects) {
    if (!registry || typeof registry.register !== "function") {
      throw new TypeError("È richiesto uno SpellResolverRegistry valido.");
    }
    const frozenEffects = structuredClone(effects);
    this.#validateList(frozenEffects);
    registry.register(cardId, context => this.execute(frozenEffects, context));
    return registry;
  }

  execute(effects, context = {}) {
    this.#validateList(effects);
    const events = [];
    for (const effect of effects) {
      const produced = this.#executeOne(effect, context);
      events.push(...produced);
    }
    return { events };
  }

  #executeOne(effect, context) {
    switch (effect.type) {
      case "damage": return this.#damage(effect, context);
      case "gain_life": return this.#life(effect, context, 1);
      case "lose_life": return this.#life(effect, context, -1);
      case "draw": return this.#draw(effect, context);
      case "discard": return this.#discard(effect, context);
      case "destroy": return this.#destroy(effect, context);
      case "tap": return this.#tap(effect, context, true);
      case "untap": return this.#tap(effect, context, false);
      case "modify_stats": return this.#modifyStats(effect, context);
      default: throw new Error(`Effetto non supportato: ${effect.type}`);
    }
  }

  #damage(effect, context) {
    const amount = this.#positiveAmount(effect.amount, "damage");
    const target = this.#target(effect, context);
    if (target.kind === "player") {
      target.player.life -= amount;
      return [{ type: "damage_dealt", targetType: "player", targetId: target.player.id, amount }];
    }
    const instance = this.#battlefieldInstance(target.instanceId);
    instance.markedDamage += amount;
    return [{ type: "damage_dealt", targetType: "permanent", targetId: instance.instanceId, amount }];
  }

  #life(effect, context, direction) {
    const amount = this.#positiveAmount(effect.amount, effect.type);
    const player = this.#player(this.#resolvePlayer(effect.player ?? "opponent", context));
    player.life += direction * amount;
    return [{ type: direction > 0 ? "life_gained" : "life_lost", playerId: player.id, amount }];
  }

  #draw(effect, context) {
    const count = this.#positiveAmount(effect.count ?? 1, "draw");
    const player = this.#player(this.#resolvePlayer(effect.player ?? "caster", context));
    const events = [];
    for (let i = 0; i < count; i++) {
      const topId = player.zones.library[0];
      if (!topId) throw new Error(`Impossibile pescare: biblioteca vuota (${player.id}).`);
      this.zones.move(topId, "hand");
      events.push({ type: "card_drawn", playerId: player.id, instanceId: topId });
    }
    return events;
  }

  #discard(effect, context) {
    const ids = this.#targetIds(effect, context);
    if (!ids.length) throw new Error("Discard richiede target espliciti.");
    const events = [];
    for (const id of ids) {
      const instance = this.state.cards[id];
      if (!instance || instance.zone !== "hand") throw new Error(`Carta non scartabile: ${id}`);
      this.zones.move(id, "graveyard");
      events.push({ type: "card_discarded", playerId: instance.ownerId, instanceId: id });
    }
    return events;
  }

  #destroy(effect, context) {
    const ids = this.#targetIds(effect, context);
    if (!ids.length) throw new Error("Destroy richiede target espliciti.");
    const events = [];
    for (const id of ids) {
      const instance = this.#battlefieldInstance(id);
      const definition = this.cardDatabase?.getById?.(instance.cardId);
      if (/\bCreature\b/i.test(definition?.type ?? "")) {
        const outcome = regenerateOrDestroyCreature({ state: this.state, zoneManager: this.zones, instance, reason: "effect_engine_destroy" });
        events.push(...outcome.events);
      } else {
        this.zones.move(id, "graveyard");
        events.push({ type: "permanent_destroyed", instanceId: id, ownerId: instance.ownerId });
      }
    }
    return events;
  }

  #tap(effect, context, tapped) {
    const ids = this.#targetIds(effect, context);
    if (!ids.length) throw new Error(`${effect.type} richiede target espliciti.`);
    return ids.map(id => {
      const instance = this.#battlefieldInstance(id);
      instance.tapped = tapped;
      return { type: tapped ? "permanent_tapped" : "permanent_untapped", instanceId: id };
    });
  }

  #modifyStats(effect, context) {
    const power = Number(effect.power);
    const toughness = Number(effect.toughness);
    if (!Number.isFinite(power) || !Number.isFinite(toughness)) {
      throw new TypeError("modify_stats richiede power e toughness numerici.");
    }
    const ids = this.#targetIds(effect, context);
    if (!ids.length) throw new Error("modify_stats richiede target espliciti.");
    const duration = effect.duration ?? "until_end_of_turn";
    return ids.map(id => {
      const instance = this.#battlefieldInstance(id);
      instance.modifiers.push({ power, toughness, duration, sourceCardId: context.card?.id ?? null });
      return { type: "stats_modified", instanceId: id, power, toughness, duration };
    });
  }

  #target(effect, context) {
    const id = this.#targetIds(effect, context)[0];
    if (id) return { kind: "permanent", instanceId: id };
    const playerId = this.#resolvePlayer(effect.player, context);
    if (playerId) return { kind: "player", player: this.#player(playerId) };
    throw new Error("Target mancante o non valido.");
  }

  #targetIds(effect, context) {
    if (Array.isArray(effect.targets)) return effect.targets;
    if (effect.target === "self" && context.instance?.instanceId) return [context.instance.instanceId];
    if (effect.target === "target" && Array.isArray(context.targets)) return context.targets;
    if (typeof effect.target === "string" && effect.target.startsWith("instance:")) {
      return [effect.target.slice("instance:".length)];
    }
    return [];
  }

  #resolvePlayer(selector, context) {
    if (selector == null) return null;
    if (selector === "caster") return context.casterId;
    if (selector === "opponent") return this.state.getOpponent(context.casterId)?.id ?? null;
    if (selector === "owner") return context.instance?.ownerId ?? null;
    return selector;
  }

  #battlefieldInstance(id) {
    const instance = this.state.cards[id];
    if (!instance || instance.zone !== "battlefield") {
      throw new Error(`Permanente non presente sul campo di battaglia: ${id}`);
    }
    return instance;
  }

  #player(id) {
    const player = this.state.getPlayer(id);
    if (!player) throw new Error(`Giocatore sconosciuto: ${id}`);
    return player;
  }

  #positiveAmount(value, label) {
    const amount = Number(value);
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new TypeError(`${label} richiede una quantità intera positiva.`);
    }
    return amount;
  }

  #validateList(effects) {
    if (!Array.isArray(effects) || effects.length === 0) {
      throw new TypeError("Gli effetti devono essere un array non vuoto.");
    }
    const supported = new Set(["damage", "gain_life", "lose_life", "draw", "discard", "destroy", "tap", "untap", "modify_stats"]);
    for (const effect of effects) {
      if (!effect || typeof effect !== "object" || !supported.has(effect.type)) {
        throw new Error(`Descrittore effetto non valido: ${effect?.type ?? "undefined"}`);
      }
    }
  }
}
