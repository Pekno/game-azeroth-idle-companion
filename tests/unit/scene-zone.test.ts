import { readFileSync } from 'node:fs';
import { dollOf } from './helpers/gear.ts';
import { describe, expect, it } from 'vitest';
import { encodeRuns, initZoneAreas, parseZoneAreas, zoneAt, zoneIn, type ZoneAreasFile } from '../../src/assets/zone-areas.ts';
import { BAND_PX, FADE_MS, HOLD_MS, heroWorld, JUMP_YD, newSceneZone, SNAP_MS, stepSceneZone, underHero, type WorldPlace } from '../../src/render/scene-zone.ts';
import { roadMap } from '../../src/render/minimap.ts';
import { W } from '../../src/render/stage.ts';
import { Game } from '../../src/sim/game.ts';
import { flightMarksOf, landed, routeNow, travelRoute } from '../../src/sim/zone.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/* Issue #475: the road draws the zone under the hero's place in the world, and blends into the next at a border. */

const FILE = JSON.parse(readFileSync(new URL('../../src/assets/zone-maps/areas.json', import.meta.url), 'utf8')) as ZoneAreasFile;
initZoneAreas(FILE);

describe('the zone of each terrain chunk (src/assets/zone-maps/areas.json)', () => {
  it('holds every zone of the world, and nothing else', () => {
    const named = new Set(Object.values(FILE.maps).flatMap((p) => p.zones));
    expect([...named].sort()).toEqual(CONTENT.zones.map((z) => z.id).sort());
  });

  it('puts the client’s places in their zone, and the capitals and the open sea in none', () => {
    const at: Array<[number, number, number, string | null]> = [
      [0, -9464, 62, 'zone:12'], // Goldshire
      [0, 2260, 290, 'zone:85'], // Brill
      [0, -12400, 200, 'zone:33'], // Grom'gol
      [0, -3700, -800, 'zone:11'], // Menethil Harbor
      [1, 304, -4724, 'zone:14'], // Razor Hill
      [1, -440, -2600, 'zone:17'], // the Crossroads
      [1, 6400, 500, 'zone:148'], // Auberdine
      [0, -8913, 554, null], // Stormwind
      [1, 1676, -4315, null], // Orgrimmar
      [1, 99_999, 0, null], // off the world
    ];
    for (const [map, x, y, zone] of at) expect([x, y, zoneAt(map, x, y)]).toEqual([x, y, zone]);
  });

  it('codes each row as runs, and refuses a row of the wrong width', () => {
    expect(encodeRuns([0, 0, 2, 2, 2, 1])).toEqual([0, 2, 2, 3, 1, 1]);
    const plane = { x0: 100, y0: 100, rows: 1, cols: 6, zones: ['zone:a', 'zone:b'], runs: [[0, 2, 2, 3, 1, 1]] };
    const z = parseZoneAreas({ cell: 10, maps: { 0: plane } });
    expect([95, 85, 75, 45].map((y) => zoneIn(z, 0, 95, y))).toEqual([null, null, 'zone:b', 'zone:a']);
    expect(() => parseZoneAreas({ cell: 10, maps: { 0: { ...plane, runs: [[0, 5]] } } })).toThrow(/wide/);
  });
});

describe('the zone the road draws (render/scene-zone.ts)', () => {
  const at = (x: number, y = 0): WorldPlace => ({ map: 0, at: [x, y] });

  it('starts on the zone under the hero, or the sim’s when none is', () => {
    expect(stepSceneZone(newSceneZone(), 'zone:12', at(0), 'zone:40', 0, 0)).toMatchObject({ zone: 'zone:12', from: null });
    expect(stepSceneZone(newSceneZone(), null, at(0), 'zone:40', 0, 0)).toMatchObject({ zone: 'zone:40', from: null });
  });

  it('keeps the zone over the sea or a capital, and draws a new one only once it held', () => {
    const st = newSceneZone();
    stepSceneZone(st, 'zone:12', at(0), 'zone:12', 0, 0);
    expect(stepSceneZone(st, null, at(10), 'zone:12', 10, 16).zone).toBe('zone:12');
    expect(stepSceneZone(st, 'zone:40', at(20), 'zone:12', 20, 32).zone).toBe('zone:12');
    expect(stepSceneZone(st, 'zone:12', at(30), 'zone:12', 30, 48).zone).toBe('zone:12');
    let t = 48;
    for (; t < 48 + HOLD_MS; t += 16) stepSceneZone(st, 'zone:40', at(40), 'zone:12', 40, t);
    expect(stepSceneZone(st, 'zone:40', at(40), 'zone:12', 40, t)).toMatchObject({ zone: 'zone:40', from: 'zone:12' });
  });

  it('brings the border in from the right with the road, the band dithering the two, until it has gone by on the left', () => {
    const st = newSceneZone();
    stepSceneZone(st, 'zone:12', at(0), 'zone:12', 0, 0);
    let t = 0;
    let road = 0;
    let mix = stepSceneZone(st, 'zone:40', at(1), 'zone:12', road, t);
    while (!mix.from) mix = stepSceneZone(st, 'zone:40', at(1), 'zone:12', road, (t += 16));
    // At once: all of the old zone, the band just past the right edge.
    expect([mix.share(0), mix.share(W - 1)]).toEqual([0, 0]);
    road += BAND_PX;
    mix = stepSceneZone(st, 'zone:40', at(2), 'zone:12', road, (t += 16));
    // (The least pace moved it a few px more.)
    expect(mix.share(W - 1)).toBeGreaterThan(0.95);
    expect(mix.share(W - BAND_PX / 2)).toBeCloseTo(0.5, 1);
    expect(mix.share(0)).toBe(0);
    road += W + BAND_PX;
    mix = stepSceneZone(st, 'zone:40', at(3), 'zone:12', road, (t += 16));
    expect(mix.share(0)).toBe(1);
    expect(stepSceneZone(st, 'zone:40', at(3), 'zone:12', road, (t += 16))).toMatchObject({ zone: 'zone:40', from: null });
  });

  it('goes by at its least pace when the group stands', () => {
    const st = newSceneZone();
    stepSceneZone(st, 'zone:12', at(0), 'zone:12', 0, 0);
    let t = 0;
    let mix = stepSceneZone(st, 'zone:40', at(1), 'zone:12', 0, t);
    for (let i = 0; i < 2000 && (mix.from || mix.zone !== 'zone:40'); i++) mix = stepSceneZone(st, 'zone:40', at(1), 'zone:12', 0, (t += 16));
    expect(mix).toMatchObject({ zone: 'zone:40', from: null });
    expect(t).toBeLessThan(HOLD_MS + 10_000);
  });

  it('dithers the whole scene at a jump, and starts plain after the road was not drawn', () => {
    const st = newSceneZone();
    stepSceneZone(st, 'zone:12', at(0), 'zone:12', 0, 0);
    const mix = stepSceneZone(st, 'zone:40', at(JUMP_YD + 1), 'zone:12', 0, 16);
    expect(mix).toMatchObject({ zone: 'zone:40', from: 'zone:12', even: true });
    expect(mix.share(0)).toBe(0);
    const frames = (from: number, to: number) => {
      let m = mix;
      for (let t = from; t <= to; t += 16) m = stepSceneZone(st, 'zone:40', at(JUMP_YD + 1), 'zone:12', 0, t);
      return m;
    };
    expect(frames(32, 16 + FADE_MS / 2).share(100)).toBeCloseTo(0.5, 1);
    expect(frames(16 + FADE_MS / 2 + 16, 16 + FADE_MS + 16).from).toBe(null);
    // The Town, the inn or the flight's map took the screen: the road comes back on the zone under the hero.
    expect(stepSceneZone(st, 'zone:12', at(0), 'zone:12', 0, 16 + FADE_MS + 16 + SNAP_MS + 1)).toMatchObject({ zone: 'zone:12', from: null });
  });
});

