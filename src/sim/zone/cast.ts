import { low, tr } from '../../i18n/index.ts';
import { lineOf, spellById } from '../../content/index.ts';
import { type SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { stat } from '../stats.ts';
import { castMs, castSpell, gathererFor, gathererRank, gatherSkillUp, heroShort, profName } from '../professions.ts';
import { holderOf, talentSetOf } from '../combat/mods.ts';
import { castMsOf } from '../combat/spells.ts';
import { mateCastPct } from '../combat-party.ts';
import { type Game } from '../game.ts';
import { instantiate, rollLoot } from '../loot-table.ts';
import { heroLooter } from '../loot-conditions.ts';
import { openLoot } from '../loot-window.ts';
import { mountK, roadK, roadShiftOf, stepWaitMs } from '../mount.ts';
import { finishTame } from '../hunter-pet.ts';
import { lowestHp, petsOf, revivePet } from '../pet.ts';
import { applyPoison, poisonsChanged } from '../poisons.ts';
import { applyPosture, beastFormSpell, formOfSpell, holdMsOf, postureChanged, postureDef, postureSpell, queuePostureCast, wantedPosture } from '../posture.ts';
import { castCostPct, nextUtility, utilityOf, UTILITIES, type UtilityPick } from '../uses.ts';
import { restFloor, carriedTier, eatSupplies, mateEats, noMeal, supplyCost, supplyRate, supplyShare, tierRef, supplyKinds } from '../road.ts';
import { hasMana } from '../scale.ts';
import { commaSegs, msg } from '../text.ts';
import { type MealKind, type Mate } from '../types.ts';
import { mateTalents } from '../talents.ts';
import { type EatRefusal, type OutingNode, type ZoneCast, type ZoneGather } from './types.ts';
import { objectiveEvent } from './quests.ts';
import { heroDrop, lootDone } from './loot.ts';
import { stepDone, markStep, afterStep } from './step.ts';
import { ensureLeg, foodByFerry, provisionsOut } from './walk.ts';
import { gatherPoint } from './spawns.ts';

const Z = CONFIG.zone;

/** « posture défensive » from « Posture défensive »: a French name as it reads inside a sentence. */
const lower = (s: string): string => low(s.charAt(0)) + s.slice(1);

/**
 * How much of the walk to the next step a group that stood `stood` game ms at a loot window skips: that much of it,
 * except to a step it has no approach of its own to (a chest, a resource node, a gathering: the group walks there; render/walk.ts
 * stepRoad).
 */
export function walkSkipped(g: Game, stood: number): number {
  const z = g.zone;
  const n = z.track[z.outing];
  if (!n || n.kind === 'chest' || n.kind === 'node' || objectiveEvent(g, n) !== null) return 0;
  // (The walk to the next step is planned now, once the step is the next one: restOrWait puts the phase on `wait` before it asks.)
  if (z.phase === 'wait') ensureLeg(g);
  return Math.min(stood, stepWaitMs(g));
}

/**
 * Eat and drink when someone is low, else on to the next fight; `stood`: game ms the group already stood there (a loot
 * window), taken off the walk to the next step (walkSkipped).
 */
export function restOrWait(g: Game, stood = 0, chain = 0): void {
  postureChanged(g);
  poisonsChanged(g);
  const z = g.zone;
  const R = Z.rest;
  revivePet(g);
  // A utility first (Conjure Food, Life Tap, Evocation: uses.ts), as a real cast, one at a time: when it ends, the rest is decided again.
  const util = !z.cast && chain < CONFIG.combat.utility.maxPerRest ? nextUtility(g) : null;
  if (util) {
    queueUtility(g, util, chain);
    z.phase = 'wait';
    z.t = 0;
    return;
  }
  // The hero sits down under what the next fight costs them (road.ts restFloor), the others under the meal's floors.
  const floor = restFloor(g);
  const tired = z.rezzed || g.group.some((m) => m.hp < (m.me ? floor.hp : R.hpBelow)) || petsOf(g).some((p) => p.hp < R.hpBelow)
    || g.group.some((m) => hasMana(g.content, m.cls) && m.mana < (m.me ? floor.mana : R.manaBelow));
  z.t = 0;
  const rezzed = z.rezzed;
  z.rezzed = false;
  if (tired) startMeal(g, R.eatBelow, rezzed ? tr('Le groupe se repose après la résurrection') : g.group.length > 1 ? tr('Le groupe fait une pause') : tr('Tu fais une pause'));
  else {
    z.phase = 'wait';
    z.t = walkSkipped(g, stood);
    if (z.t > 0) ensureLeg(g).skipMs = z.t;
    // The road the loot window stood for is road walked all the same (the way home walks it back).
    z.walked += z.t * roadK(g);
  }
}

/** Queues a utility as a real cast (phase 'cast' from the next 'wait'): its length is what the utility holds the hero. */
export function queueUtility(g: Game, u: UtilityPick, chain: number): void {
  g.zone.cast = { line: u.line, spell: u.spell.id, ms: UTILITIES[u.kind].holdMs(g, u.spell), why: 'utility', from: 0, chain };
}

/** What the hero says when a posture takes effect (a stance, a form, a demon, an aura, stealth…). */
export function postureLine(g: Game, line: string): string {
  const fr = lineOf(g.content, g.player.cls, line).fr;
  const kind = g.hero.def.posture?.kind;
  const pet = g.hero.def.posture?.kind === 'demon' ? g.pets.get(g.group[0].name) : undefined;
  switch (kind) {
    case 'demon': {
      const name = lower((pet?.creature && g.content.minionNames[pet.creature]) || fr);
      return tr`Tu invoques ${/^succube/.test(name) ? 'ta' : 'ton'} ${name}.`;
    }
    case 'stance': return tr`Tu passes en ${lower(fr)}.`;
    case 'form': return formOfSpell(postureSpell(g, line)) === 'prowl' ? tr('Tu rôderas avant chaque combat.') : tr`Tu prends la ${lower(fr)}.`;
    case 'stealth': return tr('Tu te camoufleras avant chaque combat.');
    default: return tr`${fr} : en vigueur.`;
  }
}

/** What a partner says when their posture takes effect (a stance, a form, a demon, an aura, stealth…): the hero's line (postureLine) in the third person. */
export function matePostureLine(g: Game, m: Mate, spell: SpellDef): string {
  const fr = lineOf(g.content, m.cls, spell.line).fr;
  switch (postureDef(g.content, m.cls)?.kind) {
    case 'demon': return tr`${m.name} invoque son démon.`;
    case 'stance': return tr`${m.name} passe en ${lower(fr)}.`;
    case 'form': return formOfSpell(spell) === 'prowl' ? tr`${m.name} rôdera avant chaque combat.` : tr`${m.name} prend la ${lower(fr)}.`;
    case 'stealth': return tr`${m.name} se camouflera avant chaque combat.`;
    default: return tr`${m.name} : ${fr}.`;
  }
}

/**
 * The hero's road shift for this walk (#55 point 4): a druid who knows Travel Form, a hunter the Aspect of the Cheetah, casts it where the
 * walk begins, paid in its mana and its global cooldown, and casts their fight posture again on arrival (queueArrival), paid too. Queued once
 * per walk (`shiftFor`); skipped (the walk goes at the normal pace) with no walk left, a mount as fast, or not the mana for both casts: nobody
 * drinks for a shift. Partners walk at the group's pace and do not shift.
 * Only when it pays (the owner, 2026-11-16, #55): the time the shift takes off what is left of the walk must be more than the global cooldowns
 * of its two casts, as a player would judge it; a druid in a form or a hunter with an aspect walks a 40-yard step on foot.
 */
export function queueShift(g: Game): boolean {
  const z = g.zone;
  if (z.shift || z.shiftFor === z.outing) return false;
  z.shiftFor = z.outing;
  const me = g.group[0];
  const pick = me.hp > 0 && z.t < stepWaitMs(g) ? roadShiftOf(g) : null;
  if (!pick) return false;
  const back = z.posture ? postureSpell(g, z.posture) : null;
  if (me.mana < castCostPct(g, pick.spell) + (back ? castCostPct(g, back) : 0)) return false;
  const holder = holderOf(talentSetOf(g.content, g.player.cls, g.player.talents));
  const ms = holdMsOf(castMsOf(holder, pick.spell), pick.spell);
  const backMs = back ? holdMsOf(castMsOf(holder, back), back) : 0;
  // The walk left at the current pace, and at the shift's.
  const left = Math.max(0, stepWaitMs(g) - z.t);
  if (left - (left * mountK(g)) / pick.k <= ms + backMs) return false;
  z.cast = { line: pick.line, spell: pick.spell.id, ms, why: 'shift', from: 0 };
  return true;
}

/** The walk is over with a shift taken: the fight posture is cast again before the step begins (a posture in effect: a cast, paid). True when it was queued. */
export function queueArrival(g: Game): boolean {
  const z = g.zone;
  const s = z.shift;
  if (!s || s.arrived) return false;
  s.arrived = true;
  const back = z.posture ? postureSpell(g, z.posture) : null;
  if (!back) return false;
  const ms = holdMsOf(castMsOf(holderOf(talentSetOf(g.content, g.player.cls, g.player.talents)), back), back);
  z.cast = { line: z.posture, spell: back.id, ms, why: 'unshift', from: 0 };
  return true;
}

/** The shift ends with nothing cast (the next step begins, a meal sits the hero down, the night, a flight, a dungeon). */
export const dropShift = (g: Game): void => {
  g.zone.shift = null;
};

/**
 * The cast waiting is begun: the hero stops and casts it on the cast bar (phase 'cast'), after a drink if the mana is short for
 * it (the drink-first rule: « Tu bois avant d’invoquer… », the cast starts at the next wait). An instant spell (a stance, a form)
 * passes in one tick with no bar. Only the zone's walk begins it (a fight, a dungeon, a night, a flight wait). A partner's demon
 * (`c.who`) goes by the same rule, the group stopped and waiting, with no bar: the bar is the hero's.
 */
export function beginCast(g: Game): void {
  const z = g.zone;
  const c = z.cast!;
  // Classic's Tame Beast is no spell of the world (1515 is not in the dump): it costs no mana, has no cast event and its bar is the window's.
  if (c.why === 'tame') {
    c.from = z.t;
    z.phase = 'cast';
    z.t = 0;
    g.touch('hud');
    return;
  }
  const spell = spellById(g.content, c.spell);
  const me = g.group[0];
  // A utility that waited through a night or a flight is judged again: its moment may be gone.
  if (c.why === 'utility' && !UTILITIES[utilityOf(spell)!].holds(g, spell)) {
    z.cast = null;
    return;
  }
  if (c.who) {
    const pct = mateCastPct(g, c.who, spell);
    const joining = c.why === 'join';
    // (A rest ends at 99.5 %: a cost of the whole pool, Summon Voidwalker's 100 %, is met by a full one.)
    if (c.who.mana < Math.min(pct, 99.5)) {
      z.t = 0;
      return startMeal(g, pct, joining ? tr`${c.who.name} boit avant de se préparer` : tr`${c.who.name} boit avant d’invoquer son démon`, 'drink');
    }
    // (A partner's instant posture, a stance, is just taken: no line before it.)
    if (!joining) g.say(tr`${c.who.name} invoque de nouveau son démon : le groupe attend.`, 'faint');
    else if (c.ms > 0) g.say(tr`${c.who.name} se prépare : le groupe attend.`, 'faint');
  } else {
    // A gathering costs nothing: the cast is the work itself.
    const pct = c.gather ? 0 : Math.min(100, castCostPct(g, spell));
    // Nobody drinks for a road shift: it was cast with the mana for it and for the fight posture after it; a walk that could not afford both goes on foot.
    if (c.why === 'shift' && me.mana < pct) {
      z.cast = null;
      return;
    }
    if (pct > 0 && me.mana < pct) {
      const fr = lineOf(g.content, g.player.cls, spell.line).fr;
      z.t = 0;
      return startMeal(g, pct, supplyKinds(g).includes('drink') ? tr`Tu bois avant de lancer ${fr}` : tr`Tu te reposes avant de lancer ${fr}`, 'drink');
    }
  }
  c.from = z.t;
  z.phase = 'cast';
  z.t = 0;
  if (!c.who) g.emit({ type: 'cast', spell: c.spell, ms: c.ms });
  g.touch('hud');
  if (c.ms <= 0) finishCast(g);
}

/**
 * The cast ends: the hero's mana pays for it (its percent of their pool), then a posture is in effect (posture.ts applyPosture,
 * and a line of the chat) or a utility lands (uses.ts UTILITIES) and the rest is decided again (the next utility, the meal, the walk).
 * A partner's demon: their mana pays, it stands beside them at full life (petsOf makes it).
 */
export function finishCast(g: Game): void {
  const z = g.zone;
  const c = z.cast!;
  if (c.gather) return gatherUse(g, c, c.gather);
  z.cast = null;
  if (c.why === 'tame') {
    z.phase = 'wait';
    z.t = c.from;
    return finishTame(g, c.tame!);
  }
  const spell = spellById(g.content, c.spell);
  const me = g.group[0];
  if (c.who) {
    if (g.group.includes(c.who)) {
      c.who.mana = Math.max(0, c.who.mana - mateCastPct(g, c.who, spell));
      delete c.who.demonGone;
      // The posture is taken: they fight in it from now on, and a warlock's demon stands beside them at full life (petsOf makes it).
      g.unposed.delete(c.who.name);
      petsOf(g);
      if (c.why === 'join') g.say(matePostureLine(g, c.who, spell), 'faint');
    }
  } else me.mana = Math.max(0, me.mana - castCostPct(g, spell));
  z.phase = 'wait';
  z.t = c.from;
  g.touch('party', 'hud');
  if (c.who) return;
  // The road shift is on for this walk; on arrival the fight posture is cast again (the posture in effect never changed: only the hero's speed and, in the render, their form).
  if (c.why === 'shift') {
    z.shift = { line: c.line!, k: CONFIG.mount.roadSpells[c.line!], arrived: false };
    return;
  }
  if (c.why === 'unshift') return void g.emit({ type: 'posture', line: c.line });
  if (c.why === 'utility') {
    UTILITIES[utilityOf(spell)!].apply(g, spell);
    return restOrWait(g, 0, (c.chain ?? 0) + 1);
  }
  if (c.why === 'poison') {
    applyPoison(g, c.hand!, c.spell);
    return poisonsChanged(g);
  }
  applyPosture(g, c.line);
  if (c.line) g.say(postureLine(g, c.line), 'faint');
  poisonsChanged(g);
}

/* ---------- gathering (sim/professions.ts) ---------- */

/**
 * The first cast of a gathering that `z.cast.gather` holds: the gatherer's rank gives the spell and its cast time (the client's,
 * Mining 3.2 s, Herbalism 5 s, Skinning 2 to 3 s) and the cast bar fills once per use.
 */
export function startGather(g: Game): void {
  const c = g.zone.cast!;
  const gt = c.gather!;
  const rank = gathererRank(g, gt.who, gt.prof);
  c.spell = castSpell(g.content, gt.prof, rank);
  c.ms = castMs(g.content, gt.prof, rank);
  beginCast(g);
}

/**
 * A resource node step: the hero gathers it when they have the profession at the node's skill, else a partner who can (the
 * group waits); else nobody stops: the walk to the node was the walk, the step costs no more time.
 */
export function startNode(g: Game, node: OutingNode): void {
  const z = g.zone;
  const def = node.node;
  if (!def) return stepDone(g);
  const who = gathererFor(g, def.prof, def.skill);
  if (!who) {
    if (heroShort(g, def.prof, def.skill)) g.say(tr`${def.prof === 'mining' ? tr('Un filon') : tr('Une plante')} : ${def.name}. Il te faudrait ${profName(g.content, def.prof)} (${def.skill}).`, 'faint');
    stepDone(g);
    // Passed without stopping: the next step comes at the next tick (the walk to this one was the walk).
    if (z.phase === 'wait') z.t = stepWaitMs(g);
    return;
  }
  const uses = def.uses[0] + g.rng.gather.int(def.uses[1] - def.uses[0] + 1);
  z.cast = { line: null, spell: 0, ms: 0, why: 'gather', from: 0, gather: { prof: def.prof, who, req: def.skill, left: uses, pickup: [], node: def, name: def.name, src: 'node', loot: def.loot, uses: 0 } };
  startGather(g);
}

/**
 * One use of a gathering is done. The hero's own: the table rolls into the pickup (theirs alone: no Group Loot) and the skill may
 * rise. More uses left: the bar fills again at once. The last one: the hero's loot window opens (a node's step is counted
 * first), a partner's work is one line; then the step goes on.
 */
export function gatherUse(g: Game, c: ZoneCast, gt: ZoneGather): void {
  const z = g.zone;
  gt.uses++;
  if (gt.who.me) {
    if (z.sum) z.sum.gathers++;
    // The goal « Récolter » counts the items its material gives: the goal's node (its target, or, with none, the nodes the route walks to for it).
    const goal = g.player.outingGoal;
    const counts = gt.src === 'node' && gt.node && goal.kind === 'gather' && (goal.target ? goal.target === gt.node.id : !!z.track[z.outing]?.goal);
    for (const d of rollLoot(g.rng.loot, g.content, gt.loot, heroLooter(g))) {
      const it = instantiate(g.content, d.id, g.rng.loot);
      if (it) {
        heroDrop(g, it, d.count, gt.pickup);
        if (counts) z.gathered += d.count;
      }
    }
    gatherSkillUp(g, gt.prof, gt.req);
  }
  gt.left--;
  if (gt.left > 0) {
    z.phase = 'cast';
    z.t = 0;
    g.emit({ type: 'cast', spell: c.spell, ms: c.ms });
    g.touch('hud');
    return;
  }
  z.cast = null;
  z.phase = 'wait';
  z.t = 0;
  g.touch('party', 'hud');
  g.emit({ type: 'gather', prof: gt.prof, who: gt.who.me ? 'me' : 'mate', uses: gt.uses });
  // A node of the zone's own points is down for its respawn (spawns.ts).
  const at = gt.src === 'node' ? z.track[z.outing] : undefined;
  if (at?.kind === 'node' && at.point !== undefined) gatherPoint(g, g.player.zone, at.point);
  if (gt.who.me) {
    if (gt.src === 'node') stat(g, 'nodesGathered');
    else stat(g, 'skinned', gt.uses);
    if (gt.src === 'node') markStep(g);
    if (openLoot(g, gt.name, gt.src, 0, gt.pickup)) {
      z.phase = 'loot';
      z.t = 0;
      return;
    }
    return gt.src === 'node' ? afterStep(g) : lootDone(g);
  }
  g.say(gt.src === 'node' ? tr`${gt.who.name} récolte ${gt.name}.` : tr`${gt.who.name} dépèce les corps.`, 'faint');
  if (gt.src === 'node') stepDone(g);
  else lootDone(g);
}

/**
 * A meal: the hero eats one food under `below` life and drinks one drink under `below` mana (if they spend mana) of the
 * tier they carry, a second one when the first won't take them back over rest.eatBelow (rest.unitsPerMeal at most):
 * their points come back at their tier's rate (road.ts supplyRate), the natural rest on top. Partners bring their own.
 * With nothing left for what they need and « Rentrer quand les provisions sont épuisées », the hearthstone instead.
 */
export function startMeal(g: Game, below: number, lead: string, only?: MealKind): void {
  const z = g.zone;
  const p = g.player;
  const me = g.group[0];
  // Feed Pet: the pet eats from the hero's food, so the meal is judged on the lower of their lives.
  const hp = lowestHp(g);
  // (`only`: the drink before a cast. The kinds the hero needs: a warlock who taps his life drinks nothing, a mage drinks what he conjured.)
  const want: Record<MealKind, boolean> = { food: only !== 'drink' && hp < below, drink: only !== 'food' && supplyKinds(g).includes('drink') && me.mana < below };
  const has: Record<MealKind, boolean> = { food: want.food && p.supplies.food > 0, drink: want.drink && p.supplies.drink > 0 };
  // Home for provisions only if the purse can pay for some (a broke hero walks home to buy nothing, and out again after one step: they hunt on and rest as they can), and never by the ferry (#632).
  const lacks = (k: MealKind): boolean => want[k] && !has[k];
  const canBuy = (['food', 'drink'] as const).some((k) => lacks(k) && p.gold >= supplyCost(g, k, carriedTier(g, k)));
  if (p.hearthWhenOut && (lacks('food') || lacks('drink')) && canBuy && !foodByFerry(g)) return provisionsOut(g);
  const { meal, eaten } = eatSupplies(g, has, { food: hp, drink: me.mana });
  // The hero sits down: a road shift is over (the walk goes on at the normal pace).
  dropShift(g);
  const missing = (want.food && !has.food) || (want.drink && !has.drink);
  if (meal.drink.left > 0) drinkDropsForm(g);
  // A partner druid who drinks leaves their form too, and pays for it again when the rest ends.
  for (const m of g.group) if (!m.me && m.mana < below && beastFormSpell(g.content, m.cls, m.role, m.level ?? p.level, mateTalents(g, m))) m.drank = true;
  z.meal = meal;
  // The partners sit down by the same rules, from their own stock.
  for (const m of g.group) if (!m.me) mateEats(g, m, below);
  z.phase = 'rest';
  z.t = 0;
  z.walkFrom = 0;
  const node = z.track[z.outing];
  if (node) node.meals = (node.meals ?? 0) + 1;
  const more = missing ? tr`. Plus rien ${want.food && !has.food ? tr('à manger') : tr('à boire')} : tu récupères lentement` : '';
  g.say(eaten.length ? [tr`${lead} : `, ...commaSegs(eaten), `${more}.`] : missing ? tr`${lead} sans provisions : tu récupères lentement.` : `${lead}.`, missing ? 'orange' : 'faint');
  g.emit({ type: 'rest' });
  if (eaten.length) g.touch('inventory', 'save', 'tracker');
}

/** A druid who drinks leaves his form; the rest ends, the form is cast again, paid in mana (the MVP's « payée à la première prise et après chaque boisson »). */
export function drinkDropsForm(g: Game): void {
  const z = g.zone;
  if (!z.posture) return;
  const form = formOfSpell(postureSpell(g, z.posture));
  if (form !== 'bear' && form !== 'cat' && form !== 'prowl' && form !== 'moonkin') return;
  applyPosture(g, null);
  const want = wantedPosture(g);
  if (want && !z.cast) queuePostureCast(g, want, 'reshift');
}

/** Why the hero can't sit and eat (or drink) one of `kind` now, or null: the bag's tooltip and the command read it. */
export function eatBlock(g: Game, kind: MealKind): EatRefusal | null {
  const z = g.zone;
  const me = g.group[0];
  if (g.player.supplies[kind] <= 0 || (kind === 'drink' && !supplyKinds(g).includes('drink'))) return 'none';
  if (g.mode !== 'zone') return 'dungeon';
  if (!me || me.hp <= 0 || z.phase === 'dead' || z.phase === 'mourn') return 'dead';
  if (z.phase !== 'wait' && z.phase !== 'rest') return 'busy';
  if (z.phase === 'rest' && z.meal[kind].left > 0) return 'eating';
  if ((kind === 'food' ? lowestHp(g) : me.mana) >= 99.5) return 'full';
  return null;
}

export function eatRefusal(kind: MealKind, why: EatRefusal): string {
  const food = kind === 'food';
  switch (why) {
    case 'none': return food ? tr('Tu n’as plus rien à manger.') : tr('Tu n’as plus rien à boire.');
    case 'dead': return tr('Tu ne peux pas manger : tu es mort.');
    case 'dungeon': return tr('En donjon, le groupe mange entre deux combats, à son rythme.');
    case 'busy': return food ? tr('Tu ne peux manger qu’en chemin, entre deux étapes.') : tr('Tu ne peux boire qu’en chemin, entre deux étapes.');
    case 'eating': return food ? tr('Tu manges déjà.') : tr('Tu bois déjà.');
    case 'full': return food ? tr('Tu es déjà en pleine forme.') : tr('Ton mana est déjà au maximum.');
  }
}

/**
 * The `eat` command (#105, the owner 2026-11-13: « the player could even click the food in the bags to make the hero eat »): on the walk between
 * two pulls, the hero sits down now and eats one food (or drinks one drink) of the tier they carry, instead of waiting for rest.eatBelow. The
 * walk stops where it is and goes on from there once the rest is over (`walkFrom`); during a meal under way, the other kind is added to it.
 * It is the meal's own rest (the natural rest on top, the partners at theirs, it ends when everyone is full), and a drink drops a druid's form.
 * Refused with a red line (eatBlock). The automatic meal stays; the headless runs never send this, so the balance is the same.
 */
export function eatByHand(g: Game, kind: MealKind): void {
  const why = eatBlock(g, kind);
  if (why) return void g.say(eatRefusal(kind, why), 'red');
  const z = g.zone;
  const p = g.player;
  const tier = carriedTier(g, kind);
  const sits = z.phase === 'wait';
  if (sits) {
    dropShift(g);
    z.walkFrom = Math.min(z.t, stepWaitMs(g));
    z.meal = noMeal();
    z.phase = 'rest';
    z.t = 0;
    const node = z.track[z.outing];
    if (node) node.meals = (node.meals ?? 0) + 1;
    g.emit({ type: 'rest' });
  }
  p.supplies[kind]--;
  z.meal[kind] = { left: supplyShare(g, kind, tier), rate: supplyRate(g, kind, tier) };
  if (kind === 'drink') drinkDropsForm(g);
  const lead = kind === 'food' ? (sits ? tr('Tu t’assois pour manger') : tr('Tu manges aussi')) : sits ? tr('Tu t’assois pour boire') : tr('Tu bois aussi');
  g.say(msg`${lead} : ${tierRef(g.content, tier)} (encore ${p.supplies[kind]}).`, 'faint');
  g.touch('inventory', 'save', 'tracker');
}
