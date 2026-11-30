import { describe, expect, it } from 'vitest';
import type { Content, LootCond, LootRow, LootTable } from '../../src/content/types.ts';
import { cloneContent, CONTENT, trainedSave } from './helpers/content.ts';
import { playQuest } from './helpers/quest-play.ts';
import { Game } from '../../src/sim/game.ts';
import { validateContent } from '../../src/content/index.ts';
import { evalCond, heldByConditions, heroLooter, heroSide, lootRound, meets, sideLooter, wornByConditions } from '../../src/sim/loot-conditions.ts';
import { instantiate, rollGear, rollLoot, type Drop, type Looter, type Wants } from '../../src/sim/loot-table.ts';
import { isJunk, itemCount } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { holdsItem } from '../../src/sim/stones.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * The loot conditions and Unique (#168), played by the sim: a row skipped before its roll draws nothing, the group's two passes, the
 * leaves against the hero, an item's Unique count (the bag, the worn, what the roll or the fight already gave, a stack cut to what fits)
 * and its single line, the guild's side-only looter, the never-junk item of a condition, and a table with none of it rolling as it did.
 * The committed world has no conditions or Unique counts until the importer lane lands: the tests build their own (a hand-made content,
 * or a clone of the world's with conditions put in).
 */

/** A hand-made content: only what rollLoot reads. */
const tables = (lootTables: Record<string, LootTable>, items: Record<string, Partial<Item>> = {}): Content => ({ lootTables, items }) as unknown as Content;

const ids = (drops: Drop[]): string[] => drops.map((d) => d.id);

/** What the next draws of an Rng are (two Rngs on one seed are at the same point when these match). */
const fingerprint = (r: Rng): number[] => [r.next(), r.next(), r.next()];

const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/* ---------- the roll as it was ---------- */

/** loot-table.ts as it stood before the conditions (f8916a0d): the reference a table with none must keep rolling like. */
const MAX_DEPTH = 8;
const hits = (rng: Rng, chance: number): boolean => chance >= 100 || rng.chance(chance / 100);
function legacyAdd(rng: Rng, row: LootRow, out: Drop[], wants?: Wants): void {
  if (!row.item) return;
  if (row.quest && !wants?.(row.item, out.reduce((s, d) => s + (d.id === row.item ? d.count : 0), 0))) return;
  const min = row.min ?? 1;
  const max = Math.max(min, row.max ?? min);
  out.push({ id: row.item, count: min + (max > min ? rng.int(max - min + 1) : 0) });
}
function legacyGroup(rng: Rng, rows: readonly LootRow[], out: Drop[], wants?: Wants): void {
  let won: LootRow | undefined;
  if (rows.some((r) => r.chance > 0)) {
    let roll = rng.next() * 100;
    for (const r of rows) {
      if (r.chance <= 0) continue;
      roll -= r.chance;
      if (r.chance >= 100 || roll < 0) {
        won = r;
        break;
      }
    }
  }
  if (!won) {
    const even = rows.filter((r) => r.chance <= 0);
    while (even.length) {
      const k = rng.int(even.length);
      const row = even[k];
      if (row.item && out.some((d) => d.id === row.item) && rng.chance(0.5)) {
        even.splice(k, 1);
        continue;
      }
      won = row;
      break;
    }
  }
  if (won) legacyAdd(rng, won, out, wants);
}
function legacyRun(rng: Rng, content: Content, id: string, out: Drop[], depth: number, group?: number, wants?: Wants): void {
  const t = content.lootTables[id];
  if (!t || depth > MAX_DEPTH) return;
  if (group) {
    const g = t.groups?.[group - 1];
    if (g) legacyGroup(rng, g, out, wants);
    return;
  }
  for (const row of t.rows ?? []) {
    if (!hits(rng, row.chance)) continue;
    if (row.ref) for (let k = 0; k < (row.times ?? 1); k++) legacyRun(rng, content, row.ref, out, depth + 1, row.group, wants);
    else legacyAdd(rng, row, out, wants);
  }
  for (const g of t.groups ?? []) legacyGroup(rng, g, out, wants);
}
const legacyRoll = (rng: Rng, content: Content, id: string, wants?: Wants): Drop[] => {
  const out: Drop[] = [];
  legacyRun(rng, content, id, out, 0, undefined, wants);
  return out;
};

/** Whether a table, or one it reaches, has a conditioned row or a Unique item: those roll differently by design. */
function conditioned(content: Content, id: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  const t = content.lootTables[id];
  const rows = [...(t?.rows ?? []), ...(t?.groups ?? []).flat()];
  return rows.some((r) => r.cond || (r.item && content.items[r.item]?.unique) || (r.ref && conditioned(content, r.ref, seen)));
}

describe('a table with no condition and no Unique item rolls exactly as before', () => {
  const plain = Object.keys(CONTENT.lootTables).filter((id) => !conditioned(CONTENT, id));
  const explode: Looter = { meets: () => { throw new Error('a row with no condition asked for one'); }, onFull: () => { throw new Error('nothing is cut'); } };
  const wants: Wants = (item, pending) => pending < 2 && item.length % 2 === 0;

  it('the world has plain tables to try (all of them until the importer fills the conditions in)', () => {
    expect(plain.length).toBeGreaterThan(1000);
  });

  it('the same seed gives the same drops and leaves the stream at the same point, over every plain table of the world, three rolls each', () => {
    const before = new Rng(20261116);
    const after = new Rng(20261116);
    const bad: string[] = [];
    for (let round = 0; round < 3; round++) {
      for (const id of plain) {
        // No looter at all, then a looter with the quest rule and a count (which must change nothing here).
        const a = legacyRoll(before, CONTENT, id, round === 1 ? wants : undefined);
        const b = rollLoot(after, CONTENT, id, round === 1 ? { ...explode, wants, holds: () => 5 } : round === 2 ? { holds: () => 0 } : undefined);
        if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(id);
      }
    }
    expect(bad).toEqual([]);
    expect(fingerprint(after)).toEqual(fingerprint(before));
  });

  it('rollGear takes the same draws as before through its rolls', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    for (const id of plain.slice(0, 300)) {
      const want: Drop[] = [];
      const extra = 2.5 - 1;
      const rolls = Math.floor(extra) + (a.chance(extra - Math.floor(extra)) ? 1 : 0);
      for (let k = 0; k < rolls; k++) {
        for (const d of legacyRoll(a, CONTENT, id)) {
          const it = CONTENT.items[d.id];
          if (it?.slot && it.quality !== 'gray' && !/shirt|tabard/.test(it.slot)) want.push(d);
        }
      }
      expect(rollGear(b, CONTENT, id, 2.5)).toEqual(want);
    }
    expect(fingerprint(b)).toEqual(fingerprint(a));
  });
});

