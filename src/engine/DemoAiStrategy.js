import { canBlockCreature, getEffectiveDefinition, getEffectiveStats, isCreature } from "./CombatStats.js";

/**
 * Strategia dell'avversario automatico, separata dall'interfaccia (play.js) per
 * poter essere testata. Il ciclo del turno resta in DemoAiRunner: questa
 * strategia decide solo *che cosa* fare (azione di fase, attaccanti, bloccanti).
 *
 * Stili:
 *  - aggressive: attacca con tutte le creature che possono farlo; blocca solo
 *    quando il bloccante uccide l'attaccante (anche scambiando creature).
 *  - cautious:   attacca solo con le creature che nessun bloccante avversario
 *    può fermare uccidendole e sopravvivendo; blocca solo se il bloccante
 *    sopravvive.
 *
 * In entrambi gli stili, se il danno non bloccato sarebbe letale, l'IA para
 * anche con blocchi in perdita; se vede un attacco letale, attacca con tutto.
 *
 * Limiti noti (è una IA dimostrativa): ignora attacco improvviso, abilità
 * attivate in combattimento e i trucchi con mana aperto dell'avversario.
 */
export const DEFAULT_AI_STYLE = "aggressive";
export const AI_STYLES = Object.freeze({
  aggressive: Object.freeze({ attack: "all", block: "trade" }),
  cautious: Object.freeze({ attack: "safe", block: "survive" })
});

export function manaValue(cost = "") {
  return [...String(cost).matchAll(/\{(\d+|[WUBRGC])\}/g)].reduce((n, m) => n + (Number(m[1]) || 1), 0);
}

const asList = value => (Array.isArray(value) ? value : value ? [value] : []);

