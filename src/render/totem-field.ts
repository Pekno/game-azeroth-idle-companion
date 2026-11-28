import type { Fight, Unit } from '../sim/combat/types.ts';
import { BEHIND_HALF_PX } from './walk.ts';

/*
 * The shamans' totems as the scenes remember them (DOM-free: the tests read it). The engine's totems (`Fight.totems`) are
 * units with no place; the scenes give each one a spot when it is planted and then keep it where it was put: on the zone's
 * road it scrolls away behind the group as the group walks on, out past the left edge with no fade in view (like the chest), in the dungeon it stays at its spot.
 * It goes when its shaman plants the next fight's totems, when the engine ends it, or when the scene changes. View state only:
 * nothing here touches a sim stream, and it is never saved.
 */

/** How high over the ground a totem starts its fall (px), how long the fall lasts and the settle after it (ms of game time). */
export const DROP_FROM = 14;
export const DROP_MS = 190;
export const SETTLE_MS = 150;
/** The dust of the landing (ms) and a gone totem's fade (ms). */
export const PUFF_MS = 320;
export const FADE_MS = 300;
/** The pause before a fight's first totem drops (the shaman's gesture), and between two of the same plant. */
export const PLANT_DELAY_MS = 110;
export const STAGGER_MS = 90;
/** A scene not drawn for this long (real ms) is another: the field starts afresh. */
const GAP_MS = 400;

/** How long a totem's action lights it (ms of fight time): its Attack, a heal, a mana tick. */
export const PULSE_MS = 480;
/** The light of an action started `since` ms ago: 1 at once, gone after PULSE_MS (0 for none). */
export const pulseOf = (since: number): number => (since < 0 || since >= PULSE_MS ? 0 : (1 - since / PULSE_MS) ** 2);

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** A totem's drop at `age` ms (negative: not yet dropped). */
export interface Drop {
  /** Whether it shows yet. */
  visible: boolean;
  /** Px over its place, whole: positive while it falls, -1 for the instant it sinks into the ground on landing. */
  lift: number;
  /** 0..1: how far it has fallen (1 once planted), for its shadow and its effects. */
  fell: number;
  /** The landing's dust, 0 at the impact to 1 when it has settled; -1 before the impact. */
  puff: number;
}

/** The drop's curve: a fall that quickens (the square of the time), a 1 px sink into the ground at the impact, then still. */
export function dropAt(age: number): Drop {
  if (age < 0) return { visible: false, lift: DROP_FROM, fell: 0, puff: -1 };
  if (age < DROP_MS) {
    const q = age / DROP_MS;
    return { visible: true, lift: Math.round(DROP_FROM * (1 - q * q)), fell: q, puff: -1 };
  }
  const since = age - DROP_MS;
  return { visible: true, lift: since < SETTLE_MS * 0.4 ? -1 : 0, fell: 1, puff: since < PUFF_MS ? since / PUFF_MS : 1 };
}

/** A totem the scene has planted. */
export interface Planted {
  id: string;
  unit: Unit;
  /** The fight it was planted in (the next fight's plant clears it). */
  fight: object;
  display: number;
  element: string | undefined;
  /** The summon spell's line (« Searing Totem »): what its effect's colours are keyed by (render/totem-fx.ts). */
  line: string | null;
  /** Its place on screen at the plant, and the road walked then. */
  x: number;
  feet: number;
  at: number;
  /** Game time it starts to fall, and the time its fight ended it (null: standing). */
  born: number;
  gone: number | null;
  /** A number to stagger its idle clock and its effects. */
  k: number;
}

/** The summon spell's line of a totem unit (its owner holds the drops): null when it can't be told. */
export function lineOfTotem(fight: Fight, t: Unit): string | null {
  const owner = t.owner ? fight.units.get(t.owner) : undefined;
  return owner?.totemDrops?.find((d) => d.element === t.totemElement)?.spell.line ?? null;
}

export class TotemField {
  list: Planted[] = [];
  private tag = '';
  private seen = -1e9;
  private serial = 0;

  /** A frame of the scene `tag` at real time `now`: another scene, or one not drawn for a while, starts the field afresh. */
  begin(now: number, tag: string): void {
    if (tag !== this.tag || now - this.seen > GAP_MS) this.clear();
    this.tag = tag;
    this.seen = now;
  }

  clear(): void {
    this.list.length = 0;
  }

  /**
   * The totems of `fight` (`standing`: the engine's, with `spots`: where each is planted, by unit id) at game time `time`, the
   * road at `road` px. A totem not seen yet is planted at its spot (the old ones of the owner, and of every other fight, go);
   * one the engine has ended and not dropped again fades.
   */
  sync(fight: Fight, standing: readonly Unit[], spots: ReadonlyMap<string, readonly [number, number]>, time: number, road: number): void {
    const fresh = standing.filter((t) => t.creature && spots.has(t.id) && !this.list.some((p) => p.unit === t));
    if (fresh.length) {
      // A new plant: what the shamans planted before is gone (a re-drop replaces its own), then each totem drops in turn.
      const first = !this.list.some((p) => p.fight === fight);
      this.list = this.list.filter((p) => p.fight === fight && !fresh.some((t) => t.id === p.id));
      fresh.forEach((t, i) => {
        const [x, feet] = spots.get(t.id)!;
        this.list.push({
          id: t.id, unit: t, fight, display: t.creature!.display, element: t.totemElement, line: lineOfTotem(fight, t),
          x, feet, at: road, born: time + (first ? PLANT_DELAY_MS : 0) + i * STAGGER_MS, gone: null, k: this.serial++,
        });
      });
    }
    for (const p of this.list) if (p.fight === fight && p.gone === null && !standing.includes(p.unit)) p.gone = time;
  }

  /** Time passes: what has faded out or scrolled off the road is dropped. */
  step(time: number, road: number): void {
    this.list = this.list.filter((p) => (p.gone === null || time - p.gone < FADE_MS) && Math.round(p.x + p.at) - Math.round(road) > -BEHIND_HALF_PX);
  }

  /** Where a totem is on screen now (snapped with the ground, like what the road left behind), and how much of it shows. */
  place(p: Planted, road: number, time: number): { x: number; alpha: number } {
    const gone = p.gone === null ? 1 : 1 - clamp01((time - p.gone) / FADE_MS);
    return { x: Math.round(p.x + p.at) - Math.round(road), alpha: gone };
  }

  /** Where each planted totem stands on screen now, by unit id (the choreography's records are drawn from there). */
  spots(road: number): Map<string, readonly [number, number]> {
    return new Map(this.list.map((p) => [p.id, [Math.round(p.x + p.at) - Math.round(road), p.feet] as const]));
  }
}
