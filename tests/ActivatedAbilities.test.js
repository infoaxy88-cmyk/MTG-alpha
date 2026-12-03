import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-232", name: "Black Lotus", type: "Artifact", manaCost: "{0}", originalText: "Adds 3 mana of any single color of your choice to your mana pool, then is discarded. Tapping this artifact can be played as an interrupt." },
  { id: "LEA-261", name: "Mox Emerald", type: "Artifact", manaCost: "{0}", originalText: "Add 1 green mana to your mana pool. Tapping this artifact can be played as an interrupt." },
  { id: "LEA-269", name: "Sol Ring", type: "Artifact", manaCost: "{1}", originalText: "Add 2 colorless mana to your mana pool. Tapping this artifact can be played as an interrupt." }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db); const turns = new TurnManager(state); const mana = new ManaManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  return { state, zones, mana, controller };
}

describe("Abilità attivate di mana", () => {
  it("Black Lotus aggiunge tre mana del colore scelto e si sacrifica", () => {
    const { state, zones, controller } = setup();
    const lotus = zones.createInstance("LEA-232", "p1", "battlefield");
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === lotus.instanceId && a.chosenColor === "R");
    expect(action).toBeTruthy();
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.R).toBe(3);
    expect(lotus.zone).toBe("graveyard");
  });
  it("Mox Emerald si tappa e produce un mana verde una sola volta", () => {
    const { state, zones, controller } = setup();
    const mox = zones.createInstance("LEA-261", "p1", "battlefield");
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === mox.instanceId);
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.G).toBe(1);
    expect(mox.tapped).toBe(true);
    expect(controller.getLegalActions("p1").some(a => a.type === "activate_ability" && a.instanceId === mox.instanceId)).toBe(false);
  });
  it("Sol Ring produce due mana incolori", () => {
    const { state, zones, controller } = setup();
    const ring = zones.createInstance("LEA-269", "p1", "battlefield");
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === ring.instanceId);
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(2);
  });
  it("non permette di attivare un artefatto controllato dall'avversario", () => {
    const { zones, controller } = setup();
    const mox = zones.createInstance("LEA-261", "p2", "battlefield");
    expect(controller.getLegalActions("p1").some(a => a.instanceId === mox.instanceId)).toBe(false);
    expect(controller.dispatch("p1", { type: "activate_ability", instanceId: mox.instanceId, cardId: mox.cardId, abilityKey: "tap_for_mana", chosenColor: "G" }).ok).toBe(false);
  });
  it("può usare una fonte di mana mentre è in attesa una scelta di mantenimento", () => {
    const { zones, controller, state } = setup();
    const mox = zones.createInstance("LEA-261", "p1", "battlefield");
    state.turn.phase = "upkeep";
    state.pendingUpkeep.push({ id: "up-1", controllerId: "p1", instanceId: "some-permanent", manaCost: "{G}" });
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === mox.instanceId);
    expect(action).toBeTruthy();
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.G).toBe(1);
  });
});
