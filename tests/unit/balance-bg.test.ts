import { describe, expect, it } from 'vitest';
import { resolveMeasure } from '../../tools/balance/measures.ts';
import { BLOCKS, collector, slug } from '../../tools/balance/blocks.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { AV_BOSS_SEATS, AV_GUILD_KINDS, avSeed, BG_SWAP_LEVELS, dungeonSeed, BG_SWAP_SIZES, WSG_ID, WSG_LEVELS, WSG_LIGHT_LEVELS, WSG_MASTERIES, bgAgg, bgSeed, bgSwapSeed, makeCtx } from '../../tools/balance/lib.ts';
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

  it('seats the guild on the hero\'s team, and a guildless seed none', () => {
    const cls = c.content.hero.defaultClass;
    const withGuild = bgSeed(c, 60, cls, 1, 1, undefined, undefined, 'jcj');
    expect(withGuild.matches[0].guildIn).toBeGreaterThan(0);
    expect(bgSeed(c, 60, cls, 1, 1).matches[0].guildIn).toBe(0);
  }, 600_000);

  it('accepts a guild kind on the Alterac Valley measure and refuses another', () => {
    const cls = c.content.hero.defaultClass;
    expect(resolveMeasure(c, `av:${cls}:1:alliance:jcj`).keys.length).toBeGreaterThan(0);
    expect(() => resolveMeasure(c, `av:${cls}:1:alliance:nope`)).toThrow(/unknown Alterac Valley unit/);
  });

  it('plays a bg guild\'s dungeons as a guild group', () => {
    const run = dungeonSeed(c, { level: 60, doll: 'green' }, 'fair', { minutes: 40, recruit: false, guild: false, setup: 'bgGuild', guildKind: 'jcj', each: 'keepOnline' }, 1);
    expect(run.roster.members).toBe(20);
    expect(run.guildIn.length).toBeGreaterThan(0);
    expect(run.guildIn[0]).toBeGreaterThanOrEqual(CONFIG.guild.renown.dungeonSeats - 1);
    expect(run.renown).toBeGreaterThanOrEqual(0);
  }, 600_000);

  it('aggregates the Alterac Valley rows: the Horde wins, the longest match, the marshals and the wipes', () => {
    const m = (o: Partial<BgMatchRaw>): BgMatchRaw => ({ won: false, lengthMin: 10, margin: 0, deaths: 0, guildIn: 0, kills: 0, fightShare: 0, stalemates: 0, captures: 0, returns: 0, capped: false, draw: false, renown: 0, cpuMs: 600, hordeWon: false, marshals: 0, wipes: 0, cut: false, ...o });
    const r = bgAgg([{ hours: 3, matches: [m({ lengthMin: 80, hordeWon: true, marshals: 3, wipes: 2 }), m({ lengthMin: 200, marshals: 1 })], honorH: 1, captureHonorH: 0, marksH: 1, repH: 1, renownH: 0, roadCpuMs: 1 }]);
    expect(r.hordeWin).toBe(0.5);
    expect(r.lengthMax).toBe(200);
    expect(r.marshals).toEqual([3, 1]);
    expect(r.wipes).toEqual([2, 0]);
    expect(r.cpuPerSec[0]).toBeCloseTo(600 / 4800);
  });

  it('renders the Alterac Valley rows of the light block, and the seat limits of the full one', () => {
    const cls = c.content.hero.defaultClass;
    const seed = bgSeed(c, 60, cls, 1, 1);
    const fake = { ...seed, matches: seed.matches.length ? seed.matches : [], marksH: 1 };
    const light = BLOCKS.find((b) => b.id === 'bg')!;
    expect(light.needs(c)).toEqual(expect.arrayContaining([`av:${cls}:1:alliance`, `av:${cls}:1:horde`]));
    const full = BLOCKS.find((b) => b.id === 'bg-full')!;
    for (const k of AV_BOSS_SEATS) for (const side of ['alliance', 'horde']) expect(full.needs(c)).toContain(`av:${cls}:1:${side}:seats${k}`);
    expect(HEAVY_BLOCKS).toContain('bg-full');
    for (const k of AV_GUILD_KINDS) for (const side of ['alliance', 'horde']) {
      expect(full.needs(c)).toContain(`av:${cls}:1:${side}:${k}`);
      expect(light.needs(c)).not.toContain(`av:${cls}:1:${side}:${k}`);
    }
    const raws: Raws = {};
    for (const id of full.needs(c)) raws[id] = [fake];
    const col = collector();
    full.render(c, raws, col.out);
    const keys = col.metrics.map((m) => m.key);
    for (const k of AV_BOSS_SEATS) for (const side of ['alliance', 'horde']) for (const m of ['win', 'cut', 'hordeWin', 'lengthMax', 'marshals', 'wipes', 'cpuPerSec', 'nightCpuS']) expect(keys).toContain(`bg.av.${side}.seats${k}.${m}`);
    for (const k of AV_GUILD_KINDS) {
      expect(keys).toContain(`bg.av.guild.${k}.renownH`);
      for (const side of ['alliance', 'horde']) for (const m of ['win', 'cut', 'lengthMin', 'renownH', 'renownPaid', 'guildIn', 'repH', 'marksH']) expect(keys).toContain(`bg.av.guild.${k}.${side}.${m}`);
    }
  }, 120_000);

  it('plays Alterac Valley as the Horde with the seat limit set for the seed and put back', () => {
    const cls = c.content.hero.defaultClass;
    const old = CONFIG.bg.av.bossSeats;
    const seed = avSeed(c, cls, 1, 2, { horde: true, bossSeats: 20, capH: 1 });
    expect(CONFIG.bg.av.bossSeats).toBe(old);
    // A match still going at the cap (no general down, Classic's rule: #537) is reported as cut, with no win and no length. (Capped at an hour, on seed 2: seed 1's ends inside the hour since the resist talents came with the world's re-import after #579.)
    expect(seed.matches).toHaveLength(1);
    expect(seed.matches[0]!.cut).toBe(true);
    expect(seed.hours).toBeGreaterThanOrEqual(1);
    const r = bgAgg([seed]);
    expect(r.cut).toBe(1);
    expect(r.matches).toBe(0);
    expect(r.cutMin[0]).toBeGreaterThan(50);
    expect(r.win).toBe(0);
    expect(r.cpuPerSec).toEqual([]);
    expect(r.honorH[0]).toBeGreaterThan(0);
  }, 900_000);

  it('plays an Alterac Valley match to its end when the cap leaves room, and cuts it at a low cap', () => {
    const cls = c.content.hero.defaultClass;
    const cutAt = avSeed(c, cls, 1, 2, { horde: true, bossSeats: 20, capH: 0.1 });
    expect(cutAt.matches).toHaveLength(1);
    expect(cutAt.matches[0]!.cut).toBe(true);
    expect(cutAt.hours).toBeCloseTo(0.1, 1);
    const done = avSeed(c, cls, 1, 2, { horde: true, bossSeats: 20 });
    expect(done.matches).toHaveLength(1);
    expect(done.matches[0]!.cut).toBe(false);
    const r = bgAgg([done]);
    expect(r.cut).toBe(0);
    expect(r.lengthMin).toBeGreaterThan(5);
    expect(r.cpuPerSec[0]).toBeGreaterThan(0);
    for (const [k, v] of Object.entries(r)) for (const x of Array.isArray(v) ? v : [v]) expect(Number.isFinite(x), `${k}`).toBe(true);
  }, 900_000);

  it('counts a match cut at the cap apart: not a win, a loss or a length', () => {
    const m = (o: Partial<BgMatchRaw>): BgMatchRaw => ({ won: false, lengthMin: 10, margin: 0, deaths: 0, guildIn: 0, kills: 0, fightShare: 0, stalemates: 0, captures: 0, returns: 0, capped: false, draw: false, renown: 0, cpuMs: 600, hordeWon: false, marshals: 0, wipes: 0, cut: false, ...o });
    const r = bgAgg([{ hours: 6, matches: [m({ won: true, hordeWon: true, lengthMin: 40 }), m({ lengthMin: 360, cut: true })], honorH: 1, captureHonorH: 0, marksH: 1, repH: 1, renownH: 0, roadCpuMs: 1 }]);
    expect(r.matches).toBe(1);
    expect(r.cut).toBe(1);
    expect(r.cutMin).toEqual([360]);
    expect(r.win).toBe(1);
    expect(r.hordeWin).toBe(1);
    expect(r.lengthMin).toBe(40);
    expect(r.lengthMax).toBe(40);
    expect(r.deaths).toHaveLength(1);
  });

  it('aggregates hand-made Warsong matches', () => {
    const m = (o: Partial<BgMatchRaw>): BgMatchRaw => ({ won: false, lengthMin: 10, margin: 0, deaths: 0, guildIn: 0, kills: 0, fightShare: 0, stalemates: 0, captures: 0, returns: 0, capped: false, draw: false, renown: 0, cpuMs: 1, hordeWon: false, marshals: 0, wipes: 0, cut: false, ...o });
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
    expect(r.guildIn).toEqual([0, 0, 0, 0]);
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
