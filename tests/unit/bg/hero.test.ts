import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { createMatch } from '../../../src/sim/bg/engine.ts';
import { arathi } from '../../../src/sim/bg/arathi.ts';
import { fightsStep } from '../../../src/sim/bg/fights.ts';
import { bgEnd, bgOrder, bgStep } from '../../../src/sim/bg/hero.ts';
import { killPaid, scorePaid } from '../../../src/sim/bg/honor.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import type { Match } from '../../../src/sim/bg/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import { renownStep } from '../../../src/sim/guild.ts';
import { killHonor, personRank } from '../../../src/sim/honor.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { statOf } from '../../../src/sim/stats.ts';
import { CONTENT, game } from '../helpers/content.ts';

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;
const B = CONFIG.bg;

/** A hero of 60 put in a match by `createMatch` (no queue yet): the match is the game's, its mode 'bg'. */
const enter = (seed: number): { g: Game; match: Match } => {
  const g = game(seed);
  g.player.level = 60;
  const match = createMatch(g, DEF, arathi, seed, rollTeams(g, new Rng(seed), DEF));
  g.match = match;
  g.mode = 'bg';
  return { g, match };
};
/** `ms` of game time in the chunks `advance` takes (or until the match is over). */
const run = (g: Game, ms: number, untilOver = false): void => {
  for (let t = 0; t < ms && !(untilOver && !g.match); t += 10_000) g.advance(10_000);
};
const me = (match: Match) => match.players.find((p) => p.me)!;
const baseIds = (match: Match) => match.places.filter((p) => p.kind === 'base').map((p) => p.id);
/** The gates open, everyone parked dead, to be placed by hand. */
const open = (match: Match): void => {
  match.open = true;
  match.openedAt = B.prepMs;
  match.time = B.prepMs;
  for (const p of match.players) p.state = 'dead';
};
const other = (match: Match) => (match.hero === 'alliance' ? 'horde' : 'alliance');
const place = (match: Match, side: string, at: string, n: number, hero = false) => {
  const list = match.players.filter((p) => p.team === side && p.state === 'dead' && (hero ? p.me : !p.me)).slice(0, n);
  for (const p of list) Object.assign(p, { state: 'idle', place: at, hp: 100, mana: 100, to: null });
  return list;
};

