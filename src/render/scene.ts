import { sceneOf } from '../assets/index.ts';
import { floraOf, floraSheet, type FloraFloor, type FloraKind, type FloraPiece, type FloraRect, type FloraSetInfo, type FloraVariant } from '../assets/sheets.ts';
import type { LiquidKind, SceneProps, ZoneScene } from '../assets/types.ts';
import { fnv1a, Rng } from '../sim/rng.ts';
import type { Sprite } from './actor.ts';
import { bayerAt, canvas, DITHER_CELL, type Ctx2D } from './pixel.ts';
import { MONSTER_FRAMES, monsterSheetSprite, type MonsterPose } from './sheet.ts';
import { COAST_PX, coverAt, drawWater, intoWater, shoresAt, type Shore } from './water.ts';
import { BANDS, GZ, H, LW, onViewWidth, STAGE_W, W } from './stage.ts';
import { layerOffset } from './walk.ts';

/*
 * The zone scene behind the group, in layers that go by as the group walks (render/walk.ts gives
 * the road walked): the sky stays, the far layer and the props go by slower than the path, and
 * the ground in three bands, the verge, the path where everyone stands, the near ground. A zone's
 * scene (assets: made from the zone vignettes of the client, src/assets/client.json) is
 * painted once, with a seed from the zone id so each zone keeps its look; every layer but the sky
 * is LW wide and wraps around. What moves over it (clouds, birds, snow, embers, fog, fireflies) is
 * drawn every frame from the time and the road alone.
 */

/** Ground line of the zone scene, and the width of the layers that scroll (painted so that their ends meet): render/stage.ts. */
export { GZ, LW };
/** How far each layer goes by for a px walked on the path. */
const K = { clouds: 0.08, birds: 0.15, far: 0.25, props: 0.6 } as const;
/** The clouds drift on their own (px per real ms), and show through. */
const WIND = 0.004;
const CLOUD_ALPHA = 0.35;
const TAU = Math.PI * 2;

type Px = (col: string, x: number, y: number, w?: number, h?: number) => void;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** `a` moved toward `b` by `t`. */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

const snowOf = (sc: ZoneScene) => mix('#dfe8f0', sc.sky[1], 0.2);

/** Whole sine periods over a layer, about `period` px each (so the layer's ends meet). */
const periods = (period: number) => Math.max(1, Math.round(LW / (TAU * period)));

/* ---------- the sky ---------- */

/** A few stars in an open sky. */
function stars(px: Px, r: Rng, sc: ZoneScene): void {
  for (let i = 0; i < 30; i++) px(mix(sc.sky[1], '#ffffff', i % 4 ? 0.3 : 0.6), r.next() * W, r.next() * (GZ - 60));
}

/** Night skies have stars. */
/** What the vegetation keeps of its own brightness, and how much of the far layer's colour it takes on, tuned on the screenshots. */
const FLORA_DIM = 0.8;
const FLORA_HAZE = 0.2;
/** The verge's and the near ground's grass are dimmed less, so that they read nearer, and every layer takes the zone's tint (a mix of the scene's sky and leaf when flora.json has none). */
const FLORA_DIM_VERGE = 0.9;
const FLORA_DIM_NEAR = 0.96;
const FLORA_TINT = 0.18;
/** The verge layer's rows from GZ - VERGE_UP to the verge band's end (GZ + 8): its sprites' feet sit in GZ+1..GZ+7 and rise above GZ. */
const VERGE_UP = 32;
const STARRY: ReadonlySet<SceneProps> = new Set(['pines', 'dead', 'rocks', 'dunes', 'plains']);

/** Clouds: rounded puffs, the middle one the tallest, on a flat base; their tops catch the light, their bellies are in shade. */
function clouds(px: Px, r: Rng, sc: ZoneScene): void {
  const body = mix(sc.sky[1], '#ffffff', 0.28);
  const lit = mix(sc.sky[1], '#ffffff', 0.5);
  const belly = mix(sc.sky[1], sc.sky[0], 0.35);
  for (let i = 0; i < 6; i++) {
    const cx = ((i + r.next() * 0.6) / 6) * LW;
    // Over the sky's top 40 % to 60 % (rows 18 to GZ - 66): the band grows with the ground line.
    const base = 18 + r.int(GZ - 84);
    const n = 3 + r.int(3);
    const step = 6 + r.int(3);
    for (let k = 0; k < n; k++) {
      // Taller toward the middle.
      const mid = 1 - Math.abs((k + 0.5) / n - 0.5) * 2;
      const rad = 3 + Math.round(mid * 3) + r.int(2);
      const x0 = cx + (k - (n - 1) / 2) * step;
      for (let dy = 0; dy <= rad; dy++) {
        const hw = Math.round(Math.sqrt(rad * rad - dy * dy) * 1.3);
        px(dy >= rad - 1 ? lit : body, x0 - hw, base - dy, hw * 2, 1);
      }
    }
    // The flat underside.
    const half = ((n - 1) / 2) * step + 3;
    px(belly, cx - half, base + 1, half * 2, 1);
  }
}

/* ---------- far layers ---------- */

/** Depth in a forest: speckles all over the sky. */
function canopy(px: Px, r: Rng, sc: ZoneScene, n: number): void {
  const dark = mix(sc.sky[0], '#000000', 0.25);
  for (let i = 0; i < n; i++) px(r.chance(0.5) ? sc.far : dark, r.next() * LW, r.next() * GZ, 2, 1);
}

/** Rolling hills down to the ground line, `base` their mean height. */
function hills(px: Px, r: Rng, col: string, base: number, amp: number, period: number): void {
  const a = r.next() * TAU;
  const b = r.next() * TAU;
  const n = periods(period);
  for (let x = 0; x < LW; x++) {
    const y = base + Math.sin((x * TAU * n) / LW + a) * amp + Math.sin((x * TAU * 3 * n) / LW + b) * (amp / 3);
    px(col, x, y, 1, GZ - y);
  }
}

/** A jagged mountain ridge, snow on its peaks when it snows, and a row of small pines in front. */
function ridge(px: Px, r: Rng, sc: ZoneScene): void {
  let y = GZ - 60 + r.int(20);
  let dy = 0;
  const ys: number[] = [];
  for (let x = 0; x < LW; x++) {
    if (x % 6 === 0) dy = r.range(0.3, 1.7) * (y < GZ - 72 ? 1 : y > GZ - 28 ? -1 : r.chance(0.5) ? 1 : -1);
    y += dy;
    ys.push(y);
  }
  // Bent back so that its two ends meet.
  const drift = ys[LW - 1] + dy - ys[0];
  const cap = snowOf(sc);
  ys.forEach((v, x) => {
    const yy = v - (drift * x) / LW;
    px(sc.far, x, yy, 1, GZ - yy);
    if (sc.decor === 'snow' && yy < GZ - 46) px(mix(sc.far, cap, 0.45), x, yy, 1, 2);
  });
  const near = mix(sc.far, sc.leaf[0], 0.5);
  for (let x = 0; x < LW - 6; x += 7 + r.int(5)) pine(px, x, GZ, 12 + r.int(12), [near, near, near, near], near);
}

/** Mesas: a ragged flat top, steep sides spreading into scree, broken ledges, the lit rim facing left. */
function mesas(px: Px, r: Rng, sc: ZoneScene): void {
  const body = mix(sc.far, sc.leaf[1], 0.35);
  const rim = mix(body, sc.sky[1], 0.45);
  const ledge = mix(body, '#000000', 0.25);
  const start = -r.int(40);
  for (let x = start; x < start + LW - 40; ) {
    const w = 50 + r.int(70);
    const top = GZ - 60 + r.int(26);
    const side = 10 + r.int(8);
    let bump = 0;
    for (let i = 0; i < w; i++) {
      if (i % 3 === 0) bump = r.int(2);
      const edge = Math.min(i, w - 1 - i);
      const y = top + bump + (edge < side ? Math.round((side - edge) ** 1.35) : 0);
      px(body, x + i, y, 1, GZ - y);
      if (edge >= side || i < w / 2) px(rim, x + i, y);
    }
    for (let k = top + 8; k < GZ - 6; k += 8 + r.int(5)) {
      const from = side + r.int(w / 3);
      px(ledge, x + from, k, 8 + r.int(w / 3), 1);
    }
    x += w + r.int(30) - 10;
  }
}

