import { isBannedCard } from "../cards/BannedCards.js";

/**
 * Registro degli avversari della campagna.
 * Fonte unica per nome, mazzo, stile dell'IA e ricompensa: per aggiungere un
 * avversario basta aggiungere un profilo in fondo alla scala.
 *
 * La scala è ordinata per difficoltà crescente: l'avversario N si sblocca
 * sconfiggendo l'avversario N-1 (vedi OpponentLadder).
 */
export const OPPONENT_DECK_SIZE = 40;
export const OPPONENT_LANDS = 20;
export const AI_STYLE_IDS = Object.freeze(["aggressive", "cautious"]);

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const OPPONENTS = deepFreeze([
  {
    id: "mountain-keeper", name: "Custode della Montagna", shortName: "Custode", initial: "C", colorLabel: "Rosso",
    aiStyle: "aggressive", reward: 10, landName: "Mountain",
    // Mazzo storico del prototipo, invariato.
    creatures: [["Mons's Goblin Raiders", 8], ["Hill Giant", 4], ["Fire Elemental", 4], ["Shivan Dragon", 4]]
  },
  {
    id: "island-mage", name: "Mago dell'Isola", shortName: "Mago", initial: "M", colorLabel: "Blu",
    aiStyle: "cautious", reward: 12, landName: "Island",
    creatures: [["Merfolk of the Pearl Trident", 4], ["Phantom Monster", 6], ["Water Elemental", 4], ["Air Elemental", 4], ["Mahamoti Djinn", 2]]
  },
  {
    id: "swamp-necromancer", name: "Negromante della Palude", shortName: "Negromante", initial: "N", colorLabel: "Nero",
    aiStyle: "aggressive", reward: 15, landName: "Swamp",
    creatures: [["Scathe Zombies", 4], ["Black Knight", 4], ["Drudge Skeletons", 4], ["Bog Wraith", 4], ["Sengir Vampire", 4]]
  },
  {
    id: "plains-knight", name: "Cavaliere della Pianura", shortName: "Cavaliere", initial: "V", colorLabel: "Bianco",
    aiStyle: "cautious", reward: 20, landName: "Plains",
    creatures: [["Savannah Lions", 6], ["White Knight", 5], ["Pearled Unicorn", 5], ["Northern Paladin", 2], ["Serra Angel", 2]]
  },
  {
    id: "shadow-master", name: "Maestro dell'Ombra", shortName: "Maestro", initial: "O", colorLabel: "Nero",
    aiStyle: "aggressive", reward: 25, landName: "Swamp",
    creatures: [["Black Knight", 4], ["Hypnotic Specter", 6], ["Bog Wraith", 4], ["Sengir Vampire", 6]]
  },
  {
    id: "tide-archmage", name: "Arcimago delle Maree", shortName: "Arcimago", initial: "A", colorLabel: "Blu",
    aiStyle: "cautious", reward: 35, landName: "Island", startingLife: 24, openingHand: 8,
    creatures: [["Merfolk of the Pearl Trident", 4], ["Phantom Monster", 6], ["Water Elemental", 4], ["Air Elemental", 4], ["Mahamoti Djinn", 2]]
  },
  {
    id: "orc-warlord", name: "Condottiero Orco", shortName: "Condottiero", initial: "R", colorLabel: "Rosso",
    aiStyle: "aggressive", reward: 45, landName: "Mountain", startingLife: 28, openingHand: 8,
    creatures: [["Ironclaw Orcs", 4], ["Hurloon Minotaur", 4], ["Granite Gargoyle", 4], ["Roc of Kher Ridges", 4], ["Shivan Dragon", 4]]
  },
  {
    id: "ancient-guardian", name: "Guardiano Antico", shortName: "Guardiano", initial: "G", colorLabel: "Verde",
    aiStyle: "aggressive", reward: 55, landName: "Forest", startingLife: 46, openingHand: 10,
    creatures: [["Grizzly Bears", 6], ["War Mammoth", 5], ["Giant Spider", 4], ["Thicket Basilisk", 3], ["Craw Wurm", 2]]
  },
  {
    id: "high-paladin", name: "Sommo Paladino", shortName: "Paladino", initial: "P", colorLabel: "Bianco",
    aiStyle: "cautious", reward: 70, landName: "Plains", startingLife: 30, openingHand: 8,
    creatures: [["Savannah Lions", 6], ["White Knight", 5], ["Pearled Unicorn", 5], ["Northern Paladin", 2], ["Serra Angel", 2]]
  },
  {
    id: "abyss-lord", name: "Signore dell'Abisso", shortName: "Abisso", initial: "Z", colorLabel: "Nero",
    aiStyle: "aggressive", reward: 90, landName: "Swamp", startingLife: 30, openingHand: 9,
    creatures: [["Black Knight", 4], ["Hypnotic Specter", 6], ["Bog Wraith", 4], ["Sengir Vampire", 6]]
  }
]);

