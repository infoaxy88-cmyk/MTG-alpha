import { describe, expect, it } from "vitest";
import { canPayWithSources, getHandStatuses, getManaSources, parseManaCost } from "../src/ui/PlayableHelpers.js";

describe("PlayableHelpers", () => {
  it("parses mana costs", () => {
    expect(parseManaCost("{3}{W}{W}")).toEqual({ generic: 3, colored: ["W", "W"] });
    expect(parseManaCost(null)).toEqual({ generic: 0, colored: [] });
  });

  it("pays with pool plus untapped sources", () => {
    expect(canPayWithSources("{1}{G}", {}, [["G"], ["G"]])).toBe(true);
    expect(canPayWithSources("{1}{G}", {}, [["G"]])).toBe(false);
    expect(canPayWithSources("{1}{G}", { G: 1 }, [["W"]])).toBe(true);
    expect(canPayWithSources("{U}{U}", {}, [["U"], ["G"]])).toBe(false);
    expect(canPayWithSources("{W}{U}", {}, [["W", "U"], ["W"]])).toBe(true);
    expect(canPayWithSources("{X}{R}", { R: 5 }, [])).toBe(false);
    expect(canPayWithSources("{0}", {}, [])).toBe(true);
  });

  it("collects one source per permanent from the legal actions", () => {
    const sources = getManaSources([
      { type: "tap_basic_land_for_mana", instanceId: "a", color: "G" },
      { type: "activate_ability", instanceId: "b", chosenColor: "G" },
      { type: "activate_ability", instanceId: "b", chosenColor: "W" },
      { type: "play_land", instanceId: "c" }
    ]);
    expect(sources).toEqual([["G"], ["G", "W"]]);
  });

  it("classifies hand cards as playable, soon or blocked", () => {
    const defs = { land: { type: "Basic Land — Forest" }, bear: { type: "Creature — Bear", manaCost: "{1}{G}" }, angel: { type: "Creature — Angel", manaCost: "{3}{W}{W}" } };
    const state = { turn: { activePlayerId: "h", phase: "main" }, priority: { open: false }, getPlayer: () => ({ manaPool: {} }) };
    const hand = ["land", "bear", "angel"].map(id => ({ instanceId: id, def: id }));
    const actions = [{ type: "play_land", instanceId: "land" }, { type: "tap_basic_land_for_mana", instanceId: "f1", color: "G" }, { type: "tap_basic_land_for_mana", instanceId: "f2", color: "G" }];
    const map = getHandStatuses({ state, actions, hand, getDefinition: i => defs[i.def], playerId: "h" });
    expect(map.get("land").status).toBe("playable");
    expect(map.get("bear").status).toBe("soon");
    expect(map.get("angel").status).toBe("blocked");
  });

  it("stays neutral when it is not your main phase or you cannot act", () => {
    const state = { turn: { activePlayerId: "ai", phase: "main" }, priority: { open: false }, getPlayer: () => ({ manaPool: {} }) };
    const hand = [{ instanceId: "x" }];
    const defs = () => ({ type: "Creature", manaCost: "{G}" });
    expect(getHandStatuses({ state, actions: [{ type: "pass_priority" }], hand, getDefinition: defs, playerId: "h" }).size).toBe(0);
    expect(getHandStatuses({ state, actions: [], hand, getDefinition: defs, playerId: "h" }).size).toBe(0);
  });

  it("marks a paid-for card without action as blocked (missing target)", () => {
    const state = { turn: { activePlayerId: "h", phase: "main" }, priority: { open: false }, getPlayer: () => ({ manaPool: { G: 1 } }) };
    const map = getHandStatuses({ state, actions: [{ type: "advance_phase" }], hand: [{ instanceId: "a" }], getDefinition: () => ({ type: "Enchantment — Aura", manaCost: "{G}" }), playerId: "h" });
    expect(map.get("a").status).toBe("blocked");
  });
});
