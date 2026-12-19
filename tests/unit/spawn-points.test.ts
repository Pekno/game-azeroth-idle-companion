import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { aggroYd, killPoint, meetAlong, pointUp, questCamps, zonePoints } from '../../src/sim/zone/spawns.ts';

const ELWYNN = 'zone:12';
const elwynn = (level = 5) => {
  const g = game(7, { zone: ELWYNN, level });
  return g;
};

describe('spawn points and the aggro rule (#481 step 2)', () => {
  it("Elwynn's points are the coordinates of its rows", () => {
    const zd = CONTENT.zones.find((z) => z.id === ELWYNN)!;
    const n = zd.spawns!.mobs.reduce((s, r) => s + (r.length - 5) / 2, 0);
    expect(zonePoints(zd).length).toBe(n);
  });

  it('aggroYd follows CMaNGOS', () => {
    expect(aggroYd(10, 10)).toBe(18);
    expect(aggroYd(17, 10)).toBe(25);
    expect(aggroYd(35, 10)).toBe(43);
    expect(aggroYd(40, 10)).toBe(43);
    expect(aggroYd(10, 23)).toBe(5);
    expect(aggroYd(10, 30)).toBe(5);
  });

  it('meets a point at 15 yards and not at 25, in path order', () => {
    const g = elwynn(5);
    const pts = zonePoints(g.zoneDef());
    const p = pts.find((q) => Math.abs((q.mob.level[0] + q.mob.level[1]) / 2 - 5) <= 0.5 && meetAlong(g, [[q.at[0] - 5, q.at[1] - 5], [q.at[0] + 5, q.at[1] - 5]]).length)!;
    expect(p).toBeTruthy();
    const near = meetAlong(g, [[p.at[0] - 20, p.at[1] - 15], [p.at[0] + 20, p.at[1] - 15]]);
    expect(near.some((m) => m.p.i === p.i)).toBe(true);
    const far = meetAlong(g, [[p.at[0] - 20, p.at[1] - 25], [p.at[0] + 20, p.at[1] - 25]], undefined);
    expect(far.some((m) => m.p.i === p.i)).toBe(false);
    const wide = meetAlong(g, [[p.at[0] - 400, p.at[1] - 15], [p.at[0] + 400, p.at[1] - 15]]);
    for (let k = 1; k < wide.length; k++) expect(wide[k].along).toBeGreaterThanOrEqual(wide[k - 1].along);
  });

  it('skips a down point until its time', () => {
    const g = elwynn(5);
    const zd = g.zoneDef();
    const around = (q: [number, number]): [number, number][] => [[q[0] - 10, q[1]], [q[0] + 10, q[1]]];
    const p = zonePoints(zd).find((q) => meetAlong(g, around(q.at)).some((m) => m.p.i === q.i))!;
    expect(p).toBeTruthy();
    const line = around(p.at);
    const i = p.i;
    killPoint(g, ELWYNN, i);
    expect(meetAlong(g, line).some((m) => m.p.i === i)).toBe(false);
    const back = g.player.spawnBack[ELWYNN].m[i][0];
    g.time = back - 1;
    expect(meetAlong(g, line).some((m) => m.p.i === i)).toBe(false);
    g.time = back;
    expect(meetAlong(g, line).some((m) => m.p.i === i)).toBe(true);
  });

  it('a kill rolls its respawn within the dump\'s minimum and maximum, the same for one seed', () => {
    const g = elwynn(5);
    const pts = zonePoints(g.zoneDef());
    const wide = pts.find((q) => q.respawnMax > q.respawnS) ?? pts[0];
    const seen = new Set<number>();
    for (let k = 0; k < 30; k++) {
      g.time = 0;
      killPoint(g, ELWYNN, wide.i);
      const s = g.player.spawnBack[ELWYNN].m[wide.i][0] / 1000;
      expect(s).toBeGreaterThanOrEqual(wide.respawnS);
      expect(s).toBeLessThanOrEqual(wide.respawnMax);
      seen.add(s);
    }
    if (wide.respawnMax > wide.respawnS) expect(seen.size).toBeGreaterThan(1);
    const again = elwynn(5);
    const twin = elwynn(5);
    killPoint(again, ELWYNN, wide.i);
    killPoint(twin, ELWYNN, wide.i);
    expect(again.player.spawnBack[ELWYNN].m[wide.i]).toEqual(twin.player.spawnBack[ELWYNN].m[wide.i]);
  });

  it('draws only on the spawn stream, and keeps another zone\'s state across a zone change', () => {
    const g = elwynn(5);
    const before = JSON.stringify(g.rng.zone.state);
    killPoint(g, ELWYNN, 0);
    expect(JSON.stringify(g.rng.zone.state)).toBe(before);
    expect(pointUp(g, ELWYNN, 0)).toBe(false);
    g.player.zone = 'zone:14';
    expect(pointUp(g, ELWYNN, 0)).toBe(false);
    expect(pointUp(g, 'zone:14', 0)).toBe(true);
    g.time += 10_000_000;
    expect(pointUp(g, ELWYNN, 0)).toBe(true);
  });

  it('questCamps gives camps only when the target has one, and draws nothing', () => {
    const g = elwynn(5);
    const before = JSON.stringify(g.rng.zone.state);
    const zd = g.zoneDef();
    const counts = new Map<string, number>();
    for (const p of zonePoints(zd)) counts.set(p.mob.id, (counts.get(p.mob.id) ?? 0) + 1);
    const many = [...counts].find(([, n]) => n >= 4)!;
    const spots = questCamps(g, [many[0]]);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every((s) => s[3] >= 2)).toBe(true);
    const lone = [...counts].find(([, n]) => n === 1);
    if (lone) expect(questCamps(g, [lone[0]])[0][3]).toBe(1);
    expect(JSON.stringify(g.rng.zone.state)).toBe(before);
  });
});
