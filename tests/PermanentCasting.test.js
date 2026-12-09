import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { getEffectiveStats } from "../src/engine/CombatStats.js";

const cards = [
  { id: "bear", name: "Grizzly Bears", type: "Creature — Bear", manaCost: "{1}{G}", power: "2", toughness: "2" },
  { id: "rock", name: "Test Artifact", type: "Artifact", manaCost: "{1}" },
  { id: "aura", name: "Test Aura", type: "Enchantment — Aura", manaCost: "{W}" }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state, { zoneManager: zones });
  const mana = new ManaManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  state.turn.phase = "main";
  return { state, zones, turns, mana, controller };
}

describe("Permanenti", () => {
  it("lancia una creatura, paga il mana e la mette sul campo sotto il controllo del lanciatore", () => {
    const { state, zones, mana, controller } = setup();
    const bear = zones.createInstance("bear", "p1", "hand");
    mana.addMana("p1", "G", 1); mana.addMana("p1", "C", 1);
    expect(controller.getLegalActions("p1")).toContainEqual(expect.objectContaining({ type: "cast_permanent", instanceId: bear.instanceId }));
    expect(controller.dispatch("p1", { type: "cast_permanent", instanceId: bear.instanceId }).ok).toBe(true);
    expect(bear.zone).toBe("hand"); // sulla pila: entra in campo solo quando la magia si risolve
    controller.dispatch("p2", { type: "pass_priority" });
    const result = controller.dispatch("p1", { type: "pass_priority" });
    expect(result.ok).toBe(true);
    expect(bear.zone).toBe("battlefield");
    expect(bear.controllerId).toBe("p1");
    expect(bear.summoningSick).toBe(true);
    expect(getEffectiveStats(bear, cards[0])).toEqual({ power: 2, toughness: 2 });
    expect(state.getPlayer("p1").manaPool).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
  });

  it("non offre Aura né permanenti senza mana sufficiente", () => {
    const { zones, controller } = setup();
    const aura = zones.createInstance("aura", "p1", "hand");
    const rock = zones.createInstance("rock", "p1", "hand");
    const actions = controller.getLegalActions("p1");
    expect(actions.some(a => a.instanceId === aura.instanceId)).toBe(false);
    expect(actions.some(a => a.instanceId === rock.instanceId)).toBe(false);
  });

  it("non consente di tappare una creatura nel turno in cui è entrata; lo consente dal turno successivo del controllore", () => {
    const { state, zones, turns, controller, mana } = setup();
    const bear = zones.createInstance("bear", "p1", "hand");
    mana.addMana("p1", "G", 1); mana.addMana("p1", "C", 1);
    controller.dispatch("p1", { type: "cast_permanent", instanceId: bear.instanceId });
    controller.dispatch("p2", { type: "pass_priority" });
    controller.dispatch("p1", { type: "pass_priority" });
    expect(bear.zone).toBe("battlefield");
    expect(controller.getLegalActions("p1").some(a => a.type === "tap_creature")).toBe(false);
    // Con la biblioteca vuota la pescata fa perdere la partita: servono carte da pescare.
    for (const playerId of ["p1", "p2"]) for (let i = 0; i < 6; i++) zones.createInstance("rock", playerId, "library");
    // Avanza fino al turno successivo del controllore (p1), dopo il turno dell'avversario.
    for (let i = 0; i < 40 && !(state.turn.number === 3 && state.turn.activePlayerId === "p1"); i++) turns.advancePhase();
    state.turn.phase = "main";
    // Dopo la risoluzione la finestra di priorità resta aperta a pila vuota: si chiude con due passaggi.
    controller.dispatch("p1", { type: "pass_priority" });
    controller.dispatch("p2", { type: "pass_priority" });
    expect(controller.getLegalActions("p1").some(a => a.type === "tap_creature" && a.instanceId === bear.instanceId)).toBe(true);
  });

  it("calcola statistiche effettive sommando i modificatori espliciti", () => {
    const instance = { modifiers: [{ power: 1, toughness: -1 }] };
    expect(getEffectiveStats(instance, cards[0])).toEqual({ power: 3, toughness: 1 });
  });
});
