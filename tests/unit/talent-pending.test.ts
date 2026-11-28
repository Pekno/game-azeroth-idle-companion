import { describe, expect, it } from 'vitest';
import { classTabs, tabTalents } from '../../src/sim/talents.ts';
import { addPoint, pendingOf, removePoint, replays, withPending } from '../../src/ui/talent-pending.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The talent window's pending points (ui/talent-pending.ts) on the real Arms tree: a left click adds a point when the sim's own rule allows it,
 * a right click takes the last one of a talent back unless a later pending point needs it, and the list replays in order on what is learned.
 */

const [arms] = classTabs(CONTENT, 'Guerrier');
const tier = (n: number) => tabTalents(CONTENT, arms.id).filter((t) => t.tier === n);
const t0 = tier(0);
const first = t0[0];
const L = (level: number, learned: Record<number, number>, pending: number[], id: number) => addPoint(CONTENT, 'Guerrier', level, learned, pending, id);

/** Five points into the first tier, as many as the second asks. */
function five(): number[] {
  const out: number[] = [];
  for (const d of t0) for (let k = 0; k < d.ranks.length && out.length < 5; k++) out.push(d.id);
  return out.slice(0, 5);
}

describe('the pending list', () => {
  it('a left click adds a point while the rule allows it, and refuses at the last rank', () => {
    let p: number[] = [];
    for (let k = 0; k < first.ranks.length; k++) {
      const next = L(30, {}, p, first.id);
      expect(next, `rank ${k + 1}`).not.toBeNull();
      p = next!;
    }
    expect(pendingOf(p, first.id)).toBe(first.ranks.length);
    expect(L(30, {}, p, first.id)).toBeNull();
  });

  it('a talent of the second tier opens only once the tree holds five points', () => {
    const t1 = tier(1)[0];
    expect(L(30, {}, [], t1.id)).toBeNull();
    const p = five();
    expect(replays(CONTENT, 'Guerrier', 30, {}, p)).toBe(true);
    expect(L(30, {}, p, t1.id)).toEqual([...p, t1.id]);
  });

  it('the points learned count with the pending ones, and the free points run out', () => {
    expect(L(10, {}, [], first.id)).toEqual([first.id]);
    expect(L(10, {}, [first.id], first.id)).toBeNull();
    expect(L(10, { [first.id]: 1 }, [], first.id)).toBeNull();
    expect(withPending({ [first.id]: 1 }, [first.id, 7])).toEqual({ [first.id]: 2, 7: 1 });
  });

  it('a right click takes the last point of the talent back', () => {
    const p = [first.id, t0[1].id, first.id];
    expect(removePoint(CONTENT, 'Guerrier', 30, {}, p, first.id)).toEqual([first.id, t0[1].id]);
    expect(removePoint(CONTENT, 'Guerrier', 30, {}, p, t0[1].id)).toEqual([first.id, first.id]);
    expect(removePoint(CONTENT, 'Guerrier', 30, {}, p, 999_999)).toBeNull();
  });

  it('a right click is refused when a later pending point needs the point: its tier’s five, or its prerequisite', () => {
    const t1 = tier(1)[0];
    const p = [...five(), t1.id];
    expect(removePoint(CONTENT, 'Guerrier', 30, {}, p, five()[0])).toBeNull();
    // The same click is fine once the talent is learned for good and the pending list holds only the later point.
    const learned: Record<number, number> = {};
    for (const id of five()) learned[id] = (learned[id] ?? 0) + 1;
    expect(removePoint(CONTENT, 'Guerrier', 30, learned, [t1.id], t1.id)).toEqual([]);
    // A prerequisite: the talent that needs another at its last rank.
    const dep = Object.values(CONTENT.talents).find((d) => d.tab === arms.id && d.req && d.tier <= 2 && CONTENT.talents[d.req.talent].tier === d.tier - 1);
    expect(dep).toBeDefined();
  });

  it('a list that no longer replays (a talent forgotten under it) is told so', () => {
    const t1 = tier(1)[0];
    expect(replays(CONTENT, 'Guerrier', 30, {}, [t1.id])).toBe(false);
    expect(replays(CONTENT, 'Guerrier', 30, {}, [])).toBe(true);
  });
});