/** Two rows of smooth dunes, their crests catching the light. */
function dunes(px: Px, r: Rng, sc: ZoneScene): void {
  hills(px, r, sc.far, GZ - 32, 9, 40);
  const front = mix(sc.far, sc.ground[2], 0.5);
  const crest = mix(front, sc.sky[1], 0.35);
  const a = r.next() * TAU;
  const n = periods(28);
  for (let x = 0; x < LW; x++) {
    const y = GZ - 16 + Math.sin((x * TAU * n) / LW + a) * 6;
    px(front, x, y, 1, GZ - y);
    px(crest, x, y);
  }
}

/** A wall of jungle: big leafy speckles, thicker toward the ground. */
function jungle(px: Px, r: Rng, sc: ZoneScene): void {
  const mid = mix(sc.far, sc.leaf[0], 0.5);
  for (let i = 0; i < 2200; i++) px(r.chance(0.5) ? sc.far : mid, r.next() * LW, 30 + Math.sqrt(r.next()) * (GZ - 30), 2, 2);
}

const FAR: Record<SceneProps, (px: Px, r: Rng, sc: ZoneScene) => void> = {
  trees: (px, r, sc) => canopy(px, r, sc, 1000),
  pines: ridge,
  dead: (px, r, sc) => hills(px, r, sc.far, GZ - 24, 6, 30),
  palms: jungle,
  rocks: mesas,
  dunes,
  plains: (px, r, sc) => {
    hills(px, r, sc.far, GZ - 26, 6, 34);
    hills(px, r, mix(sc.far, sc.ground[2], 0.5), GZ - 14, 4, 22);
  },
};

/* ---------- props ---------- */

/* The vegetation is the client's (flora below); the far ridge keeps its small painted pines. */

/** A pine standing at (x, base), `h` high: tiers lit from the left, snow on them when `cap` is given. */
function pine(px: Px, x: number, base: number, h: number, leaf: ZoneScene['leaf'], trunk: string, cap?: string): void {
  px(trunk, x - 1, base - 3, 2, 3);
  for (let y = 0; y < h; y++) {
    const tier = y % 7;
    const w = Math.round(1 + y * 0.28 + tier * 0.5);
    const yy = base - 3 - h + y;
    px(leaf[2], x - w, yy, w, 1);
    px(leaf[0], x, yy, w, 1);
    px(leaf[1], x - 1, yy, 2, 1);
    if (tier === 6) px(leaf[3], x - w, yy, 2, 1);
    // Snow lies on the tips of the tiers, on the lit side.
    if (cap && tier >= 5) px(cap, x - w, yy, Math.min(w, tier - 3), 1);
  }
  if (cap) px(cap, x - 1, base - 3 - h, 2, 1);
}

/**
 * The zone's vegetation, the client's own doodads (src/assets/sheets/flora/<set>.png, tools/bake-models/flora.json): each piece in
 * several angles and sizes, each a variant of its set's atlas. Three layers hold it, the first two behind the party: the props
 * (a back row of trees, bushes and rocks clumped at their feet and in small groups, hazed toward the far layer), the verge's
 * grass (feet in the verge rows, the road's edge) and the near ground's (feet below the path, sorted among the bodies), grass in clumps that thin away from the
 * road. A piece is mirrored at random, and drawn again at the other end when it crosses a layer's edge.
 */
interface Flora {
  img: CanvasImageSource;
  set: FloraSetInfo;
  r: Rng;
  b: Ctx2D;
  /** The layer's top, in scene rows (the layer's row of a scene row y is y - top). */
  top: number;
}

/** A variant of an atlas with its origin at x and its top at row y, mirrored or not. */
function blit(b: Ctx2D, img: CanvasImageSource, v: FloraVariant, x: number, y: number, mirror: boolean): void {
  b.save();
  b.translate(x, 0);
  if (mirror) b.scale(-1, 1);
  b.drawImage(img, v.x, v.y, v.w, v.h, -Math.round(v.ax), y, v.w, v.h);
  b.restore();
}

/** A variant standing with its ground line on scene row `feet`, its origin at x. */
function put(f: Flora, v: FloraVariant, x: number, feet: number, mirror: boolean): void {
  const at = Math.round(x);
  const y = feet - f.top - v.ground;
  const left = at - (mirror ? v.w - v.ax : v.ax);
  const draw = (dx: number): void => blit(f.b, f.img, v, at + dx, y, mirror);
  draw(0);
  // Drawn again at the other end of the layer when it crosses an edge.
  if (left < 0) draw(LW);
  else if (left + v.w > LW) draw(-LW);
}

/** A piece among `pieces` by weight, then one of its variants by weight. */
function pickVariant(r: Rng, pieces: readonly FloraPiece[]): FloraVariant {
  const by = <T extends { weight: number }>(list: readonly T[]): T => {
    let q = r.next() * list.reduce((n, p) => n + p.weight, 0);
    for (const p of list) if ((q -= p.weight) < 0) return p;
    return list[list.length - 1];
  };
  return by(by(pieces).variants);
}

/** Lays the tint over what is drawn (colour kept: a fill over the pictures only), after dimming it and, for the props, hazing it toward the far layer. */
function finish(b: Ctx2D, w: number, h: number, sc: ZoneScene, set: FloraSetInfo, dim: number, haze = 0): void {
  b.globalCompositeOperation = 'source-atop';
  const fill = (col: string, alpha: number): void => {
    if (alpha <= 0) return;
    b.globalAlpha = alpha;
    b.fillStyle = col;
    b.fillRect(0, 0, w, h);
  };
  fill('#000000', 1 - dim);
  fill(sc.far, haze);
  fill(set.tint ?? mix(sc.sky[1], sc.leaf[2], 0.5), set.tintAmount ?? FLORA_TINT);
  b.globalCompositeOperation = 'source-over';
  b.globalAlpha = 1;
}

const piecesOf = (set: FloraSetInfo, kind: FloraKind): FloraPiece[] => set.pieces.filter((p) => p.kind === kind);

/* ---------- the landmark ---------- */

/** How much of its own brightness an instance's landmark keeps, and how far it is hazed toward the far layer's colour: it stands beyond the trees. */
const LANDMARK_DIM = 0.85;
const LANDMARK_HAZE = 0.25;
/**
 * The far layer's column a landmark's middle stands on: whole in view at the narrowest view (STAGE_W) for every stretch of an
 * instance the arena shows (each pack's road is in [0, LW), and the far layer goes by `K.far` of it, so its left edge in view is
 * anywhere in [0, LW · K.far)). From one pack to the next it stands up to that far left or right.
 */
export const LANDMARK_MID = Math.round(LW * K.far + (STAGE_W - LW * K.far) / 2);

/** The landmark's picture: its `far` piece's one variant, and the layer's column of its left edge. None for a set without one. */
export function landmarkOf(set: FloraSetInfo): { v: FloraVariant; left: number } | null {
  const v = piecesOf(set, 'far')[0]?.variants[0];
  return v ? { v, left: Math.round(LANDMARK_MID - v.w / 2) } : null;
}

/**
 * An outdoor instance's landmark (Zul'Gurub's ziggurat, the Scarlet Monastery's cathedral, Ahn'Qiraj's dome: a WMO of the client,
 * `far` in flora.json) on the far layer, over its painted hills and behind the trees: its foot on the ground line, darkened and
 * hazed toward the far layer's colour, with the set's tint. Drawn once, never repeated round the layer.
 */
