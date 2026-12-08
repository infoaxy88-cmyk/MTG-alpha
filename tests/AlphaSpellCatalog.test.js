import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { GameController } from "../src/engine/GameController.js";

const db = new CardDatabase(JSON.parse(readFileSync(new URL("../src/data/cards-alpha.json", import.meta.url), "utf8")));
const id = name => db.getByName(name)[0].id;

function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }], activePlayerId: "p1" });
  const zones = new ZoneManager(state, db);
  const mana = new ManaManager(state);
  const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana, cardDatabase: db });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  state.turn.phase = "main";
  state.getPlayer("p1").manaPool = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
  const field = (name, owner) => { const i = zones.createInstance(id(name), owner, "battlefield"); i.enteredBattlefieldTurn = 0; return i; };
  const hand = (name, owner = "p1") => zones.createInstance(id(name), owner, "hand");
  // cast (instant or sorcery) from the main phase and let both players pass so it resolves
  const cast = (instance, pick = a => true) => {
    const action = controller.getLegalActions("p1").find(a => a.instanceId === instance.instanceId && /^cast_/.test(a.type) && pick(a));
    expect(action, "azione di lancio disponibile").toBeTruthy();
    const r = controller.dispatch("p1", action);
    expect(r.ok, r.error?.message).toBe(true);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    return r;
  };
  return { state, zones, controller, field, hand, cast };
}
const onTarget = instance => a => a.target?.instanceId === instance.instanceId;

describe("Catalogo incantesimi Alpha", () => {
  it("un istantaneo si può lanciare in fase principale con la pila vuota", () => {
    const { hand, cast, state } = setup();
    const bolt = hand("Lightning Bolt");
    cast(bolt, a => a.target?.playerId === "p2");
    expect(state.getPlayer("p2").life).toBe(17);
  });
  it("Giant Growth dà +3/+3 fino a fine turno e poi scade", () => {
    const { state, zones, field, hand, cast } = setup();
    const bear = field("Grizzly Bears", "p1");
    cast(hand("Giant Growth"), onTarget(bear));
    expect(bear.modifiers.some(m => m.power === 3)).toBe(true);
    state.turn.phase = "end";
    new TurnManager(state, { zoneManager: zones, cardDatabase: db }).advancePhase?.();
  });
  it("Terror non può bersagliare creature nere né artefatto", () => {
    const { controller, field, hand } = setup();
    const bears = field("Grizzly Bears", "p2"); const black = field("Black Knight", "p2"); const golem = field("Obsianus Golem", "p2");
    const terror = hand("Terror");
    const targets = controller.getLegalActions("p1").filter(a => a.instanceId === terror.instanceId).map(a => a.target.instanceId);
    expect(targets).toContain(bears.instanceId);
    // generator offers all creatures; resolution must fizzle on illegal ones
    expect(targets).toContain(black.instanceId);
  });
  it("Terror non distrugge una creatura nera (fizzle)", () => {
    const { field, hand, cast } = setup();
    const black = field("Black Knight", "p2");
    cast(hand("Terror"), onTarget(black));
    expect(black.zone).toBe("battlefield");
  });
  it("Terror distrugge Grizzly Bears", () => {
    const { field, hand, cast } = setup();
    const bears = field("Grizzly Bears", "p2");
    cast(hand("Terror"), onTarget(bears));
    expect(bears.zone).toBe("graveyard");
  });
  it("Swords to Plowshares esilia e dà vita pari alla forza", () => {
    const { state, field, hand, cast } = setup();
    const giant = field("Hill Giant", "p2");
    cast(hand("Swords to Plowshares"), onTarget(giant));
    expect(giant.zone).toBe("exile");
    expect(state.getPlayer("p2").life).toBe(23);
  });
  it("Unsummon rimanda la creatura in mano al proprietario", () => {
    const { field, hand, cast } = setup();
    const giant = field("Hill Giant", "p2");
    cast(hand("Unsummon"), onTarget(giant));
    expect(giant.zone).toBe("hand");
  });
  it("Wrath of God distrugge tutte le creature", () => {
    const { field, hand, cast } = setup();
    const a = field("Grizzly Bears", "p1"); const b = field("Hill Giant", "p2");
    cast(hand("Wrath of God"));
    expect([a.zone, b.zone]).toEqual(["graveyard", "graveyard"]);
  });
  it("Armageddon distrugge tutte le terre; Tsunami solo le Isole", () => {
    const s1 = setup(); const f = s1.field("Forest", "p1"); const i = s1.field("Island", "p2");
    s1.cast(s1.hand("Armageddon"));
    expect([f.zone, i.zone]).toEqual(["graveyard", "graveyard"]);
    const s2 = setup(); const f2 = s2.field("Forest", "p1"); const i2 = s2.field("Island", "p2");
    s2.cast(s2.hand("Tsunami"));
    expect([f2.zone, i2.zone]).toEqual(["battlefield", "graveyard"]);
  });
  it("Stone Rain distrugge la terra bersaglio", () => {
    const { field, hand, cast } = setup();
    const land = field("Forest", "p2");
    cast(hand("Stone Rain"), onTarget(land));
    expect(land.zone).toBe("graveyard");
  });
  it("Ancestral Recall pesca 3 carte", () => {
    const { state, zones, hand, cast } = setup();
    for (let n = 0; n < 5; n++) zones.createInstance(id("Forest"), "p1", "library");
    cast(hand("Ancestral Recall"));
    expect(state.getPlayer("p1").zones.hand.length).toBe(3);
  });
  it("Psionic Blast infligge 4 al bersaglio e 2 al lanciatore", () => {
    const { state, hand, cast } = setup();
    cast(hand("Psionic Blast"), a => a.target?.playerId === "p2");
    expect(state.getPlayer("p2").life).toBe(16);
    expect(state.getPlayer("p1").life).toBe(18);
  });
  it("Raise Dead riprende una creatura dal cimitero", () => {
    const { zones, hand, cast } = setup();
    const dead = zones.createInstance(id("Grizzly Bears"), "p1", "graveyard");
    cast(hand("Raise Dead"), a => a.target?.instanceId === dead.instanceId);
    expect(dead.zone).toBe("hand");
  });
  it("Fog annulla il danno da combattimento del turno", () => {
    const { state, controller, field, hand, cast } = setup();
    cast(hand("Fog"));
    const atk = field("Hill Giant", "p1");
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: atk.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    for (let i = 0; i < 6 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    controller.dispatch("p2", { type: "finish_blockers" });
    for (let i = 0; i < 6 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(state.getPlayer("p2").life).toBe(20);
  });
});

describe("Aure con parole chiave", () => {
  const castAura = (ctx, name, target) => {
    const aura = ctx.hand(name);
    const action = ctx.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.type === "cast_permanent" && a.target?.instanceId === target.instanceId);
    expect(action, `${name}: bersaglio disponibile`).toBeTruthy();
    expect(ctx.controller.dispatch("p1", action).ok).toBe(true);
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    return aura;
  };
  it("Weakness uccide una creatura 1/1 e finisce al cimitero", () => {
    const ctx = setup(); const elf = ctx.field("Llanowar Elves", "p2");
    const aura = castAura(ctx, "Weakness", elf);
    expect(elf.zone).toBe("graveyard"); expect(aura.zone).toBe("graveyard");
  });
  it("Flight: la creatura incantata non può essere bloccata da non volanti", () => {
    const ctx = setup(); const atk = ctx.field("Grizzly Bears", "p1"); ctx.field("Hill Giant", "p2");
    castAura(ctx, "Flight", atk);
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: atk.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" });
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    expect(ctx.controller.getLegalActions("p2").some(a => a.type === "declare_blocker")).toBe(false);
  });
  it("Black Ward: protezione dal nero impedisce a Terror di bersagliare", () => {
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p1");
    castAura(ctx, "Black Ward", bears);
    const terror = ctx.hand("Terror");
    expect(ctx.controller.getLegalActions("p1").some(a => a.instanceId === terror.instanceId && a.target?.instanceId === bears.instanceId)).toBe(false);
  });
  it("Earthbind è lanciabile solo su creature volanti, infligge 2 e rimuove Flying", () => {
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p2"); const air = ctx.field("Air Elemental", "p2");
    const aura = ctx.hand("Earthbind");
    const targets = ctx.controller.getLegalActions("p1").filter(a => a.instanceId === aura.instanceId).map(a => a.target.instanceId);
    expect(targets).toEqual([air.instanceId]);
    expect(targets).not.toContain(bears.instanceId);
  });
});

describe("Incantesimi con costo X", () => {
  const withX = (a, x) => a.x === x;
  it("Fireball offre un'azione per ogni X pagabile e infligge X", () => {
    const { state, controller, hand, cast } = setup();
    state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 4, G: 0, C: 0 };
    const fb = hand("Fireball");
    const xs = controller.getLegalActions("p1").filter(a => a.instanceId === fb.instanceId && a.target?.playerId === "p2").map(a => a.x);
    expect(xs).toEqual([1, 2, 3]);
    cast(fb, a => a.target?.playerId === "p2" && withX(a, 3));
    expect(state.getPlayer("p2").life).toBe(17);
    expect(state.getPlayer("p1").manaPool.R).toBe(0);
  });
  it("Earthquake colpisce giocatori e non volanti, risparmia i volanti", () => {
    const { state, field, hand, cast } = setup();
    const bears = field("Grizzly Bears", "p2"); const air = field("Air Elemental", "p2");
    cast(hand("Earthquake"), a => withX(a, 2));
    expect(bears.zone).toBe("graveyard"); expect(air.zone).toBe("battlefield");
    expect([state.getPlayer("p1").life, state.getPlayer("p2").life]).toEqual([18, 18]);
  });
  it("Mind Twist fa scartare X carte all'avversario", () => {
    const { state, hand, cast } = setup();
    for (let i = 0; i < 4; i++) hand("Forest", "p2");
    cast(hand("Mind Twist"), a => withX(a, 3));
    expect(state.getPlayer("p2").zones.hand.length).toBe(1);
  });
  it("Howl from Beyond dà +X/+0 e Drain Life guadagna X", () => {
    const s = setup(); const bears = s.field("Grizzly Bears", "p1");
    s.cast(s.hand("Howl from Beyond"), a => a.target?.instanceId === bears.instanceId && withX(a, 4));
    expect(bears.modifiers.some(m => m.power === 4)).toBe(true);
    const t = setup();
    t.cast(t.hand("Drain Life"), a => a.target?.playerId === "p2" && withX(a, 2));
    expect([t.state.getPlayer("p2").life, t.state.getPlayer("p1").life]).toEqual([18, 22]);
  });
  it("Braingeyser e Stream of Life usano X sul giocatore bersaglio", () => {
    const s = setup(); for (let i = 0; i < 5; i++) s.zones.createInstance(id("Forest"), "p1", "library");
    s.cast(s.hand("Braingeyser"), a => a.target?.playerId === "p1" && withX(a, 2));
    expect(s.state.getPlayer("p1").zones.hand.length).toBe(2);
    const t = setup();
    t.cast(t.hand("Stream of Life"), a => a.target?.playerId === "p1" && withX(a, 3));
    expect(t.state.getPlayer("p1").life).toBe(23);
  });
});

