/**
 * Se il giocatore ha la priorità ma l'unica azione legale è passare (nessuna risposta possibile),
 * restituisce quell'azione: la partita può passare al posto suo. In ogni altro caso null.
 * Non vale per i blocchi o le dichiarazioni di attacco: solo per le finestre di priorità.
 */
export function getAutoPassAction(state, controller, playerId) {
  if (!state?.priority?.open || state.priority.playerId !== playerId || state.status !== "in_progress") return null;
  const actions = controller.getLegalActions(playerId);
  return actions.length > 0 && actions.every(action => action.type === "pass_priority") ? actions[0] : null;
}

/**
 * Descrive la pila dalla cima (si risolve per prima) al fondo, ad es.
 * "Pila: Counterspell (Mago) → Lightning Bolt (tu)".
 */
export function describeStack(state, cardDatabase, { humanId, opponentName }) {
  const stack = state?.priority?.stack ?? [];
  if (!stack.length) return "Pila vuota";
  const items = [...stack].reverse().map(item => {
    const card = item.payload?.cardId ? cardDatabase.getById(item.payload.cardId) : null;
    const owner = item.controllerId === humanId ? "tu" : opponentName;
    return `${card?.name ?? item.kind} (${owner})`;
  });
  return `Pila: ${items.join(" → ")}`;
}

/** Testo per l'indicatore di priorità: chi deve agire e perché. */
export function describePriority(state, { humanId, opponentName }) {
  const priority = state?.priority;
  if (!priority?.open) return "Nessuna finestra di priorità aperta.";
  const who = priority.playerId === humanId ? "Hai la priorità" : `${opponentName} ha la priorità`;
  const what = priority.stack.length ? "con oggetti in pila" : "a pila vuota";
  return `${who} ${what}.`;
}
