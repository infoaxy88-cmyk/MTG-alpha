import { describe, expect, it } from "vitest";
import { buildCombatUi, getCardInteraction } from "../src/ui/CombatSelection.js";

const block = (a, b) => ({ type: "declare_blocker", attackerInstanceId: a, blockerInstanceId: b, id: `${a}-${b}` });

describe("CombatSelection", () => {
  it("lets you click a creature to attack", () => {
    const ui = buildCombatUi([{ type: "declare_attacker", instanceId: "c1" }, { type: "finish_attackers" }]);
    expect(getCardInteraction({ ui, instanceId: "c1", mine: true })).toMatchObject({ kind: "action", role: "attack" });
    expect(getCardInteraction({ ui, instanceId: "c2", mine: true })).toBeNull();
  });

  it("blocks directly when there is a single attacker", () => {
    const ui = buildCombatUi([block("a1", "b1"), block("a1", "b2")]);
    expect(ui.onlyAttacker).toBe("a1");
    expect(getCardInteraction({ ui, instanceId: "b1", mine: true })).toMatchObject({ kind: "action", role: "block" });
    expect(getCardInteraction({ ui, instanceId: "a1", mine: false })).toMatchObject({ kind: "select-attacker" });
  });

  it("asks to choose the attacker first when there are several", () => {
    const ui = buildCombatUi([block("a1", "b1"), block("a2", "b1"), block("a2", "b2")]);
    expect(ui.onlyAttacker).toBeNull();
    expect(getCardInteraction({ ui, instanceId: "b1", mine: true })).toMatchObject({ kind: "needs-attacker" });
    expect(getCardInteraction({ ui, instanceId: "b1", mine: true, selectedAttackerId: "a2" }).action.id).toBe("a2-b1");
    expect(getCardInteraction({ ui, instanceId: "b2", mine: true, selectedAttackerId: "a1" })).toMatchObject({ kind: "cannot-block" });
  });

  it("taps a land on click only when allowed and unambiguous", () => {
    const ui = buildCombatUi([{ type: "tap_basic_land_for_mana", instanceId: "l1", color: "G" }]);
    expect(getCardInteraction({ ui, instanceId: "l1", mine: true })).toBeNull();
    expect(getCardInteraction({ ui, instanceId: "l1", mine: true, canTapForMana: true })).toMatchObject({ kind: "action", role: "tap" });
    const two = buildCombatUi([{ type: "activate_ability", instanceId: "m", chosenColor: "G" }, { type: "activate_ability", instanceId: "m", chosenColor: "W" }]);
    expect(getCardInteraction({ ui: two, instanceId: "m", mine: true, canTapForMana: true })).toBeNull();
  });
});
