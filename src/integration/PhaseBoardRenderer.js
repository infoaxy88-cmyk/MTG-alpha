const ZONE_KEY = /(hand|battlefield|graveyard|library|exile|stack|command|sideboard|zone|permanent|creature|land|artifact|enchantment|planeswalker)/i;
const HIDDEN_KEYS = new Set(["id", "player_id", "playerid"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function scalarFields(record) {
  if (!isRecord(record)) return [];
  return Object.entries(record)
    .filter(([key, value]) => !HIDDEN_KEYS.has(key.toLowerCase()) && (value === null || ["string", "number", "boolean"].includes(typeof value)))
    .map(([key, value]) => ({ key, value: value === null ? "null" : String(value) }));
}

function itemLabel(item, index) {
  if (!isRecord(item)) return typeof item === "string" ? item : `Elemento ${index + 1}`;
  for (const key of ["name", "display_name", "card_name", "title", "label"]) {
    if (typeof item[key] === "string" && item[key].trim()) return item[key];
  }
  return typeof item.id === "string" || typeof item.id === "number" ? `Elemento ${item.id}` : `Elemento ${index + 1}`;
}

function zoneEntries(record) {
  if (!isRecord(record)) return [];
  const zones = [];
  for (const [key, value] of Object.entries(record)) {
    if (!ZONE_KEY.test(key)) continue;
    if (Array.isArray(value)) zones.push({ name: key, items: value.map((item, index) => ({ label: itemLabel(item, index), raw: item, index })) });
    else if (isRecord(value)) {
      for (const [nestedKey, nestedValue] of Object.entries(value)) {
        if (Array.isArray(nestedValue)) zones.push({ name: `${key}.${nestedKey}`, items: nestedValue.map((item, index) => ({ label: itemLabel(item, index), raw: item, index })) });
      }
    }
  }
  return zones;
}

/**
 * Produces a conservative display model from Phase's native projection.
 * It only labels fields by their actual property names and never computes rules.
 */
export function projectPhaseBoard(projection) {
  if (!isRecord(projection)) return { players: [], globalZones: [], metadata: [], hasStructuredData: false, note: "Phase non ha restituito un oggetto di stato." };
  const state = isRecord(projection.state) ? projection.state : projection;
  const derived = isRecord(projection.derived) ? projection.derived : {};
  const playerSource = Array.isArray(state.players) ? state.players : Array.isArray(derived.players) ? derived.players : [];
  const players = playerSource.map((player, index) => ({
    label: itemLabel(player, index),
    fields: scalarFields(player),
    zones: zoneEntries(player),
    raw: player
  }));
  const globalZones = zoneEntries(state).filter(zone => !players.some(player => player.zones.includes(zone)));
  const metadata = scalarFields(state).filter(({ key }) => !["players"].includes(key));
  const hasStructuredData = players.length > 0 || globalZones.length > 0 || metadata.length > 0;
  return {
    players,
    globalZones,
    metadata,
    hasStructuredData,
    note: hasStructuredData
      ? "Vista costruita esclusivamente dai campi presenti nella proiezione Phase; nessuna regola o informazione nascosta viene dedotta."
      : "La struttura restituita non espone campi riconosciuti per una vista da tavolo. Consulta il dettaglio JSON nativo qui sotto."
  };
}
