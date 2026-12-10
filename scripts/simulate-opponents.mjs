// Simulazione IA contro IA per bilanciare la scala: node scripts/simulate-opponents.mjs [partite per coppia]
// Il "giocatore" usa un mazzo base verde (starter) con IA aggressiva o prudente.
const R = new URL("../src/", import.meta.url).href;
const { default: cardData } = await import(R + "data/cards-alpha.json");
const { CardDatabase } = await import(R + "cards/CardDatabase.js");
const { GameState } = await import(R + "engine/GameState.js");
const { ZoneManager } = await import(R + "engine/ZoneManager.js");
const { TurnManager } = await import(R + "engine/TurnManager.js");
const { ManaManager } = await import(R + "engine/ManaManager.js");
const { GameController } = await import(R + "engine/GameController.js");
const { createDemoAiStrategy } = await import(R + "engine/DemoAiStrategy.js");
const { OPPONENTS, buildOpponentDeck, getOpponentAdvantage } = await import(R + "campaign/OpponentRegistry.js");

const db = new CardDatabase(cardData);
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const id = n => db.getByName(n)[0].id;
const starter = (() => { const out = []; for (let i = 0; i < 20; i++) out.push(id("Forest")); for (const [n, c] of [["Llanowar Elves",4],["Grizzly Bears",4],["Elvish Archers",4],["Giant Spider",4],["Craw Wurm",4]]) for (let i = 0; i < c; i++) out.push(id(n)); return out; })();

function play(opp, humanStyle, seed) {
  const rng = mulberry(seed);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const state = new GameState({ players: [{ id: "human" }, { id: "ai" }], activePlayerId: "human" });
  const zones = new ZoneManager(state, db), mana = new ManaManager(state);
  const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana, cardDatabase: db, clearManaOnPhaseChange: true });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  for (const c of shuffle([...starter])) zones.createInstance(c, "human", "library");
  for (const c of shuffle(buildOpponentDeck(opp, db))) zones.createInstance(c, "ai", "library");
  const adv = getOpponentAdvantage(opp);
  state.getPlayer("ai").life = adv.life;
  for (const p of ["human", "ai"]) for (let i = 0; i < (p === "ai" ? adv.openingHand : 7); i++) zones.move(state.getPlayer(p).zones.library[0], "hand");
  const strat = { human: createDemoAiStrategy({ state, cardDatabase: db, aiPlayerId: "human", style: humanStyle }), ai: createDemoAiStrategy({ state, cardDatabase: db, aiPlayerId: "ai", style: opp.aiStyle }) };
  const send = (p, a) => { const r = controller.dispatch(p, a); if (!r.ok) throw new Error(`rejected ${p} ${a.type}: ${r.error?.message}`); };
  let steps = 0;
  while (state.status === "in_progress" && steps++ < 8000) {
    let p;
    if (state.priority.open) p = state.priority.playerId;
    else if (state.turn.phase === "declare_blockers") p = state.getOpponent(state.turn.activePlayerId).id;
    else p = state.turn.activePlayerId;
    const s = strat[p], actions = controller.getLegalActions(p);
    if (!actions.length) throw new Error(`no actions for ${p} in ${state.turn.phase}`);
    if (!state.priority.open && state.turn.phase === "declare_attackers") {
      for (const a of s.selectAttackers(actions)) send(p, a);
      let fin = controller.getLegalActions(p).find(a => a.type === "finish_attackers");
      while (!fin) { const f = controller.getLegalActions(p).find(a => a.type === "declare_attacker"); if (!f) throw new Error("stuck attackers"); send(p, f); fin = controller.getLegalActions(p).find(a => a.type === "finish_attackers"); }
      send(p, fin); continue;
    }
    if (!state.priority.open && state.turn.phase === "declare_blockers") {
      for (const b of s.selectBlockers(actions)) send(p, b);
      let fin = controller.getLegalActions(p).find(a => a.type === "finish_blockers");
      while (!fin) { const f = controller.getLegalActions(p).find(a => a.type === "declare_blocker"); if (!f) throw new Error("stuck blockers"); send(p, f); fin = controller.getLegalActions(p).find(a => a.type === "finish_blockers"); }
      send(p, fin); continue;
    }
    send(p, s.chooseAction(actions) ?? actions.find(a => a.type === "advance_phase"));
  }
  if (state.status === "in_progress") throw new Error(`no result after ${steps} steps (turn ${state.turn.number}, ${state.turn.phase})`);
  return { winner: state.winnerId, turn: state.turn.number };
}

let errors = 0;
for (const opp of OPPONENTS.filter(o => !process.env.ONLY || process.env.ONLY.split(",").includes(o.id))) for (const hs of ["aggressive", "cautious"]) {
  let ai = 0, human = 0, turns = 0, n = Number(process.argv[2] ?? 100), errs = {};
  for (let seed = 1; seed <= n; seed++) {
    try { const r = play(opp, hs, seed); r.winner === "ai" ? ai++ : human++; turns += r.turn; }
    catch (e) { errors++; errs[e.message] = (errs[e.message] ?? 0) + 1; }
  }
  console.log(`${opp.id.padEnd(18)} (${opp.aiStyle.padEnd(10)}) vs human-${hs.padEnd(10)} opp wins ${String(ai).padStart(2)}  human wins ${String(human).padStart(2)}  avg turns ${(turns / Math.max(1, ai + human)).toFixed(1)}${Object.keys(errs).length ? "  ERRORS " + JSON.stringify(errs) : ""}`);
}
console.log(errors ? `\nTOTAL ERRORS ${errors}` : "\nno engine errors or stalls");
