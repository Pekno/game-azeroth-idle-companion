import type { TalentDef } from './types/talents.ts';

/*
 * The talent trees' gates, Classic's: a talent of tier t needs 5 × t points spent in its own tree, and its prerequisite (a talent of
 * a lower tier of the same tree) at its last rank. Pure and shared: the sim's `canLearn` (sim/talents.ts) and the content validator
 * that replays the suggested builds (validate/talents.ts) read this one rule.
 */

/** The points a set of ranks holds in one tree. */
export function spentInTab(talents: Readonly<Record<number, TalentDef>>, ranks: Readonly<Record<number, number>>, tab: number): number {
  let n = 0;
  for (const [id, r] of Object.entries(ranks)) if (talents[Number(id)]?.tab === tab) n += r;
  return n;
}

/** The points a tier of a tree asks to be spent before it opens. */
export const tierNeed = (tier: number): number => 5 * tier;

/** Why a talent is still locked: `tier` (the tree lacks points: `need` in all) or `req` (the prerequisite is not at its rank); null: open. */
export type TalentGate = { kind: 'tier'; need: number } | { kind: 'req'; talent: number; rank: number } | null;

export function talentGate(talents: Readonly<Record<number, TalentDef>>, def: TalentDef, ranks: Readonly<Record<number, number>>): TalentGate {
  const need = tierNeed(def.tier);
  if (need > 0 && spentInTab(talents, ranks, def.tab) < need) return { kind: 'tier', need };
  if (def.req && (ranks[def.req.talent] ?? 0) < def.req.rank) return { kind: 'req', talent: def.req.talent, rank: def.req.rank };
  return null;
}
