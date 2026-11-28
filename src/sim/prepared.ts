import type { Content } from '../content/types.ts';
import { buffOf, buffSuits } from './buffs.ts';
import type { FightOptions } from './combat/types.ts';
import { CONFIG } from './config.ts';
import { masteryOf } from './mastery.ts';
import { fnv1a } from './rng.ts';
import type { ClassId, MagicSchool, Role, Trait } from './types.ts';

/*
 * A raid's members come prepared (the owner 2026-11-24, « based on the archetype of non-player have them be "prepared" by having elixirs, mana,
 * ect... »): before a pull each brings their role's consumables, free (they carry no bag), as real items of the world whose use spell lays the
 * aura the hero's own would (buffs.ts). How much they bring follows their archetype: a score from their mastery and their tags (CONFIG.potion.
 * prepared), a name's hash jitter on top. Pure and deterministic, from the person alone (like mate-gear.ts): a replay brings the same raid.
 */

const P = CONFIG.potion.prepared;

/** The person as the preparation reads them. */
export interface Preparing {
  name: string;
  cls: ClassId;
  role: Role;
  level: number;
  /** Their mastery (sim/mastery.ts mateMastery); absent: the name's own. */
  mastery?: number;
  traits: readonly Trait[];
  /** The school the boss's damage is mostly of (sim/resist-gear.ts resistSchoolOf): the protection potion they bring. Absent: none. */
  school?: MagicSchool | null;
}

/** What a member brings to a pull: the consumables (item ids), and whether they carry a healing potion. */
export interface Kit {
  items: string[];
  healing: boolean;
}

/** How prepared a person is, about 0..1.4: the mastery over 100, the tags' offsets and the name's jitter. */
export function prepScore(who: Pick<Preparing, 'name' | 'mastery' | 'traits'>): number {
  const m = who.mastery ?? masteryOf(who.name, who.traits);
  let s = m / 100;
  for (const t of who.traits) s += P.tags[t] ?? 0;
  return s + (fnv1a(`prepared:${who.name}`) / 2 ** 32 - 0.5) * P.jitter;
}

/** The seat a kit is by: a tank, a healer, or a damage dealer's heavier stat (an intellect one is a caster). */
function seat(content: Content, cls: ClassId, role: Role): keyof typeof P.kits {
  if (role !== 'dps') return role;
  const w = content.classes[cls]?.hero?.specs?.dps?.stats ?? {};
  return (w.int ?? 0) >= Math.max(w.str ?? 0, w.agi ?? 0) ? 'caster' : 'melee';
}

/** What this person brings: nothing under the first step, then an elixir, food, a second elixir, a flask, each the first of the seat's list their class suits, and a protection potion for a boss of one school. */
export function preparedKit(content: Content, who: Preparing): Kit {
  const s = prepScore(who);
  const S = P.steps;
  const kit = P.kits[seat(content, who.cls, who.role)];
  const suited = (ids: readonly number[]): string[] =>
    ids.map((n) => `item:${n}`).filter((id) => {
      const def = buffOf(content, id);
      return def && (content.items[id]?.req ?? 0) <= who.level && buffSuits({ content, player: { cls: who.cls } }, def, who.role, true, who.cls);
    });
  const items: string[] = [];
  const elixirs = suited(kit.elixirs);
  if (s >= S.elixir && elixirs[0]) items.push(elixirs[0]);
  if (s >= S.food) items.push(...suited(kit.food).slice(0, 1));
  if (s >= S.elixir2 && elixirs[1]) items.push(elixirs[1]);
  if (s >= S.flask) items.push(...suited(kit.flask).slice(0, 1));
  // Against a boss of one school: that school's Greater Protection Potion, from the seat's step.
  const potion = who.school ? P.protection.items[who.school] : undefined;
  if (potion && s >= P.protection.steps[seat(content, who.cls, who.role)]) items.push(...suited([potion]));
  return { items, healing: s >= S.healing };
}

/** The timed buffs of a kit as the fight lays them on a unit (FightOptions.buffs): each item's aura for its own duration. */
export function kitBuffs(content: Content, unit: string, kit: Kit): NonNullable<FightOptions['buffs']> {
  return kit.items.flatMap((id) => {
    const def = buffOf(content, id);
    return def ? [{ unit, spell: def.aura, left: def.durationMs }] : [];
  });
}
