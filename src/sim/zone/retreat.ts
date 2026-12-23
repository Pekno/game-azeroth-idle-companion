import type { ZoneFight } from './types.ts';
import { fightCost } from '../combat/estimate.ts';
import { reactMs } from '../combat/lock.ts';
import type { Unit } from '../combat/types.ts';
import { HERO_ID } from '../combat-party.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';

/*
 * The decision to break off a lost zone fight (#573): each member reads the pre-pull estimate (`fightCost`) during the fight, reacts
 * after their mastery's time, reads it again and leaves (`Fight.retreat`). The hero and the mates run the same code.
 */

const R = CONFIG.zone.retreat;

/** Whether the estimate says this member's fight is lost, on the life everyone has now. */
function lostFight(f: ZoneFight, u: Unit): boolean {
  const { party, foes } = f.combat;
  // Whoever is running no longer fights: they and their pets are not counted.
  const running = new Set(party.filter((p) => p.alive && p.runUntil !== undefined).map((p) => p.id));
  const live = party.filter((p) => p.alive && !running.has(p.id) && !(p.owner !== undefined && running.has(p.owner)));
  const lost = fightCost(live, foes.filter((x) => x.alive), u.id);
  return (u.hp / u.stats.hpMax < R.life && lost > u.hp / u.stats.hpMax) || lost > R.cost;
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
  const before = f.combat.seq;
  f.combat.retreat(u, R.runMs);
  if (u.runUntil === undefined) return;
  g.say(u.id === HERO_ID ? 'Tu bats en retraite !' : `${f.units.get(u.id)?.name ?? u.name} bat en retraite !`, 'orange');
  const fresh = Math.min(f.combat.seq - before, f.combat.log.length);
  for (const r of f.combat.log.slice(f.combat.log.length - fresh)) {
    if (r.kind !== 'retreat') continue;
    g.say(`${g.content.spells[r.spell]?.name} ralentit ${f.combat.units.get(r.to)?.name}.`, 'faint');
  }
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