function landmark(b: Ctx2D, sc: ZoneScene, set: FloraSetInfo, img: HTMLImageElement): void {
  const at = landmarkOf(set);
  if (!at) return;
  const [c, lb] = canvas(LW, GZ);
  blit(lb, img, at.v, at.left + at.v.ax, GZ - 1 - at.v.ground, false);
  finish(lb, LW, GZ, sc, set, LANDMARK_DIM, LANDMARK_HAZE);
  b.drawImage(c, 0, 0);
}

/** The props layer: the back row of trees, a gap [min, max] apart and the more for a big one, then bushes and rocks by the trees' feet and in small groups. */
function propsLayer(b: Ctx2D, r: Rng, sc: ZoneScene, set: FloraSetInfo, img: HTMLImageElement, record?: PropPiece[]): void {
  const f: Flora = { img, set, r, b, top: 0 };
  const putAt = (v: FloraVariant, x: number, feet: number, mirror: boolean): void => {
    put(f, v, x, feet, mirror);
    record?.push({ v, x, feet, mirror });
  };
  const trees = piecesOf(set, 'tree');
  const placed: Array<{ x: number; w: number }> = [];
  if (trees.length) {
    const tall = Math.max(...trees.flatMap((p) => p.variants.map((v) => v.h)));
    for (let x = r.int(set.trees[1]); x < LW; ) {
      const v = pickVariant(r, trees);
      putAt(v, x, GZ - 1, r.chance(0.5));
      placed.push({ x, w: v.w });
      x += (set.trees[0] + r.int(set.trees[1] - set.trees[0] + 1)) * (0.8 + (0.4 * v.h) / tall);
    }
  }
  let group = r.next() * LW;
  for (const [kind, n] of [['bush', set.bushes], ['rock', set.rocks]] as const) {
    const pieces = piecesOf(set, kind);
    if (!pieces.length) continue;
    for (let i = 0; i < n; i++) {
      const q = r.next();
      let x: number;
      if (placed.length && q < 0.5) {
        // By a tree's foot, on either side.
        const t = r.pick(placed);
        x = t.x + (r.chance(0.5) ? -1 : 1) * (t.w * 0.15 + r.next() * t.w * 0.35);
      } else {
        // In a small group: most follow the last, the others open a new one.
        if (q > 0.8) group = r.next() * LW;
        x = group + r.range(-14, 14);
      }
      putAt(pickVariant(r, pieces), x, GZ - 1 - r.int(3), r.chance(0.5));
    }
  }
  finish(b, LW, GZ, sc, set, FLORA_DIM, FLORA_HAZE);
}

/** A piece the props layer placed: its variant, its origin's x on the layer, its ground row and whether it is mirrored. */
interface PropPiece {
  v: FloraVariant;
  x: number;
  feet: number;
  mirror: boolean;
}

/** A thumbnail's pixel shows when what it averages is at least this opaque (0-255), as the map's dock icons are made (ui/dock-icon.ts). */
const SOLID = 100;
const shrinks = new WeakMap<CanvasImageSource, Map<string, { img: HTMLCanvasElement; v: unknown }>>();

/**
 * A variant of the atlas averaged down to `scale` (cached): each pixel the alpha-weighted mean of the atlas's pixels it covers, shown (opaque) when they are at
 * least `SOLID` opaque, so that a far tree is the client's tree, smaller, never a drawn one.
 */
export function shrunk<T extends Pick<FloraVariant, 'x' | 'y' | 'w' | 'h' | 'ax' | 'ground'>>(img: CanvasImageSource, v: T, scale: number): { img: HTMLCanvasElement; v: T } {
  const byImg = shrinks.get(img) ?? shrinks.set(img, new Map()).get(img)!;
  const key = `${v.x},${v.y},${v.w},${v.h},${scale}`;
  const hit = byImg.get(key);
  if (hit) return hit as { img: HTMLCanvasElement; v: T };
  const [, sb] = canvas(v.w, v.h);
  sb.drawImage(img, v.x, v.y, v.w, v.h, 0, 0, v.w, v.h);
  const src = sb.getImageData(0, 0, v.w, v.h).data;
  const w = Math.max(1, Math.round(v.w * scale));
  const h = Math.max(1, Math.round(v.h * scale));
  const [c, b] = canvas(w, h);
  const out = b.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor((x * v.w) / w), Math.max(Math.floor((x * v.w) / w) + 1, Math.floor(((x + 1) * v.w) / w))];
      const [y0, y1] = [Math.floor((y * v.h) / h), Math.max(Math.floor((y * v.h) / h) + 1, Math.floor(((y + 1) * v.h) / h))];
      let a = 0;
      const sum = [0, 0, 0];
      for (let j = y0; j < y1; j++)
        for (let i = x0; i < x1; i++) {
          const o = (j * v.w + i) * 4;
          a += src[o + 3];
          for (let k = 0; k < 3; k++) sum[k] += src[o + k] * src[o + 3];
        }
      const n = (x1 - x0) * (y1 - y0);
      if (a / n < SOLID) continue;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) out.data[o + k] = sum[k] / a;
      out.data[o + 3] = 255;
    }
  b.putImageData(out, 0, 0);
  const r = { img: c, v: { ...v, x: 0, y: 0, w, h, ax: Math.round(v.ax * scale), ground: Math.round(v.ground * scale) } };
  byImg.set(key, r);
  return r;
}

/** A piece of the near grass: a variant of the set's atlas with its origin at layer x and its ground line on scene row `feet`. */
export interface NearPiece {
  v: FloraVariant;
  x: number;
  feet: number;
  mirror: boolean;
}

/**
 * `set.grass` tufts in clumps (centres uneven along x, 2 to 7 tufts around each, x jittered up to 20 px) with their feet on scene
 * rows [y0, y1], denser at `y0`, the road's edge, and thinning away from it; now and then a small bush or rock among them.
 * Lower tufts last.
 */
function grassTufts(r: Rng, set: FloraSetInfo, y0: number, y1: number): NearPiece[] {
  const grass = piecesOf(set, 'grass');
  if (!grass.length || !set.grass) return [];
  const smalls = [...piecesOf(set, 'bush'), ...piecesOf(set, 'rock')].map((p) => ({ ...p, variants: p.variants.filter((v) => v.h <= 24) })).filter((p) => p.variants.length);
  const clumps = Math.max(1, Math.round(set.grass / 4.5));
  const tufts: NearPiece[] = [];
  let cx = r.next() * (LW / clumps);
  for (let c = 0; c < clumps; c++) {
    const base = r.next() ** 2;
    const n = 2 + r.int(6);
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, Math.min(1, base + r.range(-0.12, 0.12)));
      const v = smalls.length && r.chance(0.12) ? pickVariant(r, smalls) : pickVariant(r, grass);
      tufts.push({ v, x: Math.round(cx + (r.next() - r.next()) * 20), feet: y0 + Math.round(t * (y1 - y0)), mirror: r.chance(0.5) });
    }
    cx += (LW / clumps) * r.range(0.3, 1.7);
  }
  return tufts.sort((p, q) => p.feet - q.feet);
}

/** The row a `fore` prop's top stays under: below every fighter's and walker's feet (GZ + 22 at the lowest), so that it never hides a body. */
const FORE_TOP = GZ + 23;
/** How much lower it may stand. */
const FORE_DROP = 14;

/** The set's `fore` props along the near layer, spread out, now and then two together (a cart and its barrels). */
function foreProps(r: Rng, set: FloraSetInfo): NearPiece[] {
  const pieces = piecesOf(set, 'fore');
  if (!pieces.length || !set.fore) return [];
  const out: NearPiece[] = [];
  const gap = LW / set.fore;
  for (let i = 0; i < set.fore; i++) {
    const x = (i + r.range(0.1, 0.9)) * gap;
    const n = r.chance(0.35) ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const v = pickVariant(r, pieces);
      out.push({ v, x: Math.round(x + k * (v.w * 0.6 + 4)), feet: FORE_TOP + v.ground + r.int(FORE_DROP), mirror: r.chance(0.5) });
    }
  }
  return out;
}

