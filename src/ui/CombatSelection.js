/**
 * Selezione di attaccanti e bloccanti cliccando le carte: trasforma le azioni legali
 * in mappe facili da consultare per l'interfaccia. Nessun accesso al DOM.
 */
export function buildCombatUi(actions) {
  const attackActions = new Map();          // creatura → azione «attacca»
  const blockActions = new Map();           // bloccante → Map(attaccante → azione)
  const tapActions = new Map();             // permanente → azioni di mana
  for (const action of actions ?? []) {
    if (action.type === "declare_attacker") attackActions.set(action.instanceId, action);
    else if (action.type === "declare_blocker") {
      const perBlocker = blockActions.get(action.blockerInstanceId) ?? new Map();
      perBlocker.set(action.attackerInstanceId, action);
      blockActions.set(action.blockerInstanceId, perBlocker);
    } else if (action.type === "tap_basic_land_for_mana" || (action.type === "activate_ability" && action.chosenColor)) {
      const list = tapActions.get(action.instanceId) ?? [];
      list.push(action);
      tapActions.set(action.instanceId, list);
    }
  }
  const blockableAttackers = new Set();
  for (const perBlocker of blockActions.values()) for (const attackerId of perBlocker.keys()) blockableAttackers.add(attackerId);
  return {
    attackActions, blockActions, tapActions, blockableAttackers,
    /** Con un solo attaccante bloccabile non serve sceglierlo. */
    onlyAttacker: blockableAttackers.size === 1 ? [...blockableAttackers][0] : null
  };
}

/**
 * Che cosa fa un clic su una carta del campo? Restituisce null se la carta apre l'anteprima.
 *  - { kind: "action", action }: esegue l'azione;
 *  - { kind: "select-attacker" }: seleziona/deseleziona l'attaccante avversario;
 *  - { kind: "needs-attacker" }: bloccante valido, ma bisogna prima scegliere l'attaccante.
 */
export function getCardInteraction({ ui, instanceId, mine, selectedAttackerId = null, canTapForMana = false }) {
  if (mine) {
    if (ui.attackActions.has(instanceId)) return { kind: "action", action: ui.attackActions.get(instanceId), role: "attack" };
    const blocks = ui.blockActions.get(instanceId);
    if (blocks) {
      const target = selectedAttackerId ?? ui.onlyAttacker;
      if (target && blocks.has(target)) return { kind: "action", action: blocks.get(target), role: "block" };
      if (selectedAttackerId) return { kind: "cannot-block" };
      return { kind: "needs-attacker", role: "block" };
    }
    const taps = ui.tapActions.get(instanceId);
    if (canTapForMana && taps?.length === 1) return { kind: "action", action: taps[0], role: "tap" };
    return null;
  }
  if (ui.blockableAttackers.has(instanceId)) return { kind: "select-attacker", role: "attacker" };
  return null;
}
