import type { BuildDef, Content, TalentDef, TalentTab } from '../../../src/content/types.ts';
import { talentSetOf, type TalentSet } from '../../../src/sim/combat/index.ts';
import { buildPoints, pointsAt } from '../../../src/sim/talents.ts';
import type { Role } from '../../../src/sim/types.ts';
import { CONTENT } from './content.ts';

/*
 * A small set of talent trees on a copy of the real content, for the tests of the talent lanes that want small, known trees (the world carries
 * Classic's own now: the copy replaces them). Two classes, three tabs each (the validator wants three), a few talents on the first tab
 * of each, one of every effect kind. Ids are the fixture's own: 9001+ for tabs, 9101+ for talents. `FIXTURE_IDS` names the talents.
 *
 *   Guerrier / Arms (tab 9001)
 *     9101 Improved Heroic Strike  tier 0 col 0  3 ranks  mod cost (flat, Heroic Strike's family flags)
 *     9102 Deflection              tier 0 col 1  2 ranks  stat parry
 *     9105 Anger Management        tier 0 col 2  1 rank   no mechanic (`other`)
 *     9103 Impale                  tier 1 col 0  2 ranks  requires 9101 at 3/3; mod critDamage
 *     9106 Flurry                  tier 2 col 0  2 ranks  proc on meleeCrit casting Fireball's spell (a stand-in), 100 %
 *     9107 Unbridled Wrath         tier 2 col 1  2 ranks  script `fixture` with v and v2
 *     9104 Mortal Strike           tier 6 col 1  1 rank   an active talent: grants the line « Whirlwind » (a real line, standing in)
 *   Mage / Arcane (tab 9004)
 *     9201 Arcane Focus            tier 0 col 0  2 ranks  mod hit; also a `none` (`range`)
 *     9202 Improved Fireball       tier 0 col 1  3 ranks  mod castTime (flat ms)
 *
 * The other tabs (9002, 9003, 9005, 9006) are empty. `talentPoints` is a point a level from 10 (0 below, 51 at 60).
 */

export const FIXTURE_ARMS = 9001;
export const FIXTURE_ARCANE = 9004;

export const FIXTURE_IDS = {
  heroicStrike: 9101,
  deflection: 9102,
  impale: 9103,
  mortalStrike: 9104,
  angerManagement: 9105,
  flurry: 9106,
  unbridledWrath: 9107,
  arcaneFocus: 9201,
  improvedFireball: 9202,
} as const;

/** A copy of `content` (the real one by default, never mutated) with the fixture's trees and points by level; the copy is the caller's to change. */
export function withTalents(content: Content = CONTENT): Content {
  const out = structuredClone(content);
  const spell = (id: number) => {
    const s = out.spells[id];
    if (!s) throw new Error(`the fixture needs spell ${id}`);
    return s;
  };
  const heroic = spell(78);
  const fireball = spell(133);
  const tab = (id: number, cls: string, name: string, order: 0 | 1 | 2, bg: string): TalentTab => ({ id, cls, name, order, icon: 'ability_rogue_ambush', bg });
  out.talentTabs = [
    tab(9001, 'Guerrier', 'Arms', 0, 'warriorarms'),
    tab(9002, 'Guerrier', 'Fury', 1, 'warriorfury'),
    tab(9003, 'Guerrier', 'Protection', 2, 'warriorprotection'),
    tab(9004, 'Mage', 'Arcane', 0, 'magearcane'),
    tab(9005, 'Mage', 'Fire', 1, 'magefire'),
    tab(9006, 'Mage', 'Frost', 2, 'magefrost'),
  ];
  const t = (def: Omit<TalentDef, 'icon'>): TalentDef => ({ icon: 'ability_rogue_ambush', ...def });
  const list: TalentDef[] = [
    t({ id: 9101, tab: 9001, tier: 0, col: 0, name: 'Improved Heroic Strike', ranks: [12282, 12663, 12664],
      fx: [{ k: 'mod', op: 'cost', fam: heroic.family, mask: heroic.familyFlags, v: [-1, -2, -3] }] }),
    t({ id: 9102, tab: 9001, tier: 0, col: 1, name: 'Deflection', ranks: [16462, 16463],
      fx: [{ k: 'stat', aura: 'parry', v: [1, 2] }] }),
    t({ id: 9105, tab: 9001, tier: 0, col: 2, name: 'Anger Management', ranks: [12296], fx: [], none: ['other'] }),
    t({ id: 9103, tab: 9001, tier: 1, col: 0, name: 'Impale', ranks: [16493, 16494], req: { talent: 9101, rank: 3 },
      fx: [{ k: 'mod', op: 'critDamage', pct: true, fam: heroic.family, mask: heroic.familyFlags, v: [10, 20] }] }),
    t({ id: 9106, tab: 9001, tier: 2, col: 0, name: 'Flurry', ranks: [12319, 12971],
      fx: [{ k: 'proc', on: 'meleeCrit', chance: [100, 100], spell: [133, 133], cdMs: 0 }] }),
    t({ id: 9107, tab: 9001, tier: 2, col: 1, name: 'Unbridled Wrath', ranks: [12322, 12999],
      fx: [{ k: 'script', id: 'fixture', v: [8, 16], v2: [1, 2] }] }),
    t({ id: 9104, tab: 9001, tier: 6, col: 1, name: 'Mortal Strike', ranks: [12294], line: 'Whirlwind', fx: [] }),
    t({ id: 9201, tab: 9004, tier: 0, col: 0, name: 'Arcane Focus', ranks: [11222, 11223],
      fx: [{ k: 'mod', op: 'hit', fam: fireball.family, mask: fireball.familyFlags, v: [-2, -4] }], none: ['range'] }),
    t({ id: 9202, tab: 9004, tier: 0, col: 1, name: 'Improved Fireball', ranks: [11069, 12338, 12339],
      fx: [{ k: 'mod', op: 'castTime', fam: fireball.family, mask: fireball.familyFlags, v: [-100, -200, -300] }] }),
  ];
  out.talents = Object.fromEntries(list.map((d) => [d.id, d]));
  // The world carries Classic's own trees now: the fixture's replace them, so the lines that named a real talent lose the link.
  // The classes' own suggested builds name the real talents the fixture replaced: they go too, with the talent lines of the rotations.
  for (const [cls, c] of Object.entries(out.classes)) {
    const hero = c.hero as { builds?: unknown; rotations?: Record<string, string[]>; formRotations?: Record<string, string[]> } | undefined;
    if (!hero) continue;
    delete hero.builds;
    delete (hero as { talentLines?: unknown }).talentLines;
    const granted = new Set(out.classSpells[cls]?.lines.filter((l) => l.talent !== undefined).map((l) => l.line));
    for (const [role, list] of Object.entries(hero.rotations ?? {})) hero.rotations![role] = list.filter((n) => !granted.has(n));
    for (const [form, list] of Object.entries(hero.formRotations ?? {})) hero.formRotations![form] = list.filter((n) => !granted.has(n));
  }
  for (const c of Object.values(out.classSpells)) for (const l of c.lines) delete l.talent;
  // (The classes' suggested builds name real talents, which the fixture's trees replace.)
  for (const c of Object.values(out.classes)) if (c.hero) delete c.hero.builds;
  const whirl = out.classSpells.Guerrier.lines.find((l) => l.line === 'Whirlwind');
  if (!whirl) throw new Error('the fixture needs the warrior line Whirlwind');
  whirl.talent = 9104;
  // (Its mark: the fixture's Whirlwind pushes, as before the marks.)
  const warrior = out.classes.Guerrier.hero;
  if (warrior && Object.values(warrior.rotations ?? {}).some((l) => l?.includes('Whirlwind'))) warrior.talentLines = { Whirlwind: 'push' };
  out.talentPoints = Array.from({ length: 61 }, (_, lvl) => (lvl < 10 ? 0 : lvl - 9));
  return out;
}

