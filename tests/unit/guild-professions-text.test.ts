import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { craftSkillOf, personCrafts } from '../../src/sim/artisans.ts';
import { Game } from '../../src/sim/game.ts';
import { mateProfessions } from '../../src/sim/professions.ts';
import { playerName } from '../../src/sim/names.ts';
import { activeProfession, professionFilter, professionIds, professionLines, professionsBlock, professionsShort } from '../../src/ui/profile.ts';

/* Guild crafters (issue #2), step 3: the professions as text in the guild window. */

const g = new Game({ content: CONTENT, seed: 1, save: veteranSave(CONTENT) });
const NAMES = Array.from({ length: 400 }, (_, i) => playerName(CONTENT, i, i % 2 ? 'horde' : 'alliance'));
const crafter = NAMES.find((n) => personCrafts(n).length > 0 && mateProfessions(n).length === 0)!;
const none = NAMES.find((n) => personCrafts(n).length === 0 && mateProfessions(n).length === 0)!;
const gatherer = NAMES.find((n) => personCrafts(n).length === 0 && mateProfessions(n).length > 0)!;

describe('the « Métiers » block', () => {
  it('names a craft with its skill and its rank, and the pace of a member', () => {
    const craft = personCrafts(crafter)[0];
    const html = professionsBlock(g, { name: crafter, level: 60, crafts: { [craft]: 225 }, pace: 1.3 });
    expect(html).toContain('Métiers');
    expect(html).toMatch(/ 225 · Expert/);
    expect(html).toContain('Progresse vite');
  });

  it('gives a contact the same lines without the pace line', () => {
    const html = professionsBlock(g, { name: crafter, level: 60 });
    expect(html).toContain(` ${craftSkillOf({ name: crafter, level: 60 }, personCrafts(crafter)[0])}`);
    expect(html).not.toContain('Progresse');
  });

  it('says « Aucun métier » for nobody, and lists a gatherer by its skill alone', () => {
    expect(professionsBlock(g, { name: none, level: 30 })).toContain('Aucun métier');
    const lines = professionLines(g, { name: gatherer, level: 30 });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.rank === undefined)).toBe(true);
    expect(professionsShort(g, { name: gatherer, level: 30 })).toMatch(/^\D+ \d+/);
  });

  it('filters: lists only the professions someone has, and drops a pick nobody has', () => {
    const people = [{ name: crafter, level: 60 }, { name: none, level: 60 }];
    const id = professionIds(g, people[0])[0];
    expect(professionFilter(g, people, null)).toContain(`&quot;value&quot;:&quot;${id}&quot;`);
    expect(professionFilter(g, [people[1]], null)).not.toContain('&quot;value&quot;:&quot;alchemy&quot;');
    expect(activeProfession(g, people, id)).toBe(id);
    expect(activeProfession(g, [people[1]], id)).toBeNull();
  });
});
