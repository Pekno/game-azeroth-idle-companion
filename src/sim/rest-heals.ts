import { tr } from '../i18n/index.ts';
import { mateId } from './combat-party.ts';
import { pushRecord } from './combat-log.ts';
import { CONFIG } from './config.ts';
import { directHeal, healWorth, type Unit } from './combat/index.ts';
import type { Game } from './game.ts';
import { petsOf } from './pet.ts';
import { raidMates } from './raid.ts';
import { rezCastMs, rezCostPct as costPct, rezName, rezSpellOf, riseOf } from './rez.ts';
import { eatSupplies, mateEats } from './road.ts';
import type { Mend } from './run.ts';
import type { Mate } from './types.ts';
import type { SpellDef } from '../content/types.ts';

/*
 * The break's healers (issue #52, the owner, 2026-11-29: « have the healer heal the people with low HP before drinking »): at a
 * break (run.ts restStep), each living healer casts its own direct heals at the members and pets under the break's floor
 * (`Run.restTo`), the lowest first, paying their real mana, then goes back to drinking. The amount is the heal's expected value
 * (the rank's mean plus the healing bonus, `healWorth`): no roll, no crit, so the break draws nothing from any stream.
 *
 * The rez casts after a won fight are here too (#618, rez.ts): each living member who knows their class's rez line raises one body
 * the others are not on, several at once, for the spell's cast and mana; one short of mana drinks first.
 */

/** The unit a mate stands for in the break's fight (null with no fight, or no unit). */
const unitOf = (g: Game, m: Mate): Unit | undefined => g.run?.fight?.combat.units.get(mateId(m));

/** The heal spells of a healer's bar: the direct heals, each with its ranks (the lowest first). */
function healRanks(u: Unit): SpellDef[][] {
  const out: SpellDef[][] = [];
  for (const e of u.rotation) {
    if (e.cond !== 'heal' || !directHeal(e.spell)) continue;
    out.push(e.ranks && e.ranks.length ? [...e.ranks] : [e.spell]);
  }
  return out;
}

/** Whether a mate is under a mend of its own (casting). */
export const mending = (mends: readonly Mend[], m: Mate): boolean => mends.some((x) => x.by === m);

/** A five-person group's chat names each rez; a ten's and a raid's says one line (run.ts). */
export const namesRezzes = (g: Game): boolean => !g.run!.raid && !g.run!.others.length;

/** The rez a member could cast at this break: alive, still there, with a unit of the fight just won and a rez line known; else null. */
export function raiserSpell(g: Game, m: Mate): SpellDef | null {
  return !m.gone && !m.pet && m.hp > 0 && unitOf(g, m) ? rezSpellOf(g, m) : null;
}

/** The bodies lying at the break. */
export const downSeats = (g: Game): Mate[] => raidMates(g.run!).filter((m) => !m.gone && m.hp <= 0);

/**
 * The rez casts begin: each rezzer with nothing under way takes the first body no rez is aimed at, when their mana covers it. The
 * healers come first, then the hero, then the others. A body still waiting then has its short rezzers sit and drink, once a break.
 */
function startRezzes(g: Game): void {
  const r = g.run!;
  const rank = (m: Mate): number => (m.me ? 1 : m.role === 'heal' ? 0 : 2);
  const seats = [...raidMates(r)].sort((a, b) => rank(a) - rank(b));
  const unclaimed = downSeats(g).filter((m) => unitOf(g, m) && !r.mends.some((x) => x.rez && x.to === m));
  const short: Array<{ m: Mate; spell: SpellDef }> = [];
  for (const m of seats) {
    if (!unclaimed.length) return;
    const spell = raiserSpell(g, m);
    if (!spell || mending(r.mends, m) || (m.me && r.cast)) continue;
    const u = unitOf(g, m)!;
    if (m.mana < costPct(g, m, u, spell)) {
      short.push({ m, spell });
      continue;
    }
    const to = unclaimed.shift()!;
    const ms = rezCastMs(u, spell);
    r.mends.push({ by: m, to, spell, t: 0, ms, amount: 0, rez: true });
    pushRecord(g.combat, { t: r.t, kind: 'cast', by: mateId(m), to: mateId(to), spell: spell.id, school: spell.school });
    if (namesRezzes(g)) {
      const what = tr`${rezName(g, m, spell)} sur ${to.me ? tr('toi') : to.name} (${Math.round(ms / 1000)} s)`;
      g.say(m.me ? tr`Tu lances ${what}.` : tr`${m.name} lance ${what}.`, 'faint');
    }
  }
  if (!unclaimed.length) return;
  for (const { m, spell } of short) {
    if (r.rezDrank.has(m)) continue;
    r.rezDrank.add(m);
    // (A drink with something left to give is finished before another is opened.)
    if (m.me) {
      if (r.meal.drink.left <= 0) r.meal = { food: r.meal.food, drink: eatSupplies(g, { food: false, drink: true }, { food: m.hp, drink: m.mana }).meal.drink };
      g.touch('inventory', 'save');
    } else if (!m.meal || m.meal.drink.left <= 0) mateEats(g, m, 101);
    // (Said only when something is drunk: an empty bag leaves the break's natural regeneration alone.)
    if (namesRezzes(g) && ((m.me ? r.meal : m.meal)?.drink.left ?? 0) > 0) g.say(m.me ? tr`Tu bois avant de lancer ${rezName(g, m, spell)}.` : tr`${m.name} boit avant de lancer ${rezName(g, m, spell)}.`, 'faint');
  }
}

