import { tr } from '../../i18n/index.ts';
import type { ZoneFight } from './types.ts';
import { fightCost } from '../combat/estimate.ts';
import { reactMs } from '../combat/lock.ts';
import { retreatKind } from '../combat/retreat.ts';
import { canCast, readyAt } from '../combat/spells.ts';
import type { Unit } from '../combat/types.ts';
import { HERO_ID } from '../combat-party.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { stat } from '../stats.ts';
import { noteOutingRetreat } from './danger.ts';
import { closeFight, fallenLine, goAround, packNames } from './fight.ts';
import { lootDone } from './loot.ts';
import { startMourn } from './mourn.ts';
import { markStep } from './step.ts';
import { rezzer } from './trip.ts';
import { held } from './tripfight.ts';

/*
 * The decision to break off a lost zone fight (#573): each member reads the pre-pull estimate (`fightCost`) during the fight, reacts
 * after their mastery's time, reads it again and leaves (`Fight.retreat`). The hero and the mates run the same code.
 * `retreatEnd` is what a fight nobody is left in costs.
 */

const R = CONFIG.zone.retreat;

/** Whether a living foe in melee targets him: the one case where a member with nothing to get away with fights it out. */
function heldInMelee(f: ZoneFight, u: Unit): boolean {
  return f.combat.foes.some((x) => x.alive && x.target === u.id && x.mode !== 'ranged');
}

/** Whether his kit has a root, slow or threat drop ready (a speed alone, Sprint, does not get him away from a foe on him). */
function canGetAway(f: ZoneFight, u: Unit): boolean {
  const now = f.combat.now;
  return !!u.kit?.some((r) => ['root', 'slow', 'drop'].includes(retreatKind(r.spell) as string) && readyAt(u, r.spell, now) <= now && canCast(u, r.spell, f.combat));
}

/** Whether the estimate says this member's fight is lost, on the life everyone has now. */
function lostFight(f: ZoneFight, u: Unit): boolean {
  const { party, foes } = f.combat;
  // Whoever is running no longer fights: they and their pets are not counted.
  const running = new Set(party.filter((p) => p.alive && p.runUntil !== undefined).map((p) => p.id));
  const live = party.filter((p) => p.alive && !running.has(p.id) && !(p.owner !== undefined && running.has(p.owner)));
  const lost = fightCost(live, foes.filter((x) => x.alive), u.id);
  const share = u.hp / u.stats.hpMax;
  // Under the life threshold he leaves only with a way to get away: with none, held by a melee foe, he fights it out as a Classic player without a snare does.
  const low = share < R.life && lost > share && (canGetAway(f, u) || !heldInMelee(f, u));
  return low || lost > R.cost;
}

/** Whether a foe came in, or the foes' total life rose, since the last read (the first read only takes the mark). */
function foesChanged(f: ZoneFight): boolean {
  const live = f.combat.foes.filter((x) => x.alive);
  const hp = live.reduce((s, x) => s + x.hp, 0);
  const last = f.retreatSeen;
  const changed = !!last && (hp > last.hp || live.some((x) => !last.ids.has(x.id)));
  const ids = last?.ids ?? new Set<string>();
  for (const x of live) ids.add(x.id);
  f.retreatSeen = { at: f.t, hp, ids };
  return changed;
}

function breakOff(g: Game, f: ZoneFight, u: Unit): void {
  f.combat.retreat(u, R.runMs);
  if (u.runUntil === undefined) return;
  g.say(u.id === HERO_ID ? tr('Tu bats en retraite !') : tr`${f.units.get(u.id)?.name ?? u.name} bat en retraite !`, 'orange');
  retreatLines(g, f);
}

/**
 * Says each slow or root that landed since the last read: a runner's cast may wait for its global cooldown, so this is read every tick.
 * The mark is a record, not a count: `seq` also counts the records a log that is off drops.
 */
