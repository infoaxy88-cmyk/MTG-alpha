import { readSave } from "./SaveMigration.js";
import { OPPONENTS } from "./OpponentRegistry.js";

const LADDER_VERSION = 2;
// v1 → v2: aggiunge il registro vittorie/sconfitte per avversario.
const MIGRATIONS = Object.freeze({ 1: data => ({ ...data, record: {} }) });

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/**
 * Progresso sulla scala degli avversari: chi è stato sconfitto e chi è
 * selezionato per il prossimo duello. Salvato con una chiave propria, separata
 * dal profilo crediti, così il formato del profilo resta invariato.
 */
export class OpponentLadder {
  constructor({ storage, storageKey = "magic-alpha-opponents-v1", opponents = OPPONENTS } = {}) {
    if (!Array.isArray(opponents) || !opponents.length) throw new TypeError("opponents deve essere un elenco non vuoto.");
    this.opponents = opponents;
    this.storage = storage === undefined ? browserStorage() : storage;
    this.storageKey = storageKey;
    this.defeated = new Set();
    this.selectedId = null;
    this.record = {};
    this.#load();
    if (!this.selectedId || !this.isUnlocked(this.selectedId)) this.selectedId = this.#defaultSelectedId();
  }

  #load() {
    try {
      const { data } = readSave(this.storage, this.storageKey, { version: LADDER_VERSION, migrations: MIGRATIONS });
      if (!data) return;
      const known = new Set(this.opponents.map(opponent => opponent.id));
      if (Array.isArray(data.defeated)) this.defeated = new Set(data.defeated.filter(id => known.has(id)));
      if (typeof data.selectedId === "string" && known.has(data.selectedId)) this.selectedId = data.selectedId;
      const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
      for (const [id, entry] of Object.entries(data.record ?? {})) {
        if (known.has(id) && entry && typeof entry === "object") this.record[id] = { wins: count(entry.wins), losses: count(entry.losses) };
      }
    } catch {
      this.defeated = new Set();
      this.selectedId = null;
    }
  }

  #save() {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify({
        version: LADDER_VERSION, defeated: [...this.defeated], selectedId: this.selectedId, record: this.record
      }));
    } catch { /* La scala resta utilizzabile nella sessione corrente. */ }
  }

  /** Il primo avversario non ancora sconfitto; a scala completata, l'ultimo. */
  #defaultSelectedId() {
    const next = this.opponents.find(opponent => !this.defeated.has(opponent.id) && this.isUnlocked(opponent.id));
    return (next ?? this.opponents[this.opponents.length - 1]).id;
  }

  isUnlocked(id) {
    const index = this.opponents.findIndex(opponent => opponent.id === id);
    if (index < 0) return false;
    return index === 0 || this.defeated.has(this.opponents[index - 1].id);
  }

  isDefeated(id) { return this.defeated.has(id); }

  getRecord(id) { return { wins: this.record[id]?.wins ?? 0, losses: this.record[id]?.losses ?? 0 }; }

  /** Registra una sconfitta contro l'avversario (non cambia sblocchi né selezione). */
  recordDefeat(id) {
    if (!this.opponents.some(opponent => opponent.id === id)) return { ok: false, reason: "unknown_opponent" };
    this.record[id] = { ...this.getRecord(id), losses: this.getRecord(id).losses + 1 };
    this.#save();
    return { ok: true };
  }

  getSelected() { return this.opponents.find(opponent => opponent.id === this.selectedId); }

  getEntries() {
    return this.opponents.map(opponent => ({
      opponent,
      unlocked: this.isUnlocked(opponent.id),
      defeated: this.defeated.has(opponent.id),
      selected: opponent.id === this.selectedId,
      record: this.getRecord(opponent.id)
    }));
  }

  select(id) {
    const opponent = this.opponents.find(item => item.id === id);
    if (!opponent) return { ok: false, reason: "unknown_opponent" };
    if (!this.isUnlocked(id)) return { ok: false, reason: "locked" };
    this.selectedId = id;
    this.#save();
    return { ok: true, opponent };
  }

  /**
   * Registra una vittoria. Alla prima vittoria sblocca l'avversario successivo
   * e, se stavi per affrontare proprio questo, lo seleziona per il prossimo duello.
   */
  recordVictory(id) {
    const index = this.opponents.findIndex(opponent => opponent.id === id);
    if (index < 0) return { ok: false, reason: "unknown_opponent" };
    const firstVictory = !this.defeated.has(id);
    this.defeated.add(id);
    this.record[id] = { ...this.getRecord(id), wins: this.getRecord(id).wins + 1 };
    const next = this.opponents[index + 1] ?? null;
    const newlyUnlocked = firstVictory ? next : null;
    if (firstVictory && next && this.selectedId === id) this.selectedId = next.id;
    this.#save();
    return { ok: true, firstVictory, newlyUnlocked, selected: this.getSelected() };
  }
}