/** The near layer's pieces: the grass and small things, and the set's `fore` props. Lower ones last. */
const nearPieces = (seed: number, set: FloraSetInfo): NearPiece[] =>
  [...grassTufts(new Rng(seed ^ Math.imul(7, 0x9e3779b1)), set, GZ + 26, H - 2), ...foreProps(new Rng(seed ^ Math.imul(8, 0x9e3779b1)), set)].sort((p, q) => p.feet - q.feet);

/** The verge's grass layer: the tufts of the road's edge, painted (their feet are above every body's: the party's, the foes', the totems' stand from GZ + 8 down). */
function vergeLayer(b: Ctx2D, r: Rng, sc: ZoneScene, set: FloraSetInfo, img: HTMLImageElement): void {
  const f: Flora = { img, set, r, b, top: GZ - VERGE_UP };
  for (const t of grassTufts(r, set, GZ + 1, GZ + 7)) put(f, t.v, t.x, t.feet, t.mirror);
  finish(b, LW, VERGE_UP + 8, sc, set, FLORA_DIM_VERGE);
}

/** The set's atlas dimmed and tinted once, for the near grass that is drawn piece by piece among the bodies. */
function nearAtlas(sc: ZoneScene, set: FloraSetInfo, img: HTMLImageElement): HTMLCanvasElement {
  const [c, b] = canvas(img.width, img.height);
  b.drawImage(img, 0, 0);
  finish(b, img.width, img.height, sc, set, FLORA_DIM_NEAR);
  return c;
}

/* ---------- ground ---------- */

/** The ground, its path, and what lies on it, each thing inside one band. */
function ground(px: Px, r: Rng, sc: ZoneScene): void {
  px(sc.ground[0], 0, GZ, LW, H - GZ);
  for (let y = GZ; y < H; y++) {
    for (let x = 0; x < LW; x++) {
      const q = r.next();
      if (q < 0.1) px(sc.ground[1], x, y);
      else if (q < 0.16) px(sc.ground[2], x, y);
    }
  }
  for (let y = GZ + 8; y < GZ + 22; y++) {
    for (let x = 0; x < LW; x++) if (r.next() < 0.7) px(r.next() < 0.5 ? sc.path[0] : sc.path[1], x, y);
  }
  // Off the path, `h` rows tall: its bottom row, on the verge (above the path) or on the near ground (below it).
  const off = (h = 1) => (r.chance(0.25) ? GZ + h - 1 + r.int(9 - h) : GZ + 23 + h + r.int(H - GZ - 24 - h));
  if (sc.props === 'plains') {
    for (let i = 0; i < 140; i++) {
      const col = r.pick([sc.leaf[2], sc.leaf[3], sc.ground[1]]);
      px(col, r.next() * LW, off(3) - 2, 1, 3);
    }
  }
  if (sc.props === 'rocks' || sc.props === 'dunes') for (let i = 0; i < 80; i++) px(r.pick(sc.leaf.slice(1, 3)), r.next() * LW, off(), 1 + r.int(2), 1);
  if (sc.props === 'dunes') for (let i = 0; i < 60; i++) px(sc.ground[1], r.next() * LW, off(), 6 + r.int(7), 1);
  if (sc.decor === 'snow') {
    const snow = mix(sc.ground[1], '#ffffff', 0.4);
    for (let i = 0; i < 320; i++) px(snow, r.next() * LW, GZ + r.int(H - GZ), 2, 1);
  }
  if (sc.decor === 'embers') {
    // Glowing cracks, kept inside their band.
    for (let i = 0; i < 18; i++) {
      let x = r.next() * LW;
      let y = off();
      const [lo, hi] = y < GZ + 8 ? [GZ, GZ + 7] : [GZ + 24, H - 1];
      for (let s = 0; s < 6 + r.int(7); s++) {
        px(s % 2 ? '#ff6a2a' : '#7a2410', x, y);
        x += 1;
        y = Math.max(lo, Math.min(hi, y + r.int(3) - 1));
      }
    }
  }
  if (sc.dots) for (let i = 0; i < 100; i++) px(r.pick(sc.dots), r.next() * LW, GZ + 24 + r.next() * (H - GZ - 26));
}

/* ---------- indoors ---------- */

/** How far an indoor wall and floor are dimmed, so that the bodies and the props read against them. */
const WALL_DIM = 0.3;
const FLOOR_DIM = 0.15;
/** The rows of the ceiling's shadow, and of the shadow at the wall's foot and on the floor beside it. */
const CEILING_ROWS = 30;
const FOOT_ROWS = 7;
const FLOOR_SHADE_ROWS = 14;

/** A scene whose haze and tint are the wall's mean colour, for the instance's pieces to sit in the room. */
function indoorPalette(sc: ZoneScene, img: HTMLImageElement, wall: FloraRect): ZoneScene {
  const [, b] = canvas(wall.w, wall.h);
  b.drawImage(img, wall.x, wall.y, wall.w, wall.h, 0, 0, wall.w, wall.h);
  const px = b.getImageData(0, 0, wall.w, wall.h).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += px[i + c];
  const mean = `#${sum.map((v) => Math.round(v / (wall.w * wall.h)).toString(16).padStart(2, '0')).join('')}`;
  return { ...sc, far: mean, sky: [mean, mean], leaf: [mean, mean, mean, mean] };
}

/** A tile of the atlas repeated over `w` × `h`. */
function tiled(b: Ctx2D, img: HTMLImageElement, t: FloraRect, w: number, h: number): void {
  for (let y = 0; y < h; y += t.h) for (let x = 0; x < w; x += t.w) b.drawImage(img, t.x, t.y, t.w, t.h, x, y, t.w, t.h);
}

/** A band of black from `alpha` at row `y0` to nothing `rows` further (`rows` is negative going up). */
function shadeBand(b: Ctx2D, w: number, y0: number, rows: number, alpha: number): void {
  const n = Math.abs(rows);
  b.fillStyle = '#000000';
  for (let i = 0; i < n; i++) {
    b.globalAlpha = alpha * (1 - i / n);
    b.fillRect(0, y0 + Math.sign(rows) * i, w, 1);
  }
  b.globalAlpha = 1;
}

/** The room's light over its wall or its floor: the set's tint, when the config gives one (a lava cave's glow). */
function roomLight(b: Ctx2D, set: FloraSetInfo, w: number, h: number): void {
  if (!set.tint) return;
  b.globalAlpha = set.tintAmount ?? FLORA_TINT;
  b.fillStyle = set.tint;
  b.fillRect(0, 0, w, h);
  b.globalAlpha = 1;
}

/** The back wall: its tile repeated, dimmed, dark under the ceiling and at its foot. */
function paintWall(b: Ctx2D, img: HTMLImageElement, set: FloraSetInfo, wall: FloraRect): void {
  tiled(b, img, wall, W, GZ);
  roomLight(b, set, W, GZ);
  b.fillStyle = `rgba(0,0,0,${WALL_DIM})`;
  b.fillRect(0, 0, W, GZ);
  shadeBand(b, W, 0, CEILING_ROWS, 0.75);
  shadeBand(b, W, GZ - 1, -FOOT_ROWS, 0.5);
}

/**
 * The floor: the road's own painter (`ground`: its speckles, its worn path, what lies scattered on it) in the colours of the
 * instance's floor texture, so that a room's ground is the adventure's; the room's light over it, and dark at the wall's foot.
 */
function paintFloor(b: Ctx2D, px: Px, r: Rng, sc: ZoneScene, set: FloraSetInfo, floor: FloraFloor): void {
  const h = H - GZ;
  ground(px, r, { sky: sc.sky, far: sc.far, trunk: sc.trunk, props: 'rocks', leaf: floor.bits, ground: floor.ground, path: floor.path });
  roomLight(b, set, LW, h);
  b.fillStyle = `rgba(0,0,0,${FLOOR_DIM})`;
  b.fillRect(0, 0, LW, h);
  shadeBand(b, LW, 0, FLOOR_SHADE_ROWS, 0.6);
}

