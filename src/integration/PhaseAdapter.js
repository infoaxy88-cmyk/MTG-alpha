/**
 * Boundary between the Alpha JavaScript controller and a future Phase WASM bridge.
 *
 * This module deliberately does not import Phase internals: Phase is a Rust workspace,
 * not a drop-in JavaScript package. A concrete bridge must implement the contract
 * documented in docs/PHASE_INTEGRATION_V0_23.md.
 */
export class PhaseAdapterError extends Error {
  constructor(message, code = "PHASE_ADAPTER_ERROR") {
    super(message);
    this.name = "PhaseAdapterError";
    this.code = code;
  }
}

const REQUIRED_BRIDGE_METHODS = ["createGame", "getLegalActions", "applyAction"];

function assertPlainObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PhaseAdapterError(`${label} deve essere un oggetto.`, "INVALID_PAYLOAD");
  }
}

/**
 * Optional, opt-in adapter. It never mutates GameState or calls GameController.
 * The host decides when to compare or route actions to this adapter.
 */
export class PhaseAdapter {
  constructor({ bridge, mapState, mapAction, mapLegalAction, mapResult, compatibilityCheck } = {}) {
    if (!bridge || REQUIRED_BRIDGE_METHODS.some(name => typeof bridge[name] !== "function")) {
      throw new PhaseAdapterError(
        `Bridge Phase non valido: richiesti ${REQUIRED_BRIDGE_METHODS.join(", ")}.`,
        "BRIDGE_CONTRACT_MISMATCH"
      );
    }
    if (typeof mapState !== "function" || typeof mapAction !== "function" ||
        typeof mapLegalAction !== "function" || typeof mapResult !== "function") {
      throw new PhaseAdapterError(
        "Sono obbligatorie le funzioni esplicite di mapping Alpha/Phase.",
        "MISSING_MAPPER"
      );
    }

    this.bridge = bridge;
    this.mapState = mapState;
    this.mapAction = mapAction;
    this.mapLegalAction = mapLegalAction;
    this.mapResult = mapResult;
    this.compatibilityCheck = compatibilityCheck ?? (() => ({ compatible: false, reasons: ["Compatibilità Alpha non verificata."] }));
    this.sessionId = null;
    this.revision = 0;
    this.legalActionsByPlayer = new Map();
    this.initialized = false;
  }

  async initialize(alphaSnapshot, metadata = {}) {
    assertPlainObject(alphaSnapshot, "Snapshot Alpha");
    const compatibility = this.compatibilityCheck(alphaSnapshot, metadata);
    if (!compatibility || compatibility.compatible !== true) {
      throw new PhaseAdapterError(
        `Stato non compatibile con il profilo Phase selezionato: ${(compatibility?.reasons ?? []).join("; ") || "motivo non specificato"}`,
        "ALPHA_COMPATIBILITY_REJECTED"
      );
    }

    const phaseInitialState = this.mapState(alphaSnapshot, metadata);
    assertPlainObject(phaseInitialState, "Stato Phase convertito");
    const created = await this.bridge.createGame(phaseInitialState);
    assertPlainObject(created, "Risposta createGame");
    if (created.sessionId == null) {
      throw new PhaseAdapterError("Il bridge non ha restituito sessionId.", "INVALID_BRIDGE_RESPONSE");
    }

    this.sessionId = String(created.sessionId);
    this.revision = Number.isInteger(created.revision) ? created.revision : 0;
    this.legalActionsByPlayer.clear();
    this.initialized = true;
    return { sessionId: this.sessionId, revision: this.revision };
  }

  async getLegalActions(playerId) {
    this.#assertInitialized();
    if (typeof playerId !== "string" || !playerId) {
      throw new PhaseAdapterError("playerId non valido.", "INVALID_PLAYER");
    }
    const response = await this.bridge.getLegalActions(this.sessionId, playerId);
    assertPlainObject(response, "Risposta getLegalActions");
    this.#acceptRevision(response.revision);
    if (!Array.isArray(response.actions)) {
      throw new PhaseAdapterError("Il bridge deve restituire actions come array.", "INVALID_BRIDGE_RESPONSE");
    }

    const actions = response.actions.map(action => this.mapLegalAction(action, playerId));
    if (actions.some(action => !action || typeof action.type !== "string")) {
      throw new PhaseAdapterError("Un'azione Phase non è stata convertita in un comando Alpha valido.", "INVALID_ACTION_MAPPING");
    }
    this.legalActionsByPlayer.set(playerId, actions);
    return structuredClone(actions);
  }

  async dispatch(playerId, alphaCommand) {
    this.#assertInitialized();
    assertPlainObject(alphaCommand, "Comando Alpha");
    const legalActions = this.legalActionsByPlayer.get(playerId);
    if (!legalActions) {
      throw new PhaseAdapterError("Richiedere prima le azioni legali per questo giocatore.", "LEGAL_ACTIONS_NOT_LOADED");
    }
    const isLegal = legalActions.some(action => action.type === alphaCommand.type &&
      (action.id != null && alphaCommand.id != null
        ? action.id === alphaCommand.id
        : Object.keys(alphaCommand).every(key => JSON.stringify(action[key]) === JSON.stringify(alphaCommand[key]))));
    if (!isLegal) {
      return { ok: false, error: "Azione non presente nell'ultimo elenco di azioni legali Phase.", code: "ILLEGAL_ACTION" };
    }

    const phaseAction = this.mapAction(alphaCommand, playerId);
    assertPlainObject(phaseAction, "Azione Phase convertita");
    const response = await this.bridge.applyAction(this.sessionId, phaseAction, this.revision);
    assertPlainObject(response, "Risposta applyAction");
    this.#acceptRevision(response.revision, { allowAdvance: true });
    this.legalActionsByPlayer.clear();
    return this.mapResult(response, alphaCommand);
  }

  reset() {
    this.sessionId = null;
    this.revision = 0;
    this.legalActionsByPlayer.clear();
    this.initialized = false;
  }

  #assertInitialized() {
    if (!this.initialized) {
      throw new PhaseAdapterError("PhaseAdapter non inizializzato.", "NOT_INITIALIZED");
    }
  }

  #acceptRevision(nextRevision, { allowAdvance = false } = {}) {
    if (!Number.isInteger(nextRevision)) return;
    if (allowAdvance) {
      if (nextRevision <= this.revision) {
        throw new PhaseAdapterError("Revision Phase non incrementata dopo applyAction.", "STALE_REVISION");
      }
      this.revision = nextRevision;
      return;
    }
    if (nextRevision < this.revision) {
      throw new PhaseAdapterError("Risposta Phase obsoleta: revision precedente.", "STALE_REVISION");
    }
    this.revision = nextRevision;
  }
}
