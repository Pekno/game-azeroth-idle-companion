import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import { calendarClock, nightOf } from '../../src/sim/calendar.ts';
import { Game } from '../../src/sim/game.ts';
import { guildStep } from '../../src/sim/guild.ts';
import { fingerprint } from '../../src/sim/headless.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { lockedOut, raidBlock, raidReadiness } from '../../src/sim/raid.ts';
import type { GuildMember } from '../../src/sim/types.ts';

const NOW = Date.UTC(2026, 10, 30, 12);
const MC = 'raid:409';
const DAY = 86_400_000;
const at = (d: number): number => Date.UTC(2026, 10, 30 + d, 21);

const mate = (i: number): GuildMember => ({
  name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level: 60, loyalty: 100,
  gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12, ...(i < 4 ? { role: 'tank' as const } : {}),
});

function guildOf(seed = 1): Game {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 40; i++) g.player.guild.members.push(mate(i));
  g.dispatch({ type: 'clock', now: NOW });
  return openDoors(g);
}
const plan = (g: Game, d: number, repeat = false): boolean => g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at: at(d), tz: 0, repeat }) as boolean;
const clock = (g: Game, now: number): void => { g.dispatch({ type: 'clock', now }); };
const raid = CONTENT.raids.find((r) => r.id === MC)!;

