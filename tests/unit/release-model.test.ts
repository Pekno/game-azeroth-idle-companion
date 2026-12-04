import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { releaseView } from '../../src/ui/release-model.ts';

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
  it('rounds a cast\'s seconds up', () => {
    expect(releaseView({ kind: 'rez', who: 'Anna', t: D.rezCastMs - 1500, castMs: D.rezCastMs }, true)!.line).toBe('Anna te ressuscite… 2 s');
  });
  it('shows the healer\'s cast in a rez', () => {
    const v = releaseView({ kind: 'rez', who: 'Anna', t: D.rezCastMs / 2, castMs: D.rezCastMs }, true)!;
    expect(v.line).toBe(`Anna te ressuscite… ${Math.ceil(D.rezCastMs / 2000)} s`);
    expect(v.pct).toBe(50);
    expect(v.kind).toBe('rez');
  });
});
