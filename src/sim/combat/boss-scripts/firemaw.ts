import type { SpellDef } from '../../../content/types.ts';
import { CONFIG } from '../../config.ts';
import type { Fight, Unit } from '../types.ts';
import { dropThreat, taunt } from '../threat.ts';
import type { BossScript } from './index.ts';

/*
 * Firemaw (boss_firemaw.cpp, CMaNGOS ScriptDevAI; the casts are in tools/import-cmangos/bosses/blackwing-lair.json; issue #76, the owner, 2026-12-03,
 * option A): Flame Buffet (23341) stacks a fire vulnerability on whom it reaches every 5 s, and Classic's raid answered with two counters: the tanks
 * swapping as the stacks built, and the players stepping out of his line of sight. The game has no sight in a boss room, so only the swap is played.
 *
 * The rotation, as the Four Horsemen's: `CONFIG.raid.firemaw.tanks` of the raid's tanks take turns holding him, the tank that holds him handing him over
 * by taunt (threat.ts) once its Flame Buffet stacks reach `swapAt` (or it has fallen), to the resting tank with the fewest stacks (the one that has rested
 * longest on a tie), and going to wait (Unit.rests: no area reaches it) until its own stacks have expired. It drops its threat as it goes, so that
 * Wing Buffet (which halves the threat of those it hits) cannot turn him on a tank that waits. A spare with as many stacks as the holder is not sent in
 * (it would only trade them).
 * Left out: the line of sight, and the stacks of the raid's other members (the area reaches them all: only the tanks are relieved).
 */

const BOSS = 'npc:11983';
const FLAME_BUFFET = 23341;
const WATCH = 1;
/** How often the script looks at the stacks (game ms). */
const WATCH_MS = 1_000;

interface State {
  /** The tanks that take turns (unit ids): the holder and the spares. */
  pool: string[];
  /** When each waiting tank began to wait. */
  since: Map<string, number>;
  /** The hand-overs made: [time, from the tank ('' when it had fallen and left the boss), to the tank, the stacks the old holder carried, the stacks the new one carries] (a test's). */
  swaps: Array<[number, string, string, number, number]>;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight): SpellDef {
  const s = fight.content.spells[FLAME_BUFFET];
  if (!s) throw new Error(`Firemaw's script needs the spell ${FLAME_BUFFET}, which the world lacks`);
  return s;
}

/** The Flame Buffet stacks `u` carries now. */
export function buffetStacks(fight: Fight, u: Unit): number {
  let n = 0;
  for (const a of u.auras) if (a.spell.id === FLAME_BUFFET && a.until > fight.now) n = Math.max(n, a.stacks);
  return n;
}

const eligible = (u: Unit): boolean => u.role === 'tank' && u.kind !== 'pet' && u.alive && !u.idle;

function rest(fight: Fight, st: State, u: Unit): void {
  u.rests = true;
  u.holds = null;
  st.since.set(u.id, fight.now);
}

function swap(fight: Fight, st: State, boss: Unit): void {
  const now = fight.now;
  const members = st.pool.map((id) => fight.units.get(id)).filter((u): u is Unit => !!u);
  const holder = members.find((u) => u.alive && !u.rests && u.holds === boss.id);
  const have = holder ? buffetStacks(fight, holder) : 0;
  if (holder && have < CONFIG.raid.firemaw.swapAt) return;
  const spare = members
    .filter((u) => eligible(u) && u.rests && !u.holds)
    .map((u) => ({ u, n: buffetStacks(fight, u), since: st.since.get(u.id) ?? 0 }))
    .sort((a, b) => a.n - b.n || a.since - b.since)[0];
  if (!spare || (holder && spare.n >= have)) return;
  const next = spare.u;
  next.rests = false;
  next.holds = boss.id;
  taunt(boss, next, now);
  if (holder) {
    rest(fight, st, holder);
    dropThreat(boss, holder, fight);
  }
  st.swaps.push([now, holder?.id ?? '', next.id, have, spare.n]);
}

export const FIREMAW: Record<string, BossScript> = {
  firemaw: {
    onPull(fight) {
      spellOf(fight);
      const boss = fight.encounter!.bosses.find((b) => b.creature?.id === BOSS) ?? fight.encounter!.bosses[0];
      if (!boss) return;
      const st: State = { pool: [], since: new Map(), swaps: [] };
      Object.assign(fight.encounter!.state, st);
      const live = fight.party.filter(eligible);
      const first = live.find((u) => u.holds === boss.id);
      const pool = first ? [first, ...live.filter((u) => u !== first)] : live;
      for (const [k, u] of pool.slice(0, CONFIG.raid.firemaw.tanks).entries()) {
        st.pool.push(u.id);
        if (k > 0 || !first) rest(fight, st, u);
      }
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
    },
    onTimer(fight, key, boss) {
      if (key !== WATCH || !boss.alive) return;
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
      swap(fight, stateOf(fight), boss);
    },
  },
};
