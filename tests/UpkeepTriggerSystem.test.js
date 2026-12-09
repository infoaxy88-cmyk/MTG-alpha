import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { UpkeepTriggerRegistry } from "../src/engine/UpkeepTriggerRegistry.js";

const cards = [
  { id: "LEA-015", name: "Conversion", type: "Enchantment" },
  { id: "LEA-067", name: "Phantasmal Forces", type: "Creature" },
  { id: "LEA-080", name: "Stasis", type: "Enchantment" },
  { id: "LEA-194", name: "Force of Nature", type: "Creature" },
  { id: "LEA-238", name: "Copper Tablet", type: "Artifact" }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
const setup = (manaPool = {}) => {
  const state = new GameState({ players: [{ id: "p1", manaPool }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state, { zoneManager: zones, upkeepRegistry: UpkeepTriggerRegistry.createAlphaDefaults() });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db });
  return { state, zones, turns, controller };
};

describe("Sistema generico degli inneschi di upkeep", () => {
  it("richiede una scelta di pagamento e paga il costo di Conversion", () => {
    const { state, zones, turns, controller } = setup({ W: 2 });
    const conversion = zones.createInstance("LEA-015", "p1", "battlefield");
    turns.advancePhase();
    const actions = controller.getLegalActions("p1");
    expect(actions.map(a => a.type)).toEqual(["pay_upkeep", "decline_upkeep"]);
    const result = controller.dispatch("p1", { type: "pay_upkeep", obligationId: state.pendingUpkeep[0].id });
    expect(result.ok).toBe(true);
    expect(state.getPlayer("p1").manaPool.W).toBe(0);
    expect(conversion.zone).toBe("battlefield");
    expect(state.pendingUpkeep).toHaveLength(0);
  });

  it("sacrifica Phantasmal Forces se il controller rifiuta il pagamento", () => {
    const { state, zones, turns, controller } = setup();
    const forces = zones.createInstance("LEA-067", "p1", "battlefield");
    turns.advancePhase();
    const result = controller.dispatch("p1", { type: "decline_upkeep", obligationId: state.pendingUpkeep[0].id });
    expect(result.ok).toBe(true);
    expect(forces.zone).toBe("graveyard");
  });

  it("Force of Nature infligge 8 danni al controller che non paga", () => {
    const { state, zones, turns, controller } = setup();
    zones.createInstance("LEA-194", "p1", "battlefield");
    turns.advancePhase();
    controller.dispatch("p1", { type: "decline_upkeep", obligationId: state.pendingUpkeep[0].id });
    expect(state.getPlayer("p1").life).toBe(12);
  });

  it("impedisce di avanzare finché gli obblighi upkeep non sono risolti", () => {
    const { zones, turns } = setup();
    zones.createInstance("LEA-080", "p1", "battlefield");
    turns.advancePhase();
    expect(() => turns.advancePhase()).toThrow(/costi di mantenimento pendenti/);
  });

  it("Stasis impedisce lo STAP durante le fasi untap finché resta in gioco", () => {
    const { state, zones, turns } = setup();
    const stasis = zones.createInstance("LEA-080", "p1", "battlefield");
    const creature = zones.createInstance("LEA-067", "p1", "battlefield");
    creature.tapped = true;
    state.turn.phase = "end";
    state.turn.phaseIndex = state.phaseSequence.length - 1;
    turns.advancePhase();
    expect(stasis.zone).toBe("battlefield");
    expect(creature.tapped).toBe(true);
  });

  it("mantiene Copper Tablet come innesco di ogni upkeep", () => {
    const { state, zones, turns } = setup();
    zones.createInstance("LEA-238", "p2", "battlefield");
    turns.advancePhase();
    expect(state.getPlayer("p1").life).toBe(19);
    state.turn.phase = "end";
    state.turn.phaseIndex = state.phaseSequence.length - 1;
    turns.advancePhase(); // inizia il turno di p2 (fase di untap)
    expect(state.turn.activePlayerId).toBe("p2");
    expect(state.getPlayer("p2").life).toBe(20);
    turns.advancePhase(); // upkeep di p2: Copper Tablet lo colpisce
    expect(state.turn.phase).toBe("upkeep");
    expect(state.getPlayer("p2").life).toBe(19);
  });
});