export function retreatLines(g: Game, f: ZoneFight): void {
  const log = f.combat.log;
  for (let i = f.retreatRead ? log.lastIndexOf(f.retreatRead) + 1 : 0; i < log.length; i++) {
    const r = log[i];
    if (r.kind === 'retreat') g.say(`${g.content.spells[r.spell]?.name} ralentit ${f.combat.units.get(r.to)?.name}.`, 'faint');
  }
  f.retreatRead = log.at(-1);
}

/** Read every tick of a zone fight that is not PvP and not over; the estimate itself is throttled and gated. */
export function retreatCheck(g: Game, f: ZoneFight): void {
  // The estimate is read every `checkMs`; the first tick only takes the foes' mark.
  const due = !f.retreatSeen || f.t - f.retreatSeen.at >= R.checkMs;
  const changed = due && foesChanged(f);
  for (const u of f.combat.party) {
    if (!u.alive || u.kind === 'pet' || u.runUntil !== undefined) continue;
    const at = f.retreatAt?.get(u.id);
    if (at !== undefined) {
      // A call waiting: no estimate until the reaction is over, then one more read (a fight that turned is not fled).
      if (f.t < at) continue;
      f.retreatAt!.delete(u.id);
      if (lostFight(f, u)) breakOff(g, f, u);
    } else if (due && (changed || u.hp / u.stats.hpMax < R.life) && lostFight(f, u)) {
      (f.retreatAt ??= new Map()).set(u.id, f.t + reactMs(u));
    }
    if (f.combat.over) return;
  }
}

/**
 * The fight ended 'fled': the foes give up. No XP, coins, loot, quest or honor count, and no spawn point goes down; the pack on the way
 * is gone around, an escort starts over, and the retreat weighs on the zone's death cap. A member who fell still needs raising.
 */
export function retreatEnd(g: Game, f: ZoneFight): void {
  const z = g.zone;
  closeFight(g, f);
  if (g.group[0].hp > 0) {
    const many = (f.pack?.length ?? 1) > 1;
    g.say(tr`Tu t’échappes : ${f.pack ? packNames(f.pack) : f.name} ${many ? tr('abandonnent') : tr('abandonne')} la poursuite.`, 'gold');
  } else {
    for (const u of f.combat.party) if (u.left && u.kind !== 'pet') g.say(tr`${f.units.get(u.id)?.name ?? u.name} s’échappe.`, 'gold');
  }
  stat(g, 'retreats');
  g.emit({ type: 'retreat' });
  goAround(g, f, g.group[0].hp > 0 ? tr('Tu') : tr('Une fois relevé, tu'));
  // An escort starts over: its ambushes are fought again.
  const t = f.obj ? z.task : null;
  if (t && f.line >= 0 && t.plan.goals[f.line].kind === 'escort') t.got[f.line] = 0;
  const trip = held(g);
  const capped = noteOutingRetreat(g, trip ? z.travel!.fight?.pack?.[0]?.zone : undefined);
  z.t = 0;
  g.touch('party', 'tracker', 'hud');
  // At the cap a trip is given up (the hearthstone home), as after a death.
  if (trip && capped) {
    g.emit({ type: 'tripFight', died: false, gaveUp: true });
    z.travel = null;
    z.task = null;
    g.say(tr('Tu abandonnes le voyage.'), 'orange');
    g.touch('save');
  } else if (!trip && !f.obj) markStep(g);
  // Someone lies dead: as after a fight won (fightEnd).
  if (g.group.some((m) => m.hp <= 0)) {
    if (g.group[0].hp <= 0 && !rezzer(g)) {
      startMourn(g);
      return;
    }
    z.phase = 'fallen';
    z.t = 0;
    fallenLine(g);
    return;
  }
  // (The abandoned trip leaves no step to close: the group stands on the road and the hearthstone takes it home.)
  if (trip && capped) z.phase = 'wait';
  else lootDone(g);
}
