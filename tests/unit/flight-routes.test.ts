import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { setLang } from '../../src/i18n/index.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { SaveV4 } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { landed, planZoneRoute, routeNow, travelLegOf, tripTo } from '../../src/sim/zone.ts';
import { zoneById } from '../../src/content/index.ts';

/*
 * Step 2 of #339 (and #326): a zone change is a route played for real, priced by `tripTo`: flights over the lines of the masters the hero knows,
 * boats with their wait, ground between zones; the fare paid at take-off; the masters discovered on arrival; the leg saved.
 */

const WESTFALL = 'zone:40';
const DUN_MOROGH = 'zone:1';
const TELDRASSIL = 'zone:141';
const DUROTAR = 'zone:14';
const MIN = 60_000;

const hero = (seed: number, race: string, over: Partial<SaveV4> = {}): Game => {
  const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Voleur' }), ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};
const everyMaster = (side: 'alliance' | 'horde'): string[] => CONTENT.flights!.nodes.filter((n) => n.sides.includes(side)).map((n) => n.id);

describe('tripTo', () => {
  it('prices a zone change in real time: a lead, then legs that add up', () => {
    const g = hero(3, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    const t = tripTo(g, zoneById(CONTENT, DUN_MOROGH)!)!;
    expect(t).not.toBeNull();
    expect(t.ms).toBe(t.lead + t.legs.reduce((s, l) => s + l.ms, 0));
    expect(t.legs.some((l) => l.kind === 'fly' || l.kind === 'walk' || l.kind === 'ride')).toBe(true);
    expect(t.fare).toBeGreaterThanOrEqual(0);
  });

  it('a hero who knows fewer masters walks more: the known lines are the only ones flown', () => {
    const rich = hero(3, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    const poor = hero(3, 'humain', { gold: 100_000 });
    const a = tripTo(rich, zoneById(CONTENT, DUN_MOROGH)!)!;
    const b = tripTo(poor, zoneById(CONTENT, DUN_MOROGH)!)!;
    expect(b.ms).toBeGreaterThan(a.ms);
    expect(b.fare).toBeLessThanOrEqual(a.fare);
  });

  it('a hero who cannot pay the fare walks (and the trip says why)', () => {
    const g = hero(3, 'humain', { taxi: everyMaster('alliance'), gold: 0 });
    const paid = tripTo(hero(3, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 }), zoneById(CONTENT, DUN_MOROGH)!)!;
    if (paid.fare === 0) return;
    const t = tripTo(g, zoneById(CONTENT, DUN_MOROGH)!)!;
    expect(t.fare).toBe(0);
    expect(t.walkedFor).toBe('money');
    expect(t.legs.some((l) => l.kind === 'fly')).toBe(false);
  });

  it('a zone he stands in costs nothing; a place of it is a walk', () => {
    const g = hero(3, 'humain');
    expect(tripTo(g, g.zoneDef())).toMatchObject({ ms: 0, legs: [] });
  });

  it('Teldrassil is an island: reached by ship, never walked from the mainland', () => {
    const g = hero(3, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    const t = tripTo(g, zoneById(CONTENT, TELDRASSIL)!)!;
    expect(t).not.toBeNull();
    expect(t.legs.some((l) => l.kind === 'ride' && l.by === 'ship')).toBe(true);
    expect(t.legs.some((l) => l.kind === 'wait')).toBe(true);
  });

  it('the ground joins across a border: Durotar to the Barrens is walked over both zones’ grids, Teldrassil has none', () => {
    const g = hero(3, 'orc', { gold: 0 });
    const t = tripTo(g, zoneById(CONTENT, 'zone:17')!)!;
    const walks = t.legs.filter((l) => l.kind === 'walk' && l.pieces);
    expect(walks.length).toBeGreaterThan(0);
    const zones = new Set(walks.flatMap((l) => l.pieces!.map((p) => p.zone)));
    expect(zones.has('zone:14')).toBe(true);
    expect(zones.has('zone:17')).toBe(true);
    for (const l of walks) {
      const straight = Math.hypot(l.toAt![0] - l.fromAt![0], l.toAt![1] - l.fromAt![1]);
      expect(l.yd!).toBeLessThanOrEqual(straight * 1.5 + 1);
      expect(l.yd!).toBeGreaterThanOrEqual(straight - 1);
    }
    // A hero of Teldrassil walks no ground off the island: no stretch of his trip leaves it on foot.
    const n = hero(3, 'elfe de la nuit', { taxi: [], gold: 0 });
    const out = tripTo(n, zoneById(CONTENT, 'zone:12')!);
    expect(out).not.toBeNull();
    expect(out!.legs.some((l) => l.pieces?.some((p) => p.zone === TELDRASSIL) && l.pieces.some((p) => p.zone !== TELDRASSIL))).toBe(false);
  });

  it('a walk crosses only the grids of its own continent (the two continents share one range of coordinates)', () => {
    const g = hero(3, 'orc', { gold: 0, zone: 'zone:17' });
    for (const id of ['zone:12', 'zone:14', 'zone:215']) {
      const t = tripTo(g, zoneById(CONTENT, id)!)!;
      for (const l of t.legs) expect(new Set((l.pieces ?? []).map((p) => zoneById(CONTENT, p.zone)!.extent?.map)).size, `${id}: ${l.from} to ${l.to}`).toBeLessThanOrEqual(1);
    }
  });

  it('every non-hostile pair of zones the hero knows is routable, with a positive time', () => {
    for (const race of ['humain', 'orc']) {
      const g = hero(1, race, { taxi: everyMaster(race === 'orc' ? 'horde' : 'alliance'), gold: 100_000 });
      const side = race === 'orc' ? 'horde' : 'alliance';
      const bad: string[] = [];
      for (const zd of CONTENT.zones) {
        if (zd.id === g.zoneDef().id || (zd.side && zd.side !== side)) continue;
        const t = tripTo(g, zd);
        if (t && !(t.ms > 0)) bad.push(zd.id);
      }
      expect(bad).toEqual([]);
    }
  });

  it('is cheap: the whole map priced warm in well under a second', () => {
    const g = hero(1, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    for (const zd of CONTENT.zones) tripTo(g, zd);
    const t0 = performance.now();
    for (const zd of CONTENT.zones) tripTo(g, zd);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('the zone change as a played route', () => {
  const step = (g: Game, done: () => boolean, max = 90 * MIN): void => {
    for (let t = 0; !done(); t += CONFIG.tickMs) {
      if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, ${travelLegOf(g).leg})`);
      g.step();
    }
  };

  it('plans the route at take-off, pays the fare once, and a landing teaches no master', () => {
    const g = hero(6, 'humain', { taxi: everyMaster('alliance').slice(0, 30), gold: 100_000 });
    const gold0 = g.player.gold;
    const taxi0 = [...g.player.taxi];
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(true);
    step(g, () => g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly');
    const route = g.zone.travel!.route!;
    expect(route).toBeTruthy();
    expect(route.paid).toBe(route.fare > 0 ? true : route.paid);
    expect(g.player.gold).toBe(gold0 - route.fare);
    step(g, () => landed(g));
    expect(g.player.zone).toBe(WESTFALL);
    expect(g.player.gold).toBe(gold0 - route.fare);
    expect(g.player.taxi).toEqual(taxi0);
  });

  it('a reload in mid-flight goes on with the same route and does not pay the fare twice', () => {
    const g = hero(6, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    expect(g.dispatch({ type: 'travel', zoneId: DUN_MOROGH })).toBe(true);
    step(g, () => g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly');
    for (let i = 0; i < 400; i++) g.step();
    const before = g.zone.travel!.route!;
    const gold = g.player.gold;
    const raw = JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))) as SaveV4;
    const back = sanitizeV4(raw, defaultSave(CONTENT), CONTENT);
    expect(back.outing!.travel!.route).toEqual(before);
    const h = new Game({ seed: 6, content: CONTENT, save: back });
    expect(h.zone.travel!.route).toEqual(before);
    expect(h.player.gold).toBe(gold);
    expect(routeNow(h)).not.toBeNull();
    step(h, () => landed(h));
    expect(h.player.zone).toBe(DUN_MOROGH);
    expect(h.player.gold).toBe(gold);
  });

  it('a reload in another language plans the route again (its places are named in the first) and still lands, the fare not paid twice', () => {
    const g = hero(6, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    g.dispatch({ type: 'travel', zoneId: DUN_MOROGH });
    step(g, () => g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly');
    g.group[0].hp = 40;
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
    setLang('en', {});
    try {
      const h = new Game({ seed: 6, content: CONTENT, save: back });
      expect(h.zone.travel!.route).not.toBe(back.outing!.travel!.route);
      expect(h.zone.travel!.route!.paid).toBe(true);
      expect(h.group[0].hp).toBe(40);
      step(h, () => landed(h));
      expect(h.player.zone).toBe(DUN_MOROGH);
      expect(h.player.gold).toBe(g.player.gold);
    } finally {
      setLang('fr', null);
    }
  });
});

describe('the discovered masters (taxi) in the save', () => {
  it('a new hero knows the masters of his own zone, and nothing else', () => {
    const g = hero(1, 'humain');
    expect(g.player.taxi.length).toBeGreaterThan(0);
    expect(g.player.taxi.length).toBeLessThan(5);
  });

  it('is sanitized: unique strings, only the world’s masters, missing is empty', () => {
    const base = toSave(hero(1, 'humain').player);
    const id = CONTENT.flights!.nodes[0].id;
    expect(sanitizeV4({ ...base, taxi: [id, id, 'taxi:nope', 7, ''] }, defaultSave(CONTENT), CONTENT).taxi).toEqual([id]);
    expect(sanitizeV4({ ...base, taxi: 'x' }, defaultSave(CONTENT), CONTENT).taxi).toEqual([]);
  });

  it('a route in the save is sanitized: an unknown kind drops the whole route (the flat flight plays)', () => {
    const g = hero(6, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    g.dispatch({ type: 'travel', zoneId: DUN_MOROGH });
    for (let t = 0; !(g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly'); t += CONFIG.tickMs) g.step();
    const raw = JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))) as SaveV4;
    raw.outing!.travel!.route!.legs.push({ kind: 'teleport', ms: 5, from: 'a', to: 'b' } as never);
    const back = sanitizeV4(raw, defaultSave(CONTENT), CONTENT);
    expect(back.outing!.travel!.to).toBe(DUN_MOROGH);
    expect(back.outing!.travel!.route).toBeUndefined();
  });

  it('planZoneRoute is deterministic for the same hero and start', () => {
    const g = hero(2, 'humain', { taxi: everyMaster('alliance') });
    const a = planZoneRoute(g, g.zoneDef(), zoneById(CONTENT, DUN_MOROGH)!, 0);
    const b = planZoneRoute(g, g.zoneDef(), zoneById(CONTENT, DUN_MOROGH)!, 0);
    expect(a).toEqual(b);
    expect(DUROTAR).toBeTruthy();
  });
});

describe('a walk leg\'s points in the save (#417)', () => {
  const routed = (): SaveV4 => {
    const g = hero(6, 'humain', { taxi: everyMaster('alliance'), gold: 100_000 });
    g.dispatch({ type: 'travel', zoneId: DUN_MOROGH });
    for (let t = 0; !(g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly'); t += CONFIG.tickMs) g.step();
    return JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))) as SaveV4;
  };
  const legsOf = (raw: SaveV4) => sanitizeV4(raw, defaultSave(CONTENT), CONTENT).outing!.travel!.route!.legs;
  const withLeg = (raw: SaveV4, over: object) => { raw.outing!.travel!.route!.legs.push({ kind: 'walk', ms: 100, from: 'a', to: 'b', ...over } as never); return legsOf(raw).at(-1)!; };

  it('keeps a valid pair, rounded', () => {
    const l = withLeg(routed(), { fromAt: [1.4, -2.6], toAt: [300, 400] });
    expect(l.fromAt).toEqual([1, -3]);
    expect(l.toAt).toEqual([300, 400]);
  });
  it('drops both when one is missing, not finite or out of range', () => {
    for (const over of [{ fromAt: [1, 2] }, { toAt: [1, 2] }, { fromAt: [1, 2], toAt: [1, Infinity] }, { fromAt: [1, 2], toAt: [1, null] }, { fromAt: [1, 2], toAt: [20_001, 0] }, { fromAt: 'x', toAt: [1, 2] }]) {
      const l = withLeg(routed(), over);
      expect(l.fromAt).toBeUndefined();
      expect(l.toAt).toBeUndefined();
      expect(l.kind).toBe('walk');
      expect(l.ms).toBe(100);
    }
  });
});
