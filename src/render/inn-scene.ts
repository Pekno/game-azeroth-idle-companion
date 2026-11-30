import { assets, sceneOf, shade } from '../assets/index.ts';
import { townSheet } from '../assets/sheets.ts';
import type { PixelIcon, ZoneScene } from '../assets/types.ts';
import { classColor, zoneById } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { canPlay, className, factionOf, mateLook, raceById, zoneRace } from '../sim/hero.ts';
import { flyerMasters, flyerOf } from '../sim/mount.ts';
import { factionOfZone } from '../sim/reputation.ts';
import { fnv1a, Rng } from '../sim/rng.ts';
import { clamp } from '../sim/text.ts';
import { petsOf } from '../sim/pet.ts';
import type { ClassId, Gender, Mate } from '../sim/types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { NpcRole } from '../assets/npc-sheets.ts';
import { drawActor, formOf, guildPlate, headTop, mateSpec, npcSpec, specOf, type ActorSpec, type Plate } from './actor.ts';
import { POSE_FRAMES, type Pose } from './body.ts';
import { flyerShadow } from './flight.ts';
import type { FxDirector } from './fx-director.ts';
import { canvas, dither, heroArrow, type Ctx2D } from './pixel.ts';
import { drawDecor, sceneLayers, type SceneLayers } from './scene.ts';
import { GZ, H, TOWN_HERO_X, TOWN_LINE_FEET, TOWN_WALK_OUT, W } from './stage.ts';
import { frameByDistance, frameByTime } from './clock.ts';
import { drawSteed, MONSTER_FRAMES, monsterClip, steedClip, steedWidth } from './sheet.ts';
import { drawFoe, foeBox, foeIdleFrame } from './monsters.ts';
import { layerOffset, ROAD_SPEED, strideOf, STRIDE_PX } from './walk.ts';
import type { ZoneView } from './zone-scene.ts';
import { classSign, FEET, pieceKey, SPOT_ORDER, townLayout, townStyle, type TownLayout, type TownSpot } from './town-style.ts';

/*
 * The Town: a street of the style's buildings (render/town-style.ts: pieces baked from the client's models, the buildings at 0.6 of the heroes' scale, roofs
 * above the top of the picture) under the zone's own sky at night (its far silhouettes darkened behind them),
 * someone at work before each: the hero's class trainer at the far west (in the class's outfit, under its banner), the stable master by a saddled mount, the blacksmith hammering at the anvil, the
 * innkeeper by the inn's door, the guild registrar at a desk under the side's banner, the zone faction's emissary under
 * its banner (no faction, no emissary: a bare stand), and the flight master by the perch at the street's east end, the
 * zone's flyer on it (render/sheet.ts). Each is of the hero's side, a face of their own in every Town (sim/hero.ts
 * sideRace). The street is painted in pieces the flight's two Town legs use too (render/town-flight.ts): drawStreet,
 * townPeople, townBeasts. The night: the group lands by hearthstone, walks to the inn's door and lines up there; while
 * the Town window is open (the sim waits), the hero walks to whoever's tab is open and the street scrolls to bring
 * them to a stage right of the window; once it shuts, everyone goes in, sleeps until dawn and walks out east. View
 * state only (TownView): it follows the real time while the sim waits, and touches no sim stream.
 */

/**
 * The class trainer's race and gender: the zone's people (`zoneRace`, same key) when that race plays the class,
 * else a race of the hero's side that does (`mateLook`), so the trainer is always a pair with a baked hero sheet.
 */
export function trainerLook(content: Content, zone: Pick<ZoneDef, 'townRaces'>, heroRace: string, key: string, cls: ClassId): { race: string; gender: Gender } {
  const look = zoneRace(content, zone, heroRace, key);
  return canPlay(content, look.race, cls) ? look : mateLook(content, heroRace, key, cls);
}

/** Feet line of the Town's people (render/town-style.ts: the pieces stand just behind it); the group stands on the street in front of them. */
export { FEET };
export const LINE_FEET = TOWN_LINE_FEET;
export const NIGHT = '#05060a';

/** The view's smallest offset: the street's west end. Its length and every place on it are the style's (townLayout). */
export const OX_MIN = 0;
export type { TownSpot };

/** How far left of them the hero stands to talk to them (the anvil stands between the blacksmith and the hero). */
const GAP: Readonly<Record<TownSpot, number>> = { professions: 22, trainer: 22, stables: 22, forge: 34, dummy: 40, inn: 22, merchant: 22, guild: 22, emissary: 22, flight: 22 };
/** The registrar's banner's cloth when its crest is missing. */
const REGISTRAR_TRIM = '#d8c8a0';
const NPC: Readonly<Record<Exclude<TownSpot, 'dummy'>, string>> = {
  inn: 'innkeeper', forge: 'blacksmith', merchant: 'merchant', guild: 'registrar', emissary: 'emissary', stables: 'stableMaster', trainer: 'trainer', professions: 'professionTrainer', flight: 'flightMaster',
};
/** Their titles over their heads, for a man and for a woman (the flight master's by the zone's flyer: townTitle). */
const TITLE: Readonly<Record<Exclude<TownSpot, 'flight' | 'dummy'>, readonly [string, string]>> = {
  inn: ['Aubergiste', 'Aubergiste'],
  forge: ['Forgeron', 'Forgeronne'],
  // The French client's subname for the general goods vendors, whoever they are.
  merchant: ['Fournitures générales', 'Fournitures générales'],
  guild: ['Greffier', 'Greffière'],
  emissary: ['Émissaire', 'Émissaire'],
  stables: ['Maître d’écurie', 'Maîtresse d’écurie'],
  trainer: ['Maître', 'Maîtresse'],
  professions: ['Maître des métiers', 'Maîtresse des métiers'],
};

