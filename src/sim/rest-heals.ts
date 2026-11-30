import { mateId } from './combat-party.ts';
import { pushRecord } from './combat-log.ts';
import { directHeal, healWorth, type Unit } from './combat/index.ts';
import { cost } from './combat/spells.ts';
import type { Game } from './game.ts';
import { petsOf } from './pet.ts';
import { raidMates } from './raid.ts';
import type { Mend } from './run.ts';
import type { Mate } from './types.ts';
import { castCostPct } from './uses.ts';
import type { SpellDef } from '../content/types.ts';

/*
 * The break's healers (issue #52, the owner, 2026-11-29: « have the healer heal the people with low HP before drinking »): at a
 * break (run.ts restStep), each living healer casts its own direct heals at the members and pets under the break's floor
 * (`Run.restTo`), the lowest first, paying their real mana, then goes back to drinking. The amount is the heal's expected value
 * (the rank's mean plus the healing bonus, `healWorth`): no roll, no crit, so the break draws nothing from any stream.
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

/** The mana percent a heal costs its caster. */
function costPct(g: Game, m: Mate, u: Unit, spell: SpellDef): number {
  if (m.me) return castCostPct(g, spell);
  return u.stats.manaMax > 0 ? (100 * cost(u, spell)) / u.stats.manaMax : 0;
}

/** Whether a mate is under a mend of its own (casting). */
export const mending = (mends: readonly Mend[], m: Mate): boolean => mends.some((x) => x.by === m);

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
 * its cast time is over: the target's life rises, the caster pays its mana, and the records say so.
 */
export function stepMends(g: Game, dt: number): void {
  const r = g.run;
  if (!r || !r.fight) return;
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
    if (!from || !to || x.to.hp <= 0) continue;
    const gain = Math.min(100 - x.to.hp, (100 * x.amount) / Math.max(1, to.stats.hpMax));
    x.to.hp += gain;
    x.by.mana = Math.max(0, x.by.mana - costPct(g, x.by, from, x.spell));
    const real = (gain / 100) * to.stats.hpMax;
    pushRecord(g.combat, { t: r.t, kind: 'heal', by: mateId(x.by), to: mateId(x.to), spell: x.spell.id, amount: Math.round(real), over: Math.max(0, Math.round(x.amount - real)), school: x.spell.school });
    g.touch('party');
  }
  for (const m of seats) {
    if (m.role !== 'heal' || m.gone || mending(r.mends, m) || m.hp <= 0) continue;
    if (m.me && r.cast) continue;
    const u = unitOf(g, m);
    if (!u) continue;
    const lines = healRanks(u);
    if (!lines.length) continue;
    // The lowest projected life under the floor.
    let pick: Mate | null = null;
    let low = floor;
    // (A partner healer brings its own food and does not spend its mana on itself: the hero's own healer does.)
    for (const t of targets) {
      if (t === m && !m.me) continue;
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
}
