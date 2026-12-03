/** Drives the demo opponent through its turn while preserving meaningful human response windows. */
export function runDemoAiTurn({ state, controller, aiPlayerId, humanPlayerId, dispatch, chooseAiAction, maxSteps = 160 }) {
  if (!state || !controller || typeof dispatch !== "function" || typeof chooseAiAction !== "function") {
    throw new TypeError("DemoAiRunner: dipendenze mancanti.");
  }
  let steps = 0;
  let reason = "step_limit";

  const hasMeaningfulHumanResponse = () => {
    const actions = controller.getLegalActions(humanPlayerId);
    if (actions.some(action => action.type === "cast_instant" || action.type === "activate_prevention")) return true;
    return actions.some(action => {
      if (action.type !== "activate_ability") return false;
      const ability = controller.activatedAbilityRegistry?.getByKey(action.cardId, action.abilityKey);
      return Boolean(ability && !ability.isManaAbility);
    });
  };

  while (steps < maxSteps && state.status === "in_progress") {
    steps += 1;

    // Human priority is passed automatically only when no meaningful response is available.
    if (state.priority.open) {
      const priorityPlayerId = state.priority.playerId;
      if (priorityPlayerId === humanPlayerId) {
        if (hasMeaningfulHumanResponse()) { reason = "human_response_required"; break; }
        const pass = controller.getLegalActions(humanPlayerId).find(action => action.type === "pass_priority");
        if (!pass || !dispatch(humanPlayerId, pass)) { reason = "human_priority_blocked"; break; }
        continue;
      }
      if (priorityPlayerId === aiPlayerId) {
        const pass = controller.getLegalActions(aiPlayerId).find(action => action.type === "pass_priority");
        if (!pass || !dispatch(aiPlayerId, pass)) { reason = "ai_priority_blocked"; break; }
        continue;
      }
      reason = "unknown_priority_player";
      break;
    }

    // If the AI attacked and the human has no possible blockers, confirm the empty block step.
    if (state.turn.phase === "declare_blockers" && state.turn.activePlayerId === aiPlayerId) {
      const humanActions = controller.getLegalActions(humanPlayerId);
      if (humanActions.some(action => action.type === "declare_blocker")) {
        reason = "human_blockers_required";
        break;
      }
      const finish = humanActions.find(action => action.type === "finish_blockers");
      if (!finish || !dispatch(humanPlayerId, finish)) { reason = "human_blockers_blocked"; break; }
      continue;
    }

    // AI is defending against the human: assign available blockers, then confirm.
    if (state.turn.phase === "declare_blockers" && state.getOpponent(state.turn.activePlayerId)?.id === aiPlayerId) {
      const actions = controller.getLegalActions(aiPlayerId);
      const used = new Set(Object.values(state.combat.blockers).flatMap(value => Array.isArray(value) ? value : value ? [value] : []));
      const assignedAttackers = new Set(Object.keys(state.combat.blockers));
      // Keep the demo AI conservative: at most one blocker per attacker, while
      // the human player can assign multiple blockers through the legal actions.
      for (const block of actions.filter(action => action.type === "declare_blocker")) {
        if (assignedAttackers.has(block.attackerInstanceId) || used.has(block.blockerInstanceId)) continue;
        if (!dispatch(aiPlayerId, block)) { reason = "ai_blocker_rejected"; return { steps, reason }; }
        used.add(block.blockerInstanceId);
        assignedAttackers.add(block.attackerInstanceId);
      }
      const finish = controller.getLegalActions(aiPlayerId).find(action => action.type === "finish_blockers");
      if (!finish || !dispatch(aiPlayerId, finish)) { reason = "ai_blockers_blocked"; break; }
      continue;
    }

    // AI combat declaration.
    if (state.turn.phase === "declare_attackers" && state.turn.activePlayerId === aiPlayerId) {
      const actions = controller.getLegalActions(aiPlayerId);
      for (const attack of actions.filter(action => action.type === "declare_attacker")) {
        if (!dispatch(aiPlayerId, attack)) { reason = "ai_attacker_rejected"; return { steps, reason }; }
      }
      const finish = controller.getLegalActions(aiPlayerId).find(action => action.type === "finish_attackers");
      if (!finish || !dispatch(aiPlayerId, finish)) { reason = "ai_attackers_blocked"; break; }
      continue;
    }

    if (state.turn.activePlayerId !== aiPlayerId) {
      reason = "human_turn";
      break;
    }

    const actions = controller.getLegalActions(aiPlayerId);
    if (!actions.length) { reason = "no_ai_actions"; break; }
    // A selector may return no action when a phase has no optional decision.
    // In particular, discard has no discard_card action when the hand is already
    // within the limit; in that case the only legal progress action is advance_phase.
    const chosen = chooseAiAction(actions) ?? actions.find(action => action.type === "advance_phase");
    if (!chosen || !dispatch(aiPlayerId, chosen)) { reason = "ai_action_blocked"; break; }
  }

  if (state.status !== "in_progress") reason = "game_finished";
  else if (steps >= maxSteps) reason = "step_limit";
  else if (state.turn.activePlayerId === humanPlayerId && !state.priority.open) reason = "human_turn";
  return { steps, reason };
}
