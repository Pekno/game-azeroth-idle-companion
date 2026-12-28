import { enOf } from '../content/names.ts';
import { CONFIG } from './config.ts';
import { racialsOf } from '../content/index.ts';
import type { Game } from './game.ts';

/** Diplomacy's factor on the faction reputation (quest rewards, kills, hand-ins): 1 + CONFIG.racials.diplomacy.repPct / 100 when the hero's race holds a `rep` racial, else 1. The finder's reputation is the game's own and never takes it. */
export function diplomacyK(g: Game): number {
  const has = racialsOf(g.content, g.hero.race.id).some((r) => r.world?.what === 'rep');
  return has ? 1 + CONFIG.racials.diplomacy.repPct / 100 : 1;
}

const worldRacial = (g: Game, what: 'rep' | 'ghostSpeed' | 'rest' | 'skill') => racialsOf(g.content, g.hero.race.id).filter((r) => r.world?.what === what);

/** Wisp Spirit's factor on the ghost's run: a faster ghost (CONFIG.racials.wispSpirit.ghostSpeedPct), so the run takes 1 / this (zone.ts ghostRunMs ÷ it, run.ts speed × it). 1 without it. */
export function ghostSpeedK(g: Game): number {
  return worldRacial(g, 'ghostSpeed').length ? 1 + CONFIG.racials.wispSpirit.ghostSpeedPct / 100 : 1;
}

/** Regeneration's factor on the rest's rate (meals and the natural rest): 1 + CONFIG.racials.regeneration.restPct / 100 for a hero whose race holds it, else 1. */
export function restK(g: Game): number {
  return worldRacial(g, 'rest').some((r) => enOf(r) === 'Regeneration') ? 1 + CONFIG.racials.regeneration.restPct / 100 : 1;
}

/** Cannibalize's state per game: game time it is ready at, when its effect ends, and the time since its last tick. Not saved: a reload resets it. */
const cannibal = new WeakMap<Game, { ready: number; until: number; acc: number }>();

/**
 * The health (percent) Cannibalize gives the hero over `dt` ms of rest: it starts when the hero rests hurt and the spell is off
 * its cooldown, then gives hpPctPerTick every tickMs for ms. 0 for a race without it.
 */
export function cannibalizeHp(g: Game, dt: number, hp: number): number {
  if (!worldRacial(g, 'rest').some((r) => enOf(r) === 'Cannibalize')) return 0;
  const C = CONFIG.racials.cannibalize;
  const now = g.tick * CONFIG.tickMs;
  let s = cannibal.get(g);
  if (!s) cannibal.set(g, (s = { ready: 0, until: 0, acc: 0 }));
  if (now >= s.until) {
    if (now < s.ready || hp >= 99.5) return 0;
    s.until = now + C.ms;
    s.ready = now + C.cdMs;
    s.acc = 0;
  }
  s.acc += dt;
  let out = 0;
  while (s.acc >= C.tickMs) {
    s.acc -= C.tickMs;
    out += C.hpPctPerTick;
  }
  return out;
}

/** Cultivation's bonus to a profession's skill when gathering (Herbalism +15): 0 for any other. The skill points the hero earns are their own, never this. */
export function racialSkill(g: Game, profession: string): number {
  const line = g.content.professions.find((p) => p.id === profession)?.skill;
  return worldRacial(g, 'skill')
    .filter((r) => r.world?.misc === line)
    .reduce((s, r) => s + (r.world?.v ?? 0), 0);
}
