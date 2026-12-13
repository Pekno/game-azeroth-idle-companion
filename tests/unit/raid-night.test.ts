import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidBlock, raidBlockKind, raidRec } from '../../src/sim/raid.ts';
import { OFFLINE_PILOT } from '../../src/sim/offline.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { raidNightEvent, raidNightSoon } from '../../src/sim/raid-night.ts';
import type { CalendarEvent, ClassId, GuildMember, Role } from '../../src/sim/types.ts';

/* The raid night's start as a command (issue #235): the event, the block kinds, the command and the missed night's reason. */

const RAID = 'raid:409';
const AT = 1_000_000_000_000;
const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

function nightGame(n = 39, away = true): Game {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  g.player.role = 'dps';
  g.refreshHero();
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < n; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps'));
  g.settings.invitePolicy = 'none';
  openDoors(g);
  const ev: CalendarEvent = { id: 1, kind: 'raid', raidId: RAID, at: AT, tz: 0, weekId: '2026-W40' };
  g.player.calendar.events.push(ev);
  g.player.calendar.nextId = 2;
  g.away = away;
  g.clock = AT + 60_000;
  return g;
}

describe('the raid night', () => {
  it('finds the event in its window, and from the lead before it', () => {
    const g = nightGame();
    expect(raidNightEvent(g)?.id).toBe(1);
    g.clock = AT - 5 * 60_000;
    expect(raidNightEvent(g)).toBeNull();
    expect(raidNightSoon(g)?.id).toBe(1);
    g.clock = AT + CONFIG.calendar.windowMs;
    expect(raidNightSoon(g)).toBeNull();
  });

  it('raidBlockKind is null exactly when raidBlock is', () => {
    const raid = CONTENT.raids.find((r) => r.id === RAID)!;
    for (const n of [39, 5]) {
      const g = nightGame(n);
      expect(raidBlockKind(g, raid, 'w1') === null).toBe(raidBlock(g, raid, 'w1') === null);
    }
    // The door (a raid the content lacks) and a run or a queue under way: both say a block in the two functions.
    expect(raidBlockKind(nightGame(), undefined, 'w1')).toBe('door');
    expect(raidBlock(nightGame(), undefined, 'w1')).not.toBeNull();
    const b = nightGame();
    b.mode = 'dungeon';
    expect(raidBlockKind(b, raid, 'w1')).toBe('busy');
    expect(raidBlock(b, raid, 'w1')).not.toBeNull();
    const q = nightGame();
    q.queue = {} as never;
    expect(raidBlockKind(q, raid, 'w1')).toBe('busy');
    expect(raidBlock(q, raid, 'w1')).not.toBeNull();
    const g = nightGame();
    g.player.level = 30;
    expect(raidBlockKind(g, raid, 'w1')).toBe('level');
    expect(raidBlockKind(nightGame(5), raid, 'w1')).toBe('roster');
    const f = nightGame();
    f.player.guild.founded = false;
    expect(raidBlockKind(f, raid, 'w1')).toBe('guild');
    const l = nightGame();
    l.player.raidLocks[RAID] = { weekId: 'w1', down: [], ended: 'tries' } as never;
    expect(raidBlockKind(l, raid, 'w1')).toBe('locked');
    expect(raidBlock(l, raid, 'w1')).not.toBeNull();
  });

  it('while away the command starts the raid with the event’s week and marks it done', () => {
    const g = nightGame();
    expect(g.dispatch({ type: 'raidNight' })).toBe(true);
    expect(g.run?.raid?.weekId).toBe('2026-W40');
    expect(g.run?.raid?.night).toBe(1);
    expect(g.player.calendar.events[0]!.done).toBe(true);
  });

  it('with too few members online it starts nothing and keeps the reason', () => {
    const g = nightGame(5);
    expect(g.dispatch({ type: 'raidNight' })).toBe(false);
    expect(g.run).toBeNull();
    expect(g.player.calendar.events[0]!.result?.block).toBe('roster');
  });

  it('is refused live', () => {
    const g = nightGame(39, false);
    expect(g.dispatch({ type: 'raidNight' })).toBe(false);
    expect(g.run).toBeNull();
    expect(g.player.calendar.events[0]!.done).toBeFalsy();
  });

  it('a missed night carries its block after the window', () => {
    const g = nightGame(5);
    g.dispatch({ type: 'raidNight' });
    g.dispatch({ type: 'clock', now: AT + CONFIG.calendar.windowMs + 1000 });
    expect(g.missed[0]).toMatchObject({ kind: 'raid', block: 'roster' });
  });

  /** Plays the raid night to the hero's return (the cap keeps a stuck loop from running forever). */
  function play(g: Game, maxTicks = 3_000_000): void {
    for (let i = 0; i < maxTicks && g.run; i++) {
      if (i % 25 === 0) autopilot(g, OFFLINE_PILOT);
      g.step();
    }
  }

  it('the raid played to its end leaves the night’s result and the lock ended', () => {
    const g = nightGame();
    expect(g.dispatch({ type: 'raidNight' })).toBe(true);
    const rr = g.run!.raid!;
    play(g);
    expect(g.run).toBeNull();
    const raid = g.player.calendar.events[0]!.result!.raid!;
    expect(['cleared', 'wipes']).toContain(raid.why);
    expect(raid.down).toBeGreaterThanOrEqual(raid.killed);
    expect(raid.came.length).toBeGreaterThan(0);
    expect(raid.came.length).toBeLessThanOrEqual(rr.members.length);
    expect(g.player.calendar.events[0]!.result!.away).toBe(true);
    expect(g.player.raidLocks[RAID]?.ended).toBe(true);
  });

  it('with « Je décide » the timer of a wearable epic runs out and is counted', () => {
    const g = nightGame();
    g.settings.rollPolicy = 'manual';
    g.dispatch({ type: 'raidNight' });
    play(g);
    const raid = g.player.calendar.events[0]!.result!.raid!;
    expect(raid.lapsed).toBeGreaterThan(0);
  });

  it('raidLeaveAway mid-raid writes « absence », puts the hero back in the zone and leaves the lock open', () => {
    const g = nightGame();
    g.dispatch({ type: 'raidNight' });
    expect(g.dispatch({ type: 'raidLeaveAway' })).toBe(true);
    expect(g.run).toBeNull();
    expect(g.mode).toBe('zone');
    expect(g.player.calendar.events[0]!.result!.raid!.why).toBe('absence');
    expect(g.player.raidLocks[RAID]?.ended ?? false).toBe(false);
  });

  it('raidLeaveAway is refused with no raid, or live', () => {
    expect(nightGame().dispatch({ type: 'raidLeaveAway' })).toBe(false);
    const g = nightGame(39, false);
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: '2026-W40' });
    expect(g.run?.raid).toBeTruthy();
    expect(g.dispatch({ type: 'raidLeaveAway' })).toBe(false);
  });

  it('a raid started live writes no result', () => {
    const g = nightGame(39, false);
    expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: '2026-W40' })).toBe(true);
    expect(g.run!.raid!.night).toBeUndefined();
    play(g);
    expect(g.player.calendar.events[0]!.result?.raid).toBeUndefined();
  });
});
