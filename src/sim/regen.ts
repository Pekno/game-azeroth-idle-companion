import { CONFIG } from './config.ts';
import { buildParty } from './combat-party.ts';
import { gsOf } from './mate-gear.ts';
import type { Game } from './game.ts';
import { regenOf } from './combat/power.ts';
import { petHeal, petsOf } from './pet.ts';
import type { Mate } from './types.ts';

/*
 * Regeneration out of combat (CONFIG.combat.regen): between two fights the life and mana come back by spirit, as in Classic.
 * The rates (percent of the pool a second) are read once per walk from the unit the engine would build for each member,
 * then applied to the Mates' percentages; the sim never builds a unit per tick.
 */

const R = CONFIG.combat.regen;
const REGEN_S = CONFIG.combat.regenMs / 1000;

export interface Rates { hp: number; mana: number }

const cache = new WeakMap<Mate, Rates & { key: string }>();

/** What a member's rates depend on: their level and class, and the hero's worn items. */
const keyOf = (g: Game, m: Mate): string => (m.me ? `${g.player.level}|${g.player.cls}|${Object.values(g.player.equipment).map((i) => i?.name).join(',')}` : `${m.level ?? g.player.level}|${m.cls}|${gsOf(g, m)}|${m.name}|${Object.values(m.gear ?? {}).join(',')}`);

/** A member's out-of-combat regeneration, in percent of life and of mana a second (of game time at the genre's pace). */
export function regenRates(g: Game, m: Mate): Rates {
  const party = buildParty(g, null, { mates: [m], run: true });
  const u = party.party[0];
  const [a, b] = R.life[u.cls as string] ?? [0.1, 1];
  const hp = ((a * u.stats.spi + b) / REGEN_S / Math.max(1, u.stats.hpMax)) * 100;
  const k = regenOf(u);
  const mana = u.manaMax > 0 && k ? (((k.base + u.stats.spi * k.perSpirit) * u.stats.regenMult + (u.stats.mp5 * CONFIG.combat.regenMs) / 5000) / REGEN_S / u.manaMax) * 100 : 0;
  return { hp, mana };
}

/**
 * `ms` of walk: every member gets back `walkS / walkMs × ms` seconds of regeneration, `walkMs` being the whole walk
 * (so a whole walk gives `walkS` seconds). The pets heal at the hero's rate.
 */
export function walkRegen(g: Game, ms: number, walkMs: number): void {
  const s = (R.walkS * ms) / Math.max(1, walkMs);
  for (const m of g.group) {
    // (Nothing to mend, no rates to read: most walks of a long absence are those of a hero who is full.)
    if (m.hp <= 0 || (m.hp >= 100 && m.mana >= 100 && !(m.me && petsOf(g).some((p) => p.hp > 0 && (p.hp < 100 || p.mana < 100))))) continue;
    const key = keyOf(g, m);
    let r = cache.get(m);
    if (!r || r.key !== key) cache.set(m, (r = { ...regenRates(g, m), key }));
    m.hp = Math.min(100, m.hp + r.hp * s);
    m.mana = Math.min(100, m.mana + r.mana * s);
    if (m.me) petHeal(g, r.hp * s, r.hp * s);
  }
}
