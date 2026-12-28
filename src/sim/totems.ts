import { tr } from '../i18n/index.ts';
import { lineOf } from '../content/index.ts';
import { TOTEM_ELEMENTS } from '../content/types.ts';
import type { Content, SpellDef, TotemElement, TotemsDef } from '../content/types.ts';
import type { TotemDrop } from './combat/types.ts';
import { highestKnown } from './combat/spells.ts';
import type { Game } from './game.ts';
import { knownSet, knownSpell } from './known.ts';
import type { ClassId, Player, Role } from './types.ts';

/*
 * The class's totems (the shaman's): one pick per element (earth, fire, water, air), dropped at the start of every fight and
 * paid for at the pull. The hero's picks are `Player.totems` (an element with no entry: automatic, the role's default among
 * the lines they know, following the training; a line: pinned; 'none': nothing of that element). A partner drops their role's
 * defaults at their level. A pick takes effect at the next fight: there is no cast to make (the engine plants the totems).
 */

/** `Player.totems[element]` for « Aucun »: no totem of that element. */
export const NO_TOTEM = 'none';

/** The French names of the elements, for the chat and the spellbook. */
export const ELEMENT_FR: Record<TotemElement, string> = { earth: tr('Terre'), fire: tr('Feu'), water: tr('Eau'), air: tr('Air') };

/** The class's totems declaration (base.json `hero.totems`), or null for a class without one. */
export const totemsDef = (content: Content, cls: ClassId): TotemsDef | null => content.classes[cls]?.hero?.totems ?? null;

/** The lines of one element (empty when the class has none of it). */
const linesOf = (def: TotemsDef | null, element: TotemElement): readonly string[] => def?.elements[element] ?? [];

/** Every totem line of the class, in element order. */
export function totemLines(content: Content, cls: ClassId): string[] {
  const def = totemsDef(content, cls);
  return TOTEM_ELEMENTS.flatMap((el) => linesOf(def, el));
}

/** The element a totem line belongs to, or null when the line is not one of the class's totems. */
export function elementOf(content: Content, cls: ClassId, line: string): TotemElement | null {
  const def = totemsDef(content, cls);
  return TOTEM_ELEMENTS.find((el) => linesOf(def, el).includes(line)) ?? null;
}

/** The spell a totem's creature casts (a summon spell's `totemSpell`: an Attack, or the party aura), or null. */
export function totemSpellOf(content: Content, summon: SpellDef): SpellDef | null {
  const e = summon.effects.find((x) => x.kind === 'summon');
  return e && e.kind === 'summon' && e.totemSpell != null ? content.spells[e.totemSpell] ?? null : null;
}

/** The spell a totem's passive triggers every period (a `periodicTrigger` aura of its `totemSpell`: Magma's pulse, Windfury's enchant), or null. */
export function totemTriggerOf(content: Content, totemSpell: SpellDef | null): SpellDef | null {
  for (const e of totemSpell?.effects ?? []) if (e.kind === 'aura' && e.aura === 'periodicTrigger' && e.spell != null) return content.spells[e.spell] ?? null;
  return null;
}

/** The elements the class has totems of, in order (earth, fire, water, air). */
export function totemElements(content: Content, cls: ClassId): TotemElement[] {
  const def = totemsDef(content, cls);
  return TOTEM_ELEMENTS.filter((el) => linesOf(def, el).length > 0);
}

/**
 * The automatic totem of a role for an element (alone, or in a group: the class's `grouped` lists when they have the element):
 * the first line of the defaults for it that has a learned rank (`known`, else any rank the level allows). Null when the class
 * has none of the element, the role has no default for it or none is learned yet.
 */
export function resolveTotem(content: Content, cls: ClassId, role: Role, element: TotemElement, known: ReadonlySet<number> | readonly number[] | null, level: number, grouped = false, talents?: Readonly<Record<number, number>>): string | null {
  const def = totemsDef(content, cls);
  if (!def) return null;
  const list = (grouped ? def.grouped?.[role]?.[element] : undefined) ?? def.defaults[role]?.[element] ?? [];
  for (const line of list) if (highestKnown(content, cls, line, known, level, talents)) return line;
  return null;
}

/** Whether the hero fights in a group (their automatic picks are then the grouped ones). */
const inGroup = (g: Game): boolean => g.mode !== 'zone' || g.group.length > 1;

/** The totem the hero's pick asks for in an element now: pinned (when learned), none, or the automatic one for their spec. */
export function wantedTotem(g: Game, element: TotemElement, role: Role = g.hero.role, grouped: boolean = inGroup(g)): string | null {
  const p = g.player;
  const def = totemsDef(g.content, p.cls);
  if (!def) return null;
  const pick = p.totems[element];
  if (pick === NO_TOTEM) return null;
  if (pick && linesOf(def, element).includes(pick) && knownSpell(g, pick)) return pick;
  return resolveTotem(g.content, p.cls, role, element, knownSet(p), p.level, grouped);
}

/** The totems the hero's picks ask for now, per element (an element with none is absent). */
export function wantedTotems(g: Game, role: Role = g.hero.role, grouped: boolean = inGroup(g)): Partial<Record<TotemElement, string>> {
  const out: Partial<Record<TotemElement, string>> = {};
  for (const el of totemElements(g.content, g.player.cls)) {
    const line = wantedTotem(g, el, role, grouped);
    if (line) out[el] = line;
  }
  return out;
}

