import { describe, it, expect } from "vitest";
import { AlphaPhaseCardMapper, AlphaPhaseMappingError } from "../src/integration/AlphaPhaseCardMapper.js";
import alphaData from "../src/data/cards-alpha.json";

const mapper = new AlphaPhaseCardMapper(alphaData);

describe("AlphaPhaseCardMapper v0.25", () => {
  it("indexes all 295 Alpha cards by stable local ID", () => {
    expect(mapper.catalogueSize).toBe(295);
    expect(mapper.resolveCardId("LEA-004")).toMatchObject({ alphaId: "LEA-004", phaseCardName: "Benalish Hero", setCode: "LEA" });
  });

  it("does not silently invent a Phase card record", () => {
    expect(mapper.resolveCardId("LEA-004")).not.toHaveProperty("manaCost");
    expect(mapper.getMappingReport()).toMatchObject({ phaseCardDatabaseGenerated: false, rulesTextTransferred: false });
  });

  it("expands Alpha card IDs into Phase name-only main deck lists", () => {
    const deck = mapper.buildNameDeckList({
      player: { mainDeck: [{ cardId: "LEA-004", count: 2 }, "LEA-002"] },
      opponent: { main_deck: ["LEA-006"] }
    });
    expect(deck.player.main_deck).toEqual(["Benalish Hero", "Benalish Hero", "Armageddon"]);
    expect(deck.opponent.main_deck).toEqual(["Blaze of Glory"]);
    expect(deck.player.commander).toEqual([]);
    expect(deck.player.companion).toEqual([]);
    expect(deck).toHaveProperty("draft_set_codes", []);
  });

  it("maps sideboards and additional AI decks", () => {
    const deck = mapper.buildNameDeckList({
      player: { mainDeck: ["LEA-001"], sideboard: ["LEA-002"] },
      opponent: { mainDeck: ["LEA-003"] },
      aiDecks: [{ mainDeck: ["LEA-004"] }]
    });
    expect(deck.player.sideboard).toEqual(["Armageddon"]);
    expect(deck.ai_decks[0].main_deck).toEqual(["Benalish Hero"]);
    expect(deck.ai_difficulties).toEqual([]);
  });

  it("rejects unknown cards and invalid quantities instead of corrupting the deck", () => {
    expect(() => mapper.buildNameDeckList({ player: { mainDeck: ["NOPE"] }, opponent: { mainDeck: ["LEA-001"] } }))
      .toThrowError(expect.objectContaining({ code: "UNKNOWN_ALPHA_CARD" }));
    expect(() => mapper.buildNameDeckList({ player: { mainDeck: [{ cardId: "LEA-001", count: 0 }] }, opponent: { mainDeck: ["LEA-001"] } }))
      .toThrowError(AlphaPhaseMappingError);
  });
});
