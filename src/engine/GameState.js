const DEFAULT_PLAYER = {
  life: 20,
  zones: {
    library: [],
    hand: [],
    battlefield: [],
    graveyard: [],
    exile: []
  },
  manaPool: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }
};

export class GameState {
  constructor({ players, activePlayerId, phaseSequence } = {}) {
    if (!Array.isArray(players) || players.length !== 2) {
      throw new TypeError("Il GameState richiede esattamente due giocatori.");
    }

    this.players = players.map((player, index) => ({
      id: player.id ?? `player-${index + 1}`,
      name: player.name ?? `Giocatore ${index + 1}`,
      life: player.life ?? DEFAULT_PLAYER.life,
      landsPlayedThisTurn: player.landsPlayedThisTurn ?? 0,
      zones: structuredClone(player.zones ?? DEFAULT_PLAYER.zones),
      manaPool: { ...DEFAULT_PLAYER.manaPool, ...(player.manaPool ?? {}) }
    }));

    this.extraTurns = [];
    const ids = new Set(this.players.map(player => player.id));
    if (ids.size !== 2) throw new Error("Gli ID dei giocatori devono essere univoci.");

    this.cards = {};
    this.nextInstanceNumber = 1;
    this.turn = {
      number: 1,
      activePlayerId: activePlayerId ?? this.players[0].id,
      phase: phaseSequence?.[0] ?? "untap",
      phaseIndex: 0
    };
    this.phaseSequence = [...(phaseSequence ?? [
      "untap", "upkeep", "draw", "main", "declare_attackers", "declare_blockers", "combat_damage", "main", "discard", "end"
    ])];
    this.combat = { attackers: [], blockers: {}, removedFromCombat: [] };
    this.pendingUpkeep = [];
    this.preventionShields = [];
    this.priority = { open: false, window: null, playerId: null, consecutivePasses: 0, stack: [], nextStackId: 1 };
    this.status = "in_progress";
    this.winnerId = null;
    this.log = [];

    if (!ids.has(this.turn.activePlayerId)) {
      throw new Error("Il giocatore attivo non appartiene alla partita.");
    }
    if (this.phaseSequence.length === 0) {
      throw new Error("La sequenza delle fasi non può essere vuota.");
    }
  }

  getPlayer(playerId) {
    return this.players.find(player => player.id === playerId) ?? null;
  }

  getOpponent(playerId) {
    return this.players.find(player => player.id !== playerId) ?? null;
  }

  addLog(entry) {
    this.log.push({ ...entry, turn: this.turn.number, phase: this.turn.phase });
  }

  snapshot() {
    return structuredClone({
      players: this.players,
      cards: this.cards,
      nextInstanceNumber: this.nextInstanceNumber,
      turn: this.turn,
      phaseSequence: this.phaseSequence,
      combat: this.combat,
      pendingUpkeep: this.pendingUpkeep,
      preventionShields: this.preventionShields,
      priority: this.priority,
      status: this.status,
      winnerId: this.winnerId,
      fogTurn: this.fogTurn,
      extraTurns: this.extraTurns,
      log: this.log
    });
  }

  restore(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.players) || !snapshot.turn) {
      throw new TypeError("Snapshot di partita non valido.");
    }
    this.players = structuredClone(snapshot.players);
    this.cards = structuredClone(snapshot.cards);
    this.nextInstanceNumber = snapshot.nextInstanceNumber;
    this.turn = structuredClone(snapshot.turn);
    this.phaseSequence = [...snapshot.phaseSequence];
    this.combat = structuredClone(snapshot.combat ?? { attackers: [], blockers: {}, removedFromCombat: [] });
    this.combat.removedFromCombat ??= [];
    // Migrate v0.38 and earlier snapshots that stored a single blocker ID.
    this.combat.blockers = Object.fromEntries(Object.entries(this.combat.blockers ?? {}).map(([attackerId, value]) => [attackerId, Array.isArray(value) ? value : value ? [value] : []]));
    this.pendingUpkeep = structuredClone(snapshot.pendingUpkeep ?? []);
    this.preventionShields = structuredClone(snapshot.preventionShields ?? []);
    this.priority = structuredClone(snapshot.priority ?? { open: false, window: null, playerId: null, consecutivePasses: 0, stack: [], nextStackId: 1 });
    this.status = snapshot.status;
    this.winnerId = snapshot.winnerId;
    this.fogTurn = snapshot.fogTurn ?? null;
    this.extraTurns = structuredClone(snapshot.extraTurns ?? []);
    this.log = structuredClone(snapshot.log);
  }
}