/**
 * The title over someone of the Town's head, as WoW's French client says it; the flight master's names the zone's flyer for
 * the side (`masters`, the base's flyerNames: « gryphons », « coursiers du vent », « chauves-souris »).
 */
export function townTitle(spot: TownSpot, gender: Gender, masters: string, classes = ''): string {
  const f = gender === 'f' ? 1 : 0;
  // The class trainer: « Maître des guerriers » (the dump has no French subname for them: locales_creature is empty).
  if (spot === 'trainer') return `${TITLE.trainer[f]} des ${classes}`;
  if (spot === 'dummy') return '';
  if (spot !== 'flight') return TITLE[spot][f];
  return `${f ? 'Maîtresse' : 'Maître'} des ${masters}`;
}
const PICKED = '#ffd36b';
const OTHER = '#8a93a3';

/** The stage, right of the Town window (stage.ts: TOWN_STAGE_X, the picked one, GAP left of them the hero at TOWN_HERO_X). */
/**
 * The street's scroll and the hero's walk are paced by walkPace. TOWN_STRIDE (px per walk frame) is for the flight legs' timeline walks only;
 * the tab walk uses the sheet's own stride. MAX_DT is the longest frame they move by.
 */
/** The longest a walk to a tab may take (real ms): a long street is walked faster than the road's pace to fit it. */
export const WALK_CAP_MS = 8000;
/** The walk's pace (px per real ms) over `dist` px: the road's, or the one that covers it in WALK_CAP_MS when that is faster. */
export const walkPace = (dist: number): number => Math.max(ROAD_SPEED, Math.abs(dist) / WALK_CAP_MS);
export const TOWN_STRIDE = STRIDE_PX * 1.5;
export const MAX_DT = 50;

/** The stay's timeline (p): the window may open at SHOP_AT; the group is in by IN_AT, out of the door from OUT_AT. */
const SHOP_AT = CONFIG.zone.inn.shopAt;
const IN_AT = SHOP_AT + 0.08;
const OUT_AT = 0.85;

/** The blacksmith's beat: the hammer up, then down on the anvil; the sparks fly for SPARK_MS after the blow. */
const HAMMER_MS = 900;
const BLOW_AT = 420;
const SPARK_MS = 250;
/** What the street keeps between frames (ui ViewState.town): the view's offset, the hero's x on the street, the last frame's real time (-1: none yet). */
export interface TownView {
  ox: number;
  hero: number;
  at: number;
  /** The spot the walk is going to (null: no walk under way); the paces below are fixed when it changes. */
  goal: string | null;
  /** The hero's pace toward `goal` (px per real ms). */
  heroV: number;
  /** The view's scroll pace toward `goal` (px per real ms). */
  oxV: number;
  /** The walk is not over: the window's idle countdown holds while it is (ui/app.ts). */
  walking: boolean;
}

/** One frame of the walk to `goal` (null: none, the walk's state is dropped): the pace is fixed when the goal is set, and again when it changes. */
export function walkTown(T: TownView, goal: string | null, heroTo: number, oxTo: number, dt: number): void {
  if (goal === null) {
    T.goal = null;
    T.walking = false;
    return;
  }
  if (goal !== T.goal) {
    T.goal = goal;
    T.heroV = walkPace(heroTo - T.hero);
    T.oxV = walkPace(oxTo - T.ox);
  }
  T.hero = toward(T.hero, heroTo, T.heroV * dt);
  T.ox = toward(T.ox, oxTo, T.oxV * dt);
  T.walking = T.hero !== heroTo || T.ox !== oxTo;
}

/**
 * The training yard's drawing (render/dummy-yard.ts, handed in by the zone scene: it needs the zone scene's helpers, which draw on a DOM canvas
 * where this module and its tests load without one): whether its fight is played now, and drawing it.
 */
export interface Yard {
  fighting: (game: Game, tab: TownSpot | null) => boolean;
  draw: (g: Ctx2D, game: Game, now: number, ox: number, v: TownStage, list: Layer[], named: boolean, hero: number | null) => boolean;
}

/** What the street reads and fills: the open tab (null: the window is shut), its view, the names over heads, the hovered one. */
export interface TownStage extends Pick<ZoneView, 'choreo' | 'totems' | 'impacts' | 'presses' | 'ding' | 'achFx'> {
  /** The pixelfx effects (the hearthstone's arrival here, the dummy's fight: render/fx-director.ts). */
  fx: FxDirector;
  townTab: TownSpot | null;
  town: TownView;
  plates: Plate[];
  hover: string | null;
}

/** The street of the zone's Town for the hero's side: the style's pieces, standing along it (render/town-style.ts). */
const styles = new Map<string, string>();
export function townOf(game: Game, zoneId: string): TownLayout {
  const side = factionOf(game.content, game.hero.race)?.id ?? '';
  const key = `${zoneId}|${side}`;
  let style = styles.get(key);
  if (!style) styles.set(key, (style = townStyle(game.content, zoneId, side)));
  return townLayout(style);
}

/* ---------- the sky and the zone behind the roofs ---------- */

const rgbOf = (hex: string): number[] => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
/** A sky color at night: darkened by `k`, then drawn toward the night's blue. */
const nightTone = (hex: string, k: number, blue: readonly number[]): number[] => rgbOf(hex).map((v, i) => Math.round(v * k + (blue[i] - v * k) * 0.4));
const css = (c: readonly number[]): string => `rgb(${c[0]},${c[1]},${c[2]})`;