/* ---------- the rows' conditions ---------- */

const never: Looter = { meets: () => false };
const always: Looter = { meets: () => true };
const only = (...keys: string[]): Looter => ({ meets: (c) => keys.includes(c) });

describe('a row the looter fails is skipped before its roll', () => {
  it('an ungrouped row draws nothing: the stream stays where the table without that row leaves it', () => {
    const withRow = tables({ t: { rows: [{ chance: 50, item: 'item:a', cond: 'c' }, { chance: 100, item: 'item:b' }, { chance: 40, item: 'item:c' }] } });
    const without = tables({ t: { rows: [{ chance: 100, item: 'item:b' }, { chance: 40, item: 'item:c' }] } });
    for (let seed = 1; seed < 60; seed++) {
      const a = new Rng(seed);
      const b = new Rng(seed);
      expect(rollLoot(a, withRow, 't', never)).toEqual(rollLoot(b, without, 't'));
      expect(fingerprint(a)).toEqual(fingerprint(b));
    }
    // Met: the row rolls (a draw for its chance), so the stream moves.
    const a = new Rng(1);
    const b = new Rng(1);
    rollLoot(a, withRow, 't', always);
    rollLoot(b, without, 't');
    expect(fingerprint(a)).not.toEqual(fingerprint(b));
  });

  it('no looter, or a looter with no `meets`, meets nothing; the row without a condition is not asked', () => {
    const t = tables({ t: { rows: [{ chance: 100, item: 'item:a', cond: 'c' }, { chance: 100, item: 'item:b' }] } });
    expect(ids(rollLoot(new Rng(1), t, 't'))).toEqual(['item:b']);
    expect(ids(rollLoot(new Rng(1), t, 't', {}))).toEqual(['item:b']);
    expect(ids(rollLoot(new Rng(1), t, 't', always))).toEqual(['item:a', 'item:b']);
  });

  it('a reference row is skipped the same way: its table is not run and its chance is not rolled', () => {
    const t = tables({
      t: { rows: [{ chance: 100, ref: 'r', times: 3, cond: 'c' }, { chance: 100, item: 'item:b' }] },
      r: { rows: [{ chance: 60, item: 'item:a' }] },
    });
    const a = new Rng(4);
    const b = new Rng(4);
    expect(ids(rollLoot(a, t, 't', never))).toEqual(['item:b']);
    expect(fingerprint(a)).toEqual(fingerprint(b));
    expect(rollLoot(new Rng(4), t, 't', always).length).toBeGreaterThan(1);
  });

  it('a conditioned quest row still needs the quest rule: both must say yes', () => {
    const t = tables({ t: { rows: [{ chance: 100, item: 'item:q', quest: true, cond: 'c' }] } });
    expect(rollLoot(new Rng(1), t, 't', { meets: () => true, wants: () => true })).toHaveLength(1);
    expect(rollLoot(new Rng(1), t, 't', { meets: () => true })).toHaveLength(0);
    expect(rollLoot(new Rng(1), t, 't', { meets: () => false, wants: () => true })).toHaveLength(0);
  });
});

