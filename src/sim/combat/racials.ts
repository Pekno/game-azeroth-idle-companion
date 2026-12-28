import { enOf } from '../../content/names.ts';
import { lineOf, racialsOf } from '../../content/index.ts';
import type { ClassSpellLine, Content } from '../../content/types.ts';
import type { ClassId } from '../types.ts';
import { compileFx, emptySet, type TalentSet } from './mods.ts';
import { conditionOf } from './rotation.ts';
import { highestRankOf } from './spells.ts';
import type { Resolved } from './types.ts';

/*
 * A race's racials as the fight reads them (the importer writes `world.racials`; `content.racialLines` holds the actives as one-rank lines):
 * the passives are talent effects of rank 1 and ride the talents' path (`compileFx`), the actives are rotation lines. `heroUnit` (stats.ts)
 * is the one place they join a unit, so the hero, the partners, the guild's members, the strangers and the enemy players all carry them.
 */

const RACIAL_SETS = new WeakMap<Content, Map<string, TalentSet>>();
const WITH = new WeakMap<Content, WeakMap<TalentSet, Map<string, TalentSet>>>();

/** The passives of a race as a talent set (rank index 0); the same empty-free object each time. A race with none: an empty set. */
export function racialSet(content: Content, race: string): TalentSet {
  let m = RACIAL_SETS.get(content);
  if (!m) RACIAL_SETS.set(content, (m = new Map()));
  let s = m.get(race);
  if (!s) {
    s = emptySet();
    for (const r of racialsOf(content, race)) {
      if (r.kind !== 'passive') continue;
      for (const fx of r.fx ?? []) compileFx(content, s, fx, 0, `racial ${r.name} (${r.id})`);
    }
    m.set(race, s);
  }
  return s;
}

const isEmpty = (s: TalentSet): boolean => !s.passives.length && !s.mods.length && !s.procs.length && !s.scripts.length && !s.pet;

/** A talent set and the race's passives together, `pet` included. A race with no passive gives the set itself. Kept by (set, race). */
export function withRacials(content: Content, set: TalentSet, race: string): TalentSet {
  const r = racialSet(content, race);
  if (isEmpty(r)) return set;
  let byset = WITH.get(content);
  if (!byset) WITH.set(content, (byset = new WeakMap()));
  let m = byset.get(set);
  if (!m) byset.set(set, (m = new Map()));
  let out = m.get(race);
  if (!out) {
    const pet = set.pet || r.pet ? { ...emptySet(), ...cat(set.pet, r.pet) } : undefined;
    out = { ...cat(set, r), ...(pet ? { pet } : {}) };
    m.set(race, out);
  }
  return out;
}

function cat(a: TalentSet | undefined, b: TalentSet | undefined): Omit<TalentSet, 'pet'> {
  return {
    passives: [...(a?.passives ?? []), ...(b?.passives ?? [])],
    mods: [...(a?.mods ?? []), ...(b?.mods ?? [])],
    procs: [...(a?.procs ?? []), ...(b?.procs ?? [])],
    scripts: [...(a?.scripts ?? []), ...(b?.scripts ?? [])],
  };
}

/** The race's active racials a class can cast (the spell of the class's power), each with its condition, in the race's order. */
export function racialRotation(content: Content, race: string, cls: ClassId, level: number): Resolved[] {
  const out: Resolved[] = [];
  const lines = content.racialLines?.[cls];
  if (!lines) return out;
  for (const r of racialsOf(content, race)) {
    if (r.kind !== 'active' || !lines[enOf(r)]) continue;
    const spell = highestRankOf(content, lineOf(content, cls, enOf(r)), null, level);
    if (spell) out.push({ line: enOf(r), spell, cond: conditionOf(spell) });
  }
  return out;
}

/** The spell ids of the race's active racials for a class (what a hero's `known` set holds besides what they learned: a racial is innate). */
export function racialSpellIds(content: Content, race: string, cls: ClassId): number[] {
  const lines = content.racialLines?.[cls];
  if (!lines) return [];
  return racialsOf(content, race).flatMap((r) => (r.kind === 'active' && lines[enOf(r)] ? lines[enOf(r)].ranks.map((k) => k.id) : []));
}

/** The race's active racials as lines of the class (the spellbook's cells and the bar's: one rank each, known from the start). */
export function racialLinesOf(content: Content, race: string, cls: ClassId): ClassSpellLine[] {
  const lines = content.racialLines?.[cls];
  if (!lines) return [];
  return racialsOf(content, race).flatMap((r) => (r.kind === 'active' && lines[enOf(r)] ? [lines[enOf(r)]] : []));
}
