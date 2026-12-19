import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fightStart } from '../../src/sim/zone/fight.ts';
import { statOf } from '../../src/sim/stats.ts';
import { mobAt, mobOf } from '../../src/sim/zone/pack.ts';
import { pointUp, zonePoints } from '../../src/sim/zone/spawns.ts';

const ELWYNN = 'zone:12';

/** A pack of two different monsters of Elwynn, as a fight node of the walk. */
function packGame() {
  const g = game(11, { zone: ELWYNN, level: 60 });
  g.settings.invitePolicy = 'none';
  const pts = zonePoints(g.zoneDef());
  const a = pts[0];
  const b = pts.find((p) => p.mob.id !== a.mob.id)!;
  g.zone.track = [{ kind: 'fight', met: true, at: [a.at[0], a.at[1]], point: a.i, pack: [{ mob: a.mob, point: a.i, zone: ELWYNN }, { mob: b.mob, point: b.i, zone: ELWYNN }] }];
  g.zone.outing = 0;
  return { g, a, b };
}

describe('a pack in one zone fight (#499 step 4)', () => {
  it('makes one foe per member, each its own monster', () => {
    const { g, a, b } = packGame();
    fightStart(g);
    const f = g.zone.fight!;
    expect(f.foeIds).toHaveLength(2);
    expect(f.mobs).toBe(2);
    expect(mobOf(f, f.foeIds[0])).toBe(a.mob);
    expect(mobOf(f, f.foeIds[1])).toBe(b.mob);
    expect(mobAt(f, 1)).toBe(b.mob);
    expect(f.combat.foes.map((u) => u.name)).toEqual([a.mob.name, b.mob.name]);
  });

  it('counts each foe as a kill, and puts both points down on the win', () => {
    const { g, a, b } = packGame();
    fightStart(g);
    expect(pointUp(g, ELWYNN, a.i)).toBe(true);
    const kills = statOf(g, 'kills');
    g.zone.phase = 'fight';
    for (let t = 0; g.zone.fight && !g.zone.fight.combat.over && t < 5 * 60_000; t += CONFIG.tickMs) g.step();
    for (let t = 0; g.zone.phase === 'fight' || g.zone.phase === 'die'; t += CONFIG.tickMs) {
      if (t > 60_000) break;
      g.step();
    }
    expect(g.zone.fight!.combat.over).toBe('win');
    expect(pointUp(g, ELWYNN, a.i)).toBe(false);
    expect(pointUp(g, ELWYNN, b.i)).toBe(false);
    expect((statOf(g, 'kills')) - kills).toBe(2);
  });

  it('a node without a pack fights as before: one monster, its one point', () => {
    const g = game(11, { zone: ELWYNN, level: 60 });
    const p = zonePoints(g.zoneDef())[0];
    g.zone.track = [{ kind: 'fight', met: true, at: [p.at[0], p.at[1]], point: p.i }];
    g.zone.outing = 0;
    fightStart(g);
    expect(g.zone.fight!.pack).toBeUndefined();
    expect(g.zone.fight!.foeMob).toBeUndefined();
  });
});
