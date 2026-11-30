import { describe, expect, it } from 'vitest';
import { isSpirit, mateAuras } from '../../src/sim/auras.ts';
import type { Game } from '../../src/sim/game.ts';
import type { Mate } from '../../src/sim/types.ts';
import { SCRIPTS } from '../../src/sim/combat/talent-scripts/index.ts';
import { playerHpText, raidCellText } from '../../src/ui/frame-text.ts';
import { dummy, fightOf, hero, mate } from './helpers/combat.ts';

/* The frames' « Esprit » state (issue #28): a member the fight holds as a spirit of Redemption reads as a spirit and keeps his buff row, until his window ends. */

function stub() {
  const tank = hero('Guerrier', 40, 'tank');
  const p = mate('Prêtre', 40, 'heal', 'Esprit', null, undefined, { id: 'm:priest' });
  (p.scripts ??= []).push({ id: 'priest.spiritOfRedemption', script: SCRIPTS['priest.spiritOfRedemption'], v: 1, v2: 0, spells: {} });
  const foe = dummy(40, { hp: 1e9 });
  const combat = fightOf([tank, p], [foe], 5);
  const m = { name: 'Esprit', me: false, gone: false, hp: 0 } as unknown as Mate;
  const g = {
    mode: 'zone',
    zone: { phase: 'fight', fight: { combat, units: new Map([[p.id, m]]) } },
    combat: { names: new Map() },
  } as unknown as Game;
  return { combat, p, foe, m, g };
}

describe('the frames of a spirit of Redemption', () => {
  it('reads Esprit while the window lasts, with the spirit buff, then Mort', () => {
    const { combat, p, foe, m, g } = stub();
    expect(isSpirit(g, m)).toBe(false);
    (combat as unknown as { fall(u: unknown, by: unknown): void }).fall(p, foe);
    expect(isSpirit(g, m)).toBe(true);
    const auras = mateAuras(g, m);
    expect(auras.length).toBe(1);
    expect(auras[0].left).toBeGreaterThan(0);
    combat.advance(combat.now + 16000);
    expect(isSpirit(g, m)).toBe(false);
    expect(mateAuras(g, m)).toEqual([]);
  });

  it('writes « Esprit » on the player frame and the raid cell, and keeps Mort, Fantôme and Parti', () => {
    expect(playerHpText(false, true, false, 0, 450)).toBe('Esprit');
    expect(playerHpText(true, false, true, 0, 450)).toBe('Fantôme');
    expect(playerHpText(false, false, true, 0, 450)).toBe('Mort');
    expect(playerHpText(false, false, false, 450, 450)).toMatch(/450 \/ 450/);
    expect(raidCellText(false, true, false, 100)).toBe('Esprit');
    expect(raidCellText(false, false, true, 0)).toBe('Mort');
    expect(raidCellText(true, false, true, 0)).toBe('Parti');
    expect(raidCellText(false, false, false, 62.4)).toBe('62 %');
  });
});
