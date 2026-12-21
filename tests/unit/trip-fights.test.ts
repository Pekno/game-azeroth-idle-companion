import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { toSave } from '../../src/save/migrate.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { sanitizeV4 } from '../../src/save/migrate.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { death } from '../../src/sim/zone/fight.ts';
import { zoneReset } from '../../src/sim/zone/step.ts';
import { meetsOf, tripMeets } from '../../src/sim/zone/travel.ts';
import { tripTo } from '../../src/sim/zone.ts';
import { zonePoints } from '../../src/sim/zone/spawns.ts';
import { zoneById } from '../../src/content/index.ts';
import type { TravelRoute } from '../../src/sim/zone/types.ts';

/* Step 8 of #499: a trip knows what its walks will meet (nothing is played yet). */

/**
 * Where the trips go. Every camp that attacks him on sight is skirted (#514), so a way out of Durotar meets nothing on the Barrens' road at any level: a level-10 hero's way to Silverpine Forest
 * crosses one pack (59 s of fights), a level-60 hero's to Stranglethorn Vale crosses one too (68 s).
 */
const dest = (level: number): string => (level >= 40 ? 'zone:51' : 'zone:130');

/** An orc of Durotar with a trip to the Barrens, on foot (no gold for a flight): the route planned from his Town. */
const setup = (level: number, to = dest(level)): { g: Game; route: TravelRoute } => {
  const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), gold: 0 } });
  g.settings.invitePolicy = 'none';
  g.player.level = level;
  g.zone.travel = { to };
  const t = tripTo(g, zoneById(CONTENT, to)!)!;
  return { g, route: { ms: t.ms, fare: t.fare, legs: t.legs } };
};

describe('tripMeets', () => {
  it('lists the packs a crossing walk meets, each in a zone of the walk with a mark inside the trip', () => {
    const { g, route } = setup(10);
    const meets = tripMeets(g, route);
    expect(meets.length).toBeGreaterThan(0);
    const zones = new Set(route.legs.flatMap((l) => l.pieces?.map((p) => p.zone) ?? []));
    const end = route.legs.reduce((s, l) => s + l.ms, 0);
    for (const m of meets) {
      expect(zones.has(m.zone)).toBe(true);
      expect(m.points.length).toBeGreaterThan(0);
      const pts = zonePoints(zoneById(CONTENT, m.zone)!);
      for (const i of m.points) expect(pts.some((p) => p.i === i)).toBe(true);
      expect(m.at).toBeGreaterThanOrEqual(0);
      expect(m.at).toBeLessThanOrEqual(g.zone.t + end);
    }
    expect(meets.map((m) => m.at)).toEqual([...meets.map((m) => m.at)].sort((a, b) => a - b));
  });

  it('a level-60 hero’s trip meets packs only in zones the low hero meets in (his aggro range is shorter and his path bends less, so not the same points)', () => {
    // (The same way, to Stranglethorn Vale: the level-10 hero's crosses skulls, which tripMeets lists all the same.)
    const a = setup(10, dest(60));
    const b = setup(60);
    const zones = (ms: ReturnType<typeof tripMeets>): string[] => [...new Set(ms.map((m) => m.zone))].sort();
    const low = tripMeets(a.g, a.route);
    const high = tripMeets(b.g, b.route);
    expect(high.length).toBeGreaterThan(0);
    for (const z of zones(high)) expect(zones(low)).toContain(z);
    expect(high.flatMap((m) => m.points).length).toBeLessThanOrEqual(low.flatMap((m) => m.points).length);
  });

  it('is kept on the trip and rebuilt when null', () => {
    const { g, route } = setup(10);
    g.zone.travel!.route = route;
    g.zone.phase = 'travel';
    const first = meetsOf(g);
    expect(g.zone.travel!.meets).toBe(first);
    g.zone.travel!.meets = null;
    expect(meetsOf(g)).toEqual(first);
  });
});

/* Step 9 of #499: every trip fights what it crosses. */

