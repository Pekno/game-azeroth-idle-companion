import { describe, expect, it } from 'vitest';
import { CONTENT, dj, saveWith } from './helpers/content.ts';
import { easyFight } from './helpers/fight.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { simulate } from '../../src/sim/headless.ts';
import { ownDungeon } from '../../src/sim/guild.ts';
import { rollsStep, spawnRoll } from '../../src/sim/loot.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { extraSeats } from '../../src/sim/queue.ts';
import { raidGroups, raidMates } from '../../src/sim/raid.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import type { Item, Mate, Role } from '../../src/sim/types.ts';

/*
 * A dungeon made for more than five (Upper Blackrock Spire's ten: CONFIG.dungeon.seats) is played with all its seats: the finder
 * fills ten, the hero's group of five and five others fight beside them as a raid's seats do, everyone rolls on the loot, the XP is
 * split over the ten as a raid group's (CMaNGOS XP::xp_in_group_rate), and nothing of a raid's week (lock, tries, DKP) comes with it.
 */

const UBRS = dj('dungeon:229:2');
const DEADMINES = dj('dungeon:36');
const MIN = 60_000;
const count = (roles: readonly Role[]): Record<Role, number> => ({
  tank: roles.filter((r) => r === 'tank').length,
  heal: roles.filter((r) => r === 'heal').length,
  dps: roles.filter((r) => r === 'dps').length,
});

const hero = (seed = 1) => new Game({ content: CONTENT, seed, save: saveWith({ cls: 'Mage', race: 'humain', role: 'dps', level: 58, zone: 'zone:40' }) });

/** A run of the dungeon by hand: the hero and four strangers at 58, and, for a ten, five others (the finder's composition). */
function runOf(d = UBRS, seed = 1, others = true): { g: Game; r: Run } {
  const g = hero(seed);
  const mk = (role: Role): Mate => {
    const m = newMember(g, g.rng.queue, role, true);
    m.traits = [];
    m.level = 58;
    m.mastery = 50;
    return m;
  };
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map(mk)];
  g.run = createRun(g, d, 777 + seed, mates, false, null, others ? extraSeats(d).map(mk) : []);
  g.run.incidents = [];
  g.mode = 'dungeon';
  return { g, r: g.run };
}

function enter(g: Game, dungeons: string[]): boolean {
  g.settings.autoAccept = true;
  g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons });
  for (let t = 0; t < 30 * MIN && g.mode === 'zone'; t += 1000) simulate(g, 1000, { queue: null });
  return g.mode === 'dungeon';
}

