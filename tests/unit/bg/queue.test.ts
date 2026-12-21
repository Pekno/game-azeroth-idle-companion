import { describe, expect, it } from 'vitest';
import { toSave } from '../../../src/save/migrate.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../../src/sim/headless.ts';
import { seated } from '../../../src/sim/guild.ts';
import { statOf } from '../../../src/sim/stats.ts';
import type { GuildMember } from '../../../src/sim/types.ts';
import { CONTENT, game, saveWith } from '../helpers/content.ts';

const B = CONFIG.bg;
const BG = 'bg:3';
const sixty = (seed: number, over: Partial<Parameters<typeof saveWith>[0]> = {}): Game => game(seed, { level: 60, ...over });
const advance = (g: Game, ms: number): void => {
  for (let t = 0; t < ms; t += 10_000) g.advance(10_000);
};
/** Runs until the match starts (its wait over and the hero free). */
const untilMatch = (g: Game, max = 10 * 60_000): void => {
  for (let t = 0; t < max && g.mode !== 'bg'; t += 1000) {
    g.advance(1000);
    g.dispatch({ type: 'bgAccept' });
  }
};
const member = (name: string, level: number, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level, loyalty: 80, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

describe('the battleground proposal', () => {
  /** Queues and runs to the tick the wait ends (the proposal stands, or the match began with the auto-accept). */
  const toProposal = (g: Game): void => {
    g.dispatch({ type: 'bgQueue', bg: BG });
    g.bgQueue!.left = 1000;
    for (let t = 0; t < 120_000 && g.bgQueue?.phase !== 'prop' && g.mode !== 'bg'; t += 20) g.advance(20);
  };

  it('auto-accept starts the match in the tick the wait ends', () => {
    const g = sixty(11);
    g.dispatch({ type: 'setAutoAccept', on: true });
    g.dispatch({ type: 'bgQueue', bg: BG });
    g.bgQueue!.left = 1000;
    g.takeEvents();
    for (let t = 0; t < 120_000 && g.mode !== 'bg'; t += 20) g.advance(20);
    expect(g.mode).toBe('bg');
    const ev = g.takeEvents().filter((e) => e.type === 'bgProposal' || e.type === 'bgStart');
    expect(ev.map((e) => e.type)).toEqual(['bgProposal', 'bgStart']);
    expect(ev[0]).toMatchObject({ auto: true });
  });

  it('without it the match waits for bgAccept, and bgAccept is false with no proposal', () => {
    const g = sixty(12);
    expect(g.dispatch({ type: 'bgAccept' })).toBe(false);
    toProposal(g);
    expect(g.bgQueue).toMatchObject({ phase: 'prop', accepted: false });
    advance(g, 5000);
    expect(g.mode).toBe('zone');
    expect(g.dispatch({ type: 'bgAccept' })).toBe(true);
    expect(g.dispatch({ type: 'bgAccept' })).toBe(false);
    untilMatch(g, 60_000);
    expect(g.mode).toBe('bg');
  });

  it('expires at proposalMs with no deserter and an empty queue', () => {
    const g = sixty(13);
    toProposal(g);
    g.takeEvents();
    expect(B.queue.proposalMs).toBe(CONFIG.queue.proposalMs);
    for (let t = 0; t < B.queue.proposalMs - 1000; t += 20) g.advance(20);
    expect(g.bgQueue).not.toBeNull();
    for (let t = 0; t < 2000 && g.bgQueue; t += 20) g.advance(20);
    expect(g.bgQueue).toBeNull();
    expect(g.mode).toBe('zone');
    expect(g.player.bg.deserterMs).toBe(0);
    expect(g.takeEvents().find((e) => e.type === 'bgDeclined')).toMatchObject({ expired: true });
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
  });

  it('bgLeave during the proposal says it was left, not expired', () => {
    const g = sixty(14);
    toProposal(g);
    g.takeEvents();
    expect(g.dispatch({ type: 'bgLeave' })).toBe(true);
    expect(g.takeEvents().find((e) => e.type === 'bgDeclined')).toMatchObject({ expired: false });
    expect(g.player.bg.deserterMs).toBe(0);
  });
});

describe('Alterac Valley in the queue', () => {
  it('is refused under level 51 and accepted at 51', () => {
    expect(game(1, { level: 50 }).dispatch({ type: 'bgQueue', bg: 'bg:1' })).toBe(false);
    expect(game(1, { level: 51 }).dispatch({ type: 'bgQueue', bg: 'bg:1' })).toBe(true);
  });

  it('two whole matches at 60 through the pilot end with a general dead and one bgEnd, and replay to the same fingerprint', () => {
    for (const seed of [1, 2]) {
      const init = () => ({ content: CONTENT, seed, save: structuredClone(saveWith({ level: 60 })) });
      const live = new Game(init());
      live.dispatch({ type: 'bgQueue', bg: 'bg:1' });
      const ends: Array<{ won: boolean; quit: boolean }> = [];
      let match = null as Game['match'];
      for (let t = 0; t < 12 * 3600_000 && (ends.length === 0); t += 10_000) {
        simulate(live, 10_000, null);
        live.dispatch({ type: 'bgAccept' });
        if (live.match) match = live.match;
        for (const e of live.takeEvents()) if (e.type === 'bgEnd') ends.push({ won: e.won, quit: e.quit });
      }
      expect(ends).toHaveLength(1);
      expect(ends[0]!.quit).toBe(false);
      expect(match!.av).not.toBeNull();
      expect(match!.npcs.filter((n) => n.kind === 'general' && n.dead)).toHaveLength(1);
      const again = replay(init(), live.journal, live.tick);
      expect(fingerprint(again)).toBe(fingerprint(live));
    }
  }, 900_000);
});

describe('the battleground queue', () => {
  it('refuses: under the level, an unknown battleground, twice, a deserter, in a dungeon or a match', () => {
    const low = game(1);
    expect(low.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    expect(low.bgQueue).toBeNull();
    const g = sixty(1);
    expect(g.dispatch({ type: 'bgQueue', bg: 'bg:99' })).toBe(false);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    g.bgQueue = null;
    g.player.bg.deserterMs = 1000;
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    g.player.bg.deserterMs = 0;
    g.mode = 'dungeon';
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    g.mode = 'zone';
    g.dispatch({ type: 'bgQueue', bg: BG });
    untilMatch(g);
    expect(g.mode).toBe('bg');
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
  });

  it('waits 1 to 5 min while the road goes on, and bgLeave drops it', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = sixty(seed);
      g.dispatch({ type: 'bgQueue', bg: BG });
      const left = g.bgQueue!.left;
      expect(left).toBeGreaterThanOrEqual(B.queue.waitMs[0]);
      expect(left).toBeLessThanOrEqual(B.queue.waitMs[1]);
      const t0 = g.zone.t;
      advance(g, 30_000);
      expect(g.mode).toBe('zone');
      expect(g.bgQueue!.left).toBe(left - 30_000);
      expect(g.zone.t).not.toBe(t0);
    }
    const g = sixty(7);
    g.dispatch({ type: 'bgQueue', bg: BG });
    expect(g.dispatch({ type: 'bgLeave' })).toBe(true);
    expect(g.dispatch({ type: 'bgLeave' })).toBe(false);
    advance(g, 6 * 60_000);
    expect(g.mode).toBe('zone');
  });

  it('starts the match with no chat line, the deserter wait set and the hero in his team', () => {
    const g = sixty(2);
    g.dispatch({ type: 'bgQueue', bg: BG });
    g.takeEvents();
    untilMatch(g);
    expect(g.mode).toBe('bg');
    expect(g.match!.players).toHaveLength(30);
    expect(g.player.bg.deserterMs).toBe(B.deserterMs);
    const ev = g.takeEvents();
    const at = ev.findIndex((e) => e.type === 'bgStart');
    expect(at).toBeGreaterThanOrEqual(0);
    // (The road talked while the wait ran; the start itself says nothing.)
    expect(ev.slice(at).some((e) => e.type === 'chat')).toBe(false);
    expect(g.bgQueue).toBeNull();
  });

  it('both queues run; the first to start cancels the other, both ways', () => {
    // The dungeon's first.
    const a = sixty(3);
    a.dispatch({ type: 'startQueue', roles: [a.hero.role], random: true, dungeons: [] });
    a.dispatch({ type: 'bgQueue', bg: BG });
    expect(a.queue).not.toBeNull();
    expect(a.bgQueue).not.toBeNull();
    a.bgQueue!.left = 1e9;
    simulate(a, 30 * 60_000, { queue: { roles: [a.hero.role], random: true, dungeons: [] }, acceptInvites: false });
    expect(a.mode === 'dungeon' || a.run !== null).toBe(true);
    expect(a.bgQueue).toBeNull();
    // The battleground's first.
    const b = sixty(3);
    b.dispatch({ type: 'startQueue', roles: [b.hero.role], random: true, dungeons: [] });
    b.dispatch({ type: 'bgQueue', bg: BG });
    b.bgQueue!.left = 0;
    b.advance(1000);
    b.dispatch({ type: 'bgAccept' });
    b.advance(1000);
    expect(b.mode).toBe('bg');
    expect(b.queue).toBeNull();
  });

  it('a guild member who is free and in the bracket comes, and is seated until the end', () => {
    const g = sixty(4);
    Object.assign(g.player.guild, { founded: true, tier: 3, places: 4 });
    g.player.guild.members.push(member('Aria', 60), member('Low', 30), member('Away', 60, { online: false }));
    g.dispatch({ type: 'bgQueue', bg: BG });
    untilMatch(g);
    const mine = g.match!.players.filter((p) => p.guild).map((p) => p.name);
    expect(mine).toEqual(['Aria']);
    expect(seated(g, 'Aria')).toBe(true);
    expect(seated(g, 'Low')).toBe(false);
    g.dispatch({ type: 'bgQuit' });
    expect(seated(g, 'Aria')).toBe(false);
  });

  it('bgQuit: a lost match and 15 min of deserter on the road, that refuse the queue and run down', () => {
    const g = sixty(5);
    g.dispatch({ type: 'bgQueue', bg: BG });
    untilMatch(g);
    advance(g, 60_000);
    g.takeEvents();
    expect(g.dispatch({ type: 'bgQuit' })).toBe(true);
    expect(g.dispatch({ type: 'bgQuit' })).toBe(false);
    const end = g.takeEvents().find((e) => e.type === 'bgEnd');
    expect(end).toMatchObject({ won: false, quit: true });
    expect(statOf(g, 'bgMatches')).toBe(1);
    expect(statOf(g, 'bgWins')).toBe(0);
    expect(g.mode).toBe('zone');
    expect(g.match).toBeNull();
    expect(g.player.bg.deserterMs).toBe(B.deserterMs);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    advance(g, 10 * 60_000);
    expect(g.player.bg.deserterMs).toBeLessThan(B.deserterMs - 9 * 60_000);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    advance(g, 6 * 60_000);
    expect(g.player.bg.deserterMs).toBe(0);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
  });

  it('a save written mid-match holds no match and the full wait: a reload is a deserter on the road', () => {
    const g = sixty(6);
    g.dispatch({ type: 'bgQueue', bg: BG });
    untilMatch(g);
    advance(g, 30_000);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.bg.deserterMs).toBe(B.deserterMs);
    const again = new Game({ content: CONTENT, seed: 6, save: saved });
    expect(again.match).toBeNull();
    expect(again.mode).toBe('zone');
    expect(again.dispatch({ type: 'bgQueue', bg: BG })).toBe(false);
    advance(again, B.deserterMs + 10_000);
    expect(again.player.bg.deserterMs).toBe(0);
  });

  it('a normal end leaves no deserter', () => {
    const g = sixty(8);
    g.dispatch({ type: 'bgQueue', bg: BG });
    untilMatch(g);
    for (let t = 0; t < 90 * 60_000 && g.match; t += 10_000) g.advance(10_000);
    expect(g.match).toBeNull();
    expect(g.player.bg.deserterMs).toBe(0);
    expect(statOf(g, 'bgMatches')).toBe(1);
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
  });

  it('a session with a queue, an order and a whole match replays to the same fingerprint', () => {
    const init = () => ({ content: CONTENT, seed: 9, save: structuredClone(saveWith({ level: 60 })) });
    const live = new Game(init());
    live.dispatch({ type: 'bgQueue', bg: BG });
    for (let i = 0; i < 6 * 60 && live.mode !== 'bg'; i++) {
      simulate(live, 1000, null);
      live.dispatch({ type: 'bgAccept' });
    }
    expect(live.mode).toBe('bg');
    simulate(live, 4 * 60_000, null);
    const base = live.match!.places.find((p) => p.kind === 'base')!.id;
    live.dispatch({ type: 'bgOrder', place: base });
    for (let i = 0; i < 90 * 60_000 && live.match; i += 10_000) simulate(live, 10_000, null);
    expect(live.match).toBeNull();
    const again = replay(init(), live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(statOf(again, 'bgMatches')).toBe(1);
  });

  it('the pilot with { bg } plays at least two matches in two game hours at 60', () => {
    const g = sixty(10);
    simulate(g, 2 * 3600_000, { bg: { id: BG } });
    expect(statOf(g, 'bgMatches')).toBeGreaterThanOrEqual(2);
  });
});
