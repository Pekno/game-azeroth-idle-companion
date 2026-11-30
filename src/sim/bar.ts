import { lineOf, spellById } from '../content/index.ts';
import type { ClassSpellLine, Content, School, SpellDef } from '../content/types.ts';
import { BAR_FORMS, type ClassId, type Player, type Role } from './types.ts';

/*
 * The action bar's spells, from the spec's default rotation (base.json `hero.rotations[role]`): each line of the rotation at
 * the highest rank the hero's level has learned. Pure: the bar (ui/menubar.ts), the creation sheet and the choreography
 * (render/combat.ts) read the same list.
 */

/** Every bar the player arranged, as a key for what is kept until one changes. */
export const barsKey = (p: Pick<Player, 'bar' | 'formBars'>): string => [p.bar, ...BAR_FORMS.map((f) => p.formBars[f])].map((b) => b?.join('|') ?? '').join('/');

/** The rotation slots of the bar; « Manger et boire » sits in the one after. */
export const ROTATION_SLOTS = 10;

/** One slot of the bar: a line of the rotation and the spell it plays at the hero's level. */
export interface BarSlot {
  line: ClassSpellLine;
  /** The highest learned rank, else the line's first rank (the greyed slot). */
  spell: SpellDef;
  learned: boolean;
  /** The level the line is first learned at (« Niveau N » on a greyed slot). */
  learnLevel: number;
}

/**
 * The line names of a class's default rotation for a role (the first role it has one for when the role has none): the first ten lines the
 * person can know. A rotation may list more than ten, the lines a talent grants among them (`ClassSpellLine.talent`): such a line is
 * played only by whoever holds its talent (`talents`), else skipped. A held talent line marked "room" (`hero.talentLines`: a defensive,
 * crowd control, utility) takes only the slots the other held lines leave free; a "push" line (or an unmarked one) keeps its place and
 * pushes the last line off a full bar. The kept lines stay in the rotation's own order.
 */
export function rotationOf(content: Content, cls: ClassId, role: Role, talents?: Readonly<Record<number, number>>): readonly string[] {
  const rots = content.classes[cls]?.hero?.rotations;
  if (!rots) throw new Error(`The class "${cls}" has no rotations`);
  const list = rots[role] ?? Object.values(rots)[0];
  if (!list) throw new Error(`The class "${cls}" has no rotation for "${role}"`);
  const lines = content.classSpells[cls]?.lines ?? [];
  const mine = list.filter((name) => {
    const t = lines.find((l) => l.line === name)?.talent;
    return t === undefined || !!talents?.[t];
  });
  const marks = content.classes[cls]?.hero?.talentLines;
  const others = mine.filter((name) => marks?.[name] !== 'room');
  if (others.length >= ROTATION_SLOTS) return others.slice(0, ROTATION_SLOTS);
  const keep = new Set(others);
  for (const name of mine) {
    if (keep.size >= ROTATION_SLOTS) break;
    keep.add(name);
  }
  return mine.filter((name) => keep.has(name));
}

/** The slots of the bar for a hero of that class, role and level. */
export function barSlots(content: Content, cls: ClassId, role: Role, level: number): BarSlot[] {
  return rotationOf(content, cls, role).map((name) => {
    const line = lineOf(content, cls, name);
    const known = line.ranks.filter((r) => r.level <= level);
    const rank = known.length ? known[known.length - 1] : line.ranks[0];
    return { line, spell: spellById(content, rank.id), learned: known.length > 0, learnLevel: line.ranks[0].level };
  });
}

/** What a slot's spell does in the choreography's fights: it heals, it strikes, and the school of its bolt (null: the class's own look). */
export interface FightSpell {
  heal: boolean;
  hit: boolean;
  /** The bolt's school: null for a blow of the weapon (physical) and for a heal, which keep the class's own look. */
  school: Exclude<School, 'physical'> | null;
}

/** A spell that heals: a direct heal or a heal over time. */
export const isHeal = (s: SpellDef): boolean => s.effects.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot'));

/** A spell that strikes: a blow of damage or of the weapon, or a damage over time. */
export const isStrike = (s: SpellDef): boolean => s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon' || (e.kind === 'aura' && e.aura === 'dot'));

/** The choreography's reading of the learned slots, by slot (null: a greyed slot, never pressed). */
export function fightSpells(content: Content, cls: ClassId, role: Role, level: number): Array<FightSpell | null> {
  return barSlots(content, cls, role, level).map((b) => {
    if (!b.learned) return null;
    const heal = isHeal(b.spell);
    return { heal, hit: !heal && isStrike(b.spell), school: heal || b.spell.school === 'physical' ? null : b.spell.school };
  });
}
