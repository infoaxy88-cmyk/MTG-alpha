import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";

const db = { getById: id => ({ id, name: id, type: "Basic Land — Forest" }) };
// Pescare da una biblioteca vuota fa perdere la partita: i giocatori hanno bisogno di carte da pescare.
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  for (const playerId of ["p1", "p2"]) for (let i = 0; i < 5; i++) zones.createInstance("forest", playerId, "library");
  return { state, turns: new TurnManager(state, { zoneManager: zones }) };
}

describe("TurnManager", () => {
  it("avanza le fasi configurate senza automatizzare azioni non verificate", () => {
    const { turns } = setup();
    expect(turns.advancePhase().phase).toBe("upkeep");
    expect(turns.advancePhase().phase).toBe("draw");
    expect(turns.advancePhase().phase).toBe("main");
  });

  it("passa il turno all'altro giocatore dopo l'ultima fase", () => {
    const { state, turns } = setup();
    for (let i = 0; i < state.phaseSequence.length; i++) turns.advancePhase();
    expect(state.turn.number).toBe(2);
    expect(state.turn.activePlayerId).toBe("p2");
    expect(state.turn.phase).toBe("untap");
  });
});