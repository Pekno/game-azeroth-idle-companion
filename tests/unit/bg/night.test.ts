import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { nightOf } from '../../../src/sim/calendar.ts';
import { Game } from '../../../src/sim/game.ts';
import { fingerprint, replay } from '../../../src/sim/headless.ts';
import { bgEnd } from '../../../src/sim/bg/hero.ts';
import { nightOn, nightTops } from '../../../src/sim/bg/night.ts';
import { defaultSave } from '../../../src/sim/player.ts';
import { bgQueue } from '../../../src/sim/bg/queue.ts';
import type { GuildMember, NightResult } from '../../../src/sim/types.ts';
import { factionPoints } from '../../../src/sim/reputation.ts';
import { CONTENT } from '../helpers/content.ts';

const NOW = Date.UTC(2026, 10, 30, 12);
const BG = 'bg:3';
const AT = Date.UTC(2026, 11, 1, 21);
const WINDOW = CONFIG.calendar.windowMs;

const mate = (i: number): GuildMember => ({
  name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 4 ? 'tank' : 'dps', level: 60, loyalty: 100,
  gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12,
});

/** The save of a night's hero: a founded guild of twenty. */
function nightInit(seed: number, level: number) {
  const save = { ...defaultSave(CONTENT), level };
  Object.assign(save.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 20; i++) save.guild.members.push(mate(i));
  return { seed, content: CONTENT, save };
}

function night(seed = 1, level = 60, bg = BG): Game {
  const g = new Game(nightInit(seed, level));
  g.dispatch({ type: 'clock', now: NOW });
  g.dispatch({ type: 'planEvent', kind: 'bg', bg, at: AT, tz: 0, repeat: false });
  return g;
}
/** Moves the real clock a minute at a time to `to`, as the UI's clock commands do. */
const clockTo = (g: Game, to: number): void => {
  for (let t = g.clock; t < to; t += 60_000) g.dispatch({ type: 'clock', now: Math.min(to, t + 60_000) });
};
const ev = (g: Game) => g.player.calendar.events[0]!;
/** Plays game time until `fn` is true. */
const until = (g: Game, fn: () => boolean, max = 30 * 60_000): void => {
  for (let t = 0; t < max && !fn(); t += 1000) g.advance(1000);
};
/** Ends the match under way at once, as the engine does when it is decided (not a desertion). */
const endMatch = (g: Game): void => {
  bgEnd(g, g.match!, false);
};

