import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-054", name: "Counterspell", type: "Instant", color: ["U"], manaCost: "{U}{U}" },
  { id: "LEA-161", name: "Lightning Bolt", type: "Instant", color: ["R"], manaCost: "{R}" },
  { id: "TEST-CREATURE", name: "Test Bear", type: "Creature", color: ["G"], manaCost: "{1}{G}", power: 2, toughness: 2 }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup(p1Mana = {}, p2Mana = {}) {
  const state = new GameState({ players: [{ id: "p1", manaPool: p1Mana }, { id: "p2", manaPool: p2Mana }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  state.turn.phase = "declare_attackers";
  controller.dispatch("p1", { type: "finish_attackers" });
  return { state, zones, controller };
}
function passTwice(controller, first, second) {
  controller.dispatch(first, { type: "pass_priority" });
  return controller.dispatch(second, { type: "pass_priority" });
}

describe("Bersagli illegali alla risoluzione v0.18", () => {
  it("Lightning Bolt fizzles se la creatura bersaglio lascia il campo", () => {
    const { state, zones, controller } = setup({}, { R: 1 });
    const creature = zones.createInstance("TEST-CREATURE", "p1", "battlefield");
    const bolt = zones.createInstance("LEA-161", "p2", "hand");
    const action = controller.getLegalActions("p2").find(a => a.type === "cast_instant" && a.instanceId === bolt.instanceId && a.target?.instanceId === creature.instanceId);
    expect(controller.dispatch("p2", action).ok).toBe(true);
    zones.move(creature.instanceId, "graveyard");
    const result = passTwice(controller, "p1", "p2");
    expect(result.events.some(e => e.type === "spell_fizzled" && e.cardId === "LEA-161")).toBe(true);
    expect(state.getPlayer("p1").life).toBe(20);
    expect(bolt.zone).toBe("graveyard");
  });

  it("Counterspell fizzles se un altro Counterspell rimuove prima la sua magia bersaglio", () => {
    const { state, zones, controller } = setup({ U: 2 }, { U: 2, R: 1 });
    const bolt = zones.createInstance("LEA-161", "p2", "hand");
    const counterA = zones.createInstance("LEA-054", "p1", "hand");
    const counterB = zones.createInstance("LEA-054", "p2", "hand");
    const boltTarget = { kind: "player", playerId: "p1", label: "Giocatore 1" };
    const boltAction = controller.getLegalActions("p2").find(a => a.type === "cast_instant" && a.instanceId === bolt.instanceId && a.target?.playerId === "p1");
    expect(controller.dispatch("p2", boltAction).ok).toBe(true);
    const a = controller.getLegalActions("p1").find(x => x.type === "cast_instant" && x.instanceId === counterA.instanceId);
    expect(controller.dispatch("p1", { type: "cast_instant", instanceId: counterA.instanceId, target: a.target }).ok).toBe(true);
    const b = controller.getLegalActions("p2").find(x => x.type === "cast_instant" && x.instanceId === counterB.instanceId);
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: counterB.instanceId, target: b.target }).ok).toBe(true);
    passTwice(controller, "p1", "p2"); // Counterspell B resolves and counters Bolt.
    const second = passTwice(controller, "p2", "p1"); // Counterspell A has no legal target and fizzles.
    expect(second.events.some(e => e.type === "spell_fizzled" && e.cardId === "LEA-054")).toBe(true);
    expect(bolt.zone).toBe("graveyard");
    expect(counterA.zone).toBe("graveyard");
    expect(counterB.zone).toBe("graveyard");
    expect(state.priority.stack).toHaveLength(0);
  });
});
