import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "LEA-213", name: "Regeneration", type: "Enchantment — Aura", color: ["G"], manaCost: "{1}{G}", originalText: "{G} Target creature regenerates." },
  { id: "TEST-BEAR", name: "Grizzly Bears", type: "Creature — Bear", color: ["G"], power: 2, toughness: 2 },
  { id: "TEST-BOLT", name: "Lightning Bolt", type: "Instant", color: ["R"], power: null, toughness: null }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const mana = new ManaManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: mana });
  state.turn.phase = "main";
  state.turn.number = 2;
  return { state, zones, mana, controller };
}
function passStack(env) {
  env.controller.dispatch("p2", { type: "pass_priority" });
  return env.controller.dispatch("p1", { type: "pass_priority" });
}

describe("Aura Regeneration v0.21", () => {
  it("lancia Regeneration scegliendo una creatura e la mette sul campo collegata", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = env.zones.createInstance("LEA-213", "p1", "hand");
    env.mana.addMana("p1", "G", 1);
    env.mana.addMana("p1", "C", 1);
    const action = env.controller.getLegalActions("p1").find(a => a.type === "cast_permanent" && a.instanceId === aura.instanceId && a.target?.instanceId === bear.instanceId);
    expect(action).toBeTruthy();
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    const result = passStack(env);
    expect(result.events.some(e => e.type === "aura_attached" && e.targetInstanceId === bear.instanceId)).toBe(true);
    expect(aura.zone).toBe("battlefield");
    expect(aura.attachedToInstanceId).toBe(bear.instanceId);
  });

  it("l'abilità {G} dell'Aura assegna uno scudo di rigenerazione alla creatura incantata", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = env.zones.createInstance("LEA-213", "p1", "battlefield");
    aura.attachedToInstanceId = bear.instanceId;
    env.mana.addMana("p1", "G", 1);
    const action = env.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === aura.instanceId);
    expect(action?.target?.instanceId).toBe(bear.instanceId);
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    const result = passStack(env);
    expect(result.events.some(e => e.type === "activated_ability_resolved" && e.effect === "grant_regeneration")).toBe(true);
    expect(bear.regenerationShields).toBe(1);
    expect(bear.regenerationShieldExpirations).toEqual([env.state.turn.number]);
  });

  it("manda l'Aura al cimitero quando la creatura incantata lascia il campo", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = env.zones.createInstance("LEA-213", "p1", "battlefield");
    aura.attachedToInstanceId = bear.instanceId;
    env.zones.move(bear.instanceId, "graveyard");
    expect(aura.zone).toBe("graveyard");
    expect(aura.attachedToInstanceId).toBe(null);
  });

  it("l'abilità dell'Aura non può risolversi se l'Aura viene rimossa prima della risoluzione", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = env.zones.createInstance("LEA-213", "p1", "battlefield");
    aura.attachedToInstanceId = bear.instanceId;
    env.mana.addMana("p1", "G", 1);
    const action = env.controller.getLegalActions("p1").find(a => a.type === "activate_ability" && a.instanceId === aura.instanceId);
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    env.zones.move(aura.instanceId, "graveyard");
    const result = passStack(env);
    expect(result.events.some(e => e.type === "activated_ability_fizzled")).toBe(true);
    expect(bear.regenerationShields).toBe(0);
  });

  it("fa scadere gli scudi alla fine del turno", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    bear.regenerationShieldExpirations = [env.state.turn.number];
    bear.regenerationShields = 1;
    env.state.turn.phase = "discard";
    env.state.turn.phaseIndex = env.state.phaseSequence.indexOf("discard");
    const result = env.controller.dispatch("p1", { type: "advance_phase" });
    expect(result.ok).toBe(true);
    expect(bear.regenerationShields).toBe(0);
    expect(result.events.some(e => e.type === "regeneration_shields_expired")).toBe(true);
  });
});
