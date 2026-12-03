import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";

const db = { getById: () => ({ type: "Creature" }) };

describe("Turn lifecycle", () => {
  it("untaps permanents controlled by the active player on untap", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const zones = new ZoneManager(state, db);
    const card = zones.createInstance("c", "p1", "battlefield");
    card.tapped = true;
    const turns = new TurnManager(state, { zoneManager: zones });
    state.turn.activePlayerId = "p2";
    state.turn.phase = "end";
    state.turn.phaseIndex = state.phaseSequence.length - 1;
    const result = turns.advancePhase();
    expect(state.turn.phase).toBe("untap");
    expect(card.tapped).toBe(false);
    expect(result.events.some(e => e.type === "permanent_untapped")).toBe(true);
  });

  it("draws the top card when entering draw phase", () => {
    const state = new GameState({ players: [{ id: "p1", zones: { library: ["card-1"], hand: [], battlefield: [], graveyard: [], exile: [] } }, { id: "p2" } ] });
    state.cards["card-1"] = { instanceId: "card-1", cardId: "c", ownerId: "p1", controllerId: "p1", zone: "library", tapped: false, markedDamage: 0, counters: {}, modifiers: [], enteredBattlefieldTurn: null, summoningSick: false };
    const zones = new ZoneManager(state, db);
    const turns = new TurnManager(state, { zoneManager: zones });
    turns.advancePhase(); // upkeep
    const result = turns.advancePhase(); // draw
    expect(state.getPlayer("p1").zones.hand).toContain("card-1");
    expect(result.events.some(e => e.type === "card_drawn")).toBe(true);
  });

  it("loses when unable to draw from an empty library", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const turns = new TurnManager(state, { zoneManager: new ZoneManager(state, db) });
    turns.advancePhase();
    turns.advancePhase();
    expect(state.status).toBe("finished");
    expect(state.winnerId).toBe("p2");
  });

  it("discards explicit card instances until hand limit is met", () => {
    const hand = ["card-1", "card-2", "card-3", "card-4", "card-5", "card-6", "card-7", "card-8"];
    const state = new GameState({ players: [{ id: "p1", zones: { library: [], hand, battlefield: [], graveyard: [], exile: [] } }, { id: "p2" }] });
    for (const id of hand) state.cards[id] = { instanceId: id, cardId: "c", ownerId: "p1", controllerId: "p1", zone: "hand", tapped: false, markedDamage: 0, counters: {}, modifiers: [], enteredBattlefieldTurn: null, summoningSick: false };
    state.turn.phase = "discard";
    const zones = new ZoneManager(state, db);
    const turns = new TurnManager(state, { zoneManager: zones });
    turns.discard("p1", "card-8");
    expect(state.getPlayer("p1").zones.hand).toHaveLength(7);
    expect(state.getPlayer("p1").zones.graveyard).toContain("card-8");
  });
});
