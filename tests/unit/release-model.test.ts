import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { releaseView, recapRows } from '../../src/ui/release-model.ts';

const D = CONFIG.zone.death;

describe('releaseView', () => {
  it('is null with nobody mourning and during the lie', () => {
    expect(releaseView(null, true)).toBeNull();
    expect(releaseView({ kind: 'release', t: D.lieMs - 20, leftMs: D.lieMs + D.releaseMs - (D.lieMs - 20) }, true)).toBeNull();
  });
  it('counts the seconds up and starts full', () => {
    const v = releaseView({ kind: 'release', t: D.lieMs, leftMs: D.releaseMs }, false)!;
    expect(v.line).toBe(`Libération automatique dans ${Math.ceil(D.releaseMs / 1000)} s`);
    expect(v.pct).toBe(100);
    expect(v.canRecap).toBe(false);
    const w = releaseView({ kind: 'release', t: D.lieMs + D.releaseMs - 1, leftMs: 1 }, true)!;
    expect(w.line).toBe('Libération automatique dans 1 s');
    expect(w.canRecap).toBe(true);
    expect(w.pct).toBeGreaterThan(0);
  });
  it('rounds a cast\'s seconds up, over the spell\'s own cast time', () => {
    for (const castMs of [10_000, 8_000]) {
      expect(releaseView({ kind: 'rez', who: 'Anna', t: castMs - 1500, castMs, drinking: false }, true)!.line).toBe('Anna te ressuscite… 2 s');
    }
  });
  it('shows the healer\'s cast in a rez, the bar filling over it', () => {
    for (const castMs of [10_000, 8_000]) {
      const v = releaseView({ kind: 'rez', who: 'Anna', t: castMs / 2, castMs, drinking: false }, true)!;
      expect(v.line).toBe(`Anna te ressuscite… ${castMs / 2000} s`);
      expect(v.pct).toBe(50);
      expect(v.kind).toBe('rez');
    }
  });
  it('says the rezzer drinks first, with an empty bar', () => {
    const v = releaseView({ kind: 'rez', who: 'Aelwyn', t: 4_000, castMs: 10_000, drinking: true }, true)!;
    expect(v.line).toBe('Aelwyn boit avant de te ressusciter…');
    expect(v.pct).toBe(0);
    expect(v.kind).toBe('rez');
  });
});

describe('recapRows', () => {
  const r = {
    max: 1200,
    hits: [
      { ago: 4000, by: 'Defias Thug', spell: '', amount: 120, over: 0, left: 900 },
      { ago: 1000, by: 'Defias Thug', spell: 'Fireball', amount: 1100, over: 800, left: 0 },
    ],
  };
  it('lists the newest first, marks the killing blow, names a white blow « Mêlée » and shows the overkill', () => {
    const rows = recapRows(r);
    expect(rows.map((w) => w.ago)).toEqual(['1 s', '4 s']);
    expect(rows[0].last).toBe(true);
    expect(rows[1].last).toBe(false);
    expect(rows[1].spell).toBe('Mêlée');
    expect(rows[0].damage).toContain('(+800)');
    expect(rows[1].damage).toBe('-120');
    expect(rows[1].life).toContain('900');
  });
});
