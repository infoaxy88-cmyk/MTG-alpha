import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { EffectEngine } from "../src/engine/EffectEngine.js";
import { SpellResolverRegistry } from "../src/engine/SpellResolverRegistry.js";

const definitions = [
  { id: "creature", name: "Test Creature", type: "Creature", power: "2", toughness: "2" },
  { id: "spell", name: "Test Spell", type: "Sorcery" }
];
const db = { getById: id => definitions.find(card => card.id === id) ?? null };
function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  const zones = new ZoneManager(state, db);
  const effects = new EffectEngine({ gameState: state, zoneManager: zones });
  return { state, zones, effects };
}

describe("EffectEngine", () => {
  it("applica danno e guadagno vita ai giocatori", () => {
    const { state, effects } = setup();
    const result = effects.execute([
      { type: "damage", amount: 3, player: "opponent" },
      { type: "gain_life", amount: 2, player: "caster" }
    ], { casterId: "p1" });
    expect(state.getPlayer("p2").life).toBe(17);
    expect(state.getPlayer("p1").life).toBe(22);
    expect(result.events.map(e => e.type)).toEqual(["damage_dealt", "life_gained"]);
  });

  it("pesca carte dalla cima della biblioteca", () => {
    const { state, zones, effects } = setup();
    const first = zones.createInstance("spell", "p1", "library");
    zones.createInstance("creature", "p1", "library");
    effects.execute([{ type: "draw", count: 1, player: "caster" }], { casterId: "p1" });
    expect(state.getPlayer("p1").zones.hand).toEqual([first.instanceId]);
    expect(state.getPlayer("p1").zones.library).toHaveLength(1);
  });

  it("distrugge, tappa e modifica un permanente bersaglio", () => {
    const { state, zones, effects } = setup();
    const creature = zones.createInstance("creature", "p1", "battlefield");
    effects.execute([
      { type: "tap", targets: [creature.instanceId] },
      { type: "modify_stats", targets: [creature.instanceId], power: 1, toughness: 2 },
      { type: "destroy", targets: [creature.instanceId] }
    ], { casterId: "p1" });
    expect(creature.zone).toBe("graveyard");
    expect(state.getPlayer("p1").zones.battlefield).toHaveLength(0);
    expect(state.getPlayer("p1").zones.graveyard).toContain(creature.instanceId);
  });

  it("consente di registrare una sequenza riutilizzabile per una carta", () => {
    const { state, zones, effects } = setup();
    const registry = new SpellResolverRegistry();
    effects.register(registry, "spell", [{ type: "lose_life", amount: 2, player: "opponent" }]);
    const spell = zones.createInstance("spell", "p1", "hand");
    const result = registry.resolve("spell", { state, card: db.getById("spell"), instance: spell, casterId: "p1" });
    expect(state.getPlayer("p2").life).toBe(18);
    expect(result.events[0].type).toBe("life_lost");
  });

  it("rifiuta un target fuori dal campo di battaglia", () => {
    const { zones, effects } = setup();
    const card = zones.createInstance("creature", "p1", "hand");
    expect(() => effects.execute([{ type: "destroy", targets: [card.instanceId] }], { casterId: "p1" })).toThrow(/non presente sul campo/);
  });
});
