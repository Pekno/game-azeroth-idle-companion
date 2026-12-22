import type { Game } from '../sim/game.ts';
import type { Mate } from '../sim/types.ts';
import { POSE_FRAMES } from './body.ts';
import { frameByDistance } from './clock.ts';
import { MAX_DT, STRIDE_PX, walking, type WalkView } from './walk.ts';

/*
 * The group's comings and goings in the zone scene. The sim takes a partner out of the group or puts one in at once
 * (zone.ts zoneLeave, acceptInvite; guild.ts companionWalk); the scene plays it. One who leaves stops in their slot,
 * waves goodbye while the group stands (a quitter doesn't), and casts their hearthstone: the group's own glow and
 * flash (render/pixel.ts), shorter; flying off to another zone, the partners who stay wave the group off instead. One
 * who joins walks to their slot: the stranger from where they stood on the road, an invitation answered late from the
 * right edge (where the stranger went), the companion from the left (back from town). The others keep their slots
 * until a leaver is gone, then walk to their new ones. A jump in game time (a dungeon, the page hidden, the catch-up)
 * or a trip off the road plays none of it: everyone stands in their slot at once. View state only: game time, no sim
 * stream, never saved.
 */

/** How fast a member walks to their slot (px per game ms): a little faster than the road goes by. */
export const SLOT_SPEED = 0.09;
/** One who leaves: their goodbye wave, their hearthstone's cast and its flash (game ms). */
export const WAVE_MS = 600;
export const CAST_MS = 1500;
export const FLASH_MS = 250;
/** The cast's last stretch, when the leaver turns white before the flash (as the group's: render/zone-scene.ts). */
const WHITE_MS = 150;

/** Where a member is drawn in the group: their slot's middle and feet, easing toward the slot they have now. */
export interface Spot {
  mate: Mate;
  x: number;
  feet: number;
  /** Their slot in the drawn order. */
  k: number;
  /** Which way they walked this frame (0: in their slot), and how far they have walked to it (their legs). */
  dir: -1 | 0 | 1;
  trod: number;
  /** When they fell (game ms; -Infinity: they lay there already): their body stays on this spot. Unset while they stand. */
  fell?: number;
}

/** One who just left the group: where they stood, their slot then, when they left (game ms) and how. */
export interface Leaver {
  mate: Mate;
  x: number;
  feet: number;
  k: number;
  t0: number;
  /** A goodbye wave before the hearthstone: the group stood (a quitter just goes). */
  wave: boolean;
  /** Stays behind and waves: the group hearths off to another zone. */
  stay: boolean;
}

export interface PartyMoves {
  /** The game time of the last frame the group was drawn on the road (-1: none yet, or a trip since). */
  at: number;
  /** By name: a stranger who joins the guild on leaving stays in the group, as the companion called in again does. */
  spots: Map<string, Spot>;
  leaving: Leaver[];
}

export const newMoves = (): PartyMoves => ({ at: -1, spots: new Map(), leaving: [] });

/** The group is off the road (the night, the Town, the flight): the next frame on it starts afresh. */
export function resetMoves(mv: PartyMoves): void {
  mv.at = -1;
  mv.leaving.length = 0;
}

/** Where a leaver is in their goodbye: waving, casting (the glow 0..1, white at its end), the flash (1..0), or gone. */
export type Goodbye = { kind: 'wave' } | { kind: 'cast'; glow: number; white: boolean } | { kind: 'flash'; a: number } | { kind: 'gone' };

export function goodbye(l: Leaver, time: number): Goodbye {
  if (l.stay) return { kind: 'wave' };
  const q = time - l.t0 - (l.wave ? WAVE_MS : 0);
  if (q < 0) return { kind: 'wave' };
  if (q < CAST_MS) return { kind: 'cast', glow: Math.min(1, q / (CAST_MS * 0.4)), white: q >= CAST_MS - WHITE_MS };
  const a = 1 - (q - CAST_MS) / FLASH_MS;
  return a > 0 ? { kind: 'flash', a } : { kind: 'gone' };
}

/**
 * One frame of the group: `order` is the group in slot order (the sim's), `slot(k)` the middle and feet of slot `k`,
 * `from(m, k)` where one who joins comes from. Who is gone since the last frame starts their goodbye where they stood;
 * who is new walks in; everyone eases toward their slot, the leavers still there keeping theirs. `snap` puts everyone
 * in their slot at once (the ghost's run). One who `lies` keeps the spot they fell on.
 */
export function stepMoves(
  mv: PartyMoves,
  game: Game,
  w: WalkView,
  order: readonly Mate[],
  slot: (k: number) => readonly [number, number],
  from: (m: Mate, k: number) => readonly [number, number],
  snap = false,
  lies: (m: Mate) => boolean = () => false,
): void {
  const dt = game.time - mv.at;
  const live = mv.at >= 0 && dt >= 0 && dt <= MAX_DT;
  mv.at = game.time;
  const names = new Set(order.map((m) => m.name));
  if (!live) mv.leaving.length = 0;
  else {
    const stay = game.zone.phase === 'travel';
    const stood = !walking(w);
    for (const [name, s] of mv.spots) {
      // The pet is dismissed (the Town, a dungeon's return), not a leaver: it says no goodbye.
      if (names.has(name) || s.mate.pet) continue;
      mv.leaving.push({ mate: s.mate, x: s.x, feet: s.feet, k: s.k, t0: game.time, stay, wave: stood && !s.mate.known.includes('quitter') });
    }
  }
  mv.leaving = mv.leaving.filter((l) => goodbye(l, game.time).kind !== 'gone');
  // The leavers keep their slots while they are there: the others move up once they are gone.
  const shown: Array<Mate | null> = [...order];
  for (const l of [...mv.leaving].sort((a, b) => a.k - b.k)) shown.splice(Math.min(l.k, shown.length), 0, null);
  for (const name of mv.spots.keys()) if (!names.has(name)) mv.spots.delete(name);
  shown.forEach((m, k) => {
    if (!m) return;
    const [tx, tf] = slot(k);
    let s = mv.spots.get(m.name);
    if (!s) {
      const [x, feet] = live && !snap ? from(m, k) : [tx, tf];
      s = { mate: m, x, feet, k, dir: 0, trod: 0 };
      mv.spots.set(m.name, s);
    }
    s.mate = m;
    s.k = k;
    // The body stays where they fell (a jump in game time plays nothing: they lie in their slot).
    if (live && lies(m)) {
      s.fell ??= game.time;
      s.dir = 0;
      return;
    }
    s.fell = lies(m) ? -Infinity : undefined;
    const d = tx - s.x;
    const step = live && !snap ? SLOT_SPEED * dt : Infinity;
    if (Math.abs(d) <= step) {
      s.x = tx;
      s.feet = tf;
      s.dir = 0;
      return;
    }
    s.feet += (tf - s.feet) * (step / Math.abs(d));
    s.x += Math.sign(d) * step;
    s.dir = d < 0 ? -1 : 1;
    s.trod += step;
  });
}

/** The walk frame of one walking to their slot, from the road they walked, `px` a frame (walk.ts `strideOf`): the feet never slide. */
export const slotFrame = (s: Spot, px = STRIDE_PX): number => frameByDistance(s.trod, px, s.k, POSE_FRAMES.walk);
