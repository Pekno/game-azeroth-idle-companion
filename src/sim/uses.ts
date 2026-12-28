import { tr } from '../i18n/index.ts';
import type { Content, SpellDef, SpellEffectDef, SupplyTier } from '../content/types.ts';
import { holderOf, modded, modsOf, NO_MODS, talentSetOf } from './combat/mods.ts';
import { castMsOf, cost, isRez } from './combat/spells.ts';
import { HERO_ID, heroUnitOf } from './combat-party.ts';
import { cooldownLeft, startCooldown } from './battle-rez.ts';
import { heroShown } from './mate-gear.ts';
import { conjuredItemOf, conjureStone, holdsItem } from './stones.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { knownSet, knownSpell } from './known.ts';
import { formOfSpell, postureLines } from './posture.ts';
import { restFloor, supplyKinds, tierRef } from './road.ts';
import { heroSheet } from './scale.ts';
import { msg } from './text.ts';
import { poisonLines } from './poisons.ts';
import { totemLines } from './totems.ts';
import type { ClassId, Mate, Player, SupplyKind } from './types.ts';

/*
 * What a spell is for. Every line of a class has one or more uses, read from its effects and the class's declaration, never
 * listed per spell: `rotation` (the fight, by the bar's order and the built-in conditions: combat/rotation.ts), `posture`
 * (picked once, kept between fights: posture.ts), `totem` (dropped at the pull: totems.ts), `poison` (applied to a weapon by a real cast, kept: poisons.ts), `road` (the walks, automatic: CONFIG.mount.roadSpells) and `utility` (out
 * of fights, when its condition holds, as a real cast: Conjure Food, Life Tap, Evocation). The table of utilities below is
 * the one place that says when each is played.
 */

export type SpellUse = 'rotation' | 'posture' | 'totem' | 'poison' | 'road' | 'utility';

/** The kinds of utility: what the spell's effects make of it (`utilityOf`). */
export type UtilityKind = 'conjure' | 'conjureItem' | 'lifeTap' | 'evocation' | 'rez';

const U = CONFIG.combat.utility;

/** The spell's utility: a conjuring (the mage's food and water), Life Tap, Evocation (the mana-regen aura on oneself); null for any other spell (Innervate's is on an ally: a fight spell). */
export function utilityOf(spell: SpellDef): UtilityKind | null {
  const fx = spell.effects;
  if (fx.some((e) => e.kind === 'conjure')) return 'conjure';
  if (fx.some((e) => e.kind === 'conjureItem')) return 'conjureItem';
  if (fx.some((e) => e.kind === 'lifeTap')) return 'lifeTap';
  if (fx.some((e) => e.kind === 'aura' && e.aura === 'manaRegenPct' && e.target === 'self')) return 'evocation';
  if (spell.peaceful && isRez(spell)) return 'rez';
  return null;
}

/** Whether the line is one of the spells that speed the road (Travel Form, Aspect of the Cheetah: CONFIG.mount.roadSpells). */
export const isRoadLine = (line: string): boolean => line in CONFIG.mount.roadSpells;

/** Whether a spell does something in a fight: any effect but a conjuring (nothing a fight plays); a rez cast out of combat only (a priest's Resurrection) is none. */
const fights = (spell: SpellDef): boolean => !(spell.peaceful && isRez(spell)) && spell.effects.some((e) => e.kind !== 'conjure' && e.kind !== 'conjureItem');

/** A line's first-rank spell (the effects of a line don't change with its ranks), or null when the class lacks the line (a racial active is a line too: content.racialLines). */
function firstOf(content: Content, cls: ClassId, line: string): SpellDef | null {
  const l = content.classSpells[cls]?.lines.find((x) => x.line === line) ?? content.racialLines?.[cls]?.[line];
  return l ? content.spells[l.ranks[0].id] ?? null : null;
}

/** By content, class and line: no key string built per call (the road asks on every tick, through supplyKinds, issue #170). */
const cache = new WeakMap<Content, Map<ClassId, Map<string, ReadonlySet<SpellUse>>>>();

/**
 * The uses of a line of the class: its posture (the class's `posture.lines`), its totem (`totems.elements`), its poison (`poisons.lines`), the road (Travel Form, the Cheetah), a
 * utility (a spell of the table below, Life Tap and Evocation also fight), and the rotation: any other line with a fight
 * effect. Posture, totem, poison and road lines never go on the bar; a line of a utility alone (a conjuring) neither.
 */