describe('the hero’s place in the world (heroWorld)', () => {
  it('is on the hero’s zone at rest', () => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), zone: 'zone:14' } as never });
    expect(heroWorld(g)?.map).toBe(1);
    expect(underHero(g).under).toBe('zone:14');
  });

  it('crosses from Desolace into Mulgore along a zone change’s walk', () => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), zone: 'zone:405', taxi: ['taxi:38'], gold: 100_000 } as never });
    g.settings.invitePolicy = 'none';
    // A level-60 hero in full gear: the trip's fights (the packs along the walk) must not end it before Mulgore; the test is about where the walk goes.
    g.player.level = 60;
    g.player.equipment = dollOf(CONTENT, 'Voleur', 60, 'purple');
    expect(g.dispatch({ type: 'travel', zoneId: 'zone:215' })).toBe(true);
    const zones: string[] = [];
    for (let i = 0; i < 200_000 && !landed(g); i++) {
      g.step();
      if (i % 25 || routeNow(g)?.leg.kind !== 'walk') continue;
      const z = underHero(g).under;
      if (z && z !== zones[zones.length - 1]) zones.push(z);
    }
    expect(zones[0]).toBe('zone:405');
    expect(zones[zones.length - 1]).toBe('zone:215');
  });

  it('rides the zeppelins from Durotar to Tirisfal: over the sea the departure’s zone, then the arrival’s; over land the zones flown over', () => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), zone: 'zone:14', gold: 100_000 } as never });
    g.settings.invitePolicy = 'none';
    expect(g.dispatch({ type: 'travel', zoneId: 'zone:85' })).toBe(true);
    for (let i = 0; i < 20_000 && !(g.zone.phase === 'travel' && g.zone.travel?.route); i++) g.step();
    const legs = travelRoute(g)!.legs;
    const rides = legs.map((_, i) => i).filter((i) => legs[i].kind === 'ride' && legs[i].by === 'zeppelin');
    expect(rides.length).toBeGreaterThan(0);
    const at = (k: number, p: number): string | null => {
      g.zone.t = flightMarksOf(g).fly + legs.slice(0, k).reduce((n, l) => n + l.ms, 0) + legs[k].ms * p;
      expect(routeNow(g)?.leg.kind).toBe('ride');
      return underHero(g).under;
    };
    expect([at(rides[0], 0.1), at(rides[0], 0.4)]).toEqual(['zone:14', 'zone:14']);
    const last = rides[rides.length - 1];
    // Grom'gol to the Undercity stays on one continent: the zeppelin flies over the zones between (the Wetlands at 60 %), and lands in Tirisfal.
    expect([at(last, 0.6), at(last, 0.95)]).toEqual(['zone:11', 'zone:85']);
  });
});

describe('the minimap on the road’s zone (roadMap)', () => {
  it('shows the road’s zone when it is not the sim’s and the hero stands on its continent', () => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), zone: 'zone:40' } as never });
    expect(roadMap(g, null)).toBeNull();
    expect(roadMap(g, 'zone:40')).toBeNull();
    const elwynn = roadMap(g, 'zone:12');
    expect(elwynn?.zone.id).toBe('zone:12');
    expect(elwynn?.at).toEqual(heroWorld(g)!.at);
    // Durotar is on the other continent: the sim's own picture stays.
    expect(roadMap(g, 'zone:14')).toBeNull();
  });
});
