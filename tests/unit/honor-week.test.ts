import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { decayOf, heroRank, realmFloors, settleRp, settleWeek, weekResult } from '../../src/sim/honor.ts';
import { game } from './helpers/content.ts';

/* The weekly settle: the `week` command (sim/honor.ts settleWeek). */

const H = CONFIG.honor;
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const week = (g: Game, id: string): string[] => {
  g.takeEvents();
  g.dispatch({ type: 'week', weekId: id });
  return chat(g);
};
const played = (kills: number, points: number, rp = 0, wk = '5'): Game => {
  const g = game(1);
  Object.assign(g.player.honor, { week: wk, kills, points, rp });
  return g;
};
const side = (g: Game): 'alliance' | 'horde' => (g.content.races.find((r) => r.id === g.player.race)?.faction === 'horde' ? 'horde' : 'alliance');

describe('the week command', () => {
  it('takes the first id and settles nothing', () => {
    const g = game(1);
    expect(week(g, '7')).toEqual([]);
    expect(g.player.honor).toMatchObject({ week: '7', kills: 0, rp: 0, last: null });
  });
  it('ignores an empty id, an earlier id, the same id and another format', () => {
    const g = played(20, 3000, 2000, '7');
    const before = structuredClone(g.player.honor);
    for (const id of ['', '   ', '7', '3', '2026-W10']) expect(week(g, id)).toEqual([]);
    expect(g.player.honor).toEqual(before);
  });
  it('one week with 20 kills gives a standing and rank points, and resets the week', () => {
    const g = played(20, 12_000, 0);
    const exp = weekResult(side(g), '5', 20, 12_000);
    const lines = week(g, '6');
    expect(exp.standing).toBeGreaterThan(0);
    expect(g.player.honor.rp).toBe(settleRp(0, exp.earned));
    expect(g.player.honor).toMatchObject({ week: '6', kills: 0, points: 0 });
    expect(g.player.honor.last).toMatchObject({ week: '5', kills: 20, points: 12_000, standing: exp.standing, decay: 0, was: 0 });
    expect(lines[0]).toContain('Semaine terminée');
    expect(lines.some((l) => l.startsWith('Tu es maintenant'))).toBe(true);
    expect(g.player.honor.best).toBe(heroRank(g.player));
  });
  it('under 15 kills earns nothing and only decays', () => {
    const g = played(9, 800, 10_000);
    const lines = week(g, '6');
    expect(lines[0]).toBe('Pas assez de victoires honorables (9/15) : aucun classement.');
    expect(g.player.honor.rp).toBe(settleRp(10_000, 0));
    expect(g.player.honor.rp).toBe(10_000 - decayOf(10_000) / 2);
    expect(g.player.honor.last).toMatchObject({ standing: 0, earned: 0, decay: decayOf(10_000) });
  });
  it('an absence of 5 weeks is one settle then 4 weeks of decay alone', () => {
    const g = played(0, 0, 20_000);
    let rp = settleRp(20_000, 0);
    for (let i = 0; i < 4; i++) rp = settleRp(rp, 0);
    const lines = week(g, '10');
    expect(g.player.honor.rp).toBe(rp);
    expect(lines.some((l) => l.startsWith('4 semaines sans combattre : −'))).toBe(true);
  });
  it('a loss is halved, capped at 2,500, and never goes under 0', () => {
    expect(settleRp(10_000, 0)).toBe(9_000);
    expect(settleRp(60_000, 0)).toBe(57_500);
    expect(settleRp(100, 0)).toBe(90);
    const g = played(0, 0, 1);
    for (let i = 6; i < 30; i++) week(g, String(i));
    expect(g.player.honor.rp).toBeGreaterThanOrEqual(0);
    expect(week(played(0, 0, 0), '99')).toEqual([]);
  });
  it('says « Tu redescends » when the rank is lost', () => {
    const g = played(0, 0, H.ranks[2]!.min); // rank 3
    const lines = week(g, '6');
    expect(heroRank(g.player)).toBe(2);
    expect(lines.some((l) => l.startsWith('Tu redescends'))).toBe(true);
    expect(g.player.honor.last!.was).toBe(3);
  });
  it('says « Tu restes » when a ranked week keeps the rank', () => {
    // Rank 3 at 8,000 rp: the week's decay is 1,600 and the third floor earns 2,000, so the rank points hold.
    const g = played(30, realmFloors(side(played(0, 0)), '5')[2]!, H.ranks[2]!.min + 1000);
    const lines = week(g, '6');
    expect(heroRank(g.player)).toBe(3);
    expect(lines.some((l) => l.startsWith('Tu restes'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Tu es maintenant') || l.startsWith('Tu redescends'))).toBe(false);
  });
  it('is journaled: a replay rebuilds the same honor', () => {
    const a = played(20, 12_000, 3000);
    a.dispatch({ type: 'week', weekId: '6' });
    a.step(CONFIG.tickMs);
    a.dispatch({ type: 'week', weekId: '9' });
    a.step(CONFIG.tickMs);
    expect(a.journal.filter((j) => j.cmd.type === 'week')).toHaveLength(2);
    const b = game(1);
    Object.assign(b.player.honor, { week: '5', kills: 20, points: 12_000, rp: 3000 });
    for (const j of a.journal) {
      b.dispatch(j.cmd);
      b.step(CONFIG.tickMs);
    }
    expect(b.player.honor).toEqual(a.player.honor);
  });
  it('settleWeek returns the lines it said', () => {
    const g = played(9, 800, 10_000);
    expect(settleWeek(g, '6')).toHaveLength(2); // the missed week, then the rank lost (10,000 → 9,000)
  });
});
