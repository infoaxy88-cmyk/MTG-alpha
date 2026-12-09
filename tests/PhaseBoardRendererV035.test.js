import { describe, expect, it } from "vitest";
import { projectPhaseBoard } from "../src/integration/PhaseBoardRenderer.js";

describe("Phase board projection v0.35", () => {
  it("projects player scalar fields and native zones without changing source", () => {
    const input = { state: { turn: 3, players: [{ name: "Player One", life: 20, hand: [{ name: "Forest" }], battlefield: [] }] }, derived: {} };
    const before = JSON.stringify(input);
    const model = projectPhaseBoard(input);
    expect(model.players).toHaveLength(1);
    expect(model.players[0].label).toBe("Player One");
    expect(model.players[0].zones.map(zone => zone.name)).toEqual(["hand", "battlefield"]);
    expect(model.players[0].zones[0].items[0].label).toBe("Forest");
    expect(JSON.stringify(input)).toBe(before);
  });

  it("supports direct state projections without a wrapper", () => {
    const model = projectPhaseBoard({ players: [{ id: 0, life: 18, graveyard: ["Card A"] }], stack: ["spell"] });
    expect(model.players).toHaveLength(1);
    expect(model.players[0].zones[0].name).toBe("graveyard");
    expect(model.globalZones[0].name).toBe("stack");
  });

  it("uses native field names and does not infer a player's identity", () => {
    const model = projectPhaseBoard({ state: { players: [{ id: 2, life: 20 }] }, derived: {} });
    expect(model.players[0].label).toBe("Elemento 2"); // usa l'id nativo
    expect(model.players[0].label).not.toMatch(/Giocatore|Player/);
    expect(model.players[0].fields).toContainEqual({ key: "life", value: "20" });
  });

  it("falls back to raw projection when no recognizable structure exists", () => {
    const model = projectPhaseBoard({ state: { opaque: { token: "x" } }, derived: {} });
    expect(model.hasStructuredData).toBe(false);
    expect(model.note).toMatch(/non espone campi riconosciuti/);
  });

  it("handles null and non-object input", () => {
    expect(projectPhaseBoard(null).hasStructuredData).toBe(false);
    expect(projectPhaseBoard([]).players).toEqual([]);
  });
});