const skies = new WeakMap<ZoneScene, { w: number; c: HTMLCanvasElement }>();

/** The zone's sky at night, its stars and a crescent moon: it stays put while the street scrolls. */
function nightSky(sc: ZoneScene): HTMLCanvasElement {
  const done = skies.get(sc);
  if (done?.w === W) return done.c;
  const [c, b] = canvas(W, GZ);
  const r = new Rng(1810);
  const top = nightTone(sc.sky[0], 0.35, [7, 10, 24]);
  const low = nightTone(sc.sky[1], 0.45, [27, 34, 68]);
  for (let y = 0; y < GZ; y += 4) {
    const k = y / GZ;
    b.fillStyle = css(top.map((v, i) => Math.round(v + (low[i] - v) * k)));
    b.fillRect(0, y, W, 4);
  }
  for (let i = 0; i < 80; i++) {
    b.fillStyle = r.pick(['#ffffff', '#9fb4ff', '#ffe8a8', '#6a78b0']);
    b.fillRect((r.next() * W) | 0, (r.next() * (GZ - 32)) | 0, 1, 1);
  }
  for (let y = -7; y <= 7; y++) {
    for (let x = -7; x <= 7; x++) {
      const inMoon = x * x + y * y <= 49;
      const inShade = (x + 4) * (x + 4) + (y - 2) * (y - 2) <= 42;
      if (inMoon && !inShade) {
        b.fillStyle = '#f2ecd0';
        b.fillRect(48 + x, 26 + y, 1, 1);
      }
    }
  }
  skies.set(sc, { w: W, c });
  return c;
}

const nights = new WeakMap<SceneLayers, { far: HTMLCanvasElement; props: HTMLCanvasElement }>();

/** A layer of the zone scene in the dark: its own shapes, filled toward the night's blue by `a`. */
function dimmed(src: HTMLCanvasElement, a: number): HTMLCanvasElement {
  const [c, b] = canvas(src.width, src.height);
  b.drawImage(src, 0, 0);
  b.globalCompositeOperation = 'source-atop';
  b.globalAlpha = a;
  b.fillStyle = '#060914';
  b.fillRect(0, 0, c.width, c.height);
  return c;
}

/** The zone's far silhouettes and its props (trees, rocks…) at night, behind the roofs: the props darker still. */
function nightLayers(L: SceneLayers): { far: HTMLCanvasElement; props: HTMLCanvasElement } {
  let n = nights.get(L);
  if (!n) nights.set(L, (n = { far: dimmed(L.far, 0.62), props: dimmed(L.props, 0.74) }));
  return n;
}

/** A wrapping layer gone by `off` px to the left. */
function wrapped(g: Ctx2D, c: HTMLCanvasElement, off: number): void {
  const x = layerOffset(off, 1, c.width);
  const w1 = Math.min(W, c.width - x);
  g.drawImage(c, x, 0, w1, c.height, 0, 0, w1, c.height);
  if (w1 < W) g.drawImage(c, 0, 0, W - w1, c.height, w1, 0, W - w1, c.height);
}

/* ---------- the street, painted once ---------- */

type Px = (col: string, x: number, y: number, w?: number, h?: number) => void;

/** How much of the night the baked pieces get (they are lit by day): the same blue the far layers are filled with. */
const NIGHT_PIECES = 0.5;

/** The ground and the path along the whole street, in the zone's colors at night. */
function ground(px: Px, r: Rng, sc: ZoneScene, width: number): void {
  px(shade(sc.ground[0], 0.6), 0, GZ, width, H - GZ);
  const speckles = [shade(sc.ground[1], 0.6), shade(sc.ground[2], 0.6), shade(sc.ground[0], 0.68)];
  for (let i = 0; i < width * 3; i++) px(r.pick(speckles), (r.next() * width) | 0, (GZ + r.next() * (H - GZ)) | 0);
  const path = [shade(sc.path[0], 0.8), shade(sc.path[1], 0.83)];
  for (let y = GZ + 14; y < GZ + 28; y++) for (let x = 0; x < width; x++) if (r.next() < 0.75) px(path[r.next() < 0.5 ? 0 : 1], x, y);
}

/** The rod's reach either side of a banner's middle `cx`, for a cloth whose crest is `crestW` wide: [left, right] offsets, both inclusive. */
export function bannerRodSpan(crestW: number): [number, number] {
  const w = crestW + 4;
  const left = -(w >> 1) - 2;
  return [left, left + w + 3];
}