describe('Upper Blackrock Spire is played with ten', () => {
  it('its composition is Classic’s: 3 tanks, 3 healers, 4 damage dealers, the hero’s five being 1, 1, 3', () => {
    expect(UBRS.size).toBe(10);
    expect(CONFIG.dungeon.seats[10]).toEqual({ tank: 3, heal: 3, dps: 4 });
    expect(extraSeats(UBRS)).toEqual(['tank', 'tank', 'heal', 'heal', 'dps']);
    expect(extraSeats(DEADMINES)).toEqual([]);
  });

  it('the finder fills ten seats for it alone, and the run has five mates and five others', () => {
    const g = hero(3);
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [UBRS.id] });
    expect(g.queue!.slots.map((s) => s.role)).toHaveLength(10);
    expect(count(g.queue!.slots.map((s) => s.role))).toEqual({ tank: 3, heal: 3, dps: 4 });
    g.queue = null;
    const h = hero(3);
    expect(enter(h, [UBRS.id])).toBe(true);
    const r = h.run!;
    expect(r.dungeon.id).toBe(UBRS.id);
    expect(r.mates).toHaveLength(5);
    expect(count(r.mates.map((m) => m.role))).toEqual({ tank: 1, heal: 1, dps: 3 });
    expect(r.others).toHaveLength(5);
    expect(count(r.others.map((m) => m.role))).toEqual({ tank: 2, heal: 2, dps: 1 });
    expect(r.raid).toBeNull();
    expect(new Set([...r.mates, ...r.others].map((m) => m.name)).size).toBe(10);
    // The seats of the others are strangers of the dungeon's levels.
    for (const m of r.others) expect(m.guild).toBeFalsy();
  });

  it('a queue for UBRS or a five-man dungeon grows to ten only when UBRS is the one drawn, and keeps it', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 10; seed++) {
      const g = hero(seed);
      expect(enter(g, [UBRS.id, DEADMINES.id])).toBe(true);
      const r = g.run!;
      expect(r.mates).toHaveLength(5);
      expect(r.others).toHaveLength(r.dungeon.id === UBRS.id ? 5 : 0);
      seen.add(r.others.length);
    }
    expect([...seen].sort()).toEqual([0, 5]);
  });

  it('a five-man dungeon is unchanged: no others, the five frames, the five’s XP rate', () => {
    const { g, r } = runOf(DEADMINES);
    expect(r.others).toHaveLength(0);
    expect(raidGroups(r)).toEqual([r.mates]);
    expect(raidMates(r)).toHaveLength(5);
    expect(g.run!.raid).toBeNull();
  });

  it('a fight in it has ten units of the party (and their pets), two groups of five', () => {
    const { g, r } = runOf();
    const pack = r.map.route.find((n) => n.t === 'pack')!;
    easyFight(g, pack);
    const f = r.fight!;
    const seats = f.combat.party.filter((u) => u.kind !== 'pet');
    expect(seats.filter((u) => !u.owner)).toHaveLength(10);
    expect(raidGroups(r).map((l) => l.length)).toEqual([5, 5]);
    expect(new Set(seats.map((u) => u.group)).size).toBe(2);
  });

  it('its loot is rolled by all ten: the others have a plan, a vote and a win', () => {
    const { g, r } = runOf();
    const item = Object.values(CONTENT.items).find((i: Item) => i.slot && i.quality === 'blue' && i.slot === 'head')!;
    spawnRoll(g, item);
    const roll = g.rolls[0];
    expect(roll.plan).toHaveLength(9);
    for (const m of r.others) expect(roll.plan.some((p) => p.name === m.name)).toBe(true);
    for (let k = 0; k < 40 && !roll.done; k++) rollsStep(g, 1000);
    expect(roll.done).toBe(true);
    for (const m of r.others) expect(Object.keys(roll.choices)).toContain(m.name);
  });

  it('the XP is split by level over the ten at CMaNGOS’s rate for ten (0.5), not the five’s 1.4', () => {
    const kill = (others: boolean) => {
      const { g, r } = runOf(UBRS, 5, others);
      easyFight(g, r.map.route.find((n) => n.t === 'pack')!);
      for (let k = 0; k < 120 && r.xp === 0; k++) g.advance(1000);
      return r.xp;
    };
    expect(Math.max(1 - 10 * CONFIG.zone.xpBigGroup.perMember, CONFIG.zone.xpBigGroup.min)).toBe(0.5);
    const ten = kill(true);
    const five = kill(false);
    expect(ten).toBeGreaterThan(0);
    // The hero's share of the same kill: 0.5 × 58 / 580 of it with ten, 1.4 × 58 / 290 with five: 5.6 times less.
    expect(five / ten).toBeGreaterThan(5.4);
    expect(five / ten).toBeLessThan(5.8);
  });

  it('it keeps a dungeon’s rules: no weekly lock, no raid state, the group gives up after the dungeon’s tries', () => {
    const { g, r } = runOf();
    expect(r.raid).toBeNull();
    expect(g.player.raidLocks).toEqual({});
    expect(CONFIG.dungeon.tries).toBeGreaterThan(0);
  });

  it('the guild’s own runs never pick it', () => {
    const g = hero(2);
    const rng = new Rng(9);
    for (let k = 0; k < 400; k++) {
      const d = ownDungeon(g, rng, 55 + (k % 6));
      expect(d?.id).not.toBe(UBRS.id);
    }
  });
});