/** The picks of a build, whichever way `base.json` writes it (`["Name:n"]` or `{ picks, rotation }`). */
export const picksOfBuild = (b: BuildDef): string[] => (Array.isArray(b) ? b : b.picks);

/**
 * The ranks record (talent id to rank) of a class's talents given by their English names: `talentsByName('Guerrier', { Cruelty: 5, Deflection: 3 })`.
 * Throws on a name the class has none of, on a name two of its trees share (pass `Name@Tree`, the tree's name: `'Improved Rend@Arms'`), and on a rank
 * over the talent's last. Reads the real world; `content` is a fixture's copy (`withTalents`, `withBuilds`). It does not check the rules of spending
 * (tiers, prerequisites, points): the class tests state what they want, `legal()` (sim/talents.ts) says whether a player could hold it.
 */
export function talentsByName(cls: string, named: Readonly<Record<string, number>>, content: Content = CONTENT): Record<number, number> {
  const tabs = new Map(content.talentTabs.filter((t) => t.cls === cls).map((t) => [t.id, t.name]));
  const out: Record<number, number> = {};
  for (const [key, rank] of Object.entries(named)) {
    const [name, tree] = key.split('@');
    const found = Object.values(content.talents).filter((d) => tabs.has(d.tab) && d.name === name && (!tree || tabs.get(d.tab) === tree));
    if (found.length !== 1) throw new Error(`${cls} has ${found.length} talents named "${key}"${found.length ? ` (${found.map((d) => tabs.get(d.tab)).join(', ')})` : ''}`);
    if (!Number.isInteger(rank) || rank < 1 || rank > found[0].ranks.length) throw new Error(`${key} has ${found[0].ranks.length} ranks, not ${rank}`);
    out[found[0].id] = rank;
  }
  return out;
}

/** The compiled `TalentSet` of `talentsByName` (what `hero(...)`'s and `mate(...)`'s `talentSet` option takes). */
/**
 * The talents a person following a build of their class and role holds at a level: the first `level − 9` points of the variant (the
 * headless pilot's hero, and anyone whose name gives that variant). Empty for a class and role with no build.
 */
export function buildRanks(cls: string, role: Role, level: number, variant = 0, content: Content = CONTENT): Record<number, number> {
  const out: Record<number, number> = {};
  for (const id of buildPoints(content, cls, role, variant).slice(0, pointsAt(content, level))) out[id] = (out[id] ?? 0) + 1;
  return out;
}

export const talentSetByName = (cls: string, named: Readonly<Record<string, number>>, content: Content = CONTENT): TalentSet => talentSetOf(content, cls, talentsByName(cls, named, content));