/** A cloth banner hanging from a rod, its middle at `cx`: a crest painted on it 1:1, else a plain cloth of `cloth` with a band. */
function banner(px: Px, cx: number, top: number, crest: PixelIcon | null, cloth: string): void {
  const cw = crest ? crest.bitmap[0].length : 12;
  const ch = crest ? crest.bitmap.length : 12;
  const w = cw + 4;
  const h = ch + 9;
  const x0 = cx - (w >> 1);
  const half = w >> 1;
  const base = crest ? '#2a2638' : cloth;
  const [rodL, rodR] = bannerRodSpan(cw);
  px('#c8a040', cx + rodL, top - 1, rodR - rodL + 1, 1);
  px('#c8a040', x0 - 3, top - 2, 1, 3);
  px('#c8a040', x0 + w + 2, top - 2, 1, 3);
  for (let y = 0; y < h; y++) {
    // A swallowtail: the last rows split in the middle.
    const notch = Math.max(0, y - (h - 5));
    if (notch) {
      px(base, x0, top + y, half - notch, 1);
      px(base, x0 + half + notch, top + y, w - half - notch, 1);
    } else px(base, x0, top + y, w, 1);
  }
  const edge = crest ? '#16131e' : shade(cloth, 0.55);
  px(edge, x0, top, 1, h);
  px(edge, x0 + w - 1, top, 1, h);
  px(crest ? '#a8842e' : shade(cloth, 1.3), x0 + 1, top + 1, w - 2, 1);
  if (crest) {
    crest.bitmap.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const col = crest.palette[row[i]];
        if (row[i] !== '.' && col) px(col, x0 + 2 + i, top + 3 + j);
      }
    });
  } else {
    px(shade(cloth, 0.7), x0 + 2, top + 5, w - 4, 2);
    px(shade(cloth, 0.7), x0 + half - 1, top + 3, 2, 8);
  }
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * The lit glass inside `rects` of the pieces (`src`, by day): its warm, bright pixels (all the rect's opaque ones where it
 * has none), filled with `col`. The windows' and the furnace's light is that shape, not the mark's box.
 */
function glassMask(src: HTMLCanvasElement, rects: readonly Rect[], col: string): HTMLCanvasElement {
  const [c, b] = canvas(src.width, src.height);
  const sb = src.getContext('2d')!;
  for (const r of rects) {
    const x0 = Math.max(0, Math.round(r.x));
    const y0 = Math.max(0, Math.round(r.y));
    const w = Math.min(src.width - x0, Math.round(r.w));
    const h = Math.min(src.height - y0, Math.round(r.h));
    if (w <= 0 || h <= 0) continue;
    const d = sb.getImageData(x0, y0, w, h);
    const lit = (i: number) => d.data[i] > 120 && d.data[i] + d.data[i + 1] > 250 && d.data[i] > d.data[i + 2] + 30;
    let any = false;
    for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] && lit(i)) any = true;
    for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i + 3] && (!any || lit(i)) ? 255 : 0;
    b.putImageData(d, x0, y0);
  }
  b.globalCompositeOperation = 'source-in';
  b.fillStyle = col;
  b.fillRect(0, 0, c.width, c.height);
  return c;
}

/** The street, painted once per style, zone (its ground's colors, its seed), side and zone faction (their banners), with its windows', bedroom's and furnace's glass. */
interface Street {
  sc: ZoneScene;
  c: HTMLCanvasElement;
  windows: HTMLCanvasElement;
  bedroom: HTMLCanvasElement;
  furnace: HTMLCanvasElement;
}
const streets = new Map<string, Street>();

function street(game: Game, zoneId: string, sc: ZoneScene, L: TownLayout): Street {
  const cls = game.player.cls;
  const crests = assets().crests;
  const side = factionOf(game.content, game.hero.race)?.id ?? '';
  const rep = factionOfZone(game)?.id ?? '';
  const key = [zoneId, L.style, side, rep, cls].join('|');
  const hit = streets.get(key);
  if (hit?.sc === sc) return hit;
  const [c, b] = canvas(L.width, H);
  const px: Px = (col, x, y, w = 1, h = 1) => {
    b.fillStyle = col;
    b.fillRect(Math.round(x), Math.round(y), w, h);
  };
  ground(px, new Rng(fnv1a(`town:${zoneId}`)), sc, L.width);
  // The pieces, drawn apart and dimmed (they are baked in daylight), then laid on the street.
  const [pc, pb] = canvas(L.width, H);
  for (const p of L.stood) if (p.piece !== 'anvil') pb.drawImage(townSheet(p.key), p.x, p.y);
  b.drawImage(dimmed(pc, NIGHT_PIECES), 0, 0);
  // The anvil takes the furnace's light: brighter than the pieces, which are dimmed.
  b.filter = 'brightness(1.7)';
  for (const p of L.stood) if (p.piece === 'anvil') b.drawImage(townSheet(p.key), p.x, p.y);
  b.filter = 'none';
  // The shop signs hang on their buildings (dimmed like them, apart so the lit glass does not take them): the services' and the hero's class's at the trainer's.
  const [sc2, sb] = canvas(L.width, H);
  for (const sg of L.signs) sb.drawImage(townSheet(sg.key), sg.x, sg.y);
  sb.drawImage(townSheet(pieceKey(L.style, classSign(cls))), L.trainerSign.x, L.trainerSign.y);
  b.drawImage(dimmed(sc2, NIGHT_PIECES), 0, 0);
  // The banners hang from their pieces' marks: the class's cloth at the trainer's, the side's crest at the registrar's, the zone faction's at the emissary's (bare when it has none).
  banner(px, L.banners.trainer.x, L.banners.trainer.y, null, classColor(game.content, cls));
  banner(px, L.banners.guild.x, L.banners.guild.y, crests[side] ?? null, REGISTRAR_TRIM);
  if (rep) banner(px, L.banners.emissary.x, L.banners.emissary.y, crests[rep] ?? null, '#c8a040');
  const s: Street = {
    sc,
    c,
    windows: glassMask(pc, L.windows, '#ffb14a'),
    bedroom: glassMask(pc, [L.bedroom], '#141626'),
    furnace: glassMask(pc, [L.furnace], '#ff8a2a'),
  };
  streets.delete(key);
  streets.set(key, s);
  if (streets.size > 4) streets.delete(streets.keys().next().value!);
  return s;
}

/* ---------- what moves ---------- */

