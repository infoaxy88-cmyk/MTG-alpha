import { describe, it, expect, vi } from "vitest";
import { PhaseAdapter, PhaseAdapterError } from "../src/integration/PhaseAdapter.js";

function createAdapter(overrides = {}) {
  const bridge = {
    createGame: vi.fn(async () => ({ sessionId: "phase-test", revision: 1 })),
    getLegalActions: vi.fn(async () => ({ revision: 1, actions: [{ kind: "advance" }] })),
    applyAction: vi.fn(async () => ({ revision: 2, accepted: true, events: [] }))
  };
  const adapter = new PhaseAdapter({
    bridge,
    mapState: snapshot => ({ source: "alpha", snapshot }),
    mapAction: command => ({ kind: command.type }),
    mapLegalAction: action => ({ type: action.kind === "advance" ? "advance_phase" : "unknown" }),
    mapResult: response => ({ ok: response.accepted === true, events: response.events ?? [] }),
    compatibilityCheck: () => ({ compatible: true, reasons: [] }),
    ...overrides
  });
  return { adapter, bridge };
}

describe("PhaseAdapter v0.23 boundary contract", () => {
  it("requires a bridge implementing the documented methods", () => {
    expect(() => new PhaseAdapter({ bridge: {}, mapState() {}, mapAction() {}, mapLegalAction() {}, mapResult() {} }))
      .toThrowError(PhaseAdapterError);
  });

  it("refuses initialization until Alpha compatibility is explicitly approved", async () => {
    const { adapter, bridge } = createAdapter({ compatibilityCheck: () => ({ compatible: false, reasons: ["interrupt non mappati"] }) });
    await expect(adapter.initialize({ players: [] })).rejects.toMatchObject({ code: "ALPHA_COMPATIBILITY_REJECTED" });
    expect(bridge.createGame).not.toHaveBeenCalled();
  });

  it("creates a session and maps legal actions", async () => {
    const { adapter, bridge } = createAdapter();
    await expect(adapter.initialize({ players: [] })).resolves.toEqual({ sessionId: "phase-test", revision: 1 });
    await expect(adapter.getLegalActions("p1")).resolves.toEqual([{ type: "advance_phase" }]);
    expect(bridge.getLegalActions).toHaveBeenCalledWith("phase-test", "p1");
  });

  it("rejects commands absent from the latest legal action list", async () => {
    const { adapter, bridge } = createAdapter();
    await adapter.initialize({ players: [] });
    await adapter.getLegalActions("p1");
    await expect(adapter.dispatch("p1", { type: "play_land", instanceId: "x" }))
      .resolves.toMatchObject({ ok: false, code: "ILLEGAL_ACTION" });
    expect(bridge.applyAction).not.toHaveBeenCalled();
  });

  it("sends legal commands with optimistic revision and invalidates cached actions", async () => {
    const { adapter, bridge } = createAdapter();
    await adapter.initialize({ players: [] });
    await adapter.getLegalActions("p1");
    await expect(adapter.dispatch("p1", { type: "advance_phase" })).resolves.toEqual({ ok: true, events: [] });
    expect(bridge.applyAction).toHaveBeenCalledWith("phase-test", { kind: "advance_phase" }, 1);
    await expect(adapter.dispatch("p1", { type: "advance_phase" })).rejects.toMatchObject({ code: "LEGAL_ACTIONS_NOT_LOADED" });
  });

  it("rejects a stale revision returned by applyAction", async () => {
    const { adapter } = createAdapter({ bridge: {
      createGame: async () => ({ sessionId: "s", revision: 4 }),
      getLegalActions: async () => ({ revision: 4, actions: [{ kind: "advance" }] }),
      applyAction: async () => ({ revision: 4 })
    } });
    await adapter.initialize({});
    await adapter.getLegalActions("p1");
    await expect(adapter.dispatch("p1", { type: "advance_phase" })).rejects.toMatchObject({ code: "STALE_REVISION" });
  });
});
