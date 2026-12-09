import { describe, expect, it } from "vitest";
import cardData from "../src/data/cards-alpha.json";
import { CardDatabase } from "../src/cards/CardDatabase.js";
import { GameState } from "../src/engine/GameState.js";
import { ZoneManager } from "../src/engine/ZoneManager.js";
import { TurnManager } from "../src/engine/TurnManager.js";
import { ManaManager } from "../src/engine/ManaManager.js";
import { GameController } from "../src/engine/GameController.js";
import { runDemoAiTurn } from "../src/engine/DemoAiRunner.js";
import { AI_STYLES, DEFAULT_AI_STYLE, createDemoAiStrategy, manaValue } from "../src/engine/DemoAiStrategy.js";

const database = new CardDatabase(cardData);

function scenario(style) {
  const state = new GameState({ players: [{ id: "human" }, { id: "ai" }], activePlayerId: "ai" });
  const zones = new ZoneManager(state, database);
  const strategy = createDemoAiStrategy({ state, cardDatabase: database, aiPlayerId: "ai", style });
  const put = (name, owner, { tapped = false } = {}) => {
    const instance = zones.createInstance(database.getByName(name)[0].id, owner, "battlefield");
    instance.tapped = tapped;
    instance.enteredBattlefieldTurn = 0;
    return instance;
  };
  return { state, zones, strategy, put };
}

const attack = instance => ({ type: "declare_attacker", instanceId: instance.instanceId });
const block = (attacker, blocker) => ({ type: "declare_blocker", attackerInstanceId: attacker.instanceId, blockerInstanceId: blocker.instanceId });
const ids = actions => actions.map(action => action.instanceId);

describe("DemoAiStrategy — setup", () => {
  it("defaults to the aggressive style and exposes the available styles", () => {
    expect(DEFAULT_AI_STYLE).toBe("aggressive");
    expect(Object.keys(AI_STYLES)).toEqual(["aggressive", "cautious"]);
    expect(scenario().strategy.style).toBe("aggressive");
  });

  it("rejects unknown styles and missing dependencies", () => {
    const { state } = scenario();
    expect(() => createDemoAiStrategy({ state, cardDatabase: database, aiPlayerId: "ai", style: "reckless" })).toThrow("stile sconosciuto");
    expect(() => createDemoAiStrategy({})).toThrow(TypeError);
  });

  it("computes mana value from a cost string", () => {
    expect(manaValue("{3}{R}{R}")).toBe(5);
    expect(manaValue("{1}{G}")).toBe(2);
    expect(manaValue("")).toBe(0);
    expect(manaValue()).toBe(0);
  });
});

describe("DemoAiStrategy — phase actions (chooseAction)", () => {
  const act = type => ({ type });
  const cast = manaCost => ({ type: "cast_permanent", manaCost });

  it("plays a land first, then taps for mana, then casts the most expensive permanent", () => {
    const { state, strategy } = scenario();
    state.turn.phase = "main";
    const cheap = cast("{1}{R}"), costly = cast("{3}{R}{R}");
    expect(strategy.chooseAction([act("advance_phase"), cheap, costly, act("play_land"), act("tap_basic_land_for_mana")]).type).toBe("play_land");
    expect(strategy.chooseAction([act("advance_phase"), cheap, costly, act("tap_basic_land_for_mana")]).type).toBe("tap_basic_land_for_mana");
    expect(strategy.chooseAction([act("advance_phase"), cheap, costly])).toBe(costly);
    expect(strategy.chooseAction([act("advance_phase")]).type).toBe("advance_phase");
  });

  it("makes no choice while declaring attackers so the runner declares them", () => {
    const { state, strategy } = scenario();
    state.turn.phase = "declare_attackers";
    expect(strategy.chooseAction([act("declare_attacker"), act("finish_attackers")])).toBeNull();
  });

  it("passes priority when it holds it", () => {
    const { state, strategy } = scenario();
    state.priority.open = true;
    state.priority.playerId = "ai";
    expect(strategy.chooseAction([act("pass_priority"), cast("{R}")]).type).toBe("pass_priority");
  });

  it("confirms the block step when defending", () => {
    const { state, strategy } = scenario();
    state.turn.activePlayerId = "human";
    state.turn.phase = "declare_blockers";
    expect(strategy.chooseAction([act("declare_blocker"), act("finish_blockers")]).type).toBe("finish_blockers");
  });

  it("pays upkeep when it can and declines otherwise", () => {
    const { state, strategy } = scenario();
    state.pendingUpkeep = [{ id: "u1" }];
    expect(strategy.chooseAction([act("decline_upkeep"), act("pay_upkeep")]).type).toBe("pay_upkeep");
    expect(strategy.chooseAction([act("decline_upkeep")]).type).toBe("decline_upkeep");
  });

  it("discards when forced and skips the discard phase otherwise", () => {
    const { state, strategy } = scenario();
    state.turn.phase = "discard";
    expect(strategy.chooseAction([act("discard_card"), act("advance_phase")]).type).toBe("discard_card");
    expect(strategy.chooseAction([act("advance_phase")]).type).toBe("advance_phase");
  });
});