export function createDemoAiStrategy({ state, cardDatabase, aiPlayerId, style = DEFAULT_AI_STYLE } = {}) {
  if (!state || !cardDatabase || !aiPlayerId) throw new TypeError("DemoAiStrategy: dipendenze mancanti.");
  const policy = AI_STYLES[style];
  if (!policy) throw new TypeError(`DemoAiStrategy: stile sconosciuto "${style}".`);
  const humanId = state.getOpponent(aiPlayerId).id;
  const ctx = { state, cardDatabase };

  const definitionOf = instance => {
    const base = cardDatabase.getById(instance?.cardId);
    return base ? getEffectiveDefinition(instance, base, ctx) : null;
  };
  const statsOf = instance => {
    const base = cardDatabase.getById(instance?.cardId);
    return base ? getEffectiveStats(instance, base, ctx) : null;
  };
  const untappedCreatures = playerId => Object.values(state.cards)
    .filter(card => card.zone === "battlefield" && card.controllerId === playerId && !card.tapped && isCreature(definitionOf(card)));

  /** Scelta dell'azione di fase (terre, mana, permanenti, priorità, scarto). */
  function chooseAction(actions) {
    const find = type => actions.find(action => action.type === type);
    if (state.priority.open && state.priority.playerId === aiPlayerId) return find("pass_priority");
    if (state.turn.phase === "declare_attackers") return null;
    if (state.turn.phase === "declare_blockers" && state.getOpponent(state.turn.activePlayerId).id === aiPlayerId) return find("finish_blockers");
    if (state.pendingUpkeep.length) return find("pay_upkeep") ?? find("decline_upkeep");
    if (state.turn.phase === "discard") {
      const discard = find("discard_card");
      if (discard) return discard;
      // Hand size is already legal: skip the optional discard phase.
    }
    if (state.turn.phase === "main") {
      const land = find("play_land"); if (land) return land;
      const tap = find("tap_basic_land_for_mana"); if (tap) return tap;
      const cast = actions.filter(action => action.type === "cast_permanent")
        .sort((a, b) => manaValue(b.manaCost) - manaValue(a.manaCost))[0];
      if (cast) return cast;
    }
    return find("advance_phase");
  }

  /** Un attaccante è "sicuro" se nessun bloccante può fermarlo uccidendolo e sopravvivendo. */
  function isSafeAttacker({ definition, stats }, blockers) {
    const canBlock = blocker => canBlockCreature(definitionOf(blocker), definition, { attackerPower: stats?.power });
    if (!stats) return !blockers.some(canBlock); // valori ignoti: attacca solo se nessuno può bloccare
    if (stats.power <= 0) return false;
    return !blockers.some(blocker => {
      if (!canBlock(blocker)) return false;
      const blockerStats = statsOf(blocker);
      if (!blockerStats) return true; // valori ignoti: prudenza
      return blockerStats.power >= stats.toughness && blockerStats.toughness > stats.power;
    });
  }

  /** Restituisce le azioni declare_attacker da eseguire. */
  function selectAttackers(actions) {
    const attacks = actions.filter(action => action.type === "declare_attacker");
    if (policy.attack === "all") return attacks;
    const entries = attacks.map(action => {
      const instance = state.cards[action.instanceId];
      return { action, definition: definitionOf(instance), stats: statsOf(instance) };
    });
    const blockers = untappedCreatures(humanId);
    // Attacco letale: ogni bloccante ferma al massimo un attaccante, il resto passa.
    const powers = entries.map(entry => entry.stats?.power ?? 0).sort((a, b) => b - a);
    const exposed = powers.slice(blockers.length).reduce((sum, power) => sum + power, 0);
    if (exposed >= state.getPlayer(humanId).life) return attacks;
    return entries.filter(entry => isSafeAttacker(entry, blockers)).map(entry => entry.action);
  }

  const acceptsBlock = (attackerStats, blockerStats) => {
    if (!attackerStats || !blockerStats) return false;
    const kills = blockerStats.power >= attackerStats.toughness;
    const survives = blockerStats.toughness > attackerStats.power;
    return policy.block === "trade" ? kills : survives;
  };

  /** Restituisce le azioni declare_blocker da eseguire, al massimo una per attaccante. */
  function selectBlockers(actions) {
    const options = actions.filter(action => action.type === "declare_blocker");
    if (!options.length) return [];
    const aiLife = state.getPlayer(aiPlayerId).life;
    const used = new Set(Object.values(state.combat.blockers).flatMap(asList));
    const blocked = new Set(Object.keys(state.combat.blockers).filter(id => asList(state.combat.blockers[id]).length));
    const power = id => statsOf(state.cards[id])?.power ?? 0;
    const pending = state.combat.attackers.filter(id => !blocked.has(id)).sort((a, b) => power(b) - power(a));
    const cost = option => manaValue(cardDatabase.getById(state.cards[option.blockerInstanceId]?.cardId)?.manaCost);
    const optionsFor = attackerId => options.filter(option => option.attackerInstanceId === attackerId && !used.has(option.blockerInstanceId));
    const chosen = [];
    const take = option => { chosen.push(option); used.add(option.blockerInstanceId); blocked.add(option.attackerInstanceId); };

    // 1) Blocchi coerenti con lo stile: preferisce chi sopravvive, poi la creatura meno costosa.
    for (const attackerId of pending) {
      const attackerStats = statsOf(state.cards[attackerId]);
      const acceptable = optionsFor(attackerId).filter(option => acceptsBlock(attackerStats, statsOf(state.cards[option.blockerInstanceId])));
      if (!acceptable.length) continue;
      const survives = option => (statsOf(state.cards[option.blockerInstanceId])?.toughness ?? 0) > (attackerStats?.power ?? 0);
      acceptable.sort((a, b) => Number(survives(b)) - Number(survives(a)) || cost(a) - cost(b));
      take(acceptable[0]);
    }

    // 2) Se il danno rimasto è letale, para anche con blocchi in perdita (attaccanti più forti per primi).
    const incoming = () => pending.filter(id => !blocked.has(id)).reduce((sum, id) => sum + power(id), 0);
    for (const attackerId of pending) {
      if (incoming() < aiLife) break;
      if (blocked.has(attackerId)) continue;
      const chumps = optionsFor(attackerId).sort((a, b) => cost(a) - cost(b));
      if (chumps.length) take(chumps[0]);
    }
    return chosen;
  }

  return { style, policy, chooseAction, selectAttackers, selectBlockers };
}
