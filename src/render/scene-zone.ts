import { zoneAt } from '../assets/zone-areas.ts';
import type { Game } from '../sim/game.ts';
import { routeNow } from '../sim/zone.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import { nearDrawables } from './scene.ts';
import { H, W } from './stage.ts';
import { placeOfName, tripWalk } from './trip-walk.ts';
import { heroPlace, type Pt } from './zone-marks.ts';

/*
 * The zone the road draws (issue #475): the one under the hero's place in the world (src/assets/zone-areas.ts, the client's own chunks), not the zone the sim
 * keeps the hero in, which changes only once a trip is over. Nothing here knows of a zeppelin or a flight: they move the hero, and the scene follows.
 * When the zone under the hero changes, the new one comes in over the old: a border enters from the right of the road and goes by with it (at least
 * `BORDER_MIN_PX_S`, so a still group sees it through), the two zones dithered over a band `BAND_PX` wide; a jump of the place (a hearthstone, a ghost's
 * graveyard) dithers the whole scene over `FADE_MS` instead. Dithered, never transparent (render/pixel.ts `dither`).
 */

/** The band where the two zones mix, in scene px. */
export const BAND_PX = 150;
/** The border's least pace across the scene (px a second), when the group stands. */
export const BORDER_MIN_PX_S = 120;
/** A jump's dither, in ms. */
export const FADE_MS = 1000;
/** A place that moves farther than this between two frames jumped (yards). */
export const JUMP_YD = 200;
/** A new zone under the hero is drawn once it has held this long (ms): a walk along a border does not flicker from one to the other. */
export const HOLD_MS = 600;
/** The road scene not drawn for this long (the Town, the inn, the flight's map): the next one starts on the zone under the hero, with no blend. */
export const SNAP_MS = 250;

/** Where the hero is in the world: a continent and its yards. */
export interface WorldPlace {
  map: number;
  at: Pt;
}

/**
 * The hero's place in the world, in every state of the road: a zone change's route leg by leg (a walk along its line or its path, the wait at a dock, a ride
 * along the line between the docks, or half on each continent's dock when it crosses the sea), else the minimap's place on the hero's zone (`heroPlace`).
 * Null when nothing places the hero (a zone with no extent).
 */
export function heroWorld(g: Game): WorldPlace | null {
  const rn = routeNow(g);
  if (rn) {
    const a = placeOfName(g, rn.leg.from);
    const b = placeOfName(g, rn.leg.to);
    if (rn.leg.kind === 'walk') {
      const tw = tripWalk(g);
      if (tw && a) return { map: a.map, at: tw.at };
    }
    if (a && b) {
      if (rn.leg.kind === 'wait') return { map: a.map, at: a.at };
      if (a.map === b.map) return { map: a.map, at: [a.at[0] + (b.at[0] - a.at[0]) * rn.p, a.at[1] + (b.at[1] - a.at[1]) * rn.p] };
      return rn.p < 0.5 ? { map: a.map, at: a.at } : { map: b.map, at: b.at };
    }
  }
  const ext = g.zoneDef().extent;
  const place = heroPlace(g);
  return ext && place ? { map: ext.map, at: place.at } : null;
}

/** The road's zone between frames (a `ZoneView`'s). */
export interface SceneZoneView {
  /** The zone drawn (the new one while a blend plays); null before the first frame. */
  zone: string | null;
  /** The zone going out while a blend plays, else null. */
  from: string | null;
  /** The blend's start: the road (px) and the clock; a jump's dither rather than a border. */
  road0: number;
  t0: number;
  fade: boolean;
  /** A zone under the hero not drawn yet, and since when. */
  pending: string | null;
  since: number;
  /** The last frame drawn, and the hero's place then. */
  seen: number;
  place: WorldPlace | null;
}

export const newSceneZone = (): SceneZoneView => ({ zone: null, from: null, road0: 0, t0: 0, fade: false, pending: null, since: 0, seen: -Infinity, place: null });

/** What a frame draws: the zone, the one going out and the new one's share at a column of the scene (0 the old, 1 the new). */
export interface SceneMix {
  zone: string;
  from: string | null;
  share: (x: number) => number;
  /** The share is the same at every column (a jump's dither). */
  even: boolean;
}

const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

/**
 * The zone of this frame. `under`: the zone under the hero's place (null: the sea, a capital, nowhere: the last one stays), `place` that place, `home` the
 * sim's zone (the first frame's when nothing is under the hero), `road` the px walked, `now` the clock (ms).
 */
