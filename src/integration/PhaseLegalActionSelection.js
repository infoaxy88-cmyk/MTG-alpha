/** Stores an unmodified Phase legal-action snapshot and submits one selected entry. */
export class PhaseLegalActionSelectionError extends Error {
  constructor(message, code = "PHASE_ACTION_SELECTION_ERROR") {
    super(message);
    this.name = "PhaseLegalActionSelectionError";
    this.code = code;
  }
}

export class PhaseLegalActionSelection {
  constructor(bridge) {
    if (!bridge || typeof bridge.applyAction !== "function") {
      throw new PhaseLegalActionSelectionError("Bridge Phase non valido.", "INVALID_PHASE_BRIDGE");
    }
    this.bridge = bridge;
    this.clear();
  }

  setSnapshot({ sessionId, playerId, revision, actions }) {
    if (typeof sessionId !== "string" || !sessionId) throw new PhaseLegalActionSelectionError("Sessione Phase mancante.", "INVALID_SESSION");
    if (!Number.isInteger(playerId) || playerId < 0 || playerId > 254) throw new PhaseLegalActionSelectionError("Player ID non valido.", "INVALID_PLAYER_ID");
    if (!Number.isInteger(revision) || revision < 1) throw new PhaseLegalActionSelectionError("Revisione Phase non valida.", "INVALID_REVISION");
    if (!Array.isArray(actions)) throw new PhaseLegalActionSelectionError("Snapshot azioni non valido.", "INVALID_ACTIONS");
    this.sessionId = sessionId;
    this.playerId = playerId;
    this.revision = revision;
    this.actions = actions.slice();
    return this.actions.length;
  }

  async submit(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.actions.length) {
      throw new PhaseLegalActionSelectionError("Indice dell'azione selezionata non valido.", "INVALID_ACTION_INDEX");
    }
    const result = await this.bridge.applyAction(
      this.sessionId,
      { actor: this.playerId, action: this.actions[index] },
      this.revision
    );
    this.clear();
    return result;
  }

  clear() {
    this.sessionId = null;
    this.playerId = null;
    this.revision = null;
    this.actions = [];
  }
}