/* ---------- painting ---------- */

export interface SceneLayers {
  /** The sky's gradient and its stars (W wide, it stays). */
  sky: HTMLCanvasElement;
  /** The rest LW wide, wrapping. */
  clouds: HTMLCanvasElement;
  far: HTMLCanvasElement;
  props: HTMLCanvasElement;
  /** The grass at the road's edge (transparent, LW wide, rows GZ - VERGE_UP to GZ + 8, drawn after the ground and before the party), and the near ground's: pieces to draw among the bodies by their feet (`nearDrawables`), from their atlas dimmed and tinted. */
  verge: HTMLCanvasElement;
  near: readonly NearPiece[];
  nearAtlas: HTMLCanvasElement;
  /** From the ground line down. */
  ground: HTMLCanvasElement;
}

/** Paints on a canvas `w` wide whose ends meet: what crosses its right edge goes on at its left. `dy`: its top's y in the scene. */
function painter(b: Ctx2D, w: number, dy = 0): Px {
  return (col, x, y, ww = 1, h = 1) => {
    b.fillStyle = col;
    const xx = (((x | 0) % w) + w) % w;
    b.fillRect(xx, (y | 0) - dy, ww, h);
    if (xx + ww > w) b.fillRect(xx - w, (y | 0) - dy, ww, h);
  };
}

/** The props layer's number among a scene's layers: its seed's (the coast seen from the water places the same pieces, `coastOf`). */
const PROPS_LAYER = 4;

/** A zone scene with the zone's vegetation, layer by layer, each with a seed of its own. */
export function paintScene(sc: ZoneScene, seed: number, set: FloraSetInfo): SceneLayers {
  const img = floraSheet(set.name);
  const layer = (n: number, h: number, paint: (px: Px, r: Rng, b: Ctx2D) => void, w = LW, dy = 0): HTMLCanvasElement => {
    const [c, b] = canvas(w, h);
    paint(painter(b, w, dy), new Rng(seed ^ Math.imul(n, 0x9e3779b1)), b);
    return c;
  };
  // Indoors: the client's wall in place of the sky, nothing between it and the props, and the road's ground in the floor's colours.
  if (set.wall && set.floor) {
    const indoor = indoorPalette(sc, img, set.wall);
    const empty = (): void => undefined;
    return {
      sky: layer(1, GZ, (_, __, b) => paintWall(b, img, set, set.wall!), W),
      clouds: layer(2, 1, empty, 1),
      far: layer(3, 1, empty, 1),
      props: layer(4, GZ, (_, r, b) => propsLayer(b, r, indoor, set, img)),
      verge: layer(6, VERGE_UP + 8, (_, r, b) => vergeLayer(b, r, indoor, set, img)),
      near: nearPieces(seed, set),
      nearAtlas: nearAtlas(indoor, set, img),
      ground: layer(5, H - GZ, (px, r, b) => paintFloor(b, px, r, sc, set, set.floor!), LW, GZ),
    };
  }
  return {
    sky: layer(1, GZ, (px, r) => {
      for (let y = 0; y < GZ; y += 4) px(mix(sc.sky[0], sc.sky[1], y / GZ), 0, y, W, 4);
      if (STARRY.has(sc.props)) stars(px, r, sc);
    }, W),
    clouds: layer(2, GZ, (px, r) => clouds(px, r, sc)),
    far: layer(3, GZ, (px, r, b) => {
      FAR[sc.props](px, r, sc);
      landmark(b, sc, set, img);
    }),
    props: layer(PROPS_LAYER, GZ, (_, r, b) => propsLayer(b, r, sc, set, img)),
    verge: layer(6, VERGE_UP + 8, (_, r, b) => vergeLayer(b, r, sc, set, img)),
    near: nearPieces(seed, set),
    nearAtlas: nearAtlas(sc, set, img),
    ground: layer(5, H - GZ, (px, r) => ground(px, r, sc), LW, GZ),
  };
}

/** Rows [sy, sy + h) of a wrapping layer, gone by `off` px to the left, onto the scene's rows from `dy`. */
function strip(g: Ctx2D, c: HTMLCanvasElement, off: number, sy: number, dy: number, h: number): void {
  const x = layerOffset(off, 1, c.width);
  const w1 = Math.min(W, c.width - x);
  g.drawImage(c, x, sy, w1, h, 0, dy, w1, h);
  if (w1 < W) g.drawImage(c, 0, sy, W - w1, h, w1, dy, W - w1, h);
}

/* ---------- what moves ---------- */

let bank: HTMLCanvasElement | null = null;
onViewWidth(() => {
  bank = null;
  painted.clear();
});

/** A soft bank of fog as wide as the scene, its two ends meeting: thick in its middle rows, in 4 px blocks. */
function fogBank(): HTMLCanvasElement {
  if (bank) return bank;
  const [c, b] = canvas(W, 12);
  b.fillStyle = '#b8c4cc';
  const rows = [0.25, 0.5, 0.8, 1, 0.8, 0.5];
  for (let x = 0; x < W; x += 4) {
    const a = 0.08 + 0.07 * Math.sin((x / W) * TAU * 3) + 0.03 * Math.sin((x / W) * TAU * 7);
    rows.forEach((k, j) => {
      b.globalAlpha = Math.max(0, a * k);
      b.fillRect(x, j * 2, 4, 2);
    });
  }
  return (bank = c);
}

const wrap = (x: number, w = W) => ((x % w) + w) % w;

/** Snow, embers, fog or fireflies over the scene, from the time and the road alone (no randomness). */
export function drawDecor(g: Ctx2D, sc: ZoneScene, now: number, road = 0): void {
  switch (sc.decor) {
    case 'snow':
      g.fillStyle = '#e8eef6';
      for (let i = 0, n = Math.round((48 * W) / 320); i < n; i++) {
        const y = ((i * 37 + now * (0.012 + (i % 5) * 0.003)) % (H + 10)) - 5;
        const x = wrap(i * 71 + Math.sin(now / 900 + i) * 6 + now * 0.004 - road * 0.9);
        g.globalAlpha = i % 3 ? 0.55 : 0.9;
        g.fillRect(x | 0, y | 0, 1, 1);
      }
      break;
    case 'embers':
      for (let i = 0, n = Math.round((26 * W) / 320); i < n; i++) {
        const q = ((i * 53 + now * (0.01 + (i % 4) * 0.004)) % 130) / 130;
        const x = wrap(i * 89 + 4 + Math.sin(now / 600 + i * 1.7) * 4 - road);
        g.globalAlpha = 1 - q;
        g.fillStyle = i % 3 ? '#ff7a2a' : '#ffd36b';
        g.fillRect(x | 0, (GZ + 30 - q * 130) | 0, 1, 1);
      }
      break;
    case 'fog':
      // Three banks drifting at their own pace, the lowest one the thickest (and the nearest).
      for (let k = 0; k < 3; k++) {
        const x = -wrap(now * (0.006 + k * 0.003) + k * 97 + road * (0.4 + k * 0.2));
        g.globalAlpha = 0.5 + k * 0.25;
        g.drawImage(fogBank(), x | 0, GZ - 40 + k * 15);
        g.drawImage(fogBank(), (x | 0) + W, GZ - 40 + k * 15);
      }
      break;
    case 'fireflies':
      for (let i = 0, n = Math.round((14 * W) / 320); i < n; i++) {
        const blink = Math.sin(now / 380 + i * 2.3);
        if (blink < 0.2) continue;
        const x = wrap(i * 67 + 20 * Math.sin(now / 2300 + i) - road * 0.7) | 0;
        const y = (GZ - 54 + ((i * 29) % 60) + 6 * Math.sin(now / 1500 + i * 1.3)) | 0;
        const a = Math.min(1, (blink - 0.2) * 2);
        g.fillStyle = '#e8ff8a';
        g.globalAlpha = a * 0.3;
        g.fillRect(x - 1, y - 1, 3, 3);
        g.globalAlpha = a;
        g.fillRect(x, y, 1, 1);
      }
      break;
  }
  g.globalAlpha = 1;
}

