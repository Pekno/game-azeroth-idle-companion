import type { SceneDecor, SceneProps, ZoneScene } from '../../src/assets/types.ts';
import type { Rgba } from './pixelize.ts';

/*
 * Zone scenes from the zone vignettes of the game client (achievement_zone_*.png, 64×64 painted
 * views of each zone): the sky from the top of the picture, the foliage or rock from its middle,
 * the ground from its bottom. Every color is then pulled into the lightness range of its role
 * (SCENE_L), so a derived scene stays as dark as the drawn forest and the sprites stay readable.
 * Pure, no I/O, deterministic.
 */

export const ICON_PREFIX = 'achievement_zone_';

type Rgb = [number, number, number];
/** Hue in degrees, saturation and lightness 0..1. */
type Hsl = [number, number, number];
type Range = readonly [number, number];

/** Lightness range and highest saturation of each role. */
export const SCENE_L = {
  skyTop: { l: [0.03, 0.1], s: 0.55 },
  horizon: { l: [0.06, 0.2], s: 0.55 },
  far: { l: [0.05, 0.14], s: 0.35 },
  leaf: { l: [0.1, 0.3], s: 0.55 },
  trunk: { l: [0.07, 0.15], s: 0.45 },
  // The darkest monster is L 0.15; grey ones, class colors and ghosts stay well above 0.30.
  ground: { l: [0.18, 0.3], s: 0.45 },
  path: { l: [0.21, 0.36], s: 0.4 },
  dots: { l: [0.55, 1], s: 1 },
} as const satisfies Record<string, { l: Range; s: number }>;

/** Gaps between tones: leaf tones apart, the ground's speckles around its base, the path's second tone. */
export const SCENE_STEPS = {
  leaf: 0.025,
  light: [0.04, 0.1],
  dark: [0.03, 0.06],
  path: [0.015, 0.04],
  /** A path of about the ground's hue must stand out by lightness. */
  pathOverGround: 0.04,
  sameHue: 40,
} as const;

/* ---------- colors ---------- */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function hexToRgb(h: string): Rgb {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export const rgbToHex = (c: readonly number[]): string => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

export function rgbToHsl([r, g, b]: readonly number[]): Hsl {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]: readonly number[]): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

const hsl = (hex: string) => rgbToHsl(hexToRgb(hex));
/** The color with lightness `l` and its saturation capped at `s`. */
const tone = (c: Hsl, l: number, s: number) => rgbToHex(hslToRgb([c[0], Math.min(c[1], s), clamp(l, 0, 1)]));
const mix = (a: readonly number[], b: readonly number[], t: number): Rgb => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;

/** How far apart two hues are, in degrees; a grey is close to anything. */
function hueGap(a: Hsl, b: Hsl): number {
  if (a[1] < 0.08 || b[1] < 0.08) return 0;
  const d = Math.abs(a[0] - b[0]) % 360;
  return Math.min(d, 360 - d);
}

/** A painted lightness (most pictures are far brighter than the scene) squeezed into a role's range, keeping the order. */
const squeeze = (l: number, [lo, hi]: Range) => lo + (hi - lo) * clamp((l - 0.08) / 0.57, 0, 1);

/* ---------- rules ---------- */