export function stepSceneZone(st: SceneZoneView, under: string | null, place: WorldPlace | null, home: string, road: number, now: number): SceneMix {
  const jumped = !!place && !!st.place && place.map === st.place.map && Math.hypot(place.at[0] - st.place.at[0], place.at[1] - st.place.at[1]) > JUMP_YD;
  const away = now - st.seen > SNAP_MS;
  st.seen = now;
  st.place = place;
  if (st.zone === null || away) {
    st.zone = under ?? st.zone ?? home;
    st.from = null;
    st.pending = null;
  } else if (under && under !== st.zone) {
    if (st.pending !== under) {
      st.pending = under;
      st.since = now;
    }
    if (jumped || now - st.since >= HOLD_MS) {
      st.from = st.zone;
      st.zone = under;
      st.road0 = road;
      st.t0 = now;
      st.fade = jumped;
      st.pending = null;
    }
  } else st.pending = null;
  const zone = st.zone;
  if (!st.from) return { zone, from: null, share: () => 1, even: true };
  if (st.fade) {
    const k = clamp01((now - st.t0) / FADE_MS);
    if (k >= 1) st.from = null;
    return { zone, from: st.from, share: () => k, even: true };
  }
  // The border's middle, from just past the right edge leftwards: as far as the road went, or the least pace.
  const gone = Math.max(Math.abs(road - st.road0), ((now - st.t0) / 1000) * BORDER_MIN_PX_S);
  const mid = W + BAND_PX / 2 - gone;
  if (mid < -BAND_PX / 2) st.from = null;
  return { zone, from: st.from, share: (x) => clamp01((x - (mid - BAND_PX / 2)) / BAND_PX), even: false };
}

/** The zone under the hero now, and the hero's place: what `stepSceneZone` takes. */
export function underHero(g: Game): { under: string | null; place: WorldPlace | null } {
  const place = heroWorld(g);
  return { under: place ? zoneAt(place.map, place.at[0], place.at[1]) : null, place };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A cell of the dither (px): its threshold, so that a share of k keeps the new zone on about k of the cells. */
const CELL = 2;
export const bayerAt = (i: number, j: number): number => (BAYER[(i % 4) + (j % 4) * 4] + 0.5) / 16;

let layer: [HTMLCanvasElement, Ctx2D] | null = null;

/**
 * The scene of a mix: `paint` draws a zone's scene (its water, its camera) on a context; the old zone is drawn on `g`, the new one on a layer of its own cut to
 * the dither's cells where its share is, then laid over.
 */
export function drawMixed(g: Ctx2D, mix: SceneMix, paint: (c: Ctx2D, zone: string) => void): void {
  if (!mix.from) return paint(g, mix.zone);
  paint(g, mix.from);
  if (!layer || layer[0].width !== W || layer[0].height !== H) layer = canvas(W, H);
  const [lc, l] = layer;
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.clearRect(0, 0, W, H);
  paint(l, mix.zone);
  l.save();
  l.globalCompositeOperation = 'destination-in';
  l.fillStyle = '#000';
  l.beginPath();
  // Whole columns where the new zone is all, the dither's cells where it is mixed, nothing where the old one is all.
  for (let i = 0; i * CELL < W; i++) {
    const k = mix.share(i * CELL + CELL / 2);
    if (k >= 1) l.rect(i * CELL, 0, CELL, H);
    else if (k > 0) for (let j = 0; j * CELL < H; j++) if (bayerAt(i, j) < k) l.rect(i * CELL, j * CELL, CELL, CELL);
  }
  l.fill();
  l.restore();
  g.drawImage(lc, 0, 0);
}

/** Whether a near piece (its anchor at scene x) is of the new zone: the dither's choice at its column, the piece's own hash for the row. */
export const nearOfNew = (mix: SceneMix, x: number, seed: number): boolean => bayerAt(Math.floor(x / CELL), seed & 3) < mix.share(x);

/** The zone the road draws now, for the scenes that draw no mix (the ghost's run, the fallen): the sim's zone before the first frame. */
export const sceneZoneOf = (st: SceneZoneView, g: Game): string => st.zone ?? g.zoneDef().id;

/** The near ground's pieces of a mix: each of the zone the dither gives its column (one zone's alone when nothing mixes). */
export function mixedNear(mix: SceneMix, road: number): ReturnType<typeof nearDrawables> {
  const now = nearDrawables(mix.zone, road);
  if (!mix.from) return now;
  const was = nearDrawables(mix.from, road);
  return [...was.filter((d) => !nearOfNew(mix, d.x, d.feet)), ...now.filter((d) => nearOfNew(mix, d.x, d.feet))];
}
