import { describe, it, expect, vi } from "vitest";
import { PhaseWasmBridge } from "../src/integration/PhaseWasmBridge.js";

describe("Phase game bootstrap v0.29", () => {
  it("loads card data, initializes and exposes state/actions", async () => {
    const wasm = {
      load_card_database: vi.fn(() => 295),
      canonicalCardNames: vi.fn(names => names),
      initialize_game: vi.fn(() => ({ ok: true })),
      get_game_state: vi.fn(() => ({ turn: 1, phase: "Beginning" })),
      get_legal_actions_for_viewer_js: vi.fn(() => [{ type: "pass_priority" }]),
      submit_action: vi.fn(() => ({ ok: true })),
      clear_game_state: vi.fn()
    };
    const bridge = new PhaseWasmBridge(wasm);
    const session = await bridge.createGame({ cardDatabaseJson: '{"cards":[]}', deckData: { player: { main_deck: ["Alpha One"] }, opponent: { main_deck: ["Alpha Two"] } }, playerCount: 2 });
    expect(session.loadedCardCount).toBe(295);
    expect(wasm.initialize_game).toHaveBeenCalledOnce();
    expect(wasm.get_game_state()).toEqual({ turn: 1, phase: "Beginning" });
    expect((await bridge.getLegalActions(session.sessionId, 0)).actions).toEqual([{ type: "pass_priority" }]);
  });

  it("does not start without native Phase deck data", async () => {
    const wasm = { load_card_database: () => 295, canonicalCardNames: names => names, initialize_game: vi.fn(), get_legal_actions_for_viewer_js: () => [], submit_action: () => ({}), get_game_state: () => ({}), clear_game_state: vi.fn() };
    const bridge = new PhaseWasmBridge(wasm);
    await expect(bridge.createGame({ cardDatabaseJson: "{}" })).rejects.toMatchObject({ code: "PHASE_DECK_DATA_REQUIRED" });
    expect(wasm.initialize_game).not.toHaveBeenCalled();
  });
});
