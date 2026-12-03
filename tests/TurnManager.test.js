import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { TurnManager } from "../src/engine/TurnManager.js";

describe("TurnManager", () => {
  it("avanza le fasi configurate senza automatizzare azioni non verificate", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const turns = new TurnManager(state);
    expect(turns.advancePhase().phase).toBe("upkeep");
    expect(turns.advancePhase().phase).toBe("draw");
    expect(turns.advancePhase().phase).toBe("main");
  });

  it("passa il turno all'altro giocatore dopo l'ultima fase", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const turns = new TurnManager(state);
    for (let i = 0; i < state.phaseSequence.length; i++) turns.advancePhase();
    expect(state.turn.number).toBe(2);
    expect(state.turn.activePlayerId).toBe("p2");
    expect(state.turn.phase).toBe("untap");
  });
});