describe("DemoAiStrategy — attackers", () => {
  it("aggressive attacks with every creature that can attack", () => {
    const { strategy, put } = scenario("aggressive");
    const giant = put("Hill Giant", "ai");
    const raiders = put("Mons's Goblin Raiders", "ai");
    put("Craw Wurm", "human");
    const actions = [attack(giant), attack(raiders), { type: "finish_attackers" }];
    expect(ids(strategy.selectAttackers(actions))).toEqual(ids([attack(giant), attack(raiders)]));
  });

  it("cautious stays home when an untapped blocker would kill the attacker and survive", () => {
    const { strategy, put } = scenario("cautious");
    const giant = put("Hill Giant", "ai"); // 3/3
    put("Craw Wurm", "human");             // 6/4: uccide e sopravvive
    expect(strategy.selectAttackers([attack(giant)])).toEqual([]);
  });

  it("cautious attacks when no blocker can punish it", () => {
    const { strategy, put } = scenario("cautious");
    const elemental = put("Fire Elemental", "ai"); // 5/4
    put("Grizzly Bears", "human");                 // 2/2: non lo uccide
    expect(ids(strategy.selectAttackers([attack(elemental)]))).toEqual([elemental.instanceId]);
  });

  it("cautious ignores tapped blockers", () => {
    const { strategy, put } = scenario("cautious");
    const giant = put("Hill Giant", "ai");
    put("Craw Wurm", "human", { tapped: true });
    expect(ids(strategy.selectAttackers([attack(giant)]))).toEqual([giant.instanceId]);
  });

  it("cautious ignores blockers that cannot legally block a flying attacker", () => {
    const { strategy, put } = scenario("cautious");
    const flyer = put("Phantom Monster", "ai"); // 3/3 volare
    put("Ironroot Treefolk", "human");          // 3/5: ucciderebbe e sopravvivrebbe, ma non ha raggiungere
    expect(ids(strategy.selectAttackers([attack(flyer)]))).toEqual([flyer.instanceId]);
    // Lo stesso blocco su un attaccante terrestre è invece pericoloso.
    const { strategy: s2, put: p2 } = scenario("cautious");
    const walker = p2("Hill Giant", "ai");
    p2("Ironroot Treefolk", "human");
    expect(s2.selectAttackers([attack(walker)])).toEqual([]);
  });

  it("cautious goes all in when the damage that gets through is lethal", () => {
    const { state, strategy, put } = scenario("cautious");
    const a = put("Hill Giant", "ai"), b = put("Hill Giant", "ai");
    put("Craw Wurm", "human"); // un solo bloccante: ferma al massimo un attaccante
    state.getPlayer("human").life = 3;
    expect(ids(strategy.selectAttackers([attack(a), attack(b)]))).toEqual([a.instanceId, b.instanceId]);
    state.getPlayer("human").life = 4; // 3 passano, non basta
    expect(strategy.selectAttackers([attack(a), attack(b)])).toEqual([]);
  });

  it("cautious never attacks with a creature that deals no damage", () => {
    const { strategy, put } = scenario("cautious");
    const shade = put("Frozen Shade", "ai"); // 0/1
    expect(strategy.selectAttackers([attack(shade)])).toEqual([]);
  });

  it("ignores actions that are not attacks", () => {
    const { strategy, put } = scenario("aggressive");
    const giant = put("Hill Giant", "ai");
    expect(strategy.selectAttackers([{ type: "finish_attackers" }, { type: "advance_phase" }, attack(giant)]).length).toBe(1);
  });
});