/** Puffs of chimney smoke, going up and to the right, from (x, y) on screen. */
function smoke(g: Ctx2D, now: number, x: number, y: number): void {
  for (let i = 0; i < 6; i++) {
    const q = (now / 2200 + i / 6) % 1;
    const s = (2 + q * 4) | 0;
    g.globalAlpha = (1 - q) * 0.55;
    g.fillStyle = '#8a8f9e';
    g.fillRect((x + 3 + q * 14 + Math.sin(q * 7 + i) * 2) | 0, (y - 2 - q * 34) | 0, s, s);
  }
  g.globalAlpha = 1;
}

/** Little "z"s floating out of the bedroom window (`x` its left on screen). */
function snores(g: Ctx2D, now: number, x0: number, top: number, alpha: number): void {
  g.fillStyle = '#cfe3ff';
  for (let i = 0; i < 3; i++) {
    const q = (now / 1500 + i / 3) % 1;
    const x = (x0 + 8 + q * 16) | 0;
    const y = (top - 2 - q * 22) | 0;
    g.globalAlpha = alpha * (1 - q);
    g.fillRect(x, y, 3, 1);
    g.fillRect(x + 1, y + 1, 1, 1);
    g.fillRect(x, y + 2, 3, 1);
  }
  g.globalAlpha = 1;
}

/** The furnace breathes on its glass (`glass`, the street's), its light on the smithy and on the street in front of it (`ox` the view's offset). */
function forgeGlow(g: Ctx2D, now: number, ox: number, F: TownLayout['furnace'], glass: HTMLCanvasElement): void {
  const a = 0.6 + Math.sin(now / 300) * 0.2 + Math.sin(now / 130) * 0.06;
  g.globalAlpha = a;
  g.drawImage(glass, ox, 0, W, H, 0, 0, W, H);
  g.fillStyle = '#ff9a3a';
  g.globalAlpha = a * 0.1;
  g.fillRect(F.x - 26 - ox, F.y - 10, F.w + 52, FEET - F.y + 10);
  g.globalAlpha = a * 0.14;
  g.fillRect(F.x - 14 - ox, FEET, F.w + 28, 5);
  g.globalAlpha = 1;
}

/** The blacksmith's beat on the client's craft row (its 4 frames over HAMMER_MS): the hammer up, then down on the anvil, the blow at BLOW_AT. */
const hammerFrame = (now: number): number => Math.min(POSE_FRAMES.craft - 1, Math.floor(((now % HAMMER_MS) / HAMMER_MS) * POSE_FRAMES.craft));

const SPARK_DIRS: ReadonlyArray<readonly [number, number]> = [[-3, -2], [-1, -4], [2, -3], [4, -1], [-4, -1], [1, -5]];

/** Sparks off the anvil after each blow: four pixels flying out and falling, a different spray each blow. */
function sparks(g: Ctx2D, now: number, x: number, y: number): void {
  const t = (now % HAMMER_MS) - BLOW_AT;
  if (t < 0 || t >= SPARK_MS) return;
  const q = t / SPARK_MS;
  const beat = Math.floor(now / HAMMER_MS);
  const flip = beat % 2 ? -1 : 1;
  g.globalAlpha = 1 - q * 0.6;
  for (let i = 0; i < 4; i++) {
    const [dx, dy] = SPARK_DIRS[(beat + i) % SPARK_DIRS.length];
    g.fillStyle = i ? '#ffd870' : '#fff8d0';
    g.fillRect(Math.round(x + dx * flip * (0.6 + q * 2)), Math.round(y + dy * (0.6 + q * 2) + q * q * 4), 1, 1);
  }
  g.globalAlpha = 1;
}

/** A soft shadow under someone's feet. */
export function shadow(g: Ctx2D, x: number, feet: number, w = 12): void {
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(Math.round(x - w / 2), feet - 1, w, 2);
}

export const toward = (x: number, to: number, step: number): number => (Math.abs(to - x) <= Math.max(step, 0.5) ? to : x + Math.sign(to - x) * step);
export const smooth = (q: number): number => q * q * (3 - 2 * q);
/** A walk frame from the road walked (px), `px` per frame: the feet never slide. */
export const stride = (walked: number, k: number, px = STRIDE_PX): number => frameByDistance(walked, px, k);

/** Where the hero stands to talk to whoever's tab is open (or to the flight master), and the view's offset that puts them on the stage. */
export const heroSpot = (L: TownLayout, tab: TownSpot): number => L.spots[tab] - GAP[tab];
export const stageOx = (L: TownLayout, tab: TownSpot): number => clamp(heroSpot(L, tab) - TOWN_HERO_X, OX_MIN, L.width - W);
/** The group's places by the inn's door (the `k`th of the line, leader first), and where the hearthstone lands each one. */
export const lineX = (L: TownLayout, k: number): number => L.doorCx + 4 + 16 * k;
export const landX = (L: TownLayout, k: number): number => L.doorCx + 40 + 18 * k;

export interface Placed {
  m: Mate;
  spec: ActorSpec;
  /** On the street (world px), and the feet's line. */
  x: number;
  feet: number;
  pose: Pose;
  frame: number;
  left: boolean;
  /** Going in or coming out of the inn's door. */
  door: boolean;
}

/** Something drawn at its feet's line: the Town's people and beasts and the group, sorted back to front. */
export interface Layer {
  feet: number;
  draw: () => void;
}

/** How far behind its owner a pet walks on the street (px), and how much nearer the eye its feet are: it never stands over them. */
const PET_BEHIND = 11;
const PET_NEARER = 3;