/** The hero's trip played on, in game time: returns the time it took (ms) from the set-off, or -1 when it was not over in `max`. */
const play = (g: Game, max: number): { ms: number; fights: number; deaths: number; phases: Set<string> } => {
  const start = g.time;
  let fights = 0;
  let deaths = 0;
  let last = g.zone.phase;
  const phases = new Set<string>();
  for (let t = 0; t < max; t += 100) {
    g.advance(100);
    const p = g.zone.phase;
    phases.add(p);
    if (p === 'come' && last !== 'come') fights++;
    if (p === 'mourn' && last !== 'mourn') deaths++;
    last = p;
    if (!g.zone.travel && g.zone.phase !== 'travel' && g.player.zone === dest(g.player.level)) return { ms: g.time - start, fights, deaths, phases };
  }
  return { ms: -1, fights, deaths, phases };
};

const walker = (level: number): Game => {
  const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), gold: 0 } });
  g.settings.invitePolicy = 'none';
  g.player.level = level;
  if (level >= 40) g.player.equipment = dollOf(CONTENT, 'Voleur', level, 'purple');
  g.zone.travel = { to: dest(level) };
  return g;
};

describe('a trip that fights', () => {
  it('a level-60 hero’s trip holds for the packs in his way, kills them and lands', () => {
    const g = walker(60);
    const r = play(g, 3 * 3_600_000);
    expect(r.ms).toBeGreaterThan(0);
    expect(g.player.zone).toBe(dest(60));
    expect(r.fights).toBeGreaterThan(0);
    // Each fight of the way is one `tripFight` event, won here.
    const ev = g.takeEvents().filter((e) => e.type === 'tripFight');
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => !e.died && !e.gaveUp)).toBe(true);
    expect(r.phases.has('fight')).toBe(true);
    expect(g.zone.travel).toBeNull();
  });

  // (A level-10 hero's way to Silverpine: the path goes round every camp it can, `route.avoid`, and one pack is left.)
  it('a low hero’s trip fights what it crosses: longer than the bare walk, or ended by deaths', () => {
    const g = walker(10);
    const bare = tripTo(g, zoneById(CONTENT, dest(10))!)!.ms;
    const r = play(g, 6 * 3_600_000);
    expect(r.fights).toBeGreaterThan(0);
    expect(r.ms < 0 || r.ms > bare || r.deaths > 0).toBe(true);
  });

  it('holds at the mark of a pack, and goes on from the same mark when the fight is over', () => {
    const g = walker(60);
    let held: number | undefined;
    for (let t = 0; t < 3 * 3_600_000 && held === undefined; t += 100) {
      g.advance(100);
      held = g.zone.travel?.paused;
    }
    expect(held).toBeDefined();
    expect(g.zone.travel!.fight!.pack!.length).toBeGreaterThan(0);
    expect(['come', 'fight', 'die']).toContain(g.zone.phase);
    for (let t = 0; t < 3_600_000 && g.zone.travel?.paused !== undefined; t += 100) g.advance(100);
    expect(g.zone.travel?.paused).toBeUndefined();
    expect(g.zone.phase).toBe('travel');
    expect(g.zone.t).toBeGreaterThanOrEqual(held!);
  });

  it('a reload mid-fight keeps the trip', () => {
    const g = walker(60);
    for (let t = 0; t < 3 * 3_600_000 && g.zone.travel?.paused === undefined; t += 100) g.advance(100);
    expect(g.zone.travel?.paused).toBeDefined();
    const at = g.zone.travel!.paused!;
    const save = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
    const h = new Game({ seed: 3, content: CONTENT, save });
    expect(h.zone.travel?.to).toBe(dest(60));
    expect(h.zone.phase).toBe('travel');
    expect(h.zone.t).toBe(at);
  });
});

describe('the offline summary', () => {
  it('counts the fights of a trip crossed in an absence', () => {
    const g = walker(60);
    const r = catchUp(g, 3_600_000)!;
    expect(r.travel.fights).toBeGreaterThan(0);
    expect(r.travel.fightDeaths).toBeLessThanOrEqual(r.travel.fights);
  }, 120_000);
});

