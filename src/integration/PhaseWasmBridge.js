/** Thin bridge over the pinned Phase wasm-bindgen JavaScript exports. */
export class PhaseWasmBridgeError extends Error {
  constructor(message, code = "PHASE_WASM_BRIDGE_ERROR") {
    super(message);
    this.name = "PhaseWasmBridgeError";
    this.code = code;
  }
}

const REQUIRED_EXPORTS = ["initialize_game", "load_card_database", "get_legal_actions_for_viewer_js", "submit_action", "get_game_state", "clear_game_state", "canonicalCardNames"];
let nextSessionNumber = 1;

function assertExports(wasm) {
  const missing = REQUIRED_EXPORTS.filter(name => typeof wasm?.[name] !== "function");
  if (missing.length) throw new PhaseWasmBridgeError(`Modulo Phase WASM incompleto; export mancanti: ${missing.join(", ")}`, "PHASE_EXPORTS_MISSING");
}

function parsePlayerId(playerId) {
  const id = typeof playerId === "number" ? playerId : Number(playerId);
  if (!Number.isInteger(id) || id < 0 || id > 254) throw new PhaseWasmBridgeError("Phase richiede un player id numerico tra 0 e 254.", "INVALID_PLAYER_ID");
  return id;
}

/**
 * Wraps the generated engine_wasm module after its default init() has completed.
 * createGame accepts Phase-native initialization data, never an Alpha GameState.
 */
export class PhaseWasmBridge {
  constructor(wasm) {
    assertExports(wasm);
    this.wasm = wasm;
    this.sessionId = null;
    this.revision = 0;
  }

  async createGame(config) {
    if (this.sessionId) throw new PhaseWasmBridgeError("Questa istanza WASM ospita già una partita.", "SESSION_ALREADY_ACTIVE");
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new PhaseWasmBridgeError("Configurazione di inizializzazione Phase mancante.", "INVALID_GAME_CONFIG");
    if (typeof config.cardDatabaseJson !== "string" || !config.cardDatabaseJson.trim()) {
      throw new PhaseWasmBridgeError("cardDatabaseJson Phase è obbligatorio: il database Alpha locale non è direttamente compatibile.", "PHASE_CARD_DATABASE_REQUIRED");
    }
    if (config.deckData === undefined || config.deckData === null) {
      throw new PhaseWasmBridgeError("deckData nativo Phase è obbligatorio; non viene dedotto dal mazzo Alpha.", "PHASE_DECK_DATA_REQUIRED");
    }

    const loadedCount = this.wasm.load_card_database(config.cardDatabaseJson);
    if (!Number.isFinite(loadedCount) || loadedCount < 1) throw new PhaseWasmBridgeError("Phase non ha caricato alcuna carta dal database fornito.", "PHASE_CARD_DATABASE_EMPTY");
    this.#validateDeckNames(config.deckData);
    let initResult;
    try {
      initResult = this.wasm.initialize_game(
        config.deckData ?? null, config.seed ?? null, config.formatConfig ?? null,
        config.matchConfig ?? null, config.playerCount ?? 2, config.firstPlayer ?? null
      );
    } catch (error) {
      throw new PhaseWasmBridgeError(`Phase ha rifiutato l'inizializzazione: ${error?.message ?? String(error)}`, "PHASE_INITIALIZATION_FAILED");
    }
    if (initResult?.error === true) {
      throw new PhaseWasmBridgeError(`Phase ha rifiutato l'inizializzazione: ${(initResult.reasons ?? []).join("; ") || "errore non specificato"}`, "PHASE_INITIALIZATION_REJECTED");
    }
    this.sessionId = `phase-wasm-${nextSessionNumber++}`;
    this.revision = 1;
    return { sessionId: this.sessionId, revision: this.revision, initResult, loadedCardCount: loadedCount };
  }

  async getLegalActions(sessionId, playerId) {
    this.#assertSession(sessionId);
    const response = this.wasm.get_legal_actions_for_viewer_js(parsePlayerId(playerId));
    const actions = Array.isArray(response) ? response : response?.actions;
    if (!Array.isArray(actions)) throw new PhaseWasmBridgeError("Phase non ha restituito un array di azioni legali.", "INVALID_LEGAL_ACTIONS_RESPONSE");
    return { revision: this.revision, actions, metadata: response?.actions ? response : null };
  }

