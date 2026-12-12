/** Completamento e filtri della collezione. Nessun accesso al DOM. */
export const COLOR_FILTERS = Object.freeze([
  ["", "Tutti i colori"], ["W", "Bianco"], ["U", "Blu"], ["B", "Nero"], ["R", "Rosso"], ["G", "Verde"], ["C", "Incolore"]
]);
export const TYPE_FILTERS = Object.freeze([
  ["", "Tutti i tipi"], ["creature", "Creature"], ["instant", "Istantanei"], ["sorcery", "Stregonerie"],
  ["enchantment", "Incantesimi"], ["artifact", "Artefatti"], ["land", "Terre"]
]);
export const RARITY_FILTERS = Object.freeze([["", "Tutte le rarità"], ["common", "Comuni"], ["uncommon", "Non comuni"], ["rare", "Rare"]]);
export const COST_FILTERS = Object.freeze([["", "Qualsiasi costo"], ["0-1", "0–1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5+", "5 o più"]]);

export function cardTypeKey(card) {
  const type = String(card?.type ?? "");
  if (/\bCreature\b/i.test(type)) return "creature";
  if (/\bLand\b/i.test(type)) return "land";
  if (/^Instant\b/i.test(type)) return "instant";
  if (/^Sorcery\b/i.test(type)) return "sorcery";
  if (/^Enchantment\b/i.test(type)) return "enchantment";
  if (/^Artifact\b/i.test(type)) return "artifact";
  return "other";
}

function matchesCost(card, filter) {
  if (!filter) return true;
  const value = Number(card.manaValue ?? 0);
  if (filter === "0-1") return value <= 1;
  if (filter === "5+") return value >= 5;
  return value === Number(filter);
}

/** `entries`: [{ cardId, count, card }]. Un filtro vuoto non esclude niente. */
export function filterCollection(entries, { query = "", color = "", rarity = "", type = "", cost = "" } = {}) {
  const needle = String(query).trim().toLocaleLowerCase("it");
  return entries.filter(({ card }) => {
    if (!card) return false;
    if (needle && !card.name.toLocaleLowerCase("it").includes(needle) && !String(card.type).toLocaleLowerCase("it").includes(needle)) return false;
    if (color) {
      const colors = card.color ?? [];
      if (color === "C" ? colors.length > 0 : !colors.includes(color)) return false;
    }
    if (rarity && card.rarity !== rarity) return false;
    if (type && cardTypeKey(card) !== type) return false;
    return matchesCost(card, cost);
  });
}

/** Completamento: quante delle carte collezionabili (terre base escluse) possiedi almeno una volta. */
export function getCompletion(collectible, inventory) {
  const owned = new Set(inventory.filter(entry => entry.count > 0).map(entry => entry.cardId));
  const total = collectible.length;
  const have = collectible.filter(card => owned.has(card.id)).length;
  const byRarity = {};
  for (const card of collectible) {
    const row = byRarity[card.rarity] ?? (byRarity[card.rarity] = { have: 0, total: 0 });
    row.total += 1;
    if (owned.has(card.id)) row.have += 1;
  }
  return { have, total, percent: total ? Math.floor((have / total) * 100) : 0, byRarity };
}

/** Elenco da mostrare: carte possedute e, se richiesto, quelle mancanti con quantità 0. */
export function buildCollectionEntries({ inventory, collectible, showMissing = false }) {
  const entries = inventory.map(entry => ({ ...entry }));
  if (showMissing) {
    const owned = new Set(inventory.map(entry => entry.cardId));
    for (const card of collectible) if (!owned.has(card.id)) entries.push({ cardId: card.id, count: 0, card });
  }
  return entries.sort((a, b) => a.card.name.localeCompare(b.card.name, "it"));
}
