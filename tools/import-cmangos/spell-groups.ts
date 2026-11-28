import { readFileSync } from 'node:fs';
import type { SpellDef, SpellGroupDef } from '../../src/content/types.ts';

/**
 * The spell groups of CMaNGOS (`spell_group`, `spell_group_spell`): the dump predates them, so their rows were ported by hand from
 * the classic-db update 4769 into `spell-groups.json`. A `unique` group allows one aura of it on a target, a `perCaster` group one
 * per caster (Classic's stacking rule: Judgements, Blessings, Auras, Stings, Aspects, Curses).
 */
interface GroupsFile {
  groups: Array<{ id: number; rule: SpellGroupDef['rule']; name: string; spells: number[] }>;
}

export function loadSpellGroups(): GroupsFile['groups'] {
  const file = JSON.parse(readFileSync(new URL('./spell-groups.json', import.meta.url), 'utf8')) as GroupsFile;
  return file.groups;
}

/**
 * Writes `groups` on every world spell that belongs to one and returns the world's `spellGroups`: only the groups with at least one
 * world spell. Spells without a group are left alone.
 */
export function attachSpellGroups(spells: Record<number, SpellDef>): SpellGroupDef[] {
  const out: SpellGroupDef[] = [];
  for (const g of loadSpellGroups()) {
    let any = false;
    for (const id of g.spells) {
      const s = spells[id];
      if (!s) continue;
      any = true;
      const list = (s.groups ??= []);
      if (!list.includes(g.id)) list.push(g.id);
    }
    if (any) out.push({ id: g.id, rule: g.rule, name: g.name });
  }
  return out;
}
