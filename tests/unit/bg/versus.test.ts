import { describe, expect, it } from 'vitest';
import { newFight } from '../../../src/sim/combat/index.ts';
import { buildParty, enemyUnits } from '../../../src/sim/combat-party.ts';
import { rollTeams } from '../../../src/sim/bg/roster.ts';
import { Rng } from '../../../src/sim/rng.ts';
import type { PvpEnemy } from '../../../src/sim/pvp.ts';
import { CONTENT, game } from '../helpers/content.ts';

/*
 * `versus` (FightOptions.versus): two groups of players fight with no favoured side. The same two groups, fought twice with the sides swapped,
 * split the wins; and a road PvP fight (no `versus`) is what it was.
 */

const DEF = CONTENT.pvp!.battlegrounds.find((b) => b.id === 'bg:3')!;

/** `n` players of a rolled side, its healer among them (healer first), as the enemy rows `enemyUnits` takes. */
const group = (side: readonly PvpEnemy[], n: number): PvpEnemy[] => {
  const heal = side.find((p) => p.role === 'heal')!;
  return [heal, ...side.filter((p) => p !== heal).slice(0, n - 1)];
};

/** Party wins of two fights of the same groups, the sides swapped. */
const swapped = (seed: number, level: number, n: number): { first: string; second: string } => {
  const g = game(seed);
  g.player.level = level;
  const [a, b] = rollTeams(g, new Rng(seed), DEF);
  const A = group(a.slice(1), n);
  const B = group(b, n);
  const play = (p: PvpEnemy[], f: PvpEnemy[], k: number): string =>
    newFight({
      content: g.content,
      rng: new Rng(seed * 7 + k),
      party: enemyUnits(g, p, { side: 'party', idOf: (i) => `p${i}` }),
      foes: enemyUnits(g, f),
      versus: true,
      minding: false,
    }).run(600_000);
  return { first: play(A, B, 1), second: play(B, A, 2) };
};

describe('versus', () => {
  for (const [n, lo, hi] of [[5, 0.4, 0.6], [3, 0.38, 0.62]] as const) {
    for (const level of [25, 60]) {
      it(`gives the party side ${lo * 100}-${hi * 100} % of the wins at ${n} against ${n}, level ${level}`, () => {
        let wins = 0;
        let games = 0;
        for (let seed = 1; seed <= 60; seed++) {
          const r = swapped(seed, level, n);
          for (const o of [r.first, r.second]) {
            expect(o).not.toBe('timeout');
            games++;
            if (o === 'win') wins++;
          }
        }
        expect(wins / games).toBeGreaterThanOrEqual(lo);
        expect(wins / games).toBeLessThanOrEqual(hi);
      }, 240_000);
    }
  }
});

describe('a fight without versus', () => {
  it('is what a road PvP fight was (result and length pinned)', () => {
    const out: Array<[string, number]> = [];
    for (const seed of [1, 2, 3]) {
      const g = game(seed);
      g.player.level = 30;
      const { party } = buildParty(g, null, { pvp: true });
      const foes = enemyUnits(g, [
        { name: 'Ennemi', race: 'orc', cls: 'Mage', gender: 'm', role: 'dps', level: 20, gs: 0.05 },
        { name: 'Autre', race: 'orc', cls: 'Guerrier', gender: 'm', role: 'dps', level: 20, gs: 0.05 },
      ]);
      const f = newFight({ content: g.content, rng: new Rng(seed), party, foes, minding: false });
      out.push([f.run(600_000), f.now]);
    }
    expect(out).toEqual(PINNED);
  });
});

const PINNED: Array<[string, number]> = [['wipe', 9900], ['wipe', 9900], ['wipe', 9981.50269491598]];
