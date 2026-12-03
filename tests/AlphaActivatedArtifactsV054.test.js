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
  const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana, cardDatabase: database });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
  state.turn.phase = "main";
  state.turn.phaseIndex = state.phaseSequence.indexOf("main");
  state.turn.number = 2;
  return { database, state, zones, mana, turns, controller };
}

function resolveTopAbility(controller) {
  expect(controller.dispatch("p2", { type: "pass_priority" }).ok).toBe(true);
  const resolved = controller.dispatch("p1", { type: "pass_priority" });
  expect(resolved.ok).toBe(true);
  expect(resolved.events.some(event => event.type === "stack_item_resolved")).toBe(true);
  return resolved;
}

describe("v0.54 — Nevinyrral's Disk e Disrupting Scepter", () => {
  it("Nevinyrral's Disk si attiva pagando {1} e TAP e distrugge artefatti, creature e incantesimi", () => {
    const { state, zones, mana, controller } = setup();
    const disk = zones.createInstance("LEA-266", "p1", "battlefield");
    disk.tapped = false; // già STAPpato dopo la sua fase di untap
    const creature = zones.createInstance("LEA-210", "p2", "battlefield");
    const artifact = zones.createInstance("LEA-269", "p1", "battlefield");
    const enchantment = zones.createInstance("LEA-009", "p2", "battlefield");
    const land = zones.createInstance("LEA-277", "p2", "battlefield");
    mana.addMana("p1", "C", 1);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === disk.instanceId && a.abilityKey === "nevinyrrals_disk_destroy_all");
    expect(action).toBeTruthy();
    expect(controller.dispatch("p1", action).ok).toBe(true);
    expect(disk.tapped).toBe(true);
    resolveTopAbility(controller);
    expect(disk.zone).toBe("graveyard");
    expect(creature.zone).toBe("graveyard");
    expect(artifact.zone).toBe("graveyard");
    expect(enchantment.zone).toBe("graveyard");
    expect(land.zone).toBe("battlefield");
  });


  it("Nevinyrral's Disk entra TAPpato quando viene lanciato", () => {
    const { state, zones, mana, controller } = setup();
    const disk = zones.createInstance("LEA-266", "p1", "hand");
    mana.addMana("p1", "C", 4);
    const cast = controller.getLegalActions("p1").find(a => a.type === "cast_permanent" && a.instanceId === disk.instanceId);
    expect(cast).toBeTruthy();
    expect(controller.dispatch("p1", cast).ok).toBe(true);
    expect(controller.dispatch("p2", { type: "pass_priority" }).ok).toBe(true);
    const resolution = controller.dispatch("p1", { type: "pass_priority" });
    expect(resolution.ok).toBe(true);
    expect(disk.zone).toBe("battlefield");
    expect(disk.tapped).toBe(true);
  });

  it("Nevinyrral's Disk lascia sul campo una creatura che si rigenera", () => {
    const { state, zones, mana, controller } = setup();
    const disk = zones.createInstance("LEA-266", "p1", "battlefield");
    const creature = zones.createInstance("LEA-210", "p2", "battlefield");
    creature.regenerationShields = 1;
    mana.addMana("p1", "C", 1);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === disk.instanceId && a.abilityKey === "nevinyrrals_disk_destroy_all");
    expect(controller.dispatch("p1", action).ok).toBe(true);
    resolveTopAbility(controller);
    expect(creature.zone).toBe("battlefield");
    expect(creature.tapped).toBe(true);
    expect(disk.zone).toBe("graveyard");
  });

  it("Disrupting Scepter fa scegliere all'IA avversaria una carta da scartare e funziona solo nel proprio turno", () => {
    const { state, zones, mana, controller } = setup();
    const scepter = zones.createInstance("LEA-242", "p1", "battlefield");
    const low = zones.createInstance("LEA-001", "p2", "hand");
    const high = zones.createInstance("LEA-266", "p2", "hand");
    mana.addMana("p1", "C", 3);
    const action = controller.getLegalActions("p1").find(a => a.instanceId === scepter.instanceId && a.abilityKey === "disrupting_scepter_discard");
    expect(action?.target?.playerId).toBe("p2");
    expect(controller.dispatch("p1", action).ok).toBe(true);
    resolveTopAbility(controller);
    expect(high.zone).toBe("graveyard");
    expect(low.zone).toBe("hand");
    expect(scepter.tapped).toBe(true);

    const second = zones.createInstance("LEA-242", "p1", "battlefield");
    second.tapped = false;
    state.turn.activePlayerId = "p2";
    expect(controller.getLegalActions("p1").some(a => a.instanceId === second.instanceId && a.abilityKey === "disrupting_scepter_discard")).toBe(false);
  });
});
