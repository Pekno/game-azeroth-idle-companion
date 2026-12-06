import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import { nightOf } from '../../../src/sim/calendar.ts';
import { Game } from '../../../src/sim/game.ts';
import { fingerprint } from '../../../src/sim/headless.ts';
import { bgEnd } from '../../../src/sim/bg/hero.ts';
import { nightOn } from '../../../src/sim/bg/night.ts';
import { defaultSave } from '../../../src/sim/player.ts';
import type { GuildMember } from '../../../src/sim/types.ts';
import { CONTENT } from '../helpers/content.ts';

const NOW = Date.UTC(2026, 10, 30, 12);
const BG = 'bg:3';
const AT = Date.UTC(2026, 11, 1, 21);
const WINDOW = CONFIG.calendar.windowMs;

const mate = (i: number): GuildMember => ({
  name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 4 ? 'tank' : 'dps', level: 60, loyalty: 100,
  gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12,
});

function night(seed = 1, level = 60): Game {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level } });
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 20; i++) g.player.guild.members.push(mate(i));
  g.dispatch({ type: 'clock', now: NOW });
  g.dispatch({ type: 'planEvent', kind: 'bg', bg: BG, at: AT, tz: 0, repeat: false });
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

  it('a replay of the same commands gives the same fingerprint', () => {
    const run = (): string => {
      const g = night(5);
      clockTo(g, AT);
      until(g, () => g.mode === 'bg');
      for (let i = 0; i < 120; i++) g.advance(1000);
      return fingerprint(g);
    };
    expect(run()).toBe(run());
  });
});