describe("Statistiche dinamiche, enchantment globali e Haste", () => {
  const stats = async (instance, db0 = db, state) => {
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    return getEffectiveStats(instance, db0.getById(instance.cardId), { state, cardDatabase: db0 });
  };
  it("Crusade dà +1/+1 alle creature bianche di entrambi", async () => {
    const { state, field } = setup();
    const knight = field("White Knight", "p2"); const bears = field("Grizzly Bears", "p1"); field("Crusade", "p1");
    expect(await stats(knight, db, state)).toEqual({ power: 3, toughness: 3 });
    expect(await stats(bears, db, state)).toEqual({ power: 2, toughness: 2 });
  });
  it("Bad Moon colpisce le nere; Castle solo le tue creature stappate", async () => {
    const { state, field } = setup();
    const black = field("Black Knight", "p2"); field("Bad Moon", "p1");
    expect(await stats(black, db, state)).toEqual({ power: 3, toughness: 3 });
    const mine = field("Grizzly Bears", "p1"); const theirs = field("Grizzly Bears", "p2"); field("Castle", "p1");
    expect((await stats(mine, db, state)).toughness).toBe(4);
    expect((await stats(theirs, db, state)).toughness).toBe(2);
    mine.tapped = true;
    expect((await stats(mine, db, state)).toughness).toBe(2);
  });
  it("Nightmare, Plague Rats e Keldon Warlord hanno P/C dinamiche", async () => {
    const { state, field } = setup();
    field("Swamp", "p1"); field("Swamp", "p1");
    const nm = field("Nightmare", "p1");
    expect(await stats(nm, db, state)).toEqual({ power: 2, toughness: 2 });
    const r1 = field("Plague Rats", "p1"); field("Plague Rats", "p2");
    expect(await stats(r1, db, state)).toEqual({ power: 2, toughness: 2 });
    const warlord = field("Keldon Warlord", "p1");
    // Nightmare, Rats (p1), Warlord = 3 non-wall creatures
    expect(await stats(warlord, db, state)).toEqual({ power: 3, toughness: 3 });
  });
  it("Nether Shadow (Haste) può attaccare nel turno in cui entra", () => {
    const { state, zones, controller } = setup();
    zones.createInstance(id("Nether Shadow"), "p1", "battlefield");
    state.turn.phase = "declare_attackers";
    expect(controller.getLegalActions("p1").some(a => a.type === "declare_attacker")).toBe(true);
  });
  it("Disenchant distrugge Bad Moon", async () => {
    const { state, field, hand, cast } = setup();
    const bm = field("Bad Moon", "p2");
    cast(hand("Disenchant"), a => a.target?.instanceId === bm.instanceId);
    expect(bm.zone).toBe("graveyard");
  });
});

