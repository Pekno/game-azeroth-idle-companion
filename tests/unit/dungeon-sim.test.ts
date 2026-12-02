import { describe, expect, it } from 'vitest';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { extraSeats } from '../../src/sim/queue.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun } from '../../src/sim/run.ts';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BLOCKS, collector } from '../../tools/balance/blocks.ts';
import { dungeonGroup, makeCtx } from '../../tools/balance/lib.ts';
import { resolveMeasure } from '../../tools/balance/measures.ts';
import type { Snapshot } from '../../tools/balance/report.ts';
import { addHistory, fromRoutesBlock, HISTORY_MAX, historyOf, mainRoutesFile, mainRun, scoresOf } from '../../tools/dungeon-routes/history.ts';
import { simLevel, simulateInstance, type SimResult } from '../../tools/dungeon-routes/simulate.ts';
import { CONTENT, dj, saveWith } from './helpers/content.ts';

/*
 * The workshop's « Simulate » (tools/dungeon-routes/simulate.ts): an instance's route played headless, how the runs end and what
 * each stop costs; and the dungeons' optional bosses (CONFIG.dungeon.optional, issue #189), which a group walks past after
 * optionalTries wipes instead of giving up; a raid stopped for the week counted as given up; the balance report's routes block
 * read back as the workshop reads main's run, and the runs the workshop keeps (tools/dungeon-routes/history.ts).
 */

const MIN = 60_000;

describe('the route simulation', () => {
  it('plays the runs to their end and counts each stop of the route, in route order', () => {
    const d = CONTENT.dungeons.find((x) => x.id === 'dungeon:389')!;
    const r = simulateInstance(CONTENT, d.id, { runs: 2 });
    expect(r.level).toBe(simLevel(d));
    expect(r.done + r.gaveUp + r.kicked + r.unfinished).toBe(2);
    expect(r.stops.length).toBe(d.layout.route.filter((n) => n.t === 'pack' || n.t === 'boss').length);
    expect(r.stops.map((s) => s.i)).toEqual([...r.stops.map((s) => s.i)].sort((a, b) => a - b));
    // A cleared run fights every stop at least once, a fight lasts.
    if (r.done === 2) for (const s of r.stops) expect(s.fights).toBeGreaterThanOrEqual(2);
    expect(r.stops.every((s) => s.fightS > 0 || s.fights === 0)).toBe(true);
    expect(r.stops.find((s) => s.t === 'pack')!.name).toMatch(/ × \d+$/);
  });

  it('plays the level it is given, and refuses an instance the world lacks', () => {
    expect(simulateInstance(CONTENT, 'dungeon:389', { runs: 1, level: 18 }).level).toBe(18);
    expect(() => simulateInstance(CONTENT, 'dungeon:1', { runs: 1 })).toThrow(/no such dungeon/);
  });

  it('seats ten for Upper Blackrock Spire (3 tanks, 3 healers, 4 damage dealers) and five for a five-man dungeon', () => {
    const g = new Game({ seed: 1, content: CONTENT, save: saveWith({ level: 59 }) });
    const ubrs = dj('dungeon:229:2');
    const { mates, others } = dungeonGroup(g, ubrs, 59);
    expect(mates).toHaveLength(5);
    expect(others).toHaveLength(5);
    expect(others.map((m) => m.role)).toEqual(extraSeats(ubrs));
    const roles = [...mates, ...others].map((m) => m.role);
    const count = (r: string): number => roles.filter((x) => x === r).length;
    expect([count('tank'), count('heal'), count('dps')]).toEqual([3, 3, 4]);
    expect(dungeonGroup(g, dj('dungeon:36'), 20).others).toEqual([]);
  });

});