/** Whether the hero leaves an element to the automatic pick (no pick, or a pinned line they have not learned). */
export function totemIsAuto(g: Game, element: TotemElement): boolean {
  const p = g.player;
  const def = totemsDef(g.content, p.cls);
  if (!def) return true;
  const pick = p.totems[element];
  if (!pick) return true;
  if (pick === NO_TOTEM) return false;
  return !(linesOf(def, element).includes(pick) && knownSpell(g, pick));
}

/**
 * The totems a shaman drops at the pull, as (element, summon spell at the highest rank known), in element order. `picks` are the
 * hero's (`Player.totems`); a partner has none (`known` null: any rank their level allows), so they drop their role's defaults.
 * An element set to 'none' drops nothing, a pinned line that is not learned falls back to the automatic pick.
 */
export function totemDrops(content: Content, cls: ClassId, role: Role, known: ReadonlySet<number> | readonly number[] | null, level: number, grouped: boolean, picks?: Player['totems'], talents?: Readonly<Record<number, number>>): TotemDrop[] {
  const def = totemsDef(content, cls);
  const out: TotemDrop[] = [];
  const reserve = def?.reserve ?? [];
  for (const el of totemElements(content, cls)) {
    const pick = picks?.[el];
    if (pick === NO_TOTEM) continue;
    // (A reserve line is no pick: it is held beside the pick, below.)
    const pinned = pick && linesOf(def, el).includes(pick) && !reserve.includes(pick) ? highestKnown(content, cls, pick, known, level, talents) : null;
    const line = pinned ? pick : resolveTotem(content, cls, role, el, known, level, grouped, talents);
    const spell = pinned ?? (line ? highestKnown(content, cls, line, known, level, talents) : null);
    if (spell) {
      const totemSpell = totemSpellOf(content, spell);
      const trigger = totemTriggerOf(content, totemSpell);
      out.push(trigger ? { element: el, spell, totemSpell, trigger } : { element: el, spell, totemSpell });
    }
  }
  // The reserve totems the unit knows (Mana Tide Totem, a talent's): the fight drops one over its element's usual totem when the mana runs low.
  for (const line of reserve) {
    const el = TOTEM_ELEMENTS.find((x) => linesOf(def, x).includes(line));
    const spell = el ? highestKnown(content, cls, line, known, level, talents) : null;
    if (el && spell) out.push({ element: el, spell, totemSpell: totemSpellOf(content, spell), reserve: true });
  }
  return out;
}

/**
 * The hero's drops: their picks, or in a `seat` that is not their spec the seat's defaults (as the posture does). `grouped`
 * defaults to the hero's own situation (a group, a dungeon or a raid).
 */
export function heroTotemDrops(g: Game, seat?: Role, grouped: boolean = inGroup(g)): TotemDrop[] {
  const p = g.player;
  const off = !!seat && seat !== g.hero.role;
  return totemDrops(g.content, p.cls, off ? seat! : g.hero.role, knownSet(p), p.level, grouped, off ? undefined : p.totems);
}

/** One choice of an element in the totems tab: a line (learned or not), « Par défaut » (automatic) or « Aucun ». */
export interface TotemOption {
  /** What `setTotem` takes: the line, null (automatic) or NO_TOTEM. */
  value: string | null;
  kind: 'line' | 'auto' | 'none';
  /** The line's French name, « Par défaut », « Aucun ». */
  label: string;
  /** The spell of a line, at the known rank; absent while the line is not learned (the UI shows a locked row). */
  spell?: SpellDef;
}

/** The choices of an element: « Par défaut », every line of it (with its spell once learned) and « Aucun ». Empty when the class has none. */
export function totemOptions(g: Game, element: TotemElement): TotemOption[] {
  const def = totemsDef(g.content, g.player.cls);
  const lines = linesOf(def, element);
  if (!lines.length) return [];
  const out: TotemOption[] = [{ value: null, kind: 'auto', label: tr('Par défaut') }];
  for (const line of lines) {
    const spell = knownSpell(g, line) ?? undefined;
    out.push({ value: line, kind: 'line', label: lineOf(g.content, g.player.cls, line).fr, spell });
  }
  out.push({ value: NO_TOTEM, kind: 'none', label: tr('Aucun') });
  return out;
}

/**
 * « Choisir » in the totems tab (the `setTotem` command): a line the hero has learned, null for the automatic pick, or NO_TOTEM
 * for none. It takes effect at the next fight, when the totems are dropped.
 */
export function setTotem(g: Game, element: TotemElement, line: string | null): boolean {
  const p = g.player;
  const def = totemsDef(g.content, p.cls);
  if (!def || !linesOf(def, element).length) return false;
  if (line !== null && line !== NO_TOTEM && (!linesOf(def, element).includes(line) || !knownSpell(g, line))) {
    g.say(tr('Tu ne connais pas ce totem.'), 'red');
    return false;
  }
  if ((p.totems[element] ?? null) === line) return false;
  if (line === null) delete p.totems[element];
  else p.totems[element] = line;
  g.touch('save', 'hud');
  const name = line === null ? tr('Par défaut') : line === NO_TOTEM ? tr('Aucun') : lineOf(g.content, p.cls, line).fr;
  g.say(tr`${ELEMENT_FR[element]} : ${name}, au prochain combat.`, 'faint');
  return true;
}
