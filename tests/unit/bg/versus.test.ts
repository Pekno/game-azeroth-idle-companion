import { describe, expect, it } from 'vitest';
import { newFight, playerTarget } from '../../../src/sim/combat/index.ts';
import { versusFoe } from '../../../src/sim/combat/rotation.ts';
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

// Re-recorded for #579 (the casts' pushback: the party's casts are delayed by the foes' blows; the results are the same, the fights longer).
// Again for #604 (the pushback's CMaNGOS numbers: two of the three fights' lengths move, the results do not).
const PINNED: Array<[string, number]> = [['wipe', 13284.188949107192], ['wipe', 11200], ['wipe', 17581.50269491598]];

describe('prey', () => {
  const fightOf = (versus: boolean) => {
    const g = game(5);
    g.player.level = 40;
    const [a, b] = rollTeams(g, new Rng(5), DEF);
    return newFight({
      content: g.content, rng: new Rng(9), versus, minding: false,
      party: enemyUnits(g, group(a.slice(1), 5), { side: 'party', idOf: (i) => `p${i}` }),
      foes: enemyUnits(g, group(b, 5)),
    });
  };
  const mark = (f: ReturnType<typeof fightOf>) => {
    const pick = (us: typeof f.party) => us.find((u) => u.kind !== 'pet' && u.role !== 'heal')!;
    const mine = pick(f.party);
    const theirs = pick(f.foes);
    mine.prey = true;
    theirs.prey = true;
    return { mine, theirs };
  };

  it('is the first target of every enemy player and of versusFoe, on both sides', () => {
    const f = fightOf(true);
    expect(f.party.some((u) => u.role === 'heal') && f.foes.some((u) => u.role === 'heal')).toBe(true);
    const { mine, theirs } = mark(f);
    for (const foe of f.foes) if (foe.kind !== 'pet') expect(playerTarget(foe, f)).toBe(mine);
    for (const u of f.party) if (u.kind !== 'pet') expect(versusFoe(u, f)).toBe(theirs);
  });

  it('changes nothing with no prey, nor outside a versus fight', () => {
    const f = fightOf(true);
    for (const foe of f.foes) if (foe.kind !== 'pet') expect(playerTarget(foe, f)?.role).toBe('heal');
    const plain = fightOf(false);
    const { mine } = mark(plain);
    for (const foe of plain.foes) if (foe.kind !== 'pet') expect(playerTarget(foe, plain)).not.toBe(mine);
  });
});
