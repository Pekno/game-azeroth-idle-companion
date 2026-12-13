import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch } from '../../../src/sim/bg/engine.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { RULES } from '../../../src/sim/bg/rules.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { PvpSide } from '../../../src/content/types.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const A = CONFIG.bg.arathi;

/** A match with the gates open and every player parked dead (out of every base), to be placed by hand. */
const make = (seed = 1) => {
  const g = game(seed);
  g.player.level = 60;
  const match = createMatch(g, DEF, arathi, seed, rollTeams(g, new Rng(seed), DEF));
  match.open = true;
  for (const p of match.players) p.state = 'dead';
  return { g, match };
};
const base = (match: Match, i: number) => match.places.filter((p) => p.kind === 'base')[i]!.id;
/** Puts `n` players of `side` standing at `place`. */
const place = (match: Match, side: PvpSide, at: string, n = 1) => {
  const free = match.players.filter((p) => p.team === side && p.state === 'dead').slice(0, n);
  for (const p of free) Object.assign(p, { state: 'idle', place: at, to: null });
  return free;
};
const run = (g: ReturnType<typeof make>['g'], match: Match, ms: number) => {
  for (let t = 0; t < ms; t += CONFIG.bg.stepMs) arathi.step(g, match, CONFIG.bg.stepMs);
};
const hold = (match: Match, side: PvpSide, ids: string[]) => { for (const id of ids) match.bases[id]!.holder = side; };

describe('Arathi Basin: the bases', () => {
  it('is the rule set of bg:3', () => {
    expect(RULES['bg:3']).toBe(arathi);
  });
  it('lets a lone side assault a neutral base in 10 s and hold it 60 s later', () => {
    const { g, match } = make();
    const b = base(match, 0);
    place(match, 'alliance', b);
    run(g, match, A.captureMs - 1000);
    expect(match.bases[b]!.assault).toBeNull();
    run(g, match, 1000);
    expect(match.bases[b]!.assault).toBe('alliance');
    expect(g.takeEvents().filter((e) => e.type === 'bgAssault')).toHaveLength(1);
    run(g, match, A.contestMs - 1000);
    expect(match.bases[b]!.holder).toBeNull();
    run(g, match, 1000);
    expect(match.bases[b]!.holder).toBe('alliance');
    expect(g.takeEvents().filter((e) => e.type === 'bgTaken')).toHaveLength(1);
  });
  it('stops the 10 s when an enemy arrives alive', () => {
    const { g, match } = make();
    const b = base(match, 1);
    place(match, 'alliance', b);
    run(g, match, 8000);
    const [foe] = place(match, 'horde', b);
    run(g, match, 30_000);
    expect(match.bases[b]!.assault).toBeNull();
    foe!.state = 'dead';
    run(g, match, 9000);
    expect(match.bases[b]!.assault).toBeNull(); // the count began again
    run(g, match, 1000);
    expect(match.bases[b]!.assault).toBe('alliance');
  });
  it('lets the holder who stands alone 10 s retake a contested base at once', () => {
    const { g, match } = make();
    const b = base(match, 2);
    hold(match, 'horde', [b]);
    Object.assign(match.bases[b]!, { assault: 'alliance', left: 40_000 });
    place(match, 'horde', b);
    run(g, match, A.captureMs - 1000);
    expect(match.bases[b]!.assault).toBe('alliance');
    run(g, match, 1000);
    expect(match.bases[b]!.assault).toBeNull();
    expect(match.bases[b]!.holder).toBe('horde');
    expect(g.takeEvents().filter((e) => e.type === 'bgDefended')).toHaveLength(1);
  });
  it('lets the assault run to its end when nobody stands there', () => {
    const { g, match } = make();
    const b = base(match, 3);
    Object.assign(match.bases[b]!, { assault: 'horde', left: 5000 });
    run(g, match, 5000);
    expect(match.bases[b]!.holder).toBe('horde');
    expect(match.dirty).toBe(true);
  });
});

describe('Arathi Basin: the score', () => {
  const race = (a: number, h: number) => {
    const { g, match } = make();
    const ids = match.places.filter((p) => p.kind === 'base').map((p) => p.id);
    hold(match, 'alliance', ids.slice(0, a));
    hold(match, 'horde', ids.slice(5 - h));
    let t = 0;
    while (!arathi.winner(match) && t < 3_600_000) { run(g, match, 1000); t += 1000; }
    return { min: t / 60_000, winner: arathi.winner(match) };
  };
  it('takes 3 bases against 2 to 2,000 in about 20 minutes', () => {
    const r = race(3, 2);
    expect(r.winner).toBe('alliance');
    expect(r.min).toBeGreaterThanOrEqual(19);
    expect(r.min).toBeLessThanOrEqual(21);
  });
  it('takes 4 bases against 1 in about 10 minutes', () => {
    const r = race(4, 1);
    expect(r.winner).toBe('alliance');
    expect(r.min).toBeGreaterThanOrEqual(9);
    expect(r.min).toBeLessThanOrEqual(11);
  });
  it('pays 30 a second for five bases', () => {
    const { g, match } = make();
    hold(match, 'horde', match.places.filter((p) => p.kind === 'base').map((p) => p.id));
    run(g, match, 10_000);
    expect(match.score.horde).toBe(300);
    expect(match.score.alliance).toBe(0);
  });
});