describe('the hero in a match', () => {
  it('plays a match to its end through advance; the road waits and resumes', () => {
    const { g, match } = enter(3);
    const z = g.zone;
    const t0 = z.t;
    const phase = z.phase;
    run(g, 130_000);
    expect(g.mode).toBe('bg');
    expect(z.t).toBe(t0);
    expect(z.phase).toBe(phase);
    expect(me(match).state).not.toBe('prep');
    run(g, 90 * 60_000, true);
    expect(g.match).toBeNull();
    expect(g.mode).toBe('zone');
    expect(match.winner).not.toBeNull();
    expect(statOf(g, 'bgMatches')).toBe(1);
    expect(g.player.bg.deserterMs).toBe(0);
    const end = g.takeEvents().find((e) => e.type === 'bgEnd');
    expect(end).toMatchObject({ type: 'bgEnd', quit: false });
    g.advance(3_000);
    expect(g.zone.t).toBeGreaterThan(0);
  }, 300_000);

  it('pays a kill what killHonor says, shared by the allies seated, a tenth less the second time for the same victim', () => {
    const { g, match } = enter(5);
    open(match);
    const b = baseIds(match)[0]!;
    place(match, match.hero, b, 1, true);
    place(match, match.hero, b, 2);
    const foes = place(match, other(match), b, 2);
    fightsStep(g, match);
    const bf = match.fights[0]!;
    const victim = foes[0]!;
    const base = killHonor(60, victim.level, personRank(victim.name, victim.level), 3);
    const kills0 = g.player.honor.kills;
    const pts0 = g.player.honor.points;
    killPaid(g, match, bf, victim);
    expect(g.player.honor.kills).toBe(kills0 + 1);
    expect(g.player.honor.points).toBe(pts0 + base);
    killPaid(g, match, bf, victim);
    expect(g.player.honor.points).toBe(pts0 + base + Math.max(1, Math.floor(base * B.honor.sameVictimK)));
    expect(statOf(g, 'honorKills')).toBe(2);
    // another victim pays in full
    killPaid(g, match, bf, foes[1]!);
    expect(g.player.honor.kills).toBe(kills0 + 3);
  });

  it('pays nothing for a kill the hero is not seated in', () => {
    const { g, match } = enter(5);
    open(match);
    const [b, c] = baseIds(match);
    place(match, match.hero, b!, 1, true);
    place(match, match.hero, c!, 2);
    const foes = place(match, other(match), c!, 2);
    fightsStep(g, match);
    const bf = match.fights.find((f) => f.place === c)!;
    const pts0 = g.player.honor.points;
    killPaid(g, match, bf, foes[0]!);
    expect(g.player.honor.points).toBe(pts0);
    expect(g.player.honor.kills).toBe(0);
  });

  it('pays one bonus for each 330 resources of the hero side', () => {
    const { g, match } = enter(5);
    const pts0 = g.player.honor.points;
    const bonus = killHonor(60, 60, 0, 1);
    match.score[match.hero] = 329;
    scorePaid(g, match);
    expect(g.player.honor.points).toBe(pts0);
    match.score[match.hero] = 330;
    scorePaid(g, match);
    scorePaid(g, match);
    expect(g.player.honor.points).toBe(pts0 + bonus);
    match.score[match.hero] = 700;
    scorePaid(g, match);
    expect(g.player.honor.points).toBe(pts0 + 2 * bonus);
    match.score[other(match)] = 2000;
    scorePaid(g, match);
    expect(g.player.honor.points).toBe(pts0 + 2 * bonus);
  });

  it('bgStep asks the rules what the score pays, in place of the engine', () => {
    const { g, match } = enter(5);
    let calls = 0;
    match.rules = { ...arathi, paid: () => { calls++; } };
    match.score[match.hero] = 700;
    const pts0 = g.player.honor.points;
    bgStep(g, 20);
    expect(calls).toBe(1);
    expect(g.player.honor.points).toBe(pts0);
  });

  it('ends a match the rules call a draw with no win and the loser\'s one Mark', () => {
    const { g, match } = enter(6);
    match.rules = { ...arathi, winner: () => 'draw' };
    const mark = () => g.player.bag.filter((it) => it.id === match.def.mark).reduce((a, it) => a + (it.count ?? 1), 0);
    const m0 = mark();
    bgStep(g, B.prepMs + 10_000);
    const end = g.takeEvents().find((e) => e.type === 'bgEnd');
    expect(end).toMatchObject({ type: 'bgEnd', won: false, quit: false });
    expect(g.match).toBeNull();
    expect(mark() - m0).toBe(CONFIG.bg.marks.loss);
  });

  it('sends the hero to the base he is ordered to, and drops an attack once the base is taken', () => {
    const { g, match } = enter(7);
    open(match);
    const target = baseIds(match)[2]!;
    place(match, match.hero, `start:${match.hero}`, 1, true);
    expect(bgOrder(g, 'nowhere')).toBe(false);
    expect(bgOrder(g, target)).toBe(true);
    expect(match.order).toEqual({ place: target, attack: true });
    expect(me(match)).toMatchObject({ state: 'walk', to: target });
    for (let i = 0; i < 400 && me(match).place !== target; i++) bgStep(g, B.stepMs);
    expect(me(match).place).toBe(target);
    // He picks again (a fight ended, say): the order holds.
    Object.assign(me(match), { state: 'idle', target: null, pickedAt: 0 });
    bgStep(g, B.stepMs);
    expect(me(match).state).not.toBe('walk');
    expect(me(match).place).toBe(target);
    match.bases[target]!.holder = match.hero;
    bgStep(g, B.stepMs);
    expect(match.order).toBeNull();
    expect(bgOrder(g, null)).toBe(true);
  });

  it('wears no item over a match', () => {
    const { g } = enter(9);
    const worn = () => JSON.stringify(g.player.equipment);
    const before = worn();
    run(g, 40 * 60_000, true);
    expect(worn()).toBe(before);
  }, 300_000);

  it('gives the hero side 35-65 % of 40 matches at 60 (a wide guard: the block holds the real number)', () => {
    let wins = 0;
    for (let seed = 21; seed <= 60; seed++) {
      const { g, match } = enter(seed);
      run(g, 90 * 60_000, true);
      expect(g.match).toBeNull();
      if (match.winner === match.hero) wins++;
    }
        expect(wins).toBeGreaterThanOrEqual(14);
    expect(wins).toBeLessThanOrEqual(26);
  }, 600_000);
});