describe('a group: the two passes', () => {
  it('explicit chances: a failing row\'s interval vanishes, it does not go to the others', () => {
    const grouped = tables({ t: { groups: [[{ chance: 30, item: 'item:a', cond: 'c' }, { chance: 30, item: 'item:b' }, { chance: 20, item: 'item:c' }]] } });
    const alone = tables({ t: { groups: [[{ chance: 30, item: 'item:b' }, { chance: 20, item: 'item:c' }]] } });
    // The one roll in [0, 100) is drawn either way: with the row out, b holds [0, 30), c [30, 50) and nothing the rest (as without the row).
    for (let seed = 1; seed < 400; seed++) {
      const a = new Rng(seed);
      const b = new Rng(seed);
      expect(rollLoot(a, grouped, 't', never)).toEqual(rollLoot(b, alone, 't'));
      expect(fingerprint(a)).toEqual(fingerprint(b));
    }
    let b = 0;
    const N = 20_000;
    const rng = new Rng(9);
    for (let i = 0; i < N; i++) if (ids(rollLoot(rng, grouped, 't', never)).includes('item:b')) b++;
    expect(b / N).toBeCloseTo(0.3, 1);
    // Met, the row has its share back.
    let a = 0;
    for (let i = 0; i < N; i++) if (ids(rollLoot(rng, grouped, 't', always)).includes('item:a')) a++;
    expect(a / N).toBeCloseTo(0.3, 1);
  });

  it('explicit chances: the roll is drawn even when every explicit row fails, then the equal-chanced rows are picked', () => {
    const t = tables({ t: { groups: [[{ chance: 100, item: 'item:a', cond: 'c' }, { chance: 0, item: 'item:b' }]] } });
    const a = new Rng(2);
    const b = new Rng(2);
    expect(ids(rollLoot(a, t, 't', never))).toEqual(['item:b']);
    b.next(); // the explicit pass's roll
    b.int(1); // the equal pass's pick
    expect(fingerprint(a)).toEqual(fingerprint(b));
  });

  it('equal chances: a failing row is passed over and the pick goes on among the others', () => {
    const t = tables({ t: { groups: [[{ chance: 0, item: 'item:a', cond: 'c' }, { chance: 0, item: 'item:b' }, { chance: 0, item: 'item:c' }]] } });
    const rng = new Rng(3);
    const N = 30_000;
    const got = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      const out = ids(rollLoot(rng, t, 't', never));
      expect(out).toHaveLength(1);
      got.set(out[0], (got.get(out[0]) ?? 0) + 1);
    }
    expect(got.get('item:a')).toBeUndefined();
    expect((got.get('item:b') ?? 0) / N).toBeCloseTo(0.5, 1);
    // Every row failing: nothing drops, and the pick runs out of rows.
    expect(rollLoot(new Rng(1), tables({ t: { groups: [[{ chance: 0, item: 'item:a', cond: 'c' }, { chance: 0, item: 'item:b', cond: 'c' }]] } }), 't', never)).toEqual([]);
  });

  it('equal chances: the soft dedupe is drawn before the condition', () => {
    // item:b is already in the loot (a 100 % row): the group's only row, item:b with a condition the looter fails, costs the pick (int(1)) and the dedupe's chance(0.5), and drops nothing more.
    const t = tables({ t: { rows: [{ chance: 100, item: 'item:b' }], groups: [[{ chance: 0, item: 'item:b', cond: 'c' }]] } });
    const a = new Rng(6);
    const b = new Rng(6);
    expect(ids(rollLoot(a, t, 't', never))).toEqual(['item:b']);
    b.int(1);
    b.chance(0.5);
    expect(fingerprint(a)).toEqual(fingerprint(b));
    // Not in the loot yet: no dedupe draw, the condition fails after the pick alone.
    const u = tables({ t: { groups: [[{ chance: 0, item: 'item:b', cond: 'c' }]] } });
    const c = new Rng(6);
    const d = new Rng(6);
    expect(rollLoot(c, u, 't', never)).toEqual([]);
    d.int(1);
    expect(fingerprint(c)).toEqual(fingerprint(d));
  });

  it('a group reached through a reference row follows the same rules', () => {
    const t = tables({ t: { rows: [{ chance: 100, ref: 'g', group: 1 }] }, g: { groups: [[{ chance: 0, item: 'item:a', cond: 'c' }, { chance: 0, item: 'item:b' }]] } });
    for (let seed = 1; seed < 40; seed++) expect(ids(rollLoot(new Rng(seed), t, 't', only()))).toEqual(['item:b']);
    expect(new Set(Array.from({ length: 80 }, (_, i) => ids(rollLoot(new Rng(i), t, 't', always))[0]))).toEqual(new Set(['item:a', 'item:b']));
  });
});

