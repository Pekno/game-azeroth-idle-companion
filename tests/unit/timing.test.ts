import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { initSheetTiming, SHEET_ROWS, sheetTiming } from '../../src/assets/sheets.ts';
import { NPC_POSES, POSES } from '../../src/render/body.ts';
import { frameByDistance, frameByTime, frameOnce } from '../../src/render/clock.ts';
import { heroClip, monsterClip, MONSTER_POSES, NODE_POSES, OBJECT_POSES, riderClip, steedClip, STEED_POSES } from '../../src/render/sheet.ts';
import { STRIDE_PX, strideOf } from '../../src/render/walk.ts';

/*
 * Each baked sheet's timing (src/assets/sheets/timing.json, written by the bake): per row, how long a frame lasts and how
 * much ground it covers while moving (assets/sheets.ts, render/clock.ts). The file is read here as main.ts fetches it.
 */

const DIR = join('src', 'assets', 'sheets');
const JSON_TIMING = JSON.parse(readFileSync(join(DIR, 'timing.json'), 'utf8')) as Record<string, Array<[number, number]>>;
const stems = (kind: 'heroes' | 'monsters' | 'steeds' | 'riders' | 'objects' | 'nodes' | 'npcs') =>
  (existsSync(join(DIR, kind)) ? readdirSync(join(DIR, kind)) : []).filter((f) => f.endsWith('.png')).map((f) => `${kind}/${f.replace(/\.png$/, '')}`).sort();

describe('the frame clocks', () => {
  it('play a row by time: a frame per `ms`, offset per character, wrapping', () => {
    expect([0, 99, 100, 399, 400].map((t) => frameByTime(t, 100))).toEqual([0, 0, 1, 3, 0]);
    expect(frameByTime(250, 100, 3)).toBe(1);
    expect(frameByTime(250, 100, 1, 2)).toBe(1);
    expect(frameByTime(250, 100, -1)).toBe(1);
  });

  it('play a row by ground covered: a frame per `px`, whichever way it goes', () => {
    expect([0, 15.9, 16, 47, 64].map((d) => frameByDistance(d, 16))).toEqual([0, 0, 1, 2, 0]);
    expect(frameByDistance(-17, 16)).toBe(1);
    expect(frameByDistance(20, 16, 3)).toBe(0);
    expect(frameByDistance(20, 16, 1, 2)).toBe(0);
  });

  it('play a one-shot row through, then hold its last frame', () => {
    expect([-5, 0, 249, 250, 749, 750, 99999].map((s) => frameOnce(s, 250))).toEqual([0, 0, 0, 1, 2, 3, 3]);
    expect(frameOnce(1000, 250, 2)).toBe(1);
  });
});

describe('the timing registry', () => {
  it('refuses a malformed file and a sheet it has nothing for', () => {
    expect(() => initSheetTiming([])).toThrow(/not an object/);
    expect(() => initSheetTiming({ 'bats/1': [] })).toThrow(/does not start with/);
    expect(() => initSheetTiming({ 'steeds/1': [[100, 0]] })).toThrow(/2 rows expected/);
    expect(() => initSheetTiming({ 'steeds/1': [[100, 0], [0, 5]] })).toThrow(/ms > 0/);
    expect(() => initSheetTiming({ 'steeds/1': [[100, 0], [100, -1]] })).toThrow(/px >= 0/);
    initSheetTiming({ 'steeds/1': [[100, 0], [90, 7]] });
    expect(sheetTiming('steeds/1')).toEqual([[100, 0], [90, 7]]);
    expect(() => sheetTiming('steeds/2')).toThrow(/no timing for the sheet steeds\/2/);
    expect(steedClip(1, 'move')).toEqual({ ms: 90, px: 7 });
  });
});

describe('timing.json', () => {
  beforeAll(() => initSheetTiming(JSON_TIMING));

  it('has the rows each kind of sheet is made of', () => {
    expect(SHEET_ROWS).toEqual({ heroes: POSES.length, monsters: MONSTER_POSES.length, steeds: STEED_POSES.length, riders: STEED_POSES.length, objects: OBJECT_POSES.length, nodes: NODE_POSES.length, npcs: NPC_POSES.length });
  });

  it('is exactly the sheets there are, each with its row count, a positive ms per row and no negative px', () => {
    const want = (['heroes', 'monsters', 'steeds', 'riders', 'objects', 'nodes', 'npcs'] as const).flatMap(stems);
    expect(Object.keys(JSON_TIMING).sort()).toEqual(want.sort());
    for (const [path, rows] of Object.entries(JSON_TIMING)) {
      expect(rows, path).toHaveLength(SHEET_ROWS[path.slice(0, path.indexOf('/')) as keyof typeof SHEET_ROWS]);
      for (const [ms, px] of rows) {
        expect(ms, path).toBeGreaterThan(0);
        expect(px, path).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('has ground to cover on the rows that move: the heroes’ walk, the creatures’ walk, the steeds’ and riders’ move', () => {
    for (const p of [...stems('heroes'), ...stems('npcs')]) expect(sheetTiming(p)[POSES.indexOf('walk')][1], p).toBeGreaterThan(0);
    // A few stationary models (totems, plants…) have a walk clip with no speed in the client: the game plays theirs by time (walk.ts foeFrame).
    const still = stems('monsters').filter((p) => !(sheetTiming(p)[MONSTER_POSES.indexOf('walk')][1] > 0));
    expect(still.length / stems('monsters').length).toBeLessThan(0.05);
    for (const p of [...stems('steeds'), ...stems('riders')]) expect(sheetTiming(p)[STEED_POSES.indexOf('move')][1], p).toBeGreaterThan(0);
  });

  it('reads through the clips by pose, a character’s stride being its walk row’s', () => {
    const hero = 'humain.Guerrier.m';
    const rows = sheetTiming(`heroes/${hero}`);
    expect(heroClip(hero, 'walk')).toEqual({ ms: rows[1][0], px: rows[1][1] });
    expect(heroClip(hero, 'idle').ms).toBe(rows[0][0]);
    expect(strideOf({ kind: 'hero', key: hero })).toBe(rows[1][1]);
    expect(strideOf(undefined)).toBe(STRIDE_PX);
    const [d] = stems('monsters');
    const display = d.slice('monsters/'.length);
    expect(monsterClip(display, 'dead').ms).toBe(sheetTiming(d)[MONSTER_POSES.indexOf('dead')][0]);
    const [r] = stems('riders');
    const [, key, disp] = /^riders\/(.+\.[mf])\.(\d+)$/.exec(r)!;
    expect(riderClip(key, Number(disp), 'move').px).toBe(sheetTiming(r)[1][1]);
  });
});
