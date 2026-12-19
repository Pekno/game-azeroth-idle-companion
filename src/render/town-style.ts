import { townInfo, type TownInfo, type TownPoint, type TownRect } from '../assets/sheets.ts';
import type { Content } from '../content/types.ts';
import { sideRace } from '../sim/hero.ts';
import { INN_DOOR_X, TOWN_FEET } from './stage.ts';

/*
 * The Town's architecture and its street. A Town takes the style of the race that serves the hero's side in that zone (the
 * race with the most of the side's service NPCs there, ZoneDef.townRaces; a side with nobody falls back to the side's own
 * races, sim/hero.ts sideRace), unless the zone has a style of its own (ZONE_STYLE). A style is a set of baked pieces
 * (tools/bake-models/town.json: the services' buildings and the street's props, src/assets/sheets/town/<style>.<piece>.png), the
 * buildings at 0.6 of the heroes' scale (town.json's buildingScale) and the furniture the heroes use at theirs; `townLayout` stands them along the street, left to right, and reads each one's marks (assets/sheets.ts TownInfo)
 * for everything the street plays on a building: who stands at whose door, which windows glow, where the furnace burns.
 */

/** Feet line of the Town's people, against their fronts; the pieces stand on the row above it. */
export const FEET = TOWN_FEET;
/** The row of a piece's lowest model pixel. */
const GROUND_ROW = FEET - 1;

/**
 * Who works at the Town, by the Town window's tab (ui/types.ts TownTab): the registrar is the guild's, the trainer the
 * hero's class's, the professions' master the gathering trades', the merchant sells the bags; the flight master has no tab
 * (nothing to buy), only a front. The training dummy (the Mannequin tab) is nobody's and has no building: a yard by the trainer's hall.
 */
export type TownSpot = 'inn' | 'forge' | 'merchant' | 'guild' | 'emissary' | 'quartermaster' | 'stables' | 'trainer' | 'dummy' | 'professions' | 'flight';
export const SPOT_ORDER: readonly TownSpot[] = ['professions', 'trainer', 'dummy', 'stables', 'forge', 'inn', 'merchant', 'guild', 'emissary', 'quartermaster', 'flight'];

/**
 * The pieces of a style: the nine services' (the guild's is the registrar), the street's dressing, the forge's anvil and the
 * services' shop signs (hung on their buildings at their `sign` mark: the top-left corner of the picture, its bracket, is at the mark).
 * The trainer's sign is the hero's class's, `classSign`: one more piece per class, whatever the hero.
 */
export const SERVICE_SIGNS = ['signInn', 'signForge', 'signMerchant', 'signRegistrar', 'signProfessions', 'signFlight'] as const;
export const TOWN_PIECES = ['professions', 'trainer', 'stables', 'forge', 'inn', 'merchant', 'registrar', 'emissary', 'flight', 'lamp', 'well', 'cart', 'signpost', 'fence', 'innsign', 'anvil', ...SERVICE_SIGNS] as const;
export type TownPiece = (typeof TOWN_PIECES)[number];
/**
 * The client's banners, one optional piece per case (hung from the `banners` mark, its middle top): the class trainer's, the registrar's, the emissary's.
 * A style in TOWN_BANNERS_NONE has none baked (the client has no banner for it, or it is not baked yet): nothing hangs there, never a drawn stand-in.
 * Every other style must have all three, and the street throws on a missing one.
 */
export const TOWN_BANNER_PIECES = { trainer: 'bannerTrainer', guild: 'bannerGuild', emissary: 'bannerEmissary' } as const;
export const TOWN_BANNERS_NONE: ReadonlySet<string> = new Set(['human', 'dwarf', 'dwarfWet', 'nightelf', 'orc', 'tauren', 'abandoned', 'goblin']);
/** The building each service sign hangs on (the stables and the emissary's tent have none, nor the quartermaster, who has no building). */
export const SIGN_ON: Readonly<Record<(typeof SERVICE_SIGNS)[number], TownPiece>> = {
  signInn: 'inn', signForge: 'forge', signMerchant: 'merchant', signRegistrar: 'registrar', signProfessions: 'professions', signFlight: 'flight',
};
/** The piece of the sign of a class's trainer: `sign` and the class's id without its accents (Prêtre: signPretre). */
export const classSign = (cls: string): string => `sign${cls.normalize('NFD').replace(/[̀-ͯ]/g, '')}`;
export const SERVICE_PIECE: Readonly<Record<Exclude<TownSpot, 'dummy' | 'quartermaster'>, TownPiece>> = {
  professions: 'professions', trainer: 'trainer', stables: 'stables', forge: 'forge', inn: 'inn', merchant: 'merchant', guild: 'registrar', emissary: 'emissary', flight: 'flight',
};

