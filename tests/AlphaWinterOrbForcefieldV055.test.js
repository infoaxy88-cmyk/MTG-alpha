import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import cardData from "../src/data/cards-alpha.json";

const database = new CardDatabase(cardData);
function setup(players = [{ id: "p1" }, { id: "p2" }]) {
  const state = new GameState({ players });
  const zones = new ZoneManager(state, database);
  const mana = new ManaManager(state);
  const turns = new TurnManager(state, { zoneManager: zones, cardDatabase: database, manaManager: mana });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
  return { state, zones, turns, controller };
}
function setPhase(state, phase) {
  state.turn.phase = phase;
  state.turn.phaseIndex = state.phaseSequence.indexOf(phase);
}

describe("v0.55 — Winter Orb e Forcefield", () => {
  it("Winter Orb STAPpa al massimo una terra per giocatore quando è STAPpato", () => {
    const { state, zones, turns } = setup();
    const orb = zones.createInstance("LEA-275", "p1", "battlefield");
    const plains = zones.createInstance("LEA-286", "p1", "battlefield");
    const island = zones.createInstance("LEA-288", "p1", "battlefield");
    const forest = zones.createInstance("LEA-294", "p1", "battlefield");
    const creature = zones.createInstance("LEA-199", "p1", "battlefield");
    for (const item of [plains, island, forest, creature]) item.tapped = true;
    state.turn.activePlayerId = "p2";
    setPhase(state, "end");
    turns.advancePhase();
    expect([plains, island, forest].filter(item => !item.tapped)).toHaveLength(1);
    expect(creature.tapped).toBe(false);
    expect(orb.tapped).toBe(false);
    expect(state.log.filter(event => event.type === "land_untap_skipped_by_winter_orb")).toHaveLength(2);
  });

  it("Winter Orb TAPpato non limita lo STAP delle terre", () => {
    const { state, zones, turns } = setup();
    const orb = zones.createInstance("LEA-275", "p1", "battlefield");
    orb.tapped = true;
    const lands = ["LEA-286", "LEA-288", "LEA-294"].map(id => zones.createInstance(id, "p1", "battlefield"));
    lands.forEach(item => { item.tapped = true; });
    state.turn.activePlayerId = "p2";
    setPhase(state, "end");
    turns.advancePhase();
    expect(lands.every(item => !item.tapped)).toBe(true);
  });

  it("Forcefield riduce a 1 il danno della creatura attaccante non bloccata", () => {
    const { state, zones, controller } = setup([{ id: "p1" }, { id: "p2", manaPool: { C: 1 } }]);
    const attacker = zones.createInstance("LEA-190", "p1", "battlefield"); // Craw Wurm 6/4
    attacker.enteredBattlefieldTurn = 0;
    const forcefield = zones.createInstance("LEA-243", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    expect(controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId }).ok).toBe(true);
    expect(controller.dispatch("p1", { type: "finish_attackers" }).ok).toBe(true);
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(controller.dispatch("p2", { type: "finish_blockers" }).ok).toBe(true);
    controller.dispatch("p1", { type: "pass_priority" });
    const action = controller.getLegalActions("p2").find(item => item.type === "activate_forcefield" && item.instanceId === forcefield.instanceId && item.sourceInstanceId === attacker.instanceId);
    expect(action).toBeTruthy();
    expect(controller.dispatch("p2", action).ok).toBe(true);
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(state.getPlayer("p2").life).toBe(19);
    expect(state.log.some(event => event.type === "forcefield_damage_reduced" && event.damageDealt === 1 && event.damagePrevented === 5)).toBe(true);
  });

  it("Forcefield non può scegliere una creatura bloccata", () => {
    const { state, zones, controller } = setup([{ id: "p1" }, { id: "p2", manaPool: { C: 1 } }]);
    const attacker = zones.createInstance("LEA-190", "p1", "battlefield");
    attacker.enteredBattlefieldTurn = 0;
    const blocker = zones.createInstance("LEA-199", "p2", "battlefield");
    blocker.enteredBattlefieldTurn = 0;
    const forcefield = zones.createInstance("LEA-243", "p2", "battlefield");
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId });
    controller.dispatch("p1", { type: "finish_attackers" });
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: attacker.instanceId, blockerInstanceId: blocker.instanceId });
    controller.dispatch("p2", { type: "finish_blockers" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(controller.getLegalActions("p2").some(item => item.type === "activate_forcefield" && item.instanceId === forcefield.instanceId)).toBe(false);
  });
});