/* ---------- Unique ---------- */

describe('Unique: a drop past the count is cut after the roll', () => {
  const content = (unique: number, rows: LootRow[]): Content => tables({ t: { rows } }, { 'item:u': { unique } as Partial<Item>, 'item:o': {} });
  const holding = (n: number, cuts: Array<[string, number]> = []): Looter => ({ holds: () => n, onFull: (id, cut) => cuts.push([id, cut]) });

  it('held already (bag or worn): the copy stays on the corpse, once told', () => {
    const cuts: Array<[string, number]> = [];
    const c = content(1, [{ chance: 100, item: 'item:u' }, { chance: 100, item: 'item:o' }]);
    expect(rollLoot(new Rng(1), c, 't', holding(1, cuts))).toEqual([{ id: 'item:o', count: 1 }]);
    expect(cuts).toEqual([['item:u', 1]]);
    // Not held: it drops.
    expect(ids(rollLoot(new Rng(1), c, 't', holding(0)))).toEqual(['item:u', 'item:o']);
  });

  it('what the roll already drops counts: two copies of a Unique 1 in one roll give one', () => {
    const cuts: Array<[string, number]> = [];
    const c = content(1, [{ chance: 100, item: 'item:u' }, { chance: 100, item: 'item:o' }, { chance: 100, item: 'item:u' }]);
    expect(rollLoot(new Rng(1), c, 't', holding(0, cuts))).toEqual([{ id: 'item:u', count: 1 }, { id: 'item:o', count: 1 }]);
    expect(cuts).toEqual([['item:u', 1]]);
  });

  it('a stack is cut to what fits', () => {
    const cuts: Array<[string, number]> = [];
    const c = content(3, [{ chance: 100, item: 'item:u', min: 5, max: 5 }]);
    expect(rollLoot(new Rng(1), c, 't', holding(1, cuts))).toEqual([{ id: 'item:u', count: 2 }]);
    expect(cuts).toEqual([['item:u', 3]]);
    // A count of 3 held: all of it is cut, and the list loses the drop.
    expect(rollLoot(new Rng(1), c, 't', holding(3))).toEqual([]);
  });

  it('the roll\'s draws do not change: Unique is played on the result', () => {
    const c = content(1, [{ chance: 100, item: 'item:u', min: 1, max: 4 }, { chance: 50, item: 'item:o' }]);
    const a = new Rng(8);
    const b = new Rng(8);
    rollLoot(a, c, 't', holding(1));
    rollLoot(b, c, 't');
    expect(fingerprint(a)).toEqual(fingerprint(b));
  });

  it('no `holds` (no looter, a looter with none): no count applies', () => {
    const c = content(1, [{ chance: 100, item: 'item:u', min: 4, max: 4 }]);
    expect(rollLoot(new Rng(1), c, 't')).toEqual([{ id: 'item:u', count: 4 }]);
    expect(rollLoot(new Rng(1), c, 't', always)).toEqual([{ id: 'item:u', count: 4 }]);
  });
});

/* ---------- the leaves against the hero ---------- */

const quest = (n: number): string => CONTENT.zones.flatMap((z) => z.quests).filter((q) => q.id)[n].id!;
const entryOfQuest = (id: string): number => Number(id.slice(6));