describe('Arathi Basin: the good move', () => {
  it('defends an own base assaulted that he reaches in time, and not one he cannot', () => {
    const { match } = make();
    const [b0, b1] = [base(match, 0), base(match, 1)];
    const [p] = place(match, 'alliance', b0);
    hold(match, 'alliance', [b0, b1]);
    Object.assign(match.bases[b1]!, { assault: 'horde', left: 60_000 });
    expect(arathi.goodMove(match, p!)).toBe(b1);
    match.bases[b1]!.left = 1;
    expect(arathi.goodMove(match, p!)).not.toBe(b1);
  });
  it('attacks the enemy base with the fewest defenders while his side holds fewer than 3', () => {
    const { match } = make();
    const ids = match.places.filter((p) => p.kind === 'base').map((p) => p.id);
    const [p] = place(match, 'alliance', 'start:alliance');
    hold(match, 'horde', ids);
    [3, 2, 1, 4, 5].forEach((n, i) => place(match, 'horde', ids[i]!, n));
    expect(arathi.goodMove(match, p!)).toBe(ids[2]);
  });
  it('goes to his own base with the fewest defenders once his side holds 3', () => {
    const { match } = make();
    const ids = match.places.filter((p) => p.kind === 'base').map((p) => p.id);
    const [p] = place(match, 'alliance', ids[4]!);
    hold(match, 'alliance', ids.slice(0, 3));
    place(match, 'alliance', ids[0]!, 3);
    place(match, 'alliance', ids[1]!, 2);
    expect(arathi.goodMove(match, p!)).toBe(ids[2]);
  });
  it('keeps the last `hold` (2) standing at an own held base there, while a third is free to attack', () => {
    const { match } = make();
    const ids = match.places.filter((p) => p.kind === 'base').map((p) => p.id);
    hold(match, 'alliance', [ids[0]!]);
    const [p] = place(match, 'alliance', ids[0]!);
    expect(arathi.goodMove(match, p!)).toBe(ids[0]);
    const [q] = place(match, 'alliance', ids[0]!);
    expect(CONFIG.bg.arathi.hold).toBe(2);
    expect(arathi.goodMove(match, q!)).toBe(ids[0]);
    const [r] = place(match, 'alliance', ids[0]!);
    expect(arathi.goodMove(match, r!)).not.toBe(ids[0]);
  });
  it('keeps the last one standing at a base his side is assaulting there too', () => {
    const { match } = make();
    const ids = match.places.filter((p) => p.kind === 'base').map((p) => p.id);
    Object.assign(match.bases[ids[0]!]!, { assault: 'alliance', left: 40_000 });
    const [p] = place(match, 'alliance', ids[0]!);
    expect(arathi.goodMove(match, p!)).toBe(ids[0]);
  });
  it('raises the dead at the holder\'s graveyard', () => {
    const { match } = make();
    const b = match.places.find((p) => p.kind === 'base')!;
    expect(arathi.graveyardSide(match, b)).toBeNull();
    match.bases[b.id]!.holder = 'horde';
    expect(arathi.graveyardSide(match, b)).toBe('horde');
    expect(arathi.graveyardSide(match, match.places.find((p) => p.id === 'start:alliance')!)).toBe('alliance');
  });
});

describe('Arathi Basin: counters and the near victory', () => {
  it('credits the players standing at a base with its assault, and with its defence', () => {
    const { g, match } = make();
    const b = base(match, 0);
    const here = place(match, 'alliance', b, 2);
    run(g, match, A.captureMs);
    expect(here.map((p) => p.feats[0])).toEqual([1, 1]);
    run(g, match, A.contestMs);
    expect(match.bases[b]!.holder).toBe('alliance');
    // The horde retakes it (an assault), then the holder alone defends it.
    for (const p of here) p.state = 'dead';
    const foes = place(match, 'horde', b);
    run(g, match, A.captureMs);
    expect(foes[0]!.feats[0]).toBe(1);
    foes[0]!.state = 'dead';
    const back = place(match, 'alliance', b);
    run(g, match, A.captureMs);
    expect(back[0]!.feats[1]).toBe(1);
    expect(match.players.filter((p) => p.feats[1] > 0)).toEqual([back[0]]);
  });
  it('says bgNear once a side, the first time its score reaches nearWin', () => {
    const { g, match } = make();
    match.score.alliance = A.nearWin - 1;
    run(g, match, 1000);
    expect(g.takeEvents().filter((e) => e.type === 'bgNear')).toHaveLength(0);
    match.score.alliance = A.nearWin;
    run(g, match, 1000);
    match.score.horde = A.nearWin + 5;
    run(g, match, 3000);
    const ev = g.takeEvents().filter((e) => e.type === 'bgNear');
    expect(ev.map((e) => (e as { side: string }).side)).toEqual(['alliance', 'horde']);
  });
});
