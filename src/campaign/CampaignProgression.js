import { readSave } from "./SaveMigration.js";

// I salvataggi delle prime versioni non avevano il campo version: il formato è identico alla v1.
const LEGACY_MIGRATIONS = Object.freeze({ 0: data => data });
const DEFAULT_PROFILE = Object.freeze({ version: 1, credits: 0, victories: 0, defeats: 0, completedMatches: 0 });

function normalizeProfile(value) {
  const profile = value && typeof value === "object" ? value : {};
  const validCount = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return {
    version: 1,
    credits: validCount(profile.credits),
    victories: validCount(profile.victories),
    defeats: validCount(profile.defeats),
    completedMatches: validCount(profile.completedMatches)
  };
}

function getBrowserStorage() {
  try { return globalThis.localStorage; }
  catch { return null; }
}

export class CampaignProgression {
  constructor({ storage, storageKey = "magic-alpha-campaign-v1", victoryReward = 10 } = {}) {
    this.storage = storage === undefined ? getBrowserStorage() : storage;
    this.storageKey = storageKey;
    this.victoryReward = victoryReward;
    this.profile = this.#load();
  }

  #load() {
    try {
      const { data } = readSave(this.storage, this.storageKey, { version: 1, migrations: LEGACY_MIGRATIONS });
      return data ? normalizeProfile(data) : { ...DEFAULT_PROFILE };
    } catch {
      return { ...DEFAULT_PROFILE };
    }
  }

  #save() {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify(this.profile));
    } catch {
      // Se lo storage non è disponibile, la campagna resta giocabile per la sessione corrente.
    }
    return this.getProfile();
  }

  getProfile() { return { ...this.profile }; }

  spendCredits(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new TypeError("amount deve essere un intero positivo.");
    if (this.profile.credits < amount) return false;
    this.profile.credits -= amount;
    this.#save();
    return this.getProfile();
  }

  /** `reward` (opzionale) sostituisce la ricompensa di default per questa vittoria, ad esempio quella dell'avversario affrontato. */
  recordMatch({ playerWon, reward = this.victoryReward }) {
    if (typeof playerWon !== "boolean") throw new TypeError("playerWon deve essere booleano.");
    if (!Number.isSafeInteger(reward) || reward < 0) throw new TypeError("reward deve essere un intero non negativo.");
    this.profile.completedMatches += 1;
    let earnedCredits = 0;
    if (playerWon) {
      this.profile.victories += 1;
      earnedCredits = reward;
      this.profile.credits += earnedCredits;
    } else {
      this.profile.defeats += 1;
    }
    this.#save();
    return { ...this.getProfile(), earnedCredits };
  }

  /** Accredita crediti non legati a un duello (ad esempio la vendita di una carta). */
  addCredits(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new TypeError("amount deve essere un intero positivo.");
    this.profile.credits += amount;
    this.#save();
    return this.getProfile();
  }
}
