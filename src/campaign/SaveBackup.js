/** Esportazione e importazione di tutti i salvataggi del gioco in un unico file JSON. */
export const SAVE_KEYS = Object.freeze([
  "magic-alpha-campaign-v1", "magic-alpha-shop-v1", "magic-alpha-opponents-v1", "magic-alpha-deck-v1",
  "magic-alpha-decklib-v1", "magic-alpha-newcards-v1"
]);
const FORMAT = "magic-alpha-save";

export function exportSaves(storage, keys = SAVE_KEYS) {
  const saves = {};
  for (const key of keys) {
    let raw = null;
    try { raw = storage?.getItem(key) ?? null; } catch { /* chiave non leggibile: omessa */ }
    if (raw) saves[key] = raw;
  }
  return JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), saves }, null, 2);
}

/**
 * Importa un file esportato. Valida tutto prima di scrivere: se un salvataggio non è
 * JSON valido o la chiave non è nota, non viene scritto niente. I dati precedenti sono
 * copiati in `<chiave>.backup`.
 */
export function importSaves(storage, text, keys = SAVE_KEYS) {
  let file;
  try { file = JSON.parse(text); } catch { return { ok: false, reason: "not_json" }; }
  if (!file || file.format !== FORMAT || file.version !== 1 || !file.saves || typeof file.saves !== "object") return { ok: false, reason: "wrong_format" };
  const entries = Object.entries(file.saves);
  if (!entries.length) return { ok: false, reason: "empty" };
  for (const [key, raw] of entries) {
    if (!keys.includes(key)) return { ok: false, reason: "unknown_key", key };
    try {
      const data = JSON.parse(raw);
      if (typeof raw !== "string" || !data || typeof data !== "object" || Array.isArray(data)) return { ok: false, reason: "invalid_save", key };
    } catch { return { ok: false, reason: "invalid_save", key }; }
  }
  try {
    for (const [key, raw] of entries) {
      const previous = storage.getItem(key);
      if (previous) storage.setItem(`${key}.backup`, previous);
      storage.setItem(key, raw);
    }
  } catch { return { ok: false, reason: "storage_error" }; }
  return { ok: true, imported: entries.map(([key]) => key) };
}
