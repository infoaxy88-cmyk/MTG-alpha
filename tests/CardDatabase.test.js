import { describe, it, expect } from "vitest";
import data from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";

describe("CardDatabase", () => {
  const db = new CardDatabase(data);

  it("carica tutte le 295 voci Alpha", () => {
    expect(db.size).toBe(295);
  });

  it("cerca per ID e numero collezionistico", () => {
    expect(db.getById("LEA-001").name).toBe("Animate Wall");
    expect(db.getByCollectorNumber(2).name).toBe("Armageddon");
  });

  it("mantiene i nomi duplicati delle terre come record distinti", () => {
    const plains = db.getByName("Plains");
    expect(plains.length).toBeGreaterThan(1);
    expect(new Set(plains.map(card => card.id)).size).toBe(plains.length);
  });

  it("non inventa una carta sconosciuta", () => {
    expect(db.getById("NO-SUCH-CARD")).toBeNull();
  });
});