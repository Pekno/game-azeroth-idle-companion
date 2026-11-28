import { CONFIG } from './config.ts';
import { curve } from './scale.ts';
import { clamp } from './text.ts';

/*
 * Monster level against the hero's: the genre's difficulty colors, the XP a kill is worth,
 * and how much longer and harder a fight gets. Pure functions of two levels.
 */

const L = CONFIG.levels;

/** gray: no XP; green: easy; yellow: even; orange: hard; red: very hard. */
export type Con = 'gray' | 'green' | 'yellow' | 'orange' | 'red';

/** The highest monster level that gives a hero no XP (0 = every monster gives some). */
export function grayLevel(hero: number): number {
  if (hero <= 5) return 0;
  if (hero <= 39) return hero - Math.floor(hero / 10) - 5;
  if (hero <= 59) return hero - Math.floor(hero / 5) - 1;
  return hero - 9;
}

/** How many levels under the hero XP falls to nothing. */
export function zeroDiff(hero: number): number {
  for (const [upTo, n] of L.zeroDiff) if (hero <= upTo) return n;
  return L.zeroDiff[L.zeroDiff.length - 1][1];
}

/** A monster (or a quest) this many levels over the hero is red to them. */
export const RED_GAP = 5;

export function conOf(hero: number, mob: number): Con {
  if (mob <= grayLevel(hero)) return 'gray';
  if (mob >= hero + RED_GAP) return 'red';
  if (mob >= hero + 3) return 'orange';
  if (mob >= hero - 2) return 'yellow';
  return 'green';
}

/**
 * The hero's level from which a quest's giver offers it, as Classic's do: its MinLevel, and not while it is red to them
 * (its level RED_GAP over theirs: its objective, which the sim plays on monsters of their level, was elites they couldn't
 * take on). Its rewards ask no level: the quest was their gate. A zone's list runs in this order (the importer's).
 */
export const questOpensAt = (q: { level?: number; minLevel?: number }): number => Math.max(q.minLevel ?? 1, (q.level ?? 0) - RED_GAP + 1);

/** Share of a same-level kill's XP: 0 for gray, less under the hero, more above. */
export function xpFactor(hero: number, mob: number): number {
  if (mob <= grayLevel(hero)) return 0;
  if (mob < hero) return Math.max(0, 1 - (hero - mob) / zeroDiff(hero));
  return 1 + L.xpPerLevelAbove * Math.min(mob - hero, L.xpAboveMax);
}

/** A level band: a zone's or a dungeon's. */
export interface Band {
  minLevel: number;
  maxLevel: number;
}

/** The level a zone's rewards count at for this hero: their own, held inside the zone's band. */
export const zoneLevel = (hero: number, z: Band): number => clamp(hero, z.minLevel, z.maxLevel);

/** A band's middle level, rounded (a dungeon's color, a zone's or a dungeon's recommended gear). */
export const bandMid = (z: Band): number => Math.round((z.minLevel + z.maxLevel) / 2);

/* ---------- gear against a level (soft gates) ---------- */

/** The gear score of a full doll of greens of that level: what the other players' `k` is a share of (sim/mate-gear.ts). */
export const fullGreenGs = (level: number): number => Math.round(CONFIG.gear.fullGreen * level);

/** « Équipement conseillé »: the gear score a level asks for, the share of a full green doll a hero really wears by then. */
export const recommendedGs = (level: number): number => Math.round(CONFIG.gear.fullGreen * level * curve(CONFIG.gear.recommendedK, level));

/** The score a dungeon asks for, at its middle level (the finder, the strangers' refusals). */
export const bandGs = (z: Band): number => recommendedGs(bandMid(z));

/**
 * The score a zone asks for: a full green doll of its middle level, not the lower recommended one. What a zone costs and where the hero
 * is sent read it: with the recommended one, auto-travel stopped holding a hero back from the harder zones (21-40 went 18-25 %
 * faster, 41-50 15 % slower, measured 2026-11-05).
 */
export const zoneGs = (z: Band): number => fullGreenGs(bandMid(z));

/** The last level where a bare doll still holds a long outing (CONFIG.levels.gearFrom): a zone's colors and the suggested zone don't weigh gear up to there. */
export const GEAR_FROM = CONFIG.levels.gearFrom;

/**
 * The hero's gear score falls under CONFIG.gear.short (70 %) of what a zone asks for, where that weighs: a band whose
 * middle is past GEAR_FROM.
 */
export const underGeared = (gs: number, z: Band): boolean => bandMid(z) > GEAR_FROM && gs < CONFIG.gear.short * zoneGs(z);

/** A score far under what a level asks for, where that weighs (past GEAR_FROM): the character and inspect windows' red. */
export const underRecommended = (gs: number, level: number): boolean => level > GEAR_FROM && gs < CONFIG.gear.short * recommendedGs(level);

const HARDER: Record<Con, Con> = { gray: 'gray', green: 'yellow', yellow: 'orange', orange: 'red', red: 'red' };

/**
 * A zone's difficulty for the hero: the con of the level it counts at for them (gray once its top is gray), one step
 * harder when their gear score is under 70 % of the zone's recommended one past level 20 (a yellow zone shows orange).
 * No wall: the level gap stays the difficulty, gear modulates it (the world map's colors, suggestZone).
 */
export function zoneCon(hero: number, z: Band, gs: number): Con {
  if (z.maxLevel <= grayLevel(hero)) return 'gray';
  const con = conOf(hero, zoneLevel(hero, z));
  return underGeared(gs, z) ? HARDER[con] : con;
}
