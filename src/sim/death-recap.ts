import { CONFIG } from './config.ts';
import type { CombatRecord, Fight, RecordKind } from './combat/types.ts';

/** One blow of the death recap: what the hero took, from whom, and the life left after it. */
export interface RecapHit {
  /** Ms before the death. */
  ago: number;
  /** The attacker's name. */
  by: string;
  /** The spell's name; '' for a white blow. */
  spell: string;
  amount: number;
  /** The killing blow's overkill (0 elsewhere). */
  over: number;
  /** The hero's life after the blow. */
  left: number;
}

/** The last blows the hero took, oldest first (the last is the killing one); `max` is the hero's life, to read `left` against. */
export interface DeathRecap {
  max: number;
  hits: RecapHit[];
}

const DAMAGE: ReadonlySet<RecordKind> = new Set<RecordKind>(['hit', 'crit', 'glance', 'crush', 'block', 'periodic']);

/**
 * The recap of the hero's death, read from the fight's own records (`log`, on with `combatLog`): the last `CONFIG.zone.death.recapMax`
 * blows taken. The hero's life is rebuilt backwards from 0 at the killing blow (a blow took `amount − over`, a heal gave back
 * `amount`, its overheal apart), so a heal between two blows is counted. Null when the log holds no blow on the hero (a headless game keeps none).
 * No second damage computation: the records are only read.
 */
export function deathRecap(fight: Fight, heroId: string): DeathRecap | null {
  const hero = fight.units.get(heroId);
  const max = hero ? hero.stats.hpMax : 0;
  const mine: CombatRecord[] = [];
  for (const r of fight.log) if (r.to === heroId && (DAMAGE.has(r.kind) || r.kind === 'heal')) mine.push(r);
  let end = mine.length - 1;
  while (end >= 0 && !DAMAGE.has(mine[end].kind)) end--;
  if (end < 0) return null;
  const died = mine[end].t;
  const rows: RecapHit[] = [];
  let life = 0;
  for (let i = end; i >= 0; i--) {
    const r = mine[i];
    const amount = r.amount ?? 0;
    const over = r.over ?? 0;
    if (DAMAGE.has(r.kind)) {
      if (rows.length < CONFIG.zone.death.recapMax) {
        rows.push({
          ago: Math.max(0, died - r.t),
          by: fight.units.get(r.by)?.name ?? '',
          spell: r.spell ? (fight.content.spells[r.spell]?.name ?? '') : '',
          amount,
          over,
          left: Math.round(life),
        });
      }
      life = Math.min(max || Infinity, life + amount - over);
    } else life = Math.max(0, life - amount);
    if (rows.length >= CONFIG.zone.death.recapMax) break;
  }
  return { max: Math.round(max), hits: rows.reverse() };
}

/** A fight closes: with the hero at 0 the game keeps their recap (`Game.deathRecap`); the next fight's start clears it. */
export function keepRecap(g: { deathRecap: DeathRecap | null }, fight: Fight, heroId: string): void {
  if ((fight.units.get(heroId)?.hp ?? 1) <= 0) g.deathRecap = deathRecap(fight, heroId);
}
