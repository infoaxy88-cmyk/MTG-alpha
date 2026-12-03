import { describe, it, expect } from "vitest";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { GameController } from "../src/engine/GameController.js";
import { ManaManager } from "../src/engine/ManaManager.js";

const cards = [
  { id: "vanilla-2-1", name: "Creatura 2/1", type: "Creature — Test", power: "2", toughness: "1", abilities: [] },
  { id: "vanilla-1-1", name: "Creatura 1/1", type: "Creature — Test", power: "1", toughness: "1", abilities: [] },
  { id: "vanilla-3-3", name: "Creatura 3/3", type: "Creature — Test", power: "3", toughness: "3", abilities: [] },
  { id: "vanilla-2-2", name: "Creatura 2/2", type: "Creature — Test", power: "2", toughness: "2", abilities: [] },
  { id: "trampler-5-5", name: "Travoltatore 5/5", type: "Creature — Test", power: "5", toughness: "5", abilities: ["Trample"] },
  { id: "first-2-1", name: "Attacco improvviso 2/1", type: "Creature — Test", power: "2", toughness: "1", abilities: ["First strike"] }
];
const db = { getById: id => cards.find(card => card.id === id) ?? null };

function setup() {
  const state = new GameState({ players: [{ id: "p1" }, { id: "p2" }] });
  state.turn.phase = "declare_attackers";
  const zones = new ZoneManager(state, db);
  const turns = new TurnManager(state);
  const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: db, manaManager: new ManaManager(state) });
  return { state, zones, controller };
}

function put(zones, cardId, ownerId) {
  const instance = zones.createInstance(cardId, ownerId, "battlefield");
  instance.enteredBattlefieldTurn = 0;
  return instance;
}

function resolveCombat(controller, attackers, blockers = []) {
  for (const attacker of attackers) controller.dispatch("p1", { type: "declare_attacker", instanceId: attacker.instanceId });
  controller.dispatch("p1", { type: "finish_attackers" });
  controller.dispatch("p2", { type: "pass_priority" });
  controller.dispatch("p1", { type: "pass_priority" });
  for (const assignment of blockers) {
    controller.dispatch("p2", { type: "declare_blocker", attackerInstanceId: assignment.attacker.instanceId, blockerInstanceId: assignment.blocker.instanceId });
  }
  controller.dispatch("p2", { type: "finish_blockers" });
  controller.dispatch("p1", { type: "pass_priority" });
  return controller.dispatch("p2", { type: "pass_priority" });
}

describe("Validazione regressione combattimento v0.41", () => {
  it("due 2/1 attaccanti: un 1/1 blocca uno di loro e muoiono entrambi, l'altro infligge 2 danni al giocatore", () => {
    const { state, zones, controller } = setup();
    const attackerA = put(zones, "vanilla-2-1", "p1");
    const attackerB = put(zones, "vanilla-2-1", "p1");
    const blocker = put(zones, "vanilla-1-1", "p2");

    const result = resolveCombat(controller, [attackerA, attackerB], [{ attacker: attackerA, blocker }]);

    expect(result.ok).toBe(true);
    expect(attackerA.zone).toBe("graveyard");
    expect(blocker.zone).toBe("graveyard");
    expect(attackerB.zone).toBe("battlefield");
    expect(state.getPlayer("p2").life).toBe(18);
  });

  it("un 3/3 bloccato da due 2/1: tutte e tre le creature muoiono", () => {
    const { state, zones, controller } = setup();
    const attacker = put(zones, "vanilla-3-3", "p1");
    const blockerA = put(zones, "vanilla-2-1", "p2");
    const blockerB = put(zones, "vanilla-2-1", "p2");

    const result = resolveCombat(controller, [attacker], [
      { attacker, blocker: blockerA },
      { attacker, blocker: blockerB }
    ]);

    expect(result.ok).toBe(true);
    expect(attacker.zone).toBe("graveyard");
    expect(blockerA.zone).toBe("graveyard");
    expect(blockerB.zone).toBe("graveyard");
    expect(state.getPlayer("p2").life).toBe(20);
  });

  it("un 5/5 con travolgere assegnato a due 2/2 assegna 2 danni a ciascun bloccante e 1 al giocatore", () => {
    const { state, zones, controller } = setup();
    const attacker = put(zones, "trampler-5-5", "p1");
    const blockerA = put(zones, "vanilla-2-2", "p2");
    const blockerB = put(zones, "vanilla-2-2", "p2");

    const result = resolveCombat(controller, [attacker], [
      { attacker, blocker: blockerA },
      { attacker, blocker: blockerB }
    ]);

    expect(result.ok).toBe(true);
    expect(blockerA.zone).toBe("graveyard");
    expect(blockerB.zone).toBe("graveyard");
    expect(attacker.zone).toBe("battlefield");
    expect(state.getPlayer("p2").life).toBe(19);
  });

  it("First strike uccide il bloccante prima del danno normale e l'attaccante non riceve danno", () => {
    const { state, zones, controller } = setup();
    const attacker = put(zones, "first-2-1", "p1");
    const blocker = put(zones, "vanilla-1-1", "p2");

    const result = resolveCombat(controller, [attacker], [{ attacker, blocker }]);

    expect(result.ok).toBe(true);
    expect(blocker.zone).toBe("graveyard");
    expect(attacker.zone).toBe("battlefield");
    expect(attacker.markedDamage).toBe(0);
  });
});