describe('the battleground night', () => {
  it('queues at the hour and not in the lead', () => {
    const g = night();
    clockTo(g, AT - 5 * 60_000);
    expect(g.night?.kind).toBe('bg');
    expect(nightOn(g)).toBe(false);
    g.advance(60_000);
    expect(g.bgQueue).toBeNull();
    clockTo(g, AT);
    expect(nightOn(g)).toBe(true);
    g.advance(20);
    expect(g.bgQueue?.bg).toBe(BG);
    expect(g.bgQueue?.night).toBe(ev(g).id);
  });

  it('accepts the proposal itself with auto-accept off, and the match carries the night', () => {
    const g = night();
    g.settings.autoAccept = false;
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    expect(g.mode).toBe('bg');
    expect(g.match!.night).toBe(ev(g).id);
    expect(ev(g).done).toBe(true);
    expect(g.takeEvents().find((e) => e.type === 'bgStart')).toMatchObject({ night: ev(g).id });
  });

  it('an Alterac Valley match forfeited at the overrun keeps the honor and the reputation it paid', () => {
    const g = night(1, 60, 'bg:1');
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    expect(g.match!.def.id).toBe('bg:1');
    const match = g.match!;
    const foe = match.hero === 'alliance' ? 'horde' : 'alliance';
    for (const n of match.npcs) if (n.kind === 'captain' && n.side === foe) n.dead = true;
    g.advance(20);
    const honor = g.player.honor.points;
    const faction = match.def.factions[match.hero];
    const rep = factionPoints(g, faction);
    expect(honor).toBeGreaterThan(0);
    expect(rep).toBeGreaterThan(0);
    expect(g.dispatch({ type: 'bgForfeit' })).toBe(true);
    expect(g.mode).toBe('zone');
    expect(g.player.honor.points).toBe(honor);
    expect(factionPoints(g, faction)).toBe(rep);
  });

  it('queues a second match after the first, and none after the window while one under way ends', () => {
    const g = night();
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    endMatch(g);
    expect(g.mode).toBe('zone');
    g.player.bg.deserterMs = 0;
    until(g, () => g.mode === 'bg');
    expect(g.mode).toBe('bg');
    // the window closes in the match: it plays on, and nothing queues after it
    clockTo(g, AT + WINDOW);
    expect(g.mode).toBe('bg');
    expect(nightOn(g)).toBe(false);
    g.advance(20);
    endMatch(g);
    g.player.bg.deserterMs = 0;
    g.advance(60_000);
    expect(g.bgQueue).toBeNull();
    expect(g.mode).toBe('zone');
  });

  it('drops a queue still waiting when the window closes', () => {
    const g = night();
    clockTo(g, AT);
    g.advance(20);
    expect(g.bgQueue).not.toBeNull();
    g.bgQueue!.left = 1e9;
    clockTo(g, AT + WINDOW);
    expect(g.bgQueue).toBeNull();
  });

  it('nightStop before the first match leaves the event missed, after one leaves it done', () => {
    const a = night();
    clockTo(a, AT);
    a.advance(20);
    expect(a.dispatch({ type: 'nightStop' })).toBe(true);
    expect(a.bgQueue).toBeNull();
    expect(ev(a).result?.stopped).toBe(true);
    a.advance(60_000);
    expect(a.bgQueue).toBeNull();
    clockTo(a, AT + WINDOW);
    expect(ev(a).missed).toBe(true);

    const b = night();
    clockTo(b, AT);
    until(b, () => b.mode === 'bg');
    expect(b.dispatch({ type: 'nightStop' })).toBe(true);
    expect(b.mode).toBe('bg');
    clockTo(b, AT + WINDOW);
    expect(ev(b).done).toBe(true);
    expect(ev(b).missed).toBeUndefined();
    expect(b.dispatch({ type: 'nightStop' })).toBe(false);
  });

  it('bgQuit stops the night', () => {
    const g = night();
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    g.dispatch({ type: 'bgQuit' });
    expect(ev(g).result?.stopped).toBe(true);
    expect(nightOn(g)).toBe(false);
    g.player.bg.deserterMs = 0;
    g.advance(60_000);
    expect(g.bgQueue).toBeNull();
  });

  it('a hero under the level records the block', () => {
    const g = night();
    g.player.level = 10;
    clockTo(g, AT);
    g.advance(20);
    expect(g.bgQueue).toBeNull();
    expect(ev(g).result?.block).toBe('level');
    expect(nightOf(g)).toBe(ev(g));
  });

  it('a replay of seed + save + journal gives the same fingerprint', () => {
    const g = night(5);
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    for (let i = 0; i < 120; i++) g.advance(1000);
    expect(g.journal.length).toBeGreaterThan(2);
    const again = replay(nightInit(5, 60), g.journal, g.tick);
    expect(again.mode).toBe('bg');
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});

describe("a night's result", () => {
  it('adds matches up and records what the match paid', () => {
    const g = night();
    clockTo(g, AT);
    until(g, () => g.mode === 'bg');
    const m1 = g.match!;
    m1.winner = m1.hero;
    m1.honorPts = 40;
    m1.honorKills = 3;
    endMatch(g);
    const r = ev(g).result!;
    expect(r.matches).toBe(1);
    expect(r.wins).toBe(1);
    expect(r.honor).toBe(40);
    expect(r.hks).toBe(3);
    expect(r.marks).toBe(CONFIG.bg.marks.win);
    g.player.bg.deserterMs = 0;
    until(g, () => g.mode === 'bg');
    const m2 = g.match!;
    m2.winner = m2.hero === 'alliance' ? 'horde' : 'alliance';
    m2.honorPts = 10;
    endMatch(g);
    expect(r.matches).toBe(2);
    expect(r.wins).toBe(1);
    expect(r.honor).toBe(50);
    expect(r.marks).toBe(CONFIG.bg.marks.win + CONFIG.bg.marks.loss);
    expect(r.away).toBeUndefined();
  });

  it('a member who came twice is one row, and a stranger is none', () => {
    const g = night();
    clockTo(g, AT);
    for (let k = 0; k < 2; k++) {
      g.player.bg.deserterMs = 0;
      until(g, () => g.mode === 'bg');
      const mates = g.match!.players.filter((p) => p.guild && !p.me && p.team === g.match!.hero);
      expect(mates.length).toBeGreaterThan(0);
      mates[0]!.kills = 2;
      mates[0]!.feats[0] = 1;
      mates[0]!.feats[1] = 1;
      g.match!.players.find((p) => p.me)!.kills = 5;
      endMatch(g);
    }
    const r = ev(g).result!;
    const names = r.came.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => g.member(n))).toBe(true);
    expect(r.me.kills).toBe(10);
    expect(r.came.reduce((n, c) => n + c.kills, 0)).toBeGreaterThanOrEqual(2);
  });

  it("pays what the same match pays when queued by hand", () => {
    const play = (byNight: boolean) => {
      const g = night(7);
      if (byNight) {
        clockTo(g, AT);
        until(g, () => g.mode === 'bg');
      } else {
        g.settings.autoAccept = true;
        g.player.guild.members.forEach((m) => (m.online = true));
        bgQueue(g, BG);
        until(g, () => g.mode === 'bg');
      }
      const m = g.match!;
      const before = Math.floor(g.player.guild.renown);
      const honor0 = g.player.honor.points;
      m.winner = m.hero;
      m.honorPts = 25;
      bgEnd(g, m, false);
      const honorPaid = g.player.honor.points - honor0;
      const bag = g.player.bag.reduce((n, it) => n + (it && it.id === m.def.mark ? (it.count ?? 1) : 0), 0);
      return { renown: Math.floor(g.player.guild.renown) - before, marks: bag, honorPaid, night: ev(g).result };
    };
    const a = play(true);
    const b = play(false);
    expect(a.marks).toBe(b.marks);
    expect(a.honorPaid).toBe(b.honorPaid);
    expect(a.night!.honor).toBe(25);
    expect(a.marks).toBe(CONFIG.bg.marks.win);
    expect(a.night!.marks).toBe(a.marks);
    expect(a.night!.renown).toBe(Math.max(0, a.renown));
    expect(b.night).toBeUndefined();
  });

  it('nightTops names the best, null for a zero, ties to the first by name', () => {
    const none: NightResult = { matches: 1, wins: 0, honor: 0, hks: 0, marks: 0, renown: 0, me: { kills: 0, bases: 0 }, came: [{ name: 'Zed', kills: 0, bases: 0 }] };
    expect(nightTops(none, 'Hero')).toEqual({ kills: null, bases: null });
    const r: NightResult = { ...none, me: { kills: 3, bases: 0 }, came: [{ name: 'Zed', kills: 3, bases: 2 }, { name: 'Abe', kills: 3, bases: 2 }] };
    expect(nightTops(r, 'Hero')).toEqual({ kills: { name: 'Abe', n: 3 }, bases: { name: 'Abe', n: 2 } });
  });
});
