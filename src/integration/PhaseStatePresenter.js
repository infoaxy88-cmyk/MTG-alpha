/**
 * Keeps Phase's native client projection visible without pretending its fields
 * have already been translated into Alpha's historical game-state model.
 */
export function formatPhaseState(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch (error) {
    throw new TypeError(`Stato Phase non serializzabile: ${error?.message ?? String(error)}`);
  }
}

export function summarizePhaseActions(actions, playerId, revision) {
  if (!Array.isArray(actions)) throw new TypeError("Le azioni Phase devono essere un array.");
  return `Giocatore: ${playerId}\nRevisione: ${revision}\nAzioni disponibili: ${actions.length}\n\n${formatPhaseState(actions)}`;
}