/** What breaks the rules of SCENE_L and SCENE_STEPS; empty when the scene keeps to them. */
export function sceneIssues(sc: ZoneScene): string[] {
  const out: string[] = [];
  const EPS = 0.004;
  const check = (at: string, hex: string, rule: { l: Range; s: number }) => {
    const [, s, l] = hsl(hex);
    if (l < rule.l[0] - EPS || l > rule.l[1] + EPS) out.push(`${at} ${hex}: lightness ${l.toFixed(3)} outside [${rule.l.join(', ')}]`);
    // 8-bit channels shift the saturation of very dark colors a lot.
    if (s > rule.s + (l < 0.1 ? 0.15 : 0.05)) out.push(`${at} ${hex}: saturation ${s.toFixed(2)} over ${rule.s}`);
  };
  const gap = (at: string, d: number, [lo, hi]: Range) => {
    if (d < lo - EPS || d > hi + EPS) out.push(`${at}: lightness gap ${d.toFixed(3)} outside [${lo}, ${hi}]`);
  };
  const L = (hex: string) => hsl(hex)[2];
  check('sky[0]', sc.sky[0], SCENE_L.skyTop);
  check('sky[1]', sc.sky[1], SCENE_L.horizon);
  check('far', sc.far, SCENE_L.far);
  sc.leaf.forEach((c, i) => check(`leaf[${i}]`, c, SCENE_L.leaf));
  for (let i = 1; i < sc.leaf.length; i++) {
    if (L(sc.leaf[i]) - L(sc.leaf[i - 1]) < SCENE_STEPS.leaf - EPS) out.push(`leaf[${i}]: less than ${SCENE_STEPS.leaf} lighter than leaf[${i - 1}]`);
  }
  check('trunk', sc.trunk, SCENE_L.trunk);
  check('ground[0]', sc.ground[0], SCENE_L.ground);
  gap('ground[1]', L(sc.ground[1]) - L(sc.ground[0]), SCENE_STEPS.light);
  gap('ground[2]', L(sc.ground[0]) - L(sc.ground[2]), SCENE_STEPS.dark);
  check('path[0]', sc.path[0], SCENE_L.path);
  gap('path[1]', L(sc.path[1]) - L(sc.path[0]), SCENE_STEPS.path);
  if (hueGap(hsl(sc.path[0]), hsl(sc.ground[0])) < SCENE_STEPS.sameHue && L(sc.path[0]) - L(sc.ground[0]) < SCENE_STEPS.pathOverGround - EPS) {
    out.push(`path[0]: of the ground's hue, so at least ${SCENE_STEPS.pathOverGround} lighter than it`);
  }
  for (const [i, c] of (sc.dots ?? []).entries()) check(`dots[${i}]`, c, SCENE_L.dots);
  return out;
}

/* ---------- which vignette for which zone ---------- */

/**
 * A zone map file's zone id and the names it goes by, lower-case letters only:
 * Zone_<id>_<Words_Of_The_Name>_<CamelFile>.png gives the words joined, the same without
 * "the" and "of", and the camel-case file name.
 */
export function zoneFileNames(file: string): { id: string; names: string[] } | null {
  const m = /^Zone_(\d+)_(.+)\.png$/i.exec(file);
  if (!m) return null;
  const parts = m[2].split('_');
  const camel = parts.length > 1 ? parts.pop()! : '';
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  const words = parts.map(letters).filter(Boolean);
  const names = new Set([words.join(''), words.filter((w) => w !== 'the' && w !== 'of').join(''), letters(camel)]);
  names.delete('');
  return { id: m[1], names: [...names] };
}

/** A vignette's name without its prefix and number ("achievement_zone_barrens_01" → barrens, 1); null for other icons. */
export function iconKey(name: string): { key: string; n: number } | null {
  const base = name.toLowerCase();
  if (!base.startsWith(ICON_PREFIX)) return null;
  const m = /^(.*?)(?:_(\d+))?$/.exec(base.slice(ICON_PREFIX.length))!;
  const key = m[1].replace(/[^a-z]/g, '');
  return key ? { key, n: m[2] ? Number(m[2]) : 0 } : null;
}

/** Shortest key that may match the start of a zone's name ("stranglethorn" for "stranglethornvale"). */
const MIN_PREFIX = 5;

/**
 * The vignette of each zone: one whose key is one of the zone's names, else the start of one
 * (keys of at least MIN_PREFIX letters). The longest key wins, then the lowest number.
 */
