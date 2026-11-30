import { describe, expect, it } from 'vitest';
import { assertContent, buildContent, validateContent } from '../../src/content/index.ts';
import type { Content, TalentDef } from '../../src/content/types.ts';
import { BASE, CONTENT, WORLD } from './helpers/content.ts';
import { FIXTURE_IDS as ID, withTalents } from './helpers/talents.ts';

/*
 * The talent model (content/types/talents.ts) and its validator (content/validate/talents.ts): the world without trees is valid
 * (the fields default to empty), the fixture (helpers/talents.ts) is valid, and each rule has its error.
 */

/** The messages the fixture makes once `edit` has changed it. */
const broken = (edit: (c: Content) => void): string => {
  const c = withTalents();
  edit(c);
  return validateContent(c).join('\n');
};
const talent = (c: Content, id: number): TalentDef => c.talents[id];
const fx = (c: Content, id: number, i = 0) => talent(c, id).fx[i] as unknown as Record<string, unknown>;
const line = (c: Content, cls: string, name: string) => c.classSpells[cls].lines.find((l) => l.line === name)!;

describe('the talent content', () => {
  it('defaults to no trees while world.json has none, and the content is valid', () => {
    if (!('talentTabs' in (WORLD as Record<string, unknown>))) {
      expect(CONTENT.talentTabs).toEqual([]);
      expect(CONTENT.talents).toEqual({});
      expect(CONTENT.talentPoints).toEqual([]);
    }
    expect(validateContent(buildContent(BASE, WORLD))).toEqual([]);
    expect(() => assertContent(buildContent(BASE, WORLD))).not.toThrow();
  });

  it('the fixture validates clean and leaves the real content untouched', () => {
    expect(validateContent(withTalents())).toEqual([]);
    expect(Object.keys(CONTENT.talents)).not.toContain(String(ID.deflection));
  });

  it('the fixture has one effect of each kind, a prerequisite, a none and an active talent', () => {
    const c = withTalents();
    const kinds = new Set(Object.values(c.talents).flatMap((t) => t.fx.map((e) => e.k)));
    expect([...kinds].sort()).toEqual(['mod', 'proc', 'script', 'stat']);
    expect(talent(c, ID.impale).req).toEqual({ talent: ID.heroicStrike, rank: 3 });
    expect(talent(c, ID.angerManagement).none).toEqual(['other']);
    expect(line(c, 'Guerrier', 'Whirlwind').talent).toBe(ID.mortalStrike);
  });

  it('refuses a tab whose class is unknown, or a class without exactly three tabs', () => {
    expect(broken((c) => void (line(c, 'Mage', 'Fireball').tree = 9001))).toMatch(/classSpells\.Mage\.lines\[\d+\]\.tree/);
    expect(broken((c) => void (c.talentTabs[0].cls = 'Nobody'))).toMatch(/talentTabs\[0\]\.cls/);
    expect(broken((c) => void c.talentTabs.pop())).toMatch(/talentTabs\.Mage: expected exactly three tabs/);
    expect(broken((c) => void (c.talentTabs[1].order = 0))).toMatch(/two tabs of order 0/);
  });

  it('refuses a talent whose tab is unknown, a tier or column out of range, or a cell held twice', () => {
    expect(broken((c) => void (talent(c, ID.deflection).tab = 1))).toMatch(/talents\.9102\.tab/);
    expect(broken((c) => void (talent(c, ID.deflection).tier = 7))).toMatch(/talents\.9102\.tier/);
    expect(broken((c) => void (talent(c, ID.deflection).col = 4))).toMatch(/talents\.9102\.col/);
    expect(broken((c) => void (talent(c, ID.deflection).col = 0))).toMatch(/another talent already holds/);
  });

  it('refuses ranks of the wrong count or repeated', () => {
    expect(broken((c) => void (talent(c, ID.deflection).ranks = []))).toMatch(/talents\.9102\.ranks/);
    expect(broken((c) => void (talent(c, ID.deflection).ranks = [1, 2, 3, 4, 5, 6]))).toMatch(/talents\.9102\.ranks/);
    expect(broken((c) => void (talent(c, ID.deflection).ranks = [5, 5]))).toMatch(/distinct spell ids/);
  });

  it('refuses a bad prerequisite: unknown, other tree, not lower, or the wrong rank', () => {
    expect(broken((c) => void (talent(c, ID.impale).req = { talent: 1, rank: 3 }))).toMatch(/talents\.9103\.req/);
    expect(broken((c) => void (talent(c, ID.impale).req = { talent: ID.arcaneFocus, rank: 2 }))).toMatch(/another tree/);
    expect(broken((c) => void (talent(c, ID.impale).req = { talent: ID.flurry, rank: 2 }))).toMatch(/lower tier/);
    expect(broken((c) => void (talent(c, ID.impale).req!.rank = 2))).toMatch(/talents\.9103\.req\.rank/);
  });

  it('refuses a per-rank array of the wrong length', () => {
    expect(broken((c) => void (fx(c, ID.deflection).v = [1]))).toMatch(/talents\.9102\.fx\[0\]\.v: expected 2 numbers/);
    expect(broken((c) => void (fx(c, ID.flurry).chance = [5]))).toMatch(/\.chance: expected 2 numbers/);
    expect(broken((c) => void (fx(c, ID.flurry).spell = [133]))).toMatch(/\.spell: expected 2 numbers/);
    expect(broken((c) => void (fx(c, ID.unbridledWrath).v2 = [1]))).toMatch(/\.v2: expected 2 numbers/);
  });

  it('refuses an unknown stat aura, modifier op, proc event or effect kind', () => {
    expect(broken((c) => void (fx(c, ID.deflection).aura = 'nope'))).toMatch(/unknown aura "nope"/);
    expect(broken((c) => void (fx(c, ID.heroicStrike).op = 'nope'))).toMatch(/unknown spell modifier "nope"/);
    expect(broken((c) => void (fx(c, ID.flurry).on = 'nope'))).toMatch(/unknown proc event "nope"/);
    expect(broken((c) => void (fx(c, ID.flurry).k = 'nope'))).toMatch(/unknown effect kind "nope"/);
  });

  it('refuses a mask that is not a decimal string of a non-zero integer', () => {
    for (const bad of ['0', '0x10', '', '-4', '1.5']) {
      expect(broken((c) => void (fx(c, ID.heroicStrike).mask = bad)), bad).toMatch(/\.mask: expected a decimal string/);
    }
  });

  it('refuses a proc spell that is not in the world', () => {
    expect(broken((c) => void (fx(c, ID.flurry).spell = [133, 987654321]))).toMatch(/987654321 is not in the world/);
  });

  it('checks the active talents’ lines both ways', () => {
    expect(broken((c) => void (talent(c, ID.mortalStrike).line = 'Nothing'))).toMatch(/talents\.9104\.line/);
    expect(broken((c) => void (line(c, 'Guerrier', 'Whirlwind').talent = undefined))).toMatch(/does not name this talent/);
    expect(broken((c) => void (line(c, 'Guerrier', 'Slam').talent = 9999))).toMatch(/classSpells\.Guerrier\.lines\[\d+\]\.talent: expected a talent/);
    expect(broken((c) => void (line(c, 'Mage', 'Fireball').talent = ID.mortalStrike))).toMatch(/in another class/);
  });

  it('wants effects or a no-mechanic reason (except an active talent), and known codes', () => {
    expect(broken((c) => void (talent(c, ID.deflection).fx = []))).toMatch(/talents\.9102: expected effects or a no-mechanic reason/);
    expect(broken((c) => void (talent(c, ID.angerManagement).none = ['nope' as never]))).toMatch(/unknown no-mechanic code "nope"/);
    expect(broken((c) => void (talent(c, ID.angerManagement).none = []))).toMatch(/talents\.9105/);
  });

  it('wants an icon on every talent and tab', () => {
    expect(broken((c) => void (talent(c, ID.deflection).icon = ''))).toMatch(/talents\.9102\.icon/);
    expect(broken((c) => void (c.talentTabs[0].icon = ''))).toMatch(/talentTabs\[0\]\.icon/);
  });

  it('checks the points by level: 61 entries, never down, 0 at 9, 1 at 10, 51 at 60', () => {
    expect(broken((c) => void c.talentPoints.pop())).toMatch(/talentPoints: expected 61/);
    expect(broken((c) => void (c.talentPoints[30] = 0))).toMatch(/never go down/);
    expect(broken((c) => void (c.talentPoints[10] = 2))).toMatch(/0 points at level 9 and 1 at level 10/);
    expect(broken((c) => void (c.talentPoints[60] = 52))).toMatch(/talentPoints\[60\]/);
  });
});

describe('the shaman’s DPS spec', () => {
  it('is « Amélioration », the melee one', () => {
    const spec = CONTENT.classes.Chaman.hero!.specs.dps!;
    expect(spec.name).toBe('Amélioration');
    expect(spec.stats.str).toBe(1);
  });
});