/** The style of each race's Town (the races of base.json and the npc races), and of the zones that have one of their own. */
export const RACE_STYLE: Readonly<Record<string, string>> = {
  humain: 'human', nain: 'dwarf', gnome: 'dwarf', 'elfe-de-la-nuit': 'nightelf', orc: 'orc', troll: 'orc', tauren: 'tauren', 'mort-vivant': 'abandoned', gobelin: 'goblin',
};
/** Loch Modan, the Wetlands, the Badlands, the Searing Gorge and the Hinterlands: the dwarves' wetlands architecture (mud and grass, not snow). */
export const ZONE_STYLE: Readonly<Record<string, string>> = {
  'zone:38': 'dwarfWet', 'zone:11': 'dwarfWet', 'zone:3': 'dwarfWet', 'zone:51': 'dwarfWet', 'zone:47': 'dwarfWet',
};

/**
 * The style of the Town of `zoneId` for a hero of `side`: the zone's own, else that of the race with the most of the side's
 * service NPCs there (the first of them on a tie), else that of the side's race the zone's key picks. `races` and `zones`
 * are the tables (the tests hand their own).
 */
export function townStyle(content: Content, zoneId: string, side: string, races: Readonly<Record<string, string>> = RACE_STYLE, zones: Readonly<Record<string, string>> = ZONE_STYLE): string {
  const own = zones[zoneId];
  if (own) return own;
  const zone = content.zones.find((z) => z.id === zoneId);
  const counts = Object.entries(zone?.townRaces[side as 'alliance' | 'horde'] ?? {}).filter(([, n]) => n > 0);
  let race = counts.reduce<[string, number] | null>((best, c) => (!best || c[1] > best[1] ? c : best), null)?.[0];
  if (!race) {
    const heroRace = content.races.find((r) => r.faction === side);
    if (!heroRace) throw new Error(`no race plays the side ${side}`);
    race = sideRace(content, heroRace.id, `${zoneId}:town`).race;
  }
  const style = races[race];
  if (!style) throw new Error(`the race ${race} has no Town style (render/town-style.ts RACE_STYLE)`);
  return style;
}

/** The key of a piece's picture and info. */
export const pieceKey = (style: string, piece: string): string => `${style}.${piece}`;

/** A piece stood on the street: its top-left corner on the street (world px) and its info. */
export interface Stood {
  key: string;
  piece: TownPiece;
  x: number;
  y: number;
  info: TownInfo;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
}

/** The street of one style, from the pieces' widths and marks: everything in world px (x along the street, y down the screen). */
export interface TownLayout {
  style: string;
  /** The pages open on this street (the inn and the flight master always). */
  open: ReadonlySet<TownSpot>;
  /** The street's length. */
  width: number;
  /** Every piece, in painting order. */
  stood: Stood[];
  /** Where each of the Town's people stands (their middle) on the street. */
  spots: Readonly<Partial<Record<TownSpot, number>>>;
  /** The inn's door, and its middle: where the group goes in and comes out. */
  door: Rect;
  doorCx: number;
  /** The inn's windows (they glow), the one that is the bedroom (its light goes out while the group sleeps), the chimneys (the inn's, the forge's, the professions'). */
  windows: Rect[];
  bedroom: Rect;
  chimneys: Point[];
  /** The forge: its furnace, its anvil's face (the hammer's head comes down on it, the sparks fly from it). */
  furnace: Rect | null;
  anvil: { x: number; top: number } | null;
  /** The services' signs, where their pictures' top-left corners go, and where the class trainer's sign goes (its piece is the hero's class's, classSign). */
  signs: Array<{ key: string; x: number; y: number }>;
  trainerSign: Point | null;
  /** The mount standing in the stables' stall. */
  stall: number | null;
  /** The lanterns' lights. */
  lamps: Point[];
  /** The flight master's perch: the roost's extent and the line the flyers' feet stand on, the first flyer's x, the second's. */
  perch: { x0: number; x1: number; top: number };
  perchX: number;
  perchX2: number;
  /** Where the banners hang (their middle top): the class trainer's, the registrar's, the emissary's. */
  banners: { trainer: Point | null; guild: Point | null; emissary: Point | null };
  /** The view's offset with the Town window shut: the inn's door at screen x INN_DOOR_X, where the inn always stood. */
  readonly ox: number;
}

