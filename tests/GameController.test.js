import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { SpellResolverRegistry } from "../src/engine/SpellResolverRegistry.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const definitions = [
  { id: "forest", name: "Forest", type: "Basic Land — Forest" },
  { id: "artifact", name: "Black Lotus", type: "Artifact" },
  { id: "bolt", name: "Test Sorcery", type: "Sorcery", manaCost: "{1}{R}" }
];
const db = { getById: id => definitions.find(card => card.id === id) ?? null };
function setup({ spellRegistry = new SpellResolverRegistry() } = {}) {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const mana = new ManaManager(state);
  const controller = new GameController({
    gameState: state, zoneManager: zones, turnManager: turns,
    cardDatabase: db, manaManager: mana, spellRegistry
  });
  return { state, zones, turns, mana, controller, spellRegistry };
}

describe("GameController e azioni legali", () => {
  it("espone azioni solo al giocatore attivo", () => {
    const { controller } = setup();
    expect(controller.getLegalActions("p1").map(a => a.type)).toEqual(["advance_phase"]);
    expect(controller.getLegalActions("p2")).toEqual([]);
  });
  it("permette una terra in main e aggiorna la zona", () => {
    const { state, zones, controller } = setup();
    const land = zones.createInstance("forest", "p1", "hand");
    state.turn.phase = "main";
    const result = controller.dispatch("p1", { type: "play_land", instanceId: land.instanceId });
    expect(result.ok).toBe(true);
    expect(land.zone).toBe("battlefield");
    expect(state.getPlayer("p1").landsPlayedThisTurn).toBe(1);
    expect(controller.getLegalActions("p1").some(a => a.type === "play_land")).toBe(false);
  });
  it("rifiuta azioni illegali senza mutare lo stato", () => {
    const { state, zones, controller } = setup();
    const land = zones.createInstance("forest", "p1", "hand");
    const before = state.snapshot();
    const result = controller.dispatch("p1", { type: "play_land", instanceId: land.instanceId });
    expect(result.ok).toBe(false);
    expect(state.snapshot()).toEqual(before);
  });
  it("non consente di giocare una carta non terra", () => {
    const { state, zones, controller } = setup();
    const artifact = zones.createInstance("artifact", "p1", "hand");
    state.turn.phase = "main";
    expect(controller.dispatch("p1", { type: "play_land", instanceId: artifact.instanceId }).ok).toBe(false);
    expect(artifact.zone).toBe("hand");
  });
  it("azzera il conteggio terre all'inizio del turno del giocatore", () => {
    const { state, zones } = setup();
    // Un TurnManager con ZoneManager e carte da pescare: con la biblioteca vuota la pescata fa perdere la partita.
    for (const playerId of ["p1", "p2"]) for (let i = 0; i < 3; i++) zones.createInstance("forest", playerId, "library");
    const turns = new TurnManager(state, { zoneManager: zones });
    state.getPlayer("p2").landsPlayedThisTurn = 1;
    for (let i = 0; i < state.phaseSequence.length; i++) turns.advancePhase();
    expect(state.turn.activePlayerId).toBe("p2");
    expect(state.getPlayer("p2").landsPlayedThisTurn).toBe(0);
  });
});


describe("Lancio controllato delle stregonerie", () => {
  it("offre e risolve una stregoneria registrata dopo il pagamento del mana", () => {
    const registry = new SpellResolverRegistry().register("bolt", ({ state, casterId }) => {
      state.getOpponent(casterId).life -= 3;
      return { events: [{ type: "test_damage", amount: 3 }] };
    });
    const { state, zones, mana, controller } = setup({ spellRegistry: registry });
    const spell = zones.createInstance("bolt", "p1", "hand");
    state.turn.phase = "main";
    mana.addMana("p1", "R", 1);
    mana.addMana("p1", "C", 1);

    expect(controller.getLegalActions("p1")).toContainEqual(expect.objectContaining({
      type: "cast_sorcery", instanceId: spell.instanceId, cardId: "bolt"
    }));
    const cast = controller.dispatch("p1", {
      type: "cast_sorcery", instanceId: spell.instanceId
    });
    expect(cast.ok).toBe(true);
    // La magia va sulla pila: il mana è pagato, ma l'effetto arriva solo quando entrambi passano la priorità.
    expect(spell.zone).toBe("hand");
    expect(state.getPlayer("p2").life).toBe(20);
    expect(state.getPlayer("p1").manaPool).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    controller.dispatch("p2", { type: "pass_priority" });
    const result = controller.dispatch("p1", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(state.getPlayer("p2").life).toBe(17);
    expect(spell.zone).toBe("graveyard");
    expect(result.events.map(event => event.type)).toContain("spell_resolved");
  });

  it("non offre carte catalog_only senza resolver", () => {
    const { state, zones, controller, mana } = setup();
    const spell = zones.createInstance("bolt", "p1", "hand");
    state.turn.phase = "main";
    mana.addMana("p1", "R", 1);
    mana.addMana("p1", "C", 1);
    expect(controller.getLegalActions("p1").some(a => a.instanceId === spell.instanceId)).toBe(false);
  });

  it("rifiuta il lancio se il mana è insufficiente senza mutare lo stato", () => {
    const registry = new SpellResolverRegistry().register("bolt", () => ({ events: [] }));
    const { state, zones, controller } = setup({ spellRegistry: registry });
    const spell = zones.createInstance("bolt", "p1", "hand");
    state.turn.phase = "main";
    const before = state.snapshot();
    const result = controller.dispatch("p1", {
      type: "cast_sorcery", instanceId: spell.instanceId
    });
    expect(result.ok).toBe(false);
    expect(state.snapshot()).toEqual(before);
  });

  it("ripristina lo stato se il resolver fallisce", () => {
    const registry = new SpellResolverRegistry().register("bolt", ({ state }) => {
      state.getPlayer("p1").life = 1;
      throw new Error("Errore simulato nel resolver");
    });
    const { state, zones, mana, controller } = setup({ spellRegistry: registry });
    const spell = zones.createInstance("bolt", "p1", "hand");
    state.turn.phase = "main";
    mana.addMana("p1", "R", 1);
    mana.addMana("p1", "C", 1);
    expect(controller.dispatch("p1", { type: "cast_sorcery", instanceId: spell.instanceId }).ok).toBe(true);
    controller.dispatch("p2", { type: "pass_priority" });
    // Il resolver gira alla risoluzione e lancia un errore dopo aver modificato la vita di p1.
    const result = controller.dispatch("p1", { type: "pass_priority" });
    expect(result.ok).toBe(false);
    // Gli effetti parziali del resolver non restano applicati; la magia difettosa lascia la pila.
    expect(state.getPlayer("p1").life).toBe(20);
    expect(spell.zone).toBe("hand");
    // L'oggetto difettoso viene rimosso dalla pila: la partita non resta bloccata.
    expect(state.priority.stack).toHaveLength(0);
    expect(state.priority.consecutivePasses).toBe(0);
    expect(state.log.some(event => event.type === "stack_item_failed")).toBe(true);
    expect(controller.dispatch("p1", { type: "pass_priority" }).ok).toBe(true);
  });
});
