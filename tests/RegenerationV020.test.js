import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { EffectEngine } from "../src/engine/EffectEngine.js";

const cards = [
  { id: "LEA-017", name: "Death Ward", type: "Instant", color: ["W"], manaCost: "{W}", originalText: "Regenerates target creature." },
  { id: "LEA-123", name: "Royal Assassin", type: "Creature — Human Assassin", color: ["B"], power: 1, toughness: 1, originalText: "Tap to destroy any tapped creature." },
  { id: "LEA-161", name: "Lightning Bolt", type: "Instant", color: ["R"], manaCost: "{R}", originalText: "Lightning Bolt does 3 damage to one target." },
  { id: "LEA-073", name: "Prodigal Sorcerer", type: "Creature — Human Wizard", color: ["U"], power: 1, toughness: 1 },
  { id: "TEST-ATTACKER", name: "Test Attacker", type: "Creature", color: ["R"], power: 3, toughness: 3 },
  { id: "TEST-BEAR", name: "Test Bear", type: "Creature", color: ["G"], power: 2, toughness: 2 }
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
function passTwice(controller) {
  controller.dispatch("p2", { type: "pass_priority" });
  return controller.dispatch("p1", { type: "pass_priority" });
}
function castDeathWard({ zones, mana, controller }, creature) {
  const ward = zones.createInstance("LEA-017", "p1", "hand");
  mana.addMana("p1", "W", 1);
  controller.priorityManager.openWindow("test", "p1");
  const action = controller.getLegalActions("p1").find(item => item.type === "cast_instant" && item.instanceId === ward.instanceId && item.target?.instanceId === creature.instanceId);
  expect(action).toBeTruthy();
  expect(controller.dispatch("p1", action).ok).toBe(true);
  const result = passTwice(controller);
  expect(result.events.some(event => event.type === "regeneration_shield_granted")).toBe(true);
}

describe("Rigenerazione v0.20", () => {
  it("Death Ward assegna uno scudo e Royal Assassin non distrugge la creatura protetta", () => {
    const env = setup();
    const assassin = env.zones.createInstance("LEA-123", "p1", "battlefield");
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    bear.tapped = true;
    castDeathWard(env, bear);
    expect(bear.regenerationShields).toBe(1);

    const action = env.controller.getLegalActions("p1").find(item => item.type === "activate_ability" && item.instanceId === assassin.instanceId && item.target?.instanceId === bear.instanceId);
    expect(action).toBeTruthy();
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    const result = passTwice(env.controller);
    expect(result.events.some(event => event.type === "creature_regenerated" && event.instanceId === bear.instanceId)).toBe(true);
    expect(bear.zone).toBe("battlefield");
    expect(bear.tapped).toBe(true);
    expect(bear.regenerationShields).toBe(0);
  });

  it("Death Ward sostituisce una distruzione da danno letale e rimuove il danno marcato", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    castDeathWard(env, bear);
    const bolt = env.zones.createInstance("LEA-161", "p1", "hand");
    env.mana.addMana("p1", "R", 1);
    const action = env.controller.getLegalActions("p1").find(item => item.type === "cast_instant" && item.instanceId === bolt.instanceId && item.target?.instanceId === bear.instanceId);
    expect(action).toBeTruthy();
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    const result = passTwice(env.controller);
    expect(result.events.some(event => event.type === "creature_regenerated" && event.instanceId === bear.instanceId)).toBe(true);
    expect(bear.zone).toBe("battlefield");
    expect(bear.markedDamage).toBe(0);
    expect(bear.tapped).toBe(true);
  });

  it("uno scudo non sostituisce il passaggio in cimitero per toughness zero", () => {
    const env = setup();
    const mage = env.zones.createInstance("LEA-073", "p1", "battlefield");
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    bear.regenerationShields = 1;
    bear.modifiers.push({ power: 0, toughness: -2, duration: "permanent" });
    env.state.turn.number = 3;
    const action = env.controller.getLegalActions("p1").find(item => item.type === "activate_ability" && item.instanceId === mage.instanceId && item.target?.instanceId === bear.instanceId);
    expect(action).toBeTruthy();
    expect(env.controller.dispatch("p1", action).ok).toBe(true);
    const result = passTwice(env.controller);
    expect(result.events.some(event => event.type === "creature_put_into_graveyard_zero_toughness" && event.instanceId === bear.instanceId)).toBe(true);
    expect(bear.zone).toBe("graveyard");
    expect(bear.regenerationShields).toBe(0);
  });

  it("la rigenerazione da danno di combattimento TAPpa e rimuove il bloccante dal combattimento", () => {
    const env = setup();
    env.state.turn.number = 3;
    env.state.turn.phase = "declare_attackers";
    const attacker = env.zones.createInstance("TEST-ATTACKER", "p1", "battlefield");
    const blocker = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    attacker.enteredBattlefieldTurn = 1;
    blocker.regenerationShields = 1;

    const attack = env.controller.getLegalActions("p1").find(item => item.type === "declare_attacker" && item.instanceId === attacker.instanceId);
    expect(env.controller.dispatch("p1", attack).ok).toBe(true);
    env.controller.dispatch("p1", { type: "finish_attackers" });
    env.controller.dispatch("p2", { type: "pass_priority" });
    env.controller.dispatch("p1", { type: "pass_priority" });
    const block = env.controller.getLegalActions("p2").find(item => item.type === "declare_blocker" && item.blockerInstanceId === blocker.instanceId);
    expect(env.controller.dispatch("p2", block).ok).toBe(true);
    env.controller.dispatch("p2", { type: "finish_blockers" });
    env.controller.dispatch("p1", { type: "pass_priority" });
    const result = env.controller.dispatch("p2", { type: "pass_priority" });

    expect(result.events.some(event => event.type === "creature_regenerated" && event.instanceId === blocker.instanceId)).toBe(true);
    expect(blocker.zone).toBe("battlefield");
    expect(blocker.tapped).toBe(true);
    expect(blocker.markedDamage).toBe(0);
  });

  it("l'effetto generico destroy rispetta uno scudo di rigenerazione", () => {
    const env = setup();
    const bear = env.zones.createInstance("TEST-BEAR", "p2", "battlefield");
    bear.regenerationShields = 1;
    const engine = new EffectEngine({ gameState: env.state, zoneManager: env.zones });
    const result = engine.execute([{ type: "destroy", target: "target" }], { targets: [bear.instanceId] });
    expect(result.events.some(event => event.type === "creature_regenerated" && event.instanceId === bear.instanceId)).toBe(true);
    expect(bear.zone).toBe("battlefield");
    expect(bear.tapped).toBe(true);
  });

});
