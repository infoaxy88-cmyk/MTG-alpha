import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";

const cards = [
  { id: "flyer", name: "Alpha Flyer", type: "Creature — Bird", power: "2", toughness: "2", abilities: ["Flying"] },
  { id: "bear", name: "Alpha Bear", type: "Creature — Bear", power: "2", toughness: "2", abilities: [] },
  { id: "trampler", name: "Alpha Trampler", type: "Creature — Beast", power: "5", toughness: "5", abilities: ["Trample"] },
  { id: "first", name: "Alpha Knight", type: "Creature — Knight", power: "2", toughness: "2", abilities: ["First strike"] },
  { id: "vigilant", name: "Alpha Angel", type: "Creature — Angel", power: "3", toughness: "3", abilities: ["Flying", "Vigilance"] },
  { id: "defender", name: "Alpha Wall", type: "Creature — Wall", power: "0", toughness: "4", abilities: ["Defender"] },
  { id: "LEA-043", name: "White Knight", type: "Creature — Human Knight", power: "2", toughness: "2", color: ["W"], abilities: ["Protection", "First strike"] },
  { id: "black-source", name: "Black Creature", type: "Creature — Horror", power: "2", toughness: "2", color: ["B"], abilities: [] }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db });
  return { state, zones, controller };
}
function combat(controller, attackerId, blockerId = null) {
  controller.dispatch("p1", { type: "declare_attacker", instanceId: attackerId });
  controller.dispatch("p1", { type: "finish_attackers" });
  controller.dispatch("p2", { type: "pass_priority" });
  controller.dispatch("p1", { type: "pass_priority" });
  if (blockerId) controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: attackerId, blockerInstanceId: blockerId });
  controller.dispatch("p2", { type: "finish_blockers" });
  controller.dispatch("p1", { type: "pass_priority" });
  return controller.dispatch("p2", { type: "pass_priority" });
}

describe("Abilità di combattimento Alpha implementate", () => {
  it("non permette a una creatura senza volare di bloccare una creatura volante", () => {
    const { state, zones, controller } = setup();
    const flyer = zones.createInstance("flyer", "p1", "battlefield"); flyer.enteredBattlefieldTurn = 0;
    const bear = zones.createInstance("bear", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: flyer.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    expect(controller.getLegalActions("p2").some(a => a.type === "declare_blocker" && a.blockerInstanceId === bear.instanceId)).toBe(false);
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
  });

  it("assegna il danno in eccesso al giocatore con travolgere", () => {
    const { state, zones, controller } = setup();
    const trampler = zones.createInstance("trampler", "p1", "battlefield"); trampler.enteredBattlefieldTurn = 0;
    const bear = zones.createInstance("bear", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    combat(controller, trampler.instanceId, bear.instanceId);
    expect(state.getPlayer("p2").life).toBe(17);
    expect(bear.zone).toBe("graveyard");
  });

  it("risolve il danno da attacco improvviso prima del danno normale", () => {
    const { state, zones, controller } = setup();
    const knight = zones.createInstance("first", "p1", "battlefield"); knight.enteredBattlefieldTurn = 0;
    const bear = zones.createInstance("bear", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    combat(controller, knight.instanceId, bear.instanceId);
    expect(bear.zone).toBe("graveyard");
    expect(knight.zone).toBe("battlefield");
    expect(knight.markedDamage).toBe(0);
  });

  it("non consente a Defender di attaccare", () => {
    const { state, zones, controller } = setup();
    const wall = zones.createInstance("defender", "p1", "battlefield"); wall.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    expect(controller.getLegalActions("p1").some(a => a.type === "declare_attacker" && a.instanceId === wall.instanceId)).toBe(false);
  });

  it("la protezione dal nero impedisce il danno da una fonte nera", () => {
    const { state, zones, controller } = setup();
    const knight = zones.createInstance("LEA-043", "p2", "battlefield");
    const black = zones.createInstance("black-source", "p1", "battlefield"); black.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    combat(controller, black.instanceId, knight.instanceId);
    expect(knight.zone).toBe("battlefield");
    expect(knight.markedDamage).toBe(0);
  });

  it("non tappa una creatura con cautela quando attacca", () => {
    const { state, zones, controller } = setup();
    const angel = zones.createInstance("vigilant", "p1", "battlefield"); angel.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: angel.instanceId });
    expect(angel.tapped).toBe(false);
  });
});
