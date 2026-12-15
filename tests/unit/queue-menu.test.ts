import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import type { Game } from '../../src/sim/game.ts';
import { queueMenuEntries, finderTabFor } from '../../src/ui/queue-model.ts';

/* The queue eye's menu (issue #419): the lines per queue, and the finder tab a left click opens. */

const BG = 'bg:3';
const labels = (g: Game): string[] => queueMenuEntries(g).map((e) => e.label);
const withDj = (): Game => {
  const g = game(1, { level: 58 });
  expect(g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: ['dungeon:229:2'] })).toBe(true);
  return g;
};
const withBg = (): Game => {
  const g = game(1, { level: 25 });
  expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
  return g;
};
const both = (): Game => {
  const g = withDj();
  expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
  return g;
};

describe('the queue eye’s menu', () => {
  it('no queue: only Annuler', () => {
    expect(labels(game(1))).toEqual(['Annuler']);
  });
  it('a dungeon queue: the plain line, the dungeons’ tab', () => {
    const g = withDj();
    expect(queueMenuEntries(g).map((e) => e.act)).toEqual(['leaveDj', 'cancel']);
    expect(labels(g)).toEqual(['Quitter la file', 'Annuler']);
    expect(finderTabFor(g)).toBe('dj');
  });
  it('a battleground queue: the plain line, the battlegrounds’ tab', () => {
    const g = withBg();
    expect(queueMenuEntries(g).map((e) => e.act)).toEqual(['leaveBg', 'cancel']);
    expect(labels(g)).toEqual(['Quitter la file', 'Annuler']);
    expect(finderTabFor(g)).toBe('bg');
  });
  it('both queues: each line carries its queue’s name', () => {
    const g = both();
    expect(labels(g)).toEqual([`Quitter la file : ${g.queue!.label}`, `Quitter la file : ${g.content.pvp!.battlegrounds.find((b) => b.id === BG)!.name}`, 'Annuler']);
    expect(finderTabFor(g)).toBe('dj');
  });
  it('the prop phase keeps its line', () => {
    const g = withBg();
    g.bgQueue!.phase = 'prop';
    expect(labels(g)).toEqual(['Quitter la file', 'Annuler']);
    const d = withDj();
    d.queue!.phase = 'prop';
    expect(labels(d)).toEqual(['Quitter la file', 'Annuler']);
  });
});
