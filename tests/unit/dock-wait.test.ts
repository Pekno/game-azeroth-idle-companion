import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { boardWaitMs, crossing, dockState, type Ordinary, type Place } from '../../src/sim/zone/transport.ts';
import { nextErrand, startTrip, tripLeg } from '../../src/sim/zone/errand.ts';
import { heroDock, legLeft, walkTally } from '../../src/sim/zone.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { walkLine, walkWords } from '../../src/render/zone-marks.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { veteranSave } from './helpers/gear.ts';

/* The wait at the dock (issue #307): a pure function of the game clock, the world's period and the dock's times. */

const T = CONTENT.transports!;
const byId = (n: number) => T.find((t) => t.id === `transport:${n}`)!;
const free: Ordinary = (a, b) => (a.zone && a.zone === b.zone ? 0 : 6000);
const at = (map: number, zone?: string): Place => ({ map, zone, at: [0, 0] });

describe('boardWaitMs', () => {
  const t = byId(176310); // Menethil and Auberdine: arrives 0 at Menethil, leaves 60 s later
  const d0 = t.docks[0];
  const d1 = t.docks[1];

  it('is the time to the next departure, on named cases', () => {
    const stay0 = d0.departMs - d0.arriveMs;
    expect(stay0).toBe(60_000);
    // At the arrival the boat is docked and leaves in its whole stop; boarding while it stands waits out the stop.
    expect(boardWaitMs(t, 0, 0)).toBe(stay0);
    expect(dockState(t, 0, 0)).toEqual({ docked: true, toArriveMs: 0, toDepartMs: stay0 });
    expect(boardWaitMs(t, 0, 20_000)).toBe(stay0 - 20_000);
    // At the departure there is no wait; a millisecond later the boat is gone for the rest of the cycle.
    expect(boardWaitMs(t, 0, d0.departMs)).toBe(0);
    expect(boardWaitMs(t, 0, d0.departMs + 1)).toBe(t.periodMs - 1);
    expect(dockState(t, 0, d0.departMs + 1).docked).toBe(false);
    expect(dockState(t, 0, d0.departMs + 1).toArriveMs).toBe(t.periodMs - d0.departMs - 1);
    // The cycle repeats: the same phase, a period or ten later (the other dock too).
    for (const k of [1, 10, 1000]) {
      expect(boardWaitMs(t, 0, 12_345 + k * t.periodMs)).toBe(boardWaitMs(t, 0, 12_345));
      expect(boardWaitMs(t, 1, 99_999 + k * t.periodMs)).toBe(boardWaitMs(t, 1, 99_999));
    }
    expect(boardWaitMs(t, 1, d1.arriveMs)).toBe(d1.departMs - d1.arriveMs);
    expect(boardWaitMs(t, 1, d1.departMs)).toBe(0);
    expect(dockState(t, 1, d1.arriveMs - 1).toArriveMs).toBe(1);
  });

  it('stays within [0, period) for every transport, dock and time, and the wait ends on a departure', () => {
    for (const tr of T) {
      for (const end of [0, 1] as const) {
        for (let at = 0; at < 4 * tr.periodMs; at += 4_321) {
          const w = boardWaitMs(tr, end, at);
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThan(tr.periodMs);
          expect((((at + w - tr.docks[end].departMs) % tr.periodMs) + tr.periodMs) % tr.periodMs).toBe(0);
          const since = (((at - tr.docks[end].arriveMs) % tr.periodMs) + tr.periodMs) % tr.periodMs;
          expect(dockState(tr, end, at).docked).toBe(since < tr.docks[end].departMs - tr.docks[end].arriveMs);
        }
      }
    }
  });

  it('is the same on a second call: no stream', () => {
    const a = T.map((tr) => [0, 1].map((e) => boardWaitMs(tr, e as 0 | 1, 777_777)));
    const b = T.map((tr) => [0, 1].map((e) => boardWaitMs(tr, e as 0 | 1, 777_777)));
    expect(a).toEqual(b);
  });
});

