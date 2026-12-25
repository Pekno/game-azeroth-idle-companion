import table from './hand-points.json' with { type: 'json' };
import type { Gender } from '../sim/types.ts';
import type { ActorSpec } from './actor.ts';

/*
 * Where each race × gender's precast is (issue #575): feet-relative sprite px, keyed `<race>.<g>` in hand-points.json and
 * shared by the classes. Four points an entry: the hand of the cast pose and of the channeling pose (the sheets' `heal` row,
 * the client's SpellCastOmni, which raises the arm), and where a staff's head (cast) or a raised shield (channeling) takes
 * the effect instead, each set on the sprite itself, since a gnome's staff is not a tauren's.
 */

/** The sheet's pose the point is set on. */
export type HandPose = 'cast' | 'heal';
/** A point of an entry: what the precast of a pose plays at, by what the character holds. */
export type HandSlot = 'cast' | 'staff' | 'heal' | 'shield';
export const HAND_SLOTS: readonly HandSlot[] = ['cast', 'staff', 'heal', 'shield'];
export type HandTable = Readonly<Record<string, Readonly<Record<HandSlot, readonly [number, number]>>>>;

export const HAND_POINTS = table as unknown as HandTable;

/** What every entry starts at before it is tuned: the precast's places of before the table. */
export const DEFAULT_HAND: Record<HandSlot, readonly [number, number]> = { cast: [11, -12], staff: [9, -26], heal: [-5, -21], shield: [6, -30] };

export const handKey = (race: string, gender: Gender): string => `${race}.${gender}`;

/** The point a pose plays at for what the character holds: a staff in the cast pose, a shield in the channeling pose. */
export function slotOf(spec: Pick<ActorSpec, 'weapon' | 'offhand'>, pose: HandPose): HandSlot {
  if (pose === 'cast') return spec.weapon === 'staff' ? 'staff' : 'cast';
  return spec.offhand === 'shield' ? 'shield' : 'heal';
}

export function handPoint(race: string, gender: Gender, slot: HandSlot, table: HandTable = HAND_POINTS): readonly [number, number] {
  const key = handKey(race, gender);
  const entry = table[key];
  if (!entry) throw new Error(`no hand point for ${key}`);
  return entry[slot];
}

/** Where a character's precast is, from the feet: their race × gender's point for the pose and what they hold. */
export function castPoint(spec: Pick<ActorSpec, 'race' | 'gender' | 'weapon' | 'offhand'>, pose: HandPose, table: HandTable = HAND_POINTS): [number, number] {
  const [x, y] = handPoint(spec.race, spec.gender, slotOf(spec, pose), table);
  return [x, y];
}
