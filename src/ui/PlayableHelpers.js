/**
 * Aiuti per l'interfaccia: quali carte della mano si possono giocare e come si pagano.
 * Nessun accesso al DOM: tutto si può provare con i test.
 */
const SYMBOL = /\{(\d+|[WUBRGC])\}/g;

export function parseManaCost(cost) {
  let generic = 0;
  const colored = [];
  for (const match of String(cost ?? "").matchAll(SYMBOL)) {
    if (/^\d+$/.test(match[1])) generic += Number(match[1]); else colored.push(match[1]);
  }
  return { generic, colored };
}

/**
 * Il costo si può pagare con la riserva di mana più le fonti indicate? `sources` è una lista
 * di fonti non ancora usate, ciascuna con i colori che può produrre (es. [["G"], ["G"], ["W","U"]]).
 */
export function canPayWithSources(cost, pool = {}, sources = []) {
  if (/\{X\}/i.test(String(cost ?? ""))) return false;
  const { generic, colored } = parseManaCost(cost);
  const available = { ...pool };
  const unmet = [];
  for (const color of colored) {
    if ((available[color] ?? 0) > 0) available[color] -= 1; else unmet.push(color);
  }
  const used = new Array(sources.length).fill(false);
  const assign = index => {
    if (index === unmet.length) return true;
    for (let s = 0; s < sources.length; s += 1) {
      if (used[s] || !sources[s].includes(unmet[index])) continue;
      used[s] = true;
      if (assign(index + 1)) return true;
      used[s] = false;
    }
    return false;
  };
  if (!assign(0)) return false;
  const poolLeft = Object.values(available).reduce((sum, amount) => sum + (Number.isFinite(amount) ? amount : 0), 0);
  const sourcesLeft = used.filter(flag => !flag).length;
  return poolLeft + sourcesLeft >= generic;
}

/** Fonti di mana ancora disponibili, ricavate dalle azioni legali (una per permanente). */
export function getManaSources(actions) {
  const byInstance = new Map();
  for (const action of actions) {
    const isTap = action.type === "tap_basic_land_for_mana" && action.color;
    const isManaAbility = action.type === "activate_ability" && action.chosenColor;
    if (!isTap && !isManaAbility) continue;
    const set = byInstance.get(action.instanceId) ?? new Set();
    set.add(action.color ?? action.chosenColor);
    byInstance.set(action.instanceId, set);
  }
  return [...byInstance.values()].map(set => [...set]);
}

const CAST_TYPES = new Set(["play_land", "cast_permanent", "cast_sorcery", "cast_instant"]);

/**
 * Stato di ogni carta in mano:
 *  - "playable": esiste un'azione legale per giocarla adesso;
 *  - "soon": nel tuo turno principale si potrebbe giocare dopo aver toccato le terre;
 *  - "blocked": nel tuo turno principale non si può giocare (con il motivo).
 * Se il giocatore non ha azioni, o non è nella sua fase principale, le carte non giocabili restano neutre.
 */
export function getHandStatuses({ state, actions, hand, getDefinition, playerId }) {
  const result = new Map();
  if (!Array.isArray(actions) || !actions.length) return result;
  const castable = new Set(actions.filter(action => CAST_TYPES.has(action.type)).map(action => action.instanceId));
  const ownMain = state.turn.activePlayerId === playerId && /^main/.test(state.turn.phase) && !state.priority?.open;
  const pool = state.getPlayer(playerId).manaPool ?? {};
  const sources = getManaSources(actions);
  for (const instance of hand) {
    if (castable.has(instance.instanceId)) { result.set(instance.instanceId, { status: "playable", reason: "Si può giocare adesso" }); continue; }
    if (!ownMain) continue;
    const definition = getDefinition(instance);
    if (!definition) continue;
    if (/\bLand\b/i.test(definition.type ?? "")) { result.set(instance.instanceId, { status: "blocked", reason: "Hai già giocato una terra in questo turno" }); continue; }
    const cost = definition.manaCost;
    if (cost == null || /\{X\}/i.test(cost)) continue;
    if (canPayWithSources(cost, pool, [])) result.set(instance.instanceId, { status: "blocked", reason: "Costo pagato, ma manca un bersaglio o una condizione" });
    else if (canPayWithSources(cost, pool, sources)) result.set(instance.instanceId, { status: "soon", reason: "Tocca le terre per pagare il costo, poi gioca la carta" });
    else result.set(instance.instanceId, { status: "blocked", reason: `Mana insufficiente (costo ${cost})` });
  }
  return result;
}
