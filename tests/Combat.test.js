import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "bear", name: "Grizzly Bears", type: "Creature — Bear", power: "2", toughness: "2" },
  { id: "wolf", name: "Gray Wolf", type: "Creature — Wolf", power: "2", toughness: "2" },
  { id: "giant", name: "Hill Giant", type: "Creature — Giant", power: "3", toughness: "3" },
  { id: "ogre", name: "Hill Ogre", type: "Creature — Ogre", power: "4", toughness: "4" }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  return { state, zones, controller };
}

describe("Combattimento base", () => {
  it("dichiara un attaccante, lo tappa e infligge danno al giocatore", () => {
    const { state, zones, controller } = setup();
    const bear = zones.createInstance("bear", "p1", "battlefield");
    bear.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    let result = controller.dispatch("p1", { type: "declare_attacker", instanceId: bear.instanceId });
    expect(result.ok).toBe(true);
    expect(bear.tapped).toBe(true);
    result = controller.dispatch("p1", { type: "finish_attackers" });
    expect(result.ok).toBe(true);
    expect(controller.getLegalActions("p2").map(a => a.type)).toEqual(["pass_priority"]);
    controller.dispatch("p2", { type: "pass_priority" });
    result = controller.dispatch("p1", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(controller.getLegalActions("p2").some(a => a.type === "finish_blockers")).toBe(true);
    result = controller.dispatch("p2", { type: "finish_blockers" });
    expect(result.ok).toBe(true);
    controller.dispatch("p1", { type: "pass_priority" });
    result = controller.dispatch("p2", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(state.getPlayer("p2").life).toBe(18);
  });

  it("risolve simultaneamente il danno tra attaccante e bloccante e distrugge entrambi se letale", () => {
    const { state, zones, controller } = setup();
    const bear = zones.createInstance("bear", "p1", "battlefield");
    const wolf = zones.createInstance("wolf", "p2", "battlefield");
    bear.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: bear.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: bear.instanceId, blockerInstanceId: wolf.instanceId });
    controller.dispatch("p2", { type: "finish_blockers" });
    controller.dispatch("p1", { type: "pass_priority" });
    const result = controller.dispatch("p2", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(bear.zone).toBe("graveyard");
    expect(wolf.zone).toBe("graveyard");
  });


  it("consente a più creature di bloccare lo stesso attaccante e assegna il danno a ciascuna", () => {
    const { state, zones, controller } = setup();
    const ogre = zones.createInstance("ogre", "p1", "battlefield");
    const wolf = zones.createInstance("wolf", "p2", "battlefield");
    const bear = zones.createInstance("bear", "p2", "battlefield");
    ogre.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: ogre.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });

    let actions = controller.getLegalActions("p2");
    expect(actions.some(a => a.type === "declare_blocker" && a.attackerInstanceId === ogre.instanceId && a.blockerInstanceId === wolf.instanceId)).toBe(true);
    controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: ogre.instanceId, blockerInstanceId: wolf.instanceId });
    actions = controller.getLegalActions("p2");
    expect(actions.some(a => a.type === "declare_blocker" && a.attackerInstanceId === ogre.instanceId && a.blockerInstanceId === bear.instanceId)).toBe(true);
    controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: ogre.instanceId, blockerInstanceId: bear.instanceId });
    expect(state.combat.blockers[ogre.instanceId]).toEqual([wolf.instanceId, bear.instanceId]);

    controller.dispatch("p2", { type: "finish_blockers" });
    controller.dispatch("p1", { type: "pass_priority" });
    const result = controller.dispatch("p2", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(ogre.zone).toBe("graveyard");
    expect(wolf.zone).toBe("graveyard");
    expect(bear.zone).toBe("graveyard");
    expect(state.getPlayer("p2").life).toBe(20);
  });

  it("non consente di attaccare con una creatura entrata nello stesso turno", () => {
    const { state, zones, controller } = setup();
    const bear = zones.createInstance("bear", "p1", "battlefield");
    // createInstance lascia enteredBattlefieldTurn a null (= "è qui da sempre"): qui la creatura è appena entrata.
    bear.enteredBattlefieldTurn = state.turn.number;
    state.turn.phase = "declare_attackers";
    expect(controller.getLegalActions("p1").some(a => a.instanceId === bear.instanceId && a.type === "declare_attacker")).toBe(false);
  });

  it("non permette di saltare il combattimento avanzando di fase durante la dichiarazione dei bloccanti", () => {
    const { state, zones, controller } = setup();
    const bear = zones.createInstance("bear", "p1", "battlefield");
    bear.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: bear.instanceId });
    // Con un attaccante dichiarato, anche l'attaccante deve confermare invece di avanzare.
    expect(controller.getLegalActions("p1").some(a => a.type === "advance_phase")).toBe(false);
    expect(controller.dispatch("p1", { type: "advance_phase" }).ok).toBe(false);
    controller.dispatch("p1", { type: "finish_attackers" });
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(state.turn.phase).toBe("declare_blockers");
    const types = controller.getLegalActions("p2").map(a => a.type);
    expect(types).toContain("finish_blockers");
    expect(types).not.toContain("advance_phase");
    const rejected = controller.dispatch("p2", { type: "advance_phase" });
    expect(rejected.ok).toBe(false);
    expect(state.turn.phase).toBe("declare_blockers");
    // Confermando senza bloccare il danno viene inflitto.
    controller.dispatch("p2", { type: "finish_blockers" });
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "pass_priority" });
    expect(state.getPlayer("p2").life).toBe(18);
  });

  it("senza attaccanti dichiarati si può ancora avanzare di fase (nessun attacco)", () => {
    const { state, controller } = setup();
    state.turn.phase = "declare_attackers";
    expect(controller.getLegalActions("p1").some(a => a.type === "advance_phase")).toBe(true);
  });
});