/** A game on a clone of the world with these conditions (keys `cond:1`, `cond:2`…), a plain Alliance warrior. */
function heroGame(conds: Record<string, LootCond>, over: Record<string, unknown> = {}, mutate?: (c: Content) => void): Game {
  const content = cloneContent();
  content.conditions = conds;
  mutate?.(content);
  const save = { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), ...over };
  const g = new Game({ seed: 3, content, save });
  g.takeEvents();
  return g;
}

describe('the leaves, against the hero', () => {
  const other = (g: Game): 'alliance' | 'horde' => (heroSide(g) === 'alliance' ? 'horde' : 'alliance');

  it('side: the hero\'s faction', () => {
    const g = heroGame({ 'cond:1': { side: 'alliance' }, 'cond:2': { side: 'horde' } });
    expect(heroSide(g)).toBe('alliance');
    expect(meets(g, 'cond:1')).toBe(true);
    expect(meets(g, 'cond:2')).toBe(false);
    const horde = heroGame({ 'cond:1': { side: 'horde' } }, { race: 'orc' });
    expect(heroSide(horde)).toBe('horde');
    expect(meets(horde, 'cond:1')).toBe(true);
    expect(other(horde)).toBe('alliance');
  });

  it('skill: a profession or a craft at least `min`', () => {
    const g = heroGame({ 'cond:1': { skill: 'mining', min: 50 }, 'cond:2': { skill: 'blacksmithing', min: 100 }, 'cond:3': { skill: 'herbalism', min: 1 } });
    expect(meets(g, 'cond:1')).toBe(false);
    g.player.professions.mining = { skill: 49, max: 75 };
    expect(meets(g, 'cond:1')).toBe(false);
    g.player.professions.mining = { skill: 50, max: 75 };
    expect(meets(g, 'cond:1')).toBe(true);
    expect(meets(g, 'cond:2')).toBe(false);
    g.player.crafts.blacksmithing = { skill: 100, max: 150, spec: null };
    expect(meets(g, 'cond:2')).toBe(true);
    expect(meets(g, 'cond:3')).toBe(false);
  });

  it('holds: the bag\'s stacks and the worn pieces together, at least `count`', () => {
    const id = Object.keys(CONTENT.items).find((k) => (CONTENT.items[k].stack ?? 1) > 1 && !CONTENT.items[k].slot)!;
    const worn = Object.keys(CONTENT.items).find((k) => CONTENT.items[k].slot === 'weapon')!;
    const g = heroGame({ 'cond:1': { holds: id, count: 3 }, 'cond:2': { holds: worn, count: 1 } });
    expect(meets(g, 'cond:1')).toBe(false);
    g.player.bag.push({ ...instantiate(g.content, id)!, count: 2 });
    expect(meets(g, 'cond:1')).toBe(false);
    g.player.bag.push({ ...instantiate(g.content, id)!, count: 1 });
    expect(meets(g, 'cond:1')).toBe(true);
    expect(meets(g, 'cond:2')).toBe(false);
    g.player.equipment.weapon = instantiate(g.content, worn)!;
    expect(meets(g, 'cond:2')).toBe(true);
  });

  it('quest: rewarded, taken (in hand, or a progress kept) and neither', () => {
    const q = quest(3);
    const entry = entryOfQuest(q);
    const g = heroGame({ 'cond:r': { quest: q, state: 'rewarded' }, 'cond:t': { quest: q, state: 'taken' }, 'cond:n': { quest: q, state: 'none' } });
    const at = (): string => ['r', 't', 'n'].filter((s) => meets(g, `cond:${s}`)).join('');
    expect(at()).toBe('n');
    g.player.questGot[entry] = [0];
    expect(at()).toBe('t');
    delete g.player.questGot[entry];
    g.zone.task = { plan: { quest: entry } } as never;
    expect(at()).toBe('t');
    g.zone.task = null;
    g.player.questsDone.push(entry);
    expect(at()).toBe('r');
  });

  it('zone: the hero\'s zone, or the dungeon or raid of the run they are in', () => {
    const zone = CONTENT.zones[1].id;
    const g = heroGame({ 'cond:1': { zone }, 'cond:2': { zone: CONTENT.dungeons[0].id } }, { zone });
    expect(meets(g, 'cond:1')).toBe(true);
    expect(meets(g, 'cond:2')).toBe(false);
    g.mode = 'dungeon';
    g.run = { dungeon: CONTENT.dungeons[0] } as never;
    expect(meets(g, 'cond:1')).toBe(false);
    expect(meets(g, 'cond:2')).toBe(true);
  });

  it('all, any, not combine the leaves; a key the world lacks is never met', () => {
    const g = heroGame({
      'cond:1': { all: [{ side: 'alliance' }, { skill: 'mining', min: 1 }] },
      'cond:2': { any: [{ side: 'horde' }, { skill: 'mining', min: 1 }] },
      'cond:3': { not: { side: 'horde' } },
      'cond:4': { all: [{ side: 'alliance' }, { not: { any: [{ side: 'horde' }, { skill: 'mining', min: 1 }] } }] },
    });
    expect([1, 2, 3, 4].map((n) => meets(g, `cond:${n}`))).toEqual([false, false, true, true]);
    g.player.professions.mining = { skill: 1, max: 75 };
    expect([1, 2, 3, 4].map((n) => meets(g, `cond:${n}`))).toEqual([true, true, true, false]);
    expect(meets(g, 'cond:9')).toBe(false);
    // The committed world has no conditions yet: the key is simply unknown.
    expect(meets(new Game({ seed: 1, content: CONTENT, save: trainedSave(CONTENT, { name: 'T', race: 'humain', cls: 'Guerrier' }) }), 'cond:1')).toBe(false);
  });

  it('evalCond walks the tree with the leaves it is given', () => {
    const tree: LootCond = { any: [{ all: [{ side: 'horde' }, { holds: 'item:1', count: 1 }] }, { not: { quest: 'quest:1', state: 'taken' } }] };
    const seen: string[] = [];
    expect(evalCond(tree, (l) => { seen.push(Object.keys(l)[0]); return false; })).toBe(true);
    expect(seen).toEqual(['side', 'quest']);
  });
});

