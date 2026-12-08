/**
 * Cards that the engine cannot play faithfully. They are banned everywhere:
 * never offered by the shop, never in a deck, never castable.
 * Single source of truth: add or remove an id here to change the ban list.
 */
export const BANNED_CARDS = Object.freeze({
  "LEA-113": "Lich: richiede di intercettare ogni variazione di vita, non supportato dal motore.",
  "LEA-208": "Living Artifact: richiede di intercettare ogni perdita di vita, non supportato dal motore.",
  "LEA-136": "Word of Command: richiede di giocare carte dalla mano avversaria con informazioni nascoste.",
  "LEA-187": "Camouflage: richiede attaccanti coperti e informazioni nascoste.",
  "LEA-249": "Illusionary Mask: richiede creature coperte e informazioni nascoste."
});

export function isBannedCard(cardOrId) {
  const id = typeof cardOrId === "string" ? cardOrId : cardOrId?.id ?? cardOrId?.cardId;
  return Object.prototype.hasOwnProperty.call(BANNED_CARDS, id);
}

export function getBanReason(cardOrId) {
  const id = typeof cardOrId === "string" ? cardOrId : cardOrId?.id ?? cardOrId?.cardId;
  return BANNED_CARDS[id] ?? null;
}