  async applyAction(sessionId, envelope, expectedRevision) {
    this.#assertSession(sessionId);
    if (expectedRevision !== this.revision) throw new PhaseWasmBridgeError("Comando basato su una revisione Phase obsoleta.", "STALE_REVISION");
    if (!envelope || typeof envelope !== "object" || !envelope.action) throw new PhaseWasmBridgeError("Azione Phase non valida: attesi actor e action.", "INVALID_ACTION_ENVELOPE");
    let result;
    try {
      result = this.wasm.submit_action(parsePlayerId(envelope.actor), envelope.action);
    } catch (error) {
      throw new PhaseWasmBridgeError(`Phase non ha accettato l'azione: ${error?.message ?? String(error)}`, "PHASE_ACTION_FAILED");
    }
    if (typeof result === "string") {
      throw new PhaseWasmBridgeError(`Phase ha restituito un errore: ${result}`, "PHASE_ACTION_FAILED");
    }
    // In the pinned engine, submit_action returns a tagged outcome:
    // { status: "applied", ... } or { status: "rejected", rejection: ... }.
    // A rejected action does not mutate game state and must not advance our
    // adapter revision.
    if (result?.status === "rejected") {
      throw new PhaseWasmBridgeError(
        `Phase ha rifiutato l'azione: ${JSON.stringify(result.rejection ?? result)}`,
        "PHASE_ACTION_REJECTED"
      );
    }
    if (result?.status && result.status !== "applied") {
      throw new PhaseWasmBridgeError(`Esito submit_action non riconosciuto: ${result.status}`, "UNKNOWN_PHASE_ACTION_OUTCOME");
    }
    this.revision += 1;
    return { revision: this.revision, result, state: this.wasm.get_game_state() };
  }

  #validateDeckNames(deckData) {
    if (!deckData || typeof deckData !== "object" || !deckData.player || !deckData.opponent) {
      throw new PhaseWasmBridgeError("deckData deve contenere player e opponent secondo DeckList Phase.", "INVALID_PHASE_DECK_DATA");
    }
    const sections = ["main_deck", "sideboard", "commander", "companion", "attraction_deck", "planar_deck", "scheme_deck", "contraption_deck", "signature_spell"];
    const names = [];
    for (const [seat, deck] of [["player", deckData.player], ["opponent", deckData.opponent], ...(deckData.ai_decks ?? []).map((deck, i) => [`ai_decks[${i}]`, deck])]) {
      if (!deck || typeof deck !== "object") throw new PhaseWasmBridgeError(`Mazzo ${seat} non valido.`, "INVALID_PHASE_DECK_DATA");
      for (const section of sections) {
        const entries = deck[section] ?? [];
        if (!Array.isArray(entries) || entries.some(name => typeof name !== "string" || !name.trim())) {
          throw new PhaseWasmBridgeError(`${seat}.${section} deve essere un array di nomi carta non vuoti.`, "INVALID_PHASE_DECK_DATA");
        }
        names.push(...entries);
      }
    }
    if (!names.length) throw new PhaseWasmBridgeError("I mazzi Phase sono vuoti: inserisci almeno una carta per ciascun giocatore.", "EMPTY_PHASE_DECKS");
    const resolved = this.wasm.canonicalCardNames(names);
    if (!Array.isArray(resolved) || resolved.length !== names.length) {
      throw new PhaseWasmBridgeError("Phase non ha restituito una verifica completa dei nomi carta.", "INVALID_CARD_NAME_RESPONSE");
    }
    const missing = names.filter((_, index) => resolved[index] == null);
    if (missing.length) throw new PhaseWasmBridgeError(`Carte non presenti nel database Phase: ${[...new Set(missing)].join(", ")}`, "PHASE_CARDS_UNRESOLVED");
  }

  reset() {
    if (this.sessionId) this.wasm.clear_game_state();
    this.sessionId = null;
    this.revision = 0;
  }

  #assertSession(sessionId) {
    if (!this.sessionId || sessionId !== this.sessionId) throw new PhaseWasmBridgeError("Sessione Phase non attiva o non riconosciuta.", "INVALID_SESSION");
  }
}
