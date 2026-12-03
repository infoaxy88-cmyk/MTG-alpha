import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ManaManager, parseManaCost } from "../src/engine/ManaManager.js";

describe("ManaManager", () => {
  it("interpreta costi colorati e generici", () => {
    expect(parseManaCost("{2}{W}{W}")).toEqual({
      colored: { W: 2, U: 0, B: 0, R: 0, G: 0, C: 0 },
      generic: 2
    });
  });

  it("verifica e paga il costo usando prima i simboli colorati", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const mana = new ManaManager(state);
    mana.addMana("p1", "W", 2);
    mana.addMana("p1", "C", 2);

    expect(mana.canPay("p1", "{2}{W}{W}")).toBe(true);
    expect(mana.pay("p1", "{2}{W}{W}").paid).toBe(true);
    expect(state.getPlayer("p1").manaPool).toEqual({
      W: 0, U: 0, B: 0, R: 0, G: 0, C: 0
    });
  });

  it("non modifica la riserva se il costo non è pagabile", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const mana = new ManaManager(state);
    mana.addMana("p1", "R", 1);
    expect(mana.pay("p1", "{R}{R}").paid).toBe(false);
    expect(state.getPlayer("p1").manaPool.R).toBe(1);
  });

  it("svuota la riserva senza applicare mana burn non ancora validato", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const mana = new ManaManager(state);
    mana.addMana("p1", "G", 3);
    expect(mana.emptyPool("p1").total).toBe(3);
    expect(state.getPlayer("p1").life).toBe(20);
  });
});