import type { Content, TalentDef } from '../../../src/content/types.ts';
import { FIXTURE_ARMS, FIXTURE_IDS as ID, withTalents } from './talents.ts';

/*
 * `withTalents()` plus what the state lane's tests need: enough talents in the warrior's Arms tree to spend 51 points, and suggested
 * builds on the warrior (`classes.Guerrier.hero.builds`). Ids 9301+ are the fillers (5 ranks each, a parry stat).
 *
 *   tier 0   Improved Heroic Strike 3, Deflection 2, Anger Management 1, Filler One 5      = 11
 *   tier 1   Impale 2 (needs Improved Heroic Strike 3/3), Filler Two, Three, Four 5 each    = 17
 *   tier 2   Flurry 2, Unbridled Wrath 2, Filler Five, Six 5 each                           = 14
 *   tier 3   Filler Seven, Eight, Nine, Ten 5 each                                          = 20
 *   tier 6   Mortal Strike 1 (the active talent: Whirlwind)
 *
 * `ARMS_ORDER` is the ascending-tier spending of Arms, one talent id per point, without Mortal Strike. The builds:
 *   dps  [A]   30 points of ARMS_ORDER, Mortal Strike, then ARMS_ORDER's 31st to 50th point
 *   tank [A, B] B is ARMS_ORDER's first 51 points (no Mortal Strike)
 */

export const FILLERS = [9301, 9302, 9303, 9304, 9305, 9306, 9307, 9308, 9309, 9310] as const;
const NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const CELLS: Array<[number, number]> = [[0, 3], [1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [3, 0], [3, 1], [3, 2], [3, 3]];

/** The picks of a list of talent ids, one point each: `"Name:1"` per point. */
export const picksOf = (c: Content, ids: readonly number[]): string[] => ids.map((id) => `${c.talents[id].name}:1`);

export interface BuildFixture {
  content: Content;
  /** Arms' talents in ascending tier then column order, one id per point, Mortal Strike left out (50+ points). */
  armsOrder: number[];
  /** Build A (with Mortal Strike) and build B (without), as talent ids per point. */
  a: number[];
  b: number[];
}

export function withBuilds(): BuildFixture {
  const content = withTalents();
  FILLERS.forEach((id, i) => {
    const [tier, col] = CELLS[i];
    const def: TalentDef = { id, tab: FIXTURE_ARMS, tier, col, name: `Filler ${NAMES[i]}`, icon: 'ability_rogue_ambush', ranks: [id * 10 + 1, id * 10 + 2, id * 10 + 3, id * 10 + 4, id * 10 + 5], fx: [{ k: 'stat', aura: 'parry', v: [1, 2, 3, 4, 5] }] };
    content.talents[id] = def;
  });
  const armsOrder = Object.values(content.talents)
    .filter((t) => t.tab === FIXTURE_ARMS && t.id !== ID.mortalStrike)
    .sort((x, y) => x.tier - y.tier || x.col - y.col)
    .flatMap((t) => Array<number>(t.ranks.length).fill(t.id));
  const a = [...armsOrder.slice(0, 30), ID.mortalStrike, ...armsOrder.slice(30, 50)];
  const b = armsOrder.slice(0, 51);
  const hero = content.classes.Guerrier.hero!;
  hero.builds = { dps: [picksOf(content, a)], tank: [picksOf(content, a), picksOf(content, b)] };
  return { content, armsOrder, a, b };
}
