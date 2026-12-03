import { describe, expect, it } from "vitest";
import { formatPhaseState, summarizePhaseActions } from "../src/integration/PhaseStatePresenter.js";

describe("Phase state presenter v0.33", () => {
  it("preserves the complete native state projection", () => {
    const state = { state: { turn: 1, active_player: 0 }, derived: { phase: "main" } };
    expect(JSON.parse(formatPhaseState(state))).toEqual(state);
  });

  it("summarizes the legal-action response without changing actions", () => {
    const actions = [{ type: "pass_priority" }, { type: "play_land", card_id: 7 }];
    const output = summarizePhaseActions(actions, 0, 3);
    expect(output).toContain("Giocatore: 0");
    expect(output).toContain("Revisione: 3");
    expect(output).toContain("Azioni disponibili: 2");
    expect(JSON.parse(output.slice(output.indexOf("[")))).toEqual(actions);
  });

  it("reports non-serializable state clearly", () => {
    const circular = {}; circular.self = circular;
    expect(() => formatPhaseState(circular)).toThrow("Stato Phase non serializzabile");
  });
});
