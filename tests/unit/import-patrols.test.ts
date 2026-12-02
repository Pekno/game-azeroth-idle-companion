import { describe, expect, it } from 'vitest';
import { patrolGroups } from '../../tools/import-cmangos/patrols.ts';

const path = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }];
const sp = (guid: number, entry: number, move = 0) => ({ guid, entry, move });

describe('patrolGroups', () => {
  it('a lone walker is a group of 1', () => {
    const g = patrolGroups([sp(1, 100, 2), sp(2, 101, 0)], { paths: { byGuid: new Map([[1, path]]), byEntry: new Map() } });
    expect(g).toEqual([{ leader: 1, guids: [1], path }]);
  });
  it('a linked follower joins its walker, an unrelated link does not', () => {
    const input = { paths: { byGuid: new Map([[1, path]]), byEntry: new Map() }, links: [{ guid: 2, master: 1, flag: 1 }, { guid: 3, master: 1, flag: 0x200 }, { guid: 4, master: 1, flag: 0x40 }] };
    const g = patrolGroups([sp(1, 100, 2), sp(2, 101), sp(3, 102), sp(4, 103)], input);
    expect(g.map((x) => x.guids)).toEqual([[1, 2, 3]]);
  });
  it('a template path is used when the spawn has none', () => {
    const g = patrolGroups([sp(1, 100, 2)], { paths: { byGuid: new Map(), byEntry: new Map([[100, path]]) } });
    expect(g[0].path).toBe(path);
  });
  it('a one-point path is no path', () => {
    expect(patrolGroups([sp(1, 100, 2)], { paths: { byGuid: new Map([[1, [path[0]]]]), byEntry: new Map() } })).toEqual([]);
  });
  it('a path that never leaves its spot is no path: the creature stands there and plays a script (Maraudon’s Celebrian Dryad)', () => {
    const still = [{ x: 806.3, y: 72.8, z: -86.8 }, { x: 806.3, y: 72.8, z: -86.8 }, { x: 806.3, y: 72.8, z: -86.8 }];
    expect(patrolGroups([sp(1, 100, 2)], { paths: { byGuid: new Map([[1, still]]), byEntry: new Map() } })).toEqual([]);
    // Its entry's path is still tried.
    expect(patrolGroups([sp(1, 100, 2)], { paths: { byGuid: new Map([[1, still]]), byEntry: new Map([[100, path]]) } })[0].path).toBe(path);
  });
  it('a walker linked to another walker is a follower', () => {
    const input = { paths: { byGuid: new Map([[1, path], [2, path]]), byEntry: new Map() }, links: [{ guid: 2, master: 1, flag: 0x200 }] };
    expect(patrolGroups([sp(1, 100, 2), sp(2, 101, 2)], input).map((x) => x.guids)).toEqual([[1, 2]]);
  });
  it('a boss and a boss add are never walkers', () => {
    const input = { paths: { byGuid: new Map(), byEntry: new Map([[100, path], [101, path]]) } };
    expect(patrolGroups([sp(1, 100, 2), sp(2, 101, 2)], input, { entries: new Set([100]), guids: new Set([2]) })).toEqual([]);
  });
  it('wanderers are left out', () => {
    expect(patrolGroups([sp(1, 100, 1)], { paths: { byGuid: new Map([[1, path]]), byEntry: new Map() } })).toEqual([]);
  });
});