export function usesOf(content: Content, cls: ClassId, line: string): ReadonlySet<SpellUse> {
  let byCls = cache.get(content);
  if (!byCls) cache.set(content, (byCls = new Map()));
  let by = byCls.get(cls);
  if (!by) byCls.set(cls, (by = new Map()));
  const key = line;
  let uses = by.get(key);
  if (!uses) {
    const out = new Set<SpellUse>();
    const spell = firstOf(content, cls, line);
    if (spell) {
      if (postureLines(content, cls).includes(line)) out.add('posture');
      else if (totemLines(content, cls).includes(line)) out.add('totem');
      else if (poisonLines(content, cls).includes(line)) out.add('poison');
      else if (isRoadLine(line)) out.add('road');
      else if (fights(spell)) out.add('rotation');
      if (utilityOf(spell)) out.add('utility');
    }
    by.set(key, (uses = out));
  }
  return uses;
}

/** Whether the bar can hold the line: it has a rotation use (no posture, totem, road or utility-only line). */
export const onBar = (content: Content, cls: ClassId, line: string): boolean => usesOf(content, cls, line).has('rotation');

/* ---------- what the hero can pay ---------- */

/** The percent of the hero's mana a spell costs them (0 for a spell with another power, a class without mana). */
export function castCostPct(g: Game, given: SpellDef): number {
  const p = g.player;
  // Prowl is cast in Cat Form: a druid who takes it out of their own shape pays for the cat.
  const cat = formOfSpell(given) === 'prowl' ? postureLines(g.content, p.cls).map((l) => knownSpell(g, l)).find((s) => formOfSpell(s) === 'cat') : null;
  const spell = cat ?? given;
  // (Of the mana the fight gives them: the sheet's, and what a talent adds to it.)
  const mana = heroSheet(g.content, p).mana === null ? 0 : heroShown(g.content, p).manaMax;
  if (!mana || spell.power !== 'mana' || spell.healthCost) return 0;
  const baseMana = g.content.classLevels[p.cls]?.[Math.min(60, Math.max(1, p.level)) - 1]?.mana ?? 0;
  // (With the hero's talents: a spell they make cheaper is cheaper on the road too, Master Summoner's demon.)
  return (cost({ level: p.level, baseMana, ...heroHolder(g) }, spell) / mana) * 100;
}

/** The hero's talents as a cast out of a fight reads them (their spell modifiers). */
const heroHolder = (g: Game) => holderOf(talentSetOf(g.content, g.player.cls, g.player.talents));

/** The hero's Mate where they stand: the zone group's, or in a dungeon or a raid the run's own (a different object: the zone group waits unchanged). */
export const heroMate = (g: Game): Mate => (g.mode === 'dungeon' ? g.run?.mates.find((m) => m.me) : undefined) ?? g.group[0];

/**
 * Whether the hero has what a cast of that mana costs, or a drink to get it back first (zone.ts beginCast drinks before casting). In a dungeon
 * the break casts with what they have (run.ts restStep): no drink first.
 */
function payable(g: Game, spell: SpellDef): boolean {
  const pct = castCostPct(g, spell);
  return pct <= 0 || heroMate(g).mana >= pct || (g.mode !== 'dungeon' && supplyKinds(g).includes('drink') && g.player.supplies.drink > 0);
}

/* ---------- the utilities ---------- */

/** The utility table: when each is played out of a fight, how long it holds the hero, what it does, and how the tooltip says it. */
export interface Utility {
  /** Whether the condition holds now: the spell is worth casting. It must turn false after a few `apply`s (the rest ends). */
  holds(g: Game, spell: SpellDef): boolean;
  /** Game ms the cast holds the hero (the cast bar's length). */
  holdMs(g: Game, spell: SpellDef): number;
  /** The cast lands: the effect on the game, and a line of the chat. */
  apply(g: Game, spell: SpellDef): void;
  /** The condition, as the tooltip's « Hors combat : … » reads. */
  text: string;
}

const conjureOf = (spell: SpellDef): Extract<SpellEffectDef, { kind: 'conjure' }> => spell.effects.find((e): e is Extract<SpellEffectDef, { kind: 'conjure' }> => e.kind === 'conjure')!;

/** The line of the chat named in French: the line's `fr` (« Connexion »). */
const frOf = (g: Game, spell: SpellDef): string => g.content.classSpells[g.player.cls]?.lines.find((l) => l.line === spell.line)?.fr ?? spell.name;

/**
 * Percent of the hero's mana the next fight needs (road.ts restFloor), below which Life Tap and Evocation are played; in a dungeon the break's own
 * floor (CONFIG.dungeon.restTo: the zone track is not the run's).
 */