describe('the night', () => {
  it('the signed-up members are online during the window, across their toggles, and the roster is fuller', () => {
    const base = guildOf();
    clock(base, at(1));
    base.player.guild.members.forEach((m) => { m.online = false; m.nextToggle = 0; });
    guildStep(base, 20);
    const without = raidReadiness(base, raid).guild;

    const g = guildOf();
    plan(g, 1);
    clock(g, at(1) - 5 * 60_000);
    expect(nightOf(g)?.raidId).toBe(MC);
    expect(g.night!.names.size).toBeGreaterThan(10);
    g.player.guild.members.forEach((m) => { m.online = false; m.nextToggle = 0; });
    for (let i = 0; i < 5; i++) { guildStep(g, 20); g.player.guild.members.forEach((m) => { m.nextToggle = 0; }); }
    for (const m of g.player.guild.members) if (g.night!.names.has(m.name)) expect(m.online).toBe(true);
    expect(raidReadiness(g, raid).guild).toBeGreaterThan(without);
  });

  it('says one gold line when it opens, and ends with the window', () => {
    const g = guildOf();
    plan(g, 1);
    g.takeEvents();
    clock(g, at(1) - 5 * 60_000);
    const lines = (): string[] => g.takeEvents().filter((e) => e.type === 'chat').map((e) => JSON.stringify((e as { segs: unknown }).segs));
    const opened = lines().filter((l) => l.includes('se connect') && l.includes(raid.name));
    expect(opened).toHaveLength(1);
    clock(g, at(1));
    expect(g.night).not.toBeNull();
    expect(lines().filter((l) => l.includes('se connect'))).toHaveLength(0);
    clock(g, at(1) + 4 * 3600_000);
    expect(g.night).toBeNull();
  });

  it('outside the window presence is exactly today’s', () => {
    const run = (withEvent: boolean): { fp: string; draw: number } => {
      const g = guildOf(7);
      g.player.guild.members.forEach((m, i) => { m.nextToggle = 50 + i * 37; });
      if (withEvent) plan(g, 20);
      for (let i = 0; i < 400; i++) guildStep(g, 20);
      return { fp: fingerprint(g) + JSON.stringify(g.player.guild.members.map((m) => m.online)), draw: g.rng.guild.next() };
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe('the roll-over', () => {
  it('a window past flags the event missed, says one line and leaves one MissedNight', () => {
    const g = guildOf();
    plan(g, 1);
    clock(g, at(1) + 4 * 3600_000);
    expect(g.player.calendar.events[0].missed).toBe(true);
    expect(g.missed).toHaveLength(1);
    expect(g.missed[0]).toMatchObject({ raidId: MC, n: 1, repeat: false });
    clock(g, at(1) + 5 * 3600_000);
    expect(g.missed).toHaveLength(1);
  });

  it('a weekly series missed three weeks leaves one MissedNight n 3 and one future occurrence', () => {
    const g = guildOf();
    plan(g, 1, true);
    clock(g, at(1) + 2 * 7 * DAY + 4 * 3600_000);
    expect(g.missed).toHaveLength(1);
    expect(g.missed[0]).toMatchObject({ n: 3, repeat: true });
    const future = g.player.calendar.events.filter((e) => !e.missed);
    expect(future).toHaveLength(1);
    expect(future[0].at).toBe(at(1) + 3 * 7 * DAY);
    expect(future[0].repeat).toBe(true);
  });

  it('a raid started in the window flags done, never missed', () => {
    const g = guildOf();
    plan(g, 1);
    clock(g, at(1));
    g.player.guild.members.forEach((m) => { m.online = true; });
    const why = raidBlock(g, raid, g.player.calendar.events[0].weekId);
    expect(why).toBeNull();
    g.dispatch({ type: 'startRaid', raidId: MC, weekId: g.player.calendar.events[0].weekId });
    expect(g.mode).toBe('dungeon');
    expect(g.player.calendar.events[0].done).toBe(true);
    clock(g, at(1) + 4 * 3600_000);
    expect(g.player.calendar.events[0].missed).toBeUndefined();
    expect(g.missed).toHaveLength(0);
  });

  it('events older than keepMs are gone', () => {
    const g = guildOf();
    plan(g, 1);
    clock(g, at(1) + 15 * DAY);
    expect(g.player.calendar.events).toHaveLength(0);
    expect(g.missed).toHaveLength(1);
  });

  it('a clock that goes backwards never un-misses or duplicates an event', () => {
    const g = guildOf();
    plan(g, 1, true);
    clock(g, at(1) + 4 * 3600_000);
    const snap = JSON.stringify(g.player.calendar);
    clock(g, NOW);
    calendarClock(g);
    expect(JSON.stringify(g.player.calendar)).toBe(snap);
    expect(g.missed).toHaveLength(1);
  });
});

describe('the day’s reminder', () => {
  const said = (g: Game): string[] => g.takeEvents().filter((e) => e.type === 'chat').map((e) => JSON.stringify(e.segs)).filter((t) => t.includes('ce soir'));

  it('says once « ce soir » for an event later the same local day, never for tomorrow’s', () => {
    const g = guildOf();
    plan(g, 0);
    plan(g, 1);
    g.takeEvents();
    clock(g, NOW + 1000);
    const first = said(g);
    expect(first).toHaveLength(1);
    expect(first[0]).toContain('Molten Core ce soir à 21:00');
    clock(g, NOW + 60_000);
    expect(said(g)).toHaveLength(0);
  });
});

describe('a battleground night (issue #245)', () => {
  const BG = 'bg:3';
  const planBg = (g: Game, d: number, repeat = false): boolean => g.dispatch({ type: 'planEvent', kind: 'bg', bg: BG, at: at(d), tz: 0, repeat }) as boolean;

  it('opens g.night as a bg night with its names, and says it with the battleground’s name', () => {
    const g = guildOf();
    expect(planBg(g, 1)).toBe(true);
    g.takeEvents();
    clock(g, at(1) - 5 * 60_000);
    expect(g.night).toMatchObject({ kind: 'bg', bg: BG, raidId: '' });
    expect(g.night!.names.size).toBeGreaterThan(5);
    const lines = g.takeEvents().filter((e) => e.type === 'chat').map((e) => JSON.stringify((e as { segs: unknown }).segs));
    expect(lines.filter((l) => l.includes('se connect') && l.includes('Arathi Basin'))).toHaveLength(1);
    clock(g, at(1) + 3 * 3_600_000);
    expect(g.night).toBeNull();
  });

  it('a bg night under a raid’s lockout is still live: no lockout test', () => {
    const g = guildOf();
    g.player.raidLocks[MC] = { weekId: '2026-W49', down: [], ended: true };
    expect(lockedOut(g, raid, '2026-W49')).toBe(true);
    expect(planBg(g, 1)).toBe(true);
    clock(g, at(1) + 60_000);
    expect(nightOf(g)?.kind).toBe('bg');
  });

  it('a missed bg night is told by its name; a weekly series rolls over as bg', () => {
    const g = guildOf();
    expect(planBg(g, 1, true)).toBe(true);
    clock(g, at(1) + 4 * 3_600_000);
    const ev = g.player.calendar.events.find((e) => e.at === at(1))!;
    expect(ev.missed).toBe(true);
    expect(g.missed[0]).toMatchObject({ kind: 'bg', bg: BG });
    const next = g.player.calendar.events.find((e) => e.at === at(8))!;
    expect(next).toMatchObject({ kind: 'bg', bg: BG, raidId: '', repeat: true });
    expect(g.player.calendar.events.filter((e) => e.at === at(8))).toHaveLength(1);
  });
});
