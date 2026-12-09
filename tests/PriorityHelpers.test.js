import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { getAutoPassAction, describeStack, describePriority } from "../src/ui/PriorityHelpers.js";

const cards = [{ id: "bear", name: "Grizzly Bears", type: "Creature — Bear", manaCost: "{1}{G}", power: "2", toughness: "2" }];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
const names = { humanId: "p1", opponentName: "Mago" };

function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state, { zoneManager: zones });
  const mana = new ManaManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  state.turn.phase = "main";
  const bear = zones.createInstance("bear", "p1", "hand");
  mana.addMana("p1", "G", 1); mana.addMana("p1", "C", 1);
  return { state, controller, bear };
}

describe("PriorityHelpers", () => {
  it("does not auto-pass when no priority window is open", () => {
    const { state, controller } = setup();
    expect(getAutoPassAction(state, controller, "p1")).toBeNull();
    expect(describePriority(state, names)).toMatch(/Nessuna finestra/);
    expect(describeStack(state, db, names)).toBe("Pila vuota");
  });

  it("auto-passes only when passing is the only legal action", () => {
    const { state, controller, bear } = setup();
    controller.dispatch("p1", { type: "cast_permanent", instanceId: bear.instanceId });
    expect(describeStack(state, db, names)).toBe("Pila: Grizzly Bears (tu)");
    expect(getAutoPassAction(state, controller, "p1")).toBeNull(); // la priorità è di p2
    controller.dispatch("p2", { type: "pass_priority" });
    expect(describePriority(state, names)).toBe("Hai la priorità con oggetti in pila.");
    expect(getAutoPassAction(state, controller, "p1")).toMatchObject({ type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(bear.zone).toBe("battlefield");
    expect(describePriority(state, names)).toBe("Hai la priorità a pila vuota.");
    expect(getAutoPassAction(state, controller, "p1")).toMatchObject({ type: "pass_priority" });
  });

  it("lists the stack from the top (resolves first) to the bottom", () => {
    const state = { priority: { stack: [
      { kind: "sorcery_spell", controllerId: "p1", payload: { cardId: "bear" } },
      { kind: "instant_spell", controllerId: "p2", payload: { cardId: "unknown" } }
    ] } };
    expect(describeStack(state, db, names)).toBe("Pila: instant_spell (Mago) → Grizzly Bears (tu)");
  });
});