/** The gaps between the services, with a lamp post in the middle of the wider ones. */
const GAP_LAMP = 44;
const GAP_PLAIN = 28;
const START = 60;
const END = 80;
/** Where the inn's keeper and the flight master stand against their pieces' door marks. */
/** The quartermaster stands this far east of the emissary (the hero a GAP to its left, between the two), with QM_CLEAR of room east of him before the street goes on. */
const QM_DX = 44;
const QM_CLEAR = 20;
const SHIFT: Readonly<Partial<Record<TownSpot, number>>> = { inn: -20, flight: -22 };
/** How far in front of the blacksmith (left of him) the anvil's face is. */
const ANVIL_DX = 18;
/** The stable's mount beside its master. */
const STALL_DX = 28;
/** The training yard: the fence starts this far into it, the dummy stands at YARD_DUMMY (the hero a GAP to its left), the yard is at least YARD_W wide. */
const YARD_FENCE = 60;
const YARD_DUMMY = 92;
const YARD_W = 190;
/** The second flyer, west of the first. */
const PERCH_DX2 = 30;

const layouts = new Map<string, TownLayout>();
/** Every page of the Town window: the street of a Town that has them all. */
export const ALL_PAGES: readonly TownSpot[] = SPOT_ORDER.filter((s) => s !== 'flight');

/**
 * The street of `style` with the Town window's `pages` open (made once for the style and the open pages: every piece's info must be registered,
 * assets/sheets.ts initTownInfo). A page that is not open has no building, no sign, no banner and no person on the street; the inn's building
 * (the night's shelter, its door and marks) and the flight master's perch always stand. The quartermaster stands by the emissary's tent, which
 * stays up for him. Throws on a piece or a mark missing.
 */
