import { describe, expect, it } from 'vitest';
import type { RouteEntry } from '../../src/content/route-steps.ts';
import type { BossDef, DungeonLayout } from '../../src/content/types.ts';
import { bossShare, drawnOut, foughtBosses } from '../../src/sim/draws.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createRun } from '../../src/sim/run.ts';
import type { Role } from '../../src/sim/types.ts';
import { runTables } from '../../src/sim/wishlist.ts';
import { authoredWing } from '../../tools/import-cmangos/dungeons.ts';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';

/*
 * The bosses an instance draws, one per run (issue #233; the owner, 2026-11-23: « Yes »): the Ring of Law's six in Blackrock Depths,
 * the Edge of Madness's four in Zul'Gurub, a raid's by its week.
 */

const BRD = 'dungeon:230';
const ring = () => dj(BRD).draws![0].map((i) => dj(BRD).bosses[i].name);
const zg = () => CONTENT.raids.find((r) => r.id === 'raid:309')!;

describe('the drawn bosses', () => {
  it('are the Ring of Law’s six and the Edge of Madness’s four, each group fought once', () => {
    expect(ring()).toEqual(['Gorosh the Dervish', 'Grizzle', 'Eviscerator', "Ok'thor the Breaker", "Anub'shiah", 'Hedrum the Creeper']);
    expect(zg().draws![0].map((i) => zg().bosses[i].name)).toEqual(["Gri'lek", "Hazza'rah", 'Renataki', 'Wushoolay']);
    expect(foughtBosses(dj(BRD))).toBe(27);
    expect(foughtBosses(zg())).toBe(10);
    // Every member of a group stands at one place of the map.
    const at = new Set(dj(BRD).layout.route.filter((n) => n.t === 'boss' && dj(BRD).draws![0].includes(n.ref!)).map((n) => `${n.x},${n.y},${n.f}`));
    expect(at.size).toBe(1);
  });

  it('keeps one of each group per key, the same for the same key, every one of them over the keys', () => {
    const d = dj(BRD);
    const kept = (key: number) => d.draws![0].filter((i) => !drawnOut(d, key).has(i));
    expect(kept(1)).toHaveLength(1);
    expect(kept(7)).toEqual(kept(7));
    const seen = new Set<number>();
    for (let k = 0; k < 200; k++) seen.add(kept(k)[0]);
    expect(seen.size).toBe(6);
    // A raid's key is its week: the same boss all week.
    expect(drawnOut(zg(), '2026-W48')).toEqual(drawnOut(zg(), '2026-W48'));
    expect(drawnOut(dj('dungeon:36'), 1).size).toBe(0);
  });

  it('weights a group’s boss by one run in its size in a run’s expected loot', () => {
    const d = dj(BRD);
    const gorosh = d.bosses.findIndex((b) => b.name === 'Gorosh the Dervish');
    expect(bossShare(d, gorosh)).toBeCloseTo(1 / 6, 9);
    expect(bossShare(d, 0)).toBe(1);
    const t = runTables(d);
    expect(t[d.packs.reduce((s, p) => s + p.mobs.length, 0) + gorosh].rolls).toBeCloseTo(1 / 6, 9);
  });

  it('leaves the bosses a run doesn’t draw off its map: one of the six, by the run’s seed', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }), level: 55, zone: 'zone:51' };
    const names = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]) {
      const g = new Game({ content: CONTENT, seed: 7, save });
      const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
      const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role))];
      const r = createRun(g, dj(BRD), seed, mates, false);
      const onMap = r.map.route.filter((n) => n.t === 'boss').map((n) => n.name!);
      const here = onMap.filter((n) => ring().includes(n));
      expect(here, `seed ${seed}`).toHaveLength(1);
      expect(onMap).toHaveLength(27);
      names.add(here[0]);
    }
    expect(names.size).toBeGreaterThan(3);
  });
});

describe('an authored route with a drawn group', () => {
  const look = { shape: 'humanoid' as const, color: '#aaaaaa', display: 1 };
  const boss = (entry: number, name: string): BossDef => ({ id: `npc:${entry}`, name, loot: `creature:${entry}`, look, level: 12 });
  const layout: DungeonLayout = {
    floors: [{ map: 11, name: 'Up' }],
    route: [{ x: 10, y: 10, f: 0, t: 'start' }, { x: 50, y: 50, f: 0, t: 'boss', ref: 0 }, { x: 60, y: 50, f: 0, t: 'boss', ref: 1 }, { x: 60, y: 50, f: 0, t: 'boss', ref: 2 }, { x: 80, y: 50, f: 0, t: 'boss', ref: 3, last: true }, { x: 90, y: 50, f: 0, t: 'chest' }],
    graveyard: { x: 5, y: 5, f: 0 },
  };
  const ctx = {
    bosses: [boss(7, 'Alpha'), boss(8, 'Ring A'), boss(9, 'Ring B'), boss(10, 'Omega')],
    layout,
    trash: [],
    trashF: [],
    regions: [[0, 0, 0, 200, 300, 0] as [number, number, number, number, number, number]],
    assist: 10,
    groups: [[8, 9]],
  };
  const entry: RouteEntry = {
    route: [
      { k: 'start', x: 10, y: 10, f: 0 },
      { k: 'boss', x: 120, y: 100, f: 0, entry: 8 },
      { k: 'boss', x: 150, y: 100, f: 0, entry: 7 },
      { k: 'boss', x: 170, y: 100, f: 0, entry: 10 },
      { k: 'chest', x: 180, y: 100, f: 0 },
    ],
    graveyard: layout.graveyard,
  };

  it('names the group’s first boss only; the import puts the others at its point, right after it', () => {
    const w = authoredWing('dungeon:1', entry, ctx);
    expect(w.bosses.map((b) => b.name)).toEqual(['Ring A', 'Ring B', 'Alpha', 'Omega']);
    const bosses = w.layout.route.filter((n) => n.t === 'boss');
    expect(bosses.map((n) => n.ref)).toEqual([0, 1, 2, 3]);
    expect(bosses[1]).toMatchObject({ x: bosses[0].x, y: bosses[0].y, f: bosses[0].f });
    // Naming the others too is a route that doesn't fit.
    expect(() => authoredWing('dungeon:1', { ...entry, route: [...entry.route.slice(0, 2), { k: 'boss', x: 125, y: 100, f: 0, entry: 9 }, ...entry.route.slice(2)] }, ctx)).toThrow(/doesn't fit/);
  });
});