const manaFloor = (g: Game): number => (g.mode === 'dungeon' ? CONFIG.dungeon.restTo : restFloor(g).mana);

export const UTILITIES: Record<UtilityKind, Utility> = {
  conjure: {
    holds(g, spell) {
      const e = conjureOf(spell);
      const p = g.player;
      const k = e.supply;
      if (!supplyKinds(g).includes(k) || p.restock[k] <= 0 || p.supplies[k] >= p.restock[k]) return false;
      // Bought or older units are eaten first: one tier is carried at a time.
      if (p.supplies[k] > 0 && carriedConjure(g, k)?.level !== e.tier.level) return false;
      return cooldownLeft(g, HERO_ID, spell) <= 0 && payable(g, spell);
    },
    holdMs: (g, spell) => castMsOf(heroHolder(g), spell),
    apply(g, spell) {
      const e = conjureOf(spell);
      const p = g.player;
      p.supplyLevel[e.supply] = e.tier.level;
      p.supplies[e.supply] = Math.min(CONFIG.supplies.max, p.supplies[e.supply] + e.n);
      if (spell.cooldownMs > 0) startCooldown(g, HERO_ID, spell, spell.cooldownMs);
      g.say(msg`Tu invoques ${e.n} × ${tierRef(g.content, e.tier)}.`, 'faint', 'loot');
      g.touch('inventory', 'save', 'tracker');
    },
    text: tr('jusqu’au compte de ton ravitaillement, quand tu as la mana pour l’invoquer'),
  },
  conjureItem: {
    // A stone is made when the hero holds none of it (the core's maxcount 1: Spell.cpp:5319) and has the mana; the Firestone and the Spellstone wait for the gear rules to wear them.
    holds(g, spell) {
      const id = conjuredItemOf(spell);
      return !!id && !holdsItem(g, id) && cooldownLeft(g, HERO_ID, spell) <= 0 && payable(g, spell);
    },
    holdMs: (g, spell) => castMsOf(heroHolder(g), spell),
    apply(g, spell) {
      const it = conjureStone(g, spell);
      if (spell.cooldownMs > 0) startCooldown(g, HERO_ID, spell, spell.cooldownMs);
      if (it) g.say(msg`Tu invoques ${it}.`, 'faint', 'loot');
      g.touch('inventory', 'save', 'hud');
    },
    text: tr('quand tu n’as pas déjà la pierre, si tu as la mana pour l’invoquer'),
  },
  lifeTap: {
    holds(g, spell) {
      const me = heroMate(g);
      return cooldownLeft(g, HERO_ID, spell) <= 0 && me.mana < manaFloor(g) && me.hp > U.lifeTapHpFloor * 100;
    },
    holdMs: (_g, spell) => spell.gcdMs || CONFIG.combat.gcdMs,
    apply(g, spell) {
      const e = spell.effects.find((x): x is Extract<SpellEffectDef, { kind: 'lifeTap' }> => x.kind === 'lifeTap')!;
      const me = heroMate(g);
      const u = heroUnitOf(g);
      const raw = e.amount + e.perLevel * Math.max(0, g.player.level - spell.spellLevel) + (spell.bonus?.direct ?? 0) * u.stats.sp;
      // (The life never goes under the floor: the tap is worth the points the life above it can give.)
      const pts = Math.min(raw, Math.max(0, ((me.hp - U.lifeTapHpFloor * 100) / 100) * u.stats.hpMax));
      me.hp = Math.max(1, me.hp - (pts / u.stats.hpMax) * 100);
      // (Improved Life Tap gives more mana for the same life, as in a fight.)
      const mods = modsOf(u, spell);
      const got = mods === NO_MODS ? pts : modded(pts, mods.ptsPct, mods.ptsFlat);
      me.mana = Math.min(100, me.mana + (got / Math.max(1, u.manaMax)) * 100);
      if (spell.cooldownMs > 0) startCooldown(g, HERO_ID, spell, spell.cooldownMs);
      g.say(tr`${frOf(g, spell)} : ${Math.round(pts)} points de vie en mana.`, 'faint');
      g.touch('party', 'hud');
    },
    text: tr`quand la mana manque pour le prochain combat et que la vie dépasse ${Math.round(U.lifeTapHpFloor * 100)} %`,
  },
  evocation: {
    holds(g, spell) {
      const me = heroMate(g);
      return (g.player.spellCds[spell.id] ?? 0) <= 0 && cooldownLeft(g, HERO_ID, spell) <= 0 && me.mana < manaFloor(g);
    },
    holdMs: (_g, spell) => spell.durationMs,
    apply(g, spell) {
      const me = heroMate(g);
      me.mana = Math.min(100, me.mana + CONFIG.combat.estimate.evocation * 100);
      g.player.spellCds[spell.id] = spell.cooldownMs;
      startCooldown(g, HERO_ID, spell, spell.cooldownMs);
      g.say(`${frOf(g, spell)}.`, 'faint');
      g.touch('party', 'hud', 'save');
    },
    text: tr('quand la mana manque pour le prochain combat et que le sort est prêt'),
  },
  rez: {
    // Never the hero's utility turn: the zone's fallen phase (zone/step.ts, with rez.ts) and the dungeon's break cast it, with the spell's own cast and mana.
    holds: () => false,
    holdMs: () => 0,
    apply() {},
    text: tr('après un combat, sur un membre du groupe tombé'),
  },
};

