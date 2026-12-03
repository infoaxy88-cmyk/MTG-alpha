import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-073", name: "Prodigal Sorcerer", type: "Creature", color: ["U"], manaCost: "{2}{U}", power: 1, toughness: 1, originalText: "Tap to do 1 damage to any target." },
  { id: "TEST-CREATURE", name: "Test Bear", type: "Creature", color: ["G"], manaCost: "{1}{G}", power: 2, toughness: 2 }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  state.turn.phase = "main";
  return { state, zones, controller };
}
function passTwice(controller, first, second) {
  controller.dispatch(first, { type: "pass_priority" });
  return controller.dispatch(second, { type: "pass_priority" });
}

describe("Abilità attivate non-mana sulla pila v0.18", () => {
  it("Prodigal Sorcerer paga il costo di tap e risolve il danno dopo i passaggi", () => {
    const { state, zones, controller } = setup();
    const wizard = zones.createInstance("LEA-073", "p1", "hand");
    zones.move(wizard.instanceId, "battlefield");
    state.turn.number = 2; // la creatura è stata controllata dall'inizio del turno
    const target = { kind: "player", playerId: "p2", label: "Giocatore 2" };
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === wizard.instanceId && a.target?.playerId === "p2");
    expect(action).toBeTruthy();
    const activated = controller.dispatch("p1", action);
    expect(activated.ok).toBe(true);
    expect(wizard.tapped).toBe(true);
    expect(state.priority.stack.at(-1).kind).toBe("activated_ability");
    expect(state.getPlayer("p2").life).toBe(20);
    const resolved = passTwice(controller, "p2", "p1");
    expect(resolved.events.some(e => e.type === "activated_ability_resolved" && e.targetPlayerId === "p2")).toBe(true);
    expect(state.getPlayer("p2").life).toBe(19);
  });

  it("non consente a Prodigal Sorcerer appena entrato di usare un costo di tap", () => {
    const { zones, controller } = setup();
    const wizard = zones.createInstance("LEA-073", "p1", "hand");
    zones.move(wizard.instanceId, "battlefield");
    expect(controller.getLegalActions("p1").some(a => a.type === "activate_ability" && a.instanceId === wizard.instanceId)).toBe(false);
  });

  it("l'abilità attivata resta in pila anche se la fonte lascia il campo", () => {
    const { state, zones, controller } = setup();
    const wizard = zones.createInstance("LEA-073", "p1", "hand");
    zones.move(wizard.instanceId, "battlefield");
    state.turn.number = 2;
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === wizard.instanceId && a.target?.playerId === "p2");
    expect(controller.dispatch("p1", action).ok).toBe(true);
    zones.move(wizard.instanceId, "graveyard");
    const result = passTwice(controller, "p2", "p1");
    expect(result.events.some(e => e.type === "activated_ability_resolved")).toBe(true);
  });
});
