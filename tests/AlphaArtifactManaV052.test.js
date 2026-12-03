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
  return { state, zones, mana, turns, controller };
}

describe("v0.52 — Basalt Monolith e Mana Vault", () => {
  it("Basalt Monolith produce tre mana incolori e si STAPpa pagando {3}", () => {
    const { state, zones, mana, controller } = setup();
    const basalt = zones.createInstance("LEA-231", "p1", "battlefield");
    const tap = controller.getLegalActions("p1").find(a => a.instanceId === basalt.instanceId && a.abilityKey === "basalt_monolith_mana");
    expect(tap).toBeTruthy();
    expect(controller.dispatch("p1", tap).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(3);
    expect(basalt.tapped).toBe(true);
    const untap = controller.getLegalActions("p1").find(a => a.instanceId === basalt.instanceId && a.abilityKey === "basalt_monolith_untap");
    expect(untap).toBeTruthy();
    expect(controller.dispatch("p1", untap).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(0);
    expect(basalt.tapped).toBe(false);
  });

  it("Basalt Monolith non si STAPpa durante la normale fase di untap", () => {
    const { state, zones, turns } = setup();
    const basalt = zones.createInstance("LEA-231", "p1", "battlefield");
    basalt.tapped = true;
    state.turn.phase = "untap";
    state.turn.phaseIndex = state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(basalt.tapped).toBe(true);
  });

  it("Mana Vault produce tre mana, richiede {4} per STAP e non si STAPpa normalmente", () => {
    const { state, zones, mana, turns, controller } = setup();
    const vault = zones.createInstance("LEA-259", "p1", "battlefield");
    const tap = controller.getLegalActions("p1").find(a => a.instanceId === vault.instanceId && a.abilityKey === "mana_vault_mana");
    expect(controller.dispatch("p1", tap).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(3);
    state.turn.phase = "untap";
    state.turn.phaseIndex = state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(vault.tapped).toBe(true);
    mana.addMana("p1", "C", 1);
    const untap = controller.getLegalActions("p1").find(a => a.instanceId === vault.instanceId && a.abilityKey === "mana_vault_untap");
    expect(untap).toBeTruthy();
    expect(controller.dispatch("p1", untap).ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.C).toBe(0);
    expect(vault.tapped).toBe(false);
  });

  it("Mana Vault infligge un danno durante il proprio upkeep solo se è ancora TAP", () => {
    const { state, zones, turns } = setup();
    const vault = zones.createInstance("LEA-259", "p1", "battlefield");
    vault.tapped = true;
    state.turn.phase = "untap";
    state.turn.phaseIndex = state.phaseSequence.indexOf("untap");
    turns.advancePhase(); // upkeep
    expect(state.getPlayer("p1").life).toBe(19);
    expect(state.getPlayer("p2").life).toBe(20);
    expect(state.log.some(event => event.type === "upkeep_effect_resolved" && event.cardId === "LEA-259" && event.amount === 1)).toBe(true);
  });

  it("Mana Vault non infligge danni durante l'upkeep se è STAP", () => {
    const { state, zones, turns } = setup();
    const vault = zones.createInstance("LEA-259", "p1", "battlefield");
    vault.tapped = false;
    state.turn.phase = "untap";
    state.turn.phaseIndex = state.phaseSequence.indexOf("untap");
    turns.advancePhase();
    expect(state.getPlayer("p1").life).toBe(20);
  });
});
