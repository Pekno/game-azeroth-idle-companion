import { removeAura } from '../auras.ts';
import { pointsRange } from '../damage.ts';
import { cost, formAllows } from '../spells.ts';
import { modsOf, ppmChance } from '../mods.ts';
import { gain } from '../power.ts';
import { feedsSwiftmend } from '../spells.ts';
import type { Aura, Fight, Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The druid's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Druide.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only.
 *
 * Every number is the dump's or the CMaNGOS core's (the hand table's comments say where); the ids below are the spells the scripts cast or read
 * (the importer brings them into the world's spells from the table's `spells`).
 *
 * - `druid.feralInstinct`: the bear's threat (Bear Form (Passive2), +30 %) grows by `v` points (3 to 15).
 * - `druid.predatoryStrikes`: in a beast form, `v` percent of the druid's level more attack power.
 * - `druid.reflection`: `v` percent of the spirit regeneration continues while casting.
 * - `druid.furor`: on shifting into Bear Form `v` percent to gain 10 rage, into Cat Form 40 energy.
 * - `druid.leaderOfThePack`: in Cat or Bear Form the party has +3 % crit (spell 24932).
 * - `druid.omenOfClarity`: with the Omen of Clarity buff up, melee blows proc Clearcasting (`v` procs a minute, `v2` ms between two).
 * - `druid.naturesGrasp`: with the Nature's Grasp aura up, a melee blow taken roots the attacker (its trigger) at the aura's chance, and spends it.
 * - `druid.swiftmend`: Swiftmend consumes a Rejuvenation or a Regrowth on its target and heals what it would have healed in all.
 */

const BEAST_FORMS: ReadonlySet<string> = new Set(['cat', 'prowl', 'bear']);

const OMEN_OF_CLARITY = 16864;
const CLEARCASTING = 16870;
const LEADER_OF_THE_PACK = 24932;
/** Furor's gifts: 10 rage in Bear Form (spell 17057, effect 0: 99 + 1 tenths), 40 energy in Cat Form (spell 17099, effect 0: 39 + 1). */
const FUROR_RAGE = 10;
const FUROR_ENERGY = 40;
/** Leader of the Pack is looked at again at most this often (ms) when the druid acts (a new party member, a rezzed one). */
const LEADER_LOOK_MS = 5000;

/** The Swiftmend heal a cast of it is about to add, by caster: set by `onCast` (it eats the aura), read and cleared by `healPoints`. */
const SWIFTMEND = new WeakMap<Unit, { to: Unit; points: number }>();

/** The aura of `by`'s spell `id` on a unit. */
const own = (u: Unit, id: number, by: Unit): Aura | undefined => u.auras.find((a) => a.id === id && a.by === by.id);

/** Takes Leader of the Pack off the party. */
function dropLeader(fight: Fight, u: Unit): void {
  for (const m of fight.party) for (const a of m.auras.filter((x) => x.id === LEADER_OF_THE_PACK && x.by === u.id)) removeAura(m, a);
}

/** Puts it on (a spell cast on the whole party at once) if some member lacks it, or takes it off when the druid left its form or fell. */
function leaderOfThePack(fight: Fight, u: Unit): void {
  const spell = fight.content.spells[LEADER_OF_THE_PACK];
  if (!spell) return;
  if (!u.alive || !BEAST_FORMS.has(u.form)) {
    dropLeader(fight, u);
    return;
  }
  if (fight.party.some((m) => m.alive && m.kind !== 'totem' && !own(m, LEADER_OF_THE_PACK, u))) fight.trigger(u, spell, u);
}

export const SCRIPTS_DRUID: Record<string, TalentScript> = {
  'druid.feralInstinct': {
    // (Added to the bear form's own threat, which its passive spell lays as an aura: this runs after the auras, on the sum.)
    after(s, u, v) {
      if (u.form !== 'bear') return;
      s.threatMult += v / 100;
    },
  },

  'druid.predatoryStrikes': {
    stats(s, u, v) {
      if (BEAST_FORMS.has(u.form)) s.ap += (u.level * v) / 100;
    },
  },

  'druid.reflection': {
    stats(s, _u, v) {
      s.castRegen = Math.max(s.castRegen, v / 100);
    },
  },

  'druid.furor': {
    onShift(fight, u, form, v) {
      if (form !== 'bear' && form !== 'cat') return;
      if (!fight.procRng.chance(v / 100)) return;
      if (form === 'bear') gain(u, 'rage', FUROR_RAGE);
      else gain(u, 'energy', FUROR_ENERGY);
    },
  },

  'druid.leaderOfThePack': {
    onShift(fight, u) {
      u.locks.set('druid.leaderOfThePack', fight.now + LEADER_LOOK_MS);
      leaderOfThePack(fight, u);
    },
    onEvent(fight, by) {
      if ((by.locks.get('druid.leaderOfThePack') ?? 0) > fight.now) return;
      by.locks.set('druid.leaderOfThePack', fight.now + LEADER_LOOK_MS);
      leaderOfThePack(fight, by);
    },
  },

  'druid.omenOfClarity': {
    onEvent(fight, by, _to, ev, _spell, _crit, v, v2) {
      if (ev !== 'meleeHit' || !by.auras.some((a) => a.id === OMEN_OF_CLARITY)) return;
      if ((by.locks.get('druid.omenOfClarity') ?? 0) > fight.now) return;
      const clear = fight.content.spells[CLEARCASTING];
      if (!clear) return;
      if (!fight.procRng.chance(ppmChance(v, by.stats.mainHand?.speedMs ?? 2000) / 100)) return;
      by.locks.set('druid.omenOfClarity', fight.now + v2);
      fight.trigger(by, clear, by);
    },
    // The estimate: while the buff is up (held in the rotation, the posture or already on), each white main-hand blow has the weapon's ppm to
    // give a Clearcasting, locked for `v2` ms; each one makes the next cast free, so it gives back the filler's cost, in the filler's power
    // (the first plain line of the rotation the form allows), which the profile spends on the filler.
    estimate(u, _vs, ctx, v, v2) {
      const held = u.posture?.id === OMEN_OF_CLARITY || u.auras.some((a) => a.id === OMEN_OF_CLARITY) || u.rotation.some((r) => r.cond === 'buff' && r.spell.id === OMEN_OF_CLARITY);
      const line = ctx.events.find((l) => l.ev === 'meleeHit' && l.hand === 'main' && !l.spell);
      if (!held || !line) return {};
      const filler = u.rotation.find((r) => r.cond === 'always' && formAllows(u, r.spell) && cost(u, r.spell) > 0 && r.spell.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon'))?.spell;
      if (!filler) return {};
      const raw = (line.rate * ppmChance(v, line.speedMs ?? u.stats.mainHand?.speedMs ?? 2000)) / 100;
      const rate = raw / (1 + (raw * v2) / 1000);
      const saved = rate * cost(u, filler);
      return filler.power === 'rage' ? { rage: saved } : filler.power === 'energy' ? { energy: saved } : filler.power === 'mana' ? { mana: saved } : {};
    },
  },

  'druid.naturesGrasp': {
    onEvent(fight, by, to, ev, spell) {
      if (ev !== 'hitTaken' || (spell && spell.dmgClass !== 'melee')) return;
      const aura = by.auras.find((a) => a.kind === 'procTrigger' && a.spell.line === "Nature's Grasp");
      if (!aura) return;
      const e = aura.spell.effects[aura.effect] as { spell?: number; chance?: number };
      const roots = e.spell ? fight.content.spells[e.spell] : undefined;
      if (!roots) return;
      if (!fight.procRng.chance(((e.chance ?? 0) + modsOf(by, aura.spell).procChance) / 100)) return;
      removeAura(by, aura);
      fight.trigger(by, roots, to);
    },
  },

  'druid.swiftmend': {
    onCast(_fight, u, spell, target) {
      if (spell.line !== 'Swiftmend' || !target) return;
      // The one with the least time left (CMaNGOS EffectHeal), and all of what it would heal over its whole duration, tick by tick.
      let feed: Aura | undefined;
      for (const a of target.auras) if (a.kind === 'hot' && feedsSwiftmend(a.spell) && (!feed || a.until < feed.until)) feed = a;
      if (!feed) return;
      const e = feed.spell.effects[feed.effect];
      if (e.kind !== 'aura' || !e.periodMs) return;
      const tick = pointsRange(e, feed.spell, u.level, 0, modsOf(u, feed.spell))[0];
      removeAura(target, feed);
      SWIFTMEND.set(u, { to: target, points: tick * Math.floor(feed.spell.durationMs / e.periodMs) });
    },
    healPoints(by, to, spell) {
      if (spell.line !== 'Swiftmend') return 0;
      const s = SWIFTMEND.get(by);
      if (!s || s.to !== to) return 0;
      SWIFTMEND.delete(by);
      return s.points;
    },
  },
};
