import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { SpellResolverRegistry } from "../src/engine/SpellResolverRegistry.js";

const cards = [
  { id: "LEA-054", name: "Counterspell", type: "Instant", manaCost: "{U}{U}" },
  { id: "TEST-SORCERY", name: "Test Sorcery", type: "Sorcery", manaCost: "{1}{R}" },
  { id: "TEST-CREATURE", name: "Test Bear", type: "Creature", manaCost: "{1}{G}", power: 2, toughness: 2 }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup(p1Mana = {}, p2Mana = {}) {
  const state = new GameState({ players: [{ id: "p1", manaPool: p1Mana }, { id: "p2", manaPool: p2Mana }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const spells = new SpellResolverRegistry();
  spells.register("TEST-SORCERY", ({ state, casterId }) => {
    state.getPlayer(casterId).life += 1;
    return { events: [{ type: "test_sorcery_effect", playerId: casterId }] };
  });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db,
    manaManager: new ManaManager(state), spellRegistry: spells });
  state.turn.phase = "main";
  return { state, zones, controller };
}

function passTwice(controller, first, second) {
  controller.dispatch(first, { type: "pass_priority" });
  return controller.dispatch(second, { type: "pass_priority" });
}

describe("Pila per stregonerie e permanenti v0.17", () => {
  it("lancia una stregoneria sulla pila e la risolve dopo i passaggi", () => {
    const { state, zones, controller } = setup({ R: 1, C: 1 });
    const sorcery = zones.createInstance("TEST-SORCERY", "p1", "hand");
    const cast = controller.dispatch("p1", { type: "cast_sorcery", instanceId: sorcery.instanceId });
    expect(cast.ok).toBe(true);
    expect(sorcery.zone).toBe("hand");
    expect(state.priority.stack[0].kind).toBe("sorcery_spell");
    const resolved = passTwice(controller, "p2", "p1");
    expect(resolved.events.some(event => event.type === "test_sorcery_effect")).toBe(true);
    expect(sorcery.zone).toBe("graveyard");
    expect(state.getPlayer("p1").life).toBe(21);
  });

  it("un permanente entra nel campo soltanto quando la magia si risolve", () => {
    const { state, zones, controller } = setup({ G: 1, C: 1 });
    const creature = zones.createInstance("TEST-CREATURE", "p1", "hand");
    const cast = controller.dispatch("p1", { type: "cast_permanent", instanceId: creature.instanceId });
    expect(cast.ok).toBe(true);
    expect(creature.zone).toBe("hand");
    expect(state.priority.stack[0].kind).toBe("permanent_spell");
    passTwice(controller, "p2", "p1");
    expect(creature.zone).toBe("battlefield");
    expect(state.getPlayer("p1").zones.battlefield).toContain(creature.instanceId);
  });

  it("Counterspell può neutralizzare una magia creatura", () => {
    const { state, zones, controller } = setup({ G: 1, C: 1 }, { U: 2 });
    const creature = zones.createInstance("TEST-CREATURE", "p1", "hand");
    const counter = zones.createInstance("LEA-054", "p2", "hand");
    expect(controller.dispatch("p1", { type: "cast_permanent", instanceId: creature.instanceId }).ok).toBe(true);
    const response = controller.getLegalActions("p2").find(action => action.type === "cast_instant" && action.instanceId === counter.instanceId);
    expect(response?.target?.kind).toBe("spell");
    expect(controller.dispatch("p2", { type: "cast_instant", instanceId: counter.instanceId, target: response.target }).ok).toBe(true);
    passTwice(controller, "p1", "p2");
    expect(creature.zone).toBe("graveyard");
    expect(counter.zone).toBe("graveyard");
    expect(state.getPlayer("p1").zones.battlefield).not.toContain(creature.instanceId);
    expect(state.priority.stack).toHaveLength(0);
  });
});
