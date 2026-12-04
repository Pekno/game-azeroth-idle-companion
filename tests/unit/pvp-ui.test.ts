import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import type { OfflineReport } from '../../src/sim/offline.ts';
import type { OutingNode } from '../../src/sim/zone.ts';
import type { PvpEnemy } from '../../src/sim/pvp.ts';
import { viewOf } from '../../src/ui/achievements.ts';
import { pvpText } from '../../src/ui/offline.ts';
import { nodeTitle } from '../../src/ui/outing.ts';
import { enemyLevelText, enemySideOf, enemyWho } from '../../src/ui/pvp.ts';

/* What the interface says of a PvP step: its title, its enemies, the JcJ achievements' tab and the absence's line. */

const orc = (extra: Partial<PvpEnemy> = {}): PvpEnemy => ({ name: 'Grumak', race: 'orc', cls: 'Guerrier', gender: 'm', role: 'dps', level: 23, ...extra });
const human = (): PvpEnemy => ({ name: 'Edwin', race: 'humain', cls: 'Voleur', gender: 'm', role: 'dps', level: 40, ganker: true });

describe('the PvP step in words', () => {
  it('names the side by the enemies’ race, one or several', () => {
    const many: OutingNode = { kind: 'pvp', pvp: [orc(), orc({ name: 'Zug' })] };
    const one: OutingNode = { kind: 'pvp', pvp: [human()] };
    expect(nodeTitle(many, CONTENT)).toBe('Joueurs de la Horde');
    expect(nodeTitle(one, CONTENT)).toBe('Un joueur de l’Alliance');
    expect(nodeTitle({ ...one, failed: true }, CONTENT)).toBe('Un joueur de l’Alliance (perdu)');
  });

  it('reads each enemy’s race and class, and his level as ?? for a skull', () => {
    expect(enemySideOf(CONTENT, orc())).toBe('horde');
    expect(enemySideOf(CONTENT, human())).toBe('alliance');
    expect(enemyWho(CONTENT, orc())).toBe('Orc, Guerrier');
    expect(enemyLevelText(20, orc())).toBe('23');
    expect(enemyLevelText(20, human())).toBe('??');
  });
});

describe('the JcJ achievements’ tab', () => {
  it('holds the honorable-kill series', () => {
    const pvp = CONTENT.achievements.filter((a) => a.cat === 'pvp');
    expect(pvp.length).toBeGreaterThan(0);
    for (const a of pvp) expect(viewOf(a)).toBe('pvp');
  });
});

describe('the absence’s PvP line', () => {
  const r = (fights: number, hks: number, deaths: number, honor = 0) => ({ pvp: { fights, hks, deaths, honor } }) as OfflineReport;
  it('counts the fights, the honorable wins and the deaths, in the right plural', () => {
    expect(pvpText(r(3, 2, 1, 124))).toBe('JcJ : 3 combats · 2 victoires honorables · 124 honneur · 1 mort');
    expect(pvpText(r(3, 2, 1))).toBe('JcJ : 3 combats · 2 victoires honorables · 1 mort');
    expect(pvpText(r(1, 1, 0))).toBe('JcJ : 1 combat · 1 victoire honorable');
    expect(pvpText(r(2, 0, 2))).toBe('JcJ : 2 combats · aucune victoire honorable · 2 morts');
  });
});