/**
 * The pets on the street (issue #53, as Classic: the hunter's beast and the warlock's demon are with their owner in the Town and
 * at the inn, the partners' too): each walks behind its owner, turned the same way, and stands beside them, nearer the eye.
 * `walkers` are the group as the scene places them; a pet whose owner is not among them (riding a flyer, in the inn, hidden by
 * their hearthstone's flash) is not drawn: the flight dismisses it, the landing calls it back. A fallen pet stays away.
 */
export function townPets(g: Ctx2D, game: Game, walkers: ReadonlyArray<{ m: Mate; x: number; feet: number; pose: Pose; left: boolean }>, now: number, X: (wx: number) => number, list: Layer[]): void {
  petsOf(game).forEach((pet, k) => {
    if (pet.hp <= 0) return;
    const o = walkers.find((a) => a.m.name === pet.owner);
    if (!o) return;
    const form = formOf(game, pet);
    if (!form) return;
    const walk = o.pose === 'walk';
    // (Turned left, the owner has the pet on their right.)
    const wx = o.x + (o.left ? PET_BEHIND : -PET_BEHIND);
    const x = X(wx);
    const feet = o.feet + PET_NEARER;
    const fr = walk ? frameByDistance(wx, monsterClip(form.display, 'walk').px || STRIDE_PX, k, MONSTER_FRAMES) : foeIdleFrame(form, now, k);
    list.push({
      feet,
      draw: () => {
        const box = foeBox(form);
        if (!box) return;
        shadow(g, x, feet, Math.min(60, Math.max(10, box.w)));
        drawFoe(g, form, walk ? 'walk' : 'idle', fr, x, feet, { right: !o.left, lit: false });
      },
    });
  });
}

/** What the street shows of the night: the dawn on the sky (0..1), the bedroom dark while the group sleeps, its snores (0..1). */
export interface StreetNight {
  dawn?: number;
  bedroomDark?: boolean;
  snoreA?: number;
  /** The clock the zone's weather is drawn from (render/fx-director.ts `time`: the game's pace); real time when left out. */
  fxNow?: number;
}

/**
 * The street at `ox` (whole px): the zone's sky at night (its far silhouettes and props going by slower than the street,
 * the dawn's warmth over it), the pieces, the chimneys' smoke, the zone's decor, the windows' light breathing (the
 * bedroom's out while the group sleeps), the furnace, and the light under the lanterns.
 */
export function drawStreet(g: Ctx2D, game: Game, zoneId: string, now: number, ox: number, o: StreetNight = {}): void {
  const sc = sceneOf(zoneId);
  const L = townOf(game, zoneId);
  const X = (wx: number) => Math.round(wx) - ox;
  g.drawImage(nightSky(sc), 0, 0);
  const N = nightLayers(sceneLayers(zoneId));
  wrapped(g, N.far, ox * 0.25);
  wrapped(g, N.props, ox * 0.6);
  const dawn = o.dawn ?? 0;
  if (dawn > 0) {
    g.globalAlpha = dawn * 0.45;
    g.fillStyle = '#e88a5a';
    g.fillRect(0, GZ - 60, W, 60);
    g.globalAlpha = dawn * 0.3;
    g.fillStyle = '#6a7ab8';
    g.fillRect(0, 0, W, GZ - 60);
    g.globalAlpha = 1;
  }
  const S = street(game, zoneId, sc, L);
  g.drawImage(S.c, ox, 0, W, H, 0, 0, W, H);
  // The chimneys' smoke where their tops show (the roofs are above the picture).
  L.chimneys.forEach((c, i) => {
    if (c.y > 0) smoke(g, now + i * 1100, X(c.x), c.y);
  });
  drawDecor(g, sc, o.fxNow ?? now, ox);
  // Window light breathes a little on the lit glass; the bedroom's goes out while they sleep.
  g.globalAlpha = 0.55 + Math.sin(now / 260) * 0.15;
  g.drawImage(S.windows, ox, 0, W, H, 0, 0, W, H);
  g.globalAlpha = 1;
  if (o.bedroomDark) {
    g.drawImage(S.bedroom, ox, 0, W, H, 0, 0, W, H);
    snores(g, now, X(L.bedroom.x), L.bedroom.y, o.snoreA ?? 0);
  }
  forgeGlow(g, now, ox, L.furnace, S.furnace);
  // Light spilling on the ground in front of the inn's door and under the street's lamps.
  g.globalAlpha = 0.14;
  g.fillStyle = '#ffb14a';
  g.fillRect(X(L.door.x - 8), FEET, L.door.w + 16, 6);
  for (const l of L.lamps) g.fillRect(X(l.x - 9), FEET, 18, 5);
  g.globalAlpha = 1;
}

/**
 * The Town's people against their fronts (those on screen at `ox`), into `list`: the blacksmith hammering, the others
 * idle, the emissary only where the zone has a faction. With `named`, their titles into `plates` (the `picked` one's in gold).
 */
