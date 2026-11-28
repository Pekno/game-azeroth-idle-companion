import type { Content, TalentTab } from '../content/types.ts';
import { classTabs, npcTalents, specTab, spentIn, type Talents } from '../sim/talents.ts';
import type { ClassId, Role } from '../sim/types.ts';

/*
 * What the inspect window knows of someone's talents (ui/inspect.ts): the build their name and level give them (sim/talents.ts npcTalents,
 * the one a fight plays), the points in each tree, the tree to show first and the line that sums it up. Pure and DOM-free.
 */

/** Who is inspected, as far as their build goes. */
export interface BuildOf {
  name: string;
  cls: ClassId;
  role: Role;
  level: number;
}

/** A person's build: the talents, the class's trees, the points in each and the tree with the most points (the first tree while there are none). */
export interface Build {
  have: Talents;
  tabs: readonly TalentTab[];
  split: readonly number[];
  /** The tree with the most points, null while nothing is spent. */
  spec: TalentTab | null;
  /** The tree shown first. */
  first: TalentTab | null;
}

export function personBuild(content: Content, p: BuildOf): Build {
  const have = npcTalents(content, p.cls, p.role, p.name, p.level);
  const tabs = classTabs(content, p.cls);
  const spec = specTab(content, p.cls, have);
  return { have, tabs, split: tabs.map((t) => spentIn(content, have, t.id)), spec, first: spec ?? tabs[0] ?? null };
}

/** The talents part of the role line: « Protection 5 / 0 / 11 » (the tree with the most points and the points per tree), « 0 / 0 / 0 » while nothing is spent, '' without trees. */
export function buildLine(b: Build): string {
  if (!b.tabs.length) return '';
  const split = b.split.join(' / ');
  return b.spec ? `${b.spec.name} ${split}` : split;
}
