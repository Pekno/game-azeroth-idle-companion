import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// These tests pin the step with no spot (40 yards where the hero stands, the way home as the road walked out) and the road's geometry: they play in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { createPlayer } from '../../src/sim/player.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { statOf } from '../../src/sim/stats.ts';
import { hearthBlocked, hearthLeftMs, homeMs, innLeg, innLegOf, walkHome } from '../../src/sim/zone.ts';


/*
 * The way home (v121): the Hearthstone has Classic's hour of cooldown (world.hearthstone.cooldownMs, laid when it is cast); with it
 * on cooldown, the group walks the road back instead of casting: since #42 the road it walked out (zone.ts `walked`, every walk between
 * two pulls), at the hero's pace (a mount shortens it as it does the road's walks). A long enough outing always ends on a ready stone.
 */

const COOLDOWN = CONTENT.hearthstone.cooldownMs;
const I = CONFIG.zone.inn;
const WAIT = CONFIG.zone.pace.waitMs;

/** A level-18 druid in Westfall (a doll of blues), (its track set by hand, `steps` fights: a route has no fixed length). */
const heroGame = (seed: number, steps = 5, over: Record<string, unknown> = {}) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
  const g = new Game({ content: CONTENT, seed, save: { ...save, zone: 'zone:40', level: 18, equipment: dollOf(CONTENT, 'Druide', 18, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: steps }, () => ({ kind: 'fight' as const }));
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 5 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

/**
 * The outing's last step to play: the group is at the end of the track with a fight left, and the hearthstone hasn't been asked for;
 * the road of the steps before it walked out, one walk each (the last one's walk is played).
 */
const toLastStep = (g: Game): void => {
  const last = g.zone.track.length - 1;
  g.zone.track[last] = { kind: 'fight' };
  Object.assign(g.zone, { outing: last, task: null, walked: last * WAIT });
};

/** Plays the outing out to the start of the way home; the events of it. */
const goHome = (g: Game): SimEvent[] => {
  // (On the walk between two steps first: jumping the track under a step's event, a giver's offer, would leave it no plan.)
  runUntil(g, () => g.zone.phase === 'wait');
  g.takeEvents();
  toLastStep(g);
  const seen: SimEvent[] = [];
  runUntil(g, () => {
    seen.push(...g.takeEvents());
    return g.zone.phase === 'inn';
  });
  seen.push(...g.takeEvents());
  return seen;
};

const legs = (events: SimEvent[]): string[] => events.flatMap((e) => (e.type === 'inn' ? [e.leg] : []));

describe('the walk between two pulls (#105)', () => {
  it('is 40 yards at Classic’s run speed, 7 yards a second: 5.7 s on foot, 3.6 s on the first mount, 2.9 s on the epic one', () => {
    expect(CONFIG.zone.pace).toMatchObject({ walkYards: 40, runYps: 7 });
    expect(WAIT).toBe(5714);
    expect([0, 1, 2].map((mount) => Math.round(stepWaitMs(heroGame(1, 5, { mount }))))).toEqual([5714, 3571, 2857]);
  });

  it('lasts that long on the road: from a standstill, the first step comes after the walk', () => {
    const g = heroGame(14);
    expect(g.zone.phase).toBe('wait');
    let t = 0;
    for (; g.zone.phase === 'wait'; t += CONFIG.tickMs) g.step();
    expect(t).toBeCloseTo(WAIT, -2);
  });

  it('the road walked out adds a whole walk each time (the loot window’s share too), and a new outing starts at 0', () => {
    const g = heroGame(15, 5);
    g.player.hearthCd = COOLDOWN - 60_000;
    let walked = 0;
    runUntil(g, () => {
      walked = g.zone.walked;
      return g.zone.phase === 'inn';
    }, 20 * 60_000);
    expect(walked).toBeGreaterThanOrEqual(3 * WAIT - 1);
    expect(Math.abs(walked / WAIT - Math.round(walked / WAIT))).toBeLessThan(1e-6);
    // Walked back at the hero's pace on foot: the same road.
    expect(g.zone.walk).toBe(Math.round(walked));
    runUntil(g, () => g.zone.phase === 'wait', 20 * 60_000);
    expect(g.zone.walked).toBeLessThan(WAIT);
  }, 60_000);
});

describe('a ready stone', () => {
  it('is cast as before: the hearth leg, the cooldown laid, nothing to walk', () => {
    const g = heroGame(1);
    expect(hearthLeftMs(g)).toBe(0);
    const ev = goHome(g);
    expect(legs(ev)).toEqual(['hearth']);
    expect(g.zone.walk).toBe(0);
    expect(walkHome(g)).toBeNull();
    expect(innLegOf(g).leg).toBe('hearth');
    expect(homeMs(g.zone)).toBe(I.hearthMs);
    expect(g.player.hearthCd).toBe(COOLDOWN);
    expect(statOf(g, 'hearths')).toBe(1);
    expect(statOf(g, 'walksHome')).toBe(0);
  });

  it('the cooldown is the Hearthstone’s own, an hour of game time, and runs down wherever the hero is', () => {
    expect(COOLDOWN).toBe(3_600_000);
    const g = heroGame(2);
    g.player.hearthCd = COOLDOWN;
    for (let t = 0; t < 10_000; t += CONFIG.tickMs) g.step();
    expect(hearthLeftMs(g)).toBe(COOLDOWN - 10_000);
  });
});

describe('a stone on its cooldown', () => {
  it('a 5-step outing right after a cast walks home: the walk leg, the road walked out (a walk a step here), then the night', () => {
    const g = heroGame(3);
    g.player.hearthCd = COOLDOWN - 60_000;
    const ev = goHome(g);
    expect(legs(ev)).toEqual(['walk']);
    const steps = g.zone.outing;
    expect(steps).toBe(5);
    // 5 walks of 40 yards at 7 yards a second: 28.6 s of walk, no cast, and the cooldown is not laid again.
    expect(g.zone.walk).toBe(steps * WAIT);
    expect(g.zone.walk).toBe(28_570);
    expect(homeMs(g.zone)).toBe(28_570);
    expect(innLegOf(g)).toEqual({ leg: 'walk', p: 0 });
    expect(walkHome(g)).toEqual({ steps: 5, leftMs: 28_570 });
    expect(g.player.hearthCd).toBeLessThanOrEqual(COOLDOWN - 60_000);
    expect(statOf(g, 'walksHome')).toBe(1);
    expect(statOf(g, 'hearths')).toBe(0);
    // Half way, then the night after the walk, and the walk back out after it.
    const seen: SimEvent[] = [];
    runUntil(g, () => {
      seen.push(...g.takeEvents());
      return g.zone.t >= 14_285;
    });
    expect(walkHome(g)!.leftMs).toBeCloseTo(14_285, -2);
    expect(innLeg(g.zone).leg).toBe('walk');
    runUntil(g, () => {
      seen.push(...g.takeEvents());
      return g.zone.phase === 'wait';
    });
    expect(legs(seen)).toEqual(['stay', 'back']);
    expect(g.zone.walk).toBe(0);
    expect(walkHome(g)).toBeNull();
  });

  it('a 60 % mount shortens the walk by that much, a 100 % one by half', () => {
    const walks = [0, 1, 2].map((mount) => {
      const g = heroGame(3, 5, { mount });
      g.player.hearthCd = COOLDOWN - 60_000;
      goHome(g);
      return g.zone.walk;
    });
    expect(walks[0]).toBe(5 * WAIT);
    expect(walks[1]).toBe(Math.round((5 * WAIT) / 1.6));
    expect(walks[2]).toBe((5 * WAIT) / 2);
    expect(walks[1]).toBeLessThan(walks[0]);
    // The road's own walk between two pulls (mount.ts stepWaitMs), the same factor.
    const g = heroGame(3, 5, { mount: 1 });
    expect(stepWaitMs(g)).toBe(WAIT / 1.6);
  });

  it('the longer the road walked out, the longer the walk: 10 steps walk twice the 5', () => {
    const g = heroGame(4, 10);
    g.player.hearthCd = COOLDOWN - 60_000;
    goHome(g);
    expect(g.zone.walk).toBe(10 * WAIT);
  });

  it('a manual cast is refused with the minutes left, rounded up; the automatic returns go on foot', () => {
    const g = heroGame(5);
    g.player.hearthCd = 23 * 60_000 - 1;
    expect(hearthBlocked(g)).toBe('Ta pierre de foyer n’est pas prête (23 min).');
    g.player.hearthCd = 22 * 60_000 + 1;
    expect(hearthBlocked(g)).toBe('Ta pierre de foyer n’est pas prête (23 min).');
    g.player.hearthCd = 22 * 60_000;
    expect(hearthBlocked(g)).toBe('Ta pierre de foyer n’est pas prête (22 min).');
    expect(g.dispatch({ type: 'hearth' })).toBe(false);
    expect(g.zone.hearth).toBe(false);
    g.player.hearthCd = 0;
    expect(hearthBlocked(g)).toBeNull();
    expect(g.dispatch({ type: 'hearth' })).toBe(true);
    expect(g.zone.hearth).toBe(true);
    // Out of provisions with the stone on cooldown: home on foot, not a stay on the road.
    const h = heroGame(6, 10, { supplies: { food: 0, drink: 0, potion: 0, mana: 0 }, hearthWhenOut: true });
    h.player.hearthCd = COOLDOWN - 60_000;
    h.zone.outing = 3;
    h.zone.task = null;
    runUntil(h, () => h.zone.phase === 'inn');
    expect(h.zone.walk).toBeGreaterThan(0);
  });

  it('the stone ready again after the hour: the next outing is cast', () => {
    const g = heroGame(7);
    g.player.hearthCd = 1000;
    for (let t = 0; t < 1000; t += CONFIG.tickMs) g.step();
    expect(hearthLeftMs(g)).toBe(0);
    expect(legs(goHome(g))).toEqual(['hearth']);
  });

  it('a string of short outings walks home every other time, and a long one ends on a ready stone', () => {
    // (Seed 9: with the retreat (#573) seed 8's hour ends an outing as the stone comes ready, which casts it before the test's own way home.)
    const g = heroGame(9);
    const ways: string[] = [];
    for (let k = 0; k < 3; k++) {
      ways.push(...legs(goHome(g)));
      runUntil(g, () => g.zone.phase === 'wait');
    }
    // Cast first (ready), then the hour has not gone by: on foot.
    expect(ways).toEqual(['hearth', 'walk', 'walk']);
    // Within the hour (Classic's cooldown) it is ready again. (A track too long to end meanwhile: an outing that ended by itself once the stone is ready would cast it again.)
    g.zone.track = Array.from({ length: 5000 }, () => ({ kind: 'fight' as const }));
    g.zone.outing = 0;
    for (let t = 0; hearthLeftMs(g) > 0; t += 1000) {
      expect(t).toBeLessThanOrEqual(COOLDOWN);
      g.step(1000);
    }
    // The first way home with the stone ready: the outing under way may end by itself (its quests done) before one is forced.
    const seen: SimEvent[] = [];
    g.takeEvents();
    runUntil(g, () => {
      seen.push(...g.takeEvents());
      return g.zone.phase === 'wait';
    });
    const own = legs(seen).filter((l) => l === 'hearth' || l === 'walk');
    expect(own.length ? own : legs(goHome(g))).toEqual(['hearth']);
  }, 60_000);
});

describe('the cooldown in the save', () => {
  it('survives a round trip, whole ms, 0 when ready; garbage is coerced', () => {
    const g = heroGame(9);
    g.player.hearthCd = 1_234_567.6;
    const s = toSave(g.player);
    expect(s.hearthCd).toBe(1_234_568);
    const back = new Game({ content: CONTENT, seed: 9, save: s });
    expect(hearthLeftMs(back)).toBe(1_234_568);
    expect(toSave(heroGame(9).player).hearthCd).toBe(0);
    const base = toSave(g.player);
    expect(sanitizeV4({ hearthCd: 90_000.4 }, base).hearthCd).toBe(90_000);
    expect(sanitizeV4({ hearthCd: -5 }, base).hearthCd).toBe(0);
    expect(sanitizeV4({ hearthCd: 'x' }, base).hearthCd).toBe(0);
    expect(sanitizeV4({}, base).hearthCd).toBe(0);
    expect(sanitizeV4({ hearthCd: 1e12 }, base).hearthCd).toBe(24 * 3_600_000);
    expect(createPlayer(CONTENT, { ...base, hearthCd: 5000 }).hearthCd).toBe(5000);
  });

  it('the way home on foot under way is saved and resumes where it was', () => {
    const g = heroGame(10);
    g.player.hearthCd = COOLDOWN - 60_000;
    goHome(g);
    runUntil(g, () => g.zone.t >= 1000);
    const out = outingSave(g);
    expect(out).toMatchObject({ state: 'inn', walk: 28_570, walked: 28_570 });
    const save = { ...toSave(g.player), outing: out };
    expect(sanitizeV4(save, toSave(g.player)).outing).toMatchObject({ state: 'inn', walk: 28_570, walked: 28_570 });
    const back = new Game({ content: CONTENT, seed: 10, save });
    expect(back.zone.phase).toBe('inn');
    expect(back.zone.walk).toBe(28_570);
    expect(innLegOf(back).leg).toBe('walk');
    // A stone cast has no walk in the save.
    const c = heroGame(11);
    goHome(c);
    expect(outingSave(c).walk).toBeUndefined();
  });
});

describe('the absence', () => {
  it('the offline catch-up walks home too: casting when the stone is ready, walking while it is not', () => {
    const g = heroGame(12, 5);
    const casts0 = statOf(g, 'hearths');
    const r = catchUp(g, 2 * 3_600_000);
    expect(r).not.toBeNull();
    const casts = statOf(g, 'hearths') - casts0;
    const walks = statOf(g, 'walksHome');
    // An outing of 5 steps lasts minutes: over two hours the stone goes ready again a couple of times, and the outings between walk.
    expect(walks).toBeGreaterThan(0);
    expect(casts).toBeGreaterThan(0);
    expect(casts).toBeLessThanOrEqual(3);
    expect(r!.outings).toBeGreaterThanOrEqual(walks + casts - 1);
    expect(g.player.hearthCd).toBeLessThanOrEqual(COOLDOWN);
  }, 60_000);

  it('the walk home is the same in the headless pilot: the same game at the same seed', () => {
    const a = heroGame(13);
    const b = heroGame(13);
    catchUp(a, 30 * 60_000);
    catchUp(b, 30 * 60_000);
    expect(statOf(a, 'walksHome')).toBe(statOf(b, 'walksHome'));
    expect(a.player.hearthCd).toBe(b.player.hearthCd);
  }, 30_000);
});