describe('the hero as a looter', () => {
  const unique = (c: Content): void => {
    c.items['item:3171'].unique = 1;
  };

  it('holds counts the bag, the worn and the round, and Unique cuts the roll to it, one line a round', () => {
    const g = heroGame({}, {}, unique);
    const c = g.content;
    c.lootTables.t = { rows: [{ chance: 100, item: 'item:3171' }] };
    const round = lootRound();
    const looter = heroLooter(g, round);
    expect(looter.holds!('item:3171')).toBe(0);
    // Dropped: counted by the caller into the round, then held in the bag.
    expect(ids(rollLoot(new Rng(1), c, 't', looter))).toEqual(['item:3171']);
    round.rolled.set('item:3171', 1);
    expect(looter.holds!('item:3171')).toBe(1);
    g.takeEvents();
    expect(rollLoot(new Rng(1), c, 't', looter)).toEqual([]);
    expect(rollLoot(new Rng(1), c, 't', looter)).toEqual([]);
    expect(said(g)).toEqual(['Tu ne peux pas porter plus de Broken Boar Tusk.']);
    // Another round (the next fight) says it again; the bag's copy counts as well as the round's.
    round.rolled.clear();
    g.player.bag.push(instantiate(c, 'item:3171')!);
    expect(rollLoot(new Rng(1), c, 't', heroLooter(g))).toEqual([]);
    expect(said(g)).toEqual(['Tu ne peux pas porter plus de Broken Boar Tusk.']);
    // Worn counts too.
    g.player.bag.length = 0;
    g.player.equipment.trinket = instantiate(c, 'item:3171')!;
    expect(rollLoot(new Rng(1), c, 't', heroLooter(g))).toEqual([]);
  });

  it('a hero looter has the world\'s conditions, and the quest rule only when given one', () => {
    const g = heroGame({ 'cond:1': { side: 'alliance' }, 'cond:2': { side: 'horde' } });
    g.content.lootTables.t = { rows: [{ chance: 100, item: 'item:3171', cond: 'cond:1' }, { chance: 100, item: 'item:771', cond: 'cond:2' }, { chance: 100, item: 'item:777', quest: true }] };
    expect(ids(rollLoot(new Rng(1), g.content, 't', heroLooter(g)))).toEqual(['item:3171']);
    expect(ids(rollLoot(new Rng(1), g.content, 't', heroLooter(g, lootRound(), () => true)))).toEqual(['item:3171', 'item:777']);
  });
});

