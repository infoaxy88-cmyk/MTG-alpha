import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { GameController } from "../src/engine/GameController.js";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import cardData from "../src/data/cards-alpha.json";

function setup() {
  const database = new CardDatabase(cardData);
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, database);
  const mana = new ManaManager(state);
  const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
  return { database, state, zones, mana, controller };
}

describe("v0.36 — mana delle terre base", () => {
  it.each([["Plains", "W"], ["Island", "U"], ["Swamp", "B"], ["Mountain", "R"], ["Forest", "G"]])("%s produce un mana %s", (name, color) => {
    const { database, state, zones, mana, controller } = setup();
    const land = zones.createInstance(database.getByName(name)[0].id, "p1", "hand");
    state.turn.phase = "main";
    expect(controller.dispatch("p1", { type: "play_land", instanceId: land.instanceId }).ok).toBe(true);
    const action = controller.getLegalActions("p1").find(item => item.type === "tap_basic_land_for_mana");
    expect(action?.color).toBe(color);
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool[color]).toBe(1);
    expect(land.tapped).toBe(true);
    expect(controller.getLegalActions("p1").some(item => item.instanceId === land.instanceId && item.type === "tap_basic_land_for_mana")).toBe(false);
  });

  it("svuota la riserva al cambio di fase quando la modalità demo è attiva", () => {
    const database = new CardDatabase(cardData);
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const zones = new ZoneManager(state, database);
    const mana = new ManaManager(state);
    const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana, clearManaOnPhaseChange: true });
    const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
    const forest = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    state.turn.phase = "main"; state.turn.phaseIndex = state.phaseSequence.indexOf("main");
    controller.dispatch("p1", { type: "play_land", instanceId: forest.instanceId });
    const action = controller.getLegalActions("p1").find(item => item.type === "tap_basic_land_for_mana");
    controller.dispatch("p1", action);
    expect(state.getPlayer("p1").manaPool.G).toBe(1);
    turns.advancePhase();
    expect(state.getPlayer("p1").manaPool.G).toBe(0);
  });

  it("rifiuta il tentativo di tappare nuovamente una terra", () => {
    const { database, state, zones, controller } = setup();
    const land = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    state.turn.phase = "main";
    controller.dispatch("p1", { type: "play_land", instanceId: land.instanceId });
    const action = controller.getLegalActions("p1").find(item => item.type === "tap_basic_land_for_mana");
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(controller.dispatch("p1", action).ok).toBe(false);
  });
});