describe('a death on a trip', () => {
  it('keeps the trip below the outing’s death cap, and at the cap gives it up for the hearthstone home', () => {
    const g = walker(60);
    for (let t = 0; t < 3 * 3_600_000 && g.zone.travel?.paused === undefined; t += 100) g.advance(100);
    expect(g.zone.travel?.paused).toBeDefined();
    const lines: string[] = [];
    const say = g.say.bind(g);
    g.say = ((text: unknown, ...rest: unknown[]) => {
      if (typeof text === 'string') lines.push(text);
      return (say as (...a: unknown[]) => unknown)(text, ...rest);
    }) as typeof g.say;
    const cap = CONFIG.zone.death.outingMax;
    g.takeEvents();
    const point = g.zone.travel!.fight!.point!;
    for (let i = 1; i < cap; i++) {
      death(g);
      // The pack that killed him is passed for this trip: once back on his feet he goes around it.
      expect(g.zone.travel?.passed?.has(point)).toBe(true);
      // Below the cap the trip is kept (held at the pack, resumed after the ghost run), nobody hearths.
      expect(g.zone.travel?.to).toBe(dest(60));
      expect(g.zone.hearth).toBeFalsy();
      expect(lines).not.toContain('Tu abandonnes le voyage.');
    }
    death(g);
    expect(g.zone.travel).toBeNull();
    expect(g.zone.hearth).toBe(true);
    expect(lines).toContain('Tu abandonnes le voyage.');
    // Every death on the trip is a `tripFight` event; the last one, at the cap, gave it up.
    const ev = g.takeEvents().filter((e) => e.type === 'tripFight');
    expect(ev.map((e) => e.died)).toEqual(Array(cap).fill(true));
    expect(ev.map((e) => e.gaveUp)).toEqual([...Array(cap - 1).fill(false), true]);
  });

  it('is one fight: the trip that goes on after the ghost run says no second one', () => {
    const g = walker(60);
    for (let t = 0; t < 3 * 3_600_000 && g.zone.travel?.paused === undefined; t += 100) g.advance(100);
    g.takeEvents();
    death(g);
    for (let t = 0; t < 3_600_000 && g.zone.travel?.paused !== undefined; t += 100) g.advance(100);
    expect(g.zone.travel?.to).toBe(dest(60));
    expect(g.zone.travel?.paused).toBeUndefined();
    expect(g.takeEvents().filter((e) => e.type === 'tripFight')).toEqual([{ type: 'tripFight', died: true, gaveUp: false }]);
  });
});

describe('back from a dungeon', () => {
  it('a trip half done is still under way at the same mark after zoneReset, in the same zone, and a held meet is met again', () => {
    const g = walker(60);
    const from = g.player.zone;
    g.advance(60_000);
    expect(g.zone.travel).not.toBeNull();
    const at = g.zone.t;
    expect(at).toBeGreaterThan(0);
    zoneReset(g);
    expect(g.zone.travel?.to).toBe(dest(60));
    expect(g.zone.phase).toBe('travel');
    expect(g.zone.t).toBe(at);
    expect(g.player.zone).toBe(from);
    // Held at a pack: the hold is kept as the mark, and cleared so the pack is met again.
    for (let t = 0; t < 3 * 3_600_000 && g.zone.travel?.paused === undefined; t += 100) g.advance(100);
    const held = g.zone.travel!.paused!;
    zoneReset(g);
    expect(g.zone.travel!.paused).toBeUndefined();
    expect(g.zone.phase).toBe('travel');
    expect(g.zone.t).toBe(held);
  });

  it('an order on the track survives zoneReset', () => {
    const g = walker(60);
    g.advance(1000);
    const n = g.zone.track.length;
    expect(n).toBeGreaterThan(0);
    zoneReset(g);
    expect(g.zone.track.length).toBe(n);
  });
});
