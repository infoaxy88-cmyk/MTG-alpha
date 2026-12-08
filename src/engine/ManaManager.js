const COLORS = ["W", "U", "B", "R", "G", "C"];
const EMPTY_POOL = () => Object.fromEntries(COLORS.map(color => [color, 0]));

export function parseManaCost(cost, { xValue = 0 } = {}) {
  if (cost == null || cost === "") return { colored: EMPTY_POOL(), generic: 0 };
  if (typeof cost !== "string") throw new TypeError("Il costo di mana deve essere una stringa.");

  const tokens = [...cost.matchAll(/\{([^}]+)\}/g)].map(match => match[1]);
  const residue = cost.replace(/\{[^}]+\}/g, "");
  if (residue.trim() !== "" || tokens.join("") === "" && cost !== "") {
    throw new Error(`Costo di mana non riconosciuto: ${cost}`);
  }

  const parsed = { colored: EMPTY_POOL(), generic: 0 };
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      parsed.generic += Number(token);
    } else if (token === "X") {
      parsed.generic += Number(xValue);
    } else if (COLORS.includes(token)) {
      parsed.colored[token] += 1;
    } else {
      throw new Error(`Simbolo di mana non supportato: {${token}}`);
    }
  }
  return parsed;
}

export class ManaManager {
  constructor(gameState) {
    this.state = gameState;
  }

  addMana(playerId, color, amount = 1) {
    const player = this.#player(playerId);
    if (!COLORS.includes(color)) throw new Error(`Colore mana non valido: ${color}`);
    if (!Number.isInteger(amount) || amount < 0) {
      throw new TypeError("La quantità di mana deve essere un intero non negativo.");
    }
    player.manaPool[color] += amount;
    return { ...player.manaPool };
  }

  canPay(playerId, cost, options = {}) {
    const player = this.#player(playerId);
    const parsed = parseManaCost(cost, options);
    const pool = { ...player.manaPool };
    if (this.#hasSunglasses(playerId) && parsed.colored.R > pool.R) { // Sunglasses of Urza: white counts as red
      const shift = Math.min(parsed.colored.R - pool.R, pool.W - parsed.colored.W > 0 ? pool.W - parsed.colored.W : 0);
      pool.W -= shift; pool.R += shift;
    }

    for (const color of COLORS) {
      if (pool[color] < parsed.colored[color]) return false;
      pool[color] -= parsed.colored[color];
    }

    const availableGeneric = COLORS.reduce((sum, color) => sum + pool[color], 0);
    return availableGeneric >= parsed.generic;
  }

  pay(playerId, cost, options = {}) {
    const player = this.#player(playerId);
    const parsed = parseManaCost(cost, options);
    if (!this.canPay(playerId, cost, options)) {
      return { paid: false, manaPool: { ...player.manaPool } };
    }

    if (this.#hasSunglasses(playerId) && parsed.colored.R > player.manaPool.R) {
      const shift = Math.min(parsed.colored.R - player.manaPool.R, Math.max(0, player.manaPool.W - parsed.colored.W));
      player.manaPool.W -= shift; player.manaPool.R += shift;
    }
    for (const color of COLORS) {
      player.manaPool[color] -= parsed.colored[color];
    }

    let genericRemaining = parsed.generic;
    // Stable order makes tests/replays deterministic.
    for (const color of COLORS) {
      const spent = Math.min(player.manaPool[color], genericRemaining);
      player.manaPool[color] -= spent;
      genericRemaining -= spent;
      if (genericRemaining === 0) break;
    }

    this.state.addLog({ type: "mana_payment", playerId, cost });
    return { paid: true, manaPool: { ...player.manaPool } };
  }

  emptyPool(playerId) {
    const player = this.#player(playerId);
    const emptied = { ...player.manaPool };
    player.manaPool = EMPTY_POOL();
    const total = COLORS.reduce((sum, color) => sum + emptied[color], 0);
    this.state.addLog({ type: "mana_pool_emptied", playerId, emptied, total });
    // No mana-burn life loss is applied until the historical rule is confirmed.
    return { emptied, total };
  }

  #hasSunglasses(playerId) {
    return Object.values(this.state.cards).some(c => c.zone === "battlefield" && c.cardId === "LEA-271" && c.controllerId === playerId);
  }

  #player(playerId) {
    const player = this.state.getPlayer(playerId);
    if (!player) throw new Error(`Giocatore sconosciuto: ${playerId}`);
    return player;
  }
}