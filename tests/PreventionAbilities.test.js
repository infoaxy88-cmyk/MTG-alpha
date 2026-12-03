import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-012", name: "Circle of Protection: Red", type: "Enchantment", color: ["W"], originalText: "{1}: Prevents all damage against you from one red source." },
  { id: "red-attacker", name: "Red Attacker", type: "Creature — Goblin", color: ["R"], power: "2", toughness: "2" },
  { id: "blue-attacker", name: "Blue Attacker", type: "Creature — Merfolk", color: ["U"], power: "2", toughness: "2" }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2", manaPool: { C: 1 } }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  return { state, zones, controller };
}

describe("Circle of Protection Alpha", () => {
  it("consente al difensore di pagare {1} e prevenire il danno dalla fonte scelta", () => {
    const { state, zones, controller } = setup();
    const attacker = zones.createInstance("red-attacker", "p1", "battlefield");
    const circle = zones.createInstance("LEA-012", "p2", "battlefield");
    attacker.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    expect(controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId }).ok).toBe(true);
    expect(controller.dispatch("p1", { type: "finish_attackers" }).ok).toBe(true);
    const action = controller.getLegalActions("p2").find(a => a.type === "activate_prevention" && a.instanceId === circle.instanceId && a.sourceInstanceId === attacker.instanceId);
    expect(action).toBeTruthy();
    expect(controller.dispatch("p2", action).ok).toBe(true);
    expect(state.getPlayer("p2").manaPool.C).toBe(0);
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(controller.dispatch("p2", { type: "finish_blockers" }).ok).toBe(true);
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "pass_priority" });
    expect(state.getPlayer("p2").life).toBe(20);
    expect(state.log.some(e => e.type === "combat_damage_prevented" && e.sourceInstanceId === attacker.instanceId)).toBe(true);
  });

  it("non offre una fonte di colore diverso da quello del Circle", () => {
    const { state, zones, controller } = setup();
    const attacker = zones.createInstance("blue-attacker", "p1", "battlefield");
    const circle = zones.createInstance("LEA-012", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    attacker.enteredBattlefieldTurn = 0;
    controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    expect(controller.getLegalActions("p2").some(a => a.type === "activate_prevention" && a.instanceId === circle.instanceId)).toBe(false);
  });
});

  it("non offre l'attivazione se manca il mana generico", () => {
    const { state, zones, controller } = setup();
    const attacker = zones.createInstance("red-attacker", "p1", "battlefield");
    const circle = zones.createInstance("LEA-012", "p2", "battlefield");
    state.getPlayer("p2").manaPool.C = 0;
    state.turn.phase = "declare_attackers";
    attacker.enteredBattlefieldTurn = 0;
    controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    expect(controller.getLegalActions("p2").some(a => a.type === "activate_prevention" && a.instanceId === circle.instanceId)).toBe(false);
  });