/** A flock crosses the sky every FLOCK_MS (real time); bats over the dead woods. */
const FLOCK_MS = 31000;
let flight = { n: -1, road: 0 };

/** A flyer far off: a creature's baked sheet, the row where it beats its wings, their pace (ms a frame), its speed (px a ms). */
interface Flyer { display: number; pose: MonsterPose; flap: number; speed: number }
/** The Strigid Owl, whose pale feathers read over every sky, and the Greater Kraul Bat (its wings spread in the attack's row). */
export const BIRD: Flyer = { display: 10832, pose: 'walk', flap: 170, speed: 0.028 };
export const BAT: Flyer = { display: 1954, pose: 'attack', flap: 90, speed: 0.032 };
/** How many of a sheet's pixels, each way, make one of a flyer's, and the gap between two flyers (px). */
const FLYER_CELL = 3;
const FLYER_GAP = 20;
/** How much of the haze (the sky's lower colour, lightened) a flyer takes on, for the distance. */
const FLYER_HAZE = 0.35;
/** The flyers' small frames, by display, frame, side and sky: kept, as the scenes let go of the sheets they don't wear. */
const flyers = new Map<string, Sprite>();

/** A frame shrunk by whole cells: a cell is the mean of its opaque pixels, or nothing when fewer than two in five are; `haze` of it `air`. */
export function shrink(src: Uint8ClampedArray, w: number, h: number, cell: number, air: readonly [number, number, number], haze: number): { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number } {
  const ow = Math.ceil(w / cell);
  const oh = Math.ceil(h / cell);
  const data = new Uint8ClampedArray(ow * oh * 4);
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = oy * cell; y < Math.min(h, (oy + 1) * cell); y++) {
        for (let x = ox * cell; x < Math.min(w, (ox + 1) * cell); x++) {
          const i = (y * w + x) * 4;
          if (!src[i + 3]) continue;
          for (let k = 0; k < 3; k++) sum[k] += src[i + k];
          n++;
        }
      }
      if (n < cell * cell * 0.4) continue;
      const o = (oy * ow + ox) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = (sum[k] / n) * (1 - haze) + air[k] * haze;
      data[o + 3] = 255;
    }
  }
  return { data, w: ow, h: oh };
}

/** A flyer's small frame, facing right or left, with its anchor (the same point of the body in every frame); null while its sheet loads. */
function flyerFrame(f: Flyer, frame: number, right: boolean, sky: string): Sprite | null {
  const key = `${f.display}|${frame}|${right}|${sky}`;
  const had = flyers.get(key);
  if (had) return had;
  const sp = monsterSheetSprite(f.display, f.pose, frame, 'none', right);
  if (!sp) return null;
  const { width, height } = sp.c;
  const small = shrink(sp.c.getContext('2d')!.getImageData(0, 0, width, height).data, width, height, FLYER_CELL, rgb(mix(sky, '#ffffff', 0.35)), FLYER_HAZE);
  const [c, b] = canvas(small.w, small.h);
  b.putImageData(new ImageData(small.data, small.w, small.h), 0, 0);
  const out: Sprite = { c, ax: Math.round(sp.ax / FLYER_CELL), ay: Math.round(sp.ay / FLYER_CELL) };
  flyers.set(key, out);
  return out;
}

function drawBirds(g: Ctx2D, sc: ZoneScene, now: number, road: number): void {
  const n = Math.floor(now / FLOCK_MS);
  if (flight.n !== n) flight = { n, road };
  const t = now - n * FLOCK_MS;
  const h = Math.imul(n ^ 0x2c1b3c6d, 0x297a2d39) >>> 0;
  const dir = h & 1 ? 1 : -1;
  const bats = sc.props === 'dead';
  const f = bats ? BAT : BIRD;
  const x0 = (dir > 0 ? -12 : W + 12) + dir * t * f.speed - (road - flight.road) * K.birds;
  const y0 = 20 + ((h >>> 3) % (GZ - 90));
  for (let i = 0, count = 2 + ((h >>> 9) % 2); i < count; i++) {
    const x = Math.round(x0 - dir * (i * FLYER_GAP + ((h >>> (12 + i)) & 3)));
    if (x < -12 || x > W + 12) continue;
    const y = Math.round(y0 + ((i * 5) % 7) - 3 + Math.sin(now / (bats ? 150 : 700) + i * 2) * (bats ? 2 : 1));
    const sp = flyerFrame(f, (Math.floor(now / f.flap) + i) % MONSTER_FRAMES, dir > 0, sc.sky[1]);
    if (sp) g.drawImage(sp.c, x - sp.ax, y - sp.ay);
  }
}

/* ---------- per zone ---------- */

/** The last few zones painted; an entry is good while the zone's scene is the same object (the pictures not reloaded). */
const painted = new Map<string, { sc: ZoneScene; layers: SceneLayers }>();

/** A zone's layers, or an instance's (`raid:309`, its colours those of the zone outside: `sceneZone`). */
export function sceneLayers(zoneId: string, sceneZone = zoneId): SceneLayers {
  const sc = sceneOf(sceneZone);
  const hit = painted.get(zoneId);
  if (hit?.sc === sc) return hit.layers;
  const layers = paintScene(sc, fnv1a(zoneId), floraOf(zoneId));
  painted.delete(zoneId);
  painted.set(zoneId, { sc, layers });
  if (painted.size > 4) painted.delete(painted.keys().next().value!);
  return layers;
}

/** The left edge of a near piece (scene px) from its anchor x: a mirrored piece's anchor sits that far from its right edge. Its right edge is `left + w`. */
export function nearLeft(x: number, w: number, ax: number, mirror: boolean | undefined): number {
  return x - (mirror ? w - ax : ax);
}

/**
 * The near grass in view, gone by as far as the group walked (the near band's factor), each a drawable to sort with the
 * bodies by its feet: one a pixel lower than a body's stands in front of it, a tie goes to the body (the key sits half a row above the feet).
 */
export function nearDrawables(zoneId: string, road: number, sceneZone = zoneId): Array<{ feet: number; x: number; left: number; right: number; draw: (g: Ctx2D) => void }> {
  const L = sceneLayers(zoneId, sceneZone);
  const off = layerOffset(road * BANDS[2][2], 1, LW);
  const out: Array<{ feet: number; x: number; left: number; right: number; draw: (g: Ctx2D) => void }> = [];
  for (const p of L.near) {
    const x = (((p.x - off) % LW) + LW) % LW;
    const left = nearLeft(x, p.v.w, p.v.ax, p.mirror);
    // Seen where it falls, and a layer's width to the left when it comes round from the wrap.
    for (const dx of [0, -LW]) {
      if (left + dx >= W || left + dx + p.v.w <= 0) continue;
      out.push({ feet: p.feet - 0.5, x: x + dx, left: left + dx, right: left + dx + p.v.w, draw: (g) => blit(g, L.nearAtlas, p.v, x + dx, p.feet - p.v.ground, p.mirror) });
    }
  }
  return out;
}

/** The near grass drawn at once, behind whatever is drawn next: for the scenes with no bodies to sort it among. */
export function drawNear(g: Ctx2D, zoneId: string, road: number): void {
  for (const d of nearDrawables(zoneId, road)) d.draw(g);
}

/**
 * The zone's scene, gone by as far as the group walked (`road`, px on the path), and what moves over it. An instance's
 * too (`sceneZone`: the zone outside, for its colours); indoors, a room: the wall stays, with no sky over it.
 * `fxNow`: the clock the weather is drawn from (the effects' own, render/fx-director.ts: it follows the game's pace); real time by default.
 */