/** Life percent of a target, with the heals already aimed at it counted. */
function projected(g: Game, mends: readonly Mend[], t: Mate): number {
  const u = unitOf(g, t);
  const max = u?.stats.hpMax ?? 0;
  if (max <= 0) return t.hp;
  let sum = 0;
  for (const x of mends) if (x.to === t) sum += x.amount;
  return t.hp + (100 * sum) / max;
}

/**
 * The break's healers cast and land their heals, `dt` ms of the break (run.ts restStep, before the regen). A healer with no mend
 * under way (and, for the hero, no utility cast) picks the lowest of the group under the floor and starts one; a mend lands when
 * its cast time is over: the target's life rises, the caster pays its mana, and the records say so. The rez casts land with them
 * and start before any new heal; a rezzer with a body left to raise keeps their mana for it.
 * Returns the bodies that stood up this tick. With nobody left who can raise one, it comes back from the entrance at
 * CONFIG.dungeon.rezAt, so the break ends.
 */
export function stepMends(g: Game, dt: number): Mate[] {
  const r = g.run;
  if (!r || !r.fight) return [];
  const risen: Mate[] = [];
  const floor = r.restTo;
  const seats = raidMates(r);
  const targets: Mate[] = [...seats.filter((m) => !m.gone), ...petsOf(g).filter((p) => p.hp > 0 && unitOf(g, p))];
  // The mends under way land first (so a healer can start its next in the same tick).
  for (const x of [...r.mends]) {
    x.t += dt;
    if (x.t < x.ms) continue;
    r.mends.splice(r.mends.indexOf(x), 1);
    const from = unitOf(g, x.by);
    const to = unitOf(g, x.to);
    if (!from || !to) continue;
    if (x.rez) {
      if (x.to.hp > 0 || x.to.gone) continue;
      x.by.mana = Math.max(0, x.by.mana - costPct(g, x.by, from, x.spell));
      const rise = riseOf(to, x.spell);
      x.to.hp = rise.hp;
      x.to.mana = rise.mana;
      risen.push(x.to);
      if (namesRezzes(g)) g.say(x.to.me ? tr('Tu te relèves.') : tr`${x.to.name} se relève.`, 'faint');
      g.touch('party');
      continue;
    }
    if (x.to.hp <= 0) continue;
    const gain = Math.min(100 - x.to.hp, (100 * x.amount) / Math.max(1, to.stats.hpMax));
    x.to.hp += gain;
    x.by.mana = Math.max(0, x.by.mana - costPct(g, x.by, from, x.spell));
    const real = (gain / 100) * to.stats.hpMax;
    pushRecord(g.combat, { t: r.t, kind: 'heal', by: mateId(x.by), to: mateId(x.to), spell: x.spell.id, amount: Math.round(real), over: Math.max(0, Math.round(x.amount - real)), school: x.spell.school });
    g.touch('party');
  }
  for (const m of downSeats(g)) {
    // (Nobody can raise them: no rezzer left, or a member who took the seat after the fight.)
    if (r.mends.some((x) => x.rez && x.to === m) || (unitOf(g, m) && seats.some((s) => raiserSpell(g, s)))) continue;
    m.hp = CONFIG.dungeon.rezAt;
    risen.push(m);
    if (namesRezzes(g)) g.say(m.me ? tr('Tu reviens de l’entrée.') : tr`${m.name} revient de l’entrée.`, 'faint');
    g.touch('party');
  }
  startRezzes(g);
  const waiting = downSeats(g).some((m) => !r.mends.some((x) => x.rez && x.to === m));
  for (const m of seats) {
    if (m.role !== 'heal' || m.gone || mending(r.mends, m) || m.hp <= 0) continue;
    if (m.me && r.cast) continue;
    if (waiting && raiserSpell(g, m)) continue;
    const u = unitOf(g, m);
    if (!u) continue;
    const lines = healRanks(u);
    if (!lines.length) continue;
    // The lowest projected life under the floor.
    let pick: Mate | null = null;
    let low = floor;
    // (A partner healer brings its own food and does not spend its mana on itself: the hero's own healer does.)
    for (const t of targets) {
      if ((t === m && !m.me) || t.hp <= 0) continue;
      const p = projected(g, r.mends, t);
      if (p < low) { low = p; pick = t; }
    }
    if (!pick) continue;
    const tu = unitOf(g, pick);
    if (!tu) continue;
    const missing = ((floor - low) / 100) * tu.stats.hpMax;
    // The first line's lowest rank that covers what is missing, else its top rank.
    const ranks = lines[0];
    const spell = ranks.find((s) => healWorth(u, s) >= missing) ?? ranks[ranks.length - 1];
    if (m.mana < costPct(g, m, u, spell)) continue;
    r.mends.push({ by: m, to: pick, spell, t: 0, ms: spell.castMs, amount: healWorth(u, spell) });
    pushRecord(g.combat, { t: r.t, kind: 'cast', by: mateId(m), to: mateId(pick), spell: spell.id, school: spell.school });
  }
  return risen;
}
