import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { classColor } from '../../src/content/index.ts';
import { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { newMeter } from '../../src/sim/combat/stats.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createRun, runMeters } from '../../src/sim/run.ts';
import { dummyStandings, meterRows, rankStandings, rateText, standings } from '../../src/ui/meter.ts';

/*
 * The DPS meter's rows (ui/meter.ts): the run's meters by member, best first, the rate over the time they stood in the
 * fights; a raid shows every seat.
 */

function inRun() {
  const g = new Game({ content: CONTENT, seed: 4 });
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

const meter = (dealt: number, healed: number, activeMs: number) => ({ ...newMeter(), dealt, healed, activeMs });

describe('the meter’s rows', () => {
  it('one row a member, best first, the rate over their active time; the hero is « Toi »', () => {
    const { g, r } = inRun();
    const [me, tank, healer, a, b] = r.mates;
    r.meters.set(me.name, meter(12_000, 0, 60_000));
    r.meters.set(a.name, meter(30_000, 0, 100_000));
    r.meters.set(b.name, meter(5_000, 0, 10_000));
    r.meters.set(healer.name, meter(500, 8_000, 80_000));
    const dmg = meterRows(g, r, 'dmg');
    expect(dmg.map((x) => x.name)).toEqual([a.name, 'Toi', b.name, healer.name, tank.name]);
    expect(dmg[0]).toMatchObject({ total: 30_000, rate: 300, me: false, color: classColor(CONTENT, a.cls) });
    expect(dmg[1]).toMatchObject({ total: 12_000, rate: 200, me: true });
    expect(dmg[2].rate).toBe(500);
    // A member who has not fought yet is there with nothing.
    expect(dmg[4]).toMatchObject({ total: 0, rate: 0 });
    const heal = meterRows(g, r, 'heal');
    expect(heal[0]).toMatchObject({ name: healer.name, total: 8_000, rate: 100 });
  });

  it('the live fight is in: the run’s meters and the fight under way’s, not twice once it is folded', () => {
    const { g, r } = inRun();
    r.meters.set(r.mates[0].name, meter(1_000, 0, 10_000));
    expect(runMeters(r).get(r.mates[0].name)!.dealt).toBe(1_000);
    expect(standings(g, r).find((x) => x.me)!.dealt).toBe(1_000);
  });

  it('a raid: every seat by name, the hero’s five and the others alike, best first', () => {
    const { g, r } = inRun();
    const others = Array.from({ length: 35 }, (_, i) => ({ ...newMember(g, g.rng.queue, 'dps', true), name: `Autre${i}` }));
    r.raid = { others } as never;
    r.meters.set(r.mates[0].name, meter(10_000, 0, 50_000));
    others.forEach((m, i) => r.meters.set(m.name, meter(1_000 * (i + 1), 0, 50_000)));
    // One who left keeps their row once they have fought, not before.
    others[0].gone = true;
    others[1].gone = true;
    r.meters.delete(others[1].name);
    const rows = meterRows(g, r, 'dmg');
    expect(rows).toHaveLength(5 + 34);
    expect(rows[0]).toMatchObject({ name: 'Autre34', total: 35_000, rate: 700, color: classColor(CONTENT, others[34].cls) });
    expect(rows.map((x) => x.name)).toContain('Autre0');
    expect(rows.map((x) => x.name)).not.toContain('Autre1');
    expect(rows.find((x) => x.me)!.total).toBe(10_000);
  });

  it('the rate reads with a decimal under ten', () => {
    expect(rateText(7.25)).toBe('7,3');
    expect(rateText(208.4)).toBe('208');
    expect(rateText(1234.5)).toBe('1 235');
  });
});

describe('the training dummy’s meter', () => {
  it('is one row, « Toi », over the try’s damage and the hero’s active time, on the dungeon meter’s tabs', () => {
    const g = new Game({ content: CONTENT, seed: 4 });
    g.zone.shop = { t: 0 };
    expect(g.dispatch({ type: 'dummy', act: 'start' })).toBe(true);
    for (let t = 0; t < 20_000; t += CONFIG.tickMs) g.step();
    const [row] = dummyStandings(g);
    expect(row.name).toBe('Toi');
    expect(row.me).toBe(true);
    expect(row.dealt).toBeGreaterThan(0);
    expect(row.activeMs).toBeGreaterThan(10_000);
    const dmg = meterRows(g, null, 'dmg');
    expect(dmg).toHaveLength(1);
    expect(dmg[0].total).toBe(row.dealt);
    expect(dmg[0].rate).toBeCloseTo((row.dealt * 1000) / row.activeMs, 5);
    expect(meterRows(g, null, 'heal')[0].total).toBe(row.healed);
  });
});

describe('the scoreboard’s order', () => {
  const st = (name: string, dealt: number, healed: number) => ({ name, color: '#fff', me: false, role: null, dealt, healed, activeMs: 1000 });
  it('damage, then healing, then the name: stable, whatever the input order', () => {
    const rows = [st('Zed', 10, 0), st('Bob', 10, 5), st('Amy', 10, 5), st('Top', 99, 0), st('Zoé', 10, 0)];
    const expected = ['Top', 'Amy', 'Bob', 'Zed', 'Zoé'];
    expect(rankStandings(rows).map((x) => x.name)).toEqual(expected);
    expect(rankStandings([...rows].reverse()).map((x) => x.name)).toEqual(expected);
    expect(rows[0].name).toBe('Zed');
  });
});
