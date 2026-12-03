import { describe, it, expect, vi } from "vitest";
import { PhaseWasmBridge, PhaseWasmBridgeError } from "../src/integration/PhaseWasmBridge.js";

function mockWasm() {
  return {
    load_card_database: vi.fn(() => 295),
    initialize_game: vi.fn(() => ({ events: [], waiting_for: { type: "priority" } })),
    get_legal_actions_for_viewer_js: vi.fn(() => ({ actions: [{ type: "PassPriority" }], autoPassRecommended: false })),
    submit_action: vi.fn(() => ({ events: [{ type: "priority_passed" }], waiting_for: { type: "priority" } })),
    get_game_state: vi.fn(() => ({ state: { turn: 1 }, derived: {} })),
    clear_game_state: vi.fn(),
    canonicalCardNames: vi.fn(names => names)
  };
}

const config = {
  cardDatabaseJson: '{"cards":[]}', deckData: { player: { main_deck: ["Alpha One"] }, opponent: { main_deck: ["Alpha Two"] } }, seed: 7,
  formatConfig: null, matchConfig: null, playerCount: 2, firstPlayer: 0
};

describe("PhaseWasmBridge v0.24", () => {
  it("fails closed if the generated WASM exports are incomplete", () => {
    expect(() => new PhaseWasmBridge({})).toThrowError(PhaseWasmBridgeError);
    expect(() => new PhaseWasmBridge({})).toThrow(/initialize_game/);
  });
  it("requires a Phase-format card database rather than passing Alpha JSON blindly", async () => {
    const wasm = mockWasm();
    const bridge = new PhaseWasmBridge(wasm);
    await expect(bridge.createGame({})).rejects.toMatchObject({ code: "PHASE_CARD_DATABASE_REQUIRED" });
    expect(wasm.initialize_game).not.toHaveBeenCalled();
  });
  it("loads card data and initializes with the real Phase WASM entry point", async () => {
    const wasm = mockWasm();
    const bridge = new PhaseWasmBridge(wasm);
    const result = await bridge.createGame(config);
    expect(wasm.load_card_database).toHaveBeenCalledWith(config.cardDatabaseJson);
    expect(wasm.initialize_game).toHaveBeenCalledWith(config.deckData, 7, null, null, 2, 0);
    expect(result).toMatchObject({ revision: 1, loadedCardCount: 295 });
  });
  it("rejects Alpha names that Phase cannot resolve before game initialization", async () => {
    const wasm = mockWasm();
    wasm.canonicalCardNames.mockReturnValue([null, "Alpha Two"]);
    const bridge = new PhaseWasmBridge(wasm);
    await expect(bridge.createGame({ ...config, deckData: { player: { main_deck: ["Unknown"] }, opponent: { main_deck: ["Alpha Two"] } } }))
      .rejects.toMatchObject({ code: "PHASE_CARDS_UNRESOLVED" });
    expect(wasm.initialize_game).not.toHaveBeenCalled();
  });
  it("returns viewer-scoped legal actions and keeps a local revision", async () => {
    const wasm = mockWasm();
    const bridge = new PhaseWasmBridge(wasm);
    const { sessionId } = await bridge.createGame(config);
    await expect(bridge.getLegalActions(sessionId, "0")).resolves.toMatchObject({ revision: 1, actions: [{ type: "PassPriority" }] });
    expect(wasm.get_legal_actions_for_viewer_js).toHaveBeenCalledWith(0);
  });
  it("submits Phase-native actions and advances revision only after the call returns", async () => {
    const wasm = mockWasm();
    const bridge = new PhaseWasmBridge(wasm);
    const { sessionId } = await bridge.createGame(config);
    const result = await bridge.applyAction(sessionId, { actor: 0, action: { type: "PassPriority" } }, 1);
    expect(wasm.submit_action).toHaveBeenCalledWith(0, { type: "PassPriority" });
    expect(result).toMatchObject({ revision: 2, state: { state: { turn: 1 } } });
  });
  it("does not advance the adapter revision when Phase rejects an action", async () => {
    const wasm = mockWasm();
    wasm.submit_action.mockReturnValue({ status: "rejected", rejection: { code: "NotActivePlayer" } });
    const bridge = new PhaseWasmBridge(wasm);
    const { sessionId } = await bridge.createGame(config);
    await expect(bridge.applyAction(sessionId, { actor: 0, action: { type: "PassPriority" } }, 1))
      .rejects.toMatchObject({ code: "PHASE_ACTION_REJECTED" });
    expect(bridge.revision).toBe(1);
    expect(wasm.get_game_state).not.toHaveBeenCalled();
  });
  it("refuses an initialization error envelope without creating a local session", async () => {
    const wasm = mockWasm();
    wasm.initialize_game.mockReturnValue({ error: true, reasons: ["bad deck"] });
    const bridge = new PhaseWasmBridge(wasm);
    await expect(bridge.createGame(config)).rejects.toMatchObject({ code: "PHASE_INITIALIZATION_REJECTED" });
    expect(bridge.sessionId).toBeNull();
  });
  it("clears the singleton WASM game when resetting the bridge", async () => {
    const wasm = mockWasm();
    const bridge = new PhaseWasmBridge(wasm);
    await bridge.createGame(config);
    bridge.reset();
    expect(wasm.clear_game_state).toHaveBeenCalledOnce();
    expect(bridge.sessionId).toBeNull();
  });
  it("rejects stale revisions and invalid sessions", async () => {
    const bridge = new PhaseWasmBridge(mockWasm());
    const { sessionId } = await bridge.createGame(config);
    await expect(bridge.applyAction(sessionId, { actor: 0, action: {} }, 0)).rejects.toMatchObject({ code: "STALE_REVISION" });
    await expect(bridge.getLegalActions("other-session", 0)).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });
});
