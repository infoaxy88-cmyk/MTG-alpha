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
  state.turn.phase = "main";
  state.turn.phaseIndex = state.phaseSequence.indexOf("main");
  state.turn.number = 2;
  return { state, zones, mana, controller };
}

describe("v0.51 — abilità di mana Alpha aggiuntive", () => {
  it("Birds of Paradise offre tutti e cinque i colori e produce quello scelto", () => {
    const { state, zones, controller } = setup();
    const birds = zones.createInstance("LEA-186", "p1", "battlefield");
    birds.enteredBattlefieldTurn = 1;
    const actions = controller.getLegalActions("p1").filter(a => a.type === "activate_ability" && a.instanceId === birds.instanceId);
    expect(actions.map(a => a.chosenColor).sort()).toEqual(["B", "G", "R", "U", "W"]);
    const result = controller.dispatch("p1", actions.find(a => a.chosenColor === "U"));
    expect(result.ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.U).toBe(1);
    expect(birds.tapped).toBe(true);
  });

  it("Birds of Paradise rispetta la debolezza da evocazione", () => {
    const { zones, controller } = setup();
    const birds = zones.createInstance("LEA-186", "p1", "battlefield");
    birds.enteredBattlefieldTurn = 2;
    expect(controller.getLegalActions("p1").some(a => a.instanceId === birds.instanceId && a.type === "activate_ability")).toBe(false);
    const forged = { type: "activate_ability", instanceId: birds.instanceId, cardId: "LEA-186", abilityKey: "birds_of_paradise_mana", chosenColor: "G" };
    expect(controller.dispatch("p1", forged).ok).toBe(false);
    expect(birds.tapped).toBe(false);
  });

  it("le terre doppie offrono solo i due colori stampati", () => {
    const { state, zones, controller } = setup();
    const badlands = zones.createInstance("LEA-277", "p1", "battlefield");
    const actions = controller.getLegalActions("p1").filter(a => a.type === "activate_ability" && a.instanceId === badlands.instanceId);
    expect(actions.map(a => a.chosenColor).sort()).toEqual(["B", "R"]);
    expect(controller.dispatch("p1", actions.find(a => a.chosenColor === "R")).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.R).toBe(1);
    expect(state.getPlayer("p1").manaPool.B).toBe(0);
  });

  it("Celestial Prism richiede e paga due mana prima di produrre il colore scelto", () => {
    const { state, zones, mana, controller } = setup();
    const prism = zones.createInstance("LEA-234", "p1", "battlefield");
    expect(controller.getLegalActions("p1").some(a => a.instanceId === prism.instanceId && a.type === "activate_ability")).toBe(false);
    mana.addMana("p1", "C", 2);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === prism.instanceId && a.type === "activate_ability" && a.chosenColor === "G");
    expect(action).toBeTruthy();
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(0);
    expect(state.getPlayer("p1").manaPool.G).toBe(1);
    expect(prism.tapped).toBe(true);
  });

  it("Celestial Prism non può essere attivato se il costo non è pagabile", () => {
    const { zones, controller } = setup();
    const prism = zones.createInstance("LEA-234", "p1", "battlefield");
    const forged = { type: "activate_ability", instanceId: prism.instanceId, cardId: "LEA-234", abilityKey: "celestial_prism_mana", chosenColor: "G" };
    expect(controller.dispatch("p1", forged).ok).toBe(false);
    expect(prism.tapped).toBe(false);
  });
});