describe('the guild\'s side-only looter', () => {
  it('meets the side leaves with the guild\'s faction and no other leaf', () => {
    const content = cloneContent();
    content.conditions = {
      'cond:a': { side: 'alliance' },
      'cond:h': { side: 'horde' },
      'cond:skill': { skill: 'mining', min: 1 },
      'cond:both': { all: [{ side: 'alliance' }, { skill: 'mining', min: 1 }] },
      'cond:not': { not: { skill: 'mining', min: 1 } },
    };
    const al = sideLooter(content, 'alliance');
    expect(['a', 'h', 'skill', 'both', 'not'].map((k) => al.meets!(`cond:${k}`))).toEqual([true, false, false, false, true]);
    expect(sideLooter(content, 'horde').meets!('cond:h')).toBe(true);
    expect(al.meets!('cond:none')).toBe(false);
    // It counts no Unique item and says nothing.
    expect(al.holds).toBeUndefined();
    expect(al.onFull).toBeUndefined();
    // On a table: the other side's row drops for nobody of this side.
    content.lootTables.t = { rows: [{ chance: 100, item: 'item:3171', cond: 'cond:a' }, { chance: 100, item: 'item:771', cond: 'cond:h' }] };
    expect(ids(rollLoot(new Rng(1), content, 't', al))).toEqual(['item:3171']);
  });
});

describe('what a condition asks the hero to hold is never junk', () => {
  it('a gray item (standing for the Argent Dawn Commission): junk without a condition, kept with one that holds it, junk again when it only asks for none', () => {
    // The Commission (item 12846) is a trinket the worn ones may beat; a gray trade item is junk the same way, whatever the slots.
    const id = 'item:3171';
    const bagged = (g: Game): Item => {
      const it = instantiate(g.content, id)!;
      g.player.bag.push(it);
      return it;
    };
    const plain = heroGame({});
    expect(isJunk(plain, bagged(plain))).toBe(true);
    const held = heroGame({ 'cond:1': { all: [{ holds: id, count: 1 }, { side: 'alliance' }] } });
    expect(heldByConditions(held.content).has(id)).toBe(true);
    expect(isJunk(held, bagged(held))).toBe(false);
    // Another gray item no condition names stays junk.
    const other = instantiate(held.content, 'item:771')!;
    held.player.bag.push(other);
    expect(isJunk(held, other)).toBe(true);
    // A condition that wants the item absent (« less than 1 »): nothing to keep.
    const absent = heroGame({ 'cond:1': { not: { holds: id, count: 1 } } });
    expect(heldByConditions(absent.content).has(id)).toBe(false);
    expect(isJunk(absent, bagged(absent))).toBe(true);
    // The set is per content, built once.
    expect(heldByConditions(held.content)).toBe(heldByConditions(held.content));
  });
});

describe('stones: the Unique count of the template replaces the fixed one', () => {
  it('holdsItem is true at the template\'s count, 1 when it has none', () => {
    const g = heroGame({}, {}, (c) => {
      c.items['item:3171'].unique = 2;
    });
    expect(holdsItem(g, 'item:3171')).toBe(false);
    g.player.bag.push(instantiate(g.content, 'item:3171')!);
    expect(holdsItem(g, 'item:3171')).toBe(false);
    g.player.bag.push(instantiate(g.content, 'item:3171')!);
    expect(holdsItem(g, 'item:3171')).toBe(true);
    g.player.bag.push(instantiate(g.content, 'item:771')!);
    expect(holdsItem(g, 'item:771')).toBe(true);
    expect(holdsItem(g, 'item:777')).toBe(false);
  });
});

/* ---------- played on the road ---------- */

describe('on the road: the conditions and Unique reach a kill\'s drops', () => {
  const ELWYNN = 'zone:12';
  it('Kobold Camp Cleanup: a Unique gray is carried once, its cut copies said once a fight; a row of the other side never drops, one of the hero\'s always', () => {
    const content = cloneContent();
    const mob = content.zones.find((z) => z.id === ELWYNN)!.mobs.find((m) => m.id === 'npc:6@12')!;
    content.items['item:3171'].unique = 1;
    content.conditions = { 'cond:mine': { side: 'alliance' }, 'cond:theirs': { side: 'horde' } };
    content.lootTables[mob.loot] = {
      rows: [
        { chance: 100, item: 'item:3171' },
        { chance: 100, item: 'item:771', cond: 'cond:mine' },
        { chance: 100, item: 'item:777', cond: 'cond:theirs' },
      ],
    };
    let most = 0;
    const p = playQuest(content, ELWYNN, 7, {
      level: 6,
      max: 4 * 60_000,
      until: (g) => {
        most = Math.max(most, itemCount(g.player, 'item:3171'));
        return false;
      },
    });
    const kills = p.fights.length;
    expect(kills).toBeGreaterThan(3);
    expect(most).toBe(1);
    const cuts = p.chat.filter((l) => l === 'Tu ne peux pas porter plus de Broken Boar Tusk.');
    expect(cuts.length).toBeGreaterThanOrEqual(1);
    expect(cuts.length).toBeLessThanOrEqual(kills);
    expect(itemCount(p.g.player, 'item:771')).toBeGreaterThan(1);
    expect(itemCount(p.g.player, 'item:777')).toBe(0);
  });
});