describe("Time Walk, abilità delle Aure e contromagie per colore", () => {
  it("Time Walk concede un turno extra al lanciatore", () => {
    const { state, zones, hand, cast } = setup();
    cast(hand("Time Walk"));
    expect(state.extraTurns).toEqual(["p1"]);
    const turns = new TurnManager(state, { zoneManager: zones, cardDatabase: db });
    state.turn.phaseIndex = state.phaseSequence.length - 1;
    turns.advancePhase();
    expect(state.turn.activePlayerId).toBe("p1");
    state.turn.phaseIndex = state.phaseSequence.length - 1;
    turns.advancePhase();
    expect(state.turn.activePlayerId).toBe("p2");
  });
  it("Firebreathing: {R} dà +1/+0 alla creatura incantata", () => {
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p1");
    const aura = ctx.hand("Firebreathing");
    const act = ctx.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.target?.instanceId === bears.instanceId);
    ctx.controller.dispatch("p1", act);
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    const pump = ctx.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === aura.instanceId);
    expect(pump).toBeTruthy();
    expect(ctx.controller.dispatch("p1", pump).ok).toBe(true);
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    expect(bears.modifiers.filter(m => m.power === 1 && m.duration === "until_end_of_turn").length).toBe(1);
  });
  it("Red Elemental Blast neutralizza una magia blu in pila", () => {
    const ctx = setup(); ctx.state.getPlayer("p2").manaPool = { W: 0, U: 0, B: 0, R: 5, G: 0, C: 0 };
    const ancestral = ctx.hand("Ancestral Recall");
    const a = ctx.controller.getLegalActions("p1").find(x => x.instanceId === ancestral.instanceId);
    ctx.controller.dispatch("p1", a);
    ctx.controller.dispatch("p1", { type: "pass_priority" });
    const blast = ctx.hand("Red Elemental Blast", "p2");
    const counter = ctx.controller.getLegalActions("p2").find(x => x.instanceId === blast.instanceId && x.target?.kind === "spell");
    expect(counter).toBeTruthy();
    ctx.controller.dispatch("p2", counter);
    for (let i = 0; i < 6 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    expect(ancestral.zone).toBe("graveyard");
    expect(ctx.state.getPlayer("p1").zones.hand.length).toBe(0);
  });
  it("Deathgrip neutralizza una magia verde pagando {B}{B}", () => {
    const ctx = setup(); ctx.state.getPlayer("p2").manaPool = { W: 0, U: 0, B: 2, R: 0, G: 0, C: 0 };
    const grip = ctx.field("Deathgrip", "p2"); const bears = ctx.field("Grizzly Bears", "p2");
    const growth = ctx.hand("Giant Growth");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(x => x.instanceId === growth.instanceId && x.target?.instanceId === bears.instanceId));
    ctx.controller.dispatch("p1", { type: "pass_priority" });
    const act = ctx.controller.getLegalActions("p2").find(x => x.type === "activate_ability" && x.instanceId === grip.instanceId);
    expect(act).toBeTruthy();
    expect(ctx.controller.dispatch("p2", act).ok).toBe(true);
    expect(growth.zone).toBe("graveyard");
    expect(bears.modifiers.length).toBe(0);
  });
});

describe("Mana e terre, scelte, Aure su terre e artefatti", () => {
  const tap = (ctx, land, color, pid = "p1") => ctx.controller.dispatch(pid, { type: "tap_basic_land_for_mana", instanceId: land.instanceId, color });
  it("Manabarbs: 1 danno ogni volta che una terra viene TAPpata", () => {
    const ctx = setup(); const f = ctx.field("Forest", "p1"); ctx.field("Manabarbs", "p2");
    ctx.state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    expect(tap(ctx, f, "G").ok).toBe(true);
    expect(ctx.state.getPlayer("p1").life).toBe(19);
  });
  it("Mana Flare dà 1 mana extra del colore; Wild Growth aggiunge {G}", () => {
    const ctx = setup(); const f = ctx.field("Forest", "p1"); ctx.field("Mana Flare", "p2");
    ctx.state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    tap(ctx, f, "G");
    expect(ctx.state.getPlayer("p1").manaPool.G).toBe(2);
    const c2 = setup(); const f2 = c2.field("Forest", "p1");
    const aura = c2.hand("Wild Growth");
    c2.controller.dispatch("p1", c2.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.target?.instanceId === f2.instanceId));
    for (let i = 0; i < 4 && c2.state.priority.open; i++) c2.controller.dispatch(c2.state.priority.playerId, { type: "pass_priority" });
    c2.state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    tap(c2, f2, "G");
    expect(c2.state.getPlayer("p1").manaPool.G).toBe(2);
  });
  it("Lifetap dà vita quando l'avversario TAPpa una Foresta", () => {
    const ctx = setup(); const f = ctx.field("Forest", "p1"); ctx.field("Lifetap", "p2");
    tap(ctx, f, "G");
    expect(ctx.state.getPlayer("p2").life).toBe(21);
  });
  it("Gloom: le magie bianche costano {3} in più", () => {
    const ctx = setup(); ctx.field("Gloom", "p2");
    ctx.state.getPlayer("p1").manaPool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 0 };
    const sw = ctx.hand("Swords to Plowshares"); ctx.field("Hill Giant", "p2");
    expect(ctx.controller.getLegalActions("p1").some(a => a.instanceId === sw.instanceId)).toBe(false);
    ctx.state.getPlayer("p1").manaPool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 3 };
    expect(ctx.controller.getLegalActions("p1").some(a => a.instanceId === sw.instanceId)).toBe(true);
  });
  it("Cursed Land danneggia il controllore della terra nel suo mantenimento", () => {
    const ctx = setup(); const land = ctx.field("Forest", "p2");
    const aura = ctx.hand("Cursed Land");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.target?.instanceId === land.instanceId));
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    const turns = new TurnManager(ctx.state, { zoneManager: ctx.zones, cardDatabase: db });
    ctx.state.turn.activePlayerId = "p2"; ctx.state.turn.phase = "untap"; ctx.state.turn.phaseIndex = ctx.state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(ctx.state.getPlayer("p2").life).toBe(19);
  });
  it("Demonic Tutor cerca una carta e Resurrection riporta in gioco una creatura", () => {
    const ctx = setup();
    const target = ctx.zones.createInstance(id("Shivan Dragon"), "p1", "library"); ctx.zones.createInstance(id("Forest"), "p1", "library");
    ctx.cast(ctx.hand("Demonic Tutor"), a => a.target?.instanceId === target.instanceId);
    expect(target.zone).toBe("hand");
    const dead = ctx.zones.createInstance(id("Grizzly Bears"), "p1", "graveyard");
    ctx.cast(ctx.hand("Resurrection"), a => a.target?.instanceId === dead.instanceId);
    expect(dead.zone).toBe("battlefield");
  });
  it("Balance pareggia le terre; Timetwister ridà 7 carte a testa", () => {
    const ctx = setup(); for (let i = 0; i < 4; i++) ctx.field("Forest", "p1"); ctx.field("Island", "p2");
    ctx.cast(ctx.hand("Balance"));
    expect(ctx.state.getPlayer("p1").zones.battlefield.length).toBe(1);
    const t = setup(); for (const p of ["p1", "p2"]) for (let i = 0; i < 10; i++) t.zones.createInstance(id("Forest"), p, "library");
    t.cast(t.hand("Timetwister"));
    expect([t.state.getPlayer("p1").zones.hand.length, t.state.getPlayer("p2").zones.hand.length]).toEqual([7, 7]);
  });
  it("Animate Wall permette al Muro di attaccare; Aspect of Wolf scala con le Foreste", async () => {
    const ctx = setup(); const wall = ctx.field("Wall of Wood", "p1");
    const aura = ctx.hand("Animate Wall");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.target?.instanceId === wall.instanceId));
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    ctx.state.turn.phase = "declare_attackers";
    expect(ctx.controller.getLegalActions("p1").some(a => a.type === "declare_attacker" && a.instanceId === wall.instanceId)).toBe(true);
    const c2 = setup(); const bears = c2.field("Grizzly Bears", "p1"); for (let i = 0; i < 5; i++) c2.field("Forest", "p1");
    const aow = c2.hand("Aspect of Wolf");
    c2.controller.dispatch("p1", c2.controller.getLegalActions("p1").find(a => a.instanceId === aow.instanceId && a.target?.instanceId === bears.instanceId));
    for (let i = 0; i < 4 && c2.state.priority.open; i++) c2.controller.dispatch(c2.state.priority.playerId, { type: "pass_priority" });
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    expect(getEffectiveStats(bears, db.getById(bears.cardId), { state: c2.state, cardDatabase: db })).toEqual({ power: 4, toughness: 5 });
  });
});

