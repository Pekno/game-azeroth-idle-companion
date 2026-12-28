import { tr } from '../i18n/index.ts';
import type { CombatRecord, Fight, Meter } from './combat/index.ts';
import { CONFIG } from './config.ts';

/*
 * The combat log the game keeps for the screen: the records of the fights as they happen (the UI reads them), the meters of
 * the last fight and the names the records' unit ids stand for. It is on only for the game main.ts makes (GameInit
 * `combatLog`); a headless, offline or balance game keeps nothing (the engine then only fills its meters).
 */

export interface CombatState {
  /** Whether the zone fights keep their records. */
  logOn: boolean;
  /**
   * A ring of the latest records (CONFIG.combat.logMax), oldest first. The record at index `i` is number
   * `seq - log.length + i`: a reader keeps the `seq` it has read up to and takes the ones after. A record's `t` is its
   * fight's clock (ms, from 0 at the first blow of the fight).
   */
  log: CombatRecord[];
  /** Records pushed so far, kept or not since dropped from the ring. */
  seq: number;
  /** The last fight's meters, by unit id (null before the first fight ends). */
  fightMeters: Map<string, Meter> | null;
  /** Unit id → the name the records show (the current or last fight's; the hero is « Toi »). */
  names: Map<string, string>;
}

export const newCombatState = (logOn = false): CombatState => ({ logOn, log: [], seq: 0, fightMeters: null, names: new Map() });

/**
 * Takes the records a fight has pushed since `from` (the fight's `seq` read last) onto the game's ring; returns the fight's
 * new `seq` to pass next time. A no-op when the log is off (the racials' chat lines, through `say`, aside).
 */
export function pullRecords(c: CombatState, fight: Fight, from: number, say?: (text: string) => void): number {
  // An active racial cast is one chat line (« <name> utilise <spell> »), whether the log is kept or not.
  if (fight.racialCasts.length) {
    const casts = fight.racialCasts.splice(0);
    if (say) for (const k of casts) say(tr`${fight.units.get(k.unit)?.name ?? c.names.get(k.unit) ?? '?'} utilise ${fight.content.spells[k.spell]?.name ?? '?'}.`);
  }
  if (!c.logOn) return fight.seq;
  const fresh = Math.min(fight.seq - from, fight.log.length);
  if (fresh <= 0) return fight.seq;
  for (let i = fight.log.length - fresh; i < fight.log.length; i++) c.log.push(fight.log[i]);
  c.seq += fresh;
  const over = c.log.length - CONFIG.combat.logMax;
  if (over > 0) c.log.splice(0, over);
  return fight.seq;
}

/** Pushes one record of the game's own (a break's heal, not a fight's) onto the ring; a no-op when the log is off. */
export function pushRecord(c: CombatState, rec: CombatRecord): void {
  if (!c.logOn) return;
  c.log.push(rec);
  c.seq += 1;
  const over = c.log.length - CONFIG.combat.logMax;
  if (over > 0) c.log.splice(0, over);
}

/** The records pushed after number `from` (a reader's `seq` read last), oldest first: all the ring holds when `from` is older than it. */
export function recordsSince(c: CombatState, from: number): CombatRecord[] {
  const first = c.seq - c.log.length;
  return from >= c.seq ? [] : c.log.slice(Math.max(0, from - first));
}
