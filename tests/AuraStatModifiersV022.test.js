import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { getEffectiveStats } from "../src/engine/CombatStats.js";

const cards = [
  { id: "LEA-024", name: "Holy Strength", type: "Enchantment — Aura", color: ["W"], manaCost: "{W}", originalText: "Target creature gains +1/+2." },
  { id: "LEA-131", name: "Unholy Strength", type: "Enchantment — Aura", color: ["B"], manaCost: "{B}", originalText: "Target creature gains +2/+1." },
  { id: "LEA-213", name: "Regeneration", type: "Enchantment — Aura", color: ["G"], manaCost: "{1}{G}", originalText: "{G} Target creature regenerates." },
  { id: "TEST-BEAR", name: "Grizzly Bears", type: "Creature — Bear", color: ["G"], power: 2, toughness: 2 },
  { id: "LEA-043", name: "White Knight", type: "Creature — Human Knight", color: ["W"], power: 2, toughness: 2, abilities: ["First strike", "Protection"] }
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
function resolveTop(env) {
  env.controller.dispatch("p2", { type: "pass_priority" });
  return env.controller.dispatch("p1", { type: "pass_priority" });
}
function castAura(env, cardId, creature) {
  const aura = env.zones.createInstance(cardId, "p1", "hand");
  const color = cardId === "LEA-024" ? "W" : "B";
  env.mana.addMana("p1", color, 1);
  const action = env.controller.getLegalActions("p1").find(item => item.type === "cast_permanent" &&
    item.instanceId === aura.instanceId && item.target?.instanceId === creature.instanceId);
  expect(action).toBeTruthy();
  expect(env.controller.dispatch("p1", action).ok).toBe(true);
  resolveTop(env);
  return aura;
}

describe("Alpha Aura static modifiers v0.22", () => {
  it("applica Holy Strength +1/+2 alla risoluzione e rimuove il bonus quando l'Aura lascia il campo", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = castAura(env, "LEA-024", bear);
    expect(aura.attachedToInstanceId).toBe(bear.instanceId);
    expect(getEffectiveStats(bear, db.getById(bear.cardId))).toEqual({ power: 3, toughness: 4 });
    env.zones.move(aura.instanceId, "graveyard");
    expect(getEffectiveStats(bear, db.getById(bear.cardId))).toEqual({ power: 2, toughness: 2 });
    expect(bear.modifiers).toHaveLength(0);
  });

  it("applica Unholy Strength +2/+1 alla creatura incantata", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = castAura(env, "LEA-131", bear);
    expect(aura.attachedToInstanceId).toBe(bear.instanceId);
    expect(getEffectiveStats(bear, db.getById(bear.cardId))).toEqual({ power: 4, toughness: 3 });
  });

  it("rimuove il bonus e manda l'Aura al cimitero quando la creatura incantata lascia il campo", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const aura = castAura(env, "LEA-024", bear);
    env.zones.move(bear.instanceId, "graveyard");
    expect(aura.zone).toBe("graveyard");
    expect(bear.modifiers).toHaveLength(0);
  });

  it("non offre Unholy Strength come bersaglio per White Knight protetto dal nero", () => {
    const env = setup();
    const knight = env.zones.createInstance("LEA-043", "p2", "battlefield");
    const aura = env.zones.createInstance("LEA-131", "p1", "hand");
    env.mana.addMana("p1", "B", 1);
    const actions = env.controller.getLegalActions("p1").filter(item => item.type === "cast_permanent" && item.instanceId === aura.instanceId);
    expect(actions).toHaveLength(0);
    expect(knight.zone).toBe("battlefield");
  });

  it("mantiene distinti i bonus di due Aura e rimuove soltanto quello della fonte rimossa", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    const holy = castAura(env, "LEA-024", bear);
    // Close the post-resolution priority window before starting a new main-phase action.
    expect(env.controller.dispatch("p1", { type: "pass_priority" }).ok).toBe(true);
    expect(env.controller.dispatch("p2", { type: "pass_priority" }).ok).toBe(true);
    const unholy = env.zones.createInstance("LEA-131", "p1", "hand");
    env.mana.addMana("p1", "B", 1);
    const action = env.controller.getLegalActions("p1").find(item => item.type === "cast_permanent" && item.instanceId === unholy.instanceId && item.target?.instanceId === bear.instanceId);
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    resolveTop(env);
    expect(getEffectiveStats(bear, db.getById(bear.cardId))).toEqual({ power: 5, toughness: 5 });
    env.zones.move(holy.instanceId, "graveyard");
    expect(getEffectiveStats(bear, db.getById(bear.cardId))).toEqual({ power: 4, toughness: 3 });
  });
});