export function townPeople(
  g: Ctx2D, game: Game, zoneId: string, now: number, ox: number, list: Layer[], plates: Plate[],
  o: { named: boolean; picked: TownSpot | null },
): void {
  const X = (wx: number) => Math.round(wx) - ox;
  const L = townOf(game, zoneId);
  const rep = factionOfZone(game);
  const masters = flyerMasters(game);
  for (const spot of SPOT_ORDER) {
    // A zone without a faction has no emissary.
    if (spot === 'emissary' && !rep) continue;
    // The dummy is nobody's (the yard draws it: render/dummy-yard.ts).
    if (spot === 'dummy') continue;
    const x = X(L.spots[spot]);
    if (x < -20 || x > W + 20) continue;
    const id = NPC[spot];
    // The class trainer is of the hero's class: its outfit, its color, its weapon.
    // (Its race is the zone's people's when that race plays the class, else mateLook's: always a pair Classic has, so its baked sheet exists.)
    const spec = spot === 'trainer'
      ? mateSpec(game.content, { cls: game.player.cls, role: game.hero.role, ...trainerLook(game.content, zoneById(game.content, zoneId)!, game.hero.race.id, `${zoneId}:${id}`, game.player.cls) })
      : npcSpec(id as NpcRole, zoneRace(game.content, zoneById(game.content, zoneId)!, game.hero.race.id, `${zoneId}:${id}`));
    const pose: Pose = spot === 'forge' ? 'craft' : 'idle';
    const frame = spot === 'forge' ? hammerFrame(now) : 0;
    list.push({
      feet: FEET,
      draw: () => {
        shadow(g, x, FEET);
        drawActor(g, spec, pose, frame, x, FEET, { left: true });
        if (spot === 'forge') sparks(g, now, X(L.anvil.x), L.anvil.top - 1);
      },
    });
    if (o.named) plates.push({ key: `npc:${id}`, name: townTitle(spot, spec.gender, masters, `${className(game.content, game.player.cls, 'm').toLowerCase()}s`), col: spot === o.picked ? PICKED : OTHER, kind: 'npc', x, y: headTop(spec, FEET) });
  }
}

/** The steed in the stables' stall: the hero's race's mount of the tier they own, else its first. */
const stallOf = (game: Game): number => {
  const race = raceById(game.content, game.player.race);
  if (!race) throw new Error(`The race ${game.player.race} is not one of the base's`);
  return race.mountDisplays[Math.max(1, game.player.mount) - 1];
};

/**
 * The Town's beasts (those on screen at `ox`), into `list`: the hero's race's mount in the stables' stall, and the zone's
 * flyer on the perch, facing the street, hovering on its wings; a second one by it with `flyer2`, none with
 * `flyerAway` (they are flying: render/town-flight.ts draws them with their riders).
 */
export function townBeasts(g: Ctx2D, game: Game, now: number, ox: number, list: Layer[], o: { flyerAway?: boolean; flyer2?: boolean } = {}): void {
  const X = (wx: number) => Math.round(wx) - ox;
  const L = townOf(game, game.zoneDef().id);
  const sx = X(L.stall);
  const mount = stallOf(game);
  if (sx > -20 && sx < W + 20) {
    list.push({
      feet: FEET - 0.5,
      draw: () => {
        shadow(g, sx + 2, FEET, Math.min(40, Math.max(18, Math.round(steedWidth(mount) * 0.7))));
        drawSteed(g, mount, 'idle', frameByTime(now, steedClip(mount, 'idle').ms), sx, FEET, { left: true });
      },
    });
  }
  if (o.flyerAway) return;
  const flyer = flyerOf(game).display;
  (o.flyer2 ? [L.perchX, L.perchX2] : [L.perchX]).forEach((wx, i) => {
    const x = X(wx);
    if (x < -40 || x > W + 40) return;
    const frame = frameByTime(now, steedClip(flyer, 'idle').ms, i);
    list.push({
      // The second one (west of the first) in front of it.
      feet: L.perch.top - 0.5 + i * 0.1,
      draw: () => {
        flyerShadow(g, x, L.perch.top, 1, steedWidth(flyer));
        drawSteed(g, flyer, 'idle', frame, x, L.perch.top, { left: true });
      },
    });
  });
}

/**
 * The night (`p` 0..1 of the stay): fade in, the group lands by hearthstone right of the inn's door and walks to it,
 * lining up in front; the Town window may open at SHOP_AT (the sim waits there, `now` goes on): the hero walks to
 * whoever's tab is open (`v.townTab`) and the street scrolls to put them on the stage. Once it shuts, everyone goes
 * in, the bedroom goes dark and snores, dawn warms the sky, the group walks out east, fade out. `order` is the party
 * as the zone scene lines it up (leader first). Fills `v.plates` while the window is open: the hero's name, the
 * Town's people's titles (the picked one's in gold).
 */
