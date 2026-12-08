import { absorbDamage, addAbsorbShield, takeDamageTally } from "./DamageShields.js";
import { getEffectiveDefinition, getEffectiveStats, getLandTypes, hasProtectionFrom, isCreature, isWall } from "./CombatStats.js";
import { regenerateOrDestroyCreature } from "./Regeneration.js";

/**
 * Declarative Alpha spells. Printed text is never parsed: every entry is an
 * explicit transcription of the card's Alpha effect, keyed by card id.
 *
 * Each entry has:
 *   targeting  what the caster must choose (see TARGETING below); "none" = no target
 *   resolve    (ctx, targets) => events[]; ctx = { state, zoneManager, cardDatabase, card, instance, casterId }
 * Targets are re-validated on resolution; an illegal target makes the spell fizzle.
 *
 * Simplifications that differ from the printed card are listed in `note`.
 */

const fizzle = (card, reason = "illegal_target") => [{ type: "spell_fizzled", cardId: card.id, reason }];
const defOf = (ctx, instance) => (instance ? getEffectiveDefinition(instance, ctx.cardDatabase.getById(instance.cardId), ctx) : null);
const opponentOf = (ctx, playerId) => ctx.state.getOpponent(playerId);

/** True if the creature is still a legal battlefield target for this card. */
function creatureTarget(ctx, target) {
  const instance = target?.kind === "creature" ? ctx.state.cards[target.instanceId] : null;
  const definition = defOf(ctx, instance);
  if (!instance || instance.zone !== "battlefield" || !isCreature(definition) || hasProtectionFrom(definition, ctx.card)) return null;
  return { instance, definition };
}

function loseIfDead(ctx, playerId, byPlayerId) {
  const player = ctx.state.getPlayer(playerId);
  if (player.life <= 0 && ctx.state.status === "in_progress") {
    ctx.state.status = "finished";
    ctx.state.winnerId = byPlayerId ?? ctx.state.getOpponent(playerId)?.id ?? null;
  }
}

function destroyPermanent(ctx, instance, { regenerate = true, reason = "spell" } = {}) {
  const definition = ctx.cardDatabase.getById(instance.cardId);
  if (isCreature(definition) && regenerate) {
    return regenerateOrDestroyCreature({ state: ctx.state, zoneManager: ctx.zoneManager, instance, reason }).events;
  }
  ctx.zoneManager.move(instance.instanceId, "graveyard");
  return [{ type: isCreature(definition) ? "creature_destroyed" : "permanent_destroyed", instanceId: instance.instanceId, cardId: instance.cardId, reason }];
}

/** State-based check: creatures with toughness <= 0 or lethal marked damage die. */
export function sweepCreatures(ctx) {
  const events = [];
  for (const [id, instance] of Object.entries(ctx.state.cards)) {
    if (instance.zone !== "battlefield") continue;
    const definition = defOf(ctx, instance);
    const stats = getEffectiveStats(instance, definition, ctx);
    if (!stats) continue;
    if (stats.toughness <= 0) {
      ctx.zoneManager.move(id, "graveyard");
      events.push({ type: "creature_put_into_graveyard_zero_toughness", instanceId: id, cardId: instance.cardId });
    } else if (instance.markedDamage >= stats.toughness) {
      events.push(...regenerateOrDestroyCreature({ state: ctx.state, zoneManager: ctx.zoneManager, instance, reason: "damage" }).events);
    }
  }
  return events;
}

function draw(ctx, playerId, count) {
  const events = [];
  const player = ctx.state.getPlayer(playerId);
  for (let i = 0; i < count; i++) {
    const top = player.zones.library[0];
    if (!top) {
      ctx.state.status = "finished";
      ctx.state.winnerId = ctx.state.getOpponent(playerId)?.id ?? null;
      events.push({ type: "draw_failed", playerId, winnerId: ctx.state.winnerId, reason: "spell" });
      return events;
    }
    ctx.zoneManager.move(top, "hand");
    events.push({ type: "card_drawn", playerId, instanceId: top, reason: "spell" });
  }
  return events;
}

function shuffleLibrary(ctx, playerId) {
  const library = ctx.state.getPlayer(playerId).zones.library;
  for (let i = library.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [library[i], library[j]] = [library[j], library[i]]; }
}

const tempModifier = (ctx, instance, fields) => {
  instance.modifiers ??= [];
  instance.modifiers.push({ duration: "until_end_of_turn", sourceSpellTurn: ctx.state.turn.number, ...fields });
};

const landsOf = (ctx, predicate) => Object.values(ctx.state.cards).filter(instance => {
  if (instance.zone !== "battlefield") return false;
  const definition = ctx.cardDatabase.getById(instance.cardId);
  return /\bLand\b/i.test(definition?.type ?? "") && predicate(definition, instance);
});

function destroyAllLandsOfType(type) {
  return ctx => {
    const events = [];
    for (const land of landsOf(ctx, definition => getLandTypes(definition).includes(type))) events.push(...destroyPermanent(ctx, land, { regenerate: false }));
    return events;
  };
}

