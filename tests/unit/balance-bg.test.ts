import { describe, expect, it } from 'vitest';
import { BLOCKS, collector, slug } from '../../tools/balance/blocks.ts';
import { BG_SWAP_LEVELS, BG_SWAP_SIZES, bgAgg, bgSeed, bgSwapSeed, makeCtx } from '../../tools/balance/lib.ts';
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
    const raws: Raws = {};
    for (const id of block.needs(c)) raws[id] = id.startsWith('bgswap:') ? [swap] : [seed];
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

  it('keeps the full block heavy and the light one out of it', () => {
    expect(HEAVY_BLOCKS).toContain('bg-full');
    expect(HEAVY_BLOCKS).not.toContain('bg');
    expect(BLOCKS.map((b) => b.id)).toEqual(expect.arrayContaining(['bg', 'bg-full']));
  });
});