describe('a dungeon’s optional bosses', () => {
  it('are bosses of the world’s dungeons: Lord Hel’nurath, Kormok and Lord Valthalak', () => {
    const owner = new Map<string, string>();
    for (const d of CONTENT.dungeons) for (const b of d.bosses) owner.set(b.id, d.id);
    expect(CONFIG.dungeon.optional.map((id) => owner.get(id))).toEqual(['dungeon:429:2', 'dungeon:289', 'dungeon:229:2']);
  });

  /** Dire Maul West at 60 on `bossId`'s node: the route before it cleared, the group there, its fight under way. */
  const atBoss = (bossId: string) => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
    const mates = [meMate(g, g.hero.role), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
    for (const m of mates) if (!m.me) Object.assign(m, { traits: [], level: 60 });
    g.run = createRun(g, CONTENT.dungeons.find((x) => x.id === 'dungeon:429:2')!, 41, mates, false);
    g.mode = 'dungeon';
    const r = g.run;
    r.incidents = [];
    const i = r.map.route.findIndex((n) => n.t === 'boss' && (n.def as BossDef).id === bossId);
    for (let k = 0; k < i; k++) r.map.route[k].cleared = true;
    Object.assign(r, { i, x: r.map.route[i].x, y: r.map.route[i].y, f: r.map.route[i].f, arrived: r.mates.length, mode: 'wait', t: 1e9 });
    for (let t = 0; t < MIN && (r.mode as string) !== 'fight'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('fight');
    return { g, r, node: r.map.route[i] };
  };
  /** A wipe of the fight under way, then the time for the group to rest and try again, move on or give up. */
  const wipeIt = (g: Game, r: NonNullable<Game['run']>): void => {
    const f = r.fight!;
    (f.combat as { over: unknown }).over = 'wipe';
    g.step();
    for (let t = 0; t < 20 * MIN && ((r.mode as string) !== 'fight' || r.fight === f) && (r.mode as string) !== 'move' && r.summary === null; t += CONFIG.tickMs) g.step();
  };

  it('a group walks past one after optionalTries wipes, still up, and never gives up on it', () => {
    const { g, r, node } = atBoss('npc:14506');
    for (let k = 1; k < CONFIG.dungeon.optionalTries; k++) {
      wipeIt(g, r);
      expect(node.cleared).toBeFalsy();
    }
    wipeIt(g, r);
    expect(r.summary).toBeNull();
    expect(node.cleared).toBe(true);
    const at = r.i;
    for (let t = 0; t < 5 * MIN && r.i === at && r.summary === null; t += CONFIG.tickMs) g.step();
    expect(r.i).toBeGreaterThan(at);
  }, 30_000);

  it('a boss that is not optional still makes the group give up after the tries', () => {
    const first = CONTENT.dungeons.find((x) => x.id === 'dungeon:429:2')!.bosses.find((b) => !CONFIG.dungeon.optional.includes(b.id))!;
    const { g, r } = atBoss(first.id);
    for (let k = 0; k < CONFIG.dungeon.tries && r.summary === null; k++) wipeIt(g, r);
    expect(r.summary).toBe('gaveUp');
  }, 30_000);
});

describe('a raid’s route simulated', () => {
  it('counts a raid stopped for the week (CONFIG.raid.tries wipes on a boss) as given up there, not cleared', () => {
    // A cleared raid fought every boss of its route; one that stopped gave up on a stop.
    for (const id of ['raid:249', 'raid:531']) {
      const r = simulateInstance(CONTENT, id, { runs: 1 });
      expect(r.done + r.gaveUp + r.kicked + r.unfinished).toBe(1);
      // A boss of an encounter fought together (Kri and Vem, the Twin Emperors) is pulled by the encounter's first: its own stop has no fight.
      const together = new Set(CONFIG.raid.encounters.filter((e) => e.bosses.length > 1).flatMap((e) => e.bosses.slice(1)).map((id) => CONTENT.creatures[id]?.name));
      const bosses = r.stops.filter((s) => s.t === 'boss' && !together.has(s.name));
      if (r.done) expect(bosses.every((s) => s.fights > 0)).toBe(true);
      else expect(r.stops.reduce((a, s) => a + s.gaveUp, 0)).toBe(r.gaveUp);
      if (bosses.some((s) => s.fights === 0)) expect(r.done).toBe(0);
    }
  }, 60_000);
});

describe('the routes balance block and the workshop’s runs kept', () => {
  /** The block rendered over runs made up for every dungeon (one run each): `make` gives a dungeon's. */
  const render = (make: (id: string, name: string) => SimResult) => {
    const c = makeCtx(CONTENT, { routes: '1', routeRaidRuns: '0' });
    const keys = resolveMeasure(c, 'routes').keys;
    expect(keys.length).toBe(CONTENT.dungeons.length);
    const raws = keys.map((k) => {
      const d = CONTENT.dungeons.find((x) => x.id === k.slice(0, k.lastIndexOf('|')))!;
      return make(d.id, d.name);
    });
    const col = collector();
    BLOCKS.find((b) => b.id === 'routes')!.render(c, { routes: raws }, col.out);
    return { schema: 1, kind: 'balance', id: 'x', meta: { date: '2026-11-24T12:00:00.000Z', git: { sha: 'abc', branch: 'main', dirty: false, changed: [], subject: '' }, version: '168', node: '', jobs: 1, wallMs: 0, unitMs: {} }, args: {}, config: {}, contentHash: { base: '', world: '' }, blocks: [{ id: 'routes', title: '', lines: col.lines, metrics: col.metrics, series: [], ms: 0 }] } as unknown as Snapshot;
  };
  const run = (id: string, name: string): SimResult => ({
    id, name, level: 54, runs: 1, done: 0, gaveUp: 1, kicked: 0, unfinished: 0, wipes: 4, minutes: 30,
    stops: [
      { i: 3, t: 'pack', name: 'Anvilrage Footman × 6', size: 6, f: 1, x: 0.25, y: 0.5, fights: 2, wipes: 1, gaveUp: 0, fightS: 60 },
      { i: 7, t: 'boss', name: 'General Angerforge', size: 1, f: 2, x: 0.75, y: 0.125, fights: 3, wipes: 3, gaveUp: 1, fightS: 90 },
      { i: 9, t: 'pack', name: 'Quiet × 2', size: 2, f: 2, x: 0.5, y: 0.5, fights: 1, wipes: 0, gaveUp: 0, fightS: 30 },
    ],
  });

  it('keeps per dungeon the runs cleared, the wipes and the stops where a group wiped, which the workshop reads back', () => {
    const snap = render(run);
    const back = fromRoutesBlock(snap, 'dungeon:230')!;
    const d = CONTENT.dungeons.find((x) => x.id === 'dungeon:230')!;
    expect(back).toMatchObject({ id: d.id, name: d.name, level: 54, runs: 1, done: 0, gaveUp: 1, kicked: 0, wipes: 4, minutes: 30 });
    // Only the stops with a wipe, their place on the map kept.
    expect(back.stops).toEqual([
      { i: 3, t: 'pack', name: 'Anvilrage Footman × 6', size: 0, f: 1, x: 0.25, y: 0.5, fights: 0, wipes: 1, gaveUp: 0, fightS: 60 },
      { i: 7, t: 'boss', name: 'General Angerforge', size: 0, f: 2, x: 0.75, y: 0.125, fights: 0, wipes: 3, gaveUp: 1, fightS: 90 },
    ]);
    expect(fromRoutesBlock(snap, 'raid:409')).toBeNull();
  });

  it('plays each raid again with the skilled guild (mastery 80), under new keys that the old reads ignore', () => {
    const c = makeCtx(CONTENT, { routes: '0', routeRaidRuns: '1' });
    const keys = resolveMeasure(c, 'routes').keys;
    const raid = CONTENT.raids[0];
    expect(keys).toEqual([...CONTENT.raids.map((r) => `${r.id}|1`), ...CONTENT.raids.map((r) => `${r.id}@80|1`)]);
    const raws = keys.map((k) => ({ ...run(k.slice(0, k.indexOf('|')).replace('@80', ''), raid.name), ...(k.includes('@80') ? { mastery: 80, done: 1, gaveUp: 0 } : {}) }));
    const col = collector();
    BLOCKS.find((b) => b.id === 'routes')!.render(c, { routes: raws }, col.out);
    const keysOut = col.metrics.map((m) => m.key);
    expect(keysOut).toContain(`routes.${raid.id}.cleared`);
    expect(keysOut).toContain(`routes.${raid.id}.clearedSkilled`);
    expect(col.metrics.find((m) => m.key === `routes.${raid.id}.cleared`)!.value).toBe(0);
    expect(col.metrics.find((m) => m.key === `routes.${raid.id}.clearedSkilled`)!.value).toBe(1);
    // (The workshop's reader still sees the average guild's run only.)
    expect(keysOut.filter((k) => /^routes\.(.+)\.cleared$/.test(k)).length).toBe(CONTENT.raids.length);
  });

  it('finds main’s newest routes run, and keeps the newest runs of an instance first, HISTORY_MAX at most', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-sims-'));
    try {
      expect(mainRun(dir, 'dungeon:230')).toBeNull();
      writeFileSync(join(dir, 'main-v167-routes.json'), JSON.stringify({ ...render(run), meta: { ...render(run).meta, version: '167' } }));
      writeFileSync(join(dir, 'main-v168-routes.json'), JSON.stringify(render(run)));
      writeFileSync(join(dir, 'main-v169-climb.json'), '{}');
      expect(mainRoutesFile(dir)).toBe(join(dir, 'main-v168-routes.json'));
      expect(mainRun(dir, 'dungeon:230')).toMatchObject({ version: '0.168.0', sha: 'abc', result: { gaveUp: 1 } });
      // A semver-named file of a later version wins over the legacy-named ones (0.168.1 is past 0.168.0, 0.1000.0 past 0.999.0).
      writeFileSync(join(dir, 'main-v0.168.1-routes.json'), JSON.stringify(render(run)));
      expect(mainRoutesFile(dir)).toBe(join(dir, 'main-v0.168.1-routes.json'));
      rmSync(join(dir, 'main-v0.168.1-routes.json'));
      // Two commits of one version: the one measured last wins, and a later version wins over both.
      const older = join(dir, 'main-v0.168.1@aaaaaaaaaa-routes.json');
      const newer = join(dir, 'main-v0.168.1@bbbbbbbbbb-routes.json');
      writeFileSync(older, JSON.stringify(render(run)));
      writeFileSync(newer, JSON.stringify(render(run)));
      utimesSync(older, new Date('2026-11-30T10:00:00Z'), new Date('2026-11-30T10:00:00Z'));
      utimesSync(newer, new Date('2026-11-30T11:00:00Z'), new Date('2026-11-30T11:00:00Z'));
      expect(mainRoutesFile(dir)).toBe(newer);
      utimesSync(older, new Date('2026-11-30T12:00:00Z'), new Date('2026-11-30T12:00:00Z'));
      expect(mainRoutesFile(dir)).toBe(older);
      rmSync(older);
      rmSync(newer);

      const file = join(dir, 'sims', 'sims.json');
      expect(historyOf(file, 'dungeon:230')).toEqual([]);
      for (let k = 0; k < HISTORY_MAX + 2; k++) addHistory(file, { at: `2026-11-24T12:${String(k).padStart(2, '0')}:00.000Z`, edited: k % 2 === 1, result: run('dungeon:230', 'Blackrock Depths') });
      addHistory(file, { at: '2026-11-24T13:00:00.000Z', edited: false, result: run('dungeon:36', 'The Deadmines') });
      const h = historyOf(file, 'dungeon:230');
      expect(h.length).toBe(HISTORY_MAX);
      expect(h[0].at).toBe(`2026-11-24T12:${String(HISTORY_MAX + 1).padStart(2, '0')}:00.000Z`);
      expect(historyOf(file, 'dungeon:36').length).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scores every instance from its newest result: a workshop run newer than main’s, else main’s routes run', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-scores-'));
    try {
      const file = join(dir, 'sims', 'sims.json');
      expect(scoresOf(file, dir)).toEqual({});
      // Main's run (2026-11-24T12:00): every dungeon given up once, 4 wipes.
      writeFileSync(join(dir, 'main-v168-routes.json'), JSON.stringify(render(run)));
      const main = scoresOf(file, dir);
      expect(Object.keys(main).length).toBe(CONTENT.dungeons.length);
      expect(main['dungeon:230']).toEqual({ source: 'main', at: '2026-11-24T12:00:00.000Z', edited: false, version: '0.168.0', done: 0, runs: 1, wipes: 4 });
      // A workshop run after it takes its place; one before it doesn't.
      addHistory(file, { at: '2026-11-24T13:00:00.000Z', edited: true, result: { ...run('dungeon:230', 'Blackrock Depths'), runs: 20, done: 17, wipes: 0.8 } });
      addHistory(file, { at: '2026-11-24T11:00:00.000Z', edited: false, result: { ...run('dungeon:36', 'The Deadmines'), runs: 20, done: 20 } });
      const s = scoresOf(file, dir);
      expect(s['dungeon:230']).toEqual({ source: 'sim', at: '2026-11-24T13:00:00.000Z', edited: true, done: 17, runs: 20, wipes: 0.8 });
      expect(s['dungeon:36'].source).toBe('main');
      // An instance main lacks is scored by its workshop run alone.
      addHistory(file, { at: '2026-11-24T10:00:00.000Z', edited: false, result: { ...run('raid:409', 'Molten Core'), runs: 5, done: 0 } });
      expect(scoresOf(file, dir)['raid:409']).toMatchObject({ source: 'sim', done: 0, runs: 5 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