describe('the route prices the wait it will really have', () => {
  const alliance = game(1, { zone: 'zone:12' });
  const only = (ids: number[]) => Object.create(alliance, { content: { value: { ...alliance.content, transports: ids.map(byId) } } });

  it('adds the wait at the time of arrival at the dock, and the ride is the world\'s', () => {
    const g = only([176310]);
    const t = byId(176310);
    const seen = new Set<number>();
    for (const start of [0, 10_000, 70_000, 200_000, 295_000]) {
      const c = crossing(g, at(0, 'zone:12'), at(1, 'zone:12x'), free, start)!;
      const r = c.rides[0];
      // The hero reaches the dock after the flat 6 s walk (the ordinary means), and waits for the next departure.
      expect(r.wait).toBe(boardWaitMs(t, 0, start + 6000));
      expect(r.ms).toBe(t.rideMs[0]);
      expect(r.at).toBe(6000 + r.wait);
      expect(r.dockAt).toBeGreaterThanOrEqual(r.at - r.wait);
      expect(r.dockAt).toBeLessThanOrEqual(r.at);
      // The departure on the clock is the dock's.
      expect((((start + r.at - t.docks[0].departMs) % t.periodMs) + t.periodMs) % t.periodMs).toBe(0);
      expect(c.ms).toBe(r.at + r.ms + 6000);
      seen.add(r.wait);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('takes the transport that leaves sooner when the one that rides shorter would be missed', () => {
    // Two boats serve Kalimdor from the Alliance side; the choice follows the clock, never a mean.
    const g = only([176310, 176244]);
    const picks = new Set<string>();
    for (let start = 0; start < 400_000; start += 5_000) picks.add(crossing(g, at(0, 'zone:12'), at(1, 'zone:12x'), free, start)!.rides.map((r) => r.transport).join());
    expect(picks.size).toBeGreaterThan(0);
    for (let start = 0; start < 400_000; start += 25_000) {
      const best = crossing(g, at(0, 'zone:12'), at(1, 'zone:12x'), free, start)!;
      for (const id of [176310, 176244]) {
        const alone = crossing(only([id]), at(0, 'zone:12'), at(1, 'zone:12x'), free, start);
        if (alone) expect(best.ms).toBeLessThanOrEqual(alone.ms);
      }
    }
  });
});

describe('the trip waits at the dock', () => {
  const hero = (seed = 3) => game(seed, { zone: CONTENT.zones.find((z) => z.name === 'Durotar')!.id, race: 'orc', cls: 'Guerrier', level: 5 } as never);
  const plan = (g: ReturnType<typeof hero>) => tripLeg(g, { ...nextErrand(g)!, key: 'map:0', map: 0 })!;

  it('plans the same trip at the same game time and another one at another', () => {
    const a = hero();
    const b = hero();
    expect(JSON.stringify(plan(a).trip)).toBe(JSON.stringify(plan(b).trip));
    const waits = new Set<number>();
    for (const t of [0, 31_000, 77_000, 143_000, 221_000]) {
      const g = hero();
      g.time = t;
      const trip = plan(g).trip!;
      const [out, back] = trip.rides!;
      waits.add(out.wait);
      for (const r of [out, back]) {
        const tr = T.find((x) => x.id === r.transport)!;
        const end = tr.docks[1].name === r.dock ? 0 : 1;
        expect(r.ms).toBe(tr.rideMs[end]);
        expect(r.wait).toBeGreaterThanOrEqual(0);
        expect(r.wait).toBeLessThan(tr.periodMs);
        // The hero's departure, on the game's clock, is the dock's.
        const abs = t + r.at;
        expect((((abs - tr.docks[end].departMs) % tr.periodMs) + tr.periodMs) % tr.periodMs).toBe(0);
      }
      expect(back.at - back.wait).toBeGreaterThan(out.at + out.ms);
      expect(trip.ms).toBeGreaterThan(out.wait + out.ms + back.wait + back.ms);
    }
    expect(waits.size).toBeGreaterThan(1);
  });

  it('says the wait, then the crossing, with the time left, and the scene state follows the clock of the leg', () => {
    const g = hero();
    const leg = plan(g);
    g.zone.leg = leg;
    g.zone.phase = 'wait';
    const r = leg.trip!.rides![0];
    const kind = r.kind === 'ship' ? 'bateau' : 'zeppelin';
    // Before the wait: on the walk to the dock.
    g.zone.t = Math.max(0, r.at - r.wait - 1);
    expect(heroDock(g)).toBeNull();
    // Waiting: the transport is away, then docked (when the wait is longer than its stop).
    g.zone.t = r.at - r.wait;
    const w0 = legLeft(g)!;
    expect(w0.ride).toMatchObject({ boarding: true, kind: r.kind, dock: r.dock });
    expect(w0.ride!.leftMs).toBe(r.wait);
    expect(walkWords(w0)).toBe(`En attente du ${kind} pour ${r.dock}`);
    expect(walkLine(w0)).toMatch(new RegExp(`^En attente du ${kind} pour ${r.dock} · \\d+( min \\d\\d)? s$`));
    expect(heroDock(g)!.phase).toBe(r.dockAt > r.at - r.wait ? 'away' : 'docked');
    if (r.dockAt > r.at - r.wait) expect(heroDock(g)!.comesIn).toBe(r.dockAt - (r.at - r.wait));
    g.zone.t = r.at - 1;
    expect(heroDock(g)!.phase).toBe('docked');
    expect(heroDock(g)!.leavesIn).toBe(1);
    // Under way: the ride's time left.
    g.zone.t = r.at + 1000;
    const w1 = legLeft(g)!;
    expect(w1.ride).toMatchObject({ boarding: false, leftMs: r.ms - 1000 });
    expect(walkWords(w1)).toBe(`En ${r.kind === 'ship' ? 'bateau' : 'zeppelin'} vers ${r.dock}`);
    expect(heroDock(g)).toMatchObject({ phase: 'sailing', leftMs: r.ms - 1000 });
    // Off it: no dock, the walk goes on.
    g.zone.t = r.at + r.ms;
    expect(heroDock(g)).toBeNull();
  });

  it('plays the same trip with the same waits on a replay', () => {
    const vet = veteranSave(CONTENT);
    const live = game(12, vet);
    simulate(live, 60 * 60_000, { quests: 'now', acceptInvites: true });
    const again = replay({ seed: 12, content: CONTENT, save: vet }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(JSON.stringify([...walkTally(again)])).toBe(JSON.stringify([...walkTally(live)]));
  });

  it('is completed by the offline catch-up, wait included, with no scene', () => {
    const g = hero();
    const leg = plan(g);
    startTrip(g, leg);
    const rides = leg.trip!.rides!;
    const waited = rides.reduce((s, r) => s + r.wait, 0);
    expect(waited).toBeGreaterThanOrEqual(0);
    const rep = catchUp(g, 60 * 60_000);
    expect(rep).not.toBeNull();
    const tally = [...walkTally(g).values()].map((x) => x.legs.trip).filter(Boolean);
    expect(tally.reduce((s, x) => s + (x!.rides ?? 0), 0)).toBeGreaterThanOrEqual(2);
    expect(tally.reduce((s, x) => s + (x!.waitMs ?? 0), 0)).toBeGreaterThanOrEqual(waited);
  });
});
