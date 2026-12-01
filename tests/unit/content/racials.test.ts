import { describe, expect, it } from 'vitest';
import { BASE, buildContent, lineOf, racialsOf, validateContent } from '../../../src/content/index.ts';
import type { Content } from '../../../src/content/index.ts';
import type { RacialDef } from '../../../src/content/types.ts';
import { CONTENT, WORLD, cloneContent } from '../helpers/content.ts';

/** A fixture world.racials on a copy of the content: each race gets the racials its base text names, one passive and the rest actives. */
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

describe('the racials', () => {
  it('on the real world every race has its set, one racial a text of the base, 29 in all', () => {
    for (const r of CONTENT.races) expect(racialsOf(CONTENT, r.id).map((d) => d.name).sort(), r.id).toEqual(r.racials.map((t) => t.spell).sort());
    expect(CONTENT.races.reduce((n, r) => n + r.racials.length, 0)).toBe(29);
    expect(CONTENT.races.every((r) => r.racials.every((t) => t.short.length <= 14))).toBe(true);
    expect(validateContent(buildContent(BASE, WORLD))).toEqual([]);
  });

  it('accepts a good set and derives the actives’ lines of the classes the race plays', () => {
    const c = withRacials();
    expect(validateContent(c)).toEqual([]);
    const orc = c.races.find((r) => r.id === 'orc')!;
    expect(racialsOf(c, 'orc')).toHaveLength(orc.racials.length);
    expect(() => lineOf(CONTENT, 'Guerrier', 'Not a racial')).toThrow(/Unknown spell line/);
    expect(lineOf(c, 'Guerrier', orc.racials[0].spell).ranks).toEqual([{ id: racialsOf(c, 'orc')[0].spells![0], rank: 1, level: 1, price: 0 }]);
  });

  it('names each fault', () => {
    let c = withRacials();
    c.races[0].racials[0].spell = 'Nonexistent';
    const e1 = validateContent(c).join('\n');
    expect(e1).toMatch(/"Nonexistent" matches 0 racials/);
    expect(e1).toMatch(/has no text in the base/);

    c = withRacials();
    c.races[0].racials[0].short = 'x'.repeat(15);
    expect(validateContent(c).join('\n')).toMatch(/races\[0\]\.racials\[0\]\.short: expected at most 14/);

    c = withRacials();
    c.racials[c.races[0].id][0].spells = [999999999];
    expect(validateContent(c).join('\n')).toMatch(/spell 999999999 is not in the world's spells/);

    c = withRacials();
    delete c.racials[c.races[1].id];
    expect(validateContent(c).join('\n')).toMatch(/expected the race to have an entry/);
  });
});