function destroyTargetLand() {
  return (ctx, [target]) => {
    const land = target?.kind === "permanent" ? ctx.state.cards[target.instanceId] : null;
    const definition = land && ctx.cardDatabase.getById(land.cardId);
    if (!land || land.zone !== "battlefield" || !/\bLand\b/i.test(definition?.type ?? "")) return fizzle(ctx.card);
    return destroyPermanent(ctx, land, { regenerate: false });
  };
}

function damagePlayerOrCreature(ctx, target, amount, label) {
  if (target?.kind === "player") {
    const player = ctx.state.getPlayer(target.playerId);
    if (!player) return fizzle(ctx.card);
    const dealt = absorbDamage(ctx.state, "player", player.id, amount);
    player.life -= dealt;
    const events = [{ type: `${label}_damage_to_player`, casterId: ctx.casterId, targetPlayerId: player.id, amount: dealt, remainingLife: player.life }];
    loseIfDead(ctx, player.id, ctx.casterId);
    return events;
  }
  const hit = creatureTarget(ctx, target);
  if (!hit) return fizzle(ctx.card);
  hit.instance.markedDamage += absorbDamage(ctx.state, "creature", hit.instance.instanceId, amount);
  return [{ type: `${label}_damage_to_creature`, casterId: ctx.casterId, targetInstanceId: hit.instance.instanceId, amount }, ...sweepCreatures(ctx)];
}

const eachPlayerAndCreature = (ctx, amount, creaturePredicate, label) => {
  const events = [];
  for (const player of ctx.state.players) { const dealt = absorbDamage(ctx.state, "player", player.id, amount); player.life -= dealt; events.push({ type: `${label}_damage_to_player`, playerId: player.id, amount: dealt, remainingLife: player.life }); }
  for (const instance of Object.values(ctx.state.cards)) {
    if (instance.zone !== "battlefield") continue;
    const definition = defOf(ctx, instance);
    if (isCreature(definition) && creaturePredicate(definition)) instance.markedDamage += absorbDamage(ctx.state, "creature", instance.instanceId, amount);
  }
  events.push(...sweepCreatures(ctx));
  // If both players reach 0 together the game is a draw in the rules; here the opponent of the caster loses first.
  const [me, opp] = [ctx.state.getPlayer(ctx.casterId), ctx.state.getOpponent(ctx.casterId)];
  if (ctx.state.status === "in_progress" && opp.life <= 0) { ctx.state.status = "finished"; ctx.state.winnerId = me.life > 0 ? me.id : null; }
  else if (ctx.state.status === "in_progress" && me.life <= 0) { ctx.state.status = "finished"; ctx.state.winnerId = opp.id; }
  return events;
};

/** Counter a spell of the given colour, or destroy a permanent of that colour. */
function elementalBlast(ctx, target, color) {
  if (target?.kind === "spell") {
    const item = ctx.state.priority.stack.find(i => i.id === target.stackItemId);
    if (!(ctx.cardDatabase.getById(item?.payload.cardId)?.color ?? []).includes(color)) return fizzle(ctx.card);
    return counterStackSpell(ctx, target);
  }
  const permanent = target?.kind === "permanent" ? ctx.state.cards[target.instanceId] : null;
  const definition = permanent && ctx.cardDatabase.getById(permanent.cardId);
  if (!permanent || permanent.zone !== "battlefield" || !(definition.color ?? []).includes(color)) return fizzle(ctx.card);
  return destroyPermanent(ctx, permanent, { regenerate: false });
}

