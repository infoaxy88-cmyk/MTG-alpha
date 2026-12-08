import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { BANNED_CARDS, isBannedCard } from "../src/cards/BannedCards.js";
import { CampaignShop } from "../src/campaign/CampaignShop.js";
import { DeckBuilder } from "../src/campaign/DeckBuilder.js";

const db = new CardDatabase(JSON.parse(readFileSync(new URL("../src/data/cards-alpha.json", import.meta.url), "utf8")));
const bannedNames = ["Lich", "Living Artifact", "Word of Command", "Camouflage", "Illusionary Mask"];

describe("Carte bandite", () => {
  it("l'elenco corrisponde alle cinque carte non supportate", () => {
    expect(Object.keys(BANNED_CARDS).length).toBe(5);
    for (const name of bannedNames) expect(isBannedCard(db.getByName(name)[0].id)).toBe(true);
    expect(isBannedCard(db.getByName("Lightning Bolt")[0].id)).toBe(false);
  });
  it("il negozio non offre né inserisce nei booster carte bandite", () => {
    for (let seed = 0; seed < 30; seed++) {
      let n = seed + 1; const rng = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
      const shop = new CampaignShop({ cardDatabase: db, storage: null, rng });
      expect(shop.getOffers().some(o => isBannedCard(o.cardId))).toBe(false);
    }
  });
  it("il mazzo rifiuta le carte bandite", () => {
    const shop = new CampaignShop({ cardDatabase: db, storage: null });
    const builder = new DeckBuilder({ cardDatabase: db, shop, storage: null });
    const lich = db.getByName("Lich")[0].id;
    shop.inventory[lich] = 4; // anche se il giocatore ne possedeva da prima
    expect(builder.addCard(lich)).toEqual({ ok: false, reason: "banned" });
    expect(builder.replaceDeck([lich]).reason).toBe("banned");
    expect(shop.getInventory().some(e => isBannedCard(e.cardId))).toBe(false);
  });
});