describe('the real world: the Cracked Silithid Carapace of the issue (#168)', () => {
  // Item 5877 starts quest 1148; Thousand Needles' silithids drop it at 100 % under condition 556: none held, and quest 1147 taken or rewarded.
  const zone = CONTENT.zones.find((z) => z.mobs.some((m) => m.id.startsWith('npc:4130@')))!;
  const mob = zone.mobs.find((m) => m.id.startsWith('npc:4130@'))!;
  const hero = (): Game => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone: zone.id };
    const g = new Game({ seed: 6, content: CONTENT, save });
    g.takeEvents();
    return g;
  };
  const carapaces = (g: Game, kills: number): number => {
    let n = 0;
    for (let k = 0; k < kills; k++) n += rollLoot(g.rng.loot, g.content, mob.loot, heroLooter(g)).filter((d) => d.id === 'item:5877').reduce((s, d) => s + d.count, 0);
    return n;
  };

  it('the world carries the condition and the Unique count', () => {
    expect(CONTENT.items['item:5877'].unique).toBe(1);
    expect(Object.values(CONTENT.conditions)).toContainEqual({
      all: [{ not: { holds: 'item:5877', count: 1 } }, { any: [{ quest: 'quest:1147', state: 'rewarded' }, { quest: 'quest:1147', state: 'taken' }] }],
    });
  });

  it('drops nothing before quest 1147, on every kill while it is taken or rewarded and none is held, and nothing once one is held', () => {
    const g = hero();
    expect(carapaces(g, 40)).toBe(0);
    g.player.questGot['1147'] = [0];
    expect(carapaces(g, 1)).toBe(1);
    delete g.player.questGot['1147'];
    g.player.questsDone.push(1147);
    expect(carapaces(g, 1)).toBe(1);
    g.player.bag.push(instantiate(g.content, 'item:5877')!);
    expect(carapaces(g, 40)).toBe(0);
  });

  it('an Alliance hero never sees a Horde-only row of the world', () => {
    const [id] = Object.entries(CONTENT.conditions).find(([, c]) => 'side' in c && c.side === 'horde')!;
    const g = new Game({ seed: 1, content: CONTENT, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    expect(heroSide(g)).toBe('alliance');
    expect(meets(g, id)).toBe(false);
    expect(meets(hero(), id)).toBe(true);
  });
});

describe('wears: the commission worn (#34)', () => {
  const id = 'item:12846';
  it('meets: false in the bag, true once worn in a slot', () => {
    const g = heroGame({ 'cond:w': { wears: id } });
    g.player.bag.push(instantiate(g.content, id)!);
    expect(meets(g, 'cond:w')).toBe(false);
    g.player.bag.length = 0;
    g.player.equipment.trinket = instantiate(g.content, id)!;
    expect(meets(g, 'cond:w')).toBe(true);
  });

  it('heldByConditions and wornByConditions keep a positive wears item, not one under a not', () => {
    const g = heroGame({ 'cond:w': { all: [{ wears: id }, { side: 'alliance' }] } });
    expect(heldByConditions(g.content).has(id)).toBe(true);
    expect(wornByConditions(g.content).has(id)).toBe(true);
    const n = heroGame({ 'cond:w': { not: { wears: id } } });
    expect(heldByConditions(n.content).has(id)).toBe(false);
    expect(wornByConditions(n.content).has(id)).toBe(false);
    expect(wornByConditions(g.content)).toBe(wornByConditions(g.content));
  });

  it('isJunk is false for it in the bag', () => {
    const g = heroGame({ 'cond:w': { wears: id } });
    const it = instantiate(g.content, id)!;
    g.player.bag.push(it);
    expect(isJunk(g, it)).toBe(false);
  });

  it('the sideLooter answers a wears leaf false', () => {
    const g = heroGame({ 'cond:w': { wears: id } });
    expect(sideLooter(g.content, 'alliance').meets!('cond:w')).toBe(false);
  });

  it('validateContent lists an unknown wears item', () => {
    const c = cloneContent();
    c.conditions = { 'cond:x': { wears: 'item:nope' } };
    expect(validateContent(c).some((e) => e.includes('conditions.cond:x.wears') && e.includes('unknown item "item:nope"'))).toBe(true);
  });
});