const X_SPELLS = {
  "LEA-072": { name: "Power Sink", targeting: "spell", x: {}, note: "Il giocatore bersaglio paga X automaticamente dal suo pool se può; altrimenti perde tutto il mana nel pool e la magia viene neutralizzata. Le sue terre non vengono TAPpate.",
    resolve: (ctx, [t]) => {
      const item = t?.kind === "spell" ? ctx.state.priority.stack.find(i => i.id === t.stackItemId) : null;
      if (!item) return fizzle(ctx.card);
      const owner = ctx.state.getPlayer(item.payload.casterId);
      const total = Object.values(owner.manaPool).reduce((a, b) => a + b, 0);
      if (total >= ctx.x) {
        let left = ctx.x;
        for (const color of Object.keys(owner.manaPool)) { const used = Math.min(left, owner.manaPool[color]); owner.manaPool[color] -= used; left -= used; }
        return [{ type: "power_sink_paid", playerId: owner.id, amount: ctx.x }];
      }
      for (const color of Object.keys(owner.manaPool)) owner.manaPool[color] = 0;
      return counterStackSpell(ctx, t);
    } },
  "LEA-021": { name: "Guardian Angel", targeting: "player_or_creature", x: {}, note: "Previene X danni al bersaglio fino a fine turno; il pagamento di {1} per prevenire altro danno non è implementato.",
    resolve: (ctx, [t]) => {
      if (t?.kind === "player") { if (!ctx.state.getPlayer(t.playerId)) return fizzle(ctx.card); addAbsorbShield(ctx.state, "player", t.playerId, ctx.x); }
      else { const hit = creatureTarget(ctx, t); if (!hit) return fizzle(ctx.card); addAbsorbShield(ctx.state, "creature", hit.instance.instanceId, ctx.x); }
      return [{ type: "damage_shield_created", target: t, amount: ctx.x }];
    } },
  "LEA-149": { name: "Fireball", targeting: "player_or_creature", x: {}, note: "Un solo bersaglio (X danni); la divisione tra più bersagli non è implementata.",
    resolve: (ctx, [t]) => damagePlayerOrCreature(ctx, t, ctx.x, "fireball") },
  "LEA-077": { name: "Siren's Call", targeting: "none", note: "Le creature non-Muro dell'avversario devono attaccare in questo turno (o nel prossimo se lanciata nel proprio turno). Non distrugge chi non ha attaccato perché le creature che possono attaccare vengono costrette.",
    resolve: ctx => { const caster = ctx.controllerId ?? ctx.casterId; const active = ctx.state.turn.activePlayerId;
      ctx.state.sirenCall = active !== caster ? { playerId: active, turn: ctx.state.turn.number } : { playerId: ctx.state.getOpponent(caster).id, turn: ctx.state.turn.number + 1 }; return []; } },
  "LEA-006": { name: "Blaze of Glory", targeting: "own_creature", note: "La creatura difensore può e deve bloccare tutti gli attaccanti che può bloccare; il danno viene diviso in parti uguali.",
    resolve: (ctx, [target]) => { const c = ctx.state.cards[target?.instanceId]; if (!c || c.zone !== "battlefield") return fizzle(ctx.card);
      (c.modifiers ??= []).push({ blocksAll: true, duration: "until_end_of_turn" }); return [{ type: "blaze_of_glory", instanceId: c.instanceId }]; } },
  "LEA-147": { name: "False Orders", targeting: "blocking_creature", note: "Semplificata: la creatura bloccante scelta viene tolta dal combattimento (l'attaccante resta non bloccato).",
    resolve: (ctx, [target]) => { let removed = false;
      for (const [attackerId, value] of Object.entries(ctx.state.combat.blockers)) {
        const list = Array.isArray(value) ? value : value ? [value] : [];
        if (list.includes(target?.instanceId)) { ctx.state.combat.blockers[attackerId] = list.filter(id => id !== target.instanceId); removed = true; }
      }
      return removed ? [{ type: "false_orders", instanceId: target.instanceId }] : fizzle(ctx.card); } },
  "LEA-212": { name: "Natural Selection", targeting: "player_mode", note: "Guardi le prime tre carte (registro). Scegli: rimescola, inverti l'ordine delle tre, oppure lascia invariato.",
    resolve: (ctx, [target]) => { const player = ctx.state.getPlayer(target?.playerId); if (!player) return fizzle(ctx.card);
      const top = player.zones.library.slice(0, 3);
      const names = top.map(id => ctx.cardDatabase.getById(ctx.state.cards[id].cardId)?.name);
      if (target.mode === "shuffle") shuffleLibrary(ctx, player.id);
      else if (target.mode === "reverse") player.zones.library.splice(0, top.length, ...top.reverse());
      ctx.state.revealedLibrary = { viewerId: ctx.casterId, playerId: player.id, cards: names };
      return [{ type: "natural_selection", casterId: ctx.casterId, playerId: player.id, cards: names, mode: target.mode }]; } },
  "LEA-152": { name: "Fork", targeting: "instant_or_sorcery_spell", note: "La copia mantiene gli stessi bersagli dell'originale (la scelta di nuovi bersagli non è implementata).",
    resolve: (ctx, [target]) => {
      const p = ctx.state.priority;
      const original = target?.kind === "spell" && p.stack.find(i => i.id === target.stackItemId && ["instant_spell", "sorcery_spell"].includes(i.kind));
      if (!original) return fizzle(ctx.card);
      const copy = ctx.zoneManager.createInstance(original.payload.cardId, ctx.casterId, "hand"); copy.ephemeral = true;
      p.stack.push({ id: `stack-${p.nextStackId++}`, controllerId: ctx.casterId, kind: original.kind,
        payload: { ...structuredClone(original.payload), instanceId: copy.instanceId, casterId: ctx.casterId } });
      return [{ type: "spell_copied", casterId: ctx.casterId, cardId: original.payload.cardId, instanceId: copy.instanceId }]; } },
  "LEA-102": { name: "Demonic Attorney", targeting: "none", note: "L'avversario non cede mai; ogni giocatore mette in ante la prima carta del mazzo. Le carte in ante non vengono assegnate a fine partita.",
    resolve: ctx => ctx.state.players.flatMap(pl => { const id = pl.zones.library.shift(); if (!id) return [];
      ctx.state.cards[id].zone = "ante"; (ctx.state.ante ??= []).push(id); return [{ type: "ante_added", playerId: pl.id, instanceId: id }]; }) },
  "LEA-099": { name: "Darkpact", targeting: "none", note: "Scambia, senza guardare, la prima carta del tuo mazzo con una carta in ante (si sceglie quella dell'avversario se presente, altrimenti la prima). Senza carte in ante non ha effetto.",
    resolve: ctx => { const caster = ctx.state.getPlayer(ctx.casterId); const topId = caster.zones.library[0]; const ante = ctx.state.ante ?? [];
      if (!topId || !ante.length) return fizzle(ctx.card);
      const anteId = ante.find(id => ctx.state.cards[id].ownerId !== ctx.casterId) ?? ante[0];
      ante[ante.indexOf(anteId)] = topId; ctx.state.cards[topId].zone = "ante";
      caster.zones.library[0] = anteId; ctx.state.cards[anteId].zone = "library"; ctx.state.cards[anteId].ownerId = ctx.casterId;
      return [{ type: "ante_swapped", casterId: ctx.casterId, anteInstanceId: anteId, libraryInstanceId: topId }]; } },
  "LEA-063": { name: "Magical Hack", targeting: "creature_walk_change", note: "Limitata alle abilità di camminaterra (es. Islandwalk -> Swampwalk): il cambio di testo di altre parole non è implementato.",
    resolve: (ctx, [t]) => { const c = ctx.state.cards[t?.instanceId]; if (!c || c.zone !== "battlefield") return fizzle(ctx.card);
      (c.modifiers ??= []).push({ replaceWalk: { from: t.from, to: t.to }, duration: "permanent" }); return [{ type: "text_changed", instanceId: c.instanceId, from: t.from, to: t.to }]; } },
  "LEA-078": { name: "Sleight of Mind", targeting: "creature_protection_change", note: "Limitata alla protezione da un colore (stampata o data da un'Aura): il cambio di altre parole-colore non è implementato.",
    resolve: (ctx, [t]) => { const c = ctx.state.cards[t?.instanceId]; if (!c || c.zone !== "battlefield") return fizzle(ctx.card);
      (c.modifiers ??= []).push({ replaceColor: { from: t.from, to: t.to }, duration: "permanent" }); return [{ type: "text_changed", instanceId: c.instanceId, from: t.from, to: t.to }]; } },
  "LEA-146": { name: "Earthquake", targeting: "none", x: {}, resolve: ctx => eachPlayerAndCreature(ctx, ctx.x, d => !d.abilities?.some(a => /^flying$/i.test(a)), "earthquake") },
  "LEA-200": { name: "Hurricane", targeting: "none", x: {}, resolve: ctx => eachPlayerAndCreature(ctx, ctx.x, d => d.abilities?.some(a => /^flying$/i.test(a)), "hurricane") },
  "LEA-088": { name: "Volcanic Eruption", targeting: "none", x: {}, note: "Le X Montagne distrutte sono scelte automaticamente: prima quelle dell'avversario.", resolve: ctx => {
    const events = [];
    const mountains = landsOf(ctx, d => getLandTypes(d).includes("Mountain")).sort((a, b) => (a.controllerId === ctx.casterId) - (b.controllerId === ctx.casterId));
    for (const land of mountains.slice(0, ctx.x)) events.push(...destroyPermanent(ctx, land, { regenerate: false }));
    events.push(...eachPlayerAndCreature(ctx, ctx.x, () => true, "volcanic_eruption"));
    return events;
  } },
  "LEA-050": { name: "Braingeyser", targeting: "player", x: {}, note: "Solo la modalità 'il giocatore bersaglio pesca X carte'.", resolve: (ctx, [t]) => {
    if (t?.kind !== "player" || !ctx.state.getPlayer(t.playerId)) return fizzle(ctx.card);
    return draw(ctx, t.playerId, ctx.x);
  } },
  "LEA-217": { name: "Stream of Life", targeting: "player", x: {}, resolve: (ctx, [t]) => {
    const player = t?.kind === "player" ? ctx.state.getPlayer(t.playerId) : null;
    if (!player) return fizzle(ctx.card);
    player.life += ctx.x;
    return [{ type: "life_gained", playerId: player.id, amount: ctx.x, life: player.life }];
  } },
  "LEA-115": { name: "Mind Twist", targeting: "none", x: {}, resolve: ctx => {
    const opponent = opponentOf(ctx, ctx.casterId);
    const events = [];
    for (let i = 0; i < ctx.x && opponent.zones.hand.length; i++) {
      const id = opponent.zones.hand[Math.floor(Math.random() * opponent.zones.hand.length)];
      ctx.zoneManager.move(id, "graveyard");
      events.push({ type: "card_discarded_at_random", playerId: opponent.id, instanceId: id });
    }
    return events;
  } },
  "LEA-111": { name: "Howl from Beyond", targeting: "creature", x: {}, resolve: (ctx, [t]) => {
    const hit = creatureTarget(ctx, t);
    if (!hit) return fizzle(ctx.card);
    tempModifier(ctx, hit.instance, { power: ctx.x });
    return [{ type: "stats_modified", instanceId: hit.instance.instanceId, power: ctx.x, toughness: 0, duration: "until_end_of_turn" }];
  } },
  "LEA-140": { name: "Disintegrate", targeting: "player_or_creature", x: {}, resolve: (ctx, [t]) => {
    if (t?.kind === "player") return damagePlayerOrCreature(ctx, t, ctx.x, "disintegrate");
    const hit = creatureTarget(ctx, t);
    if (!hit) return fizzle(ctx.card);
    hit.instance.markedDamage += absorbDamage(ctx.state, "creature", hit.instance.instanceId, ctx.x);
    const toughness = getEffectiveStats(hit.instance, hit.definition, ctx).toughness;
    const events = [{ type: "disintegrate_damage_to_creature", targetInstanceId: hit.instance.instanceId, amount: ctx.x }];
    if (hit.instance.markedDamage >= toughness || toughness <= 0) {
      ctx.zoneManager.move(hit.instance.instanceId, "exile");
      events.push({ type: "creature_exiled", instanceId: hit.instance.instanceId, cardId: hit.instance.cardId });
    }
    return events;
  } },
  "LEA-105": { name: "Drain Life", targeting: "player_or_creature", x: { color: "B" }, note: "Il lanciatore guadagna X vite (X = mana nero extra pagato).", resolve: (ctx, [t]) => {
    const events = damagePlayerOrCreature(ctx, t, ctx.x, "drain_life");
    if (events[0]?.type === "spell_fizzled") return events;
    const caster = ctx.state.getPlayer(ctx.casterId); caster.life += ctx.x;
    events.push({ type: "life_gained", playerId: caster.id, amount: ctx.x, life: caster.life });
    return events;
  } },
  "LEA-079": { name: "Spell Blast", targeting: "spell", x: { mode: "target_cost" }, resolve: (ctx, [t]) => counterStackSpell(ctx, t) }
};

