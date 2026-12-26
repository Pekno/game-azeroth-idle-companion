import type { Content, SpellDef } from '../content/types.ts';
import { castTime, cost, highestKnown, isRez } from './combat/spells.ts';
import type { Unit } from './combat/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { knownSpell } from './known.ts';
import { mateTalents } from './talents.ts';
import type { ClassId, Mate } from './types.ts';
import { castCostPct, utilityOf } from './uses.ts';

/*
 * The rez after a won fight (#618, the owner's rule of #16): which spell a member raises the fallen with, what it takes and what it gives back.
 * Every number is the spell's own from the world, but Rebirth's cast out of combat (CONFIG.zone.death.rebirthCastMs).
 */

/** By content and class: the fallen phase reads it every frame. */
const lines = new WeakMap<Content, Map<ClassId, string | null>>();

/**
 * The class's line that raises the fallen out of a fight: its peaceful rez (Resurrection, Redemption, Ancestral Spirit), else the line that
 * resurrects in a fight (the druid's Rebirth, the owner's departure). Null for a class with neither.
 */
export function rezLineOf(content: Content, cls: ClassId): string | null {
  let by = lines.get(content);
  if (!by) lines.set(content, (by = new Map()));
  let line = by.get(cls);
  if (line === undefined) {
    const all = content.classSpells[cls]?.lines ?? [];
    const first = (l: (typeof all)[number]): SpellDef => content.spells[l.ranks[0].id];
    line = (all.find((l) => utilityOf(first(l)) === 'rez') ?? all.find((l) => isRez(first(l))))?.line ?? null;
    by.set(cls, line);
  }
  return line;
}

/** The highest rank of their class's rez line a member knows (the hero: learned; anyone else: by level and talents); null when none. */
export function rezSpellOf(g: Game, m: Mate): SpellDef | null {
  const cls = m.me ? g.player.cls : m.cls;
  const line = rezLineOf(g.content, cls);
  if (!line) return null;
  return m.me ? knownSpell(g, line) : highestKnown(g.content, cls, line, null, m.level ?? g.player.level, mateTalents(g, m));
}

/** The spell as the chat names it: the line's `fr` of the caster's class. */
export function rezName(g: Game, m: Mate, spell: SpellDef): string {
  return g.content.classSpells[m.me ? g.player.cls : m.cls]?.lines.find((l) => l.line === spell.line)?.fr ?? spell.name;
}

/** What the target rises with, in percent of their own pools: the rank's fixed life and mana (at least 1 point of life, 100 mana with no pool). */
export function riseOf(target: Unit, spell: SpellDef): { hp: number; mana: number } {
  const e = spell.effects.find((x) => x.kind === 'resurrect');
  if (!e || e.kind !== 'resurrect') throw new Error(`"${spell.name}" resurrects nobody`);
  const { hpMax } = target.stats;
  const { manaMax } = target;
  return {
    hp: Math.min(100, (100 * Math.max(1, e.hp)) / Math.max(1, hpMax)),
    mana: manaMax > 0 ? Math.min(100, (100 * e.mana) / manaMax) : 100,
  };
}

/** The rez's cast in ms for its caster; Rebirth's out of combat is the config's, not the fight's 2 s. */
export function rezCastMs(u: Unit, spell: SpellDef): number {
  return castTime(u, spell.peaceful ? spell : { ...spell, castMs: CONFIG.zone.death.rebirthCastMs });
}

/** The percent of their mana a cast out of a fight costs a member (the hero's: uses.ts castCostPct). */
export function rezCostPct(g: Game, m: Mate, u: Unit, spell: SpellDef): number {
  if (m.me) return castCostPct(g, spell);
  return u.stats.manaMax > 0 ? (100 * cost(u, spell)) / u.stats.manaMax : 0;
}
