import table from './hand-points.json' with { type: 'json' };
import type { Gender } from '../sim/types.ts';
import type { ActorSpec } from './actor.ts';

/*
 * The point of each race × gender's casting hand (issue #575), where the precast is placed: feet-relative sprite px, one
 * for the cast pose and one for the heal pose (which raises the arm), shared by the classes. The table is authored in
 * hand-points.json and keyed `<race>.<g>`.
 */

export type HandPose = 'cast' | 'heal';
export type HandTable = Readonly<Record<string, Readonly<Record<HandPose, readonly [number, number]>>>>;

export const HAND_POINTS = table as unknown as HandTable;

/** What every entry starts at before it is tuned. */
export const DEFAULT_HAND: Record<HandPose, readonly [number, number]> = { cast: [11, -12], heal: [-5, -21] };

/** A cast with a staff gathers at the staff's head, not at the hand: added to the cast point. */
export const STAFF_CAST: readonly [number, number] = [-2, -14];
/** A heal with a shield gathers above the shield's arm, which is raised on the other side: added to the heal point. */
export const SHIELD_HEAL: readonly [number, number] = [11, -9];

export const handKey = (race: string, gender: Gender): string => `${race}.${gender}`;

export function handPoint(race: string, gender: Gender, pose: HandPose, table: HandTable = HAND_POINTS): readonly [number, number] {
  const key = handKey(race, gender);
  const entry = table[key];
  if (!entry) throw new Error(`no hand point for ${key}`);
  return entry[pose];
}

/** Where a character's precast is, from the feet: the table's point, moved off the hand by the two weapon rules. */
export function castPoint(spec: Pick<ActorSpec, 'race' | 'gender' | 'weapon' | 'offhand'>, pose: HandPose, table: HandTable = HAND_POINTS): [number, number] {
  const [x, y] = handPoint(spec.race, spec.gender, pose, table);
  const [ox, oy] = pose === 'cast' && spec.weapon === 'staff' ? STAFF_CAST : pose === 'heal' && spec.offhand === 'shield' ? SHIELD_HEAL : [0, 0];
  return [x + ox, y + oy];
}
