import { describe, it, expect } from "vitest";
import { AlphaPhaseCardMapper } from "../src/integration/AlphaPhaseCardMapper.js";
import { AlphaPhaseCompatibility } from "../src/integration/AlphaPhaseCompatibility.js";
import alphaData from "../src/data/cards-alpha.json";

const mapper = new AlphaPhaseCardMapper(alphaData);
const compatibility = new AlphaPhaseCompatibility(mapper);

describe("AlphaPhaseCompatibility v0.26", () => {
  it("audits exact card-name presence without claiming rules support", () => {
    const report = compatibility.audit({ cards: [{ name: "Benalish Hero" }, { name: "Armageddon" }, { name: "Other Card" }] });
    expect(report).toMatchObject({ alphaCatalogueCards: 295, nameMatches: 2, missingNames: 293 });
    expect(report.scope).toContain("no printing or rules compatibility");
  });

  it("accepts keyed card-data objects", () => {
    const report = compatibility.audit({ a: { name: "Benalish Hero" }, b: { name: "Blaze of Glory" } });
    expect(report.nameMatches).toBe(2);
  });

  it("builds a test deck only from names actually present in Phase data", () => {
    const deck = compatibility.buildCommonCardDeck([{ name: "Benalish Hero" }], ["LEA-004", "LEA-002"]);
    expect(deck.main_deck).toEqual(["Benalish Hero"]);
    expect(deck.excluded).toMatchObject([{ cardId: "LEA-002", reason: "NAME_NOT_FOUND_IN_PHASE_DATABASE" }]);
  });

  it("rejects insufficient intersections and invalid records", () => {
    expect(() => compatibility.buildCommonCardDeck([], ["LEA-004"])).toThrowError(expect.objectContaining({ code: "INSUFFICIENT_COMMON_CARDS" }));
    expect(() => compatibility.audit("not-json-data")).toThrow();
  });
});