describe('the battleground and the guild\'s Renommée', () => {
  /** A guild (founded, `renown` 100, an all-JcE one) with `n` members seated in the hero's team, `trials` of them on trial. */
  const seated = (n: number, trials = 0) => {
    const { g, match } = enter(7);
    const gd = g.player.guild;
    gd.founded = true;
    gd.renown = 100;
    g.player.mastery = 90;
    g.player.pvpMastery = 20;
    const mates = match.players.filter((p) => p.team === match.hero && !p.me).slice(0, n);
    mates.forEach((p, i) => {
      p.guild = true;
      p.name = `Guildé${i}`;
      gd.members.push({
        name: p.name, cls: 'Guerrier', race: 'humain', gender: 'm', role: 'dps', level: 60, loyalty: 60, gs: 150, xp: 0, traits: [],
        online: true, nextToggle: 1e12, dkp: 0, pace: 1, insight: 100, mastery: 90, pvpMastery: 20, ...(i < trials ? { trial: true as const } : {}),
      });
    });
    return { g, match, gd };
  };
  const end = (g: Game, match: Match, win: boolean, quit = false) => {
    match.winner = win ? match.hero : other(match);
    bgEnd(g, match, quit);
  };

  it('pays a win with the seats the JcJ factor of the guild (5 for an all-JcE one)', () => {
    const { g, match, gd } = seated(CONFIG.guild.renown.bgSeats);
    end(g, match, true);
    expect(gd.renown).toBe(100 + renownStep(CONFIG.guild.renown.bgWinPer * (CONFIG.guild.renown.bgSeats + 1) * 0.5));
  });
  it('pays nothing short of the seats, nor with a member on trial', () => {
    const a = seated(CONFIG.guild.renown.bgSeats - 1);
    end(a.g, a.match, true);
    expect(a.gd.renown).toBe(100);
    const b = seated(CONFIG.guild.renown.bgSeats, 1);
    end(b.g, b.match, true);
    expect(b.gd.renown).toBe(100);
  });
  it('pays a loss nothing and a desertion −3 only with the seats', () => {
    const a = seated(CONFIG.guild.renown.bgSeats);
    end(a.g, a.match, false);
    expect(a.gd.renown).toBe(100);
    const b = seated(CONFIG.guild.renown.bgSeats);
    end(b.g, b.match, false, true);
    expect(b.gd.renown).toBe(97);
    const c = seated(1);
    end(c.g, c.match, false, true);
    expect(c.gd.renown).toBe(100);
  });
  it('draws on no stream of the guild or the social life', () => {
    const { g, match } = seated(CONFIG.guild.renown.bgSeats);
    const social = JSON.stringify(g.rng.social);
    const guild = JSON.stringify(g.rng.guild);
    end(g, match, true);
    expect(JSON.stringify(g.rng.social)).toBe(social);
    expect(JSON.stringify(g.rng.guild)).toBe(guild);
  });
});