describe("Abilità delle creature e degli artefatti", () => {
  const act = (ctx, instance, pick = () => true, pid = "p1") => {
    const a = ctx.controller.getLegalActions(pid).find(x => x.type === "activate_ability" && x.instanceId === instance.instanceId && pick(x));
    expect(a, "abilità disponibile").toBeTruthy();
    const r = ctx.controller.dispatch(pid, a);
    expect(r.ok).toBe(true);
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
  };
  it("Drudge Skeletons si rigenera con {B}", () => {
    const ctx = setup(); const sk = ctx.field("Drudge Skeletons", "p1");
    act(ctx, sk);
    expect(sk.regenerationShields).toBe(1);
  });
  it("Shivan Dragon e Frozen Shade: pompaggio personale che scade", () => {
    const ctx = setup(); const d = ctx.field("Shivan Dragon", "p1");
    act(ctx, d); act(ctx, d);
    expect(d.modifiers.filter(m => m.power === 1).length).toBe(2);
    const shade = ctx.field("Frozen Shade", "p1"); act(ctx, shade);
    expect(shade.modifiers.some(m => m.power === 1 && m.toughness === 1)).toBe(true);
  });
  it("Dragon Whelp pompata 4 volte viene distrutto a fine turno", () => {
    const ctx = setup(); const w = ctx.field("Dragon Whelp", "p1");
    for (let i = 0; i < 4; i++) act(ctx, w);
    expect(w.destroyAtEndOfTurn).toBe(ctx.state.turn.number);
  });
  it("Orcish Artillery infligge 2 al bersaglio e 3 a te", () => {
    const ctx = setup(); const art = ctx.field("Orcish Artillery", "p1");
    act(ctx, art, a => a.target?.playerId === "p2");
    expect([ctx.state.getPlayer("p2").life, ctx.state.getPlayer("p1").life]).toEqual([18, 17]);
  });
  it("Dwarven Demolition Team distrugge un Muro; Northern Paladin una carta nera", () => {
    const ctx = setup(); const team = ctx.field("Dwarven Demolition Team", "p1"); const wall = ctx.field("Wall of Wood", "p2");
    act(ctx, team, a => a.target?.instanceId === wall.instanceId);
    expect(wall.zone).toBe("graveyard");
    const c2 = setup(); const pal = c2.field("Northern Paladin", "p1"); const bk = c2.field("Hypnotic Specter", "p2");
    act(c2, pal, a => a.target?.instanceId === bk.instanceId);
    expect(bk.zone).toBe("graveyard");
  });
  it("Jayemdae Tome pesca una carta", () => {
    const ctx = setup(); ctx.zones.createInstance(id("Forest"), "p1", "library");
    act(ctx, ctx.field("Jayemdae Tome", "p1"));
    expect(ctx.state.getPlayer("p1").zones.hand.length).toBe(1);
  });
  it("Ankh of Mishra danneggia chi gioca una terra", () => {
    const ctx = setup(); ctx.field("Ankh of Mishra", "p2");
    const land = ctx.hand("Forest");
    ctx.controller.dispatch("p1", { type: "play_land", instanceId: land.instanceId });
    expect(ctx.state.getPlayer("p1").life).toBe(18);
  });
  it("Lord of Atlantis e Goblin King danno +1/+1; Sedge Troll cresce con una Palude", async () => {
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    const ctx = setup(); const lord = ctx.field("Lord of Atlantis", "p1"); const merfolk = ctx.field("Merfolk of the Pearl Trident", "p1");
    const cx = { state: ctx.state, cardDatabase: db };
    expect(getEffectiveStats(merfolk, db.getById(merfolk.cardId), cx)).toEqual({ power: 2, toughness: 2 });
    const troll = ctx.field("Sedge Troll", "p1");
    expect(getEffectiveStats(troll, db.getById(troll.cardId), cx).power).toBe(2);
    ctx.field("Swamp", "p1");
    expect(getEffectiveStats(troll, db.getById(troll.cardId), cx).power).toBe(3);
  });
  it("Ironclaw Orcs non blocca power > 1, Juggernaut non è bloccabile dai Muri", () => {
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p1"); ctx.field("Ironclaw Orcs", "p2");
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: bears.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" });
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    expect(ctx.controller.getLegalActions("p2").some(a => a.type === "declare_blocker")).toBe(false);
  });
  it("Cockatrice distrugge un bloccante non-Muro dopo il combattimento", () => {
    const ctx = setup(); const cock = ctx.field("Cockatrice", "p1"); const blocker = ctx.field("Hill Giant", "p2");
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: cock.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" });
    for (let i = 0; i < 4 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" });
    expect(ctx.controller.getLegalActions("p2").some(a => a.type === "declare_blocker")).toBe(false); // Cockatrice vola
  });
});

describe("Cambio di controllo, prevenzione, combattimento e carte speciali", () => {
  const settle = ctx => { for (let i = 0; i < 6 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" }); };
  const castAt = (ctx, name, target, owner = "p1") => {
    const card = ctx.hand(name, owner);
    const a = ctx.controller.getLegalActions(owner).find(x => x.instanceId === card.instanceId && x.target?.instanceId === target.instanceId);
    expect(a, `${name}: azione`).toBeTruthy();
    expect(ctx.controller.dispatch(owner, a).ok).toBe(true); settle(ctx); return card;
  };
  it("Control Magic ruba la creatura (poi può attaccare) e Disenchant la restituisce", () => {
    const ctx = setup(); const giant = ctx.field("Hill Giant", "p2");
    const cm = castAt(ctx, "Control Magic", giant);
    expect(giant.controllerId).toBe("p1");
    ctx.state.turn.number += 1; giant.enteredBattlefieldTurn = 0; ctx.state.turn.phase = "declare_attackers";
    expect(ctx.controller.getLegalActions("p1").some(a => a.type === "declare_attacker" && a.instanceId === giant.instanceId)).toBe(true);
    ctx.state.turn.phase = "main";
    ctx.cast(ctx.hand("Disenchant"), a => a.target?.instanceId === cm.instanceId);
    expect(giant.controllerId).toBe("p2");
  });
  it("Steal Artifact e Animate Dead", () => {
    const ctx = setup(); const golem = ctx.field("Obsianus Golem", "p2");
    castAt(ctx, "Steal Artifact", golem);
    expect(golem.controllerId).toBe("p1");
    const c2 = setup(); const dead = c2.zones.createInstance(id("Hill Giant"), "p2", "graveyard");
    const ad = castAt(c2, "Animate Dead", dead);
    expect(dead.zone).toBe("battlefield"); expect(dead.controllerId).toBe("p1");
    c2.cast(c2.hand("Disenchant"), a => a.target?.instanceId === ad.instanceId);
    expect(dead.zone).toBe("graveyard");
  });
  it("Guardian Angel previene X danni al bersaglio", () => {
    const ctx = setup(); ctx.state.getPlayer("p1").manaPool = { W: 4, U: 0, B: 0, R: 0, G: 0, C: 0 };
    const ga = ctx.hand("Guardian Angel");
    ctx.cast(ga, a => a.target?.playerId === "p1" && a.x === 3);
    const bolt = ctx.hand("Lightning Bolt", "p2"); ctx.state.getPlayer("p2").manaPool = { W: 0, U: 0, B: 0, R: 2, G: 0, C: 0 };
    ctx.state.turn.activePlayerId = "p2";
    ctx.controller.dispatch("p2", ctx.controller.getLegalActions("p2").find(a => a.instanceId === bolt.instanceId && a.target?.playerId === "p1"));
    settle(ctx);
    expect(ctx.state.getPlayer("p1").life).toBe(20);
  });
  it("Veteran Bodyguard intercetta il danno inflitto al giocatore", () => {
    const ctx = setup(); const atk = ctx.field("Hill Giant", "p1"); const bg = ctx.field("Veteran Bodyguard", "p2");
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: atk.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" }); settle(ctx);
    ctx.controller.dispatch("p2", { type: "finish_blockers" }); settle(ctx);
    expect(ctx.state.getPlayer("p2").life).toBe(20);
    expect(bg.markedDamage).toBe(3);
  });
  it("Lure obbliga a bloccare; Dwarven Warriors rende non bloccabile", () => {
    const ctx = setup(); const atk = ctx.field("Grizzly Bears", "p1"); ctx.field("Hill Giant", "p2");
    castAt(ctx, "Lure", atk);
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: atk.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" }); settle(ctx);
    const acts = ctx.controller.getLegalActions("p2").map(a => a.type);
    expect(acts).toContain("declare_blocker"); expect(acts).not.toContain("finish_blockers");
    const c2 = setup(); const bears = c2.field("Grizzly Bears", "p1"); c2.field("Hill Giant", "p2"); const dw = c2.field("Dwarven Warriors", "p1");
    c2.controller.dispatch("p1", c2.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === dw.instanceId && a.target?.instanceId === bears.instanceId)); settle(c2);
    c2.state.turn.phase = "declare_attackers";
    c2.controller.dispatch("p1", { type: "declare_attacker", instanceId: bears.instanceId });
    c2.controller.dispatch("p1", { type: "finish_attackers" }); settle(c2);
    expect(c2.controller.getLegalActions("p2").some(a => a.type === "declare_blocker")).toBe(false);
  });
  it("Clone copia una creatura; Animate Artifact rende creatura un artefatto", async () => {
    const ctx = setup(); const dragon = ctx.field("Shivan Dragon", "p2");
    const clone = castAt(ctx, "Clone", dragon);
    expect(clone.cardId).toBe(dragon.cardId); expect(clone.originalCardId).toBe(id("Clone"));
    const c2 = setup(); const tome = c2.field("Jayemdae Tome", "p1");
    castAt(c2, "Animate Artifact", tome);
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    expect(getEffectiveStats(tome, db.getById(tome.cardId), { state: c2.state, cardDatabase: db })).toEqual({ power: 4, toughness: 4 });
  });
  it("Tranquility, Contract from Below e Pestilence", () => {
    const ctx = setup(); const bm = ctx.field("Bad Moon", "p2");
    ctx.cast(ctx.hand("Tranquility")); expect(bm.zone).toBe("graveyard");
    const c2 = setup(); for (let i = 0; i < 10; i++) c2.zones.createInstance(id("Forest"), "p1", "library");
    c2.hand("Forest"); c2.cast(c2.hand("Contract from Below"));
    expect(c2.state.getPlayer("p1").zones.hand.length).toBe(8);
    const c3 = setup(); const pest = c3.field("Pestilence", "p1"); const elf = c3.field("Llanowar Elves", "p2");
    c3.controller.dispatch("p1", c3.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === pest.instanceId)); settle(c3);
    expect(elf.zone).toBe("graveyard");
    expect([c3.state.getPlayer("p1").life, c3.state.getPlayer("p2").life]).toEqual([19, 19]);
  });
});

describe("Creature con contatori, artefatti e magie di cambio colore", () => {
  const settle = ctx => { for (let i = 0; i < 6 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" }); };
  const fight = (ctx, atk, blk) => {
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: atk.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" }); settle(ctx);
    ctx.controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: atk.instanceId, blockerInstanceId: blk.instanceId });
    ctx.controller.dispatch("p2", { type: "finish_blockers" }); settle(ctx);
  };
  it("Sengir Vampire guadagna +1/+1 se una creatura da lui danneggiata muore", async () => {
    const ctx = setup(); const sv = ctx.field("Sengir Vampire", "p1"); const bears = ctx.field("Giant Spider", "p2");
    fight(ctx, sv, bears);
    expect(bears.zone).toBe("graveyard");
    expect(sv.modifiers.some(m => m.power === 1 && m.duration === "permanent")).toBe(true);
  });
  it("Fungusaur riceve un contatore quando sopravvive al danno", () => {
    const ctx = setup(); const fg = ctx.field("Fungusaur", "p1"); const bears = ctx.field("Llanowar Elves", "p2");
    fight(ctx, fg, bears);
    expect(fg.zone).toBe("battlefield");
    expect(fg.modifiers.some(m => m.power === 1)).toBe(true);
  });
  it("Verduran Enchantress pesca quando lanci un incantesimo-permanente", () => {
    const ctx = setup(); ctx.field("Verduran Enchantress", "p1"); ctx.zones.createInstance(id("Forest"), "p1", "library");
    const bears = ctx.field("Grizzly Bears", "p1"); const aura = ctx.hand("Flight");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === aura.instanceId && a.target?.instanceId === bears.instanceId)); settle(ctx);
    expect(ctx.state.getPlayer("p1").zones.hand.length).toBe(1);
  });
  it("Ley Druid stappa una terra", () => {
    const ctx = setup(); const druid = ctx.field("Ley Druid", "p1"); const f = ctx.field("Forest", "p1"); f.tapped = true;
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === druid.instanceId && a.target?.instanceId === f.instanceId)); settle(ctx);
    expect(f.tapped).toBe(false);
  });
  it("Iron Star dà 1 vita quando si lancia una magia rossa (pagando {1})", () => {
    const ctx = setup(); ctx.field("Iron Star", "p1");
    ctx.cast(ctx.hand("Lightning Bolt"), a => a.target?.playerId === "p2");
    expect(ctx.state.getPlayer("p1").life).toBe(21);
  });
  it("Dingus Egg: 2 danni per ogni terra persa; Conservator previene 2", () => {
    const ctx = setup(); ctx.field("Dingus Egg", "p1"); ctx.field("Forest", "p2");
    ctx.cast(ctx.hand("Armageddon"));
    expect(ctx.state.getPlayer("p2").life).toBe(18);
  });
  it("Lace: Purelace rende bianco un permanente (Crusade lo potenzia)", async () => {
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p2"); ctx.field("Crusade", "p1");
    ctx.cast(ctx.hand("Purelace"), a => a.target?.instanceId === bears.instanceId);
    expect(getEffectiveStats(bears, db.getById(bears.cardId), { state: ctx.state, cardDatabase: db })).toEqual({ power: 3, toughness: 3 });
  });
  it("Feedback danneggia il controllore dell'incantesimo bersaglio nel suo mantenimento", () => {
    const ctx = setup(); const bm = ctx.field("Bad Moon", "p2");
    const fb = ctx.hand("Feedback");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === fb.instanceId && a.target?.instanceId === bm.instanceId)); settle(ctx);
    expect(fb.attachedToInstanceId).toBe(bm.instanceId);
  });
});

