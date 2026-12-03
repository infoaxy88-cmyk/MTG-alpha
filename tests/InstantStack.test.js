import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [{ id: "LEA-098", name: "Dark Ritual", type: "Instant", manaCost: "{B}" }];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2", manaPool: { B: 1 } }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  return { state, zones, controller };
}

describe("Istantanei e pila", () => {
  it("lancia Dark Ritual durante una finestra, risolve dopo due passaggi e sposta la carta al cimitero", () => {
    const { state, zones, controller } = setup();
    const ritual = zones.createInstance("LEA-098", "p2", "hand");
    state.turn.phase = "declare_attackers";
    controller.dispatch("p1", { type: "finish_attackers" });

    const actions = controller.getLegalActions("p2");
    expect(actions.some(action => action.type === "cast_instant" && action.instanceId === ritual.instanceId)).toBe(true);
    const cast = controller.dispatch("p2", { type: "cast_instant", instanceId: ritual.instanceId });
    expect(cast.ok).toBe(true);
    expect(state.priority.stack).toHaveLength(1);
    expect(state.priority.playerId).toBe("p1");
    expect(state.getPlayer("p2").manaPool.B).toBe(0);

    controller.dispatch("p1", { type: "pass_priority" });
    const resolved = controller.dispatch("p2", { type: "pass_priority" });
    expect(resolved.ok).toBe(true);
    expect(resolved.events.some(event => event.type === "dark_ritual_resolved")).toBe(true);
    expect(state.getPlayer("p2").manaPool.B).toBe(3);
    expect(ritual.zone).toBe("graveyard");
    expect(state.priority.open).toBe(true);
    expect(state.priority.stack).toHaveLength(0);
  });

  it("non consente di lanciare istantanei senza priorità", () => {
    const { state, zones, controller } = setup();
    const ritual = zones.createInstance("LEA-098", "p2", "hand");
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: ritual.instanceId }).ok).toBe(false);
  });
});
