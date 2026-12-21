import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { inPool } from '../../src/sim/zone/pools.ts';
import { heroSide } from '../../src/sim/loot-conditions.ts';
import { aggroYd, attacksOnSight, killPoint, meetAlong, pointUp, questCamps, zonePoints } from '../../src/sim/zone/spawns.ts';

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
    const at = (l: number, detect?: number) => ({ level: [l, l] as [number, number], detect });
    expect(aggroYd(at(10), 10)).toBe(18);
    expect(aggroYd(at(17), 10)).toBe(25);
    expect(aggroYd(at(35), 10)).toBe(43);
    expect(aggroYd(at(40), 10)).toBe(43);
    expect(aggroYd(at(10), 23)).toBe(5);
    expect(aggroYd(at(10), 30)).toBe(5);
  });

  it("a creature's own detect range replaces the constant", () => {
    const at = (l: number, detect?: number) => ({ level: [l, l] as [number, number], detect });
    expect(aggroYd(at(10, 10), 10)).toBe(10);
    expect(aggroYd(at(15, 10), 10)).toBe(15);
    expect(aggroYd(at(10, 20), 10)).toBe(20);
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

  it('a walk is not attacked by a monster that is neutral to the hero: a boar, the other side\'s enemy', () => {
    // Dun Morogh: a dwarf walks over a Crag Boar's point (yellow in the client) and is left alone, over a Wendigo's and is not.
    const g = game(7, { zone: 'zone:1', level: 6 });
    const over = (q: { at: [number, number] }): [number, number][] => [[q.at[0] - 3, q.at[1]], [q.at[0] + 3, q.at[1]]];
    const pts = zonePoints(g.zoneDef());
    const boar = pts.find((q) => q.mob.aggro === 'none' && Math.abs(q.mob.level[0] - 6) <= 1)!;
    const wendigo = pts.find((q) => q.mob.aggro === undefined && Math.abs(q.mob.level[0] - 6) <= 1)!;
    expect(boar.mob.name).toMatch(/Boar/);
    expect(meetAlong(g, over(boar)).some((m) => m.p.i === boar.i)).toBe(false);
    expect(meetAlong(g, over(wendigo)).some((m) => m.p.i === wendigo.i)).toBe(true);
    // Each side's own enemies: Ashenvale's Forsaken attack the Alliance and leave the Horde alone.
    const forsaken = CONTENT.zones.find((z) => z.id === 'zone:331')!.mobs.find((m) => m.aggro === 'alliance')!;
    expect(attacksOnSight(forsaken, 'alliance')).toBe(true);
    expect(attacksOnSight(forsaken, 'horde')).toBe(false);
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

  it("a creature with detect 10 pulls from 10 + the level difference", () => {
    const g = elwynn(5);
    const zd = g.zoneDef();
    const p = zonePoints(zd).find((q) => q.set === undefined && q.mob.rank !== 'elite' && q.mob.rank !== 'rare' && q.mob.rank !== 'rareElite' && attacksOnSight(q.mob, heroSide(g)))!;
    const orig = p.mob.detect;
    p.mob.detect = 10;
    try {
      const r = aggroYd(p.mob, 5);
      const line = (d: number): [number, number][] => [[p.at[0] - 30, p.at[1] - d], [p.at[0] + 30, p.at[1] - d]];
      expect(meetAlong(g, line(r - 0.5)).some((m) => m.p.i === p.i)).toBe(true);
      expect(meetAlong(g, line(r + 0.5)).some((m) => m.p.i === p.i)).toBe(false);
    } finally {
      p.mob.detect = orig;
    }
  });

  it("a set point holds its most likely alternative until killed, then one rolled by chance, the same for a seed", () => {
    const zd = CONTENT.zones.find((z) => (z.spawns?.sets ?? []).some((s) => s.length > 1) && zonePoints(z).some((q) => q.set !== undefined && (z.spawns!.sets![q.set].length > 1)))!;
    expect(zd).toBeTruthy();
    const p = zonePoints(zd).find((q) => q.set !== undefined && zd.spawns!.sets![q.set].length > 1)!;
    const alts = zd.spawns!.sets![p.set!];
    const seen = (seed: number) => {
      const out: number[] = [];
      const g = game(seed, { zone: zd.id, level: 30 });
      for (let k = 0; k < 40; k++) {
        killPoint(g, zd.id, p.i);
        out.push(g.player.spawnBack[zd.id].m[p.i][1]);
      }
      return out;
    };
    const a = seen(3);
    expect(a).toEqual(seen(3));
    for (const x of a) expect(x).toBeGreaterThanOrEqual(0), expect(x).toBeLessThan(alts.length);
    expect(new Set(a).size).toBeGreaterThan(1);
  });

  it('a skull on the path is met, and a rare only while it is up', () => {
    const zs = CONTENT.zones.find((z) => zonePoints(z).some((q) => q.set === undefined && !q.mob.rank && q.mob.level[0] >= 12))!;
    const g = game(7, { zone: zs.id, level: 1 });
    const hi = zonePoints(zs).find((q) => q.set === undefined && !q.mob.rank && q.mob.level[0] >= 12 && inPool(g, zs.id, 'm', q))!;
    expect(hi).toBeTruthy();
    const line = (q: [number, number]): [number, number][] => [[q[0] - 5, q[1]], [q[0] + 5, q[1]]];
    expect(meetAlong(g, line(hi.at)).some((m) => m.p.i === hi.i)).toBe(true);
    const zr = CONTENT.zones.find((z) => zonePoints(z).some((q) => q.mob.rank === 'rare' || q.mob.rank === 'rareElite'))!;
    const rg = game(4, { zone: zr.id, level: 30 });
    const rp = zonePoints(zr).find((q) => q.set === undefined && (q.mob.rank === 'rare' || q.mob.rank === 'rareElite') && inPool(rg, zr.id, 'm', q))!;
    expect(rp).toBeTruthy();
    const rl = line(rp.at);
    expect(meetAlong(rg, rl).some((m) => m.pack.some((q) => q.i === rp.i))).toBe(true);
    rg.player.rareBack[rp.mob.id] = 1e12;
    expect(meetAlong(rg, rl).some((m) => m.pack.some((q) => q.i === rp.i))).toBe(false);
  });

  it('monsters of one faction that stand together come as one pack (the call for help), and a down member is not in it', () => {
    const g = game(7, { zone: ELWYNN, level: 20 });
    const zd = g.zoneDef();
    // Monsters that attack him on sight and answer a call at the usual 10 yards.
    const ok = (q: ReturnType<typeof zonePoints>[number]) => q.set === undefined && !q.mob.rank && inPool(g, ELWYNN, 'm', q) && attacksOnSight(q.mob, heroSide(g)) && q.mob.assist !== false && q.mob.call === undefined;
    const pts = zonePoints(zd).filter(ok);
    const d = (a: { at: [number, number] }, b: { at: [number, number] }) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    const near = (a: (typeof pts)[number], r: number) => zonePoints(zd).filter((q) => q.i !== a.i && d(a, q) <= r);
    const line = (q: [number, number]): [number, number][] => [[q[0] - 1, q[1]], [q[0] + 1, q[1]]];
    // Two points 8 yards apart, no third within 10 of either: one pack of 2.
    let pair: [(typeof pts)[number], (typeof pts)[number]] | undefined;
    for (const a of pts) {
      const b = near(a, 8).find((q) => ok(q) && q.mob.faction === a.mob.faction);
      if (b && near(a, 10).length === 1 && near(b, 10).length === 1) { pair = [a, b]; break; }
    }
    expect(pair).toBeTruthy();
    const [a, b] = pair!;
    const hits = meetAlong(g, line(a.at));
    const mine = hits.filter((h) => h.pack.some((m) => m.i === a.i));
    expect(mine).toHaveLength(1);
    expect(mine[0].pack.map((m) => m.i).sort()).toEqual([a.i, b.i].sort());
    expect(hits.filter((h) => h.pack.some((m) => m.i === b.i))).toHaveLength(1);
    // A down member leaves the pack.
    g.player.spawnBack[ELWYNN] = { m: { [b.i]: [g.time + 1e9, 0] }, n: {}, c: {} };
    const alone = meetAlong(g, line(a.at)).find((h) => h.p.i === a.i)!;
    expect(alone.pack.map((m) => m.i)).toEqual([a.i]);
    // Two points between 11 and 17 yards apart, each with nothing else within 10: two packs.
    const g2 = game(7, { zone: ELWYNN, level: 20 });
    let far: [(typeof pts)[number], (typeof pts)[number]] | undefined;
    for (const x of pts) {
      const y = zonePoints(zd).find((q) => q.i !== x.i && ok(q) && d(x, q) > 11 && d(x, q) < 17);
      if (y && near(x, 10).length === 0 && near(y, 10).length === 0) { far = [x, y]; break; }
    }
    expect(far).toBeTruthy();
    const two = meetAlong(g2, [far![0].at, far![1].at]);
    expect(two.find((h) => h.pack.some((m) => m.i === far![0].i))!.pack).toHaveLength(1);
    expect(two.find((h) => h.pack.some((m) => m.i === far![1].i))!.pack).toHaveLength(1);
  });

  it('a neighbour of another faction, or one that never answers a call, is not in the pack (CMaNGOS: CanAssistTo)', () => {
    type P = ReturnType<typeof zonePoints>[number];
    const d = (a: P, b: P) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    const line = (q: [number, number]): [number, number][] => [[q[0] - 1, q[1]], [q[0] + 1, q[1]]];
    // In any zone: a monster that attacks on sight with, 8 yards away, one that attacks too but would not come (`why`).
    const lone = (why: (a: P, b: P) => boolean): void => {
      for (const zd of CONTENT.zones) {
        const g = game(7, { zone: zd.id, level: 60 });
        const ok = (q: P) => q.set === undefined && !q.mob.rank && inPool(g, zd.id, 'm', q) && attacksOnSight(q.mob, heroSide(g));
        const pts = zonePoints(zd).filter(ok);
        for (const a of pts) {
          if (a.mob.call !== undefined) continue;
          const b = pts.find((q) => q.i !== a.i && d(a, q) <= 8 && why(a, q));
          if (!b) continue;
          const hit = meetAlong(g, line(a.at)).find((h) => h.p.i === a.i);
          if (!hit) continue;
          expect(hit.pack.map((m) => m.i)).not.toContain(b.i);
          return;
        }
      }
      throw new Error('no such pair in the world');
    };
    lone((a, b) => b.mob.faction !== a.mob.faction);
    lone((a, b) => b.mob.faction === a.mob.faction && b.mob.assist === false);
  });
});
