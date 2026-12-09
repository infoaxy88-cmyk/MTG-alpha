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
  return { database, state, zones, mana, controller };
}

describe("v0.46 — Fastbond e mana degli Elfi di Llanowar", () => {
  it("Llanowar Elves produce un mana verde quando può essere tappato", () => {
    const { state, zones, controller } = setup();
    const elf = zones.createInstance("LEA-210", "p1", "battlefield");
    // La creatura è entrata nel turno precedente: non ha più debolezza da evocazione.
    state.turn.number = 2;
    const action = controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === elf.instanceId);
    expect(action?.abilityKey).toBe("llanowar_elves_mana");
    expect(controller.getLegalActions("p1").some(a => a.type === "tap_creature" && a.instanceId === elf.instanceId)).toBe(false);
    const result = controller.dispatch("p1", action);
    expect(result.ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.G).toBe(1);
    expect(elf.tapped).toBe(true);
    expect(controller.getLegalActions("p1").some(a => a.type === "activate_ability" && a.instanceId === elf.instanceId)).toBe(false);
  });

  it("Llanowar Elves non può attivare il costo TAP nel turno in cui entra", () => {
    const { state, zones, controller } = setup();
    const elf = zones.createInstance("LEA-210", "p1", "battlefield");
    elf.enteredBattlefieldTurn = state.turn.number; // appena entrata: createInstance lascia null (= "è qui da sempre")
    expect(controller.getLegalActions("p1").some(a => a.type === "activate_ability" && a.instanceId === elf.instanceId)).toBe(false);
  });

  it("Fastbond consente terre oltre la prima e infligge 1 danno per ciascuna", () => {
    const { state, zones, database, controller } = setup();
    zones.createInstance("LEA-192", "p1", "battlefield");
    const first = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    const second = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    const third = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");

    expect(controller.getLegalActions("p1").some(a => a.type === "play_land" && a.instanceId === first.instanceId)).toBe(true);
    expect(controller.dispatch("p1", { type: "play_land", instanceId: first.instanceId }).ok).toBe(true);
    expect(controller.getLegalActions("p1").some(a => a.type === "play_land" && a.instanceId === second.instanceId)).toBe(true);

    const secondResult = controller.dispatch("p1", { type: "play_land", instanceId: second.instanceId });
    expect(secondResult.ok).toBe(true);
    expect(state.getPlayer("p1").life).toBe(19);
    expect(secondResult.events.some(e => e.type === "fastbond_damage" && e.amount === 1)).toBe(true);

    const thirdResult = controller.dispatch("p1", { type: "play_land", instanceId: third.instanceId });
    expect(thirdResult.ok).toBe(true);
    expect(state.getPlayer("p1").life).toBe(18);
  });

  it("senza Fastbond mantiene il limite di una terra per turno", () => {
    const { zones, database, controller } = setup();
    const first = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    const second = zones.createInstance(database.getByName("Forest")[0].id, "p1", "hand");
    expect(controller.dispatch("p1", { type: "play_land", instanceId: first.instanceId }).ok).toBe(true);
    expect(controller.getLegalActions("p1").some(a => a.type === "play_land" && a.instanceId === second.instanceId)).toBe(false);
  });
});
