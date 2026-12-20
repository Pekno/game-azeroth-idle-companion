import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import viteConfig from '../../vite.config.ts';
import { BLOCK_IDS, BLOCKS, CLIMB_PACE, climbPace } from '../../tools/balance/blocks.ts';
import { makeCtx } from '../../tools/balance/lib.ts';
import { unitKeys } from '../../tools/balance/measures.ts';
import { DEFAULTS, OPTIONS } from '../../tools/balance/options.ts';
import { diffConfig, diffSnapshots, reviveSnapshot, significant, snapshotId, stats, type Metric, type Snapshot } from '../../tools/balance/report.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The local dashboard (tools/dashboard, `npm run dashboard`) and the balance report as data (tools/balance/report.ts):
 * the dashboard never reaches the game's build, and a comparison flags what moved beyond the seeds' noise. No sim runs
 * here.
 */

describe('the dashboard stays local', () => {
  it('the game build names only its own pages', () => {
    const input = viteConfig.build?.rollupOptions?.input;
    const pages = typeof input === 'string' ? [input] : Array.isArray(input) ? input : Object.values(input ?? {});
    expect(pages.sort()).toEqual(['index.html', 'prototype/index.html', 'workshop.html']);
  });

  it('no source module imports the tools', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    for (const f of files) expect(readFileSync(join('src', f), 'utf8'), f).not.toMatch(/(?:\bfrom\s*|\bimport\s*\(\s*)['"][^'"]*\btools\//);
  });
});

describe('the balance report’s registry (tools/balance)', () => {
  it('the blocks, in the report’s order, each shaped by known options', () => {
    expect(BLOCK_IDS).toEqual([
      'zone', 'zone-class', 'zone-race', 'zone-grouped', 'outing-length', 'gear', 'class-gear', 'combat', 'builds', 'meals', 'dungeons', 'rolls', 'guild',
      'guild-run', 'traits', 'calendar', 'dungeons-high', 'set', 'plateau', 'rep', 'rares', 'raid', 'bosses', 'routes', 'offline', 'zones', 'climb', 'climb-moments', 'offspec', 'professions', 'reputation', 'bags', 'pvp', 'honor', 'bg', 'bg-full',
    ]);
    const names = new Set(OPTIONS.map((o) => o.name));
    for (const b of BLOCKS) for (const f of b.flags) expect(names, `${b.id} --${f}`).toContain(f);
  });

  it('every measure a block needs is known, and its units are the same strings for the same args', () => {
    // Only the units are listed here, nothing is played: a worker gets a measure id and a key, both strings.
    const units = () => {
      const c = makeCtx(CONTENT, DEFAULTS);
      return BLOCKS.flatMap((b) => b.needs(c).map((id) => [b.id, id, unitKeys(c, id)] as const));
    };
    const a = units();
    expect(a.length).toBeGreaterThan(BLOCKS.length);
    for (const [block, id, keys] of a) {
      expect(keys.length, `${block}: ${id}`).toBeGreaterThan(0);
      for (const k of keys) expect(typeof k, `${id} ${k}`).toBe('string');
    }
    expect(units()).toEqual(a);
  });
});

const m = (value: number, more: Partial<Metric> = {}): Metric => ({ key: 'k', label: 'k', value, ...more });

describe('the report as data', () => {
  it('stats: the mean over the seeds and its spread, NaN left out', () => {
    expect(stats([1, 2, 3, NaN])).toEqual({ value: 2, sd: 1, n: 3, min: 1, max: 3 });
    expect(stats([5])).toEqual({ value: 5, sd: 0, n: 1, min: 5, max: 5 });
    expect(stats([NaN])).toEqual({ value: NaN, n: 0 });
  });

  it('a change with a spread on both sides counts beyond twice its standard error', () => {
    // se = sqrt(1/4 + 1/4) ≈ 0.71: a move of 1 is noise, 1.5 is not.
    expect(significant(m(10, { sd: 1, n: 4 }), m(11, { sd: 1, n: 4 }))).toBe(false);
    expect(significant(m(10, { sd: 1, n: 4 }), m(11.5, { sd: 1, n: 4 }))).toBe(true);
    // No spread at all (a gear score): any move counts.
    expect(significant(m(10, { sd: 0, n: 12 }), m(10.01, { sd: 0, n: 12 }))).toBe(true);
  });

  it('without a spread, a change counts past 5 %; a noisy metric never does', () => {
    expect(significant(m(100), m(104))).toBe(false);
    expect(significant(m(100), m(106))).toBe(true);
    expect(significant(m(0), m(1))).toBe(true);
    expect(significant(m(100, { noisy: true }), m(300, { noisy: true }))).toBe(false);
    expect(significant(m(NaN), m(1))).toBe(true);
    expect(significant(m(NaN), m(NaN))).toBe(false);
  });

  it("the climb's pace counts as a move; its band-by-band numbers over its few seeds are noisy (#54)", () => {
    for (const k of ['climb.simH', 'climb.simReached', 'climb.stuck', 'climb.halfwayLevel.sim', 'climb.bracket.31-40.zones']) expect(climbPace(k), k).toBe(true);
    for (const k of ['climb.bracket.31-40.questsH', 'climb.bracket.31-40.questXpShare', 'climb.questsLeft.alliance.41-50.quests', 'climb.dungeons.bracket.41-50.dungeonXpShare', 'climb.guild.tier-40.seeds', 'climb.bracket.31-40.sinks.repairs', 'climb.bracket.31-40.sim']) expect(climbPace(k), k).toBe(false);
    // Every pace key is one the climb block writes: a renamed metric would silently turn noisy.
    const src = readFileSync(join(process.cwd(), 'tools', 'balance', 'blocks.ts'), 'utf8');
    // (Twice: CLIMB_PACE's own list, and the metric call.)
    for (const k of CLIMB_PACE) expect(src.split(`'${k}'`).length - 1, k).toBeGreaterThanOrEqual(2);
  });

  it('diffSnapshots lines the metrics up by key, either side missing', () => {
    const snap = (metrics: Metric[]): Snapshot => ({
      schema: 1, kind: 'balance', id: 'x', args: {}, config: {}, contentHash: { base: '', world: '' },
      meta: { date: '', git: { sha: '', branch: '', dirty: false, changed: [], subject: '' }, version: '', node: '', jobs: 1, wallMs: 0, unitMs: {} },
      blocks: [{ id: 'zone', title: 'Zone', lines: [], series: [], ms: 0, metrics }],
    });
    const d = diffSnapshots(snap([m(10, { key: 'a' }), m(1, { key: 'gone' })]), snap([m(12, { key: 'a' }), m(3, { key: 'new' })]));
    expect(d.map((x) => [x.key, x.delta, x.significant])).toEqual([['a', 2, true], ['new', undefined, false], ['gone', undefined, false]]);
    expect(d[0].rel).toBeCloseTo(0.2);
    expect(d[0].block).toBe('zone');
  });

  it('reviveSnapshot turns the nulls JSON wrote for NaN back into NaN', () => {
    const s = JSON.parse(JSON.stringify({
      blocks: [{ id: 'raid', title: '', lines: [], ms: 0, metrics: [{ key: 'raid.half.clearWeek', label: '', value: NaN, sd: NaN, target: 3 }], series: [{ key: 's', label: '', x: [1, 2], y: [1, NaN] }] }],
    })) as Snapshot;
    reviveSnapshot(s);
    const [x] = s.blocks[0].metrics;
    expect([x.value, x.sd, x.target, 'min' in x]).toEqual([NaN, NaN, 3, false]);
    expect(s.blocks[0].series[0].y).toEqual([1, NaN]);
  });

  it('diffConfig names the leaves that changed, with their paths', () => {
    const a = { zone: { fight: { levelK: [[1, 1], [60, 3]] }, ms: 20 }, gone: 1 };
    const b = { zone: { fight: { levelK: [[1, 1], [60, 3.5]] }, ms: 20 }, added: true };
    expect(diffConfig(a, b)).toEqual([
      { path: 'zone.fight.levelK.1.1', a: 3, b: 3.5 },
      { path: 'gone', a: 1, b: undefined },
      { path: 'added', a: undefined, b: true },
    ]);
  });

  it('a snapshot id sorts by date and names its commit', () => {
    expect(snapshotId(new Date(2026, 9, 27, 9, 5, 3), '7b25744abcdef')).toBe('20261027-090503-7b25744');
    expect(snapshotId(new Date(2026, 9, 27, 9, 5, 3), '')).toBe('20261027-090503-nogit');
  });
});