export function drawScene(g: Ctx2D, zoneId: string, now: number, road = 0, sceneZone = zoneId, fxNow = now): void {
  const L = sceneLayers(zoneId, sceneZone);
  const sc = sceneOf(sceneZone);
  g.drawImage(L.sky, 0, 0);
  if (floraOf(zoneId).wall) {
    strip(g, L.props, road * K.props, 0, 0, GZ);
    for (const [y0, y1, k] of BANDS) strip(g, L.ground, road * k, y0 - GZ, y0, y1 - y0);
    strip(g, L.verge, road * BANDS[0][2], 0, GZ - VERGE_UP, VERGE_UP + 8);
    return;
  }
  g.globalAlpha = CLOUD_ALPHA;
  strip(g, L.clouds, now * WIND + road * K.clouds, 0, 0, GZ);
  g.globalAlpha = 1;
  drawBirds(g, sc, now, road);
  strip(g, L.far, road * K.far, 0, 0, GZ);
  strip(g, L.props, road * K.props, 0, 0, GZ);
  for (const [y0, y1, k] of BANDS) strip(g, L.ground, road * k, y0 - GZ, y0, y1 - y0);
  // The grass at the road's edge, behind the party; the near ground's is drawn among the bodies (nearDrawables).
  strip(g, L.verge, road * BANDS[0][2], 0, GZ - VERGE_UP, VERGE_UP + 8);
  drawDecor(g, sc, fxNow, road);
}

/**
 * The coast seen from the water (issue #487): each piece of the props drawn whole at a step of its column's distance from the shore, smaller and hazier the farther out
 * (the client's picture averaged down, `shrunk`), so that the coast recedes as the group swims or sails out and comes back as the far shore nears. The first step is the
 * props layer's own look, piece by piece.
 */
const COAST_STEPS = [1, 0.85, 0.7, 0.58, 0.47];
const COAST_HAZE = [FLORA_HAZE, 0.27, 0.34, 0.42, 0.5];

interface Coast {
  sc: ZoneScene;
  pieces: PropPiece[];
  art: Map<string, { img: HTMLCanvasElement; v: FloraVariant }>;
}
const coasts = new Map<string, Coast>();

/** A zone's props as pieces: the same placement as its props layer's (`paintScene`'s seed for it), recorded (cached as `sceneLayers` is). */
function coastOf(zoneId: string): Coast {
  const sc = sceneOf(zoneId);
  const hit = coasts.get(zoneId);
  if (hit?.sc === sc) return hit;
  const set = floraOf(zoneId);
  const pieces: PropPiece[] = [];
  propsLayer(canvas(LW, GZ)[1], new Rng(fnv1a(zoneId) ^ Math.imul(PROPS_LAYER, 0x9e3779b1)), sc, set, floraSheet(set.name), pieces);
  const coast = { sc, pieces, art: new Map() };
  coasts.delete(zoneId);
  coasts.set(zoneId, coast);
  if (coasts.size > 4) coasts.delete(coasts.keys().next().value!);
  return coast;
}

/** A piece's picture at a size (1 its own), tinted as the props layer is and hazed by `haze` (cached by the coast). */
function coastArt(coast: Coast, zoneId: string, v: FloraVariant, scale: number, haze: number): { img: HTMLCanvasElement; v: FloraVariant } {
  const key = `${v.x},${v.y},${scale},${haze}`;
  const hit = coast.art.get(key);
  if (hit) return hit;
  const set = floraOf(zoneId);
  const src = scale < 1 ? shrunk(floraSheet(set.name), v, scale) : null;
  const pv = src ? src.v : { ...v, x: 0, y: 0 };
  const [c, b] = canvas(pv.w, pv.h);
  if (src) b.drawImage(src.img, 0, 0);
  else b.drawImage(floraSheet(set.name), v.x, v.y, v.w, v.h, 0, 0, v.w, v.h);
  finish(b, pv.w, pv.h, coast.sc, set, FLORA_DIM, haze);
  const out = { img: c, v: pv };
  coast.art.set(key, out);
  return out;
}

/** The props of a water scene, piece by piece, each at the coast step of its column (`out`: 0 by the shore and on the land, 1 at `COAST_PX` and beyond). */
function drawCoast(g: Ctx2D, zoneId: string, road: number, out: (x: number) => number): void {
  const coast = coastOf(zoneId);
  const x0 = layerOffset(road * K.props, 1, LW);
  const last = COAST_STEPS.length - 1;
  for (const pc of coast.pieces)
    for (const sx of [pc.x - x0, pc.x - x0 + LW, pc.x - x0 - LW]) {
      if (sx + pc.v.w < 0 || sx - pc.v.w > W) continue;
      const step = Math.round(out(sx) * last);
      const a = coastArt(coast, zoneId, pc.v, COAST_STEPS[step], COAST_HAZE[step]);
      blit(g, a.img, a.v, Math.round(sx), pc.feet - a.v.ground, pc.mirror);
    }
}

let ditherLayer: [HTMLCanvasElement, Ctx2D] | null = null;

/**
 * `paint` on a layer of its own, kept on the dither's cells whose threshold is within [lo(x), hi(x)) (whole columns where that is all of them), then laid over `g`
 * (its translation kept: a camera that rose).
 */
export function ditherOver(g: Ctx2D, lo: (x: number) => number, hi: (x: number) => number, paint: (c: Ctx2D) => void): void {
  if (!ditherLayer || ditherLayer[0].width !== W || ditherLayer[0].height !== H) ditherLayer = canvas(W, H);
  const [lc, l] = ditherLayer;
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.clearRect(0, 0, W, H);
  paint(l);
  l.globalCompositeOperation = 'destination-in';
  l.beginPath();
  let kept = false;
  for (let i = 0; i * DITHER_CELL < W; i++) {
    const x = i * DITHER_CELL + DITHER_CELL / 2;
    const [a, b] = [lo(x), hi(x)];
    if (a <= 0 && b > 1) l.rect(i * DITHER_CELL, 0, DITHER_CELL, H), (kept = true);
    else if (b > a) for (let j = 0; j * DITHER_CELL < H; j++) {
      const t = bayerAt(i, j);
      if (t >= a && t < b) l.rect(i * DITHER_CELL, j * DITHER_CELL, DITHER_CELL, DITHER_CELL), (kept = true);
    }
  }
  l.globalCompositeOperation = 'source-over';
  // No cell kept: nothing to lay (an empty path's fill masks nothing, and the whole layer showed for a frame).
  if (!kept) return;
  l.globalCompositeOperation = 'destination-in';
  l.fillStyle = '#000';
  l.fill();
  l.globalCompositeOperation = 'source-over';
  const t = g.getTransform();
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(lc, Math.round(t.e), Math.round(t.f));
  g.restore();
}

/**
 * The scene with water along `shores` (issue #487: a lake between two shores, a ship's dock sea out to the open; render/water.ts): the zone's sky, clouds and far
 * backdrop whole; its props full size by the shore, giving way cell by cell to the same coast smaller and lower (`COAST`, two tiers) the farther a column is from it,
 * so that the coast recedes as the group swims or sails out; the ground and its verge giving way to the client's water across the shore's band; the weather over it.
 * No shore, or an indoor scene, is the plain scene. `shores` are the path's (`GZ + 8` to `GZ + 24`); with `at`, each band's go by at its own pace about that column.
 * `held`: the road gone by with the water held still under a pier (render/water.ts).
 */