/** The order the utilities are tried in: the ones that give mana back first, then the conjuring that spends it. */
const ORDER: readonly UtilityKind[] = ['lifeTap', 'evocation', 'conjure', 'conjureItem', 'rez'];

/** A utility the hero can play now. */
export interface UtilityPick {
  line: string;
  kind: UtilityKind;
  spell: SpellDef;
}

/** The first utility of the hero's lines whose condition holds (null: none). The hero must be alive and in the zone: the caller checks. */
export function nextUtility(g: Game): UtilityPick | null {
  const lines = g.content.classSpells[g.player.cls]?.lines ?? [];
  const found: UtilityPick[] = [];
  for (const l of lines) {
    if (!usesOf(g.content, g.player.cls, l.line).has('utility')) continue;
    const spell = knownSpell(g, l.line);
    const kind = spell && utilityOf(spell);
    if (spell && kind) found.push({ line: l.line, kind, spell });
  }
  found.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return found.find((u) => UTILITIES[u.kind].holds(g, u.spell)) ?? null;
}

/** Ticks the cooldowns out of fights down (Game.step, like the rares' respawn). */
export function stepSpellCds(p: Pick<Player, 'spellCds'>, dt: number): void {
  for (const k of Object.keys(p.spellCds)) {
    const id = Number(k);
    const left = p.spellCds[id] - dt;
    if (left > 0) p.spellCds[id] = left;
    else delete p.spellCds[id];
  }
}

const tierCache = new WeakMap<Player, { n: number; by: Record<SupplyKind, SupplyTier[]> }>();

/**
 * The tiers the hero's conjuring makes, per kind, from the ranks they know, in level order (the Conjured Muffin, then the
 * Conjured Bread…). Empty for a kind they don't conjure.
 */
export function conjuredTiers(g: Game, kind: SupplyKind): SupplyTier[] {
  const p = g.player;
  let hit = tierCache.get(p);
  if (!hit || hit.n !== p.spells.length) {
    const by: Record<SupplyKind, SupplyTier[]> = { food: [], drink: [], potion: [], mana: [] };
    const known = knownSet(p);
    for (const l of g.content.classSpells[p.cls]?.lines ?? []) {
      if (!usesOf(g.content, p.cls, l.line).has('utility')) continue;
      for (const r of l.ranks) {
        const e = known.has(r.id) ? g.content.spells[r.id]?.effects.find((x) => x.kind === 'conjure') : undefined;
        if (e && e.kind === 'conjure') by[e.supply].push(e.tier);
      }
    }
    for (const k of Object.keys(by) as SupplyKind[]) by[k].sort((a, b) => a.level - b.level);
    tierCache.set(p, (hit = { n: p.spells.length, by }));
  }
  return hit.by[kind];
}

/** Whether the hero conjures that kind of supply (the mage's food and water): the night's restock buys none of it. */
export const conjures = (g: Game, kind: SupplyKind): boolean => conjuredTiers(g, kind).length > 0;

/** The conjured tier the units carried are: the one of the carried level, else the best the hero conjures; null for a kind they don't. */
export function carriedConjure(g: Game, kind: SupplyKind): SupplyTier | null {
  const tiers = conjuredTiers(g, kind);
  return tiers.find((t) => t.level === g.player.supplyLevel[kind]) ?? tiers[tiers.length - 1] ?? null;
}

/** Whether the hero knows a mana-giving Life Tap: they need no drink (road.ts supplyKinds). */
export function tapsMana(g: Game): boolean {
  return (g.content.classSpells[g.player.cls]?.lines ?? []).some((l) => {
    if (!usesOf(g.content, g.player.cls, l.line).has('utility')) return false;
    const spell = knownSpell(g, l.line);
    return !!spell && utilityOf(spell) === 'lifeTap';
  });
}
