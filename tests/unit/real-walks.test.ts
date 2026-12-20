import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import type { Content } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { ghostRunMs, hearthLeftMs } from '../../src/sim/zone.ts';
import { hubSpots, lineSpots } from '../../src/sim/zone/log.ts';
import { questCamps, zonePoints } from '../../src/sim/zone/spawns.ts';
import { planQuest } from '../../src/sim/zone/quests.ts';
import { ensureLeg, finishLeg, graveyardSpot, heroAt, heroNow, homeSpot, legProgress, nearestSpot, placeSpots, provisionsOut, realWalks, vendorSpot, walkTally } from '../../src/sim/zone/walk.ts';

/*
 * (The walks over the zones' grids, issue #286, are in walk-grids.test.ts. This file pins the straight line each walk is made of and every other rule of the real walks, on the real world with its grids taken off: the world with no grid for a zone walks the straight line, one rule decided by the content.)
 *
 * The real walks (issue #285, sim/zone/walk.ts): the hero has a place in the zone and a walk costs the straight line from there to where the next step happens, at
 * Classic's run speed, on the real world (Westfall for an Alliance hero, Durotar for the Horde's). The step with no spot (40 yards where the hero stands) is pinned by the files that play in a world with no positions (`helpers/no-positions.ts`).
 */

const W = CONFIG.zone.walk as { pullRadius: number; hubRadius: number; ghostK: number; home: 'inn' | 'vendor' | 'vendor+hearth' };
const RUN = CONFIG.zone.pace.runYps;

/** The real world with no walk grids: every walk is the straight line it was in #285. */
const STRAIGHT = ((): Content => {
  const { walkGrids: _grids, ...rest } = CONTENT;
  return rest;
})();

