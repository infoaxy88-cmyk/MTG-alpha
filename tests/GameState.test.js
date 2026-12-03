import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";

describe("GameState", () => {
  it("inizializza due giocatori con 20 punti vita e fasi configurate", () => {
    const state = new GameState({
      players: [{ id: "p1" }, { id: "p2" }]
    });
    expect(state.players).toHaveLength(2);
    expect(state.getPlayer("p1").life).toBe(20);
    expect(state.turn.phase).toBe("untap");
    expect(state.getOpponent("p1").id).toBe("p2");
  });

  it("rifiuta partite con un numero diverso da due giocatori", () => {
    expect(() => new GameState({ players: [{ id: "p1" }] })).toThrow();
  });
});