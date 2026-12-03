import { describe, it, expect } from "vitest";
import data from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";

describe("ZoneManager", () => {
  it("crea istanze e le sposta tra zone mantenendo proprietario e ID", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const zones = new ZoneManager(state, new CardDatabase(data));
    const card = zones.createInstance("LEA-001", "p1");
    expect(zones.getInstances("p1", "library")).toHaveLength(1);

    zones.move(card.instanceId, "hand");
    expect(zones.getInstances("p1", "library")).toHaveLength(0);
    expect(zones.getInstances("p1", "hand")[0].instanceId).toBe(card.instanceId);
    expect(state.cards[card.instanceId].ownerId).toBe("p1");
  });

  it("rifiuta carte o zone inesistenti", () => {
    const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
    const zones = new ZoneManager(state, new CardDatabase(data));
    expect(() => zones.createInstance("bad-id", "p1")).toThrow();
    expect(() => zones.createInstance("LEA-001", "p1", "ante")).toThrow();
  });
});