const heroGame = (seed: number, zone = 'zone:40', race = 'humain', cls = 'Druide', over: Record<string, unknown> = {}): Game => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race, cls });
  const g = new Game({ content: STRAIGHT, seed, save: { ...save, zone, level: 18, ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

/** Plays until `done`, a game of at most `max` ms. */
function runUntil(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

/** The group on the walk to a step of this kind, the leg planned. */
const walkTo = (g: Game, kind: 'fight' | 'rare'): ReturnType<typeof ensureLeg> => {
  runUntil(g, () => g.zone.phase === 'wait');
  g.zone.track[g.zone.outing] = { kind } as (typeof g.zone.track)[number];
  g.zone.leg = null;
  return ensureLeg(g);
};

describe('where the hero stands', () => {
  it('is the zone’s inn for the hero’s side when they enter it, the flight master’s when it has no inn for them', () => {
    const g = heroGame(1);
    const zd = g.zoneDef();
    expect(realWalks(g)).toBe(true);
    const home = homeSpot(g);
    expect(home.src).toBe('inn');
    expect(zd.places!.inns!.some((i) => i.at[0] === home.at[0] && i.at[1] === home.at[1] && (!i.side || i.side === 'alliance'))).toBe(true);
    expect(heroAt(g)).toEqual(home.at);
    // Feralas' Thalanaar has no inn: an Alliance hero in Feralas far from Feathermoon's stands at its flight master. Thousand Needles has a Horde inn only and no
    // master of the Alliance's (Thalanaar's ground is Feralas, #507): since #502 an Alliance hero starts at the camp of the repairer who stands there (Synge), not at a graveyard.
    const thalanaar = CONTENT.zones.find((z) => z.id === 'zone:357')!.places!.flights.find((f) => f.name === 'Thyssiana')!;
    expect(thalanaar.side).toBe('alliance');
    expect(homeSpot(heroGame(1, 'zone:400'))).toMatchObject({ src: 'inn', name: 'Synge' });
  });

  it('keeps it through the outing and saves it with the outing: an old save without it starts at the inn', () => {
    const g = heroGame(2);
    // (20 minutes of game: since #499 this hero's first objective, a dozen Defias, is his second step, and the third comes at 12.5 min)
    runUntil(g, () => g.zone.outing >= 3 && g.zone.phase === 'wait', 20 * 60_000);
    const at = heroAt(g);
    const out = outingSave(g);
    expect(out.pos).toEqual([Math.round(at[0]), Math.round(at[1])]);
    const save = { ...toSave(g.player), outing: out };
    const clean = sanitizeV4(JSON.parse(JSON.stringify(save)), toSave(g.player));
    expect(clean.outing?.pos).toEqual(out.pos);
    const back = new Game({ content: CONTENT, seed: 2, save: clean });
    expect(heroAt(back)).toEqual([Math.round(at[0]), Math.round(at[1])]);
    // An old save: no `pos`.
    const old = JSON.parse(JSON.stringify(save));
    delete old.outing.pos;
    const g2 = new Game({ content: CONTENT, seed: 2, save: sanitizeV4(old, toSave(g.player)) });
    expect(heroAt(g2)).toEqual(homeSpot(g2).at);
  });

  it('is sanitized: a bad position is dropped, a good one rounded', () => {
    const g = heroGame(3);
    // (The first stop's objective takes several fights on a route, so the test waits for the walk to the second leg, not for a second step.)
    runUntil(g, () => g.zone.outing >= 1 && g.zone.phase === 'wait');
    const base = JSON.parse(JSON.stringify({ ...toSave(g.player), outing: outingSave(g) }));
    for (const bad of ['x', [1], [1, 2, 3], [NaN, 3], [1, Infinity], [99999, 0], null, { a: 1 }]) {
      const s = sanitizeV4({ ...base, outing: { ...base.outing, pos: bad } }, toSave(g.player));
      expect(s.outing?.pos, JSON.stringify(bad)).toBeUndefined();
    }
    expect(sanitizeV4({ ...base, outing: { ...base.outing, pos: [-9000.4, 12.6] } }, toSave(g.player)).outing?.pos).toEqual([-9000, 13]);
  });
});

describe('what a walk costs', () => {
  it('nearestSpot is the straight line to the edge of the nearest cluster, and stops there', () => {
    expect(nearestSpot([0, 0], [[1000, 0, 100, 3]])).toEqual({ d: 900, at: [900, 0] });
    expect(nearestSpot([0, 0], [[0, 100, 100, 3]])?.d).toBe(0);
    expect(nearestSpot([0, 0], [[300, 400, 0, 1], [30, 40, 0, 1]])).toEqual({ d: 50, at: [30, 40] });
    expect(nearestSpot([0, 0], [])).toBeNull();
  });

  it('is its yards over 7 a second on foot, and the mount’s factor shortens it', () => {
    for (const mount of [0, 1, 2]) {
      const g = heroGame(4, 'zone:40', 'humain', 'Druide', { mount });
      const leg = walkTo(g, 'fight');
      expect(leg.yd).toBeGreaterThanOrEqual(CONFIG.zone.pace.walkYards);
      const k = [1, 1.6, 2][mount];
      expect(stepWaitMs(g)).toBeCloseTo(((leg.yd / RUN) * 1000) / k, 3);
    }
  });

  it('puts the hero where the walk led once it is done, and the line from there to there is the progress', () => {
    const g = heroGame(5);
    const leg = walkTo(g, 'fight');
    expect(heroNow(g)).toEqual(leg.from);
    g.zone.t = stepWaitMs(g) / 2;
    expect(legProgress(g)).toBeCloseTo(0.5, 2);
    const mid = heroNow(g)!;
    expect(Math.abs(mid[0] - (leg.from[0] + leg.to[0]) / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(mid[1] - (leg.from[1] + leg.to[1]) / 2)).toBeLessThanOrEqual(1);
    finishLeg(g);
    expect(heroAt(g)).toEqual(leg.to);
  });

  it('does not walk to a place of another zone or a capital, which is the flight’s: it is played where the hero stands', () => {
    const g = heroGame(6);
    const own: [number, number, number, number] = [100, 200, 30, 2];
    expect(placeSpots(g, [{ at: [own] }, { zone: 'zone:12', at: [[5, 5, 5, 1]] }, { map: 0, at: [[9, 9, 9, 1]] }])).toEqual([own]);
    expect(placeSpots(g, [{ zone: 'zone:12', at: [[5, 5, 5, 1]] }])).toEqual([]);
  });
});

describe('the speed of a walk', () => {
  /** Plays a walk to a fight out from the start of its leg, with the game clock `speed` times faster per call of `advance`; the yards per second of game time it covered. */
  const yardsPerSecond = (mount: number, speed: number): number => {
    // (Seed 8 since 2026-12-18, issue #497: the camps are now the clusters of the spawn points in whole yards, and seed 4's leg fell to 56 yards, where the 160 ms a tick of the ×8 loop is 5 % of the walk; seed 8's is 166 yards.)
    const g = heroGame(8, 'zone:40', 'humain', 'Guerrier', { mount, level: 45 }); // (a warrior: no cast, no road shift, starts the walk)
    const leg = walkTo(g, 'fight');
    g.zone.t = 0; // (the group had walked some of the leg it was on when the test swapped it)
    let ms = 0;
    while (g.zone.phase === 'wait' && ms < 20 * 60_000) {
      g.advance(CONFIG.tickMs * speed);
      ms += CONFIG.tickMs * speed;
    }
    return leg.yd / (ms / 1000);
  };

  it('is 7 yards a second of game time on foot, 11.2 on the first mount and 14 on the epic one, at ×1 and at ×8', () => {
    for (const speed of [1, 8]) {
      expect(yardsPerSecond(0, speed)).toBeCloseTo(7, 0);
      expect(yardsPerSecond(1, speed)).toBeCloseTo(11.2, 0);
      expect(yardsPerSecond(2, speed)).toBeCloseTo(14, 0);
    }
  });
});

describe('the ordinary fights', () => {
  it('draw the monster among the ones that stand within the pull radius of the hero (the nearest ones when none does)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = heroGame(seed);
      const leg = walkTo(g, 'fight');
      if (!leg.mob) continue;
      const d = nearestSpot(leg.from, leg.mob.at!)!.d;
      expect(d).toBeLessThanOrEqual(W.pullRadius + 4_000);
      expect(leg.yd).toBeGreaterThanOrEqual(CONFIG.zone.pace.walkYards);
    }
  });
});

describe('the hubs, as the e2e stories found them', () => {
  it('a hub placed for a group quest walks to that quest’s giver, not to the nearest giver of the zone', () => {
    const g = heroGame(12);
    const zd = g.zoneDef();
    const withSpots = zd.quests.filter((q) => (q.at?.giver ?? []).some((p) => p.zone === undefined && p.at.length) && !q.minRep && !q.prev?.length);
    const def = withSpots[withSpots.length - 1];
    const was = def.group;
    try {
      (def as { group?: boolean }).group = true;
      const node = { kind: 'quest' as const, plan: planQuest(g, def) };
      expect(hubSpots(g, node)).toEqual(def.at!.giver!.flatMap((p) => (p.zone === undefined ? p.at : [])));
    } finally {
      (def as { group?: boolean }).group = was;
    }
  });
});

describe('the walk home', () => {
  const home = (mode: 'inn' | 'vendor' | 'vendor+hearth', stone: number) => {
    const g = heroGame(8);
    runUntil(g, () => g.zone.phase === 'wait');
    W.home = mode;
    g.player.hearthCd = stone;
    return g;
  };

  it('`inn`: the hero goes to the inn, by the stone when it is ready', () => {
    const was = W.home;
    try {
      const g = home('inn', 0);
      provisionsOut(g);
      expect(g.zone.phase).toBe('inn');
    } finally {
      W.home = was;
    }
  });

  it('`vendor`: the hero walks to the nearest vendor of food and drink they may use, whatever the stone, and restocks there', () => {
    const was = W.home;
    try {
      const g = home('vendor', 0);
      const from = heroAt(g);
      const v = vendorSpot(g, from)!;
      provisionsOut(g);
      expect(g.zone.phase).toBe('wait');
      expect(g.zone.leg).toMatchObject({ kind: 'home', then: 'vendor', vendor: v.name });
      expect(g.zone.leg!.yd).toBeCloseTo(Math.hypot(from[0] - v.at[0], from[1] - v.at[1]), 3);
      runUntil(g, () => g.zone.leg?.done === true || g.zone.leg?.then !== 'vendor');
      expect(heroAt(g)).toEqual([v.at[0], v.at[1]]);
    } finally {
      W.home = was;
    }
  });

  it('`vendor+hearth`: the stone to the inn when it is ready, else on foot to the vendor', () => {
    const was = W.home;
    try {
      const ready = home('vendor+hearth', 0);
      expect(hearthLeftMs(ready)).toBe(0);
      provisionsOut(ready);
      expect(ready.zone.phase).toBe('inn');
      const cooling = home('vendor+hearth', 30 * 60_000);
      provisionsOut(cooling);
      expect(cooling.zone.leg).toMatchObject({ kind: 'home', then: 'vendor' });
    } finally {
      W.home = was;
    }
  });

  it('is by default the stone, else the vendor (the owner, #282)', () => {
    expect(W.home).toBe('vendor+hearth');
  });
});

describe('death', () => {
  it('sends the ghost from the graveyard nearest the body, at +25 % run speed', () => {
    const g = heroGame(9, 'zone:14', 'orc', 'Guerrier');
    runUntil(g, () => g.zone.phase === 'wait');
    const body = heroAt(g);
    const gy = graveyardSpot(g, body);
    const yd = Math.hypot(gy[0] - body[0], gy[1] - body[1]);
    expect(ghostRunMs(g)).toBeCloseTo(((yd / RUN) * 1000) / W.ghostK, -1);
    // The graveyard is one of the zone’s own for the hero’s side, and the nearest of them.
    const list = g.zoneDef().places!.graveyards!.filter((m) => !m.side || m.side === 'horde');
    const best = Math.min(...list.map((m) => Math.hypot(m.at[0] - body[0], m.at[1] - body[1])));
    expect(yd).toBeCloseTo(best, 3);
  });
});

describe('the whole of a session', () => {
  it('keeps the hero inside the zone’s picture and tallies the walks it played, by kind', () => {
    const g = heroGame(10);
    const box = g.zoneDef().extent!.box;
    for (let i = 0; i < 20 * 60 * 50; i++) {
      g.step();
      if (i % 500 === 0 && g.mode === 'zone' && g.player.zone === 'zone:40') {
        const p = heroNow(g)!;
        expect(p[0]).toBeGreaterThan(Math.min(box[0], box[2]) - 300);
        expect(p[0]).toBeLessThan(Math.max(box[0], box[2]) + 300);
      }
    }
    const t = [...walkTally(g).values()];
    const legs = t.reduce((n, x) => n + Object.values(x.legs).reduce((a, l) => a + l.n, 0), 0);
    expect(legs).toBeGreaterThan(20);
    // The tally by zone (issue #302): the legs' yards and the ways home on foot, a vendor trip once, in the zone the walk was in.
    const yd = (pick: (x: (typeof t)[number]) => number): number => t.reduce((n, x) => n + pick(x), 0);
    const sum = (o: Record<string, { yd: number }>, skip = ''): number => Object.entries(o).reduce((n, [k, e]) => n + (k === skip ? 0 : e.yd), 0);
    expect(yd((x) => sum(x.zones))).toBeCloseTo(yd((x) => sum(x.legs)) + yd((x) => sum(x.homes, 'vendor')), 3);
    expect(Object.keys(t.reduce((o, x) => ({ ...o, ...x.zones }), {}))).toContain('zone:40');
  });

  it('replays from its seed: the same walks, the same fingerprint', () => {
    const a = heroGame(11);
    const b = heroGame(11);
    for (let i = 0; i < 5 * 60 * 50; i++) {
      a.step();
      b.step();
    }
    expect(heroAt(a)).toEqual(heroAt(b));
    expect(a.player.xp).toBe(b.player.xp);
    expect(outingSave(a)).toEqual(outingSave(b));
  });
});

describe('a quest’s kill and loot lines read the spawn grid (step 3)', () => {
  const elwynn = (): Game => heroGame(3, 'zone:12', 'humain', 'Guerrier', { level: 5 });
  const lines = (g: Game) => g.zoneDef().quests.flatMap((q) => (q.goals ?? []).filter((x) => x.kind === 'kill' || x.kind === 'loot'));
  const ids = (x: ReturnType<typeof lines>[number]): string[] => (x.kind === 'kill' ? [x.target, ...(x.credit ?? [])] : x.kind === 'loot' ? x.from.map((f) => f.mob) : []);
  const members = (g: Game, goal: ReturnType<typeof lines>[number]): number[] => {
    const set = new Set(ids(goal));
    return zonePoints(g.zoneDef()).filter((p) => set.has(p.mob.id)).map((p) => p.i);
  };

  it('walks to a camp of its target’s points, not to the importer’s place', () => {
    const g = elwynn();
    const goal = lines(g).find((x) => questCamps(g, ids(x)).some((s) => s[3] >= 2))!;
    expect(goal).toBeTruthy();
    const spots = lineSpots(g, goal);
    expect(spots).toEqual(questCamps(g, ids(goal)));
    expect(spots.every((s) => s[3] >= 2)).toBe(true);
  });

  it('walks to the lone point of a target that has only one', () => {
    const g = elwynn();
    const goal = lines(g).find((x) => members(g, x).length === 1)!;
    expect(goal).toBeTruthy();
    const pt = zonePoints(g.zoneDef()).find((p) => p.i === members(g, goal)[0])!;
    expect(lineSpots(g, goal)).toEqual([[pt.at[0], pt.at[1], 0, 1]]);
  });
});
