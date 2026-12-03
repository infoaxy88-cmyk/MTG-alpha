import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { GameController } from "../src/engine/GameController.js";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { runDemoAiTurn } from "../src/engine/DemoAiRunner.js";
import cardData from "../src/data/cards-alpha.json";

function setup() {
  const database = new CardDatabase(cardData);
  const state = new GameState({ players: [{ id: "human" }, { id: "ai" }], activePlayerId: "ai" });
  const zones = new ZoneManager(state, database);
  const mana = new ManaManager(state);
  const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana });
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
  const dispatch = (playerId, action) => controller.dispatch(playerId, action).ok;
  const chooseAiAction = actions => {
    const find = type => actions.find(action => action.type === type);
    if (state.priority.open && state.priority.playerId === "ai") return find("pass_priority");
    if (state.turn.phase === "declare_attackers") return null;
    if (state.turn.phase === "declare_blockers" && state.getOpponent(state.turn.activePlayerId)?.id === "ai") return find("finish_blockers");
    if (state.pendingUpkeep.length) return find("pay_upkeep") ?? find("decline_upkeep");
    if (state.turn.phase === "discard") return find("discard_card");
    if (state.turn.phase === "main") {
      return find("play_land") ?? find("tap_basic_land_for_mana") ??
        actions.filter(action => action.type === "cast_permanent").sort((a, b) => 0)[0] ?? find("advance_phase");
    }
    return find("advance_phase");
  };
  return { database, state, zones, controller, dispatch, chooseAiAction };
}

describe("v0.38 — AI turn lifecycle regression fixes", () => {
  it("allows casting a {G} creature after tapping one Forest", () => {
    const { database, state, zones, controller } = setup();
    state.turn.activePlayerId = "human";
    state.turn.phase = "main";
    state.turn.phaseIndex = state.phaseSequence.indexOf("main");
    const forest = zones.createInstance(database.getByName("Forest")[0].id, "human", "hand");
    const elf = zones.createInstance(database.getByName("Llanowar Elves")[0].id, "human", "hand");
    expect(controller.dispatch("human", { type: "play_land", instanceId: forest.instanceId }).ok).toBe(true);
    const tap = controller.getLegalActions("human").find(action => action.type === "tap_basic_land_for_mana");
    expect(tap?.color).toBe("G");
    expect(controller.dispatch("human", tap).ok).toBe(true);
    expect(controller.getLegalActions("human").some(action => action.type === "cast_permanent" && action.instanceId === elf.instanceId)).toBe(true);
  });

  it("automatically completes an AI turn when the human has no responses or blockers and no discard is required", () => {
    const { state, controller, dispatch, chooseAiAction } = setup();
    state.turn.phase = "main";
    state.turn.phaseIndex = state.phaseSequence.indexOf("main");
    const result = runDemoAiTurn({ state, controller, aiPlayerId: "ai", humanPlayerId: "human", dispatch, chooseAiAction });
    expect(result.reason).toBe("human_turn");
    expect(state.turn.activePlayerId).toBe("human");
    expect(state.turn.phase).toBe("untap");
    expect(state.priority.open).toBe(false);
  });

  it("discards down to seven, then advances instead of stalling", () => {
    const { database, state, zones, controller, dispatch, chooseAiAction } = setup();
    state.turn.phase = "main";
    state.turn.phaseIndex = state.phaseSequence.indexOf("main");
    const card = database.getByName("Mons's Goblin Raiders")[0];
    for (let i = 0; i < 8; i++) zones.createInstance(card.id, "ai", "hand");
    const result = runDemoAiTurn({ state, controller, aiPlayerId: "ai", humanPlayerId: "human", dispatch, chooseAiAction });
    expect(result.reason).toBe("human_turn");
    expect(state.getPlayer("ai").zones.hand).toHaveLength(7);
    expect(state.getPlayer("ai").zones.graveyard).toHaveLength(1);
    expect(state.turn.activePlayerId).toBe("human");
  });
});
