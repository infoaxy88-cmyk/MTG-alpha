import { isBannedCard } from "../cards/BannedCards.js";

const COLORS = ["W", "U", "B", "R", "G"];
const BASIC_COLOR = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
const isBasic = card => /\bBasic Land\b/i.test(card?.type ?? "");
const isLand = card => /\bLand\b/i.test(card?.type ?? "");
const isCreature = card => /\bCreature\b/i.test(card?.type ?? "");
const basicColor = card => BASIC_COLOR[String(card?.type ?? "").match(/Basic Land — (\w+)/)?.[1]] ?? null;

/**
 * Completa un mazzo fino a `size` carte usando solo carte possedute.
 * 1. Sceglie i colori dominanti dalle carte già nel mazzo (o dalla collezione se il mazzo non ha magie).
 * 2. Aggiunge magie di quei colori (o incolori): prima le creature, poi il costo più basso, fino a due copie
 *    a testa e poi fino a quattro, lasciando posto per circa `landTarget` terre in totale.
 * 3. Riempie con terre base nei colori scelti, in proporzione; se mancano, con altre terre o altre carte.
 * Non modifica mai le carte già nel mazzo. `inventory` = [{ cardId, count, card }].
 */
export function completeDeck({ deck, inventory, size = 40, landTarget = 17 }) {
  const result = [...deck];
  if (result.length >= size) return result;
  const owned = new Map(inventory.filter(entry => entry.card && !isBannedCard(entry.card)).map(entry => [entry.cardId, entry]));
  const counts = new Map();
  for (const id of result) counts.set(id, (counts.get(id) ?? 0) + 1);
  const free = id => (owned.get(id)?.count ?? 0) - (counts.get(id) ?? 0);
  const limit = card => (isBasic(card) ? Infinity : 4);
  const canAdd = (card, cap = limit(card)) => free(card.id) > 0 && (counts.get(card.id) ?? 0) < cap;
  const add = card => { result.push(card.id); counts.set(card.id, (counts.get(card.id) ?? 0) + 1); };
  const room = () => size - result.length;

  // Colori dominanti.
  const weights = Object.fromEntries(COLORS.map(color => [color, 0]));
  for (const id of result) for (const color of owned.get(id)?.card?.color ?? []) if (color in weights) weights[color] += 1;
  if (!Object.values(weights).some(Boolean)) {
    for (const entry of owned.values()) if (!isLand(entry.card)) for (const color of entry.card.color ?? []) if (color in weights) weights[color] += entry.count;
  }
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const main = total ? COLORS.filter(color => weights[color] >= total * 0.2) : [];
  const fits = card => (card.color ?? []).every(color => main.includes(color));

  const landsInDeck = result.filter(id => isLand(owned.get(id)?.card)).length;
  const landsToAdd = Math.max(0, Math.min(room(), landTarget - landsInDeck));
  const spellSlots = room() - landsToAdd;

  const score = card => [(counts.get(card.id) ?? 0) > 0 ? 0 : 1, isCreature(card) ? 0 : 1, card.manaValue ?? 0, card.name];
  const compare = (a, b) => {
    const x = score(a), y = score(b);
    for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
    return x[3].localeCompare(y[3], "it");
  };
  const spells = [...owned.values()].map(entry => entry.card).filter(card => !isLand(card) && fits(card)).sort(compare);
  let addedSpells = 0;
  for (const cap of [2, 4]) {
    for (const card of spells) {
      if (addedSpells >= spellSlots) break;
      if (canAdd(card, cap)) { add(card); addedSpells += 1; }
    }
  }

  // Terre base in proporzione ai colori; le colorazioni mancanti si compensano con le altre.
  const basics = [...owned.values()].map(entry => entry.card).filter(isBasic);
  const byColor = color => basics.filter(card => basicColor(card) === color);
  const wanted = (main.length ? main : COLORS).filter(color => byColor(color).length);
  const toPlace = Math.min(room(), landsToAdd);
  const sum = wanted.reduce((acc, color) => acc + (weights[color] || 1), 0) || 1;
  const quota = new Map(wanted.map(color => [color, Math.floor(toPlace * ((weights[color] || 1) / sum))]));
  let assigned = [...quota.values()].reduce((a, b) => a + b, 0);
  for (const color of [...wanted].sort((a, b) => weights[b] - weights[a])) { if (assigned >= toPlace) break; quota.set(color, quota.get(color) + 1); assigned += 1; }
  for (const color of wanted) {
    let need = quota.get(color);
    for (const card of byColor(color)) while (need > 0 && room() > 0 && canAdd(card)) { add(card); need -= 1; }
  }
  // Se mancano terre, altre terre base e poi terre non base.
  const lands = [...owned.values()].map(entry => entry.card).filter(isLand).sort((a, b) => Number(isBasic(b)) - Number(isBasic(a)) || a.name.localeCompare(b.name, "it"));
  const landGoal = landsInDeck + landsToAdd;
  const landCount = () => result.filter(id => isLand(owned.get(id)?.card)).length;
  for (const card of lands) while (room() > 0 && landCount() < landGoal && canAdd(card)) add(card);

  // Riempimento finale: prima magie dei colori scelti, poi terre dei colori scelti e le altre, per ultime le magie fuori colore.
  const nonLands = [...owned.values()].map(entry => entry.card).filter(card => !isLand(card)).sort(compare);
  for (const card of nonLands.filter(fits)) while (room() > 0 && canAdd(card)) add(card);
  const mainFirst = [...lands].sort((a, b) => Number(main.includes(basicColor(b))) - Number(main.includes(basicColor(a))));
  for (const card of mainFirst) while (room() > 0 && canAdd(card)) add(card);
  for (const card of nonLands.filter(card => !fits(card))) while (room() > 0 && canAdd(card)) add(card);
  return result;
}
