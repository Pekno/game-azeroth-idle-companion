import { describe, expect, it } from 'vitest';
import { BASE, buildContent } from '../../../src/content/index.ts';
import type { Content } from '../../../src/content/index.ts';
import type { RacialDef } from '../../../src/content/types.ts';
import { racialRows } from '../../../src/ui/racial-rows.ts';
import { CONTENT, WORLD, cloneContent } from '../helpers/content.ts';

function withRacials(): Content {
  const c = cloneContent();
  const spell = Number(Object.keys(c.spells).find((id) => c.spells[Number(id)].power === 'rage'));
  const racials: Record<string, RacialDef[]> = {};
  for (const r of c.races) {
    racials[r.id] = r.racials.map((t, i) => (i === 0
      ? { id: 1000 + i, name: t.spell, icon: 'spell_nature_bloodlust', kind: 'active' as const, spells: [spell] }
      : { id: 1000 + i, name: t.spell, icon: 'spell_nature_bloodlust', kind: 'passive' as const, fx: [{ k: 'stat' as const, aura: 'hpRegen' as const, v: [5] }] }));
  }
  return buildContent(BASE, { ...(WORLD as object), racials }) as Content;
}

describe('racialRows', () => {
  it('follows the base order and flags the active', () => {
    const c = withRacials();
    const rows = racialRows(c, 'troll');
    expect(rows.map((r) => r.name)).toEqual(c.races.find((r) => r.id === 'troll')!.racials.map((t) => t.spell));
    expect(rows.map((r) => r.active)).toEqual([true, false, false, false, false]);
    expect(rows[0].short.length).toBeLessThanOrEqual(14);
    expect(rows[0].text).not.toBe('');
  });
  it('lists every text of the base on the real world, and none for an unknown race', () => {
    for (const r of CONTENT.races) expect(racialRows(CONTENT, r.id).map((x) => x.name), r.id).toEqual(r.racials.map((t) => t.spell));
    expect(racialRows(withRacials(), 'nope')).toEqual([]);
  });
});
