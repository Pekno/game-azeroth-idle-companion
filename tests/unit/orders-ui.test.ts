import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import type { OfflineReport } from '../../src/sim/offline.ts';
import { ordersText } from '../../src/ui/offline.ts';

/* The return summary's « Commandes » line: one delivered, one ready, one returned. */

const POTION = 'recipe:2330'; // Minor Healing Potion
const report = (orders: OfflineReport['orders']): OfflineReport => ({ orders }) as OfflineReport;

describe('the absence’s orders line', () => {
  it('says each order’s state in words', () => {
    const t = ordersText(CONTENT, report([
      { member: 'Thalorik', recipe: POTION, state: 'done' },
      { member: 'Bouclidur', recipe: POTION, state: 'ready' },
      { member: 'Mira', recipe: POTION, state: 'back' },
    ]));
    expect(t).toContain('(Thalorik) livrée');
    expect(t).toContain('(Bouclidur) prête, à retirer en ville');
    expect(t).toContain('(Mira) annulée, réactifs rendus');
    expect(t.split(' ; ')).toHaveLength(3);
  });

  it('is empty without orders', () => {
    expect(ordersText(CONTENT, report([]))).toBe('');
  });
});