export function drawInnStay(g: Ctx2D, game: Game, order: readonly Mate[], now: number, p: number, v: TownStage, yard: Yard): void {
  v.fx.begin(now, 'inn');
  const zoneId = game.zoneDef().id;
  const L = townOf(game, zoneId);
  const T = v.town;
  const tab = v.townTab;
  // The training dummy's fight plays on the street (the yard steps the effects with it); else the effects just age.
  const fight = yard.fighting(game, tab);
  if (!fight) v.fx.step(null, []);
  const me = Math.max(0, order.findIndex((m) => m.me));
  // The view: before the window opens, the inn where it always stood and the hero in the line; while it is open, both
  // move toward the picked one in real time; once it shuts, they stay as it left them, and the group goes back in.
  if (T.at < 0) Object.assign(T, { ox: L.ox, hero: lineX(L, me) });
  const dt = clamp(now - T.at, 0, MAX_DT);
  T.at = now;
  if (!tab || fight) walkTown(T, null, 0, 0, 0);
  if (fight) Object.assign(T, { ox: stageOx(L, 'dummy'), hero: heroSpot(L, 'dummy') });
  else if (tab) {
    walkTown(T, tab, heroSpot(L, tab), stageOx(L, tab), dt);
  } else if (p < SHOP_AT) Object.assign(T, { ox: L.ox, hero: lineX(L, me) });
  const going = clamp((p - SHOP_AT) / (IN_AT - SHOP_AT), 0, 1);
  const ox = Math.round(clamp(tab || p < SHOP_AT ? T.ox : T.ox + (L.ox - T.ox) * smooth(going), OX_MIN, L.width - W));
  const X = (wx: number) => Math.round(wx) - ox;

  // The street; dawn warms the sky while they sleep, the bedroom dark and snoring.
  drawStreet(g, game, zoneId, now, ox, {
    dawn: clamp((p - IN_AT) / (OUT_AT - IN_AT), 0, 1),
    bedroomDark: p > IN_AT && p < OUT_AT,
    snoreA: clamp(Math.min(p - IN_AT, OUT_AT - p) / 0.06, 0, 1),
    fxNow: v.fx.time,
  });

  // The group: it lands right of the door, walks to it and lines up; the hero goes to whoever's tab is open; then in
  // through the door (the leader first), and out of it at dawn, east toward the hunting grounds.
  const placed: Placed[] = [];
  order.forEach((m, k) => {
    const feet = LINE_FEET[k % LINE_FEET.length];
    const spec = specOf(game, m);
    // The legs by the ground covered: a baked hero's own stride, a painted one's `painted` px a frame.
    const st = (walked: number, painted = STRIDE_PX) => stride(walked, k, strideOf(spec.sheet, painted));
    const at = (x: number, pose: Pose = 'idle', frame = 0, left = true, door = false) => placed.push({ m, spec, x, feet, pose, frame, left, door });
    if (p < 0.1) return;
    if (p < SHOP_AT || (tab && !m.me)) {
      const q = clamp((p - 0.14) / 0.26, 0, 1);
      const x = landX(L, k) + (lineX(L, k) - landX(L, k)) * q;
      if (q > 0 && q < 1) at(x, 'walk', st(landX(L, k) - x));
      else at(x);
    } else if (tab) {
      const to = heroSpot(L, tab);
      if (T.hero !== to) at(T.hero, 'walk', st(T.hero), to < T.hero);
      else at(T.hero, 'idle', 0, false);
    } else if (p < IN_AT) {
      const from = m.me ? T.hero : lineX(L, k);
      const d = L.doorCx - from;
      const s = Math.min(Math.abs(d), Math.max(450, Math.abs(d) / (IN_AT - SHOP_AT)) * (p - SHOP_AT));
      if (s < Math.abs(d)) at(from + Math.sign(d) * s, 'walk', st(s), d < 0, Math.abs(d) - s < 14);
    } else if (p >= OUT_AT) {
      const s = (p - OUT_AT - k * 0.03) * TOWN_WALK_OUT;
      if (s > 0) at(L.doorCx + s, 'walk', st(s), false, s < 18);
    }
  });
  if (placed.some((a) => a.door)) {
    // The door open: its mark's width, down to the ground.
    const D = L.door;
    g.fillStyle = '#1a0f08';
    g.fillRect(X(D.x), D.y, D.w, FEET - D.y);
    g.fillStyle = '#ffb14a';
    g.fillRect(X(D.x + 3), D.y + 3, D.w - 6, FEET - D.y - 3);
    g.globalAlpha = 0.25;
    g.fillRect(X(D.x - 4), FEET, D.w + 8, 8);
    g.globalAlpha = 1;
  }

  // Everyone, back to front: the Town's people against their fronts, the group on the street.
  const named = !!tab;
  const plates: Plate[] = [];
  const list: Layer[] = [];
  townPeople(g, game, zoneId, now, ox, list, plates, { named, picked: tab });
  townBeasts(g, game, now, ox, list);
  // The training yard: the dummy at its spot, and the fight against it when one runs (the hero and their pet are then its own).
  const playing = yard.draw(g, game, now, ox, v, list, named, fight ? T.hero : null);
  /** Who is on the street this frame: their pets walk with them. */
  const shown: Placed[] = [];
  for (const a of placed) {
    if (playing && a.m.me) continue;
    const x = X(a.x);
    // They arrive by hearthstone at the start of the stay: each is hidden until its flash is white.
    const k = Math.max(0, order.indexOf(a.m));
    // (Home on foot, the stone on its cooldown: they walk in with no flash.)
    if (p < 0.2 && game.zone.walk <= 0 && !v.fx.hearthIn(a.m.name, X(landX(L, k)), LINE_FEET[k % LINE_FEET.length])) continue;
    shown.push(a);
    list.push({
      feet: a.feet,
      draw: () => {
        shadow(g, x, a.feet);
        drawActor(g, a.spec, a.pose, a.frame, x, a.feet, { left: a.left, lit: v.hover === a.m.name });
        // The plate's gold mark points at the hero while the window is open; the arrow does it the rest of the night.
        if (a.m.me && !named) heroArrow(g, x, headTop(a.spec, a.feet), now);
      },
    });
    if (named && a.m.me) {
      v.plates.push({
        key: a.m.name, name: game.player.name, col: classColor(game.content, a.m.cls), kind: 'mate', x, y: headTop(a.spec, a.feet),
        me: true, frame: game.group.indexOf(a.m), ...guildPlate(game, a.m),
      });
    }
  }
  townPets(g, game, shown, now, X, list);
  v.fx.draw(g, 'back');
  list.sort((a, b) => a.feet - b.feet).forEach((d) => d.draw());
  v.fx.draw(g, 'front');
  // The hero's name first, so it stays on their head; the titles step up out of its way.
  v.plates.push(...plates);
  if (p < 0.06) dither(g, 1 - p / 0.06, NIGHT);
  else if (p > 0.9) dither(g, (p - 0.9) / 0.1, NIGHT);
}