/** Una vittoria ripetuta contro un avversario già sconfitto vale la metà (arrotondata per eccesso), con un minimo di 10 crediti. */
export const REPEAT_REWARD_FACTOR = 0.5;
export const REPEAT_REWARD_MINIMUM = 10;

export function getVictoryReward(opponent, alreadyDefeated) {
  if (!opponent || !Number.isSafeInteger(opponent.reward) || opponent.reward < 0) throw new TypeError("Profilo avversario non valido.");
  if (!alreadyDefeated) return opponent.reward;
  // Mai più del premio pieno, anche quando il minimo lo supererebbe.
  return Math.min(opponent.reward, Math.max(REPEAT_REWARD_MINIMUM, Math.ceil(opponent.reward * REPEAT_REWARD_FACTOR)));
}

export const DEFAULT_LIFE = 20;
export const DEFAULT_OPENING_HAND = 7;

/** Vantaggi dell'avversario rispetto al giocatore: punti vita e carte nella mano iniziale. */
export function getOpponentAdvantage(opponent) {
  return {
    life: opponent?.startingLife ?? DEFAULT_LIFE,
    openingHand: opponent?.openingHand ?? DEFAULT_OPENING_HAND
  };
}

/** Testo breve per l'interfaccia, ad es. "25 PV · 8 carte iniziali"; stringa vuota senza vantaggi. */
export function describeOpponentAdvantage(opponent) {
  const { life, openingHand } = getOpponentAdvantage(opponent);
  const parts = [];
  if (life !== DEFAULT_LIFE) parts.push(`${life} PV`);
  if (openingHand !== DEFAULT_OPENING_HAND) parts.push(`${openingHand} carte iniziali`);
  return parts.join(" · ");
}

export function listOpponents() { return OPPONENTS; }

export function getOpponentById(id) {
  return OPPONENTS.find(opponent => opponent.id === id) ?? null;
}

/**
 * Costruisce la lista di id carta del mazzo di un avversario.
 * Lancia un errore se una carta manca dal catalogo, è bandita o il mazzo non
 * ha esattamente 40 carte: meglio fallire subito che iniziare un duello rotto.
 */
export function buildOpponentDeck(opponent, cardDatabase) {
  if (!opponent || typeof opponent !== "object") throw new TypeError("Profilo avversario non valido.");
  if (!cardDatabase || typeof cardDatabase.getByName !== "function") throw new TypeError("cardDatabase non valido.");
  const resolve = name => {
    const card = cardDatabase.getByName(name)[0];
    if (!card) throw new Error(`Carta non trovata nel catalogo Alpha: ${name}`);
    if (isBannedCard(card)) throw new Error(`Carta bandita nel mazzo di ${opponent.name}: ${name}`);
    return card.id;
  };
  const ids = [];
  const landId = resolve(opponent.landName);
  for (let i = 0; i < OPPONENT_LANDS; i += 1) ids.push(landId);
  for (const [name, count] of opponent.creatures) {
    const id = resolve(name);
    for (let i = 0; i < count; i += 1) ids.push(id);
  }
  if (ids.length !== OPPONENT_DECK_SIZE) {
    throw new Error(`Il mazzo di ${opponent.name} contiene ${ids.length} carte invece di ${OPPONENT_DECK_SIZE}.`);
  }
  return ids;
}
