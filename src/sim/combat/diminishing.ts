import type { SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Unit } from './types.ts';

/*
 * Diminishing returns (Classic): a crowd control that keeps landing on a player's unit lasts less each time, and a player's Polymorph
 * is capped. Only Polymorph's category is registered; stuns, fears and roots keep their full durations (the owner's call, still open).
 */

export type DrCategory = 'polymorph';

/** A spell's category: Polymorph's for a transform that breaks on damage; none for the rest. */
export const drCategoryOf = (spell: SpellDef): DrCategory | null => (spell.morph && spell.breaksOnDamage ? 'polymorph' : null);

/** A player's unit (the hero, a mate, a pet or a totem) acting on a player (the hero or a mate) of the other side. */
export function isPvp(caster: Unit, target: Unit): boolean {
  const own = caster.kind === 'hero' || caster.kind === 'mate' || caster.kind === 'pet' || caster.kind === 'totem';
  return own && (target.kind === 'hero' || target.kind === 'mate') && caster.side !== target.side;
}

/**
 * The duration of the category's next landing on `target`: `ms` capped, then cut by the step the count gives; 0 when immune. The count
 * is back to 0 once `resetMs` has passed since the last one ended. Every effect of one cast shares a `key` and counts once (`shared`: an earlier effect of this very cast is already on the target).
 */
export function diminish(target: Unit, cat: DrCategory, ms: number, now: number, key: string, shared = false): number {
  const d = CONFIG.combat.diminishing;
  const dr = (target.dr ??= {});
  let e = dr[cat];
  if (shared && e && e.land === `${key}|${now}`) return e.ms ?? 0;
  if (!e || now - e.endAt >= d.resetMs) e = dr[cat] = { n: 0, endAt: 0 };
  const step = d.steps[e.n];
  const out = step === undefined ? 0 : Math.round(Math.min(ms, d.pvpCapMs[cat]) * step);
  e.land = `${key}|${now}`;
  e.ms = out;
  if (out > 0) {
    e.n++;
    // (Until it is seen to end, the count holds for as long as the aura should last.)
    e.endAt = now + out;
  }
  return out;
}

/** An aura of the category came off `target` at `now` (expired, broken, dispelled or replaced): the reset clock starts there. */
export function noteDrEnd(target: Unit, cat: DrCategory, now: number): void {
  const e = target.dr?.[cat];
  if (e) e.endAt = now;
}

/** Whether the category's next landing on `target` at `now` would find it immune (nothing is counted). */
export function drImmune(target: Unit, cat: DrCategory, now: number): boolean {
  const e = target.dr?.[cat];
  if (!e || now - e.endAt >= CONFIG.combat.diminishing.resetMs) return false;
  return CONFIG.combat.diminishing.steps[e.n] === undefined;
}
