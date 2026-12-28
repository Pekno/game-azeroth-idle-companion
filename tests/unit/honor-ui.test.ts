import { describe, expect, it } from 'vitest';
import { honorRows, resetText } from '../../src/ui/honor.ts';
import type { Player } from '../../src/sim/types.ts';

/* The « Honneur » tab's model: rank line, bar, the week's estimate, last week's settle, the reset line. */

type H = Player['honor'];
const honor = (o: Partial<H> = {}): Pick<Player, 'honor'> => ({ honor: { week: '2026-W49', kills: 0, points: 0, rp: 0, best: 0, last: null, ...o } });
const NOW = new Date(2026, 11, 2, 12, 0, 0).getTime(); // a Wednesday noon

describe('honorRows', () => {
  it('no rank at 9 kills: the count under 15 and the requirement', () => {
    const m = honorRows(honor({ kills: 9, points: 800 }), 'alliance', '2026-W49', NOW, 9);
    expect(m.rank).toBe(0);
    expect(m.rankLine).toBe('Aucun grade');
    const week = m.sections[0]!.rows;
    expect(week[0]!.value).toBe('9/15');
    expect(week.find((r) => r.label === 'Classement estimé')!.value).toBe('15 victoires requises');
  });

  it('rank 4 mid-week: title, grade, bar and next rank', () => {
    const m = honorRows(honor({ kills: 20, points: 3000, rp: 12_400, best: 4 }), 'alliance', '2026-W49', NOW, 41);
    expect(m.rankLine).toBe('Sergent-chef (Grade 4)');
    expect(m.barLabel).toBe('12 400/15 000');
    expect(m.fill).toBeCloseTo(0.48, 2);
    expect(m.next).toBe('Prochain grade : Sergent-major');
    expect(m.sections[0]!.rows.find((r) => r.label === 'Classement estimé')!.value).toMatch(/e$/);
    expect(m.sections.at(-1)!.rows[0]!.value).toBe('41');
  });

  it('rank 14: the top, the Horde’s title', () => {
    const m = honorRows(honor({ rp: 70_000, best: 14 }), 'horde', '2026-W49', NOW);
    expect(m.rank).toBe(14);
    expect(m.rankLine).toBe('Grand seigneur de guerre (Grade 14)');
    expect(m.barLabel).toBe('Grade maximum');
    expect(m.fill).toBe(1);
  });

  it('a rank lost last week is named, and the points show the decay', () => {
    const last = { week: '2026-W48', kills: 18, points: 900, standing: 640, earned: 2900, decay: 2380, was: 3 };
    const m = honorRows(honor({ rp: 3000, best: 3, last }), 'alliance', '2026-W49', NOW);
    const rows = m.sections.find((s) => s.head === 'Semaine dernière')!.rows;
    expect(rows.find((r) => r.label === 'Points de grade')!.value).toBe('+2 900 (−2 380)');
    expect(rows.find((r) => r.label === 'Grade perdu')!.value).toBe('Sergent');
    expect(rows.find((r) => r.label === 'Classement')!.value).toBe('640e');
  });

  it('names Monday as the reset, in days then hours', () => {
    expect(resetText(NOW)).toBe('lundi (dans 4 j)');
    expect(resetText(new Date(2026, 11, 6, 22, 0).getTime())).toBe('lundi (dans 2 h)');
  });
});
