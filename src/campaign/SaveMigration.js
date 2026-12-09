/**
 * Lettura dei salvataggi versionati in localStorage.
 *
 * - versione uguale a quella attuale → dati così come sono;
 * - versione precedente → catena di migrazioni `migrations[n](data)` che porta da n a n+1
 *   (un salvataggio senza versione conta come versione 0);
 * - versione più recente, JSON illeggibile o migrazione mancante → i dati NON vengono usati,
 *   ma il testo originale viene copiato in `<chiave>.backup` prima che il gioco lo sovrascriva.
 */
export function readSave(storage, key, { version, migrations = {} }) {
  if (!Number.isSafeInteger(version) || version < 1) throw new TypeError("version deve essere un intero positivo.");
  let raw = null;
  try { raw = storage?.getItem(key) ?? null; } catch { return { data: null, status: "empty" }; }
  if (!raw) return { data: null, status: "empty" };
  const backup = status => {
    try { storage.setItem(`${key}.backup`, raw); } catch { /* il backup è un aiuto, non un requisito */ }
    return { data: null, status };
  };
  let data;
  try { data = JSON.parse(raw); } catch { return backup("invalid"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return backup("invalid");
  let current = data.version === undefined ? 0 : data.version;
  if (!Number.isSafeInteger(current) || current < 0) return backup("invalid");
  if (current > version) return backup("newer");
  const migrated = current < version;
  try {
    while (current < version) {
      const step = migrations[current];
      if (typeof step !== "function") return backup("invalid");
      data = { ...step(data), version: current + 1 };
      current += 1;
    }
  } catch { return backup("invalid"); }
  return { data, status: migrated ? "migrated" : "ok" };
}
