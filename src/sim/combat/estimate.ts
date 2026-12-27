import type { SpellDef, SpellEffectDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { armorReduction, coefficient, dumpPower, healAmount, pointsRange, scalingLevel, spellDamage, spellPower, ticksOf, weaponBlow } from './damage.ts';
import { emptyGain, procGain, scriptGain, withOthers } from './estimate-procs.ts';
import type { EventLine } from './estimate-procs.ts';
import { damageMult, enchantNumbers, modded, modsOf, NO_MODS } from './mods.ts';
import { damageImmune, refusesSpell } from './immunity.ts';
import { refresh, removeAura } from './auras.ts';
import { isBoss, pullLine } from './rotation.ts';
import { rageConversion, regenOf } from './power.ts';
import { reactMs } from './lock.ts';
import { openerFor, pullerOf } from './opener.ts';
import { shooter, walkInMs, wanding } from './range.ts';
import { castTime, categoryCooldownMs, cooldownMs, cost, durationMs, FORM_BITS, formAllows, ownCooldownMs } from './spells.ts';
import { CASTER_DPS } from './stats.ts';
import { critChance, critMult, meleeTable, rollsHit, spellHit, spellTable, resistFraction, whiteCritMult } from './table.ts';
import type { MeleeTable } from './table.ts';
import { holderOf, mindCapOf, openWaitSec, threatMultOf } from './threat.ts';
import type { Aura, OffTarget, Resolved, Unit, WeaponStats } from './types.ts';

/*
 * The analytic side of the engine (no Rng, no events): what a unit deals per second against a foe, how long a fight lasts
 * and what it costs a hero. The road's « ton équipement tient ≈ N étapes » and the balance script read it; a unit test keeps it
 * within 15 % of the mean of simulated solo fights.
 */

const K = CONFIG.combat;

/** The average share of a swing's damage that gets through the table (a miss 0, a hit 1, a crit ×2, a glance ×0.7…). */
function tableFactor(t: MeleeTable, crit: number, blockLoss: number): number {
  const p = t.p;
  return p.hit + p.crit * crit + p.glance * t.glanceDamage + p.crush * K.melee.crushMult + p.block * Math.max(0, 1 - blockLoss);
}

/**
 * Expected damage per second of one weapon's white blows. The main hand's enchant counts (`Unit.enchant`: a totem's, put on by
 * withTotems; a unit's own imbue is a buff resolved at the pull and not applied here): Rockbiter's points on every blow,
 * Windfury's extra attacks (a landed blow's chance, each one carrying the enchant's points) and Flametongue's fire per landed blow.
 */
/** The blows of a weapon's white swings that land: the table, the share of the swings that land (`landed`), the share of those that crit, the swings a second. */
function whiteRates(u: Unit, vs: Unit, w: WeaponStats, opts: { offHand?: boolean; ranged?: boolean; hasteAdd?: number }): { t: MeleeTable; landed: number; crit: number; swings: number } {
  const t = meleeTable(u, vs, { white: !opts.ranged, ranged: opts.ranged, offHand: opts.offHand });
  const landed = t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block;
  const haste = (opts.ranged ? u.stats.rangedHaste : u.stats.haste) + (opts.hasteAdd ?? 0);
  return { t, landed, crit: landed > 0 ? t.p.crit / landed : 0, swings: (1 + haste) / (w.speedMs / 1000) };
}

function whiteDps(u: Unit, vs: Unit, w: WeaponStats, opts: { offHand?: boolean; ranged?: boolean; apBonus?: number; hasteAdd?: number }): number {
  const speed = w.speedMs / 1000;
  const en = !opts.offHand && !opts.ranged ? u.enchant : null;
  // (A creature's dump damage holds its own attack power, as weaponDamageAt: only a change of it counts.)
  const power = (opts.ranged ? u.stats.rap + (opts.apBonus ?? 0) : u.stats.ap + (en && en.extraAttacks === 0 ? en.ap : 0)) - dumpPower(u, !!opts.ranged);
  const avg = ((w.min + w.max) / 2 + (power / 14) * speed) * u.swingK * (opts.offHand ? K.offHandDamage * (1 + u.stats.offHandPct / 100) : 1);
  const { t, landed, swings } = whiteRates(u, vs, w, opts);
  const through = tableFactor(t, whiteCritMult(u, !!opts.ranged), avg > 0 ? vs.stats.blockValue / avg : 0);
  // A flat cut (Stoneskin Totem, Windwall's on a ranged blow) comes off every blow that lands, crit or not (fight.ts strike).
  const cut = -((vs.stats.damageTakenFlat.physical ?? 0) + (opts.ranged ? vs.stats.rangedTakenFlat : 0)) * landed;
  // (A wand's school: its damage is cut by the foe's resistance, not its armor, and by the school's damage done.)
  const school = w.school ?? 'physical';
  // (A foe that holds an immunity to the blow's school takes none of it: fight.ts whiteSwing.)
  if (damageImmune(vs, school)) return 0;
  const done = 1 + ((u.stats.damageDone.all ?? 0) + (school === 'physical' ? 0 : (u.stats.damageDone[school] ?? 0))) / 100;
  const mitigation = school === 'physical' ? 1 - armorReduction(vs.stats.armor, u.level) : 1 - resistFraction(u, vs, school);
  let dps = (Math.max(0, avg * through - cut) * mitigation * swings) * done * (u.scripts ? damageMult(u, vs, undefined) : 1);
  if (en) {
    const extra = en.extraAttacks > 0 ? landed * (en.chance / 100) * en.extraAttacks : 0;
    if (extra > 0) {
      const avgX = ((w.min + w.max) / 2 + ((power + en.ap) / 14) * speed) * u.swingK;
      const throughX = tableFactor(t, K.critMult.melee, avgX > 0 ? vs.stats.blockValue / avgX : 0);
      dps += Math.max(0, avgX * throughX - cut) * (1 - armorReduction(vs.stats.armor, u.level)) * swings * extra * done;
    }
    if (en.damagePct > 0) {
      const procs = swings * (1 + extra) * landed * (en.chance / 100);
      dps += procs * ((en.damagePct * speed) / 100) * K.sealK * (1 + ((u.stats.damageDone.all ?? 0) + (u.stats.damageDone[en.school] ?? 0)) / 100) * (1 - resistFraction(u, vs, en.school));
    }
  }
  // A poison on this hand (Unit.poisons): its proc spell's damage, at its chance, per landed blow (the white blows' share; the yellow ones are left out).
  const pz = !opts.ranged ? u.poisons?.[opts.offHand ? 'off' : 'main'] : undefined;
  const pe = pz?.proc.effects.find((x) => x.kind === 'damage');
  if (pz && pe && pe.kind === 'damage') {
    const [lo, hi] = pointsRange(pe, pz.proc, u.level, 0);
    const hitP = spellHit(u, vs);
    const dmg = ((lo + hi) / 2) * (1 + (u.stats.damageDone.all ?? 0) / 100) * hitP * (1 + Math.min(1, u.stats.spellCrit / 100) * (K.critMult.spell - 1)) * (1 - resistFraction(u, vs, pe.school));
    dps += swings * landed * (pz.chance / 100) * dmg;
  }
  // A poison whose proc lays a stacking dot (Deadly Poison: up to 5 stacks, each proc adding one and renewing the 12 s): the stacks its
  // procs keep up within one duration, capped, each ticking its points every period (a dot does not crit). Short of the cap, this is
  // the average of the ramp over a fight of about twice the duration, a zone fight's length.
  const pd = pz?.proc.effects.find((x) => x.kind === 'aura' && x.aura === 'dot');
  if (pz && pd && pd.kind === 'aura' && pz.proc.durationMs > 0) {
    const [lo, hi] = pointsRange(pd, pz.proc, u.level, 0);
    const rate = swings * landed * (pz.chance / 100);
    const stacks = Math.min(pd.stacks ?? pz.proc.stacks ?? 1, (rate * pz.proc.durationMs) / 1000);
    const school = pd.school ?? pz.proc.school;
    const tick = ((lo + hi) / 2) * (1 + ((u.stats.damageDone.all ?? 0) + (u.stats.damageDone[school] ?? 0)) / 100) * spellHit(u, vs) * (1 - resistFraction(u, vs, school));
    dps += (stacks * tick) / ((pd.periodMs ?? 1000) / 1000);
  }
  return dps;
}

/**
 * The ranged attack power the foe takes on each ranged blow (an `rapTaken` aura, Hunter's Mark: fight.ts whiteSwing and the weapon blow add it to the
 * shooter's own): the ones on the foe, and the mark the unit's own rotation lays at the pull (a `refresh` line, cast once, its points through the
 * unit's modifiers as the fight's `addAura` reads them). The spells that deal damage (Arcane Shot) do not read it.
 */
function markOf(u: Unit, vs: Unit): number {
  let n = 0;
  for (const a of vs.auras) if (a.kind === 'rapTaken') n += a.amount;
  for (const r of u.rotation) {
    const s = r.spell;
    if ((r.cond !== 'refresh' && r.cond !== 'always') || !formAllows(u, s) || vs.auras.some((a) => a.kind === 'rapTaken' && a.spell === s)) continue;
    for (const e of s.effects) {
      if (e.kind !== 'aura' || e.aura !== 'rapTaken' || e.target !== 'enemy') continue;
      const [lo, hi] = pointsRange(e, s, u.level, 0, modsOf(u, s));
      n += (lo + hi) / 2;
    }
  }
  return n;
}

/** The expected damage of a spell of the rotation against a foe, per cast: its direct part and the ticks of its dot. */
function spellExpected(u: Unit, vs: Unit, r: Resolved): { amount: number; cycleMs: number; dotAmount: number; dotPeriodMs: number; dotStartMs: number } | null {
  const s = r.spell;
  // (A foe immune to the spell's school, or whose mechanic mask holds the spell's own, takes none of it: fight.ts roll. Nobody's side is known here: an aura's caster counts as the holder.)
  if (!s.ignoresImmunity && (damageImmune(vs, s.school) || refusesSpell(u, vs, s, (id) => (id === vs.id ? vs.side : undefined)))) return null;
  const e = s.effects.find((x) => x.kind === 'damage' && !x.aoe && !(x.chain && x.chain > 1));
  const wp = s.effects.find((x) => x.kind === 'weapon');
  const dot = s.effects.find((x) => x.kind === 'aura' && x.aura === 'dot' && x.target === 'enemy');
  // (A channel holds its caster for the whole channel, whose ticks are its damage: Drain Life is five seconds of the warlock, not one global cooldown.)
  const cycleMs = Math.max(castTime(u, s), s.channelMs ?? 0, s.gcdMs || K.gcdMs, 1000);
  const phys = s.dmgClass === 'melee' || s.dmgClass === 'ranged';
  const school = s.school;
  let amount = 0;
  let dotAmount = 0;
  let dotPeriodMs = 0;
  // (A spell whose hit is not rolled, damage class none or NO_AVOIDANCE, always lands: table.ts rollsHit.)
  const land = phys || !rollsHit(s) ? 1 : spellHit(u, vs, s);
  const mods = modsOf(u, s);
  // (The same reads as the fight's: the points and the damage through the unit's modifiers on the spell, the school's damage done, the crit and its multiplier, the scripts' conditions.)
  const scripted = u.scripts ? damageMult(u, vs, s) : 1;
  if (e && e.kind === 'damage') {
    const [lo, hi] = pointsRange(e, s, u.level, u.combo, mods);
    let amt = spellDamage(u, vs, s, e, (lo + hi) / 2, e.school, false) * scripted;
    if (phys) {
      const t = spellTable(u, vs, s);
      // (A blow of the melee or ranged class is cut by the armor only when its school is physical; Arcane Shot's arcane damage is resisted like a spell's: fight.ts damage, mitigate.)
      amt *= tableFactor(t, critMult(u, s, 'melee'), 0) * (e.school === 'physical' ? 1 - armorReduction(vs.stats.armor, u.level) : 1 - resistFraction(u, vs, e.school));
    } else {
      const crit = Math.min(1, critChance(u, s) / 100);
      amt *= land * (1 + crit * (critMult(u, s, 'spell') - 1)) * (1 - resistFraction(u, vs, e.school));
    }
    amount += amt;
  } else if (wp && wp.kind === 'weapon' && u.stats.mainHand) {
    const w = s.dmgClass === 'ranged' && u.stats.ranged ? u.stats.ranged : u.stats.mainHand;
    const ranged = s.dmgClass === 'ranged';
    const t = spellTable(u, vs, s);
    amount += weaponBlow(u, s, wp, w, (w.min + w.max) / 2, { ranged, combo: u.combo, apBonus: ranged ? markOf(u, vs) : 0 }) * scripted * tableFactor(t, critMult(u, s, 'melee'), 0) * (1 - armorReduction(vs.stats.armor, u.level));
  }
  if (dot && dot.kind === 'aura') {
    // (A finisher's dot, Rupture or Rip, grows with the combo points it is cast with: `u.combo`, 0 for the others.)
    const [lo, hi] = pointsRange(dot, s, u.level, u.combo, mods);
    // (A longer aura has more ticks at the same value: the coefficient stays the unmodified spell's, damage.ts coefficient.)
    const ticks = ticksOf(s, dot.periodMs ?? 1000, durationMs(u, s, u.combo));
    const per = spellDamage(u, vs, s, dot, (lo + hi) / 2, dot.school ?? school, true);
    dotAmount = per * ticks * land * (phys ? 1 : 1 - resistFraction(u, vs, dot.school ?? school));
    dotPeriodMs = dot.periodMs ?? 1000;
    amount += dotAmount;
  }
  // (When its ticks start, from the cast's start: a channel's begin at once, a cast's when it lands.)
  return amount > 0 ? { amount, cycleMs, dotAmount, dotPeriodMs, dotStartMs: s.channelMs ? 0 : castTime(u, s) } : null;
}

/**
 * Whether the unit plays the entry over a fight: its form lets it be cast (Charge is not cast in Defensive Stance), and it is not
 * a stealth opener (cast once, from the stealth the unit starts the fight in: not a rate). The unit's posture (an aura, an aspect, an
 * armor, an imbue) is a buff resolved before the pull, like the rotation's long ones: it costs nothing here and is not applied.
 */
const plays = (u: Unit, r: Resolved, melee = false): boolean => {
  // (Nor a blow from behind: whether it can land depends on whom the foe fights, and the cheaper strike under it is the sure rate.)
  if (!formAllows(u, r.spell) || (r.spell.stances & FORM_BITS.stealth) !== 0 || r.spell.onlyStealthed || r.cond === 'behind') return false;
  if (!shooter(u)) return true;
  const s = r.spell;
  // A hunter's dead zone (range.ts): in melee no spell with a minimum range, at range no melee skill.
  return melee ? !(s.minRange > 0) : !(s.dmgClass === 'melee' || s.onNextSwing);
};

/** The event lines a spell line makes at `rate` casts a second: its landed blows (melee, ranged or magic), its dot's ticks, its cast. */
function spellEvents(u: Unit, vs: Unit, s: SpellDef, rate: number, out: EventLine[], direct = 0): void {
  const dmg = s.effects.find((x) => x.kind === 'damage' && !x.aoe && !(x.chain && x.chain > 1));
  const wp = s.effects.find((x) => x.kind === 'weapon');
  const phys = s.dmgClass === 'melee' || s.dmgClass === 'ranged';
  if (dmg || wp) {
    if (phys || wp) {
      const t = spellTable(u, vs, s);
      const landed = t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block;
      out.push({ ev: s.dmgClass === 'ranged' ? 'rangedHit' : 'meleeHit', rate: rate * landed, crit: landed > 0 ? t.p.crit / landed : 0, spell: s, dps: rate * direct });
    } else {
      const land = !rollsHit(s) ? 1 : spellHit(u, vs, s);
      out.push({ ev: 'spellHit', rate: rate * land, crit: Math.min(1, critChance(u, s) / 100), spell: s, dps: rate * direct });
    }
  }
  const dot = s.effects.find((x) => x.kind === 'aura' && x.aura === 'dot' && x.target === 'enemy');
  if (dot && dot.kind === 'aura') out.push({ ev: 'periodic', rate: rate * ticksOf(s, dot.periodMs ?? 1000, durationMs(u, s)), crit: 0, spell: s });
  out.push({ ev: 'cast', rate, crit: 0, spell: s });
}

/** What a builder/finisher cycle is worth: one cycle's direct and dot damage, energy and seconds, the casts it holds and the haste its self aura keeps up. */
interface Cycle {
  ex: NonNullable<ReturnType<typeof spellExpected>>;
  cost: number;
  /** `direct`: the direct damage of one cast of the part (the events' `dps`). */
  parts: Array<{ spell: SpellDef; per: number; direct: number }>;
  hasteMelee: number;
  /** The energy a second the unit's scripts give at the cycle's pace (Relentless Strikes), already counted in the cycle's seconds. */
  energyBonus: number;
}

/**
 * The cycle of a unit with combo builders (an `always` line that gives points: Sinister Strike, Claw) and finishers (`finisher` lines: Eviscerate, Slice and Dice,
 * Rupture, Rip): `k` builders, then one finisher at `need` points (rotation.ts finisher), the points the talents give on their own (`comboRate`) saving builders.
 * The cycle's seconds are the greater of its global cooldowns and what its energy takes at the income; `k` and the seconds are solved together in CYCLE_PASSES
 * passes. Which finisher each cycle ends with follows rotation.ts: a self aura (Slice and Dice) once its duration has run down and not twice in a row beside another
 * finisher (`lastFinisher`), a dot (Rupture, Rip) once per duration, the direct ones in the rest; the aura's haste is its uptime on the white blows.
 */
const CYCLE_PASSES = 4;
const NO_EVENTS: readonly EventLine[] = [];
function finisherCycle(u: Unit, vs: Unit, builder: Resolved, finishers: readonly Resolved[], comboRate: number, energyIn: number, blow: { main: number; off: number; ranged: number }): Cycle | null {
  const bx = spellExpected(u, vs, builder);
  const give = builder.spell.effects.find((x): x is Extract<SpellEffectDef, { kind: 'combo' }> => x.kind === 'combo');
  if (!bx || !give) return null;
  const t = spellTable(u, vs, builder.spell);
  const landed = t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block;
  const points = give.n * landed;
  if (points <= 0) return null;
  const need = isBoss(u, vs) ? K.conditions.bossFinisherAt : K.conditions.finisherAt;
  const gcd = bx.cycleMs / 1000;
  const cb = cost(u, builder.spell);
  // (Each finisher priced at `need` points: the cycle's points are all spent on it.)
  const was = u.combo;
  u.combo = need;
  const fin = finishers.map((r) => {
    const s = r.spell;
    const aura = s.effects.find((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura');
    const kind: 'direct' | 'dot' | 'self' = aura && aura.target === 'self' ? 'self' : aura && aura.aura === 'dot' ? 'dot' : 'direct';
    return { r, kind, ex: spellExpected(u, vs, r), cost: cost(u, s), dur: durationMs(u, s, need) / 1000 };
  });
  u.combo = was;
  const direct = fin.filter((f) => f.kind === 'direct' && f.ex);
  const others = fin.length > 1;
  let k = Math.max(1, need / points);
  let shares: number[] = [];
  let uptimes: number[] = [];
  let energy = 0;
  // What the scripts give at the cycle's pace, one finisher a cycle (Relentless Strikes' energy, Ruthlessness' points): solved with the seconds.
  const sg = emptyGain();
  let bonusIn = 0;
  let bonusCombo = 0;
  for (let pass = 0; pass < CYCLE_PASSES; pass++) {
    // The share of cycles each finisher ends: the aura and the dot by their duration, the direct ones the rest.
    let cycleSec = (k + 1) * gcd;
    const perCycle = (sec: number): void => {
      shares = fin.map(() => 0);
      uptimes = fin.map(() => 0);
      let left = 1;
      fin.forEach((f, i) => {
        if (f.kind === 'direct' || (f.kind === 'dot' && !f.ex)) return;
        const interval = Math.max(f.dur, sec * (f.kind === 'self' && others ? 2 : 1));
        const share = Math.min(left, sec / interval);
        shares[i] = share;
        uptimes[i] = Math.min(1, f.dur / interval);
        left -= share;
      });
      fin.forEach((f, i) => {
        if (f.kind === 'direct' && f.ex && direct.length) shares[i] = Math.max(0, left) / direct.length;
      });
      energy = k * cb + fin.reduce((n, f, i) => n + shares[i] * f.cost, 0);
    };
    perCycle(cycleSec);
    if (energyIn + bonusIn > 0) cycleSec = Math.max(cycleSec, energy / (energyIn + bonusIn));
    if (u.scripts) {
      sg.energy = sg.combo = 0;
      scriptGain(u, vs, NO_EVENTS, blow, 1 / cycleSec, need, sg);
      bonusIn = sg.energy;
      bonusCombo = sg.combo;
    }
    k = Math.max(1, (need - (comboRate + bonusCombo) * cycleSec) / points);
    perCycle(cycleSec);
  }
  const ex = { amount: k * bx.amount, cycleMs: (k + 1) * gcd * 1000, dotAmount: 0, dotPeriodMs: 0, dotStartMs: 0 };
  const parts: Cycle['parts'] = [{ spell: builder.spell, per: k, direct: bx.amount - bx.dotAmount }];
  let hasteMelee = 0;
  fin.forEach((f, i) => {
    if (shares[i] <= 0 || !f.ex) return;
    ex.amount += shares[i] * f.ex.amount;
    if (f.ex.dotAmount > 0) {
      ex.dotAmount += shares[i] * f.ex.dotAmount;
      ex.dotPeriodMs = f.ex.dotPeriodMs;
      ex.dotStartMs = f.ex.dotStartMs;
    }
    parts.push({ spell: f.r.spell, per: shares[i], direct: f.ex.amount - f.ex.dotAmount });
  });
  // The self aura's haste on the white blows, over its uptime (the finisher that lays it does no damage of its own).
  fin.forEach((f, i) => {
    if (f.kind !== 'self') return;
    const m = modsOf(u, f.r.spell);
    for (const e of f.r.spell.effects) {
      if (e.kind !== 'aura' || e.target !== 'self' || !e.pct || e.aura !== 'haste') continue;
      const [lo, hi] = pointsRange(e, f.r.spell, u.level, need, m);
      hasteMelee += (modded((lo + hi) / 2, m.auraValPct, m.auraValFlat) / 100) * uptimes[i];
    }
    if (!f.ex) parts.push({ spell: f.r.spell, per: shares[i], direct: 0 });
  });
  return { ex, cost: energy, parts, hasteMelee, energyBonus: bonusIn };
}

/** What a unit does in a fight, in the terms the estimate solves: a white rate, spell rates and the pools that bound them. */
export interface Profile {
  /** The fight events the unit makes a second (white and yellow hits, dot ticks, casts), with their crit share: what its talents' procs fire on. */
  events: EventLine[];
  /** Combo points a second the unit's talents give (Seal Fate, Ruthlessness). */
  comboRate: number;
  /** White blows per second. */
  white: number;
  /**
   * The white blows hand by hand (a blow's damage, the seconds between two, the first at the prelude's end): the rate `white` is their mean, and the threat race, where
   * the first blow of a fight lands at 0 s and the next ones a swing apart, reads them one by one. A cast in progress holds them back (`casting`: they are further apart).
   */
  blows: Array<{ amount: number; every: number }>;
  /** Damage per second of the spells that cost no mana (energy, rage, free). */
  free: number;
  /** Damage per second of the mana spells, and the mana they burn per second. */
  mana: number;
  manaRate: number;
  /** The mana pool of a fight (after the buffs paid up front) and what Evocation gives back. */
  pool: number;
  refill: number;
  /** The seconds spent before the first damage: buffs, a form, a summon. */
  prelude: number;
  /**
   * The damage the dots owe to the order of the first casts (damageBy): the rate model puts a dot's damage at its cast, the fight has it tick
   * from the moment the cast lands (after the casts ahead of it in the rotation) and half a period later, so a fight shorter than a few
   * dot durations has dealt that much less than rate × time. Not owed by `unitDps` (sustained).
   */
  lag: number;
  /** The lag, line by line: each dot's damage per second and the seconds before it begins to tick (`lag` is their sum of products). A threat race reads it where `damageBy` reads the sum. */
  lagLines: Array<{ dps: number; delay: number }>;
  /**
   * The direct blows of the spells a cooldown or a duration holds to one cast per period (`every`, seconds): they are cast at the start, as
   * soon as the lines ahead have been (`at`), then every period, so a fight has dealt 1 + floor((t - at) / every) of them, not the rate's t / every.
   */
  steps: Array<{ amount: number; at: number; every: number; rate: number }>;
  /**
   * The white blows a short buff quickens (Rapid Fire: +40 % ranged haste for 15 s, cast at the pull, again only after its cooldown, a fight's
   * length or more): `dps` more white damage per second for the first `sec` seconds after the prelude. Not owed by `unitDps` (sustained).
   */
  bursts: Array<{ dps: number; sec: number }>;
  /**
   * The flat threat the lines that only add threat (a beast's Growl, a Voidwalker's Torment) lay on the foe: `amount` at the first cast and again every
   * `every` seconds, the pace its focus, mana, cooldown or category allows (`threatBy`). Threat is all they are: no damage, no time of the filler.
   */
  threat: Array<{ amount: number; every: number }>;
  /**
   * The time the held lines take from the filler (damageBy): the rate model gives each held line its share of every second, the
   * fight casts it once at the start (`at`, after the lines ahead) and then every period, so the filler (the last line not held,
   * Shadow Bolt for a warlock) starts late in a short fight: it loses `fillerDps × sec × (casts so far − rate × t)`.
   */
  hold: Array<{ sec: number; at: number; every: number; rate: number }>;
  /** The filler's damage per second of casting it (the last line the rotation plays at its full share). */
  fillerDps: number;
}

/**
 * A unit's profile against a foe: its white blows (both hands, or the hunter's ranged) and its rotation played as a priority
 * list. Each damaging spell in turn takes the share of time its casts need, no more often than its cooldown (or its dot's
 * length) allows and than its power pays for; what is left of the time goes to the next one. Mana is a pool that the fight
 * drains (the buffs first), energy and rage are rates. Next-swing strikes (Heroic Strike) add their extra over the swing
 * they replace, as often as the rage the blows make pays for. Creatures count their swing only.
 */
export function profile(u: Unit, vs: Unit, melee = false, shallow = false): Profile {
  return withPosture(u, () => profileOf(u, vs, melee, shallow));
}

/**
 * Runs `fn` with the attack power of the unit's posture on it, as the fight lays it before the pull (fight.ts prebuff resolves the posture first, at no
 * cost): the hunter's Aspect of the Hawk is +50 ranged attack power at 30, a quarter of his own. Only the power that sets the damage (`ap`, `rap`,
 * `meleePower`), put on when the unit does not carry the spell yet and taken off again, as withTotems does; the rest of a posture (an armor, a stat) and
 * the long buffs of the rotation (Trueshot Aura, Battle Shout) are left out of the estimate, as they always were.
 */
function withPosture<T>(u: Unit, fn: () => T): T {
  if (u.kind === 'mob' || u.idle) return fn();
  const added: Aura[] = [];
  const lay = (s: SpellDef): void => {
    if (u.auras.some((a) => a.spell === s)) return;
    const m = modsOf(u, s);
    s.effects.forEach((e, i) => {
      if (e.kind !== 'aura' || (e.aura !== 'ap' && e.aura !== 'rap' && e.aura !== 'meleePower') || e.target !== 'self') return;
      const [lo, hi] = pointsRange(e, s, u.level, 0, m);
      const amount = m === NO_MODS ? (lo + hi) / 2 : modded((lo + hi) / 2, m.auraValPct, m.auraValFlat);
      if (amount <= 0) return;
      added.push({ id: s.id, kind: e.aura, key: `estimate|${s.id}|${i}`, by: u.id, target: u.id, until: Infinity, amount, school: e.school ?? s.school, stacks: 1, misc: e.misc, pct: e.pct, spell: s, effect: i });
    });
  };
  if (u.posture && !u.posture.effects.some((e) => e.kind === 'shapeshift' || e.kind === 'summon')) lay(u.posture);
  if (!added.length) return fn();
  for (const a of added) u.auras.push(a);
  u.dirty = true;
  refresh(u);
  try {
    return fn();
  } finally {
    for (const a of added) removeAura(u, a);
    refresh(u);
  }
}

function profileOf(u: Unit, vs: Unit, melee = false, shallow = false): Profile {
  const st = u.stats;
  // A hunter the monster reaches (`melee`, range.ts) fights with his melee weapons and melee skills; otherwise his bow and his shots.
  const hunter = shooter(u);
  const swings = hunter ? melee : u.autoMelee;
  // (The ranged blows carry the foe's mark, Hunter's Mark's attack power; `melee` and `ranged` add haste to the hands' own, a short buff's.)
  const mark = markOf(u, vs);
  // (`blows`, when asked: the swings of each hand, a blow's damage and the seconds between two: Profile.blows.)
  const whiteOf = (hasteMelee: number, hasteRanged: number, blows?: Array<{ amount: number; every: number }>, lines?: EventLine[]): number => {
    let w = 0;
    const hand = (wp: WeaponStats, o: { offHand?: boolean; ranged?: boolean; apBonus?: number }, hasteAdd: number): void => {
      const d = whiteDps(u, vs, wp, { ...o, hasteAdd });
      w += d;
      if (lines && d > 0) {
        const r = whiteRates(u, vs, wp, { ...o, hasteAdd });
        lines.push({ ev: o.ranged ? 'rangedHit' : 'meleeHit', rate: r.swings * r.landed, crit: r.crit, speedMs: wp.speedMs, hand: o.ranged ? 'ranged' : o.offHand ? 'off' : 'main', dps: d });
      }
      if (blows && d > 0) {
        const every = wp.speedMs / 1000 / Math.max(0.2, 1 + (o.ranged ? st.rangedHaste : st.haste));
        blows.push({ amount: d * every, every });
      }
    };
    if (swings && st.mainHand) hand(st.mainHand, {}, hasteMelee);
    if (swings && st.offHand) hand(st.offHand, { offHand: true }, hasteMelee);
    if (hunter && !melee && st.ranged) hand(st.ranged, { ranged: true, apBonus: mark }, hasteRanged);
    else if (!hunter && !u.autoMelee && st.ranged && u.cls === 'Chasseur') hand(st.ranged, { ranged: true, apBonus: mark }, hasteRanged);
    // A caster's wand (Shoot) in the damage role; a healer's is left out, it fires only while nobody needs a heal (fight.ts wandHeld). A cast in progress holds it back (the casting share, below).
    else if (wanding(u) && u.role !== 'heal' && st.ranged) hand(st.ranged, { ranged: true, apBonus: mark }, hasteRanged);
    return w;
  };
  const blows: Array<{ amount: number; every: number }> = [];
  const events: EventLine[] = [];
  const white = whiteOf(0, 0, blows, events);
  const whiteLines = events.length;
  const p: Profile = { white, blows, events, comboRate: 0, free: 0, mana: 0, manaRate: 0, pool: 0, refill: 0, prelude: 0, lag: 0, lagLines: [], steps: [], bursts: [], threat: [], hold: [], fillerDps: 0 };
  if (u.kind === 'mob' || (u.kind === 'pet' && !u.rotation.length)) return p;
  const k = regenOf(u);
  let regen = u.manaMax > 0 ? (k ? ((k.base + st.spi * k.perSpirit) / (K.regenMs / 1000)) * K.estimate.regenShare : 0) + st.mp5 / 5 : 0;
  p.pool = u.manaMax;
  // The shaman's totems, planted at the pull (fight.ts plantTotems): the ones the pool can pay come out of it, and a short one
  // (Magma, Fire Nova, Stoneclaw: 30 s or less) is dropped again and paid again every `max(duration, cooldown)`. Searing throws
  // its Attack every cast time, Magma and Fire Nova their pulse every period of the passive (the owner's spell power, hit and
  // crit; Fire Nova once a cycle, at its 4 s), Mana Spring gives the owner mana (it eases the rate below).
  let totemMana = 0;
  let totemCost = 0;
  const landOf = (ts: SpellDef, e: Extract<SpellEffectDef, { kind: 'damage' }>): number => {
    const [lo, hi] = pointsRange(e, ts, u.level);
    const amt = (lo + hi) / 2 + spellPower(u, e.school) * coefficient(ts, e, false);
    return amt * spellHit(u, vs) * (1 + Math.min(1, st.spellCrit / 100) * (K.critMult.spell - 1)) * (1 - resistFraction(u, vs, e.school));
  };
  for (const d of u.totemDrops ?? []) {
    if (d.reserve) continue;
    const ts = d.totemSpell;
    const c = cost(u, d.spell);
    if (u.manaMax <= 0 || p.pool < c) continue;
    p.pool -= c;
    const durS = d.spell.durationMs / 1000;
    const cycleS = Math.max(durS, d.spell.cooldownMs / 1000, (d.spell.categoryMs ?? 0) / 1000);
    if (durS > 0 && durS <= 30) totemCost += c / cycleS;
    if (!ts) continue;
    const dmg = ts.effects.find((x) => x.kind === 'damage');
    if (dmg && dmg.kind === 'damage' && ts.castMs > 0) p.free += landOf(ts, dmg) / (ts.castMs / 1000);
    const pulse = ts.effects.find((x) => x.kind === 'aura' && x.aura === 'periodicTrigger' && x.periodMs);
    const hit = d.trigger?.effects.find((x) => x.kind === 'damage');
    if (pulse && pulse.kind === 'aura' && hit && hit.kind === 'damage' && d.trigger && durS > 0) {
      const fires = Math.floor((durS * 1000) / (pulse.periodMs as number));
      p.free += (landOf(d.trigger, hit) * fires) / cycleS;
    }
    const reg = ts.effects.find((x) => x.kind === 'aura' && x.aura === 'manaRegen' && x.target === 'party');
    if (reg && reg.kind === 'aura') {
      const [lo, hi] = pointsRange(reg, ts, u.level);
      totemMana += (lo + hi) / 2 / ((reg.periodMs ?? 2000) / 1000);
    }
  }
  // Rage: what the blows make, and what the energizing spells give.
  // (A fighter's rage also comes from the blows it takes: the foe's damage per second on it, 2.5 / 7.5 of what dealing makes.)
  // (Against an enemy player the rage it takes comes from its own profile, one level deep: two rage users would call each other for ever.)
  const takenDps = u.power !== 'rage' ? 0 : vs.kind === 'mob' ? unitDps(vs, u) : shallow ? 0 : unitDps(vs, u, false, true);
  let rageIn = (K.rage.dealt * Math.max(1, white) + K.rage.taken * takenDps) / rageConversion(u.level);
  const income = { mana: Infinity, energy: K.energy.tick / (K.regenMs / 1000), focus: K.pet.focus.perTick / (K.regenMs / 1000), rage: 0 };
  // The talents' procs on the white blows: damage and power at once, haste once the yellow ones are known (the mean damage of each hand's blow is what an extra attack is worth).
  const blow = { main: 0, off: 0, ranged: 0 };
  for (let i = 0; i < whiteLines; i++) {
    const h = events[i].hand;
    if (h) blow[h] = blows[i].amount;
  }
  const gw = procGain(u, vs, events, blow, emptyGain());
  rageIn += gw.rage;
  regen += gw.mana;
  p.white += gw.dps;
  p.comboRate = gw.combo;
  for (const r of u.rotation) {
    const s = r.spell;
    if (!plays(u, r, melee)) continue;
    const e = s.effects.find((x) => x.kind === 'energize');
    if (r.cond === 'energize' && e && e.kind === 'energize' && e.power === 'rage') rageIn += (e.amount * (s.healthCost ? 2 : 1)) / Math.max(15, cooldownMs(u, s) / 1000);
    // A seal is a proc on every blow: its percent of the weapon's speed each second (fight.ts weaponProcs), the Judgement apart.
    const seal = s.seal ? s.effects.find((x): x is Extract<typeof x, { kind: 'aura' }> => x.kind === 'aura' && x.aura === 'procDamage') : undefined;
    if (seal && swings && st.mainHand) {
      const [lo, hi] = pointsRange(seal, s, u.level, 0);
      const sealDps = ((lo + hi) / 200) * K.sealK * (1 + (u.stats.damageDone.all ?? 0) / 100) * (1 - resistFraction(u, vs, seal.school ?? s.school));
      // The Judgement spends the seal for a blow worth `judgement` times the seal's seconds-worth (measured on the engine).
      p.white += sealDps * (1 + (u.rotation.some((x) => x.spell.effects.some((e) => e.kind === 'judgement')) ? K.estimate.judgement : 0));
    }
    // (The long buffs are on at the pull, paid for out of combat: fight.ts prebuff.)
    const prebuffed = r.cond === 'buff' && K.prebuff && (s.permanent || s.durationMs >= K.conditions.buffMinMs) && !s.effects.some((x) => x.kind === 'aura' && x.aura === 'spellMod');
    if (!prebuffed && (r.cond === 'buff' || r.cond === 'form')) {
      // (A spell with no global cooldown (gcdMs 0: Rapid Fire, Bloodrage) holds its caster for its cast time alone: spells.ts, fight.ts gcdUntil.)
      p.prelude += Math.max(castTime(u, s), s.gcdMs) / 1000;
      if (s.power === 'mana') p.pool -= cost(u, s);
    }
    // A short buff that quickens the white blows (not a long one, which the unit's stats already hold): a burst over its duration, from the pull.
    if (!prebuffed && r.cond === 'buff') {
      const m = modsOf(u, s);
      let hasteMelee = 0;
      let hasteRanged = 0;
      for (const e of s.effects) {
        if (e.kind !== 'aura' || e.target !== 'self' || !e.pct || (e.aura !== 'haste' && e.aura !== 'rangedHaste')) continue;
        const [lo, hi] = pointsRange(e, s, u.level, 0, m);
        const n = modded((lo + hi) / 2, m.auraValPct, m.auraValFlat) / 100;
        if (e.aura === 'haste') hasteMelee += n;
        else hasteRanged += n;
      }
      if (hasteMelee > 0 || hasteRanged > 0) p.bursts.push({ dps: whiteOf(hasteMelee, hasteRanged) - white, sec: durationMs(u, s) / 1000 });
    }
    if (r.cond === 'evocation' || r.cond === 'lifeTap') p.refill = Math.max(p.refill, K.estimate.evocation * u.manaMax);
  }
  income.rage = rageIn;
  income.energy += gw.energy;
  p.pool = Math.max(0, p.pool);
  let freeT = 1;
  let swingExtra = 0;
  // (A cast with a cast time holds the auto-attack back: the share of the time spent casting is not spent swinging.)
  let casting = 0;
  // (The seconds the first casts of the lines ahead have taken: where in the fight each line's dot begins.)
  let elapsed = 0;
  // (The cast that fills the time between the held lines: a held line is cast at the next decision after it is ready, half a filler cast late on average.)
  let fillerSec = 0;
  // (What the filler costs and in which power: the power the yellow procs give is spent on it.)
  let fillerCost = 0;
  let fillerPool: SpellDef['power'] = 'mana';
  // The next-swing strike a power limits (Heroic Strike on rage): what a point of that power more would buy it, when no filler line takes it.
  const sink: { pool: SpellDef['power']; perPoint: number } = { pool: 'mana', perPoint: 0 };
  // (The casts per second each shared cooldown category has been given: the lines of one category take turns on it, the first of the rotation whenever it is ready: spells.ts canCast.)
  const catRate = new Map<number, number>();
  // (A unit with finishers plays them as a cycle with its first combo builder, which stands for both in the loop below.)
  const finishers = u.rotation.filter((x) => x.cond === 'finisher' && plays(u, x, melee));
  const builder = finishers.length ? u.rotation.find((x) => x.cond === 'always' && plays(u, x, melee) && x.spell.effects.some((e) => e.kind === 'combo')) : undefined;
  let cycleHaste = 0;
  for (const r of u.rotation) {
    const s = r.spell;
    if (!plays(u, r, melee) || (r.cond !== 'always' && r.cond !== 'refresh' && r.cond !== 'powerRich' && !(r.cond === 'drain' && aloneNow))) continue;
    if (s.effects.some((e) => e.kind === 'heal' || e.kind === 'summon' || e.kind === 'taunt')) continue;
    // (The mark, laid first: its global cooldown is ahead of the shots, where the first casts of the lines behind it begin; its attack power is markOf's.)
    if (r.cond === 'refresh' && s.effects.some((e) => e.kind === 'aura' && e.aura === 'rapTaken' && e.target === 'enemy') && !vs.auras.some((a) => a.kind === 'rapTaken' && a.spell === s)) {
      elapsed += Math.max(castTime(u, s), s.gcdMs) / 1000;
      continue;
    }
    // (A pull line, cast once at a fresh foe: time ahead of the lines behind it, as the mark's, not a rate.)
    if (pullLine(u, s)) {
      elapsed += Math.max(castTime(u, s), s.gcdMs) / 1000;
      continue;
    }
    // A line that adds threat and deals nothing (Growl, Torment): it takes its pool's income, a share of the time when it has a global cooldown, and lays its threat at its pace.
    const flat = s.effects.find((e): e is Extract<SpellEffectDef, { kind: 'threat' }> => e.kind === 'threat' && e.amount > 0);
    if (flat && !s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon')) {
      const c = cost(u, s);
      const pool = s.power;
      const m = modsOf(u, s);
      const secs = Math.max(castTime(u, s), s.gcdMs) / 1000;
      let gap = 0;
      if (s.cooldownMs > 0) gap = Math.max(gap, ownCooldownMs(u, s) / 1000);
      if (s.category && (s.categoryMs ?? 0) > 0) gap = Math.max(gap, categoryCooldownMs(u, s) / 1000);
      let rate = gap > 0 ? 1 / gap : secs > 0 ? freeT / secs : 0;
      const own = s.category && (s.categoryMs ?? 0) > 0 ? s.category : 0;
      if (own) rate = Math.min(rate, Math.max(0, 1 / (categoryCooldownMs(u, s) / 1000) - (catRate.get(own) ?? 0)));
      if (c > 0 && pool !== 'mana') rate = Math.min(rate, Math.max(0, income[pool]) / c);
      if (rate <= 0) continue;
      if (own) catRate.set(own, (catRate.get(own) ?? 0) + rate);
      if (pool !== 'mana') income[pool] -= rate * c;
      else p.manaRate += c * rate;
      freeT -= rate * secs;
      p.threat.push({ amount: m === NO_MODS ? flat.amount : modded(flat.amount, m.ptsPct, m.ptsFlat), every: 1 / rate });
      if (freeT <= 0) break;
      continue;
    }
    const cy = r === builder ? finisherCycle(u, vs, r, finishers, p.comboRate, (income[s.power as 'energy'] ?? 0), blow) : null;
    const ex = cy ? cy.ex : spellExpected(u, vs, r);
    if (!ex) continue;
    // (What the scripts give at the cycle's pace joins the income for this line, and leaves it with the line.)
    const bonus = cy && s.power !== 'mana' ? cy.energyBonus : 0;
    if (bonus) income[s.power as 'energy'] += bonus;
    const c = cy ? cy.cost : cost(u, s);
    const pool = s.power;
    if (s.onNextSwing && st.mainHand) {
      // Replaces a white swing: counts what it adds over it.
      const w = whiteDps(u, vs, st.mainHand, {}) * (st.mainHand.speedMs / 1000);
      const extra = Math.max(0, ex.amount - w);
      let casts = (1 + st.haste) / (st.mainHand.speedMs / 1000);
      const wanted = casts;
      if (c > 0 && pool !== 'mana') casts = Math.min(casts, Math.max(0, income[pool]) / c);
      if (c > 0 && pool !== 'mana' && casts < wanted) { sink.pool = pool; sink.perPoint = extra / c; }
      if (pool !== 'mana') income[pool] -= casts * c;
      if (pool === 'mana') { p.mana += extra * casts; p.manaRate += casts * c; } else swingExtra += extra * casts;
      spellEvents(u, vs, s, casts, events, ex.amount - ex.dotAmount);
      continue;
    }
    const sec = ex.cycleMs / 1000;
    const share = freeT / sec;
    let rate = share;
    // (The period that holds the line to its rate: a cooldown, a shared category, the dot it keeps up.)
    let every = 0;
    if (s.cooldownMs > 0) every = Math.max(every, ownCooldownMs(u, s) / 1000);
    if (s.category && (s.categoryMs ?? 0) > 0) every = Math.max(every, categoryCooldownMs(u, s) / 1000);
    if (r.cond === 'refresh' && s.durationMs > 0) every = Math.max(every, durationMs(u, s) / 1000);
    if (every > 0) rate = Math.min(rate, 1 / every);
    // A category shared with a line ahead (Aimed Shot and Arcane Shot's 6 s) gets what that line leaves of it: nothing when the line ahead casts at the category's pace.
    const sharing = s.category && (s.categoryMs ?? 0) > 0 ? s.category : 0;
    if (sharing) rate = Math.min(rate, Math.max(0, 1 / (categoryCooldownMs(u, s) / 1000) - (catRate.get(sharing) ?? 0)));
    const held = every > 0 && rate < share;
    if (c > 0 && pool !== 'mana') rate = Math.min(rate, Math.max(0, income[pool]) / c);
    if (rate <= 0) {
      if (bonus) income[s.power as 'energy'] -= bonus;
      continue;
    }
    if (sharing) catRate.set(sharing, (catRate.get(sharing) ?? 0) + rate);
    if (pool !== 'mana') income[pool] -= rate * c + bonus;
    if (cy) {
      for (const x of cy.parts) spellEvents(u, vs, x.spell, rate * x.per, events, x.direct);
      cycleHaste += cy.hasteMelee;
    } else spellEvents(u, vs, s, rate, events, ex.amount - ex.dotAmount);
    freeT -= rate * sec;
    if (ex.dotAmount > 0) {
      const delay = elapsed + (ex.dotStartMs + ex.dotPeriodMs / 2) / 1000;
      p.lag += rate * ex.dotAmount * delay;
      p.lagLines.push({ dps: rate * ex.dotAmount, delay });
    }
    elapsed += sec;
    if (castTime(u, s) > 0 || (s.channelMs ?? 0) > 0) casting += (rate * Math.max(castTime(u, s), s.channelMs ?? 0)) / 1000;
    // (A held line's direct blow is a step; the rest of its damage, a dot's, is the rate.)
    if (!held) {
      fillerSec = sec;
      fillerCost = c;
      fillerPool = pool;
      p.fillerDps = ex.amount / sec;
    } else p.hold.push({ sec, at: elapsed - sec, every, rate });
    const step = held && rate >= 1 / every - 1e-9 ? ex.amount - ex.dotAmount : 0;
    if (step > 0) p.steps.push({ amount: step, at: elapsed - sec + castTime(u, s) / 1000, every, rate });
    const flow = ex.amount - step;
    if (pool === 'mana') {
      p.mana += flow * rate;
      p.manaRate += c * rate;
    } else p.free += flow * rate;
    if (freeT <= 0) break;
  }
  p.free += swingExtra;
  // The talents' procs on the yellow blows, ticks and casts: their damage, and their power spent on the filler at its damage per point.
  const gy = procGain(u, vs, events.slice(whiteLines), blow, emptyGain());
  // (The scripts' estimates once, over every line: run on each slice they would count a term that ignores the lines twice.)
  scriptGain(u, vs, events, blow, 0, 0, gy);
  p.free += gy.dps;
  p.comboRate += gy.combo;
  const spendOn = (power: SpellDef['power'], n: number): void => {
    if (n > 0 && fillerPool === power && fillerCost > 0 && power !== 'mana') p.free += (n / fillerCost) * p.fillerDps * fillerSec;
    else if (n > 0 && sink.pool === power && power !== 'mana') p.free += n * sink.perPoint;
  };
  spendOn('rage', gy.rage);
  spendOn('energy', gy.energy);
  regen += gy.mana;
  // The haste the procs keep up quickens the white blows (their spacing too).
  const hasteMelee = gw.hasteMelee + gy.hasteMelee + cycleHaste;
  const hasteRanged = gw.hasteRanged + gy.hasteRanged;
  if ((hasteMelee > 0 || hasteRanged > 0) && white > 0) {
    const delta = whiteOf(hasteMelee, hasteRanged) - white;
    const ratio = (white + delta) / white;
    p.white += delta;
    for (const b of blows) b.every /= ratio;
    for (let i = 0; i < whiteLines; i++) events[i].rate *= ratio;
  }
  for (const st of p.steps) st.every += fillerSec / 2;
  p.white *= Math.max(0, 1 - Math.min(1, casting));
  for (const b of p.bursts) b.dps *= Math.max(0, 1 - Math.min(1, casting));
  for (const b of p.blows) b.every /= Math.max(0.05, 1 - Math.min(1, casting));
  // (The same factors on the event lines: the casting share holds the white ones back, the Mend channels all of them.)
  for (let i = 0; i < whiteLines; i++) events[i].rate *= Math.max(0, 1 - Math.min(1, casting));
  // Regen eases the mana rate (it never pays all of it).
  p.manaRate = Math.max(0, p.manaRate + totemCost - regen - totemMana);
  // The channels of the pet's heal (withMend) hold the unit back for their share of the fight: nothing else is dealt or cast meanwhile.
  const mend = unmended ? undefined : mending.get(u);
  if (mend && mend.share > 0) {
    const k = 1 - mend.share;
    p.white *= k;
    p.free *= k;
    p.mana *= k;
    p.lag *= k;
    for (const x of p.steps) x.every /= k;
    for (const b of p.bursts) b.dps *= k;
    for (const b of p.blows) b.every /= k;
    for (const l of p.lagLines) l.dps *= k;
    for (const l of events) l.rate *= k;
    p.manaRate = p.manaRate * k + mend.mana;
  }
  return p;
}

/** Damage a profile deals in `t` seconds after its prelude. */
function damageBy(p: Profile, t: number, exact = false): number {
  const after = Math.max(0, t - p.prelude);
  // (`exact`: the dots' debt as it stands at `after`, each line owing its rate for the seconds it has not yet begun to tick, not the fight's whole lag at once.)
  const lag = exact ? p.lagLines.reduce((n, l) => n + l.dps * Math.min(after, l.delay), 0) : p.lag;
  let steps = 0;
  for (const st of p.steps) if (after >= st.at) steps += st.amount * (1 + Math.floor((after - st.at) / st.every));
  // (The filler's time the held lines' first casts took up front, over their share of the time: Profile.hold.)
  for (const h of p.hold) {
    const casts = after >= h.at ? 1 + Math.floor((after - h.at) / h.every) : 0;
    steps -= p.fillerDps * h.sec * (casts - h.rate * after);
  }
  let dmg = (p.white + p.free) * after;
  for (const b of p.bursts) dmg += b.dps * Math.min(after, b.sec);
  if (p.mana <= 0) return Math.max(0, dmg - lag) + steps;
  if (p.manaRate <= 0) return Math.max(0, dmg + p.mana * after - lag) + steps;
  const run = Math.max(0, p.pool) / p.manaRate;
  let burn = Math.min(after, run);
  dmg += p.mana * burn;
  if (after > run && p.refill > 0) {
    // Evocation: a pause, then another pool.
    const rest = Math.max(0, after - run - K.estimate.evocationS);
    burn = Math.min(rest, p.refill / p.manaRate);
    dmg += p.mana * burn;
  }
  return Math.max(0, dmg - lag) + steps;
}

/** A unit's expected damage per second against a foe while its power lasts (the start of a fight). */
export function unitDps(u: Unit, vs: Unit, melee = false, shallow = false): number {
  const p = profile(u, vs, melee, shallow);
  return p.white + p.free + p.mana + p.steps.reduce((a, x) => a + x.amount * x.rate, 0) + (u.spellEst?.dps ?? 0);
}

/** Seconds the party needs to kill the foes: the time at which what each unit has dealt (against the first foe) covers their life. */
/**
 * A hunter fights in melee when the monster has nobody else to go for: no other living tank in the party (a member, or a pet: the
 * beast is sent in first, the monster stays on it and the hunter shoots). Alone, the monster reaches him (range.ts).
 */
export const meleeHunter = (party: readonly Unit[], u: Unit): boolean => shooter(u) && !party.some((p) => p !== u && p.alive && p.role === 'tank');

/**
 * Runs `fn` with the party's totems standing, as fight.ts plantTotems puts them on at the pull: each drop's totem spell's
 * steady party auras (Strength of Earth, Stoneskin, a resistance…) pushed onto every living member that doesn't carry them
 * yet (a fight already under way has them), recomputed, then taken off again. The periodic ones (Healing Stream, Mana Spring)
 * are counted apart (`totemHps`, `totemMps`). A totem whose passive triggers a weapon enchant (Windfury, Flametongue) puts it on
 * the melee weapon of every member for the run, in place of their own: whiteDps counts its extra attacks and its fire.
 */
function withTotems<T>(party: readonly Unit[], fn: () => T): T {
  // (Whether the party is one person and his pets: Drain Life is then a damage line, rotation.ts `pick` 'drain'.)
  const was = aloneNow;
  aloneNow = party.filter((u) => u.alive && u.kind !== 'pet').length <= 1;
  try {
    return withTotemsOf(party, fn);
  } finally {
    aloneNow = was;
  }
}

/** Set by withTotems for the run of a fight's estimate: the party holds one living person (his pets aside). */
let aloneNow = false;

function withTotemsOf<T>(party: readonly Unit[], fn: () => T): T {
  const added: Array<[Unit, Aura]> = [];
  const enchanted: Array<[Unit, Unit['enchant']]> = [];
  for (const owner of party) {
    if (!owner.alive || owner.idle) continue;
    for (const d of owner.totemDrops ?? []) {
      if (d.reserve) continue;
      const ts = d.totemSpell;
      if (!ts) continue;
      d.trigger?.effects.forEach((e) => {
        if (e.kind !== 'weaponEnchant' || !e.target) return;
        const num = enchantNumbers(owner, e, (e.ap ?? 0) + (e.apPerLevel ?? 0) * Math.max(0, scalingLevel(d.trigger as SpellDef, owner.level) - (d.trigger as SpellDef).spellLevel));
        for (const u of party) {
          if (!u.alive || u.kind === 'pet' || !u.stats.mainHand || u.enchant?.by) continue;
          enchanted.push([u, u.enchant ?? null]);
          u.enchant = { ap: num.ap, extraAttacks: e.proc?.extraAttacks ?? 0, chance: e.proc?.chance ?? 100, damagePct: num.damagePct, school: e.proc?.school ?? 'fire', spell: (d.trigger as SpellDef).id, by: `estimate|${owner.id}` };
        }
      });
      ts.effects.forEach((e, i) => {
        if (e.kind !== 'aura' || e.target !== 'party' || (e.periodMs ?? 0) > 0) return;
        const [lo, hi] = pointsRange(e, ts, owner.level);
        for (const u of party) {
          if (!u.alive || u.auras.some((a) => a.spell === ts && a.effect === i)) continue;
          const a: Aura = { id: ts.id, kind: e.aura, key: `estimate|${ts.id}|${i}`, by: owner.id, target: u.id, until: Infinity, amount: (lo + hi) / 2, school: e.school ?? ts.school, stacks: 1, misc: e.misc, pct: e.pct, spell: ts, effect: i };
          u.auras.push(a);
          u.dirty = true;
          added.push([u, a]);
        }
      });
    }
  }
  if (!added.length && !enchanted.length) return fn();
  for (const [u] of added) refresh(u);
  try {
    return fn();
  } finally {
    for (const [u, a] of added) removeAura(u, a);
    for (const [u] of added) refresh(u);
    for (let i = enchanted.length - 1; i >= 0; i--) enchanted[i][0].enchant = enchanted[i][1];
  }
}

/** A periodic party aura of the party's totems, per second on one member: Healing Stream's life (`hot`), Mana Spring's mana (`manaRegen`). */
function totemPerSecond(party: readonly Unit[], aura: 'hot' | 'manaRegen', skip?: Unit): number {
  let n = 0;
  for (const owner of party) {
    if (!owner.alive || owner.idle || owner === skip) continue;
    for (const d of owner.totemDrops ?? []) {
      if (d.reserve) continue;
      const ts = d.totemSpell;
      for (const e of ts?.effects ?? []) {
        if (e.kind !== 'aura' || e.aura !== aura || e.target !== 'party' || !e.periodMs) continue;
        const [lo, hi] = pointsRange(e, ts!, owner.level);
        const bonus = aura === 'hot' ? owner.stats.healing * coefficient(ts!, e, true) : 0;
        n += ((lo + hi) / 2 + bonus) / (e.periodMs / 1000);
      }
    }
  }
  return n;
}

/**
 * Whether a party unit fights from range against these foes, range.ts atRange's rule with no fight under way: a healer, a caster of the
 * damage role out of a form, a Moonkin, a hunter who is not alone with the monsters (meleeHunter) or whom a caster that stands back never reaches
 * (a foe in ranged mode does not close on him). A pet is in melee.
 */
export function standsBack(party: readonly Unit[], u: Unit, foes: readonly Unit[]): boolean {
  if (u.kind === 'pet') return false;
  if (shooter(u)) return !meleeHunter(party, u) || foes.some((f) => f.spellModel?.standOff);
  return u.role === 'heal' || (u.role === 'dps' && !!u.cls && CASTER_DPS.has(u.cls) && u.form === 'none') || u.form === 'moonkin';
}

/**
 * What a monster deals to its victim over a fight of `t` seconds: its white blows and its spells, as the engine plays them. A creature that
 * stands back (`ranged`) casts its ranged-stance spells and swings nothing until its victim reaches it (a melee victim: its reaction by
 * its Maîtrise plus the walk, range.ts reachDelay) or its mana runs out (a victim at range never does: it walks over only when it cannot
 * pay), then fights in melee: white blows, which a cast in progress holds back, and the melee stance's spells. Every spell is paid out of
 * its mana (the pool, plus what it gets back after 5 s without spending): the ones it cannot pay are not cast. A creature that flees at
 * a share of its life stops for CONFIG.combat.creature.fleeMs when the party has brought it down to it, and the party, chasing it (its
 * melee after its reaction), kills it before it is back unless the rest of its life is long to kill. `unitDps` is the same monster with
 * no mana limit, always in melee, over a long fight.
 */
export const foeDamage = (f: Unit, victim: Unit, t: number, atRange: boolean): number => foeParts(f, victim, t, atRange).total;

/** What a monster deals over a fight (foeDamage) and, of it, the spells that do not follow its victim, by target kind (stats.ts SpellPhase.off). */
export function foeParts(f: Unit, victim: Unit, t: number, atRange: boolean): { total: number; off: OffTarget; active: number } {
  const m = f.spellModel;
  const off: OffTarget = { random: 0, other: 0, ranged: 0, melee: 0 };
  if (!m) return { total: unitDps(f, victim) * t, off, active: t };
  const white = profile(f, victim).white;
  const KC = K.creature;
  let active = t;
  if (m.flee !== undefined) {
    const share = m.flee / 100;
    // (The life under the threshold takes share × t to kill, a melee victim's turn to chase it a reaction more; the creature is back after fleeMs.)
    // (Not killed inside escapeMs it is off screen and comes back at fleeMs: the party kills the rest of it after, so it acts for the part of its life above the threshold and what the chase did not cover. Its reinforcements are not estimated.)
    const catchUp = share * t + (atRange ? 0 : reactMs(victim) / 1000);
    active = t * (1 - share) + Math.max(0, catchUp - KC.escapeMs / 1000);
  }
  let ranged = 0;
  if (m.standOff) {
    const walk = atRange ? Infinity : (reactMs(victim) + K.closeMs) / 1000;
    const drain = m.ranged.manaRate - m.ranged.regen;
    const oom = drain > 0 ? m.pool / drain : Infinity;
    ranged = Math.max(0, Math.min(active, walk, oom));
  }
  const left = m.pool + (m.ranged.regen - m.ranged.manaRate) * ranged;
  const melee = active - ranged;
  const need = m.melee.manaRate * melee;
  const k = need > 0 ? Math.min(1, Math.max(0, left + m.melee.regen * melee) / need) : 1;
  for (const kind of ['random', 'other', 'ranged', 'melee'] as const) off[kind] = ranged * m.ranged.off[kind] + melee * k * m.melee.off[kind];
  return { total: ranged * m.ranged.dps + melee * (k * m.melee.dps + white * (1 - m.melee.castShare * k)), off, active };
}

/** Who pulls, their opener's cast time in seconds (opener.ts, issue #576), 0 for an instant one or a hunter's Auto Shot, and its range (none for the Auto Shot: the bow's); null when nobody opens. */
function openerCast(party: readonly Unit[], foes: readonly Unit[]): { puller: Unit; sec: number; yd?: number } | null {
  const puller = pullerOf(party);
  const foe = foes.find((f) => f.alive);
  const spell = puller && foe ? openerFor(null, puller, foe) : null;
  if (!puller || !foe) return null;
  return spell ? { puller, sec: castTime(puller, spell) / 1000, yd: spell.range } : shooter(puller) ? { puller, sec: 0 } : null;
}

/** The puller's opener cast time in seconds, 0 with no opener. */
export const openerSec = (party: readonly Unit[], foes: readonly Unit[]): number => openerCast(party, foes)?.sec ?? 0;

/**
 * The seconds a pulled fight's monsters do nothing to the party (fight.ts openPull, wakePack): the opener's cast, then the walk of the
 * fastest to its victim (range.ts approachMs), none if one stands back and casts from where it is; 0 with no opener. Every fight priced is taken to be pulled so, an ambush
 * or a pack included (they are not: an optimism).
 */
export function freeSec(party: readonly Unit[], foes: readonly Unit[]): number {
  const pull = openerCast(party, foes);
  if (!pull) return 0;
  const onPuller = holderOf(party) === pull.puller;
  return pull.sec + Math.min(...foes.filter((f) => f.alive).map((f) => (f.spellModel?.standOff ? 0 : onPuller ? walkInMs(f, pull.puller, undefined, pull.yd) : K.closeMs))) / 1000;
}

export function ttk(party: readonly Unit[], foes: readonly Unit[]): number {
  const others = Math.max(0, foes.filter((f) => f.alive).length - 1);
  const t = withOthers(others, () => withTotems(party, () => withMend(party, foes, () => ttkOf(party, foes))));
  return t + fleeWait(party, foes, t);
}

/**
 * The seconds the party waits with nothing to hit: a monster that flees and is not dead inside escapeMs is off screen until fleeMs
 * (fight.ts onFleeOut). One wait for the pack (fleers run together); the reinforcements it may bring are not estimated.
 */
function fleeWait(party: readonly Unit[], foes: readonly Unit[], t: number): number {
  const fleer = foes.find((f) => f.alive && f.spellModel?.flee !== undefined);
  if (!fleer || !Number.isFinite(t)) return 0;
  const KC = CONFIG.combat.creature;
  const catchUp = ((fleer.spellModel?.flee ?? 0) / 100) * t + reactMs(party.find((u) => u.alive) ?? fleer) / 1000;
  return catchUp > KC.escapeMs / 1000 ? (KC.fleeMs - KC.escapeMs) / 1000 : 0;
}

function ttkOf(party: readonly Unit[], foes: readonly Unit[]): number {
  const vs = foes[0];
  if (!vs) return 0;
  const hp = foes.reduce((s, f) => s + f.hp, 0);
  // (A damage dealer with a tank beside it waits for it before its first blow: threat.ts mindHold. The cap that follows is not modelled.)
  const ps = party.filter((u) => u.alive).map((u) => {
    const p = profile(u, vs, meleeHunter(party, u) && !standsBack(party, u, foes));
    p.prelude += openWaitSec(u, party, vs);
    return p;
  });
  const total = (t: number): number => ps.reduce((s, p) => s + damageBy(p, t), 0);
  if (total(3600) < hp) return Infinity;
  let lo = 0;
  let hi = 3600;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) >= hp) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * What a fight costs the hero, as a share of its life: the foes' damage per second on it times the fight's length over
 * its life (for a solo hero; in a group the whole is spread, and the caller says whose share it is).
 */
/** The share of the hero's mana pool a fight spends (0 for a class with none): the mana rate of its rotation over the fight's length. */
export function fightMana(party: readonly Unit[], foes: readonly Unit[], heroId?: string): number {
  const hero = (heroId ? party.find((p) => p.id === heroId) : undefined) ?? party[0];
  if (!hero || hero.manaMax <= 0 || !foes[0]) return 0;
  return withTotems(party, () => withMend(party, foes, () => {
    const t = ttkOf(party, foes);
    // (The hero's own Mana Spring is in its profile; another shaman's is counted here.)
    const rate = Math.max(0, profile(hero, foes[0], meleeHunter(party, hero) && !standsBack(party, hero, foes)).manaRate - totemPerSecond(party, 'manaRegen', hero));
    return Math.min(1, (rate * Math.min(t, 600)) / hero.manaMax);
  }));
}

/**
 * The tank pet that holds the monsters instead of the hero, or null: with no living member tank, the monster goes for the hunter's
 * beast or the Voidwalker (threat.ts holderOf, and their Growl / Torment keep it). The hero is not that pet, and a tank hero holds
 * himself.
 */
export function holdingPet(party: readonly Unit[], hero: Unit): Unit | null {
  const h = holderOf(party);
  return h && h !== hero && h.kind === 'pet' && h.role === 'tank' ? h : null;
}

/**
 * The threat a profile has laid on a foe `t` seconds into the fight: its damage times the unit's threat multiplier, and the flat threat of its casts (the first at 0;
 * `before`: the casts strictly before `t`, the count a window that starts at `t` starts from).
 */
function threatBy(u: Unit, p: Profile, t: number, before = false): number {
  // (damageBy is an expectation, which can sit under zero before a line's first cast lands: threat never does. Its white part is a rate: here the blows land one by one, the first at the prelude's end.)
  const after = Math.max(0, t - p.prelude);
  let blown = 0;
  for (const b of p.blows) blown += b.amount * (t >= p.prelude ? (before ? Math.ceil(after / b.every - 1e-9) : 1 + Math.floor(after / b.every + 1e-9)) : 0);
  let n = threatMultOf(u) * Math.max(0, damageBy(p, t, true) - p.white * after + blown);
  for (const x of p.threat) n += x.amount * (before ? Math.ceil(t / x.every - 1e-9) : 1 + Math.floor(t / x.every + 1e-9));
  return n;
}

/**
 * The share of its life each foe spends on the hero rather than on his pet, read as the fight reads it (threat.ts retarget): a monster goes for the unit
 * `defaultTarget` names (a tank pet, else the hero), keeps its victim until another unit's threat passes it by `switchAt` (110 %) in melee reach or
 * `switchAtRange` (130 %) from range, and looks again after each of its blows. The threat is each unit's damage over the time (`damageBy`) times its
 * threat multiplier plus its flat threat (the beast's Growl at its pace, `Profile.threat`), laid on the focus foe from the moment the party turns to
 * it (the foes die in order, each one's window the share of the fight its life is of the whole). A hunter's Feign Death (a `shed` line, its cooldown)
 * drops all his threat once the monster is on him and the pet covers: it goes back to the pet, and he starts over from nothing.
 * Null unless the party is the hero and his pets alone (a member tank, a healer, a second player make a threat race this does not run).
 *
 * A race sits close to its threshold: the hero's lead on his beast's 130 % comes with one of his crits, and the monster looks again only at its own swing, whose
 * phase nobody knows (the engine's twelve seeds of a hunter against a Brainwashed Noble split into five that take the monster at 5 s and seven that never do).
 * So the share is the mean over the phase of the monster's swings (`PHASES` of them, evenly) and over the spread of the hero's damage by his crits
 * (the number of crits among his first blows).
 */
export function heroShares(party: readonly Unit[], foes: readonly Unit[], hero: Unit, t: number): number[] | null {
  return threatRace(party, foes, hero, t)?.shares ?? null;
}

/**
 * The rough share of a damage-role pet (the warlock's Imp or Succubus), where no tank pet runs the threat race: the monster goes for the hero first (holderOf) and
 * turns to the pet once the pet has threat and the hero none, so the pet takes the victim-aimed blows from its first threat (`tP`) until the hero's (`tH`).
 * The hero's share is `1 - (tH - tP) / t`, the same for every foe (the window falls on the first one). The slower race with the switch thresholds is not run:
 * the profile has the warlock's early threat at nothing, so it would never see him lead (the owner, 6b, issue #15). Null unless the party is the hero and his pets
 * alone, no pet is a tank, one of the hero's pets is a damage dealer and the fight lasts.
 */
export function petLeadShares(party: readonly Unit[], foes: readonly Unit[], hero: Unit, t: number): number[] | null {
  const live = party.filter((u) => u.alive && u.kind !== 'totem');
  const pets = live.filter((u) => u.kind === 'pet');
  if (pets.some((p) => p.role === 'tank') || live.length !== pets.length + 1 || !live.includes(hero) || !foes.length || !(t > 0)) return null;
  const pet = pets.find((p) => p.owner === hero.id && p.role === 'dps');
  if (!pet) return null;
  const vs = foes[0];
  const range = standsBack(party, hero, foes);
  unmended++;
  let ph: Profile, pp: Profile;
  try {
    ph = profile(hero, vs, meleeHunter(party, hero) && !range);
    pp = profile(pet, vs);
  } finally {
    unmended--;
  }
  const firstThreat = (u: Unit, p: Profile): number => {
    for (let x = 0; x < t; x += 0.1) if (threatBy(u, p, x) >= CONFIG.combat.petLead.firstThreat) return x;
    return t;
  };
  const tH = firstThreat(hero, ph);
  const tP = firstThreat(pet, pp);
  // (A lead of a second or less is the casts' own timing, not a window: the profile's threat is an expectation that dips and blips around zero.)
  const share = tH - tP > CONFIG.combat.petLead.leadMinSec ? 1 - Math.min(1, (tH - tP) / t) : 1;
  return foes.map(() => share);
}

/** The pet's life at the end of the threat race's `t` seconds (the heal's ticks and the monsters' blows played), or null where no race runs. Exported for the tests only. */
export function raceFinalPetLife(party: readonly Unit[], foes: readonly Unit[], hero: Unit, t: number): number | null {
  return threatRace(party, foes, hero, t)?.petHp ?? null;
}

/** The threat race (heroShares), with the channels of the hero's pet heal it plays: seconds and casts over the fight. */
function threatRace(party: readonly Unit[], foes: readonly Unit[], hero: Unit, t: number): { shares: number[]; channelS: number; casts: number; late: number; petHp: number } | null {
  const live = party.filter((u) => u.alive && u.kind !== 'totem');
  const pets = live.filter((u) => u.kind === 'pet');
  if (!pets.some((p) => p.role === 'tank') || live.length !== pets.length + 1 || !live.includes(hero) || !foes.length || !(t > 0)) return null;
  const total = foes.reduce((n, f) => n + Math.max(0, f.hp), 0);
  if (!(total > 0)) return null;
  const vs = foes[0];
  const range = standsBack(party, hero, foes);
  const units = [hero, ...pets];
  unmended++;
  let ps: Profile[];
  try {
    ps = units.map((u) => profile(u, vs, u === hero && meleeHunter(party, hero) && !range));
  } finally {
    unmended--;
  }
  // A hero who minds his threat against this foe (an elite or a rare, a tank pet beside him) waits for his beast and keeps under a share of its threat:
  // the monster never turns on him, and what he lays is cut to what the cap allows (threat.ts mindHold).
  const cap = mindCapOf(hero, party, vs, range);
  if (cap !== undefined) ps[0].prelude += openWaitSec(hero, party, vs);
  const reach = units.map((_, i) => (i === 0 ? range : false));
  // The hero's pet heal, played with the pet's life: what the monsters deal it a second while they are on it and whatever the foe they are not on it (the spells that pick someone else).
  const mend = mendOf(hero);
  const pet = pets.find((p) => p.role === 'tank' && p.owner === hero.id) ?? pets[0];
  // (`start`: a caster that stands back lands its first cast one list tick plus its cast time into the fight: nothing hurts the pet before.)
  const rate = foes.map(() => ({ v: 0, o: 0, quiet: 0, start: 0, hold: 0 }));
  foes.forEach((f, k) => {
    const p = foeParts(f, pet, t, false);
    const w = { random: offShare(party, foes, hero, 'random'), other: offShare(party, foes, hero, 'other'), ranged: offShare(party, foes, hero, 'ranged'), melee: offShare(party, foes, hero, 'melee') };
    const offP = p.off.random + p.off.other + p.off.ranged + p.off.melee;
    // (A monster that flees at a share of its life deals nothing over the last of its window, and its damage a second before that is the whole of it over the time it is there: the rate is not diluted by the flee.)
    const act = Math.max(1e-9, Math.min(t, p.active));
    rate[k] = { v: Math.max(0, p.total - offP) / act, o: (p.off.random * (1 - w.random) + p.off.other * (1 - w.other) + p.off.ranged * (1 - w.ranged) + p.off.melee * (1 - w.melee)) / act, quiet: 1 - act / t, start: f.spellModel?.standOff ? (K.creature.listTickMs / 1000 + f.spellModel.ranged.lead) : 0, hold: f.spellModel?.ranged.hold ?? 0 };
  });
  // (The unit the monster goes for before anyone has threat; its index in `units`.)
  const first = Math.max(0, units.indexOf(holderOf(live) ?? hero));
  const feign = hero.rotation.find((r) => r.cond === 'shed' && r.spell.effects.some((e) => e.kind === 'dropThreat') && formAllows(hero, r.spell));
  const feignGap = feign ? Math.max(ownCooldownMs(hero, feign.spell), feign.spell.category && (feign.spell.categoryMs ?? 0) > 0 ? categoryCooldownMs(hero, feign.spell) : 0) / 1000 : Infinity;
  const DT = 0.25;
  const T = CONFIG.combat.threat;
  // Each foe's window, and the threat of every unit through it, on a grid of DT (laid once: the runs only compare).
  let from = 0;
  const wins = foes.map((f) => {
    const a = from;
    const b = a + (t * Math.max(0, f.hp)) / total;
    from = b;
    const steps: Array<{ y: number; dt: number; raw: number[] }> = [];
    for (let x = a; x < b - 1e-9; x += DT) {
      const y = Math.min(x + DT, b);
      const raw = units.map((u, i) => threatBy(u, ps[i], y));
      if (cap !== undefined) raw[0] = Math.min(raw[0], cap * raw[units.indexOf(pet)]);
      steps.push({ y, dt: y - x, raw });
    }
    // (A caster that stands back looks again after each of its casts, which land a list tick plus the cast time apart: that is its pace, not its white swing's.)
    const look = f.spellModel?.standOff ? K.creature.listTickMs / 1000 + f.spellModel.ranged.lead : 0;
    return { a, b, swing: Math.max(0.5, look > 0 ? look : (f.stats.mainHand?.speedMs ?? 2000) / 1000), steps, base: units.map((u, i) => threatBy(u, ps[i], a, true)), first: a === 0 };
  });
  // The share of the time the monster's victim is held: a Polymorph or its like (stats.ts SpellPhase.hold). A root is not priced: a shooter shoots on, his Mend Pet too, and the engine's beast keeps the monster through the Noble's Chains of Ice (the seeds cast it at 12-17 s on a beast that is still the victim at 25 s).
  const hold = (wi: number): number => Math.min(0.9, rate[wi].hold);
  // (A pull from range: the first monster starts its walk once the opener is cast.)
  const open = openerSec(party, foes);
  const race = (scale: number, phase: number, dk = 1): { shares: number[]; channelS: number; casts: number; late: number; petHp: number } => {
    let lastFeign = -Infinity;
    // (The pet falls when its life does, under the monsters' blows and the channels' heal; the monster is on the hero from then on, and the fight's rest is his.)
    let deadAt = Infinity;
    let petHp = pet.hp;
    let chanUntil = -Infinity;
    let chanStart = -Infinity;
    let tickN = 0;
    let channelS = 0;
    let casts = 0;
    const shares = wins.map((w, wi) => {
      let cur = first;
      let onHero = cur === 0 ? w.a : 0;
      // (The share is the one of the time the pet stands: `alive`.)
      let alive = 0;
      const base = [...w.base];
      // (While the hero channels his threat stands still: what he would have laid is taken off.)
      let frozen = 0;
      let last = base[0];
      // (A held unit deals no damage and lays no threat while it is held: what its threat would have grown by in that time is taken off, by the share of the time the monster's hold keeps its victim.)
      const lost = units.map(() => 0);
      const prev = [...w.base];
      // (The first monster walks to its victim, the pet running at it: closeMs, then its first swing at a phase of its own; the later ones are already there.)
      let check = w.a + (w.first ? open + CONFIG.combat.closeMs / 1000 : 0) + phase * w.swing;
      for (const st of w.steps) {
        if (st.y - st.dt >= deadAt - 1e-9) continue;
        alive += st.dt;
        if (cur === 0) onHero += st.dt;
        {
          const chan = !!mend && st.y - st.dt < chanUntil - 1e-9;
          if (st.y <= w.b - (w.b - w.a) * rate[wi].quiet + 1e-9 && st.y > w.a + rate[wi].start) petHp -= ((cur !== 0 ? rate[wi].v : 0) + rate[wi].o) * dk * st.dt;
          if (mend && chan) {
            // (The channel's heal comes in ticks, the first one second after the cast starts then one a second: the fifth falls at the channel's own end, which cancels the aura first, so the engine gives four of Mend Pet's five. fight.ts cuts a channel when the beast dies or the hunter is held, so a tick is not given then.)
            const period = mend.secs / mend.ticks;
            // (A hunter the monster holds has his channel cut, and its unplayed ticks are dropped.)
            if (cur === 0 && hold(wi) > 0) chanUntil = Math.min(chanUntil, st.y);
            while (!(cur === 0 && hold(wi) > 0) && tickN < mend.ticks && (tickN + 1) * period < mend.secs - 1e-9 && chanStart + (tickN + 1) * period <= st.y + 1e-9) {
              tickN++;
              if (petHp <= 0) break;
              const each = (mend.perCast / mend.ticks);
              const given = Math.max(0, Math.min(pet.stats.hpMax - petHp, each));
              // (A heal is threat on every foe, half of it shared among them: fight.ts healUnit, `threat.healMult`.)
              frozen -= (given * T.healMult) / foes.length;
              petHp = Math.min(pet.stats.hpMax, petHp + each);
            }
            channelS += st.dt;
            frozen += st.raw[0] - last;
          } else if (mend && st.y >= chanUntil + K.gcdMs / 1000 && petHp > 0 && petHp < CONFIG.combat.conditions.tankHealBelow * pet.stats.hpMax) {
            // (The lines of the rotation ahead of the heal that are ready when the channel ends go first, a global cooldown.)
            chanUntil = st.y + mend.secs;
            chanStart = st.y;
            tickN = 0;
            casts++;
          }
          if (petHp <= 0) deadAt = st.y;
        }
        last = st.raw[0];
        if (cur >= 0) lost[cur] += (st.raw[cur] - prev[cur]) * hold(wi);
        for (let i = 0; i < units.length; i++) prev[i] = st.raw[i];
        const now = st.raw.map((v, i) => (v - base[i] - lost[i] - (i === 0 ? frozen : 0)) * (i === 0 ? scale : 1));
        // Feign Death, cast as soon as the monster is on the hunter and a pet can take it.
        if (cur === 0 && feign && st.y - lastFeign >= feignGap) {
          lastFeign = st.y;
          base[0] = st.raw[0];
          lost[0] = 0;
          frozen = 0;
          now[0] = 0;
          let top = 1;
          for (let i = 2; i < units.length; i++) if (now[i] > now[top]) top = i;
          cur = top;
          check = Math.max(check, st.y + w.swing);
          continue;
        }
        if (st.y + 1e-9 < check) continue;
        while (check <= st.y + 1e-9) check += w.swing;
        let best = -1;
        let bv = 0;
        for (let i = 0; i < units.length; i++) {
          if (i === cur) continue;
          const v = now[i];
          if (v <= bv || v <= now[cur] * T.switchAt) continue;
          if (v > now[cur] * T.switchAtRange || !reach[i]) { bv = v; best = i; }
        }
        if (best >= 0) cur = best;
      }
      // (Time before the party turns to the foe counts for the pet, as it always did: the share is of the foe's whole life up to its death or the pet's.)
      const span = Math.min(w.b, deadAt) ;
      return span > 0 ? Math.min(1, onHero / span) : 0;
    });
    return { shares, channelS, casts, late: Number.isFinite(deadAt) ? Math.max(0, (t - deadAt) / t) : 0, petHp: Math.max(0, petHp) };
  };
  const PHASES = 4;
  // (One pace: the monster's mean damage.)
  const DAMAGE: Array<[number, number]> = [[1, 1]];
  // The hero's threat as the expectation has it counts every crit at its share; the seeds that decide the race have none, or one. His blows by the first decisive look (five seconds):
  // n; each crit adds a blow's worth (m - 1) / n of the threat; no crit, one, two or more are drawn with the binomial's weights, and the nodes are scaled so that their mean is the expectation.
  const phys = shooter(hero) || hero.autoMelee;
  const c = Math.min(0.6, Math.max(0, phys ? meleeTable(hero, vs, { white: !shooter(hero), ranged: shooter(hero) }).p.crit : hero.stats.spellCrit / 100));
  const m = phys ? whiteCritMult(hero, shooter(hero)) : K.critMult.spell;
  const n = Math.max(2, Math.round(ps[0].blows.reduce((x, b) => x + 1 + Math.floor(5 / b.every), 0) + ps[0].steps.filter((x) => x.at <= 5).length));
  const w0 = Math.pow(1 - c, n);
  const w1 = n * c * Math.pow(1 - c, n - 1);
  const raw: Array<[number, number]> = [[1, w0], [1 + (m - 1) / n, w1], [1 + (2 * (m - 1)) / n, Math.max(0, 1 - w0 - w1)]];
  const mean = raw.reduce((x, [k, w]) => x + k * w, 0);
  const nodes = raw.map(([k, w]): [number, number] => [k / mean, w]);
  const out = { shares: foes.map(() => 0), channelS: 0, casts: 0, late: 0, petHp: 0 };
  for (const [k, wk] of nodes) {
    if (!(wk > 0)) continue;
    for (let ph = 0; ph < PHASES; ph++) for (const [dk, wd] of DAMAGE) {
      const r = race(k, (ph + 0.5) / PHASES, dk);
      const wt = (wk * wd) / PHASES;
      r.shares.forEach((v, j) => { out.shares[j] += wt * v; });
      out.channelS += wt * r.channelS;
      out.casts += wt * r.casts;
      out.late += wt * r.late;
      out.petHp += wt * r.petHp;
    }
  }
  return out;
}

/** What a unit's pet-healing channel holds it for, over a fight (`withMend`): the share of the time and the mana a second. */
interface Mend { share: number; mana: number }
const mending = new WeakMap<Unit, Mend>();
/** Above 0 while the threat race builds its profiles: it plays the channels itself, and a profile already slowed by them would count them twice. */
let unmended = 0;

/** A unit's Mend Pet: the spell, what one channel gives the pet, its seconds and its cost; null with none. */
function mendOf(u: Unit): { spell: SpellDef; perCast: number; secs: number; ticks: number; cost: number } | null {
  const line = mendLine(u);
  if (!line) return null;
  const s = line.spell;
  const e = s.effects.find((x) => x.kind === 'aura' && x.aura === 'hot' && x.target === 'pet') as Extract<SpellEffectDef, { kind: 'aura' }>;
  const [lo, hi] = pointsRange(e, s, u.level, 0, modsOf(u, s));
  const perCast = healAmount(u, s, e, (lo + hi) / 2, true) * ticksOf(s, e.periodMs ?? 1000, durationMs(u, s));
  const secs = (s.channelMs ?? 0) / 1000;
  return perCast > 0 && secs > 0 ? { spell: s, perCast, secs, ticks: Math.max(1, ticksOf(s, e.periodMs ?? 1000, durationMs(u, s))), cost: cost(u, s) } : null;
}

/** The hunter's Mend Pet: a `heal` line whose effect is a heal over time on the pet, channelled, paid in power and not in life (Health Funnel is the warlock's, paid in life, and left out). */
function mendLine(u: Unit): Resolved | undefined {
  return u.rotation.find((r) => r.cond === 'heal' && (r.spell.channelMs ?? 0) > 0 && !r.spell.healthCost && formAllows(u, r.spell) && r.spell.effects.some((e) => e.kind === 'aura' && e.aura === 'hot' && e.target === 'pet'));
}

/**
 * Runs `fn` with the pet's heal of its owner priced as the engine plays it: rotation.ts casts a `heal` line on a pet of its own that has fallen under
 * `tankHealBelow` of its life and carries none of the line's heal over time yet, and the channel (Mend Pet's 5 s) holds the caster the whole time, shots
 * included (fight.ts blocked). The threat race (threatRace) plays it with the pet's life: the damage the monsters deal it while they are on it, the channels
 * as its life falls under the share, their heal and the hero's threat standing still while they run, and the pet's fall when the heal does not keep up. Its channel
 * seconds and casts become `Mend`: `profile` takes that share of the time off the caster's blows and casts and adds the mana. The race depends on the length of
 * the fight and the length on the share, so it is taken three times over, half of the change each.
 */
function withMend<T>(party: readonly Unit[], foes: readonly Unit[], fn: () => T): T {
  const caster = party.find((u) => u.alive && u.kind !== 'pet' && !!mendLine(u));
  const pet = caster ? party.find((u) => u.alive && u.kind === 'pet' && u.owner === caster.id) : undefined;
  const live = foes.filter((f) => f.alive);
  if (!caster || !pet || !live.length) return fn();
  const mend = mendOf(caster);
  if (!mend) return fn();
  const m: Mend = { share: 0, mana: 0 };
  mending.set(caster, m);
  try {
    for (let i = 0; i < 3; i++) {
      const t = ttkOf(party, foes);
      if (!Number.isFinite(t) || t <= 0) break;
      const race = threatRace(party, live, caster, t);
      if (!race) break;
      m.share = (m.share + Math.min(0.9, race.channelS / t)) / 2;
      m.mana = (m.mana + (race.casts * mend.cost) / t) / 2;
    }
    return fn();
  } finally {
    mending.delete(caster);
  }
}

/**
 * The pet's side of a fight of `t` seconds, when the hero fights with his pets (heroShares): what the monsters deal to the pet (`onPet`: the part aimed at the
 * victim over the time the monster is on it, and its share of the spells that pick someone else) and, per foe, what the hero would take (`total` if the pet is
 * gone, `off` while it stands). With no pet to hold the monsters (`holdingPet`), or none in the party, null.
 * A damage-role pet (the Imp) takes a rough lead window of the victim-aimed blows (`petLeadShares`) when no tank pet holds them.
 */
function petSideOf(party: readonly Unit[], live: readonly Unit[], hero: Unit, t: number, back: boolean): { pet: Unit; onPet: number; late?: number; mine: Array<{ total: number; off: number }> } | null {
  const race = threatRace(party, live, hero, t);
  const shares = race?.shares ?? petLeadShares(party, live, hero, t);
  const pet = shares ? (race ? party.find((u) => u.alive && u.kind === 'pet') : party.find((u) => u.alive && u.kind === 'pet' && u.owner === hero.id)) ?? null : holdingPet(party, hero);
  if (!pet) return null;
  let onPet = 0;
  const mine = live.map((f, k) => {
    const h = foeParts(f, hero, t, back);
    const p = foeParts(f, pet, t, false);
    const w = { random: offShare(party, live, hero, 'random'), other: offShare(party, live, hero, 'other'), ranged: offShare(party, live, hero, 'ranged'), melee: offShare(party, live, hero, 'melee') };
    const heroOff = (o: OffTarget): number => o.random * w.random + o.other * w.other + o.ranged * w.ranged + o.melee * w.melee;
    const petOff = (o: OffTarget): number => o.random * (1 - w.random) + o.other * (1 - w.other) + o.ranged * (1 - w.ranged) + o.melee * (1 - w.melee);
    const offP = p.off.random + p.off.other + p.off.ranged + p.off.melee;
    // (With the threat race run, the monster is on the hero a share of its life and takes its victim-aimed damage there, the pet's the rest: the white blows and the spells that follow the victim.)
    const heroShare = shares ? shares[k] : 0;
    const victim = h.total - h.off.random - h.off.other - h.off.ranged - h.off.melee;
    onPet += (1 - heroShare) * (p.total - offP) + petOff(p.off);
    // (A caster that stands back lands a cast its cast time after it starts it: the casts it starts in the last of the seconds it holds the hero never land, so that window pays `lead` seconds less. Once: the monster turns to him once.)
    const lead = f.spellModel?.standOff ? f.spellModel.ranged.lead : 0;
    const held = heroShare * t;
    const landed = held > 0 && lead > 0 ? Math.max(0, 1 - lead / held) : 1;
    return { total: h.total, off: heroOff(h.off) + heroShare * victim * landed };
  });
  return { pet, onPet, late: race?.late, mine };
}

/** The share of a spell aimed at `random` / `other` / `ranged` / `melee` that lands on the hero, among the party the monster picks from. */
function offShare(party: readonly Unit[], foes: readonly Unit[], hero: Unit, kind: keyof OffTarget): number {
  const live = party.filter((u) => u.alive && u.kind !== 'totem');
  const n = Math.max(1, live.length);
  const back = live.filter((u) => standsBack(party, u, foes));
  const heroBack = standsBack(party, hero, foes);
  switch (kind) {
    case 'random': return 1 / n;
    // (An enemy that is not the victim: the pet holds it, so the others share the rest.)
    case 'other': return 1 / Math.max(1, n - 1);
    case 'ranged': return heroBack ? 1 / Math.max(1, back.length) : 1 / n;
    case 'melee': return heroBack ? (back.length >= n ? 1 / n : 0) : 1 / Math.max(1, n - back.length);
  }
}

/**
 * What a fight costs the hero, as a share of its life. When a tank pet holds the monsters (holdingPet) the blows aimed at the victim
 * land on the pet, priced against its own armor and defense with the walk of a pet (no mastery: the 600 ms reaction), and the hero
 * takes the spells that pick someone else (offShare) and, once the pet has fallen to the damage it takes (its life against the
 * monsters' pace over the fight), everything that is left of the fight: the rest of the monsters' damage over the time after its death.
 * A damage-role pet (petLeadShares) takes the blows only over the window from its own first threat to the hero's.
 */
export function fightCost(party: readonly Unit[], foes: readonly Unit[], heroId?: string): number {
  const hero = (heroId ? party.find((p) => p.id === heroId) : undefined) ?? party[0];
  if (!hero) return 0;
  return withTotems(party, () => withMend(party, foes, () => {
    // Stuns hold the hero's blows back: the fight lasts that much longer.
    const stun = Math.min(0.6, foes.reduce((s, f) => s + (f.alive ? f.spellEst?.stun ?? 0 : 0), 0));
    // A foe that bubbles itself (every school) is as long a wait: the fight lasts that much longer.
    const immune = Math.min(0.6, foes.reduce((s, f) => s + (f.alive ? f.spellEst?.immune ?? 0 : 0), 0));
    const t = ttkOf(party, foes) / (1 - stun) / (1 - immune);
    if (!Number.isFinite(t)) return Infinity;
    const back = standsBack(party, hero, foes);
    const live = foes.filter((f) => f.alive);
    const side = petSideOf(party, live, hero, t, back);
    let dmg = 0;
    if (!side) {
      // A pull from range: the monsters deal nothing while the opener is cast and they walk in. (Not with a pet: the opener puts the
      // monster on the caster before the pet may act, so the hero gets no such free time there.)
      const fought = Math.max(0, t - freeSec(party, live));
      for (const f of live) dmg += foeDamage(f, hero, fought, back);
    } else {
      // The pet falls at `life / pace` seconds if that is within the fight; the hero takes the whole of the rest. (With the pet's heal played in the race, the race says when it falls.)
      const rate = side.onPet / Math.max(1e-9, t);
      const late = side.late ?? (rate > 0 ? Math.min(1, Math.max(0, 1 - side.pet.hp / (rate * t))) : 0);
      for (const m of side.mine) dmg += m.total * late + m.off * (1 - late);
    }
    // Healing Stream mends the hero through the fight.
    return Math.max(0, dmg - totemPerSecond(party, 'hot') * t) / Math.max(1, hero.stats.hpMax);
  }));
}