export function matchZoneIcons(zones: ReadonlyArray<{ id: string; names: readonly string[] }>, icons: readonly string[]): Map<string, string> {
  const keyed = icons.flatMap((name) => {
    const k = iconKey(name);
    return k ? [{ name, ...k }] : [];
  });
  // Exact first, then the longest key, then the lowest number, then the name.
  const cmp = (a: readonly number[], b: readonly number[]) => {
    const i = a.findIndex((v, k) => v !== b[k]);
    return i < 0 ? 0 : a[i] - b[i];
  };
  const out = new Map<string, string>();
  for (const z of zones) {
    let best: { name: string; rank: number[] } | null = null;
    for (const ic of keyed) {
      const exact = z.names.includes(ic.key);
      if (!exact && !(ic.key.length >= MIN_PREFIX && z.names.some((n) => n.startsWith(ic.key)))) continue;
      const rank = [exact ? 1 : 0, ic.key.length, -ic.n];
      const c = best ? cmp(rank, best.rank) : 1;
      if (c > 0 || (c === 0 && ic.name < best!.name)) best = { name: ic.name, rank };
    }
    if (best) out.set(z.id, best.name);
  }
  return out;
}

/* ---------- a scene from a vignette ---------- */

/** Bevel trimmed from each edge of a vignette. */
const CROP = 0.08;
/** The vignette's bands: sky above SKY, props down to LOW, ground below. */
const SKY = 0.3;
const LOW = 0.7;
const FLOWERS = ['#ffd36b', '#f0a8d0', '#ffffff'];

const luma = (c: Rgb) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
function mean(px: readonly Rgb[]): Rgb {
  const s: Rgb = [0, 0, 0];
  for (const c of px) for (let i = 0; i < 3; i++) s[i] += c[i];
  return s.map((v) => v / Math.max(1, px.length)) as Rgb;
}
/**
 * A band's pixels of its main hue (within 40° of the mean hue of the heaviest 30° bin, votes weighted
 * by saturation; greys go with them), and the others: grass and the dirt path through it.
 * Both keep the band's order.
 */
function byHue(px: readonly Rgb[]): { main: Rgb[]; rest: Rgb[] } {
  const hs = px.map(rgbToHsl);
  const weight = new Array<number>(12).fill(0);
  const sum = new Array<number>(12).fill(0);
  for (const [h, s] of hs) {
    if (s < 0.12) continue;
    const b = Math.floor(h / 30) % 12;
    weight[b] += s;
    sum[b] += h * s;
  }
  const best = weight.indexOf(Math.max(...weight));
  if (!weight[best]) return { main: [...px], rest: [] };
  const centre: Hsl = [sum[best] / weight[best], 1, 0.5];
  const main: Rgb[] = [];
  const rest: Rgb[] = [];
  px.forEach((c, i) => (hs[i][1] < 0.12 || hueGap(hs[i], centre) <= 40 ? main : rest).push(c));
  return { main, rest };
}

/** Means of the four luma quartiles, darkest first. */
const quartiles = (px: readonly Rgb[]): Rgb[] => [0, 1, 2, 3].map((q) => mean(px.slice(Math.floor((q * px.length) / 4), Math.max(Math.floor((q * px.length) / 4) + 1, Math.floor(((q + 1) * px.length) / 4)))));

/**
 * A scene from a zone's vignette: the sky from its top band (the darkest quarter at the top, the
 * band's mean at the horizon), foliage or rock from its middle band (four tones and a trunk from the
 * darkest tenth), the ground from its bottom band (its mean, speckles from its light and dark quarters,
 * a path between it and a dirt brown). Throws on a picture with no opaque pixel in a band.
 */