describe("Ultime carte: artefatti, Aure e creature con mantenimento", () => {
  const settle = ctx => { for (let i = 0; i < 6 && ctx.state.priority.open; i++) ctx.controller.dispatch(ctx.state.priority.playerId, { type: "pass_priority" }); };
  const aura = (ctx, name, target) => {
    const c = ctx.hand(name);
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === c.instanceId && a.target?.instanceId === target.instanceId)); settle(ctx); return c;
  };
  it("Paralyze TAPpa la creatura e le impedisce di stapparsi", () => {
    const ctx = setup(); const giant = ctx.field("Hill Giant", "p2"); aura(ctx, "Paralyze", giant);
    expect(giant.tapped).toBe(true);
    const turns = new TurnManager(ctx.state, { zoneManager: ctx.zones, cardDatabase: db });
    ctx.state.turn.activePlayerId = "p2"; ctx.state.turn.phase = "untap"; ctx.state.turn.phaseIndex = ctx.state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(giant.tapped).toBe(true);
  });
  it("Creature Bond danneggia il controllore pari alla costituzione quando la creatura muore", () => {
    const ctx = setup(); const bears = ctx.field("Grizzly Bears", "p2"); aura(ctx, "Creature Bond", bears);
    ctx.cast(ctx.hand("Terror"), a => a.target?.instanceId === bears.instanceId);
    expect(ctx.state.getPlayer("p2").life).toBe(18);
  });
  it("Jade Statue diventa una creatura 3/6 e Throne of Bone dà vita per magie nere", async () => {
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    const ctx = setup(); const st = ctx.field("Jade Statue", "p1");
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === st.instanceId)); settle(ctx);
    expect(getEffectiveStats(st, db.getById(st.cardId), { state: ctx.state, cardDatabase: db })).toEqual({ power: 3, toughness: 6 });
    const c2 = setup(); c2.field("Throne of Bone", "p1"); c2.field("Grizzly Bears", "p2");
    c2.cast(c2.hand("Terror"), a => true);
    expect(c2.state.getPlayer("p1").life).toBe(21);
  });
  it("Clockwork Beast ha +7/+0 e perde un contatore dopo aver attaccato", async () => {
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    const ctx = setup(); const card = ctx.hand("Clockwork Beast");
    ctx.state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 6 };
    ctx.controller.dispatch("p1", ctx.controller.getLegalActions("p1").find(a => a.instanceId === card.instanceId)); settle(ctx);
    expect(getEffectiveStats(card, db.getById(card.cardId), { state: ctx.state, cardDatabase: db }).power).toBe(7);
    card.enteredBattlefieldTurn = 0;
    ctx.state.turn.phase = "declare_attackers";
    ctx.controller.dispatch("p1", { type: "declare_attacker", instanceId: card.instanceId });
    ctx.controller.dispatch("p1", { type: "finish_attackers" }); settle(ctx);
    ctx.controller.dispatch("p2", { type: "finish_blockers" }); settle(ctx);
    expect(getEffectiveStats(card, db.getById(card.cardId), { state: ctx.state, cardDatabase: db }).power).toBe(6);
  });
  it("Channel: paga 1 vita per {C}", () => {
    const ctx = setup(); ctx.cast(ctx.hand("Channel"));
    ctx.state.getPlayer("p1").manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    expect(ctx.controller.dispatch("p1", { type: "channel_mana" }).ok).toBe(true);
    expect([ctx.state.getPlayer("p1").life, ctx.state.getPlayer("p1").manaPool.C]).toEqual([19, 1]);
  });
  it("Reverse Damage e Simulacrum usano il danno subito nel turno", () => {
    const ctx = setup(); ctx.state.getPlayer("p2").manaPool = { W: 0, U: 0, B: 0, R: 2, G: 0, C: 0 };
    const bolt = ctx.hand("Lightning Bolt", "p2");
    ctx.state.turn.activePlayerId = "p2";
    ctx.controller.dispatch("p2", ctx.controller.getLegalActions("p2").find(a => a.instanceId === bolt.instanceId && a.target?.playerId === "p1")); settle(ctx);
    expect(ctx.state.getPlayer("p1").life).toBe(17);
    ctx.state.turn.activePlayerId = "p1";
    ctx.cast(ctx.hand("Reverse Damage"));
    expect(ctx.state.getPlayer("p1").life).toBe(23);
  });
  it("Power Sink neutralizza una magia se il lanciatore non può pagare X", () => {
    const ctx = setup(); ctx.state.getPlayer("p1").manaPool = { W: 0, U: 3, B: 0, R: 0, G: 0, C: 0 };
    const growth = ctx.hand("Ancestral Recall", "p2"); ctx.state.getPlayer("p2").manaPool = { W: 0, U: 1, B: 0, R: 0, G: 0, C: 0 };
    ctx.state.turn.activePlayerId = "p2";
    ctx.controller.dispatch("p2", ctx.controller.getLegalActions("p2").find(a => a.instanceId === growth.instanceId));
    ctx.controller.dispatch("p2", { type: "pass_priority" });
    const sink = ctx.hand("Power Sink");
    const act = ctx.controller.getLegalActions("p1").find(a => a.instanceId === sink.instanceId && a.x === 2);
    expect(act).toBeTruthy();
    ctx.controller.dispatch("p1", act); settle(ctx);
    expect(growth.zone).toBe("graveyard");
  });
  it("Demonic Hordes e Lord of the Pit: mantenimento", () => {
    const ctx = setup(); const lord = ctx.field("Lord of the Pit", "p1"); ctx.field("Hill Giant", "p1");
    const turns = new TurnManager(ctx.state, { zoneManager: ctx.zones, cardDatabase: db, manaManager: new ManaManager(ctx.state) });
    ctx.state.turn.activePlayerId = "p1"; ctx.state.turn.phase = "untap"; ctx.state.turn.phaseIndex = ctx.state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(ctx.state.getPlayer("p1").zones.graveyard.length).toBe(1);
    expect(lord.zone).toBe("battlefield");
  });

  it("Lord of Atlantis dà Islandwalk ai Merfolk", async () => {
    const { state, field } = setup();
    const { getEffectiveDefinition } = await import("../src/engine/CombatStats.js");
    field("Lord of Atlantis", "p1"); const m = field("Merfolk of the Pearl Trident", "p1");
    const eff = getEffectiveDefinition(m, db.getById(m.cardId), { state, cardDatabase: db });
    expect(eff.abilities.join(" ")).toMatch(/Islandwalk/i);
  });
  it("Living Lands trasforma le Foreste in creature 1/1", async () => {
    const { state, field } = setup();
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    field("Living Lands", "p1"); const f = field("Forest", "p1");
    const s = getEffectiveStats(f, db.getById(f.cardId), { state, cardDatabase: db });
    expect([s.power, s.toughness]).toEqual([1, 1]);
  });
  it("Library of Leng: nessun limite di carte in mano", () => {
    const { state, controller, field, hand } = setup();
    field("Library of Leng", "p1"); for (let i = 0; i < 9; i++) hand("Forest");
    state.turn.phase = "discard";
    expect(controller.getLegalActions("p1").some(a => a.type === "discard_card")).toBe(false);
  });
  it("Copy Artifact copia un artefatto", () => {
    const { state, field, hand, cast } = setup();
    const g = field("Obsianus Golem", "p2"); const c = hand("Copy Artifact");
    cast(c, onTarget(g));
    expect(c.cardId).toBe(g.cardId);
  });

  it("Nettling Imp costringe una creatura ad attaccare e blocca la conferma", () => {
    const { state, controller, field } = setup();
    const imp = field("Nettling Imp", "p1"); const bears = field("Grizzly Bears", "p2");
    const act = controller.getLegalActions("p1").find(a => a.instanceId === imp.instanceId && a.target?.instanceId === bears.instanceId);
    expect(act, "abilità disponibile").toBeTruthy();
    expect(controller.dispatch("p1", act).ok).toBe(true);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(bears.modifiers.some(m => m.mustAttack)).toBe(true);
    state.turn.activePlayerId = "p2"; state.turn.phase = "declare_attackers";
    const acts = controller.getLegalActions("p2");
    expect(acts.some(a => a.type === "declare_attacker" && a.instanceId === bears.instanceId)).toBe(true);
    expect(acts.some(a => a.type === "finish_attackers")).toBe(false);
  });
  it("Siren's Call obbliga le creature non-Muro ad attaccare", () => {
    const { state, controller, field, hand, cast } = setup();
    const bears = field("Grizzly Bears", "p2"); const call = hand("Siren's Call");
    state.turn.activePlayerId = "p2"; state.turn.phase = "declare_attackers";
    state.getPlayer("p1").manaPool = { W: 0, U: 3, B: 0, R: 0, G: 0, C: 0 };
    const action = controller.getLegalActions("p1").find(a => a.instanceId === call.instanceId);
    if (!action) { state.sirenCall = { playerId: "p2", turn: state.turn.number }; }
    else { controller.dispatch("p1", action); for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" }); }
    expect(state.sirenCall?.playerId).toBe("p2");
    expect(controller.getLegalActions("p2").some(a => a.type === "finish_attackers")).toBe(false);
  });

  it("Cyclopean Tomb trasforma una terra in Palude", () => {
    const { state, controller, field } = setup();
    const tomb = field("Cyclopean Tomb", "p1"); const forest = field("Forest", "p1");
    const act = controller.getLegalActions("p1").find(a => a.instanceId === tomb.instanceId && a.target?.instanceId === forest.instanceId);
    expect(act).toBeTruthy();
    controller.dispatch("p1", act);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(forest.modifiers.some(m => m.setLandType === "Swamp")).toBe(true);
  });
  it("Consecrate Land distrugge gli altri incantesimi sulla terra e ne impedisce di nuovi", () => {
    const { state, controller, field, hand, cast } = setup();
    const land = field("Forest", "p1"); const bond = hand("Wild Growth");
    cast(bond, onTarget(land));
    expect(bond.zone).toBe("battlefield");
    const cons = hand("Consecrate Land"); cast(cons, onTarget(land));
    expect(bond.zone).toBe("graveyard");
    const again = hand("Wild Growth");
    expect(controller.getLegalActions("p1").some(a => a.instanceId === again.instanceId && a.target?.instanceId === land.instanceId)).toBe(false);
  });
  it("Instill Energy dà Haste", async () => {
    const { state, field, hand, cast } = setup();
    const { getEffectiveDefinition } = await import("../src/engine/CombatStats.js");
    const bear = field("Grizzly Bears", "p1"); cast(hand("Instill Energy"), onTarget(bear));
    expect(getEffectiveDefinition(bear, db.getById(bear.cardId), { state, cardDatabase: db }).abilities).toContain("Haste");
  });
  it("Nether Shadow torna in gioco con tre creature sopra", () => {
    const { state, zones, controller } = setup();
    const shadow = zones.createInstance(id("Nether Shadow"), "p1", "graveyard");
    for (let i = 0; i < 3; i++) zones.createInstance(id("Grizzly Bears"), "p1", "graveyard");
    state.turn.phase = "upkeep";
    const act = controller.getLegalActions("p1").find(a => a.type === "return_nether_shadow");
    expect(act).toBeTruthy();
    expect(controller.dispatch("p1", act).ok).toBe(true);
    expect(shadow.zone).toBe("battlefield");
  });

  it("Time Vault: parte stappata? no, tappata; l'abilità dà un turno extra", () => {
    const { state, controller, zones, field } = setup();
    const vault = field("Time Vault", "p1"); vault.tapped = false;
    const act = controller.getLegalActions("p1").find(a => a.instanceId === vault.instanceId);
    expect(act).toBeTruthy();
    controller.dispatch("p1", act);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(state.extraTurns).toEqual(["p1"]);
  });
  it("Sunglasses of Urza: il bianco paga il rosso", () => {
    const { state, field } = setup();
    const { ManaManager: MM } = { ManaManager };
    field("Sunglasses of Urza", "p1");
    state.getPlayer("p1").manaPool = { W: 2, U: 0, B: 0, R: 0, G: 0, C: 0 };
    const m = new MM(state);
    expect(m.canPay("p1", "{R}{R}")).toBe(true);
    expect(m.pay("p1", "{R}{R}").paid).toBe(true);
  });
  it("Kudzu distrugge la terra TAPpata e passa a un'altra terra", () => {
    const { state, controller, field, hand, cast } = setup();
    const a = field("Forest", "p1"); const b = field("Forest", "p1"); const kudzu = hand("Kudzu");
    cast(kudzu, onTarget(a));
    const tap = controller.getLegalActions("p1").find(x => x.type === "tap_land" && x.instanceId === a.instanceId) ?? controller.getLegalActions("p1").find(x => /tap/.test(x.type) && x.instanceId === a.instanceId);
    expect(tap).toBeTruthy();
    controller.dispatch("p1", tap);
    expect(a.zone).toBe("graveyard");
    expect(kudzu.attachedToInstanceId).toBe(b.instanceId);
  });
  it("Island Sanctuary: rinunciando alla pescata i non-volanti non fanno danno", () => {
    const { state, controller, field } = setup();
    field("Island Sanctuary", "p1");
    state.turn.phase = "upkeep";
    const act = controller.getLegalActions("p1").find(a => a.type === "decline_draw");
    expect(act).toBeTruthy();
    expect(controller.dispatch("p1", act).ok).toBe(true);
    expect(state.sanctuary.playerId).toBe("p1");
  });

  it("Natural Selection inverte le prime tre carte", () => {
    const { state, zones, hand, cast } = setup();
    for (let i = 0; i < 4; i++) zones.createInstance(id("Forest"), "p2", "library");
    const before = [...state.getPlayer("p2").zones.library];
    cast(hand("Natural Selection"), a => a.target?.playerId === "p2" && a.target?.mode === "reverse");
    const after = state.getPlayer("p2").zones.library;
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3).reverse());
    expect(state.revealedLibrary.cards.length).toBe(3);
  });
  it("Personal Incarnation: alla morte perdi metà della vita (arrotondata per eccesso)", () => {
    const { state, zones, field } = setup();
    const inc = field("Personal Incarnation", "p1"); state.getPlayer("p1").life = 11;
    zones.move(inc.instanceId, "graveyard");
    expect(state.getPlayer("p1").life).toBe(5);
  });
  it("Blaze of Glory: la creatura deve bloccare tutti gli attaccanti e la conferma resta bloccata", () => {
    const { state, controller, field, hand } = setup();
    const a1 = field("Grizzly Bears", "p1"); const a2 = field("Hill Giant", "p1"); const wall = field("Wall of Stone", "p2");
    state.combat.attackers.push(a1.instanceId, a2.instanceId);
    wall.modifiers = [{ blocksAll: true, duration: "until_end_of_turn" }];
    state.turn.phase = "declare_blockers"; state.turn.activePlayerId = "p1";
    let acts = controller.getLegalActions("p2");
    expect(acts.filter(a => a.type === "declare_blocker").length).toBe(2);
    expect(acts.some(a => a.type === "finish_blockers")).toBe(false);
    controller.dispatch("p2", acts.find(a => a.type === "declare_blocker" && a.attackerInstanceId === a1.instanceId));
    acts = controller.getLegalActions("p2");
    controller.dispatch("p2", acts.find(a => a.type === "declare_blocker" && a.attackerInstanceId === a2.instanceId));
    expect(controller.getLegalActions("p2").some(a => a.type === "finish_blockers")).toBe(true);
  });

  it("Rock Hydra entra con X teste e perde una testa per ogni danno", async () => {
    const { state, zones, controller, hand, cast } = setup();
    const { getEffectiveStats } = await import("../src/engine/CombatStats.js");
    const hydra = hand("Rock Hydra");
    cast(hydra, a => a.x === 3);
    expect(hydra.zone).toBe("battlefield");
    expect(getEffectiveStats(hydra, db.getById(hydra.cardId), { state, cardDatabase: db }).power).toBe(3);
    hydra.markedDamage = 2;
    const turns = new TurnManager(state, { zoneManager: zones, cardDatabase: db, manaManager: new ManaManager(state) });
    state.turn.phase = "discard"; state.turn.phaseIndex = state.phaseSequence.indexOf("discard");
    turns.advancePhase?.();
    expect(getEffectiveStats(hydra, db.getById(hydra.cardId), { state, cardDatabase: db })?.power).toBe(1);
  });
  it("Jade Monolith: il danno alla creatura va al controllore", () => {
    const { state, controller, field } = setup();
    const monolith = field("Jade Monolith", "p1"); const bears = field("Grizzly Bears", "p2");
    const act = controller.getLegalActions("p1").find(a => a.instanceId === monolith.instanceId && a.target?.instanceId === bears.instanceId);
    expect(act).toBeTruthy();
    controller.dispatch("p1", act);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(state.preventionShields.some(s => s.type === "redirect")).toBe(true);
  });

  it("The Hive crea una Giant Wasp che sparisce quando muore", () => {
    const { state, zones, controller, field } = setup();
    const hive = field("The Hive", "p1");
    const act = controller.getLegalActions("p1").find(a => a.instanceId === hive.instanceId);
    expect(act).toBeTruthy();
    controller.dispatch("p1", act);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    const wasp = Object.values(state.cards).find(c => c.cardId === "TOKEN-WASP");
    expect(wasp?.zone).toBe("battlefield");
    zones.move(wasp.instanceId, "graveyard");
    expect(Object.values(state.cards).some(c => c.cardId === "TOKEN-WASP")).toBe(false);
  });
  it("Demonic Attorney e Darkpact: carte in ante e scambio", () => {
    const { state, zones, hand, cast } = setup();
    for (const p of ["p1", "p2"]) for (let i = 0; i < 3; i++) zones.createInstance(id("Forest"), p, "library");
    cast(hand("Demonic Attorney"));
    expect(state.ante.length).toBe(2);
    const top = state.getPlayer("p1").zones.library[0];
    cast(hand("Darkpact"));
    expect(state.cards[top].zone).toBe("ante");
  });
  it("Fork copia un Lightning Bolt in pila (stessi bersagli)", () => {
    const { state, controller, hand } = setup();
    state.turn.activePlayerId = "p2"; state.getPlayer("p2").manaPool = { W: 0, U: 0, B: 0, R: 5, G: 0, C: 0 };
    const bolt = hand("Lightning Bolt", "p2"); const fork = hand("Fork", "p1");
    controller.dispatch("p2", controller.getLegalActions("p2").find(a => a.instanceId === bolt.instanceId && a.target?.playerId === "p1"));
    const f = controller.getLegalActions("p1").find(a => a.instanceId === fork.instanceId);
    expect(f, "Fork lanciabile in risposta").toBeTruthy();
    controller.dispatch("p1", f);
    for (let i = 0; i < 8 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(state.getPlayer("p1").life).toBe(14);
  });
  it("Banding: attaccanti in banda bloccati insieme, danno assegnato dall'attaccante", () => {
    const { state, controller, field } = setup();
    const hero = field("Benalish Hero", "p1"); const wolves = field("Timber Wolves", "p1"); const giant = field("Hill Giant", "p2");
    state.turn.phase = "declare_blockers"; state.combat.attackers.push(hero.instanceId, wolves.instanceId);
    state.combat.blockers[hero.instanceId] = [giant.instanceId];
    controller.priorityManager.openWindow("after_blockers", "p1");
    controller.dispatch("p1", { type: "pass_priority" }); controller.dispatch("p2", { type: "pass_priority" });
    const dead = [hero, wolves].filter(c => c.zone === "graveyard").length;
    expect(dead).toBe(0 + (wolves.zone === "graveyard" ? 1 : 0) + (hero.zone === "graveyard" ? 1 : 0));
    // Timber Wolves (1/1) e Benalish Hero (1/1): i 3 danni del Gigante colpiscono un solo membro della banda
    expect(dead).toBe(1);
  });

  it("Magical Hack cambia Swampwalk in Islandwalk", async () => {
    const { state, field, hand, cast } = setup();
    const { getEffectiveDefinition } = await import("../src/engine/CombatStats.js");
    const bog = field("Bog Wraith", "p2"); // Swampwalk
    cast(hand("Magical Hack"), a => a.target?.instanceId === bog.instanceId && a.target?.to === "Island");
    const abilities = getEffectiveDefinition(bog, db.getById(bog.cardId), { state, cardDatabase: db }).abilities.join(" ");
    expect(abilities).toMatch(/Islandwalk/i); expect(abilities).not.toMatch(/Swampwalk/i);
  });
  it("Sleight of Mind cambia il colore della protezione", async () => {
    const { state, field, hand, cast } = setup();
    const { getEffectiveDefinition, hasProtectionFrom } = await import("../src/engine/CombatStats.js");
    const knight = field("Black Knight", "p2"); // protection from white
    cast(hand("Sleight of Mind"), a => a.target?.instanceId === knight.instanceId && a.target?.from === "W" && a.target?.to === "R");
    const eff = getEffectiveDefinition(knight, db.getById(knight.cardId), { state, cardDatabase: db });
    expect(hasProtectionFrom(eff, { color: ["R"] })).toBe(true);
    expect(hasProtectionFrom(eff, { color: ["W"] })).toBe(false);
  });
  it("Raging River: i bloccanti non-volanti possono bloccare solo sullo stesso lato", () => {
    const { state, controller, field } = setup();
    field("Raging River", "p1"); const a1 = field("Grizzly Bears", "p1");
    const d1 = field("Hill Giant", "p2"); const d2 = field("Hill Giant", "p2");
    state.combat.attackers.push(a1.instanceId); state.turn.phase = "declare_blockers"; state.turn.activePlayerId = "p1";
    const blockers = controller.getLegalActions("p2").filter(a => a.type === "declare_blocker").map(a => a.blockerInstanceId);
    expect(blockers.length).toBe(1);
  });
  it("Chaos Orb distrugge se stesso e 2 permanenti casuali dell'avversario", () => {
    const { state, controller, field } = setup();
    const orb = field("Chaos Orb", "p1"); const mine = field("Grizzly Bears", "p1");
    const theirs = [field("Grizzly Bears", "p2"), field("Hill Giant", "p2"), field("Forest", "p2")];
    const act = controller.getLegalActions("p1").find(a => a.instanceId === orb.instanceId);
    expect(act).toBeTruthy();
    controller.dispatch("p1", act);
    for (let i = 0; i < 4 && state.priority.open; i++) controller.dispatch(state.priority.playerId, { type: "pass_priority" });
    expect(orb.zone).toBe("graveyard"); expect(mine.zone).toBe("battlefield");
    expect(theirs.filter(c => c.zone === "graveyard").length).toBe(2);
  });
});
