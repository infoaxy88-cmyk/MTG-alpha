import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import cardData from "../src/data/cards-alpha.json";

function setup() {
  const database = new CardDatabase(cardData);
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, database);
  const turns = new TurnManager(state, { zoneManager: zones, cardDatabase: database });
  return { database, state, zones, turns };
}
function setPhase(state, phase) {
  state.turn.phase = phase;
  state.turn.phaseIndex = state.phaseSequence.indexOf(phase);
}
function addLibrary(zones, playerId, count = 5) {
  for (let i = 0; i < count; i++) zones.createInstance("LEA-001", playerId, "library");
}

describe("v0.53 — Black Vise, Howling Mine e Meekstone", () => {
  it("Black Vise infligge all'avversario un danno per ogni carta oltre quattro durante il suo upkeep", () => {
    const { state, zones, turns } = setup();
    zones.createInstance("LEA-233", "p1", "battlefield");
    for (let i = 0; i < 6; i++) zones.createInstance("LEA-001", "p2", "hand");
    state.turn.activePlayerId = "p2";
    setPhase(state, "untap");
    turns.advancePhase(); // upkeep di p2
    expect(state.getPlayer("p2").life).toBe(18);
    expect(state.log.some(e => e.type === "black_vise_damage" && e.amount === 2 && e.playerId === "p2")).toBe(true);
  });

  it("Black Vise non infligge danni se l'avversario ha quattro o meno carte", () => {
    const { state, zones, turns } = setup();
    zones.createInstance("LEA-233", "p1", "battlefield");
    for (let i = 0; i < 4; i++) zones.createInstance("LEA-001", "p2", "hand");
    state.turn.activePlayerId = "p2";
    setPhase(state, "untap");
    turns.advancePhase();
    expect(state.getPlayer("p2").life).toBe(20);
  });

  it("Howling Mine fa pescare una carta aggiuntiva a ogni giocatore quando è STAPpata", () => {
    const { state, zones, turns } = setup();
    const mine = zones.createInstance("LEA-247", "p1", "battlefield");
    addLibrary(zones, "p1");
    addLibrary(zones, "p2");
    setPhase(state, "upkeep");
    turns.advancePhase();
    expect(state.getPlayer("p1").zones.hand).toHaveLength(2);
    expect(state.log.some(e => e.type === "howling_mine_extra_draw")).toBe(true);
    state.turn.activePlayerId = "p2";
    setPhase(state, "upkeep");
    turns.advancePhase();
    expect(state.getPlayer("p2").zones.hand).toHaveLength(2);
    expect(mine.tapped).toBe(false);
  });

  it("Howling Mine non concede la pescata aggiuntiva se è TAPpata", () => {
    const { state, zones, turns } = setup();
    const mine = zones.createInstance("LEA-247", "p1", "battlefield");
    mine.tapped = true;
    addLibrary(zones, "p1");
    setPhase(state, "upkeep");
    turns.advancePhase();
    expect(state.getPlayer("p1").zones.hand).toHaveLength(1);
    expect(state.log.some(e => e.type === "howling_mine_extra_draw")).toBe(false);
  });

  it("Meekstone impedisce lo STAP delle creature con forza maggiore di 2", () => {
    const { state, zones, turns } = setup();
    zones.createInstance("LEA-260", "p1", "battlefield");
    const wurm = zones.createInstance("LEA-190", "p1", "battlefield"); // Craw Wurm, 6/4
    const bears = zones.createInstance("LEA-199", "p1", "battlefield"); // Grizzly Bears, 2/2
    wurm.tapped = true;
    bears.tapped = true;
    state.turn.activePlayerId = "p2";
    setPhase(state, "end");
    turns.advancePhase();
    expect(wurm.tapped).toBe(true);
    expect(bears.tapped).toBe(false);
    expect(state.log.some(e => e.type === "permanent_untap_skipped_by_meekstone" && e.instanceId === wurm.instanceId)).toBe(true);
  });

  it("Meekstone considera i modificatori di forza", () => {
    const { state, zones, turns } = setup();
    zones.createInstance("LEA-260", "p1", "battlefield");
    const bears = zones.createInstance("LEA-199", "p1", "battlefield");
    bears.modifiers = [{ power: 1, toughness: 0 }];
    bears.tapped = true;
    state.turn.activePlayerId = "p2";
    setPhase(state, "end");
    turns.advancePhase();
    expect(bears.tapped).toBe(true);
  });
});
