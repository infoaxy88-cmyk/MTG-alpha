import { describe, expect, it } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { isBannedCard } from "../src/cards/BannedCards.js";
import { DECK_SIZE, isBasicLand } from "../src/campaign/DeckBuilder.js";
import {
  AI_STYLE_IDS, OPPONENTS, OPPONENT_DECK_SIZE, OPPONENT_LANDS,
  DEFAULT_LIFE, DEFAULT_OPENING_HAND, buildOpponentDeck, describeOpponentAdvantage,
  getOpponentAdvantage, getOpponentById, getVictoryReward, listOpponents
} from "../src/campaign/OpponentRegistry.js";

const db = new CardDatabase(cardData);

describe("OpponentRegistry", () => {
  it("uses the same deck size as the deck builder", () => {
    expect(OPPONENT_DECK_SIZE).toBe(DECK_SIZE);
  });

  it("defines a ladder of opponents with unique ids and valid AI styles", () => {
    expect(OPPONENTS.length).toBeGreaterThanOrEqual(2);
    expect(new Set(OPPONENTS.map(opponent => opponent.id)).size).toBe(OPPONENTS.length);
    for (const opponent of OPPONENTS) {
      expect(AI_STYLE_IDS).toContain(opponent.aiStyle);
      expect(opponent.name).toBeTruthy();
      expect(opponent.shortName).toBeTruthy();
      expect(opponent.initial).toHaveLength(1);
      expect(Number.isSafeInteger(opponent.reward) && opponent.reward > 0).toBe(true);
    }
  });

  it("raises the reward at every step of the ladder", () => {
    expect(OPPONENTS.length).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < OPPONENTS.length; i += 1) {
      expect(OPPONENTS[i].reward).toBeGreaterThan(OPPONENTS[i - 1].reward);
    }
  });

  it("gives stronger opponents more life or cards, never less than the player", () => {
    for (const opponent of OPPONENTS) {
      const { life, openingHand } = getOpponentAdvantage(opponent);
      expect(life).toBeGreaterThanOrEqual(DEFAULT_LIFE);
      expect(openingHand).toBeGreaterThanOrEqual(DEFAULT_OPENING_HAND);
      expect(openingHand).toBeLessThanOrEqual(10);
    }
    expect(getOpponentAdvantage({})).toEqual({ life: 20, openingHand: 7 });
    expect(describeOpponentAdvantage({})).toBe("");
    expect(describeOpponentAdvantage({ startingLife: 25, openingHand: 8 })).toBe("25 PV · 8 carte iniziali");
    expect(describeOpponentAdvantage({ startingLife: 25 })).toBe("25 PV");
    // L'ultimo avversario è dichiaratamente il più avvantaggiato.
    const last = getOpponentAdvantage(OPPONENTS.at(-1));
    expect(last.life).toBeGreaterThanOrEqual(getOpponentAdvantage(OPPONENTS[0]).life);
  });

  it("builds a legal 40-card deck for every opponent", () => {
    for (const opponent of OPPONENTS) {
      const deck = buildOpponentDeck(opponent, db);
      expect(deck).toHaveLength(OPPONENT_DECK_SIZE);
      for (const id of deck) {
        expect(db.getById(id)).toBeTruthy();
        expect(isBannedCard(id)).toBe(false);
      }
      const lands = deck.filter(id => isBasicLand(db.getById(id)));
      expect(lands).toHaveLength(OPPONENT_LANDS);
      expect(new Set(lands.map(id => db.getById(id).name))).toEqual(new Set([opponent.landName]));
    }
  });

  it("keeps the original Mountain deck for the first opponent", () => {
    const deck = buildOpponentDeck(OPPONENTS[0], db);
    const count = name => deck.filter(id => db.getById(id).name === name).length;
    expect(OPPONENTS[0].id).toBe("mountain-keeper");
    expect(count("Mountain")).toBe(20);
    expect(count("Mons's Goblin Raiders")).toBe(8);
    expect(count("Hill Giant")).toBe(4);
    expect(count("Fire Elemental")).toBe(4);
    expect(count("Shivan Dragon")).toBe(4);
  });

  it("looks opponents up by id and lists them in ladder order", () => {
    expect(getOpponentById("island-mage")?.name).toBe("Mago dell'Isola");
    expect(getOpponentById("nope")).toBeNull();
    expect(listOpponents()).toBe(OPPONENTS);
  });

  it("is immutable so a profile cannot be altered at runtime", () => {
    expect(Object.isFrozen(OPPONENTS)).toBe(true);
    expect(Object.isFrozen(OPPONENTS[0])).toBe(true);
    expect(Object.isFrozen(OPPONENTS[0].creatures)).toBe(true);
  });

  it("rejects unknown cards, banned cards and decks that are not 40 cards", () => {
    const base = { name: "Prova", landName: "Mountain" };
    expect(() => buildOpponentDeck({ ...base, creatures: [["Carta Inventata", 20]] }, db)).toThrow("non trovata");
    expect(() => buildOpponentDeck({ ...base, creatures: [["Lich", 20]] }, db)).toThrow("bandita");
    expect(() => buildOpponentDeck({ ...base, creatures: [["Hill Giant", 4]] }, db)).toThrow("carte invece di");
    expect(() => buildOpponentDeck(null, db)).toThrow(TypeError);
    expect(() => buildOpponentDeck(OPPONENTS[0], null)).toThrow(TypeError);
  });

  it("pays half (rounded up) for repeat victories, at least 10 and never more than the first win", () => {
    for (const opponent of OPPONENTS) {
      const repeat = getVictoryReward(opponent, true);
      expect(getVictoryReward(opponent, false)).toBe(opponent.reward);
      expect(repeat).toBe(Math.min(opponent.reward, Math.max(10, Math.ceil(opponent.reward / 2))));
      expect(repeat).toBeGreaterThanOrEqual(Math.min(10, opponent.reward));
      expect(repeat).toBeLessThanOrEqual(opponent.reward);
    }
    expect(getVictoryReward({ reward: 10 }, true)).toBe(10);
    expect(getVictoryReward({ reward: 12 }, true)).toBe(10);
    expect(getVictoryReward({ reward: 15 }, true)).toBe(10);
    expect(getVictoryReward({ reward: 35 }, true)).toBe(18);
    expect(getVictoryReward({ reward: 90 }, true)).toBe(45);
    expect(getVictoryReward({ reward: 6 }, true)).toBe(6);
    expect(() => getVictoryReward(null, false)).toThrow(TypeError);
  });
});