export function sceneFromIcon(img: Rgba, props: SceneProps, decor?: SceneDecor | null): ZoneScene {
  const x0 = Math.round(img.width * CROP);
  const y0 = Math.round(img.height * CROP);
  const w = img.width - 2 * x0;
  const h = img.height - 2 * y0;
  const bands: Rgb[][] = [[], [], []];
  for (let y = 0; y < h; y++) {
    const band = y < h * SKY ? 0 : y < h * LOW ? 1 : 2;
    for (let x = 0; x < w; x++) {
      const k = ((y + y0) * img.width + x + x0) * 4;
      if (img.data[k + 3] >= 128) bands[band].push([img.data[k], img.data[k + 1], img.data[k + 2]]);
    }
  }
  if (bands.some((b) => !b.length)) throw new Error('no opaque pixel in a band of the picture');
  const [sky, mid, low] = bands.map((b) => b.sort((a, c) => luma(a) - luma(c)));

  const top = rgbToHsl(quartiles(sky)[0]);
  const hor = rgbToHsl(mean(sky));
  const skyTop = tone(top, squeeze(top[2], SCENE_L.skyTop.l), SCENE_L.skyTop.s);
  const horizon = tone(hor, Math.max(squeeze(hor[2], SCENE_L.horizon.l), hsl(skyTop)[2]), SCENE_L.horizon.s);

  // Leaf tones, from the middle band's main hue: their spread kept between 0.08 and 0.20, at least
  // SCENE_STEPS.leaf apart, under the top of the range.
  const raw = quartiles(byHue(mid).main).map(rgbToHsl).sort((a, b) => a[2] - b[2]);
  const [lo, hi] = SCENE_L.leaf.l;
  const span = raw[3][2] - raw[0][2];
  const spread = clamp(span, 0.08, 0.2);
  const ls = raw.map((c) => clamp(raw[0][2], lo, 0.2) + (span > 0 ? ((c[2] - raw[0][2]) / span) * spread : 0));
  for (let i = 1; i < ls.length; i++) ls[i] = Math.max(ls[i], ls[i - 1] + SCENE_STEPS.leaf + 0.005);
  const over = Math.max(0, ls[3] - hi);
  const leaf = raw.map((c, i) => tone(c, ls[i] - over, SCENE_L.leaf.s)) as unknown as ZoneScene['leaf'];
  const trunk = rgbToHsl(mean(mid.slice(0, Math.max(1, Math.floor(mid.length / 10)))));
  const far = rgbToHsl(mix(hexToRgb(horizon), hexToRgb(leaf[0]), 0.5));

  // The ground from the bottom band's main hue; the path from its other hue when there is enough of
  // it (a dirt road through the grass), else from the ground and a dirt brown.
  const { main: soil, rest: road } = byHue(low);
  const g = rgbToHsl(mean(soil));
  const [gq0, , , gq3] = quartiles(soil).map(rgbToHsl);
  const base = squeeze(g[2], SCENE_L.ground.l);
  const light = base + clamp((gq3[2] - g[2]) * 0.5, SCENE_STEPS.light[0] + 0.005, SCENE_STEPS.light[1] - 0.005);
  const dark = base - clamp((g[2] - gq0[2]) * 0.5, SCENE_STEPS.dark[0] + 0.005, SCENE_STEPS.dark[1] - 0.005);
  const dirt = rgbToHsl(road.length >= low.length * 0.15 ? mean(road) : mix(mean(soil), hexToRgb('#4a3e2c'), 0.5));
  let pl = squeeze(dirt[2], SCENE_L.path.l);
  // A margin over the rule: rounding to 8 bits moves the hues a little.
  if (hueGap(dirt, g) < SCENE_STEPS.sameHue + 5) pl = Math.max(pl, base + SCENE_STEPS.pathOverGround + 0.005);
  pl = Math.min(pl, SCENE_L.path.l[1]);

  const sc: ZoneScene = {
    sky: [skyTop, horizon],
    far: tone(far, squeeze(far[2], SCENE_L.far.l), SCENE_L.far.s),
    props,
    leaf,
    trunk: tone(trunk, squeeze(trunk[2], SCENE_L.trunk.l), SCENE_L.trunk.s),
    ground: [tone(g, base, SCENE_L.ground.s), tone(gq3, light, SCENE_L.ground.s), tone(gq0, dark, SCENE_L.ground.s)],
    path: [tone(dirt, pl, SCENE_L.path.s), tone(dirt, pl + 0.025, SCENE_L.path.s)],
  };
  if (props === 'trees' || props === 'plains' || props === 'palms') sc.dots = FLOWERS;
  if (decor) sc.decor = decor;
  return sc;
}