export function townLayout(style: string, pages: readonly TownSpot[] = ALL_PAGES): TownLayout {
  const open = new Set<TownSpot>(['inn', 'flight']);
  for (const p of pages) open.add(p);
  const cacheKey = `${style}|${SPOT_ORDER.filter((s) => open.has(s)).join(',')}`;
  const hit = layouts.get(cacheKey);
  if (hit) return hit;
  const tent = open.has('emissary') || open.has('quartermaster');
  const stood: Stood[] = [];
  const at = {} as Record<TownPiece, Stood>;
  let x = START;
  const put = (piece: TownPiece, gap = 0): Stood => {
    const info = townInfo(pieceKey(style, piece));
    x += gap;
    const s: Stood = { key: pieceKey(style, piece), piece, x, y: GROUND_ROW - info.ground, info };
    stood.push(s);
    at[piece] = s;
    x += info.w;
    return s;
  };
  const lampIn = (from: number, to: number): void => {
    const info = townInfo(pieceKey(style, 'lamp'));
    stood.push({ key: pieceKey(style, 'lamp'), piece: 'lamp', x: Math.round((from + to) / 2 - info.ax), y: GROUND_ROW - info.ground, info });
  };
  /** A gap of `gap` px with a lamp post in it, or a plain one. */
  const between = (lamp: boolean): void => {
    const from = x;
    x += lamp ? GAP_LAMP : GAP_PLAIN;
    if (lamp) lampIn(from, x);
  };
  // The road in from the west: a signpost, a fence along it, the well, a cart.
  put('signpost');
  put('fence', 30);
  put('fence', 0);
  put('well', 50);
  put('cart', 20);
  x += 60;
  if (open.has('professions')) {
    put('professions');
    between(true);
  }
  if (open.has('trainer')) {
    put('trainer');
    between(false);
  }
  // The training yard: room for the hero and their pet, the dummy before a fence along its back.
  const yard = x;
  if (open.has('dummy')) {
    put('fence', YARD_FENCE);
    put('fence', 0);
    x = Math.max(x, yard + YARD_W);
    between(false);
  }
  if (open.has('stables')) {
    put('stables');
    put('fence', 14);
    put('fence', 0);
    between(false);
  }
  if (open.has('forge')) {
    put('forge');
    between(true);
  }
  put('inn');
  between(true);
  if (open.has('merchant')) {
    put('merchant');
    between(false);
  }
  if (open.has('guild')) {
    put('registrar');
    between(false);
  }
  const emissary = tent ? put('emissary') : null;
  // The quartermaster has no building: he stands beside the emissary's tent, which the street makes room for when it is narrower than that.
  const emDoor = emissary?.info.marks.door;
  if (emissary && emDoor) x = Math.max(x, Math.round(emissary.x + emDoor[0] + emDoor[2] / 2) + QM_DX + QM_CLEAR);
  if (tent) between(true);
  put('flight');
  x += END;

  const rect = (s: Stood, r: TownRect): Rect => ({ x: s.x + r[0], y: s.y + r[1], w: r[2], h: r[3] });
  const point = (s: Stood, p: TownPoint): Point => ({ x: s.x + p[0], y: s.y + p[1] });
  const need = <T>(s: { key: string }, what: string, v: T | undefined): T => {
    if (v === undefined) throw new Error(`the town piece ${s.key} has no ${what} mark (tools/bake-models/town.json)`);
    return v;
  };
  const doorOf = (piece: TownPiece): Rect => rect(at[piece], need(at[piece], 'door', at[piece].info.marks.door));

  const spots: Partial<Record<TownSpot, number>> = {};
  for (const spot of SPOT_ORDER) {
    if (!open.has(spot)) continue;
    if (spot === 'dummy') {
      spots.dummy = yard + YARD_DUMMY;
      continue;
    }
    if (spot === 'quartermaster') {
      const d = doorOf('emissary');
      spots.quartermaster = Math.round(d.x + d.w / 2 + (SHIFT.emissary ?? 0)) + QM_DX;
      continue;
    }
    const d = doorOf(SERVICE_PIECE[spot]);
    spots[spot] = Math.round(d.x + d.w / 2 + (SHIFT[spot] ?? 0));
  }
  const inn = at.inn;
  // The innkeeper's sign stands in front of the inn, right of the door.
  const door = doorOf('inn');
  const sign = townInfo(pieceKey(style, 'innsign'));
  stood.push({ key: pieceKey(style, 'innsign'), piece: 'innsign', x: Math.round(door.x + door.w + 14 - sign.ax), y: GROUND_ROW - sign.ground, info: sign });
  const windows = need(inn, 'windows', inn.info.marks.windows).map((w) => rect(inn, w));
  if (!windows.length) throw new Error(`the town piece ${inn.key} has no window`);
  // The bedroom is the window lowest on the street: the one that shows.
  const bedroom = windows.reduce((a, b) => (b.y > a.y ? b : a));
  const chimneys = (['inn', 'forge', 'professions'] as const).filter((p) => at[p]).map((p) => point(at[p], need(at[p], 'chimney', at[p].info.marks.chimney)));
  let furnace: Rect | null = null;
  let anvil: TownLayout['anvil'] = null;
  if (at.forge) {
    furnace = rect(at.forge, need(at.forge, 'furnace', at.forge.info.marks.furnace));
    // The anvil stands in front of the forge's door, its face under the hammer: the blacksmith's, a step from the hero.
    const anvilInfo = townInfo(pieceKey(style, 'anvil'));
    const strike = need({ key: pieceKey(style, 'anvil') }, 'strike', anvilInfo.marks.strike);
    const anvilX = Math.round(spots.forge! - ANVIL_DX - strike[0]);
    stood.push({ key: pieceKey(style, 'anvil'), piece: 'anvil', x: anvilX, y: GROUND_ROW - anvilInfo.ground, info: anvilInfo });
    anvil = { x: anvilX + strike[0], top: GROUND_ROW - anvilInfo.ground + strike[1] };
  }
  const signs = SERVICE_SIGNS.filter((k) => at[SIGN_ON[k]]).map((k) => {
    const on = at[SIGN_ON[k]];
    const p = point(on, need(on, 'sign', on.info.marks.sign));
    return { key: pieceKey(style, k), x: p.x, y: p.y };
  });
  const flight = at.flight;
  const perchMark = point(flight, need(flight, 'perch', flight.info.marks.perch));
  const lamps = stood.filter((s) => s.piece === 'lamp').map((s) => point(s, need(s, 'light', s.info.marks.light)));
  const banner = (piece: TownPiece): Point | null => (at[piece] ? point(at[piece], need(at[piece], 'banner', at[piece].info.marks.banner)) : null);
  const layout: TownLayout = {
    style,
    open,
    width: Math.round(x),
    stood,
    spots,
    door,
    doorCx: Math.round(door.x + door.w / 2),
    windows,
    bedroom,
    chimneys,
    furnace,
    anvil,
    signs,
    trainerSign: at.trainer ? point(at.trainer, need(at.trainer, 'sign', at.trainer.info.marks.sign)) : null,
    stall: spots.stables === undefined ? null : spots.stables + STALL_DX,
    lamps,
    perch: { x0: flight.x, x1: flight.x + flight.info.w, top: perchMark.y },
    perchX: Math.round(perchMark.x),
    perchX2: Math.round(perchMark.x) - PERCH_DX2,
    banners: { trainer: banner('trainer'), guild: banner('registrar'), emissary: open.has('emissary') ? banner('emissary') : null },
    // (Read at each use: INN_DOOR_X follows the view's width.)
    get ox(): number {
      return Math.max(0, Math.round(door.x + door.w / 2) - INN_DOOR_X);
    },
  };
  layouts.set(cacheKey, layout);
  return layout;
}
