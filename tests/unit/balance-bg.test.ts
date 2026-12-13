import { describe, expect, it } from 'vitest';
import { BLOCKS, collector, slug } from '../../tools/balance/blocks.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { BG_SWAP_LEVELS, dungeonSeed, BG_SWAP_SIZES, WSG_ID, WSG_LEVELS, WSG_LIGHT_LEVELS, WSG_MASTERIES, bgAgg, bgSeed, bgSwapSeed, makeCtx } from '../../tools/balance/lib.ts';
import type { BgMatchRaw } from '../../tools/balance/lib.ts';
import type { Raws } from '../../tools/balance/measures.ts';
import { DEFAULTS } from '../../tools/balance/options.ts';
import { HEAVY_BLOCKS } from '../../tools/workflow/scope.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The balance report's battleground blocks (tools/balance/lib.ts bgSeed, blocks.ts `bg` and `bg-full`, issue #240): one seed of a hero's match
 * returns every metric the report names, finite; the light block renders them by bracket and class and the side-swap check; the full one is heavy.
 */

const c = makeCtx(CONTENT, DEFAULTS);

describe('the bg block', () => {
  it('plays one seed of one match and returns every metric, finite', () => {
    const seed = bgSeed(c, 25, 'Mage', 1, 1);
    expect(seed.matches).toHaveLength(1);
    const r = bgAgg([seed]);
    for (const [k, v] of Object.entries(r)) for (const x of Array.isArray(v) ? v : [v]) expect(Number.isFinite(x), `${k}`).toBe(true);
    expect(r.lengthMin).toBeGreaterThan(2);
    expect(r.cpuMs[0]).toBeGreaterThan(0);
    expect(r.roadCpuMs[0]).toBeGreaterThan(0);
    expect(r.fightShare[0]).toBeGreaterThanOrEqual(0);
    expect(r.fightShare[0]).toBeLessThanOrEqual(1);
  }, 120_000);

  it('renders its metrics by bracket and class and the side-swap shares', () => {
    const block = BLOCKS.find((b) => b.id === 'bg')!;
    const seed = bgSeed(c, 25, 'Mage', 1, 1);
    const swap = bgSwapSeed(c, 3, 25, 1);
    const dj = dungeonSeed(c, { level: 60, doll: 'green' }, 'fair', { minutes: 10, recruit: false, guild: false, setup: 'bgGuild', guildKind: 'jcj', each: 'keepOnline' }, 1);
    const raws: Raws = {};
    for (const id of block.needs(c)) raws[id] = id.startsWith('bgswap:') ? [swap] : id.startsWith('bgdj:') ? [dj] : [seed];
    const col = collector();
    block.render(c, raws, col.out);
    const keys = col.metrics.map((m) => m.key);
    for (const level of [25, 60]) for (const cls of ['Druide', 'Prêtre', 'Mage']) {
      for (const m of ['win', 'lengthMin', 'lengthMin.p10', 'lengthMin.p90', 'honorH', 'deaths', 'kills', 'fightShare', 'margin', 'cpuMs']) expect(keys).toContain(`bg.${level}.${slug(cls)}.${m}`);
    }
    for (const z of BG_SWAP_SIZES) for (const l of BG_SWAP_LEVELS) expect(keys).toContain(`bg.swap.${z}v${z}@${l}`);
    expect(keys).toContain('bg.roadCpuMs');
    expect(keys).toContain('bg.stalemates');
    for (const m of col.metrics) expect(Number.isFinite(m.value), m.key).toBe(true);
  }, 120_000);

  it('plays Warsong Gulch with the flags counted and the Maîtrise set', () => {
    const seed = bgSeed(c, 15, 'Mage', 1, 1, WSG_ID, 80);
    expect(seed.matches).toHaveLength(1);
    const r = bgAgg([seed]);
    for (const [k, v] of Object.entries(r)) for (const x of Array.isArray(v) ? v : [v]) expect(Number.isFinite(x), `${k}`).toBe(true);
    expect(r.captures[0]).toBeGreaterThanOrEqual(0);
    expect(r.captureHonorH[0]).toBeGreaterThanOrEqual(0);
  }, 300_000);

  it('reads the guild\'s Renommée a match at Warsong', () => {
    const seed = bgSeed(c, 60, c.content.hero.defaultClass, 1, 1, WSG_ID, undefined, 'jcj');
    expect(Number.isFinite(seed.renownH)).toBe(true);
    expect(seed.renownH).toBeGreaterThanOrEqual(0);
    for (const m of seed.matches) expect(m.renown).toBeGreaterThanOrEqual(0);
  }, 600_000);

  it('plays a bg guild\'s dungeons as a guild group', () => {
    const run = dungeonSeed(c, { level: 60, doll: 'green' }, 'fair', { minutes: 40, recruit: false, guild: false, setup: 'bgGuild', guildKind: 'jcj', each: 'keepOnline' }, 1);
    expect(run.roster.members).toBe(20);
    expect(run.guildIn.length).toBeGreaterThan(0);
    expect(run.guildIn[0]).toBeGreaterThanOrEqual(CONFIG.guild.renown.dungeonSeats - 1);
    expect(run.renown).toBeGreaterThanOrEqual(0);
  }, 600_000);

  it('aggregates hand-made Warsong matches', () => {
    const m = (o: Partial<BgMatchRaw>): BgMatchRaw => ({ won: false, lengthMin: 10, margin: 0, deaths: 0, kills: 0, fightShare: 0, stalemates: 0, captures: 0, returns: 0, capped: false, draw: false, renown: 0, cpuMs: 1, ...o });
    const r = bgAgg([{ hours: 3, matches: [m({ lengthMin: 20, captures: 3, returns: 2, won: true, renown: 10 }), m({ lengthMin: 40 }), m({ lengthMin: 120, capped: true, draw: true }), m({ lengthMin: 70 })], honorH: 1, captureHonorH: 0.5, marksH: 1, repH: 1, renownH: 2, roadCpuMs: 1 }]);
    expect(r.lengthOver30).toBe(0.75);
    expect(r.lengthOver60).toBe(0.5);
    expect(r.capped).toBe(0.25);
    expect(r.draw).toBe(0.25);
    expect(r.captures).toEqual([3, 0, 0, 0]);
    expect(r.captureHonorH).toEqual([0.5]);
    expect(r.renownH).toEqual([2]);
    expect(r.hours).toEqual([3]);
    expect(r.renownPaid).toBe(0.25);
  });

  it('names Warsong\'s needs and metric ids, and leaves Arathi\'s alone', () => {
    const light = BLOCKS.find((b) => b.id === 'bg')!;
    const full = BLOCKS.find((b) => b.id === 'bg-full')!;
    const dc = c.content.hero.defaultClass;
    const needs = light.needs(c);
    for (const l of WSG_LIGHT_LEVELS) expect(needs).toContain(`wsg:${l}:Mage:1`);
    for (const mm of WSG_MASTERIES) expect(needs).toContain(`wsg:60:${dc}:1:m${mm}`);
    expect(needs).toContain('bg:25:Mage:1');
    // Arathi's own rows (6) and the three guild rows (JcE, hybrid, JcJ), `bg:60:<class>:<matches>:<kind>`.
    expect(needs.filter((x) => x.startsWith('bg:') && x.split(':').length === 4)).toHaveLength(6);
    expect(needs.filter((x) => x.startsWith('bg:') && x.split(':').length === 5)).toHaveLength(3);
    for (const k of ['jce', 'hybrid', 'jcj']) expect(needs).toContain(`wsg:60:${dc}:3:${k}`);
    expect(full.needs(c).filter((x) => x.startsWith('wsg:') && !x.includes(':m'))).toHaveLength(WSG_LEVELS.length * 9);
    const seed = bgSeed(c, 15, 'Mage', 1, 1, WSG_ID);
    const dj = dungeonSeed(c, { level: 60, doll: 'green' }, 'fair', { minutes: 20, recruit: false, guild: false, setup: 'bgGuild', guildKind: 'hybrid', each: 'keepOnline' }, 1);
    for (const k of ['jce', 'hybrid', 'jcj']) expect(needs).toContain(`bgdj:60:${k}`);
    const raws: Raws = {};
    for (const id of needs) raws[id] = id.startsWith('bgswap:') ? [bgSwapSeed(c, 3, 25, 1)] : id.startsWith('bgdj:') ? [dj] : [seed];
    const col = collector();
    light.render(c, raws, col.out);
    const keys = col.metrics.map((m) => m.key);
    for (const m of ['win', 'lengthMin', 'lengthMin.p90', 'over30', 'over60', 'capped', 'captures', 'returns', 'stalemates', 'honorH', 'captureHonorH', 'marksH', 'repH', 'cpuMs']) {
      expect(keys).toContain(`bg.wsg.15.${slug('Mage')}.${m}`);
      expect(keys).toContain(`bg.wsg.60.${slug(dc)}.m20.${m}`);
    }
    expect(keys).toContain('bg.25.mage.win');
    for (const k of ['jce', 'hybrid', 'jcj']) {
      expect(keys).toContain(`bg.guild.${k}.renownH`);
      for (const m of ['win', 'repH', 'renownH']) expect(keys).toContain(`bg.wsg.guild.${k}.${m}`);
      for (const m of ['renownH', 'runsH', 'guildIn', 'gaveUp']) expect(keys).toContain(`bg.dungeon.guild.${k}.${m}`);
    }
    for (const m of col.metrics) expect(Number.isFinite(m.value), m.key).toBe(true);
  }, 600_000);

  it('keeps the full block heavy and the light one out of it', () => {
    expect(HEAVY_BLOCKS).toContain('bg-full');
    expect(HEAVY_BLOCKS).not.toContain('bg');
    expect(BLOCKS.map((b) => b.id)).toEqual(expect.arrayContaining(['bg', 'bg-full']));
  });
});
