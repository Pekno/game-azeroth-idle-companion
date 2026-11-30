import { CRIT_FORM, type ProcEvent, type SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { armorReduction, pointsRange, scalingLevel, spellDamage, ticksOf } from './damage.ts';
import { modded, modsOf, NO_MODS, matches, ppmChance } from './mods.ts';
import { durationMs, FORM_BITS } from './spells.ts';
import { critChance, critMult, resistFraction, rollsHit, spellHit, spellTable } from './table.ts';
import type { Unit } from './types.ts';

/*
 * The expected value of a unit's talent procs (`Unit.procs`), for the estimate (estimate.ts): how much a second of the unit's fight events
 * (`EventLine`: white and yellow hits, ticks, casts, with their crit share) adds in damage, power, combo points and haste.
 *
 * A proc is matched to a line the way the fight's `fire` does (the event or its crit form on the line's crit share, the `fam`/`mask` of the
 * spell, the forms), its chance is the proc's own or the weapon's ppm, and the raw rate is cut by the internal cooldown. The triggered spell's
 * effects are priced from their points: damage (hit, crit, resistance, armor), a dot's ticks, extra attacks, power, combo points and a
 * self haste aura (its uptime: a timed aura's from the rate, a charged one's from the chance per swing).
 *
 * Not priced: the events of the defender (`hitTaken`, `critTaken`, `dodge`, `parry`, `block`, `resist`, `kill`, `interrupt`: what the foe's blows
 * give the unit's talents is the unit's survival, not its damage) and the other events of the fight with no line here (`healCrit`).
 * A unit's scripts add what their `estimate` hook declares (`TalentScript.estimate`).
 */

/** How often a fight event fires for a unit: `rate` a second, `crit` the share of them that crit (what the talents' procs fire on). */
export interface EventLine {
  ev: ProcEvent;
  rate: number;
  crit: number;
  spell?: SpellDef;
  speedMs?: number;
  hand?: 'main' | 'off' | 'ranged';
  /** The direct damage a second of the line's blows, when the profile knows it (what a copy of the blows, Blade Flurry's, is worth). */
  dps?: number;
}

/** What the procs add a second: damage, power, combo points, and the haste they keep up on average (uptime × value). */
export interface Gain {
  dps: number;
  rage: number;
  energy: number;
  mana: number;
  /** Combo points a second. */
  combo: number;
  hasteMelee: number;
  hasteRanged: number;
}

/** What a script's `estimate` hook reads: the unit's event lines, its mean blows, the foes besides the one fought, and the world's spells. */
export interface EstimateCtx {
  events: readonly EventLine[];
  blow: { main: number; off: number; ranged: number };
  /** The living foes minus one (0 against one). */
  others: number;
  /** The finishers a second and the combo points each is cast with: those of the builder/finisher cycle being solved (0 for a unit with no cycle, and for the lines outside it). */
  finisherRate: number;
  need: number;
  spell(id: number): SpellDef | undefined;
}

/** The foes besides the one fought, for the profiles being built (`ttkOf` sets it in a try/finally, as `unmended`); 0 otherwise. */
let others = 0;
export function withOthers<T>(n: number, fn: () => T): T {
  const was = others;
  others = n;
  try {
    return fn();
  } finally {
    others = was;
  }
}

export const emptyGain = (): Gain => ({ dps: 0, rage: 0, energy: 0, mana: 0, combo: 0, hasteMelee: 0, hasteRanged: 0 });

const K = CONFIG.combat;

/** The line's own weapon speed, as `fire` reads it when the event does not carry one. */
const speedOf = (u: Unit, line: EventLine): number =>
  line.speedMs ?? (line.ev === 'rangedHit' || line.ev === 'rangedCrit' ? u.stats.ranged?.speedMs : u.stats.mainHand?.speedMs) ?? 2000;

/** The damage of one landed cast of a proc's spell: its direct blow and its dot's ticks, through the table, the crit and the resistance. */
function spellValue(u: Unit, vs: Unit, s: SpellDef): number {
  const m = modsOf(u, s);
  const phys = s.dmgClass === 'melee' || s.dmgClass === 'ranged';
  const land = phys || !rollsHit(s) ? 1 : spellHit(u, vs, s);
  let sum = 0;
  for (const e of s.effects) {
    if (e.kind === 'damage' && !e.aoe && !(e.chain && e.chain > 1)) {
      const [lo, hi] = pointsRange(e, s, u.level, 0, m);
      let amt = spellDamage(u, vs, s, e, (lo + hi) / 2, e.school, false);
      if (phys) {
        const t = spellTable(u, vs, s);
        amt *= (t.p.hit + t.p.crit * critMult(u, s, 'melee') + t.p.glance + t.p.crush * K.melee.crushMult + t.p.block) * (e.school === 'physical' ? 1 - armorReduction(vs.stats.armor, u.level) : 1 - resistFraction(u, vs, e.school));
      } else amt *= land * (1 + Math.min(1, critChance(u, s) / 100) * (critMult(u, s, 'spell') - 1)) * (1 - resistFraction(u, vs, e.school));
      sum += amt;
    } else if (e.kind === 'aura' && e.aura === 'dot' && e.target === 'enemy') {
      const [lo, hi] = pointsRange(e, s, u.level, 0, m);
      const per = spellDamage(u, vs, s, e, (lo + hi) / 2, e.school ?? s.school, true);
      sum += per * ticksOf(s, e.periodMs ?? 1000, durationMs(u, s)) * land * (phys ? 1 : 1 - resistFraction(u, vs, e.school ?? s.school));
    }
  }
  return sum;
}

/** Adds to `g` what the unit's scripts declare (`TalentScript.estimate`) over `events`; `finisherRate` and `need` are the cycle's, when one is solved. */
export function scriptGain(u: Unit, vs: Unit, events: readonly EventLine[], blow: { main: number; off: number; ranged: number }, finisherRate: number, need: number, g: Gain): void {
  if (!u.scripts) return;
  for (const sc of u.scripts) {
    const est = sc.script.estimate;
    if (!est) continue;
    const ctx: EstimateCtx = { events, blow, others, finisherRate, need, spell: (id) => sc.spells[id] };
    const x = est(u, vs, ctx, sc.v, sc.v2);
    g.dps += x.dps ?? 0;
    g.rage += x.rage ?? 0;
    g.energy += x.energy ?? 0;
    g.mana += x.mana ?? 0;
    g.combo += x.combo ?? 0;
    g.hasteMelee += x.hasteMelee ?? 0;
    g.hasteRanged += x.hasteRanged ?? 0;
  }
}

/**
 * What the unit's procs add a second over `events` (a slice of its lines: the white ones, or the yellow ones), given the mean damage of one of
 * its blows by hand (`blow`: what an extra attack is worth). `into` is a scratch gain reused by the caller (reset here); nothing else is allocated.
 */
export function procGain(u: Unit, vs: Unit, events: readonly EventLine[], blow: { main: number; off: number; ranged: number }, into: Gain = emptyGain()): Gain {
  const g = into;
  g.dps = g.rage = g.energy = g.mana = g.combo = g.hasteMelee = g.hasteRanged = 0;
  const procs = u.procs;
  if (!events.length) return g;
  scriptGain(u, vs, events, blow, 0, 0, g);
  if (!procs) return g;
  // The melee and ranged blows a second, for a charged aura's chance per swing.
  let meleeRate = 0;
  let rangedRate = 0;
  for (const l of events) {
    if (l.ev === 'meleeHit') meleeRate += l.rate;
    else if (l.ev === 'rangedHit') rangedRate += l.rate;
  }
  for (const p of procs) {
    if (p.forms && (p.forms & FORM_BITS[u.form]) === 0) continue;
    let raw = 0;
    for (const l of events) {
      let share: number;
      if (l.ev === p.on) share = 1;
      else if (CRIT_FORM[l.ev] === p.on) share = l.crit;
      else continue;
      if (p.fam !== undefined && !(l.spell && p.mask !== undefined && matches(p.fam, p.mask, l.spell))) continue;
      const pct = p.ppm > 0 ? ppmChance(p.ppm, speedOf(u, l)) : p.chance;
      raw += (l.rate * share * Math.min(100, pct)) / 100;
    }
    if (raw <= 0) continue;
    const rate = p.cdMs > 0 ? raw / (1 + (raw * p.cdMs) / 1000) : raw;
    const s = p.spell;
    const value = spellValue(u, vs, s);
    if (value > 0) g.dps += rate * value;
    const m = modsOf(u, s);
    for (const e of s.effects) {
      if (e.kind === 'extraAttacks') g.dps += rate * e.n * blow.main;
      else if (e.kind === 'combo') g.combo += rate * e.n;
      else if (e.kind === 'energize') {
        const raw = e.amount + e.perLevel * Math.max(0, scalingLevel(s, u.level) - s.spellLevel);
        const n = (m === NO_MODS ? raw : modded(raw, m.ptsPct, m.ptsFlat)) * rate;
        if (e.power === 'rage') g.rage += n;
        else if (e.power === 'energy') g.energy += n;
        else if (e.power === 'mana') g.mana += n;
      } else if (e.kind === 'aura' && e.target === 'self' && e.pct && (e.aura === 'haste' || e.aura === 'rangedHaste')) {
        const [lo, hi] = pointsRange(e, s, u.level, 0, m);
        const v = (m === NO_MODS ? (lo + hi) / 2 : modded((lo + hi) / 2, m.auraValPct, m.auraValFlat)) / 100;
        const seconds = durationMs(u, s) / 1000;
        let up = seconds > 0 ? 1 - Math.exp(-rate * seconds) : 0;
        const charges = e.charges ?? 0;
        if (charges > 0) {
          const swings = e.aura === 'haste' ? meleeRate : rangedRate;
          const q = swings > 0 ? Math.min(1, rate / swings) : 0;
          const byCharges = 1 - Math.pow(1 - q, charges);
          up = seconds > 0 ? Math.min(up, byCharges) : byCharges;
        }
        if (e.aura === 'haste') g.hasteMelee += up * v;
        else g.hasteRanged += up * v;
      }
    }
  }
  return g;
}
