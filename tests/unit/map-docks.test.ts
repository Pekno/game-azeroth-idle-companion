import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { zoneById } from '../../src/content/index.ts';
import { sideOf } from '../../src/sim/zone/walk.ts';
import { placeOn } from '../../src/render/zone-marks.ts';
import { DOCK_IC, DOCK_MARKS, dockLegend, rideText, zoneDocks } from '../../src/ui/map-marks.ts';
import type { App } from '../../src/ui/types.ts';

/* Issue #416: the boats' and zeppelins' docks on the zoomed zone map (the model; the marks are off until the client's icons are in). */

const DARKSHORE = 'zone:148';
const DUROTAR = 'zone:14';
const T = CONTENT.transports!;
const alliance = () => ({ game: game(3) }) as unknown as App;
const horde = (zone: string) => ({ game: game(3, { zone, race: 'orc', cls: 'Guerrier' } as never) }) as unknown as App;

describe('the dock marks', () => {
  it('are off until the icons exist', () => {
    expect(DOCK_MARKS).toBe(false);
  });

  it('make Auberdine one mark for an Alliance hero, with both crossings', () => {
    const marks = zoneDocks(alliance(), zoneById(CONTENT, DARKSHORE)!);
    expect(marks).toHaveLength(1);
    const m = marks[0];
    const others = T.filter((t) => t.side === 'alliance').flatMap((t) => t.docks.map((d, i) => ({ d, o: t.docks[1 - i], t, i }))).filter((x) => x.d.name === 'Auberdine');
    expect(others.length).toBe(2);
    expect(m.title).toBe('Auberdine');
    expect(m.ic).toBe(DOCK_IC.ship);
    expect(m.lines).toHaveLength(others.length);
    for (const x of others) {
      expect(m.dests).toContain(x.o.name);
      expect(m.lines.some((l) => l.startsWith(`Bateau vers ${x.o.name} · `) && l.endsWith(rideText(x.t.rideMs[x.i])))).toBe(true);
    }
  });

  it('show a Horde hero none in Darkshore, whose boats are the Alliance’s', () => {
    expect(zoneDocks(horde(DARKSHORE), zoneById(CONTENT, DARKSHORE)!)).toEqual([]);
  });

  it('merge Orgrimmar’s zeppelin docks into one mark for a Horde hero', () => {
    const marks = zoneDocks(horde(DUROTAR), zoneById(CONTENT, DUROTAR)!);
    const org = marks.filter((m) => m.title === 'Orgrimmar');
    expect(org).toHaveLength(1);
    const zeps = T.filter((t) => t.kind === 'zeppelin' && t.side === 'horde' && t.docks.some((d) => d.name === 'Orgrimmar'));
    expect(zeps.length).toBeGreaterThan(1);
    expect(org[0].ic).toBe(DOCK_IC.zeppelin);
    expect(org[0].lines).toHaveLength(zeps.length);
    expect(org[0].lines.every((l) => l.startsWith('Zeppelin vers '))).toBe(true);
  });

  it('sit inside every picture, one line a crossing', () => {
    for (const zd of Object.values(CONTENT.zones)) {
      if (!zd.extent) continue;
      for (const app of [alliance(), horde(zd.id)]) {
        const side = sideOf(app.game);
        let crossings = 0;
        for (const t of T) {
          if (t.side && t.side !== side) continue;
          for (const d of t.docks) {
            if (d.map !== zd.extent.map) continue;
            const [u, v] = placeOn(zd.extent.box, d.at);
            if (u >= 0 && u <= 1 && v >= 0 && v <= 1) crossings++;
          }
        }
        const marks = zoneDocks(app, zd);
        expect(marks.reduce((n, m) => n + m.lines.length, 0)).toBe(crossings);
        for (const m of marks) {
          const [u, v] = placeOn(zd.extent.box, m.at);
          expect(u).toBeGreaterThanOrEqual(0);
          expect(u).toBeLessThanOrEqual(1);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
          expect(m.lines).toHaveLength(m.dests.length);
          expect(m.lines.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('write a ride’s time', () => {
    expect(rideText(92_000)).toBe('1 min 32 s');
    expect(rideText(45_000)).toBe('45 s');
  });
});

describe('the dock legend row', () => {
  it('names the kind and both destinations at Auberdine', () => {
    const app = { game: game(3, { zone: DARKSHORE } as never) } as unknown as App;
    expect(app.game.zoneDef().id).toBe(DARKSHORE);
    const m = zoneDocks(app, zoneById(CONTENT, DARKSHORE)!)[0];
    const r = dockLegend(app, m.at)!;
    expect(r.ic).toBe(DOCK_IC.ship);
    expect(r.text.startsWith('Bateau vers ')).toBe(true);
    expect(m.dests.length).toBe(2);
    for (const d of m.dests) expect(r.text).toContain(d);
  });

  it('is null in a zone with no dock', () => {
    const app = { game: game(3, { zone: 'zone:12' } as never) } as unknown as App;
    expect(app.game.zoneDef().id).toBe('zone:12');
    expect(dockLegend(app, [0, 0])).toBeNull();
  });
});
