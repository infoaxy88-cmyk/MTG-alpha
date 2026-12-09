import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";

const cards = [
  { id: "LEA-238", name: "Copper Tablet", type: "Artifact" }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };

describe("Inneschi di mantenimento esplicitamente implementati", () => {
  it("Copper Tablet infligge 1 danno al giocatore attivo durante il suo upkeep", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const zones = new ZoneManager(state, db);
    zones.createInstance("LEA-238", "p2", "battlefield");
    const turns = new TurnManager(state, { zoneManager: zones });
    state.turn.phase = "untap";
    const result = turns.advancePhase();
    expect(state.turn.phase).toBe("upkeep");
    expect(state.getPlayer("p1").life).toBe(19);
    expect(state.getPlayer("p2").life).toBe(20);
    // L'innesco passa dal sistema generico di upkeep, che emette upkeep_effect_resolved.
    expect(result.events.some(event => event.type === "upkeep_effect_resolved" && event.cardId === "LEA-238" && event.effect === "damage_active_player" && event.amount === 1)).toBe(true);
  });
});
