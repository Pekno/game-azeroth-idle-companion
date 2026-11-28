import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { sideClasses } from './hero.ts';
import type { ClassId, Role } from './types.ts';

/*
 * A raid's composition by class (issue #21, CONFIG.raid.comp): pure, no random stream. `seatByClass` picks the guild's members for a role's seats under
 * the class maxes; `strangerClasses` names the classes the strangers of the empty seats come in, to bring the roster to the template's mins.
 */

export interface CompLine { cls: ClassId; min: number; max: number }

/** The template's lines for that size and role, the classes the hero's side can play only; null for a size with no template. */
export function compOf(content: Content, heroRace: string, size: number, role: Role): CompLine[] | null {
  const own = CONFIG.raid.comp[size]?.[role];
  if (!own) return null;
  const ok = new Set(sideClasses(content, heroRace, own.map((l) => l.cls)));
  return own.filter((l) => ok.has(l.cls)).map((l) => ({ ...l }));
}

/**
 * Seats `n` of the already-sorted candidates: pass 1 takes one while its class is under its max (a class absent from the lines has max 0), pass 2
 * fills the seats left with those passed over, in order, any class (a guild member is never benched for a stranger). `counts` is updated.
 * `lines` null: the first `n`.
 */
export function seatByClass<T extends { cls: ClassId }>(sorted: readonly T[], n: number, lines: readonly CompLine[] | null, counts: Map<ClassId, number>): T[] {
  const seated: T[] = [];
  const taken = (m: T) => counts.set(m.cls, (counts.get(m.cls) ?? 0) + 1);
  if (!lines) {
    for (const m of sorted.slice(0, Math.max(0, n))) { seated.push(m); taken(m); }
    return seated;
  }
  const max = new Map(lines.map((l) => [l.cls, l.max]));
  const passed: T[] = [];
  for (const m of sorted) {
    if (seated.length >= n) { passed.push(m); continue; }
    if ((counts.get(m.cls) ?? 0) < (max.get(m.cls) ?? 0)) { seated.push(m); taken(m); } else passed.push(m);
  }
  for (const m of passed) {
    if (seated.length >= n) break;
    seated.push(m); taken(m);
  }
  return seated;
}

/**
 * The classes of `n` strangers for a role, given the classes already seated there (`counts`, left untouched): the template's classes the side plays and
 * the world has a build of in that role; one at a time the class furthest under its min, then the one with the most room under its max, then the
 * template's order round again (ties: the template's order). Null when the size has no template.
 */
export function strangerClasses(content: Content, heroRace: string, size: number, role: Role, counts: ReadonlyMap<ClassId, number>, n: number): ClassId[] | null {
  const lines = compOf(content, heroRace, size, role);
  if (!lines) return null;
  const built = new Set(sideClasses(content, heroRace, content.roleClasses[role]));
  const pool = lines.filter((l) => built.has(l.cls));
  const have = new Map(counts);
  const out: ClassId[] = [];
  if (!pool.length) return out;
  let round = 0;
  for (let k = 0; k < n; k++) {
    const c = (l: CompLine) => have.get(l.cls) ?? 0;
    let pick = pool.reduce((b, l) => (l.min - c(l) > b.min - c(b) ? l : b));
    if (pick.min - c(pick) <= 0) {
      pick = pool.reduce((b, l) => (l.max - c(l) > b.max - c(b) ? l : b));
      if (pick.max - c(pick) <= 0) pick = pool[round++ % pool.length]!;
    }
    out.push(pick.cls);
    have.set(pick.cls, c(pick) + 1);
  }
  return out;
}