export function counterStackSpell(ctx, target) {
  const index = target?.kind === "spell" ? ctx.state.priority.stack.findIndex(item => item.id === target.stackItemId &&
    ["instant_spell", "sorcery_spell", "permanent_spell"].includes(item.kind)) : -1;
  if (index < 0) return fizzle(ctx.card);
  const [countered] = ctx.state.priority.stack.splice(index, 1);
  const instance = ctx.state.cards[countered.payload.instanceId];
  if (!instance || instance.zone !== "hand") return fizzle(ctx.card);
  ctx.zoneManager.move(instance.instanceId, "graveyard");
  return [{ type: "spell_countered", counteredStackItemId: countered.id, cardId: instance.cardId, instanceId: instance.instanceId }];
}

export const ALPHA_SPELLS = Object.freeze({
  // ---- White -------------------------------------------------------------
  "LEA-002": { name: "Armageddon", targeting: "none", resolve: ctx => landsOf(ctx, () => true).flatMap(land => destroyPermanent(ctx, land, { regenerate: false })) },
  "LEA-045": { name: "Wrath of God", targeting: "none", resolve: ctx => {
    const events = [];
    for (const instance of Object.values(ctx.state.cards)) {
      if (instance.zone === "battlefield" && isCreature(ctx.cardDatabase.getById(instance.cardId))) events.push(...destroyPermanent(ctx, instance, { regenerate: false }));
    }
    return events;
  } },
  "LEA-151": { name: "Flashfires", targeting: "none", resolve: destroyAllLandsOfType("Plains") },
  "LEA-022": { name: "Healing Salve", targeting: "none", note: "Solo la modalità 'guadagna 3 punti vita'.", resolve: ctx => {
    const player = ctx.state.getPlayer(ctx.casterId); player.life += 3;
    return [{ type: "life_gained", playerId: ctx.casterId, amount: 3, life: player.life }];
  } },
  "LEA-040": { name: "Swords to Plowshares", targeting: "creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    const power = Math.max(0, getEffectiveStats(hit.instance, hit.definition, ctx)?.power ?? 0);
    const controller = ctx.state.getPlayer(hit.instance.controllerId);
    ctx.zoneManager.move(hit.instance.instanceId, "exile");
    controller.life += power;
    return [{ type: "creature_exiled", instanceId: hit.instance.instanceId, cardId: hit.instance.cardId },
      { type: "life_gained", playerId: controller.id, amount: power, life: controller.life }];
  } },
  "LEA-036": { name: "Righteousness", targeting: "own_creature", note: "Può bersagliare una qualsiasi creatura che controlli (non solo una creatura che sta bloccando).", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    tempModifier(ctx, hit.instance, { power: 7, toughness: 7 });
    return [{ type: "stats_modified", instanceId: hit.instance.instanceId, power: 7, toughness: 7, duration: "until_end_of_turn" }];
  } },
  "LEA-018": { name: "Disenchant", targeting: "artifact_or_enchantment", resolve: (ctx, [target]) => {
    const permanent = target?.kind === "permanent" ? ctx.state.cards[target.instanceId] : null;
    const definition = permanent && ctx.cardDatabase.getById(permanent.cardId);
    if (!permanent || permanent.zone !== "battlefield" || !/\b(Artifact|Enchantment)\b/i.test(definition?.type ?? "")) return fizzle(ctx.card);
    return destroyPermanent(ctx, permanent, { regenerate: false });
  } },
  // ---- Blue --------------------------------------------------------------
  "LEA-047": { name: "Ancestral Recall", targeting: "none", note: "Solo la modalità 'pesca 3 carte'.", resolve: ctx => draw(ctx, ctx.casterId, 3) },
  "LEA-060": { name: "Jump", targeting: "creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    tempModifier(ctx, hit.instance, { grantAbilities: ["Flying"] });
    return [{ type: "ability_granted", instanceId: hit.instance.instanceId, ability: "Flying", duration: "until_end_of_turn" }];
  } },
  "LEA-065": { name: "Mana Short", targeting: "none", resolve: ctx => {
    const opponent = opponentOf(ctx, ctx.casterId);
    for (const land of landsOf(ctx, (_d, instance) => instance.controllerId === opponent.id)) land.tapped = true;
    opponent.manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    return [{ type: "lands_tapped_and_pool_emptied", playerId: opponent.id }];
  } },
  "LEA-074": { name: "Psionic Blast", targeting: "player_or_creature", resolve: (ctx, [target]) => {
    const events = damagePlayerOrCreature(ctx, target, 4, "psionic_blast");
    if (events[0]?.type === "spell_fizzled") return events;
    const caster = ctx.state.getPlayer(ctx.casterId); caster.life -= 2;
    events.push({ type: "psionic_blast_backlash", playerId: caster.id, amount: 2, remainingLife: caster.life });
    loseIfDead(ctx, caster.id);
    return events;
  } },
  "LEA-085": { name: "Twiddle", targeting: "tappable", note: "Il lanciatore sceglie sempre di TAPPARE il bersaglio se è STAPPATO, e di stapparlo se è tappato.", resolve: (ctx, [target]) => {
    const permanent = target?.kind === "permanent" ? ctx.state.cards[target.instanceId] : null;
    if (!permanent || permanent.zone !== "battlefield") return fizzle(ctx.card);
    permanent.tapped = !permanent.tapped;
    return [{ type: permanent.tapped ? "permanent_tapped" : "permanent_untapped", instanceId: permanent.instanceId }];
  } },
  "LEA-086": { name: "Unsummon", targeting: "creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    ctx.zoneManager.move(hit.instance.instanceId, "hand");
    return [{ type: "creature_returned_to_hand", instanceId: hit.instance.instanceId, cardId: hit.instance.cardId }];
  } },
  // ---- Black -------------------------------------------------------------
  "LEA-130": { name: "Terror", targeting: "creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit || hit.definition.color?.includes("B") || /\bArtifact\b/i.test(hit.definition.type ?? "")) return fizzle(ctx.card);
    return destroyPermanent(ctx, hit.instance, { regenerate: false });
  } },
  "LEA-124": { name: "Sacrifice", targeting: "own_creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit || hit.instance.controllerId !== ctx.casterId) return fizzle(ctx.card);
    const value = [...String(hit.definition.manaCost ?? "").matchAll(/\{(\d+|[WUBRGC])\}/g)].reduce((n, m) => n + (Number(m[1]) || 1), 0);
    const events = destroyPermanent(ctx, hit.instance, { regenerate: false, reason: "sacrifice" });
    ctx.state.getPlayer(ctx.casterId).manaPool.B += value;
    events.push({ type: "mana_added", playerId: ctx.casterId, mana: { B: value } });
    return events;
  } },
  "LEA-122": { name: "Raise Dead", targeting: "own_graveyard_creature", resolve: (ctx, [target]) => {
    const card = target?.kind === "graveyard_card" ? ctx.state.cards[target.instanceId] : null;
    if (!card || card.zone !== "graveyard" || card.ownerId !== ctx.casterId || !isCreature(ctx.cardDatabase.getById(card.cardId))) return fizzle(ctx.card);
    ctx.zoneManager.move(card.instanceId, "hand");
    return [{ type: "card_returned_from_graveyard", instanceId: card.instanceId, cardId: card.cardId }];
  } },
  "LEA-129": { name: "Sinkhole", targeting: "land", resolve: destroyTargetLand() },
  // ---- Red ---------------------------------------------------------------
  "LEA-173": { name: "Shatter", targeting: "artifact", resolve: (ctx, [target]) => {
    const permanent = target?.kind === "permanent" ? ctx.state.cards[target.instanceId] : null;
    const definition = permanent && ctx.cardDatabase.getById(permanent.cardId);
    if (!permanent || permanent.zone !== "battlefield" || !/\bArtifact\b/i.test(definition?.type ?? "")) return fizzle(ctx.card);
    return destroyPermanent(ctx, permanent, { regenerate: false });
  } },
  "LEA-177": { name: "Stone Rain", targeting: "land", resolve: destroyTargetLand() },
  "LEA-178": { name: "Tunnel", targeting: "wall", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit || !isWall(hit.definition)) return fizzle(ctx.card);
    return destroyPermanent(ctx, hit.instance, { regenerate: false });
  } },
  "LEA-183": { name: "Wheel of Fortune", targeting: "none", resolve: ctx => {
    const events = [];
    for (const player of ctx.state.players) {
      for (const id of [...player.zones.hand]) ctx.zoneManager.move(id, "graveyard");
      events.push({ type: "hand_discarded", playerId: player.id });
    }
    for (const player of ctx.state.players) { if (ctx.state.status !== "in_progress") break; events.push(...draw(ctx, player.id, 7)); }
    return events;
  } },
  // ---- Green -------------------------------------------------------------
  "LEA-197": { name: "Giant Growth", targeting: "creature", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    tempModifier(ctx, hit.instance, { power: 3, toughness: 3 });
    return [{ type: "stats_modified", instanceId: hit.instance.instanceId, power: 3, toughness: 3, duration: "until_end_of_turn" }];
  } },
  "LEA-193": { name: "Fog", targeting: "none", resolve: ctx => {
    ctx.state.fogTurn = ctx.state.turn.number;
    return [{ type: "fog_active", turn: ctx.state.turn.number }];
  } },
  "LEA-201": { name: "Ice Storm", targeting: "land", resolve: destroyTargetLand() },
  "LEA-214": { name: "Regrowth", targeting: "own_graveyard_card", resolve: (ctx, [target]) => {
    const card = target?.kind === "graveyard_card" ? ctx.state.cards[target.instanceId] : null;
    if (!card || card.zone !== "graveyard" || card.ownerId !== ctx.casterId) return fizzle(ctx.card);
    ctx.zoneManager.move(card.instanceId, "hand");
    return [{ type: "card_returned_from_graveyard", instanceId: card.instanceId, cardId: card.cardId }];
  } },
  "LEA-083": { name: "Time Walk", targeting: "none", resolve: ctx => {
    ctx.state.extraTurns.push(ctx.casterId);
    return [{ type: "extra_turn_scheduled", playerId: ctx.casterId }];
  } },
  "LEA-049": { name: "Blue Elemental Blast", targeting: "blast:R", resolve: (ctx, [t]) => elementalBlast(ctx, t, "R") },
  "LEA-169": { name: "Red Elemental Blast", targeting: "blast:U", resolve: (ctx, [t]) => elementalBlast(ctx, t, "U") },
  "LEA-034": { name: "Resurrection", targeting: "own_graveyard_creature", resolve: (ctx, [target]) => {
    const card = target?.kind === "graveyard_card" ? ctx.state.cards[target.instanceId] : null;
    if (!card || card.zone !== "graveyard" || card.ownerId !== ctx.casterId || !isCreature(ctx.cardDatabase.getById(card.cardId))) return fizzle(ctx.card);
    ctx.zoneManager.move(card.instanceId, "battlefield", { controllerId: ctx.casterId });
    return [{ type: "creature_returned_to_battlefield", instanceId: card.instanceId, cardId: card.cardId }];
  } },
  "LEA-003": { name: "Balance", targeting: "none", note: "Solo le terre (testo Alpha). Il giocatore con più terre scarta automaticamente prima quelle TAPpate.", resolve: ctx => {
    const lands = playerId => landsOf(ctx, (_d, i) => i.controllerId === playerId).sort((a, b) => Number(b.tapped) - Number(a.tapped));
    const [a, b] = ctx.state.players.map(p => lands(p.id));
    const [bigger, diff] = a.length > b.length ? [a, a.length - b.length] : [b, b.length - a.length];
    const events = [];
    for (const land of bigger.slice(0, diff)) { ctx.zoneManager.move(land.instanceId, "graveyard"); events.push({ type: "land_discarded", instanceId: land.instanceId, cardId: land.cardId }); }
    return events;
  } },
  "LEA-104": { name: "Demonic Tutor", targeting: "library_card", note: "Scegli una carta per nome tra quelle del tuo grimorio, poi il grimorio viene rimescolato.", resolve: (ctx, [target]) => {
    const card = target?.kind === "library_card" ? ctx.state.cards[target.instanceId] : null;
    if (!card || card.zone !== "library" || card.ownerId !== ctx.casterId) return fizzle(ctx.card);
    ctx.zoneManager.move(card.instanceId, "hand");
    shuffleLibrary(ctx, ctx.casterId);
    return [{ type: "card_tutored", playerId: ctx.casterId, instanceId: card.instanceId, cardId: card.cardId }];
  } },
  "LEA-084": { name: "Timetwister", targeting: "none", resolve: ctx => {
    const events = [];
    for (const player of ctx.state.players) {
      for (const zone of ["hand", "graveyard"]) for (const id of [...player.zones[zone]]) if (id !== ctx.instance.instanceId) ctx.zoneManager.move(id, "library");
      shuffleLibrary(ctx, player.id);
    }
    for (const player of ctx.state.players) { if (ctx.state.status !== "in_progress") break; events.push(...draw(ctx, player.id, 7)); }
    return events;
  } },
  "LEA-185": { name: "Berserk", targeting: "creature", note: "Non implementata la distruzione a fine turno se la creatura attacca.", resolve: (ctx, [target]) => {
    const hit = creatureTarget(ctx, target);
    if (!hit) return fizzle(ctx.card);
    const power = Math.max(0, getEffectiveStats(hit.instance, hit.definition, ctx)?.power ?? 0);
    tempModifier(ctx, hit.instance, { power, grantAbilities: ["Trample"] });
    return [{ type: "stats_modified", instanceId: hit.instance.instanceId, power, toughness: 0, duration: "until_end_of_turn" }];
  } },
  "LEA-220": { name: "Tranquility", targeting: "none", resolve: ctx => Object.values(ctx.state.cards)
    .filter(i => i.zone === "battlefield" && /\bEnchantment\b/i.test(ctx.cardDatabase.getById(i.cardId)?.type ?? ""))
    .flatMap(i => destroyPermanent(ctx, i, { regenerate: false })) },
  "LEA-056": { name: "Drain Power", targeting: "none", note: "Prende il mana nel pool dell'avversario e quello delle sue terre base stappate.", resolve: ctx => {
    const opponent = opponentOf(ctx, ctx.casterId); const mine = ctx.state.getPlayer(ctx.casterId);
    const colors = { Plains: "W", Island: "U", Swamp: "B", Mountain: "R", Forest: "G" };
    for (const [color, amount] of Object.entries(opponent.manaPool)) { mine.manaPool[color] = (mine.manaPool[color] ?? 0) + amount; }
    opponent.manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    for (const land of landsOf(ctx, (_d, i) => i.controllerId === opponent.id)) {
      const type = getLandTypes(ctx.cardDatabase.getById(land.cardId))[0];
      if (!land.tapped && colors[type] && getLandTypes(ctx.cardDatabase.getById(land.cardId)).length === 1) mine.manaPool[colors[type]] += 1;
      land.tapped = true;
    }
    return [{ type: "mana_drained", from: opponent.id, to: ctx.casterId }];
  } },
  "LEA-096": { name: "Contract from Below", targeting: "none", note: "Senza la regola dell'ante: scarta la mano e pesca otto carte.", resolve: ctx => {
    const me = ctx.state.getPlayer(ctx.casterId);
    for (const id of [...me.zones.hand]) if (id !== ctx.instance.instanceId) ctx.zoneManager.move(id, "graveyard");
    return draw(ctx, ctx.casterId, 8);
  } },
  ...Object.fromEntries([["LEA-032", "Purelace", "W"], ["LEA-082", "Thoughtlace", "U"], ["LEA-101", "Deathlace", "B"], ["LEA-139", "Chaoslace", "R"], ["LEA-207", "Lifelace", "G"]]
    .map(([id2, name, color]) => [id2, { name, targeting: "any_permanent", note: "Solo permanenti già in gioco (non magie in pila).", resolve: (ctx, [t]) => {
      const permanent = t?.kind === "permanent" ? ctx.state.cards[t.instanceId] : null;
      if (!permanent || permanent.zone !== "battlefield") return fizzle(ctx.card);
      permanent.modifiers ??= []; permanent.modifiers.push({ setColor: [color], duration: "permanent" });
      return [{ type: "color_changed", instanceId: permanent.instanceId, color }];
    } }])),
  "LEA-035": { name: "Reverse Damage", targeting: "none", note: "Converte in vita tutto il danno subito in questo turno (non solo quello di una fonte).", resolve: ctx => {
    const amount = takeDamageTally(ctx.state, ctx.casterId);
    const me = ctx.state.getPlayer(ctx.casterId); me.life += 2 * amount; // undo the loss and add it
    return [{ type: "damage_reversed", playerId: me.id, amount, life: me.life }];
  } },
  "LEA-128": { name: "Simulacrum", targeting: "own_creature", resolve: (ctx, [t]) => {
    const hit = creatureTarget(ctx, t);
    if (!hit || hit.instance.controllerId !== ctx.casterId) return fizzle(ctx.card);
    const amount = takeDamageTally(ctx.state, ctx.casterId);
    ctx.state.getPlayer(ctx.casterId).life += amount;
    hit.instance.markedDamage += amount;
    return [{ type: "damage_redirected_to_creature", playerId: ctx.casterId, instanceId: hit.instance.instanceId, amount }];
  } },
  "LEA-188": { name: "Channel", targeting: "none", resolve: ctx => {
    ctx.state.channelTurn = { playerId: ctx.casterId, turn: ctx.state.turn.number };
    return [{ type: "channel_active", playerId: ctx.casterId }];
  } },
  "LEA-221": { name: "Tsunami", targeting: "none", resolve: destroyAllLandsOfType("Island") },
  ...X_SPELLS
});

export const TARGETING = Object.freeze(["none", "creature", "own_creature", "player_or_creature", "land", "artifact",
  "artifact_or_enchantment", "wall", "tappable", "player", "spell", "library_card", "any_permanent", "own_graveyard_creature", "own_graveyard_card", "blocking_creature", "player_mode", "instant_or_sorcery_spell", "creature_walk_change", "creature_protection_change"]);

export function getCatalogSpell(cardId) { return ALPHA_SPELLS[cardId] ?? null; }

export function registerAlphaCatalogResolvers(registry) {
  for (const [cardId, spell] of Object.entries(ALPHA_SPELLS)) {
    if (registry.has(cardId)) continue;
    registry.register(cardId, ctx => {
      const events = spell.resolve(ctx, ctx.targets ?? []);
      if (events[0]?.type !== "spell_fizzled") events.push(...sweepCreatures(ctx));
      return { events };
    });
  }
  return registry;
}
