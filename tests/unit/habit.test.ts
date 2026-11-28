import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { habitShare } from '../../src/sim/habit.ts';
import { beginCatchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { defaultSave } from '../../src/sim/player.ts';

/*
 * The player's habit of random dungeons (issue #11, sim/habit.ts): counted while online, the share of an absence follows it,
 * the catch-up itself is not play.
 */

const H = CONFIG.offline;
const HOUR = 3_600_000;
const MID = { ...defaultSave(CONTENT), cls: 'Chasseur', level: 45, zone: 'zone:33', equipment: dollOf(CONTENT, 'Chasseur', 45, 'green'), autoEquip: false, outingSteps: 20 };

describe('the share of an absence follows the online habit', () => {
  it('a player with no history gets the default share, and the habit takes over as they play', () => {
    const p = (playMs: number, dungeonMs: number) => ({ awayHabit: { playMs, dungeonMs } });
    expect(habitShare(p(0, 0))).toBe(0.25);
    expect(habitShare(p(H.habit.priorMs, 0))).toBeCloseTo(H.dungeons.share / 2, 10);
    expect(habitShare(p(20 * HOUR, 10 * HOUR))).toBeCloseTo(0.5, 1);
    expect(habitShare(p(20 * HOUR, 0))).toBeLessThan(0.03);
    expect(habitShare(p(20 * HOUR, 20 * HOUR))).toBeGreaterThan(0.9);
  });

  it('the zone counts as play; the window forgets the oldest play and keeps the ratio', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: MID });
    for (let i = 0; i < 100; i++) g.step();
    expect(g.player.awayHabit).toEqual({ playMs: 100 * CONFIG.tickMs, dungeonMs: 0 });
    g.player.awayHabit = { playMs: H.habit.windowMs, dungeonMs: H.habit.windowMs / 2 };
    g.step();
    expect(g.player.awayHabit.playMs).toBeCloseTo(H.habit.windowMs, 5);
    expect(g.player.awayHabit.dungeonMs / g.player.awayHabit.playMs).toBeCloseTo(0.5, 6);
  });

  it('a player who tags dungeons a lot gets more of them in an absence; the catch-up leaves the habit alone and the save keeps it', () => {
    const base = (habit: { playMs: number; dungeonMs: number }) => new Game({ content: CONTENT, seed: 11, save: { ...MID, awayHabit: habit } });
    const never = base({ playMs: 20 * HOUR, dungeonMs: 0 });
    const often = base({ playMs: 20 * HOUR, dungeonMs: 12 * HOUR });
    const a = beginCatchUp(never, 6 * HOUR)!;
    const b = beginCatchUp(often, 6 * HOUR)!;
    expect(a.share).toBeLessThan(0.05);
    expect(b.share).toBeCloseTo(0.55, 1);
    playCatchUp(a);
    playCatchUp(b);
    const ra = endCatchUp(a);
    const rb = endCatchUp(b);
    expect(rb.dungeons.runs).toBeGreaterThan(ra.dungeons.runs);
    expect(b.dungeonMs).toBeGreaterThan(a.dungeonMs);
    expect(never.player.awayHabit).toEqual({ playMs: 20 * HOUR, dungeonMs: 0 });
    expect(often.player.awayHabit).toEqual({ playMs: 20 * HOUR, dungeonMs: 12 * HOUR });
    expect(toSave(often.player).awayHabit).toEqual({ playMs: 20 * HOUR, dungeonMs: 12 * HOUR });
  }, 120_000);

  it('the setting still turns the dungeons off, whatever the habit', () => {
    const g = new Game({ content: CONTENT, seed: 12, save: { ...MID, awayHabit: { playMs: 20 * HOUR, dungeonMs: 15 * HOUR }, settings: { ...MID.settings, awayDungeons: false } } });
    expect(beginCatchUp(g, 2 * HOUR)!.share).toBe(0);
  });
});