describe("DemoAiStrategy — blockers", () => {
  function defending(style) {
    const s = scenario(style);
    s.state.turn.activePlayerId = "human";
    s.state.turn.phase = "declare_blockers";
    s.declare = instance => s.state.combat.attackers.push(instance.instanceId);
    return s;
  }

  it("returns nothing when there are no blocking options", () => {
    const { strategy } = defending("aggressive");
    expect(strategy.selectBlockers([{ type: "finish_blockers" }])).toEqual([]);
  });

  it("aggressive blocks when the blocker kills the attacker, even if it dies too", () => {
    const { strategy, put, declare } = defending("aggressive");
    const bears = put("Grizzly Bears", "human"); declare(bears); // 2/2
    const ogre = put("Gray Ogre", "ai");                          // 2/2: scambio
    expect(strategy.selectBlockers([block(bears, ogre)])).toEqual([block(bears, ogre)]);
  });

  it("aggressive does not make pointless chump blocks", () => {
    const { strategy, put, declare } = defending("aggressive");
    const wurm = put("Craw Wurm", "human"); declare(wurm);       // 6/4
    const raiders = put("Mons's Goblin Raiders", "ai");           // 1/1
    expect(strategy.selectBlockers([block(wurm, raiders)])).toEqual([]);
  });

  it("cautious declines an even trade but blocks when its creature survives", () => {
    const trade = defending("cautious");
    const bears = trade.put("Grizzly Bears", "human"); trade.declare(bears);
    const ogre = trade.put("Gray Ogre", "ai");
    expect(trade.strategy.selectBlockers([block(bears, ogre)])).toEqual([]);

    const safe = defending("cautious");
    const bears2 = safe.put("Grizzly Bears", "human"); safe.declare(bears2);
    const giant = safe.put("Hill Giant", "ai"); // 3/3 sopravvive a 2 danni
    expect(safe.strategy.selectBlockers([block(bears2, giant)])).toEqual([block(bears2, giant)]);
  });

  it("chump blocks in both styles when the unblocked damage would be lethal", () => {
    for (const style of ["aggressive", "cautious"]) {
      const { state, strategy, put, declare } = defending(style);
      const wurm = put("Craw Wurm", "human"); declare(wurm);     // 6 danni
      const raiders = put("Mons's Goblin Raiders", "ai");
      state.getPlayer("ai").life = 5;
      expect(strategy.selectBlockers([block(wurm, raiders)])).toEqual([block(wurm, raiders)]);
    }
  });

  it("chump blocks only as many attackers as needed, strongest first", () => {
    const { state, strategy, put, declare } = defending("aggressive");
    const wurm = put("Craw Wurm", "human"); declare(wurm);       // 6
    const bears = put("Grizzly Bears", "human"); declare(bears); // 2
    const raiders = put("Mons's Goblin Raiders", "ai");
    state.getPlayer("ai").life = 7; // 8 in arrivo: basta fermare il Craw Wurm
    const picked = strategy.selectBlockers([block(bears, raiders), block(wurm, raiders)]);
    expect(picked).toEqual([block(wurm, raiders)]);
  });

  it("uses each blocker once and at most one blocker per attacker", () => {
    const { strategy, put, declare } = defending("cautious");
    const a = put("Grizzly Bears", "human"), b = put("Grizzly Bears", "human"); declare(a); declare(b);
    const giant = put("Hill Giant", "ai"), elemental = put("Fire Elemental", "ai");
    const options = [block(a, giant), block(a, elemental), block(b, giant), block(b, elemental)];
    const picked = strategy.selectBlockers(options);
    expect(picked).toHaveLength(2);
    expect(new Set(picked.map(p => p.attackerInstanceId)).size).toBe(2);
    expect(new Set(picked.map(p => p.blockerInstanceId)).size).toBe(2);
  });

  it("prefers the cheapest blocker among those that qualify", () => {
    const { strategy, put, declare } = defending("cautious");
    const bears = put("Grizzly Bears", "human"); declare(bears);
    const elemental = put("Fire Elemental", "ai"); // costo 5
    const giant = put("Hill Giant", "ai");         // costo 4
    expect(strategy.selectBlockers([block(bears, elemental), block(bears, giant)])).toEqual([block(bears, giant)]);
  });

  it("skips attackers that are already blocked and blockers already in use", () => {
    const { state, strategy, put, declare } = defending("cautious");
    const bears = put("Grizzly Bears", "human"); declare(bears);
    const giant = put("Hill Giant", "ai");
    state.combat.blockers[bears.instanceId] = [giant.instanceId];
    expect(strategy.selectBlockers([block(bears, giant)])).toEqual([]);
  });
});

describe("DemoAiRunner — strategy hooks", () => {
  function game() {
    const state = new GameState({ players: [{ id: "human" }, { id: "ai" }], activePlayerId: "ai" });
    const zones = new ZoneManager(state, database);
    const mana = new ManaManager(state);
    const turns = new TurnManager(state, { zoneManager: zones, manaManager: mana });
    const controller = new GameController({ gameState: state, zoneManager: zones, turnManager: turns, cardDatabase: database, manaManager: mana });
    const strategy = createDemoAiStrategy({ state, cardDatabase: database, aiPlayerId: "ai" });
    const giant = zones.createInstance(database.getByName("Hill Giant")[0].id, "ai", "battlefield");
    giant.enteredBattlefieldTurn = 0;
    state.turn.phase = "declare_attackers";
    state.turn.phaseIndex = state.phaseSequence.indexOf("declare_attackers");
    const dispatch = (playerId, action) => controller.dispatch(playerId, action).ok;
    const run = hooks => runDemoAiTurn({ state, controller, aiPlayerId: "ai", humanPlayerId: "human", dispatch, chooseAiAction: strategy.chooseAction, ...hooks });
    return { state, giant, run };
  }

  it("still attacks with everything when no selectors are provided", () => {
    const { state, run } = game();
    const result = run({});
    expect(result.reason).toBe("human_turn");
    expect(state.getPlayer("human").life).toBe(17);
  });

  it("lets selectAttackers decide who attacks", () => {
    const { state, run } = game();
    const result = run({ selectAttackers: () => [] });
    expect(result.reason).toBe("human_turn");
    expect(state.getPlayer("human").life).toBe(20);
  });

  it("still makes progress when a creature is forced to attack", () => {
    const { state, giant, run } = game();
    giant.modifiers.push({ mustAttack: true });
    const result = run({ selectAttackers: () => [] });
    expect(result.reason).toBe("human_turn");
    expect(state.getPlayer("human").life).toBe(17);
  });
});