export function drawSceneWater(g: Ctx2D, zoneId: string, now: number, road: number, shores: readonly Shore[], kind: LiquidKind, fxNow = now, at?: number, held = 0): void {
  if (!shores.length || floraOf(zoneId).wall) return drawScene(g, zoneId, now, road, undefined, fxNow);
  const L = sceneLayers(zoneId, zoneId);
  const sc = sceneOf(zoneId);
  g.drawImage(L.sky, 0, 0);
  g.globalAlpha = CLOUD_ALPHA;
  strip(g, L.clouds, now * WIND + road * K.clouds, 0, 0, GZ);
  g.globalAlpha = 1;
  drawBirds(g, sc, now, road);
  strip(g, L.far, road * K.far, 0, 0, GZ);
  drawCoast(g, zoneId, road, (x) => Math.max(0, Math.min(1, intoWater(x, shores) / COAST_PX)));
  for (const [y0, y1, k] of BANDS) strip(g, L.ground, road * k, y0 - GZ, y0, y1 - y0);
  // The verge's grass stands where the water does not cover its cell.
  // (Each band's shore goes by at the band's pace about the column `at`, the hero's: the ground never slides under the water's edge.)
  const verge = at === undefined ? shores : shoresAt(shores, at, BANDS[0][2]);
  ditherOver(g, (x) => coverAt(x, verge), () => 2, (c) => strip(c, L.verge, road * BANDS[0][2], 0, GZ - VERGE_UP, VERGE_UP + 8));
  drawWater(g, zoneId, kind, shores, now, road, GZ, false, at, held);
  drawDecor(g, sc, fxNow, road);
}

/** The land below a cliff's edge (a lift's top, #490): two rows of the zone's trees, small and slow (feet row, pace, size, haze), over its ground hazed toward the horizon. */
const BELOW_ROWS: ReadonlyArray<readonly [number, number, number, number]> = [
  [GZ + 6, 0.26, 0.2, 0.65],
  [GZ + 30, 0.36, 0.28, 0.55],
  [GZ + 62, 0.5, 0.38, 0.45],
];
const BELOW_K = 0.33;
const BELOW_HAZE: readonly [number, number] = [0.85, 0.35];

/** Over how many px a prop whose foot has gone past a cliff's edge fades out (dithered, the piece whole), and in how many steps. */
const PROP_FADE_PX = 48;
const PROP_FADE_STEPS = 8;

/**
 * A coast piece's picture kept on the dither's cells under `level` (0 to 1, a step of the fade), the cells the piece's own: they go with it, so that a moving piece does not
 * crawl through the screen's pattern (it flashed), and change only when the fade takes a step (cached by the coast).
 */
function fadedArt(coast: Coast, a: { img: HTMLCanvasElement; v: FloraVariant }, key: string, level: number): { img: HTMLCanvasElement; v: FloraVariant } {
  const k = `${key}|${level}`;
  const hit = coast.art.get(k);
  if (hit) return hit;
  const [c, b] = canvas(a.img.width, a.img.height);
  b.drawImage(a.img, 0, 0);
  b.globalCompositeOperation = 'destination-in';
  b.beginPath();
  for (let i = 0; i * DITHER_CELL < c.width; i++)
    for (let j = 0; j * DITHER_CELL < c.height; j++) if (bayerAt(i, j) < level) b.rect(i * DITHER_CELL, j * DITHER_CELL, DITHER_CELL, DITHER_CELL);
  b.fillStyle = '#000';
  b.fill();
  const out = { img: c, v: a.v };
  coast.art.set(k, out);
  return out;
}

/** How far scene x is past a cliff's edge, into the drop's spans (0 or less: on the cliff's side). */
const pastEdge = (x: number, spans: readonly Shore[]): number => Math.max(-Infinity, ...spans.map(([a, b]) => Math.min(x - a, b - x)));

/**
 * The drop past a cliff's edge (a lift's top, #490, the owner: « there shouldn't be any land beneath it », then « we need to do something to fill the gap and act as proper
 * "below" », « you're cutting the tree and background in half », « now we have floating trees »), painted over the scene of one zone (a zone border's mix dithers it as it
 * does the scene). The spans are scene x, one edge from the verge down tied to the walkway's end (not leaned by band: a cliff, not a shore). The backdrop is painted again
 * over the whole width, its props piece by piece: one standing on the cliff's side whole, even where it leans over the drop; one whose foot is past the edge has nothing to
 * stand on and fades out, dithered, the piece whole. Past the edge the near ground and its verge are gone, and under the horizon is the zone's own land far below, its
 * ground hazed toward the far layer's colour and its trees small.
 */
export function drawSceneDrop(g: Ctx2D, zoneId: string, now: number, road: number, spans: readonly Shore[]): void {
  const L = sceneLayers(zoneId, zoneId);
  const sc = sceneOf(zoneId);
  const cols = (s: Shore): [number, number] => [Math.max(-2, Math.floor(s[0])), Math.min(W + 2, Math.ceil(s[1]))];
  const inSpans = (y0: number, y1: number): void => {
    for (const s of spans) {
      const [a, b] = cols(s);
      if (b > a) g.rect(a, y0, b - a, y1 - y0);
    }
  };
  g.save();
  g.beginPath();
  g.rect(0, 0, W, GZ);
  inSpans(GZ, H);
  g.clip();
  g.drawImage(L.sky, 0, 0);
  g.globalAlpha = CLOUD_ALPHA;
  strip(g, L.clouds, now * WIND + road * K.clouds, 0, 0, GZ);
  g.globalAlpha = 1;
  drawBirds(g, sc, now, road);
  strip(g, L.far, road * K.far, 0, 0, GZ);
  const coast = coastOf(zoneId);
  const x0 = layerOffset(road * K.props, 1, LW);
  for (const pc of coast.pieces)
    for (const sx of [pc.x - x0, pc.x - x0 + LW, pc.x - x0 - LW]) {
      const a = coastArt(coast, zoneId, pc.v, 1, FLORA_HAZE);
      if (sx + a.v.w < 0 || sx - a.v.w > W) continue;
      const d = pastEdge(sx, spans);
      if (d >= PROP_FADE_PX) continue;
      const level = Math.ceil((1 - Math.max(0, d) / PROP_FADE_PX) * PROP_FADE_STEPS) / PROP_FADE_STEPS;
      const art = level >= 1 ? a : fadedArt(coast, a, `${pc.v.x},${pc.v.y}`, level);
      blit(g, art.img, art.v, Math.round(sx), pc.feet - art.v.ground, pc.mirror);
    }
  // The verge's grass on the cliff's side, as the scene has it.
  g.save();
  g.beginPath();
  const edges = spans.map(cols).sort((p, q) => p[0] - q[0]);
  let from = -2;
  for (const [a, b] of edges) {
    if (a > from) g.rect(from, GZ - VERGE_UP, a - from, VERGE_UP);
    from = Math.max(from, b);
  }
  if (from < W + 2) g.rect(from, GZ - VERGE_UP, W + 2 - from, VERGE_UP);
  g.clip();
  strip(g, L.verge, road * BANDS[0][2], 0, GZ - VERGE_UP, VERGE_UP);
  g.restore();
  // The land far below, in the drop alone.
  g.save();
  g.beginPath();
  inSpans(GZ - VERGE_UP, H);
  g.clip();
  strip(g, L.ground, road * BELOW_K, 0, GZ, H - GZ);
  g.fillStyle = sc.far;
  for (let y = GZ; y < H; y += 2) {
    g.globalAlpha = BELOW_HAZE[0] + ((BELOW_HAZE[1] - BELOW_HAZE[0]) * (y - GZ)) / (H - GZ);
    g.fillRect(0, y, W, 2);
  }
  g.globalAlpha = 1;
  BELOW_ROWS.forEach(([feet, k, scale, haze], i) => {
    const o = (layerOffset(road * k, 1, LW) + (i * LW) / 2) % LW;
    for (const pc of coast.pieces)
      for (const sx of [pc.x - o, pc.x - o + LW]) {
        const a = coastArt(coast, zoneId, pc.v, scale, haze);
        if (sx + a.v.w < 0 || sx - a.v.w > W) continue;
        blit(g, a.img, a.v, Math.round(sx), feet - a.v.ground, pc.mirror);
      }
  });
  g.restore();
  drawDecor(g, sc, now, road);
  g.restore();
}
