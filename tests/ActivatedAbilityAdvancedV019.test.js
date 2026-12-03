import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-123", name: "Royal Assassin", type: "Creature — Human Assassin", color: ["B"], manaCost: "{1}{B}{B}", power: 1, toughness: 1, originalText: "Tap to destroy any tapped creature." },
  { id: "LEA-248", name: "Icy Manipulator", type: "Artifact", color: [], manaCost: "{4}", originalText: "{1}: You may tap any land, creature, or artifact in play on either side." },
  { id: "LEA-268", name: "Rod of Ruin", type: "Artifact", color: [], manaCost: "{4}", originalText: "{3}: Rod of Ruin does 1 damage to any target." },
  { id: "TEST-CREATURE", name: "Test Bear", type: "Creature", color: ["G"], manaCost: "{1}{G}", power: 2, toughness: 2 },
  { id: "TEST-LAND", name: "Test Land", type: "Land", color: [] },
  { id: "TEST-ARTIFACT", name: "Test Relic", type: "Artifact", color: [] }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const mana = new ManaManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  state.turn.phase = "main";
  state.turn.number = 2;
  return { state, zones, mana, controller };
}
function activate(controller, action) {
  const result = controller.dispatch("p1", action);
  expect(result.ok).toBe(true);
  return result;
}
function resolve(controller) {
  controller.dispatch("p2", { type: "pass_priority" });
  return controller.dispatch("p1", { type: "pass_priority" });
}

describe("Abilità attivate Alpha aggiuntive v0.19", () => {
  it("Royal Assassin può distruggere soltanto una creatura già TAP e ricontrolla al resolve", () => {
    const { state, zones, controller } = setup();
    const assassin = zones.createInstance("LEA-123", "p1", "battlefield");
    state.turn.number = 3;
    const bear = zones.createInstance("TEST-CREATURE", "p2", "battlefield");
    bear.tapped = true;
    const action = controller.getLegalActions("p1").find(a => a.instanceId === assassin.instanceId && a.target?.instanceId === bear.instanceId);
    expect(action).toBeTruthy();
    activate(controller, action);
    expect(assassin.tapped).toBe(true);
    bear.tapped = false;
    const result = resolve(controller);
    expect(result.events.some(e => e.type === "activated_ability_fizzled" && e.reason === "illegal_target")).toBe(true);
    expect(bear.zone).toBe("battlefield");
    expect(state.getPlayer("p2").zones.battlefield).toContain(bear.instanceId);
  });

  it("Royal Assassin distrugge la creatura se resta TAP fino alla risoluzione", () => {
    const { state, zones, controller } = setup();
    const assassin = zones.createInstance("LEA-123", "p1", "battlefield");
    state.turn.number = 3;
    const bear = zones.createInstance("TEST-CREATURE", "p2", "battlefield");
    bear.tapped = true;
    const action = controller.getLegalActions("p1").find(a => a.instanceId === assassin.instanceId && a.target?.instanceId === bear.instanceId);
    activate(controller, action);
    const result = resolve(controller);
    expect(result.events.some(e => e.type === "activated_ability_resolved" && e.targetInstanceId === bear.instanceId)).toBe(true);
    expect(bear.zone).toBe("graveyard");
  });

  it("Icy Manipulator paga {1}, si tappa e TAPpa un permanente avversario", () => {
    const { state, zones, mana, controller } = setup();
    const icy = zones.createInstance("LEA-248", "p1", "battlefield");
    const land = zones.createInstance("TEST-LAND", "p2", "battlefield");
    mana.addMana("p1", "C", 1);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === icy.instanceId && a.target?.instanceId === land.instanceId);
    expect(action).toBeTruthy();
    activate(controller, action);
    expect(icy.tapped).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(0);
    const result = resolve(controller);
    expect(result.events.some(e => e.type === "activated_ability_resolved" && e.effect === "tap")).toBe(true);
    expect(land.tapped).toBe(true);
  });

  it("Icy Manipulator non offre azioni senza mana sufficiente", () => {
    const { zones, controller } = setup();
    const icy = zones.createInstance("LEA-248", "p1", "battlefield");
    zones.createInstance("TEST-CREATURE", "p2", "battlefield");
    expect(controller.getLegalActions("p1").some(a => a.instanceId === icy.instanceId)).toBe(false);
  });

  it("Rod of Ruin paga {3}, si tappa e infligge 1 danno a un giocatore", () => {
    const { state, zones, mana, controller } = setup();
    const rod = zones.createInstance("LEA-268", "p1", "battlefield");
    mana.addMana("p1", "C", 3);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === rod.instanceId && a.target?.kind === "player" && a.target.playerId === "p2");
    expect(action).toBeTruthy();
    activate(controller, action);
    expect(rod.tapped).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(0);
    resolve(controller);
    expect(state.getPlayer("p2").life).toBe(19);
  });

  it("Rod of Ruin può danneggiare una creatura e ne controlla la protezione alla risoluzione", () => {
    const { zones, mana, controller } = setup();
    const rod = zones.createInstance("LEA-268", "p1", "battlefield");
    const bear = zones.createInstance("TEST-CREATURE", "p2", "battlefield");
    mana.addMana("p1", "C", 3);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === rod.instanceId && a.target?.instanceId === bear.instanceId);
    activate(controller, action);
    resolve(controller);
    expect(bear.markedDamage).toBe(1);
  });
});
