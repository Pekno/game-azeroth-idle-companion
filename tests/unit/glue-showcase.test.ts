import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GlueShowcase, SHOWCASE } from '../../src/render/glue-showcase.ts';
import { BASE, CONTENT } from './helpers/content.ts';

const AT = { x: 100, feet: 150, left: false, h: 40 };
const modFiles = (src: string): string[] => [...src.matchAll(/from '\.\/pixelfx\/fx\/classic\/([\w-]+\.js)'/g)].map((m) => m[1]);

/** Steps a row in 16 ms steps: the spawn times and the end of the last effect. */
function run(cls: string, at = AT) {
  const s = new GlueShowcase();
  const spawns: number[] = [];
  let t = 0;
  s.onSpawn = () => spawns.push(t);
  s.play(cls, at);
  let poseEnd = -1;
  let end = -1;
  for (t = 0; t <= 3000; t += 16) {
    s.step(16);
    if (poseEnd < 0 && s.pose() === null) poseEnd = t;
    if (spawns.length && end < 0 && s.size === 0) end = t;
  }
  return { spawns, poseEnd, end };
}

describe('the creation screen\'s class showcase', () => {
  it('(a) every class has a row, on a line the class learns', () => {
    for (const cls of Object.keys(BASE.classes)) {
      const row = SHOWCASE[cls];
      expect(row, cls).toBeTruthy();
      expect(CONTENT.classSpells[cls].lines.map((l) => l.line), cls).toContain(row.line);
    }
  });

  it('(b) every row but the aspect is in one of the class\'s rotations', () => {
    for (const [cls, row] of Object.entries(SHOWCASE)) {
      if (row.lane === 'aspect') continue;
      const lines = Object.values(BASE.classes[cls].hero!.rotations!).flat();
      expect(lines, cls).toContain(row.line);
    }
  });

  it('(c) uses only effects the fight director already imports', () => {
    const director = new Set(modFiles(readFileSync('src/render/fx-director.ts', 'utf8')));
    const used = modFiles(readFileSync('src/render/glue-showcase.ts', 'utf8'));
    expect(used.length).toBeGreaterThanOrEqual(10);
    for (const f of used) expect(director.has(f), f).toBe(true);
  });

  it('(d) the effect starts at `at`, the poses end by 1.5 s and everything by 2.5 s', () => {
    for (const [cls, row] of Object.entries(SHOWCASE)) {
      expect(row.at, cls).toBeLessThanOrEqual(500);
      expect(row.poses[row.poses.length - 1][2], cls).toBeLessThanOrEqual(1500);
      const r = run(cls);
      expect(r.spawns.length, cls).toBeGreaterThan(0);
      expect(Math.abs(r.spawns[0] - row.at), cls).toBeLessThanOrEqual(16);
      expect(r.poseEnd, cls).toBeGreaterThan(0);
      expect(r.poseEnd, cls).toBeLessThanOrEqual(1500 + 16);
      expect(r.end, cls).toBeGreaterThan(0);
      expect(r.end, cls).toBeLessThanOrEqual(2500);
    }
  });

  it('(e) a second play cuts the first', () => {
    const own = new GlueShowcase();
    own.play('Guerrier', AT);
    for (let i = 0; i < 20; i++) own.step(16); // 320 ms
    const guerrierSize = own.size;
    const s = new GlueShowcase();
    const names: string[] = [];
    s.onSpawn = (n) => names.push(n);
    s.play('Mage', AT);
    for (let i = 0; i < 20; i++) s.step(16); // 320 ms: past the Mage's `at`, an effect is live
    expect(names).toEqual([SHOWCASE.Mage.mod.meta.name]);
    expect(s.size).toBeGreaterThan(0);
    s.play('Guerrier', AT);
    expect(s.size).toBe(0); // the Mage's effect is cut at once
    for (let i = 0; i < 20; i++) s.step(16); // the Guerrier's own 320 ms
    expect(names).toEqual([SHOWCASE.Mage.mod.meta.name, SHOWCASE.Guerrier.mod.meta.name]);
    expect(s.size).toBe(guerrierSize);
  });

  it('(f) a turned hero mirrors the Paladin\'s and the Rogue\'s effect', () => {
    for (const cls of ['Paladin', 'Voleur']) {
      expect(SHOWCASE[cls].opts({ ...AT, left: true }).x!, cls).toBeLessThan(AT.x);
      expect(SHOWCASE[cls].opts({ ...AT, left: false }).x!, cls).toBeGreaterThan(AT.x);
    }
  });

  it('(g) clear leaves nothing', () => {
    const s = new GlueShowcase();
    s.play('Chasseur', AT);
    for (let i = 0; i < 30; i++) s.step(16);
    expect(s.size).toBeGreaterThan(0);
    s.clear();
    expect(s.size).toBe(0);
    expect(s.pose()).toBeNull();
  });
});

describe('smallOf', () => {
  it('lands every canvas point on the 3× pixel grid', async () => {
    const { smallOf } = await import('../../src/render/glue-showcase.ts');
    for (let x = 0; x <= 5; x++) {
      for (let y = 0; y <= 5; y++) {
        const o = smallOf(x, y);
        expect(3 * o.sx + o.dx + 3).toBe(x);
        expect(3 * o.sy + o.dy + 3).toBe(y);
      }
    }
  });
});
