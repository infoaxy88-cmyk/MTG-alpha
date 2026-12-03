import { describe, expect, it, vi } from "vitest";
import { PhaseLegalActionSelection, PhaseLegalActionSelectionError } from "../src/integration/PhaseLegalActionSelection.js";

describe("Phase legal action selection v0.34", () => {
  it("submits the exact selected action with its actor and source revision", async () => {
    const result = { revision: 5, result: { status: "applied" }, state: { turn: 2 } };
    const bridge = { applyAction: vi.fn(async () => result) };
    const selection = new PhaseLegalActionSelection(bridge);
    const action = { type: "play_land", card_id: 17, extra: { zone: "hand" } };
    selection.setSnapshot({ sessionId: "phase-1", playerId: 0, revision: 4, actions: [{ type: "PassPriority" }, action] });
    await expect(selection.submit(1)).resolves.toBe(result);
    expect(bridge.applyAction).toHaveBeenCalledWith("phase-1", { actor: 0, action }, 4);
    expect(selection.actions).toEqual([]);
  });

  it("does not call the bridge for an invalid action index", async () => {
    const bridge = { applyAction: vi.fn() };
    const selection = new PhaseLegalActionSelection(bridge);
    selection.setSnapshot({ sessionId: "phase-1", playerId: 0, revision: 1, actions: [{ type: "PassPriority" }] });
    await expect(selection.submit(2)).rejects.toMatchObject({ code: "INVALID_ACTION_INDEX" });
    expect(bridge.applyAction).not.toHaveBeenCalled();
  });

  it("preserves the snapshot when Phase rejects the submitted action", async () => {
    const bridge = { applyAction: vi.fn(async () => { throw Object.assign(new Error("rejected"), { code: "PHASE_ACTION_REJECTED" }); }) };
    const selection = new PhaseLegalActionSelection(bridge);
    selection.setSnapshot({ sessionId: "phase-1", playerId: 1, revision: 3, actions: [{ type: "PassPriority" }] });
    await expect(selection.submit(0)).rejects.toMatchObject({ code: "PHASE_ACTION_REJECTED" });
    expect(selection.actions).toHaveLength(1);
    expect(selection.revision).toBe(3);
  });

  it("rejects malformed legal-action snapshots", () => {
    const selection = new PhaseLegalActionSelection({ applyAction: vi.fn() });
    expect(() => selection.setSnapshot({ sessionId: "phase-1", playerId: 300, revision: 1, actions: [] }))
      .toThrowError(PhaseLegalActionSelectionError);
  });
});
