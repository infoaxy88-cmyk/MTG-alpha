import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-054", name: "Counterspell", type: "Instant", manaCost: "{U}{U}" },
  { id: "LEA-161", name: "Lightning Bolt", type: "Instant", manaCost: "{R}" },
  { id: "LEA-098", name: "Dark Ritual", type: "Instant", manaCost: "{B}" },
  { id: "TEST-CREATURE", name: "Test Bear", type: "Creature", manaCost: "{1}{G}", power: 2, toughness: 2 }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup(p1Mana = {}, p2Mana = {}) {
  const state = new GameState({ players: [{ id: "p1", name: "P1", manaPool: p1Mana }, { id: "p2", name: "P2", manaPool: p2Mana }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  state.turn.phase = "declare_attackers";
  controller.dispatch("p1", { type: "finish_attackers" });
  return { state, zones, controller };
}

describe("Bersagli e Counterspell", () => {
  it("Lightning Bolt infligge 3 danni al giocatore bersaglio", () => {
    const { state, zones, controller } = setup({}, { R: 1 });
    const bolt = zones.createInstance("LEA-161", "p2", "hand");
    const target = { kind: "player", playerId: "p1", label: "P1" };
    expect(controller.getLegalActions("p2").some(a => a.type === "cast_instant" && a.instanceId === bolt.instanceId && a.target.kind === "player" && a.target.playerId === "p1")).toBe(true);
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: bolt.instanceId, target }).ok).toBe(true);
    controller.dispatch("p1", { type: "pass_priority" });
    const resolved = controller.dispatch("p2", { type: "pass_priority" });
    expect(resolved.events.some(e => e.type === "lightning_bolt_damage_to_player" && e.targetPlayerId === "p1")).toBe(true);
    expect(state.getPlayer("p1").life).toBe(17);
    expect(bolt.zone).toBe("graveyard");
  });

  it("Lightning Bolt distrugge una creatura con resistenza 2", () => {
    const { state, zones, controller } = setup({}, { R: 1 });
    const creature = zones.createInstance("TEST-CREATURE", "p1", "battlefield");
    const bolt = zones.createInstance("LEA-161", "p2", "hand");
    const action = controller.getLegalActions("p2").find(a => a.type === "cast_instant" && a.instanceId === bolt.instanceId && a.target.kind === "creature");
    expect(action).toBeTruthy();
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: bolt.instanceId, target: action.target }).ok).toBe(true);
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "pass_priority" });
    expect(creature.zone).toBe("graveyard");
    expect(state.getPlayer("p1").zones.graveyard).toContain(creature.instanceId);
  });

  it("Counterspell neutralizza Lightning Bolt prima che si risolva", () => {
    const { state, zones, controller } = setup({ U: 2 }, { R: 1 });
    const bolt = zones.createInstance("LEA-161", "p2", "hand");
    const counter = zones.createInstance("LEA-054", "p1", "hand");
    const boltTarget = { kind: "player", playerId: "p1", label: "P1" };
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: bolt.instanceId, target: boltTarget }).ok).toBe(true);
    const counterAction = controller.getLegalActions("p1").find(a => a.type === "cast_instant" && a.instanceId === counter.instanceId);
    expect(counterAction?.target?.kind).toBe("spell");
    expect(controller.dispatch("p1", { type: "cast_instant", instanceId: counter.instanceId, target: counterAction.target }).ok).toBe(true);
    controller.dispatch("p2", { type: "pass_priority" });
    const counterResolved = controller.dispatch("p1", { type: "pass_priority" });
    expect(counterResolved.events.some(e => e.type === "spell_countered" && e.instanceId === bolt.instanceId)).toBe(true);
    expect(bolt.zone).toBe("graveyard");
    expect(counter.zone).toBe("graveyard");
    expect(state.getPlayer("p1").life).toBe(20);
    expect(state.priority.stack).toHaveLength(0);
  });
});
