import { REST_ICON, SCENE_DECOR, SCENE_PROPS, type SceneDecor, type SceneProps } from '../../src/assets/types.ts';
import { BAG_SIZES, bagFrameId } from '../../src/assets/frames.ts';
import { cut, inside, layer, paste, vstack, type Rect } from './atlas.ts';
import type { PixelizeOptions, Rgba } from './pixelize.ts';

/*
 * Where the client's pictures (tools/pixelize-client.ts → src/assets/client.json) find class icons, race faces,
 * faction icons, UI icons and art in the interface textures exported from the game client (paths relative to
 * local/client, as exported), and which icon of the icon folder each spell gets.
 * The game's own ids on the left, a texture rectangle (or an icon file) on the right.
 * local/client/ui.json can replace any entry, e.g. { "races": { "troll": { "cell": [2, 1] } } },
 * { "maps": { "zones": { "colors": 24 } } }, { "scenes": { "12": { "props": "plains" } } },
 * { "bar": { "micro:wAch": { "file": "buttons/ui-microbutton-ej-up.png" } } },
 * { "quest": { "questLog": { "colors": 16 } } }, { "backdrops": { "tooltipBorder": { "cell": 6 } } },
 * { "spells": { "Boule de feu": "spell_fire_fireball02" } } or { "fonts": { "friz": "fonts/frizqt___cyr.ttf" } }.
 */

/** A rectangle of a texture, and how to pixelize it. */
export interface Slice extends Partial<Pick<PixelizeOptions, 'size' | 'height' | 'colors' | 'crop' | 'transparent' | 'brightness' | 'opaque'>> {
  file: string;
  rect: Rect;
  /** Mirrored left to right once cut (the talent window's left arrow is the right one, as the client flips its texture coordinates). */
  flipX?: boolean;
}

/**
 * A vertical banner with slots, rebuilt with one slot per entry: the head part (first slot),
 * the repeat part as many times as needed, then the tail part (last slot). Rows are relative
 * to the rect; `slot` gives the slot side and its centre (x, and y within each part).
 */
export interface BannerSlice extends Slice {
  head: readonly [number, number];
  repeat: readonly [number, number];
  tail: readonly [number, number];
  slot: { x: number; side: number; head: number; repeat: number; tail: number };
}

/** How a whole picture is pixelized (it is never cropped, so the map frames stay aligned). */
export type MapArt = Partial<Pick<PixelizeOptions, 'size' | 'height' | 'colors'>>;

/** The world map, the zone maps and the hero's arrow on them. */
export interface MapsSpec {
  /** The world map, stitched from its tiles (layout in tools/lib/world-art.ts). */
  world: MapArt | null;
  /** Every Zone_<id>_….png of the folder. */
  zones: (MapArt & { dir: string }) | null;
  arrow: Slice | null;
}

/**
 * A zone's scene: its biome and decor, and whose vignette gives its colors. By zone id; a zone missing
 * from the table is a forest. `icon` (a file name, so a zone name) only goes in ui.json, never here.
 */
export interface SceneEntry {
  props?: SceneProps;
  decor?: SceneDecor | null;
  /** Another zone's id: take that zone's vignette (a zone without one of its own). */
  like?: number;
  /** The vignette to read (base name of a PNG in the icon folder), instead of the one matched by name. */
  icon?: string;
}

/** A picture with named areas (texture pixels, like `rect`): where the game lays things on it. */
export interface FrameSlice extends Slice {
  areas: Record<string, Rect>;
}

/**
 * A backdrop, as the game frames its tooltips and dialogs: its edge file (8 square cells in a row, put around an empty
 * middle by tools/lib/atlas.ts edgeNine), each cell pixelized to `cell` pixels.
 */
export interface BackdropSlice extends Partial<Pick<PixelizeOptions, 'colors' | 'brightness'>> {
  file: string;
  /** Pixels a cell becomes: how thick the border is. */
  cell: number;
  /** Texture pixels from the outer side to where the game starts the background (its backdrop insets). */
  inset: number;
}

export interface UiSpec {
  /** By class id (src/content/base.json). */
  classes: Record<string, Slice>;
  /** By race id (src/content/base.json). */
  races: Record<string, Slice>;
  /** Heroines' faces, by race id. */
  racesF: Record<string, Slice>;
  /** Medallions over the creation screen's race columns, by faction id. */
  factions: Record<string, Slice>;
  /** Small crests (character window), by faction id. */
  crests: Record<string, Slice>;
  /** By UI icon id: the client's UI icons (the game draws the other glyphs itself, src/assets/drawn.ts). */
  ui: Record<string, Slice>;
  /** The banner behind each faction's race column, by faction id. */
  banners: Record<string, BannerSlice>;
  /**
   * HUD unit frames: "playerFrame" (the hero), "partyFrame" (group members); areas portrait, name, hp, mana.
   * "petFrame" (the hunter's pet, no mana bar): portrait, name, hp.
   * Target frames by monster rank: "targetFrame" (normal, no mana bar), "targetFrameElite",
   * "targetFrameRareElite" (and "targetFrameRare" if ui.json adds one); they add a "level" area.
   */
  frames: Record<string, FrameSlice>;
  /**
   * The main menu bar, laid out by ui/menubar.ts: "actionBar" (areas slot1…slot12, pageUp, pageDown, page),
   * "xpBar" (area fill, under the frame), "microBar" (the panel behind the micro menu and the bag strip), the page arrows
   * "pageUp" and "pageDown", "endcap" (Classic's gryphon at each end, mirrored on the right),
   * "micro:<window id>", the micro menu's buttons ("micro:wChar" has a portrait area, "micro:wBag" an icon
   * area for "backpack"). Unlike unit frames, a piece may set a height: it is then stretched to it.
   */
  bar: Record<string, FrameSlice>;
  /**
   * The quest log, laid out by ui/quests.ts: "questLog" (the frame; areas portrait, title, close, tab, count,
   * list and listBar, detail (the readable parchment) and detailBar, button1…button3), "questBook" (the
   * portrait in its ring), "questTab" (the sort tab behind « Tout »), "questHighlight" (a quest's row,
   * tinted in its color) and "questReward" (an unknown reward's icon); the quest giver's frames (ui/giver.ts):
   * "questFrame" (areas portrait, title, close, detail and detailBar, button1…button3), "questBreak" (the divider
   * before the rewards) and "questPick" (the glow over the reward picked). Like the bar's pieces.
   */
  quest: Record<string, FrameSlice>;
  /**
   * The game's shared controls, for windows built on the client's frames, at their density: "panelButton"
   * (with "panelButtonDown" and "panelButtonOff"; 3-sliced to any width), "closeButton" (and "closeButtonDown"),
   * "minusButton" and "plusButton" (a header's fold), "scrollUp" and "scrollDown" (with their "…Off", nothing
   * more that way) and "scrollKnob". Then, for the windows drawn in HTML (ui/skin.ts): "checkBox" (with the
   * ticks "checkBoxCheck" and "checkBoxCheckOff", and the glow "checkBoxHighlight"),
   * "dialogButton" (with "dialogButtonDown" and "dialogButtonOff"), "dialogHeader" (a window's title plate),
   * "dropDown", "inputBox", and the item slots' glows "slotHighlight" (hovered) and "slotChecked" (picked); the
   * mouse "cursor" (ui/cursor.ts); the merchant's "merchantLabel" (the plate behind a good's name and price, 3-sliced);
   * the loot window's "lootSkull" (in its ring). The glue screens' controls (login, character select): "gluePanelButton",
   * "glueBigButton" (each with its states and glows), "glueEditBox", "glueCheckBox" (and its tick, pressed and glow), "charSelectHi",
   * "rotateRight" (and "rotateRightDown"), "wowLogo" and "glueTooltipBg". Like the bar's pieces.
   */
  widgets: Record<string, FrameSlice>;
  /** Tooltips' and dialogs' borders: "tooltipBorder", "dialogBorder", "dialogGoldBorder". */
  backdrops: Record<string, BackdropSlice>;
  /**
   * The windows' frames, laid out by their views like the quest log: "charFrame" (ui/character.ts), "guildFrame"
   * (ui/guild.ts), "lfgFrame" (ui/finder.ts), "mapFrame" (ui/worldmap.ts, at the map pictures' density), "scoreFrame"
   * (the end-of-run summary) and "merchantFrame" (ui/town.ts, the Town window: areas portrait, title, close, head, body,
   * foot, plate and money) and "lootFrame" (ui/loot-window.ts: areas portrait, title, close, row1…row4 and nav).
   * Like the bar's pieces.
   */
  windows: Record<string, FrameSlice>;
  /**
   * The bag window (B): "bagFrame", the game's backpack (its bag in the ring); areas title, close, slot1…slot16
   * and money. Then the worn bags' windows, "bag<cells>Frame" for each size of BAG_SIZES (4, 6… 20; areas portrait,
   * title, close and slot1…slot<cells> in reading order, the ring empty). Like the bar's pieces.
   */
  bag: Record<string, FrameSlice>;
  /** The shared rest spell's icon, by its name (src/content/base.json `restAbility`): the base name of a PNG in the icon folder. */
  spells: Record<string, string>;
  maps: MapsSpec;
  /** Zone scenes, by zone id of the world (the number in "zone:<id>"). */
  scenes: Record<string, SceneEntry>;
  /** The client's fonts by font id (src/assets/client.ts FONTS): the font file, as exported. Copied as they are. */
  fonts: Record<string, string>;
}

const CREATE = 'glues/charactercreate/ui-charactercreate-';
const PORTRAIT: Partial<Slice> = { size: 16, colors: 12, crop: 0.1 };

/** One 64×64 cell of a grid texture. */
const cell = (file: string, col: number, row: number): Slice => ({ file, rect: [col * 64, row * 64, 64, 64], ...PORTRAIT });

// Rows 0-1 of the race texture; rows 2-3 hold the same faces for heroines.
const RACES: Record<string, [number, number]> = {
  humain: [0, 0], nain: [1, 0], gnome: [2, 0], 'elfe-de-la-nuit': [3, 0],
  tauren: [0, 1], 'mort-vivant': [1, 1], troll: [2, 1], orc: [3, 1],
};
const raceCells = (dy: number) => Object.fromEntries(Object.entries(RACES).map(([id, [c, r]]) => [id, cell(`${CREATE}races.png`, c, r + dy)]));

/** A banner of the banner texture: 4 slots of about 53 rows, then the tail. */
const banner = (x: number, h: number): BannerSlice => ({
  file: `${CREATE}banners.png`,
  rect: [x, 0, 64, h],
  size: 18,
  colors: 12,
  crop: 0,
  transparent: true,
  head: [0, 57],
  repeat: [57, 110],
  tail: [163, h],
  slot: { x: 31, side: 38, head: 32, repeat: 27, tail: 24 },
});

const FRAME = 'characterframe/ui-player-portrait.png';

/** The same biome for a few zones. */
const biome = (props: SceneProps, decor: SceneDecor | null, ids: number[]): Array<[string, SceneEntry]> => ids.map((id) => [String(id), decor ? { props, decor } : { props }]);
const CREST: Partial<Slice> = { size: 16, colors: 10, crop: 0, transparent: true };

/** A group loot button (dice, coin, pass): 32×32, kept whole so the three sit alike; 16 px keeps the dice's pips. */
const groupLoot = (name: string): Slice => ({ file: `buttons/ui-grouploot-${name}-up.png`, rect: [0, 0, 32, 32], size: 16, colors: 10, crop: 0, transparent: true });

/** A role icon of the group finder's strip (leader, DPS, tank, healer): 16×16 cells, kept at their size. */
const lfgRole = (i: number): Slice => ({ file: 'lfgframe/lfgrole.png', rect: [i * 16, 0, 16, 16], size: 16, colors: 12, crop: 0, transparent: true });

/** An item icon of the icon folder as a UI icon, its bevel left out and at an item icon's size (the bag's road cells). */
const itemLike = (name: string): Slice => ({ file: `icons/${name}.png`, rect: [5, 5, 54, 54], size: 16, colors: 10, crop: 0, transparent: false });

/** An icon on a transparent ground (a minimap marker, a quest tag, a mark), a square of its texture (or a rectangle, its height kept in proportion), `size` pixels wide. */
const glyph = (file: string, rect: Rect, size: number, colors = 10): Slice => ({ file, rect, size, colors, crop: 0, transparent: true });
/** A whole 32×32 minimap marker (the round vignettes: chest, skull, shield, the innkeeper). */
const MARKER: Rect = [0, 0, 32, 32];
/** The minimap's object icons (loot bags, a cart…), the world quests' type icons, the quest tags (18-px cells). */
const OBJECT_ICONS = 'minimap/objecticonsatlas.png';
const WORLD_QUEST = 'questframe/worldquest.png';
const QUEST_TAGS = 'questframe/questtypeicons.png';
/** The minimap's quest marks (32-px cells: the dots, then the yellow, blue and green « ! » and « ? »). */
const QUEST_MARKS = 'minimap/tracking/objecticons.png';

/** A coin of the money frame: the 15×14 coin of its 16×16 texture, 8 px square, about the size of the digits beside it. */
const coin = (metal: string): Slice => ({ file: `moneyframe/ui-${metal}icon.png`, rect: [0, 1, 15, 14], size: 8, height: 8, colors: 8, crop: 0, transparent: true });

/**
 * A dragon target frame (elite, rare elite): bars on the left, the portrait ring, the level in the black orb
 * under it. Its size keeps the player frame's density (80 px for 196), so both rings come out the same size.
 */
const dragonFrame = (file: string): FrameSlice => ({
  file: `targetingframe/ui-targetingframe-${file}.png`,
  rect: [26, 2, 229, 97],
  size: 93,
  colors: 12,
  crop: 0,
  transparent: true,
  areas: { portrait: [156, 19, 51, 51], name: [32, 25, 113, 14], hp: [32, 44, 113, 6], mana: [32, 55, 114, 6], level: [194, 56, 19, 19] },
});

const BAR = 'mainmenubar/mainmenubar.png';
/**
 * The XP bar's frame at the bar's width: the atlas's 806-texel strip (a tick every 40, 20 bubbles) with its middle repeated five
 * times, 1006 texels, 25 bubbles. The seam cuts fall between two ticks (the first at x 64..68), where the strip is plain.
 */
const XP_WIDE = 'mainmenubar/xpbar-wide.png';
/** The micro menu's dark panel at the width of ten buttons and the bag strip: the atlas's 297-texel panel with its middle repeated, 453. */
const MICRO_WIDE = 'mainmenubar/microbar-wide.png';
/** The main menu bar's pieces: 3 texture pixels per pixel, like the unit frames' screen density. */
export const BAR_ART: Partial<Slice> = { colors: 12, crop: 0, transparent: true };

/** A micro menu button: the visible part of a 32×64 button texture, 10×13 pixels. */
const micro = (file: string): FrameSlice => ({ file: `buttons/${file}`, rect: [0, 23, 32, 41], size: 10, height: 13, ...BAR_ART, areas: {} });

/** n square slots in a row, `pitch` apart, as areas slot1…slotN. */
const slotRow = (x: number, y: number, pitch: number, side: number, n: number): Record<string, Rect> =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`slot${i + 1}`, [x + i * pitch, y, side, side] as const]));

/** How a spell's icon is pixelized: 12 pixels, a little less than an item's, to sit in an action bar slot. */
export const SPELL_ICON: Partial<PixelizeOptions> = { size: 12, colors: 10, crop: 0.08 };

/**
 * A frame the client draws in quarters (`prefix` + top-left, top-right, bottom-left, bottom-right): 256 + 128 wide, 256 + 256
 * tall (the quest log, the paper doll, the merchant).
 */
const quarters = (prefix: string, parts: readonly [string, string, string, string]): ReadonlyArray<readonly [string, number, number]> =>
  parts.map((p, i) => [`${prefix}${p}.png`, (i % 2) * 256, Math.floor(i / 2) * 256] as const);

/** A part of a composite texture: a file (or `rect` of it, a piece of an atlas) drawn at x, y. */
export type CompositePart = readonly [file: string, x: number, y: number, rect?: Rect];

/** The merchant frame's repeated strip: its x and width in the left quarters (inside the grey plate, x 20..179). */
const MERCHANT_STRIP = [96, 63] as const;
/** How much wider than the client's the merchant frame is drawn (a whole number of strips), for the Town's eight tabs. */
const MERCHANT_WIDEN = 189;
/** The merchant frame's repeated band: its y and height in the top quarters (the body's dark field, between straight side borders). */
const MERCHANT_BAND = [200, 30] as const;
/** How much taller than the client's the merchant frame is drawn (a whole number of bands), for the innkeeper's restock under her goods. */
const MERCHANT_LENGTHEN = 30;

/**
 * Rows `y`..`y + h` of the merchant frame's top or bottom quarters, drawn at `at`, widened: the left quarter up to the
 * end of its strip, the strip again (MERCHANT_WIDEN / its width times), the rest of the left quarter, the right one.
 */
function merchantRows(half: 'top' | 'bot', y: number, h: number, at: number): CompositePart[] {
  const file = (side: string) => `merchantframe/ui-merchant-${half}${side}.png`;
  const [sx, sw] = MERCHANT_STRIP;
  const cut = sx + sw;
  const strips = Array.from({ length: MERCHANT_WIDEN / sw }, (_, i): CompositePart => [file('left'), cut + sw * i, at, [sx, y, sw, h]]);
  return [[file('left'), 0, at, [0, y, cut, h]], ...strips, [file('left'), cut + MERCHANT_WIDEN, at, [cut, y, 256 - cut, h]], [file('right'), 256 + MERCHANT_WIDEN, at, [0, y, 128, h]]];
}

/** The guild frame's repeated strip: its x and width in the left quarters (inside the dark field, clear of the ring and the title's ornaments). */
const GUILD_STRIP = [96, 120] as const;
/** How much wider than the client's the guild frame is drawn (a whole number of strips), for the roster beside its detail pane. */
const GUILD_WIDEN = 240;
/** The guild frame's repeated band: its y and height in the top quarters (the list field, between straight side rims). */
const GUILD_BAND = [150, 30] as const;
/** How much taller than the client's the guild frame is drawn (a whole number of bands), for a longer roster. */
const GUILD_LENGTHEN = 30;
/** The button patch laid over the guild frame's three wells: its rect in the texture (clear of the notched right end) and the span it covers in the composite. */
const GUILD_PATCH = [37, 14, 187, 25] as const;
const GUILD_WELLS = [23, 150, 584] as const;

/**
 * Rows `y`..`y + h` of the guild frame's top or bottom quarters, drawn at `at` (the bottom ones `ox` right of the top's),
 * widened like the merchant's: the left quarter up to the end of its strip, the strip again, the rest, the right one.
 */
function guildRows(half: 'top' | 'bot', y: number, h: number, at: number): CompositePart[] {
  const top = half === 'top';
  const left = top ? 'friendsframe/ui-friendsframe-topleft.png' : 'friendsframe/guildframe-botleft.png';
  const right = top ? 'friendsframe/ui-friendsframe-topright.png' : 'friendsframe/guildframe-botright.png';
  const ox = top ? 0 : 4;
  const [sx, sw] = GUILD_STRIP;
  const cut = sx + sw;
  const strips = Array.from({ length: GUILD_WIDEN / sw }, (_, i): CompositePart => [left, ox + cut + sw * i, at, [sx, y, sw, h]]);
  return [[left, ox, at, [0, y, cut, h]], ...strips, [left, ox + cut + GUILD_WIDEN, at, [cut, y, 256 - cut, h]], [right, ox + 256 + GUILD_WIDEN, at, [0, y, 128, h]]];
}

/** The talent frame's repeated band: its y and height in the top quarters (the dark field, between straight side borders). */
const TALENT_BAND = [150, 28] as const;
/** How much taller than the client's the talent frame is drawn (a whole number of bands): the client's 1.12 frame scrolls its 7 tiers, ours shows the whole 320×384 tree, a line of points and the buttons. */
const TALENT_LENGTHEN = 56;
/** Rows `y`..`y + h` of the talent frame's top quarters (the character sheet's), drawn at `at`. */
const talentTop = (y: number, h: number, at: number): CompositePart[] => [
  ['paperdollinfoframe/ui-character-general-topleft.png', 0, at, [0, y, 256, h]],
  ['paperdollinfoframe/ui-character-general-topright.png', 256, at, [0, y, 128, h]],
];

/** The trade-skill frame's two repeated strips, in its left quarter: the list field's (x 106..154, clear of the bottom plates' ends) and the detail pane's (x 200..248, inside the third plate), each a column that runs straight from the title bar to the bottom plates. */
const TRADE_LIST = [106, 48] as const;
const TRADE_PANE = [200, 48] as const;
/** How much wider than the client's the trade-skill frame is drawn (a whole number of strips): the list's names, the detail's reagents. */
const TRADE_LIST_WIDEN = 144;
const TRADE_PANE_WIDEN = 96;

/**
 * Rows `y`..`y + h` of the trade-skill frame's top or bottom quarters, drawn at `at`, widened in two places like the merchant's: the left
 * quarter up to the end of the list strip, the strip again (TRADE_LIST_WIDEN / its width times), on up to the end of the pane strip, that again,
 * the rest of the quarter, then the right one.
 */
function tradeRows(half: 'top' | 'bot', y: number, h: number, at: number): CompositePart[] {
  const file = (side: string) => `tradeskillframe/ui-tradeskill-${half}${side}.png`;
  const [lx, lw] = TRADE_LIST;
  const [px, pw] = TRADE_PANE;
  const lcut = lx + lw;
  const pcut = px + pw;
  const lists = Array.from({ length: TRADE_LIST_WIDEN / lw }, (_, i): CompositePart => [file('left'), lcut + lw * i, at, [lx, y, lw, h]]);
  const panes = Array.from({ length: TRADE_PANE_WIDEN / pw }, (_, i): CompositePart => [file('left'), pcut + TRADE_LIST_WIDEN + pw * i, at, [px, y, pw, h]]);
  return [
    [file('left'), 0, at, [0, y, lcut, h]],
    ...lists,
    [file('left'), lcut + TRADE_LIST_WIDEN, at, [lcut, y, pcut - lcut, h]],
    ...panes,
    [file('left'), pcut + TRADE_LIST_WIDEN + TRADE_PANE_WIDEN, at, [pcut, y, 256 - pcut, h]],
    [file('right'), 256 + TRADE_LIST_WIDEN + TRADE_PANE_WIDEN, at, [0, y, 128, h]],
  ];
}

/** The durability figure's pieces in `durability/ui-durability-icons.png` (the client tints each one by its slot's state). */
const DUR = 'durability/ui-durability-icons.png';

/**
 * Textures the client draws from several files, put together as it lays them out (each part at its x, y),
 * so the spec cuts them like any other texture, by these names.
 */
export const COMPOSITES: Record<string, ReadonlyArray<CompositePart>> = {
  // The main menu bar's XP strip at the width of the whole bar: its left end, six of the 40-texel units between two seams (one of the
  // strip's own and five more), the rest of the strip up to its right end.
  [XP_WIDE]: [
    [BAR, 0, 0, [23, 0, 63, 16]],
    ...Array.from({ length: 6 }, (_, i): CompositePart => [BAR, 63 + 40 * i, 0, [86, 0, 40, 16]]),
    [BAR, 303, 0, [126, 0, 703, 16]],
  ],
  // The dark panel under the micro menu and the bag strip: its left end, its plain 24-texel middle (x 448..472) seven times and 12 texels more, its right end.
  [MICRO_WIDE]: [
    [BAR, 0, 0, [311, 212, 137, 44]],
    ...Array.from({ length: 7 }, (_, i): CompositePart => [BAR, 137 + 24 * i, 0, [448, 212, 24, 44]]),
    [BAR, 305, 0, [448, 212, 12, 44]],
    [BAR, 317, 0, [472, 212, 136, 44]],
  ],
  // The character select's info panel, in quarters like the quest log's (the right ones are 64 wide), 320×512.
  'glues/characterselect/glues-infopanel.png': quarters('glues/characterselect/glues-infopanel-', ['topleft', 'topright', 'botleft', 'botright']),
  // The quest log's four quarters, 384×512.
  'questframe/ui-questlog.png': [
    ['questframe/ui-questlog-topleft.png', 0, 0],
    ['questframe/ui-questlog-topright.png', 256, 0],
    ['questframe/ui-questlog-botleft.png', 0, 256],
    ['questframe/ui-questlog-botright.png', 256, 256],
  ],
  // The quest giver's dialog (the details and the reward frames), its quarters like the quest log's, the button wells'
  // bottom halves, 384×512.
  'questframe/ui-questdetails.png': [
    ['questframe/ui-questdetails-topleft.png', 0, 0],
    ['questframe/ui-questdetails-topright.png', 256, 0],
    ['questframe/ui-questdetails-botleft-buttons.png', 0, 256],
    ['questframe/ui-questdetails-botright-buttons.png', 256, 256],
  ],
  // The sort tab: its two 8-px ends around the middle, which the game stretches to 38 px (cut from its 64 here).
  'questframe/ui-questlogsorttab.png': [
    ['questframe/ui-questlogsorttab-left.png', 0, 0],
    ['questframe/ui-questlogsorttab-middle.png', 8, 0],
    ['questframe/ui-questlogsorttab-right.png', 46, 0],
  ],
  // The character sheet's paper doll, its quarters like the quest log's, 384×512.
  'paperdollinfoframe/ui-character-charactertab.png': quarters('paperdollinfoframe/ui-character-charactertab-', ['l1', 'r1', 'l2', 'r2']),
  // The spellbook's panel (P), its quarters like the quest log's (the right ones are 128 wide), 384×512.
  'spellbook/ui-spellbookpanel.png': quarters('spellbook/ui-spellbookpanel-', ['topleft', 'topright', 'botleft', 'botright']),
  // The merchant frame (the Town window), its quarters like the quest log's, widened by MERCHANT_WIDEN for the Town's
  // tabs (a strip of its left quarters, where everything runs straight across: the title bar, the stone band, the body,
  // the grey plate, drawn again after them, the rest pushed right) and lengthened by MERCHANT_LENGTHEN for the
  // innkeeper's restock (a band of the body's rows drawn again under them, the rest pushed down).
  'merchantframe/ui-merchant.png': [
    ...merchantRows('top', 0, MERCHANT_BAND[0] + MERCHANT_BAND[1], 0),
    ...Array.from({ length: MERCHANT_LENGTHEN / MERCHANT_BAND[1] }, (_, i) => merchantRows('top', MERCHANT_BAND[0], MERCHANT_BAND[1], MERCHANT_BAND[0] + MERCHANT_BAND[1] * (i + 1))).flat(),
    ...merchantRows('top', MERCHANT_BAND[0] + MERCHANT_BAND[1], 256 - MERCHANT_BAND[0] - MERCHANT_BAND[1], MERCHANT_BAND[0] + MERCHANT_BAND[1] + MERCHANT_LENGTHEN),
    ...merchantRows('bot', 0, 256, 256 + MERCHANT_LENGTHEN),
  ],
  // The social frame's top over the guild's bottom, 388×512. Every friends frame bottom draws its border 4 pixels
  // left of the top's (10→348 against 14→352), so it goes 4 pixels right, where its border meets the top's. The top's
  // scroll bar well stops at its last row and the guild's bottom has none: the client lays its scroll bar texture over
  // it, so the bottom piece of UI-Character-ScrollBar (its right half, the down button's box at its foot) carries the
  // well on from there, on the top's rims (x 323), its box closing it over the line under the list (336). 27 pixels of
  // it: the guild's bottom draws its own right rim (344-349), which the piece's would cover.
  // Widened by GUILD_WIDEN and lengthened by GUILD_LENGTHEN like the merchant frame (a strip of the left quarters
  // drawn again where every band runs straight across, a band of the list field's rows drawn again, the rest pushed
  // right and down; the scroll bar piece moves with the right side). The bottom band's three wells are not repeated:
  // the client lays its flat stone slab (UI-FriendsFrame-ButtonsPatch) over that band itself, so the slab is tiled
  // over the wells, from rim to rim, for the window's own buttons to sit on.
  'friendsframe/ui-guildframe.png': [
    ...guildRows('top', 0, GUILD_BAND[0] + GUILD_BAND[1], 0),
    ...Array.from({ length: GUILD_LENGTHEN / GUILD_BAND[1] }, (_, i) => guildRows('top', GUILD_BAND[0], GUILD_BAND[1], GUILD_BAND[0] + GUILD_BAND[1] * (i + 1))).flat(),
    ...guildRows('top', GUILD_BAND[0] + GUILD_BAND[1], 256 - GUILD_BAND[0] - GUILD_BAND[1], GUILD_BAND[0] + GUILD_BAND[1] + GUILD_LENGTHEN),
    ...guildRows('bot', 0, 256, 256 + GUILD_LENGTHEN),
    ...Array.from({ length: Math.ceil((GUILD_WELLS[2] - GUILD_WELLS[0]) / GUILD_PATCH[2]) }, (_, i): CompositePart => {
      const x = GUILD_WELLS[0] + GUILD_PATCH[2] * i;
      return ['friendsframe/ui-friendsframe-buttonspatch.png', x, 256 + GUILD_LENGTHEN + GUILD_WELLS[1], [GUILD_PATCH[0], GUILD_PATCH[1], Math.min(GUILD_PATCH[2], GUILD_WELLS[2] - x), GUILD_PATCH[3]]];
    }),
    ['paperdollinfoframe/ui-character-scrollbar.png', 321 + GUILD_WIDEN, 256 + GUILD_LENGTHEN, [33, 27, 27, 80]],
  ],
  // The talent frame (N): the character sheet's top over the talent frame's bottom, lengthened by TALENT_LENGTHEN like the guild's (a band of the
  // dark field's rows drawn again, the rest pushed down) so the 7 tiers of a tree and its whole background fit without the client's scroll bar.
  'talentframe/ui-talentframe.png': [
    ...talentTop(0, TALENT_BAND[0] + TALENT_BAND[1], 0),
    ...Array.from({ length: TALENT_LENGTHEN / TALENT_BAND[1] }, (_, i) => talentTop(TALENT_BAND[0], TALENT_BAND[1], TALENT_BAND[0] + TALENT_BAND[1] * (i + 1))).flat(),
    ...talentTop(TALENT_BAND[0] + TALENT_BAND[1], 256 - TALENT_BAND[0] - TALENT_BAND[1], TALENT_BAND[0] + TALENT_BAND[1] + TALENT_LENGTHEN),
    // Its left border sits 2 pixels left of the top's (10 against 12): pushed right, the right quarter drawn over its end.
    ['talentframe/ui-talentframe-botleft.png', 2, 256 + TALENT_LENGTHEN],
    ['talentframe/ui-talentframe-botright.png', 256, 256 + TALENT_LENGTHEN],
  ],
  // The trade-skill frame (the Métiers window, T), its quarters like the quest log's, widened for the list's names and the detail's reagents
  // (a strip of the left quarter drawn again where every row runs straight across, the rest pushed right).
  'tradeskillframe/ui-tradeskill.png': [...tradeRows('top', 0, 256, 0), ...tradeRows('bot', 0, 256, 256)],
  // The world map's frame, 4 × 3 parts of 256, 1024×768; the map sits on its parchment.
  'worldmap/ui-worldmap.png': ['top', 'middle', 'bottom'].flatMap((row, j) =>
    [1, 2, 3, 4].map((i) => [`worldmap/ui-worldmap-${row}${i}.png`, (i - 1) * 256, j * 256] as const),
  ),
  // The durability figure the client shows under the minimap, from its atlas's pieces (back to front): the weapon on
  // the left, the shield and the bow on the right, the boots, legs, belt, chest, shoulders, bracers, hands and head.
  'durability/ui-durability-figure.png': [
    [DUR, 0, 22, [3, 43, 12, 39]],
    [DUR, 51, 26, [26, 44, 19, 23]],
    [DUR, 50, 50, [26, 74, 21, 31]],
    [DUR, 16, 50, [91, 22, 32, 29]],
    [DUR, 20, 36, [61, 22, 24, 18]],
    [DUR, 24, 32, [42, 22, 17, 4]],
    [DUR, 23, 15, [66, 1, 18, 18]],
    [DUR, 11, 11, [21, 3, 18, 16]],
    [DUR, 35, 11, [45, 3, 18, 17]],
    [DUR, 12, 26, [87, 1, 11, 11]],
    [DUR, 39, 26, [114, 1, 11, 12]],
    [DUR, 11, 34, [3, 24, 12, 13]],
    [DUR, 40, 34, [27, 24, 12, 13]],
    [DUR, 26, 2, [3, 3, 13, 13]],
  ],
  // The battleground scoreboard: a left, middle and right part over the bottom ones, 525×427 visible.
  'worldstateframe/worldstatefinalscoreframe.png': [
    ['worldstateframe/worldstatefinalscoreframe-topleft.png', 0, 0],
    ['worldstateframe/worldstatefinalscoreframe-top.png', 128, 0],
    ['worldstateframe/worldstatefinalscoreframe-topright.png', 384, 0],
    ['worldstateframe/worldstatefinalscoreframe-botleft.png', 0, 256],
    ['worldstateframe/worldstatefinalscoreframe-bot.png', 128, 256],
    ['worldstateframe/worldstatefinalscoreframe-botright.png', 384, 256],
  ],
};

/**
 * A composite texture from its parts, each read by `read`; the first part that can't be read says why. A part with a
 * source rectangle (a piece of an atlas) is cut out first, and such parts are layered (overlapping without erasing
 * each other) rather than pasted.
 */
export function compose(parts: ReadonlyArray<CompositePart>, read: (file: string) => Rgba | string): Rgba | string {
  const imgs: Array<readonly [Rgba, number, number]> = [];
  for (const [file, x, y, rect] of parts) {
    const img = read(file);
    if (typeof img === 'string') return img;
    if (rect && !inside(img, rect)) return `${file}: [${rect.join(', ')}] is outside the ${img.width}×${img.height} texture`;
    imgs.push([rect ? cut(img, rect) : img, x, y]);
  }
  return parts.some((p) => p[3]) ? layer(imgs) : paste(imgs);
}

/**
 * A piece of a window or one of its controls: 3 texture pixels per pixel, the quest log frame's density, so it
 * shows at the game's own size (FRAME_K screen pixels per pixel).
 */
const piece = (file: string, rect: Rect, colors: number, areas: Record<string, Rect> = {}): FrameSlice => ({
  file,
  rect,
  size: Math.round(rect[2] / 3),
  colors,
  crop: 0,
  transparent: true,
  areas,
});
const questPiece = (file: string, rect: Rect, colors: number, areas?: Record<string, Rect>) => piece(`questframe/${file}`, rect, colors, areas);
/** A control's texture: the visible part of its 32×32 (or 16×16, 128×32) button texture. */
const widget = (file: string, rect: Rect, colors: number) => piece(`buttons/${file}`, rect, colors);
/** A small control (checkbox, dropdown, edit box, title plate): 4 texture pixels per pixel, so it sits beside 13-px text. */
const fine = (file: string, rect: Rect, colors: number): FrameSlice => ({ ...piece(file, rect, colors), size: Math.round(rect[2] / 4) });
/**
 * A checkbox texture (box, tick, glow): the box's 22 pixels, as 7 pixels, where each of its four thin rims keeps some
 * light (cut elsewhere or smaller, its bottom one goes black). The tick's tip past the box is cut off.
 */
const check = (file: string, colors: number): FrameSlice => ({ ...piece(`buttons/${file}`, [4, 5, 22, 22], colors), size: 7 });
/** A glow the game adds over what it lights (black adds nothing): kept opaque, the page adds it. */
const glow = (file: string, rect: Rect, size: number): FrameSlice => ({ ...piece(file, rect, 8), size, transparent: false });
/** A piece of the achievements window: `per` texture pixels per pixel (3 is the game's own size at FRAME_K). */
const ach = (file: string, rect: Rect, colors: number, per = 3): FrameSlice => ({ ...piece(`achievementframe/ui-achievement-${file}.png`, rect, colors), size: rect[2] / per });
const checkGlow =(file: string): FrameSlice => ({ ...check(file, 6), transparent: false });

/** The glue screens' textures (login and character select) live under `glues/<folder>/`. */
const GLUE = 'glues/';
/**
 * A glue control (the login's and the character select's buttons and edit box): its 256×64 texture's `rect`, 4 texture
 * pixels per pixel like `fine`. Every state of one control shares its rect, so they swap in place.
 */
const glue = (file: string, rect: Rect, colors: number): FrameSlice => fine(`${GLUE}${file}`, rect, colors);
/** A glue control's glow, added by the page over the control (black adds nothing): kept opaque. */
const glueGlow = (file: string, rect: Rect): FrameSlice => ({ ...glue(file, rect, 8), transparent: false });
/** The glue panel button's visible part: the client's texcoords 0..0.578 × 0..0.75 of its 256×64 file. */
const GPB: Rect = [0, 0, 148, 48];
/** The glue big button's rect, wide enough to hold its glow (its body is x 50..205, y 16..48 of the texture). */
const GBB: Rect = [38, 4, 180, 56];
/** A glue checkbox texture (16×16): 2 texture pixels per pixel, 8 pixels square. */
const glueCheck = (file: string, colors: number): FrameSlice => ({ ...piece(`${GLUE}login/glues-checkbox-${file}.png`, [0, 0, 16, 16], colors), size: 8 });

/** A 64×64 icon-like texture (ready check marks, the paper doll's empty slots) as 12 pixels, an item slot's size. */
const sticker = (file: string): FrameSlice => ({ ...piece(file, [0, 0, 64, 64], 10), size: 12 });

/*
 * The talent window's art (talentframe/). The client draws a tree's background in four quarters (256×256, 64×256, 256×128, 64×128: 320×384),
 * and its branches and arrows from two atlases: `ui-talentarrows.png` (64×64: four 32×32 cells, the down and right arrows, lit on top, grey
 * under) and `ui-talentbranches.png` (256×64: eight pieces side by side, lit on the upper rows 0..31, grey on the lower rows 33..64).
 * Cut as the client's own texture coordinates (TalentFrame: TALENT_BRANCH_TEXTURECOORDS, TALENT_ARROW_TEXTURECOORDS), at the quest log's
 * density, 3 texture pixels a pixel (shown at the window's x3, a 32-pixel cell is as big as in the client).
 */
const TF = 'talentframe/';

/** A tree's background: its four quarters put together at their places. The pixelizer reads one per tab of the world (`TalentTab.bg`). */
export const talentBackground = (bg: string): ReadonlyArray<CompositePart> => [
  [`${TF}${bg}-topleft.png`, 0, 0],
  [`${TF}${bg}-topright.png`, 256, 0],
  [`${TF}${bg}-bottomleft.png`, 0, 256],
  [`${TF}${bg}-bottomright.png`, 256, 256],
];
/** How a background is pixelized: 107 pixels wide (320 / 3), the aspect kept, 32 colors (a painted scene), opaque. */
export const TALENT_BACKGROUND: Omit<Slice, 'file'> = { rect: [0, 0, 320, 384], size: 107, colors: 32, crop: 0, transparent: false };

/** The branch pieces' cells in the atlas: x and width (the client's coordinates ×256: the cells are 32 wide, 33 apart, the last 25). */
const BRANCH_CELLS: ReadonlyArray<readonly [name: string, x: number, w: number]> = [
  ['down', 0, 32], ['up', 33, 32], ['left', 66, 32], ['right', 99, 32], ['topright', 132, 32], ['topleft', 165, 32], ['tup', 198, 32], ['tdown', 231, 25],
];
/** The atlas' rows: lit y 0..31, grey y 33..64. */
const BRANCH_ROWS = [['', 0], [':off', 33]] as const;
const talentCell = (file: string, rect: Rect, size: number, height: number, flipX = false): FrameSlice => ({ ...piece(`${TF}${file}`, rect, 8), size, height, ...(flipX ? { flipX } : {}) });

/**
 * The talent window's pieces by art id (src/assets/talents.ts), each a 32×32 client cell: the branches, thin lines, at 3 texture pixels a pixel
 * (11 pixels), the rank border and the arrows, whose glyphs are small, at 2 (16 pixels). The window shows every cell at its 32 pixels' worth.
 */
const TALENT_PIECES: Record<string, FrameSlice> = {
  talentRank: talentCell('talentframe-rankborder.png', [0, 0, 32, 32], 16, 16),
  ...Object.fromEntries(
    ([['down', [0, 0], false], ['right', [32, 0], false], ['left', [32, 0], true]] as const).flatMap(([dir, [x, y], flip]) =>
      [['', 0], [':off', 32]].map(([lit, dy]) => [`talentArrow:${dir}${lit}`, talentCell('ui-talentarrows.png', [x, y + (dy as number), 32, 32], 16, 16, flip)] as const),
    ),
  ),
  ...Object.fromEntries(
    BRANCH_CELLS.flatMap(([name, x, w]) =>
      BRANCH_ROWS.map(([lit, y]) => [`talentBranch:${name}${lit}`, talentCell('ui-talentbranches.png', [x, y, w, 31], Math.round((w * 11) / 32), 11)] as const),
    ),
  ),
};

/**
 * The dungeon ready dialog (Wrath's LFGDungeonReadyDialog, ui/queue-indicator.ts): its pictures are at the dialog's own density,
 * a little finer than the windows' (≈ 2 texture pixels a pixel, like the minimap's clock), so its 256-texel background spans the
 * dialog's 384 screen pixels. The background: the random dungeon's door, or the dungeon's own picture, by the dungeon's map id
 * (the number of its world id, `dungeon:<map>[:<wing>]`), a strip of it (the client shows its middle).
 */
const LFG_BG: Record<string, string> = {
  random: 'randomdungeon',
  389: 'ragefirechasm', 36: 'deadmines', 43: 'wailingcaverns', 33: 'shadowfangkeep', 48: 'blackfathomdeeps', 34: 'stormwindstockades',
  47: 'razorfenkraul', 90: 'gnomeregan', 189: 'scarletmonastery', 129: 'razorfendowns', 70: 'uldaman', 349: 'maraudon',
  209: 'zulfarak', 109: 'sunkentemple', 230: 'blackrockdepths', 429: 'diremaul', 229: 'blackrockspire', 329: 'stratholme', 289: 'scholomance',
};
const lfgBg = (name: string): FrameSlice => ({ ...piece(`lfgframe/ui-lfg-background-${name}.png`, [0, 8, 256, 104], 24), size: 128, transparent: false });
/** The role icons in their gold ring (UI-LFG-ICON-ROLES, 64-texel cells): big for the dialog's role, small for the ready status. */
const LFG_ROLE_CELLS: Record<string, Rect> = { tank: [1, 68, 64, 64], heal: [68, 1, 64, 64], dps: [68, 68, 64, 64] };
const lfgRole64 = (rect: Rect, size: number): FrameSlice => ({ ...piece('lfgframe/ui-lfg-icon-roles.png', rect, 16), size });
const LFGD: Record<string, FrameSlice> = {
  ...Object.fromEntries(Object.entries(LFG_BG).map(([k, name]) => [`lfgd:bg:${k}`, lfgBg(name)])),
  ...Object.fromEntries(Object.entries(LFG_ROLE_CELLS).map(([r, rect]) => [`lfgd:role:${r}`, lfgRole64(rect, 26)])),
  ...Object.fromEntries(Object.entries(LFG_ROLE_CELLS).map(([r, rect]) => [`lfgd:mark:${r}`, lfgRole64(rect, 13)])),
  // The reward's gold ring, and in it the money reward's icon (the page cuts it round, as the client's portrait mask does).
  'lfgd:ring': { ...piece('lfgframe/ui-lfg-icon-rewardring.png', [2, 2, 37, 37], 10), size: 13 },
  'lfgd:coin': { file: 'icons/inv_misc_coin_02.png', rect: [5, 5, 54, 54], size: 10, colors: 16, crop: 0, transparent: false, areas: {} },
};

/** The 14 honor ranks' badges (Interface/PvPRankBadges/PvPRank01…14, 32×32 each), at the 16 units the client's honor frame draws them (18 screen pixels). */
const PVP_RANKS: Record<string, FrameSlice> = Object.fromEntries(
  Array.from({ length: 14 }, (_, i) => [`pvpRank:${i + 1}`, { ...piece(`pvprankbadges/pvprank${String(i + 1).padStart(2, '0')}.png`, [0, 0, 32, 32], 16), size: 6 }]),
);

/**
 * Arathi Basin's bases on the battleground map (ui/bg-map.ts): the client's own map icons (Interface/Minimap/POIIcons, 16×16 cells,
 * eight a row), kept at their 16 pixels as the client's map draws them. A base's five cells follow each other: neutral, assaulted by
 * the Alliance, held by it, assaulted by the Horde, held by it. Keyed by the world's node id (0 Stables … 4 Gold Mine).
 */
const BG_POI_FIRST: Record<number, number> = { 0: 36, 1: 26, 2: 31, 3: 21, 4: 16 };
const BG_POI_STATES = ['neutral', 'allianceAssault', 'alliance', 'hordeAssault', 'horde'] as const;
const BG_POI: Record<string, FrameSlice> = Object.fromEntries(
  Object.entries(BG_POI_FIRST).flatMap(([node, first]) =>
    BG_POI_STATES.map((state, i) => {
      const cell = first + i;
      return [`bgPoi:${node}:${state}`, { ...piece('minimap/poiicons.png', [(cell % 8) * 16, Math.floor(cell / 8) * 16, 16, 16], 16), size: 16 }];
    }),
  ),
);
/**
 * Alterac Valley's towers and graveyards on its map (#236), the same texture's cells: a tower held by a side, assaulted by one
 * (half its colour) or destroyed (the grey one); a graveyard held, neutral (Snowfall at the start) or assaulted.
 */
const BG_POI_AV: Record<string, number> = {
  'tower:alliance': 10, 'tower:horde': 9, 'tower:assault-alliance': 8, 'tower:assault-horde': 11, 'tower:destroyed': 5,
  'graveyard:alliance': 14, 'graveyard:horde': 12, 'graveyard:neutral': 7, 'graveyard:assault-alliance': 3, 'graveyard:assault-horde': 13,
};
for (const [id, cell] of Object.entries(BG_POI_AV))
  BG_POI[`bgPoi:${id}`] = { ...piece('minimap/poiicons.png', [(cell % 8) * 16, Math.floor(cell / 8) * 16, 16, 16], 16), size: 16 };

/**
 * The guild calendar's grid (ui/calendar.ts), in the client's Calendar textures, each 15 pixels wide (a day cell's width at
 * FRAME_K): the day's parchment (CalendarBackground's four 90-texel tiles, which the client varies from day to day), the
 * weekday row's strip (its two 90-texel strips under the tiles), today's metal frame (CurrentDay's left frame, to its edges)
 * and the gold highlight (Highlights' left square) of the picked day. A raid night's day shows the raid's picture, its LFGIcon,
 * as the client's calendar shows a dungeon's or a raid's in an event's day (by the raid's map id, the number of `raid:<map>`;
 * Onyxia's is the client's « OnyxiaEncounter », 128 texels where the others have 64).
 */
const CAL_RAIDS: Record<string, readonly [string, number]> = {
  249: ['onyxiaencounter', 128], 409: ['moltencore', 64], 309: ['zulgurub', 64], 469: ['blackwinglair', 64],
  509: ['aqruins', 64], 531: ['aqtemple', 64], 533: ['naxxramas', 64],
};
const calPiece = (file: string, rect: Rect, colors: number, transparent = true): FrameSlice => ({ ...piece(`calendar/${file}`, rect, colors), size: 15, transparent });
const CAL: Record<string, FrameSlice> = {
  ...Object.fromEntries(([[0, 0], [90, 0], [0, 90], [90, 90]] as const).map(([x, y], i) => [`cal:day${i}`, calPiece('calendarbackground.png', [x, y, 90, 90], 16, false)])),
  'cal:week0': calPiece('calendarbackground.png', [0, 180, 90, 29], 12, false),
  'cal:week1': calPiece('calendarbackground.png', [90, 180, 90, 29], 12, false),
  'cal:today': calPiece('currentday.png', [25, 29, 99, 99], 12),
  'cal:sel': calPiece('highlights.png', [0, 0, 88, 88], 12),
  ...Object.fromEntries(
    Object.entries(CAL_RAIDS).map(([map, [name, side]]) => [
      `cal:raid:${map}`,
      { file: `lfgframe/lfgicon-${name}.png`, rect: [0, 0, side, side] as const, size: 15, colors: 24, crop: 0, transparent: false, areas: {} },
    ]),
  ),
};

/** The paper doll's empty slot textures, by slot (the game's shirt and tabard too: the sheet has their wells). */
const SLOT_FILES: Record<string, string> = {
  head: 'head', neck: 'neck', shoulders: 'shoulder', back: 'rear', chest: 'chest', shirt: 'shirt', tabard: 'tabard', wrist: 'wrists',
  hands: 'hands', waist: 'waist', legs: 'legs', feet: 'feet', ring: 'finger', ring2: 'rfinger', trinket: 'trinket', trinket2: 'trinket',
  weapon: 'mainhand', offhand: 'secondaryhand', ranged: 'ranged',
};
/** The paper doll's columns, top down, as the game lays them out. */
export const CHAR_LEFT = ['head', 'neck', 'shoulders', 'back', 'chest', 'shirt', 'tabard', 'wrist'] as const;
export const CHAR_RIGHT = ['hands', 'waist', 'legs', 'feet', 'ring', 'ring2', 'trinket', 'trinket2'] as const;
/** A column of 8 slots, 41 pixels apart, as areas by slot. */
const slotColumn = (x: number, keys: readonly string[]): Record<string, Rect> => Object.fromEntries(keys.map((k, i) => [k, [x, 74 + 41 * i, 36, 36] as const]));

/** The backpack's 4×4 slots, row by row: 36 pixels each, 42 apart (41 down), inside the rivets. */
const BAG_X = [82, 124, 166, 208];
const BAG_Y = [49, 90, 131, 172];
const bagSlots = (): Record<string, Rect> =>
  Object.fromEntries(BAG_Y.flatMap((y, j) => BAG_X.map((x, i) => [`slot${j * 4 + i + 1}`, [x, y, 36, 36] as const])));

/**
 * The container frames of the bags worn in the bag slots, one per size (`BAG_SIZES`), from `containerframe/ui-bag-<rows>x4[+2].png`: the
 * same 256-px-wide texture for all, the frame being its right 192 px (the left 64 are the ring's overhang), 4 cells to a row at the
 * backpack's pitch (x 82, 124, 166, 208 and 42 apart, 41 down). Their rows start at y 49 for a size of a whole number of rows (4, 8… 20)
 * and the « +2 » sizes (6, 10, 14, 18) put their two extra cells in a top row at y 28, on its right (x 166 and 208), the full rows
 * following from y 69. The cells are numbered in reading order, top to bottom and left to right, as the client's ContainerFrame does
 * (item 1 at the top left, the last at the bottom right; with the extras: the top row's two are 1 and 2). The ring is empty (the
 * backpack's has its bag baked in) for the game to draw the bag's icon in, and there is no money field. The title bar and the close well
 * are the backpack's, the textures sharing their top.
 */
const bagFrames = (): Record<string, FrameSlice> => {
  // Each texture's last opaque row (its bottom edge's shadow; the 5×4 one ends with the texture): the frame is cut down to it, from row 1
  // (the texture's first, empty, row is left out), to a whole number of pixels.
  const last: Record<number, number> = { 4: 94, 6: 115, 8: 135, 10: 156, 12: 177, 14: 197, 16: 217, 18: 238, 20: 255 };
  return Object.fromEntries(
    BAG_SIZES.map((n) => {
      const extra = n % 4 === 2;
      const rows = (n - (extra ? 2 : 0)) / 4;
      const top = extra ? 69 : 49;
      const cells: Rect[] = [
        ...(extra ? ([[BAG_X[2], 28, 36, 36], [BAG_X[3], 28, 36, 36]] as const) : []),
        ...Array.from({ length: rows }, (_, j) => BAG_X.map((x) => [x, top + 41 * j, 36, 36] as const)).flat(),
      ];
      const areas = { portrait: [74, 9, 30, 30], title: [112, 9, 110, 16], close: [226, 7, 24, 20], ...Object.fromEntries(cells.map((c, i) => [`slot${i + 1}`, c])) } as Record<string, Rect>;
      return [bagFrameId(n), piece(`containerframe/ui-bag-${rows}x4${extra ? '+2' : ''}.png`, [64, 1, 192, 3 * Math.ceil(last[n] / 3)], 24, areas)];
    }),
  );
};

export const DEFAULT_UI: UiSpec = {
  classes: {
    Guerrier: cell(`${CREATE}classes.png`, 0, 0),
    Mage: cell(`${CREATE}classes.png`, 1, 0),
    Voleur: cell(`${CREATE}classes.png`, 2, 0),
    Druide: cell(`${CREATE}classes.png`, 3, 0),
    Chasseur: cell(`${CREATE}classes.png`, 0, 1),
    Chaman: cell(`${CREATE}classes.png`, 1, 1),
    Prêtre: cell(`${CREATE}classes.png`, 2, 1),
    Démoniste: cell(`${CREATE}classes.png`, 3, 1),
    Paladin: cell(`${CREATE}classes.png`, 0, 2),
  },
  races: raceCells(0),
  racesF: raceCells(2),
  factions: {
    alliance: { ...cell(`${CREATE}factions.png`, 0, 0), crop: 0.06 },
    horde: { ...cell(`${CREATE}factions.png`, 1, 0), crop: 0.06 },
  },
  // The shields sit in the middle of their 64×64 icons.
  crests: {
    alliance: { file: 'common/icon-alliance.png', rect: [14, 12, 37, 37], ...CREST },
    horde: { file: 'common/icon-horde.png', rect: [14, 12, 37, 37], ...CREST },
  },
  ui: {
    dice: { file: `${CREATE}dice.png`, rect: [0, 0, 32, 32], size: 12, colors: 8, crop: 0, transparent: true },
    male: { ...cell(`${CREATE}gender.png`, 0, 0), colors: 8, crop: 0.1 },
    female: { ...cell(`${CREATE}gender.png`, 1, 0), colors: 8, crop: 0.1 },
    // The loot roll buttons, by roll choice.
    need: groupLoot('dice'),
    greed: groupLoot('coin'),
    pass: groupLoot('pass'),
    // The roles (finder, party frames, queue); their dimmed variants are these, greyed (assets/index.ts).
    tank: lfgRole(2),
    heal: lfgRole(3),
    dps: lfgRole(1),
    // The money's coins.
    gold: coin('gold'),
    silver: coin('silver'),
    copper: coin('copper'),
    // The loot window's money row: the game's coin item icons, by the biggest coin of the pile.
    lootGold: itemLike('inv_misc_coin_02'),
    lootSilver: itemLike('inv_misc_coin_04'),
    lootCopper: itemLike('inv_misc_coin_06'),
    // The bag's road cells: the hearthstone, the innkeeper's bread and water.
    hearth: itemLike('inv_misc_rune_01'),
    food: itemLike('inv_misc_food_11'),
    drink: itemLike('inv_drink_07'),
    // The Town window's Forge (its tab, « Réparer tout »): the merchant frame's « repair all » anvil, inside its frame.
    forge: { file: 'merchantframe/ui-merchant-repairicons.png', rect: [39, 3, 30, 30], size: 16, colors: 10, crop: 0, transparent: false },
    // The Town's faction emissary (its tab, a faction's tabard without a crest), its potion, the stables' mount (its tab, the HUD's mark).
    tabard: itemLike('inv_misc_tabardsummer01'),
    potion: itemLike('inv_potion_01'),
    mount: itemLike('ability_mount_ridinghorse'),
    // The mount buff's icons (ui/buffs-model.ts MOUNT_ICONS) no world item wears, so the item pool lacks them: the dwarf's ram, the gnome's mechanostrider, the tauren's kodo.
    ability_mount_mountainram: itemLike('ability_mount_mountainram'),
    ability_mount_mechastrider: itemLike('ability_mount_mechastrider'),
    ability_mount_kodo_01: itemLike('ability_mount_kodo_01'),
    // The Town window's doors (ui/town.ts): the minimap's innkeeper and stable master markers, the merchant
    // frame's « repair all » anvil (the Forge's own; the minimap's repair marker is a grey lump at 16 px), the « Guild
    // Charter » item's scroll, a guild tabard.
    townInn: glyph('minimap/tracking/innkeeper.png', MARKER, 16, 10),
    townForge: { file: 'merchantframe/ui-merchant-repairicons.png', rect: [39, 3, 30, 30], size: 16, colors: 10, crop: 0, transparent: false },
    townRegistrar: itemLike('inv_scroll_03'),
    townEmissary: itemLike('inv_shirt_guildtabard_01'),
    townStables: glyph('minimap/tracking/stablemaster.png', MARKER, 16, 10),
    // The flight master's minimap marker (the winged boot): the world map's « Voyager ici » and the tracker's « En vol ».
    townFlight: glyph('minimap/tracking/flightmaster.png', MARKER, 16, 10),
    // The client's own taxi-node icons (its flight map's dots, 16 px native, drawn as they are): the world map's flight masters, white when the hero has learned the master, gray until then.
    taxiKnown: glyph('taxiframe/ui-taxi-icon-white.png', [0, 0, 16, 16], 16, 10),
    taxiUnknown: glyph('taxiframe/ui-taxi-icon-gray.png', [0, 0, 16, 16], 16, 10),
    // The outing bar: the innkeeper's minimap icon at both ends, the quest giver's « ! », the world quest's check for
    // a quest done and the ready check's cross for one given up, the minimap's chest, the group quest tag for a stranger,
    // the food and drink vendor's tracking marker (bread and a mug) for a meal on the way.
    roadInn: glyph('minimap/tracking/innkeeper.png', MARKER, 14, 8),
    roadQuest: glyph('gossipframe/availablequesticon.png', [0, 0, 16, 16], 14, 8),
    roadDone: glyph(WORLD_QUEST, [228, 73, 36, 36], 9, 8),
    roadFailed: glyph('raidframe/readycheck-notready.png', [0, 0, 64, 64], 9, 8),
    roadChest: glyph('minimap/minimap_chest_normal.png', MARKER, 12),
    roadStranger: glyph(QUEST_TAGS, [18, 18, 18, 18], 10),
    roadMeal: glyph('minimap/tracking/food.png', MARKER, 12),
    // The gathering nodes' pins (the client's atlas worldquest-icon-mining / -herbalism, beside objGather's).
    roadVein: glyph(WORLD_QUEST, [432, 56, 12, 13], 12),
    roadHerb: glyph(WORLD_QUEST, [416, 88, 13, 13], 12),
    // The outing bar's gear: the handle of the Aventure window.
    roadGear: glyph('scenarios/scenarioicon-interact.png', [0, 0, 16, 16], 16),
    // The marks over the quest giver on the road (render/events.ts): the minimap tracking's yellow « ! » for a quest to
    // take, its yellow « ? » for one to hand in. Two 17×30 cuts of their 32-px cells, so both come out 7×12 alike.
    questAvailable: glyph(QUEST_MARKS, [40, 33, 17, 30], 7),
    questComplete: glyph(QUEST_MARKS, [73, 33, 17, 30], 7),
    // The quest objectives, by kind of goal (ui/kit.ts OBJ): what the game marks them with on its maps. A rare monster on the road is
    // the silver skull vignette, like the silver dragon of the target frames.
    objPack: glyph(WORLD_QUEST, [415, 40, 17, 17], 14),
    objRare: glyph('minimap/minimap_skull_normal.png', MARKER, 14),
    // v121: a goal each. Talking and handing in are the gossip frame's speech bubble and its « ? »; using, a gear; exploring, a map.
    objTalk: glyph('gossipframe/gossipgossipicon.png', [0, 0, 16, 16], 14, 8),
    objBring: glyph('gossipframe/activequesticon.png', [0, 0, 16, 16], 14, 8),
    // #314: the grey « ? » of a quest held and not finished (the client's gossip frame icon, FileDataID 365195), as
    // roadQuest is the yellow « ! ». The client has no grey « ! » texture for a quest above the hero's level: retail
    // draws the yellow AvailableQuestIcon desaturated.
    questIncomplete: glyph('gossipframe/incompletequesticon.png', [0, 0, 16, 16], 14, 8),
    objUse: itemLike('inv_misc_gear_01'),
    objExplore: itemLike('inv_misc_map_01'),
    objEscort: glyph(OBJECT_ICONS, [169, 306, 31, 31], 14),
    objCollect: glyph(OBJECT_ICONS, [34, 373, 29, 29], 14),
    objGather: glyph(WORLD_QUEST, [415, 86, 15, 15], 14),
    // A boss's level on the target frame (ui/hud.ts): the client's skull, its whole 32×32 texture at 16 pixels, as the
    // TargetFrame draws it over the level's ring.
    skull: glyph('targetingframe/ui-targetingframe-skull.png', [0, 0, 32, 32], 16, 12),
    // The plates (ui/plates.ts), as Classic's nameplate: the same skull in the level's place for a « ?? » or a boss, and
    // the nameplate's own elite dragon (Tooltips/EliteNameplateIcon) wrapping the bar's right end, each its opaque part;
    // a rare's plate (rare or rare elite) ends in the nameplate's silver dragon instead (Tooltips/RareEliteNameplateIcon, issue #152).
    plateSkull: glyph('targetingframe/ui-targetingframe-skull.png', [5, 1, 21, 30], 9, 12),
    eliteNameplate: glyph('tooltips/elitenameplateicon.png', [0, 0, 37, 27], 20, 12),
    rareNameplate: glyph('tooltips/rareelitenameplateicon.png', [0, 0, 37, 27], 20, 12),
    // The dungeon map's bosses (render/dungeon-map.ts): the same skull at the size of its marks (the minimap's vignette
    // reads as a coin that small), and the minimap's elite (red) skull vignette where the group wiped.
    mapSkull: glyph('targetingframe/ui-targetingframe-skull.png', [5, 1, 21, 30], 7, 10),
    mapSkullRed: glyph('minimap/minimap_skull_elite.png', [1, 1, 30, 30], 9),
    // The group finder's own marks (ui/finder.ts, ui/queue-indicator.ts): its lock on a dungeon not yet open, the ready
    // check's tick on a chosen role, the searching eye (the first cell of its animation sheet) while queued, and the
    // random dungeon's reward, the satchel the client's finder gives (« Butin des boss »).
    lfgLock: glyph('lfgframe/ui-lfg-icon-lock.png', [0, 0, 22, 27], 8),
    lfgCheck: glyph('raidframe/readycheck-ready.png', [6, 3, 52, 59], 10, 8),
    lfgEye: glyph('lfgframe/lfg-eye.png', [12, 11, 40, 41], 16, 12),
    lootBag: itemLike('inv_misc_bag_10_blue'),
    // A star (the wishlist's, a race's perk, a good trait): the raid target marker's yellow star.
    raidStar: glyph('targetingframe/ui-raidtargetingicon_1.png', [1, 2, 61, 61], 10),
    // The world map's list (ui/worldmap.ts) and the guild's companion (ui/guild.ts): the world map's player arrow and its
    // party member's dot.
    mapPlayer: glyph('worldmap/worldmaparrow.png', [4, 2, 24, 29], 8),
    mapParty: glyph('worldmap/worldmappartyicon.png', [1, 1, 13, 13], 9),
    // The PvP emblems (the client's target frame shows them beside the portrait of a player of the other faction; the
    // road's PvP steps and the target frame of an enemy player): the opaque emblem of each 64×64 texture, in its upper left.
    pvpAlliance: glyph('targetingframe/ui-pvp-alliance.png', [7, 2, 26, 39], 16, 12),
    pvpHorde: glyph('targetingframe/ui-pvp-horde.png', [1, 1, 38, 38], 16, 12),
    // The loot purse the pointer becomes over what sparkles on the road (ui/cursor.ts, ui/loot-window.ts): the brown sack the client's cursor
    // shows over a body to loot. At 12 pixels it still reads as a sack (at 8, a blot).
    purse: { file: 'cursor/pickup.png', rect: [0, 0, 32, 32], size: 12, colors: 10, crop: 0, transparent: true },
    // The minimap's day and night (ui/hud.ts renderClock): the client's sun and moon in their gold rings, the 50×50
    // halves of its 128×64 texture its GameTimeFrame shows.
    todDay: glyph('minimap/ui-tod-indicator.png', [0, 0, 50, 50], 16, 12),
    todNight: glyph('minimap/ui-tod-indicator.png', [64, 0, 50, 50], 16, 12),
    // The minimap's player arrow (render/minimap.ts drawArrow): the client's own arrow, its 17×20 visible part of the
    // 32×32 texture, drawn smoothed from the native atlas, turned the way the party moves. Its size is only the slice's
    // unit: drawArrow shrinks it (`arrowWidth` and `MINIMAP_RATIO` in render/minimap.ts) to the client's own scale, the texture at 25.6 screen pixels on the 112-px minimap.
    minimapArrow: glyph('minimap/minimaparrow.png', [7, 6, 17, 20], 16, 10),
  },
  // The blue banner and the red one, its torn tail a little longer.
  banners: { alliance: banner(52, 248), horde: banner(148, 256) },
  // The big frame (ring, name bar, life and mana bars) and the small one below it (ring and two bars).
  frames: {
    playerFrame: {
      file: FRAME,
      rect: [0, 0, 196, 76],
      size: 80,
      colors: 12,
      crop: 0,
      transparent: true,
      areas: { portrait: [13, 12, 50, 50], name: [73, 19, 113, 13], hp: [74, 37, 112, 6], mana: [73, 49, 114, 6] },
    },
    partyFrame: {
      file: FRAME,
      rect: [0, 78, 122, 48],
      size: 50,
      colors: 12,
      crop: 0,
      transparent: true,
      areas: { portrait: [12, 87, 28, 28], name: [46, 79, 72, 16], hp: [50, 101, 64, 3], mana: [51, 109, 63, 3] },
    },
    // The hunter's pet frame (Classic's PetFrame, under the hero's): the small targeting frame without its mana bar, the
    // ring on the left and one life bar in a well; the name goes over the transparent strip above the bar.
    petFrame: {
      file: 'targetingframe/ui-smalltargetingframe-nomana.png',
      rect: [0, 0, 118, 49],
      size: 48,
      colors: 12,
      crop: 0,
      transparent: true,
      areas: { portrait: [11, 10, 27, 27], name: [50, 3, 62, 15], hp: [49, 21, 61, 7] },
    },
    // The target frames are drawn the other way round (portrait on the right). The plain one has no mana
    // bar and sits 37 px further right and 8 px higher in its texture; the level goes in the small ring.
    targetFrame: {
      file: 'targetingframe/ui-targetingframe-nomana.png',
      rect: [63, 1, 192, 75],
      size: 78,
      colors: 12,
      crop: 0,
      transparent: true,
      areas: { portrait: [193, 11, 51, 51], name: [69, 17, 113, 14], hp: [69, 36, 113, 6], level: [231, 48, 19, 19] },
    },
    targetFrameElite: dragonFrame('elite'),
    targetFrameRareElite: dragonFrame('rare-elite'),
  },
  // The atlas's second action bar row: 12 slots 42 px apart (14 pixels), then the page arrows' two holes and
  // the page number's box. The XP bar's frame has a tick every 40 px (20 bubbles); it spans the action bar and
  // the panel under the micro menu and the bag strip (151 pixels), and its fill shows through it. The end cap is Classic's gryphon, the one
  // both sides saw in 1.12 (the atlas's piece is the same beast as ui-mainmenubar-endcap-dwarf.png; the export has
  // no wyvern: the Horde's came with Cataclysm, and ui-mainmenubar-endcap-human.png is an unused lion).
  bar: {
    actionBar: {
      file: BAR,
      rect: [243, 117, 552, 49],
      size: 184,
      ...BAR_ART,
      areas: { ...slotRow(252, 124, 42, 38, 12), pageUp: [755, 126, 19, 17], pageDown: [755, 146, 19, 17], page: [778, 137, 14, 14] },
    },
    xpBar: { file: XP_WIDE, rect: [0, 0, 1006, 16], size: 335, height: 6, ...BAR_ART, areas: { fill: [4, 4, 998, 8] } },
    microBar: { file: MICRO_WIDE, rect: [0, 0, 453, 44], size: 151, height: 16, ...BAR_ART, areas: {} },
    // The bag strip: the client's four bag wells and the backpack's larger one, each with its empty bag drawn in (a worn bag's icon goes over it).
    bagStrip: { file: BAR, rect: [428, 168, 180, 47], size: 60, height: 16, ...BAR_ART, areas: { ...slotRow(435, 181, 32, 25, 4), pack: [564, 173, 38, 36] } },
    pageUp: { file: BAR, rect: [2, 86, 19, 17], size: 6, ...BAR_ART, areas: {} },
    pageDown: { file: BAR, rect: [2, 2, 19, 17], size: 6, ...BAR_ART, areas: {} },
    endcap: { file: BAR, rect: [86, 52, 125, 74], size: 38, ...BAR_ART, areas: {} },
    // The character button is an empty frame: the hero's face goes in it, as in the game.
    'micro:wChar': { ...micro('ui-microbuttoncharacter-up.png'), areas: { portrait: [5, 30, 21, 27] } },
    'micro:wQuest': micro('ui-microbutton-quest-up.png'),
    'micro:wGuild': micro('ui-microbutton-socials-up.png'),
    // The group finder's green eye, from the atlas (smaller there, pixelized to the same size).
    'micro:wLfg': { file: BAR, rect: [115, 204, 26, 34], size: 10, height: 13, ...BAR_ART, areas: {} },
    'micro:wAch': micro('ui-microbutton-achievement-up.png'),
    'micro:wMap': micro('ui-microbutton-world-up.png'),
    'micro:wSpell': micro('ui-microbutton-spellbook-up.png'),
    // The client's Talents (the talent window's, N), Main Menu and Help buttons.
    'micro:wTalent': micro('ui-microbutton-talents-up.png'),
    'micro:menu': micro('ui-microbutton-mainmenu-up.png'),
    'micro:wHelp': micro('ui-microbutton-help-up.png'),
    // The backpack's icon (from the icon folder, its bevel left out) goes in the bag strip's larger well.
    backpack: { file: 'icons/inv_misc_bag_08.png', rect: [5, 5, 54, 54], size: 11, colors: 10, crop: 0, areas: {} },
  },
  // The quest log (its quarters put together): the book's ring, the title bar and the close button's box, the
  // strip under them (the sort tab, the quest count), the list's black and the parchment (its light part, inside
  // the burnt edges), each with its scroll bar's well on the right (an arrow button's frame at each end), and
  // the three button wells at the bottom.
  quest: {
    questLog: questPiece('ui-questlog.png', [0, 0, 351, 465], 24, {
      portrait: [7, 6, 60, 60],
      title: [69, 15, 256, 18],
      close: [328, 15, 19, 18],
      tab: [64, 42, 54, 32],
      count: [124, 40, 198, 30],
      list: [20, 74, 300, 94],
      listBar: [324, 73, 19, 95],
      detail: [26, 182, 288, 244],
      detailBar: [324, 174, 19, 261],
      button1: [21, 439, 115, 15],
      button2: [144, 439, 115, 15],
      button3: [266, 439, 74, 15],
    }),
    questBook: questPiece('ui-questlog-bookicon.png', [2, 2, 60, 60], 14),
    questTab: questPiece('ui-questlogsorttab.png', [0, 0, 54, 32], 8),
    // A grey glow, black at its ends: the game tints it in the quest's color and adds it over the list.
    questHighlight: questPiece('ui-questlogtitlehighlight.png', [1, 0, 126, 16], 8),
    // The game's « ? » icon, for a reward not known in advance; like an item icon, its bevel left out.
    questReward: { file: 'icons/inv_misc_questionmark.png', rect: [5, 5, 54, 54], size: 12, colors: 10, crop: 0, transparent: false, areas: {} },
    // The quest giver's dialog (its quarters put together, ui/giver.ts): the ring and the title bar and close box as the
    // quest log's, the parchment (its light part, inside the burnt right edge) with its scroll bar's well on the right
    // (an arrow button's frame at each end), and the three wells at the bottom (Accept on the left, Decline on the
    // right, the time's bar in the middle one).
    questFrame: questPiece('ui-questdetails.png', [0, 0, 351, 465], 24, {
      portrait: [7, 6, 60, 60],
      title: [69, 15, 256, 18],
      close: [328, 15, 19, 18],
      detail: [26, 84, 280, 322],
      detailBar: [324, 73, 23, 338],
      button1: [21, 414, 102, 15],
      button2: [131, 414, 98, 15],
      button3: [236, 414, 103, 15],
    }),
    // The divider between the quest's text and its rewards (its ornament, the transparent margins left out). The game
    // draws it at half alpha: its thin lines kept from a fifth covered (opaque), the page shows it translucent.
    questBreak: { ...questPiece('ui-horizontalbreak.png', [23, 6, 210, 21], 8), opaque: 0.2 },
    // The glow over the reward the hero picks (its icon's box and its name's, as one): added like questHighlight.
    questPick: questPiece('ui-questitemhighlight.png', [8, 6, 147, 40], 8),
  },
  // The visible part of each control's texture (the game draws a part of most of them).
  widgets: {
    panelButton: widget('ui-panel-button-up.png', [1, 1, 78, 21], 12),
    panelButtonDown: widget('ui-panel-button-down.png', [1, 1, 78, 21], 12),
    panelButtonOff: widget('ui-panel-button-disabled.png', [1, 1, 78, 21], 10),
    closeButton: widget('ui-panel-minimizebutton-up.png', [5, 7, 21, 18], 10),
    closeButtonDown: widget('ui-panel-minimizebutton-down.png', [5, 7, 21, 18], 10),
    minusButton: widget('ui-minusbutton-up.png', [0, 1, 15, 15], 8),
    plusButton: widget('ui-plusbutton-up.png', [0, 1, 15, 15], 8),
    scrollUp: widget('ui-scrollbar-scrollupbutton-up.png', [5, 7, 21, 18], 10),
    scrollUpOff: widget('ui-scrollbar-scrollupbutton-disabled.png', [5, 7, 21, 18], 8),
    scrollDown: widget('ui-scrollbar-scrolldownbutton-up.png', [5, 7, 21, 18], 10),
    scrollDownOff: widget('ui-scrollbar-scrolldownbutton-disabled.png', [5, 7, 21, 18], 8),
    scrollKnob: widget('ui-scrollbar-knob.png', [5, 6, 21, 18], 8),
    // The box's grey rims are a texture pixel thin, so they come out dark: the page lightens them. Its pressed texture
    // is mostly translucent and comes out empty.
    checkBox: check('ui-checkbox-up.png', 8),
    checkBoxCheck: check('ui-checkbox-check.png', 8),
    checkBoxCheckOff: check('ui-checkbox-check-disabled.png', 6),
    checkBoxHighlight: checkGlow('ui-checkbox-highlight.png'),
    // The glue screens' controls (the login and the character select, ui-spec.ts glue()): the panel button (3-sliced),
    // its pressed, greyed and hover states (the hover glow is added), the big button and its glows, the edit box, the
    // checkbox, the character select's picked row, the rotation arrow, the logo and the glue tooltip's background.
    gluePanelButton: { ...glue('common/glue-panel-button-up.png', GPB, 12), brightness: 1.5 },
    gluePanelButtonDown: { ...glue('common/glue-panel-button-down.png', GPB, 12), brightness: 1.5 },
    gluePanelButtonOff: { ...glue('common/glue-panel-button-disabled.png', GPB, 10), brightness: 1.5 },
    gluePanelButtonHi: glueGlow('common/glue-panel-button-highlight.png', GPB),
    glueBigButton: glue('common/glues-bigbutton-up.png', GBB, 12),
    glueBigButtonDown: glue('common/glues-bigbutton-down.png', GBB, 12),
    glueBigButtonHi: glueGlow('common/glues-bigbutton-highlight.png', GBB),
    glueBigButtonGlow: glueGlow('common/glues-bigbutton-glow.png', GBB),
    glueEditBox: glue('common/glues-editbox-background.png', [48, 12, 160, 40], 10),
    glueCheckBox: glueCheck('background', 8),
    glueCheckBoxCheck: glueCheck('check', 6),
    glueCheckBoxDown: glueCheck('depressed', 8),
    glueCheckBoxHi: { ...glueCheck('highlight', 6), transparent: false },
    // The picked character's row: a gold bar fading in from the left, stretched and added.
    charSelectHi: { ...glow(`${GLUE}characterselect/glues-characterselect-highlight.png`, [0, 8, 256, 48], 64), height: 12 },
    // The arrow that turns the hero (the left one is this mirrored).
    rotateRight: piece(`${GLUE}charactercreate/ui-rotationright-big-up.png`, [8, 8, 48, 48], 10),
    rotateRightDown: piece(`${GLUE}charactercreate/ui-rotationright-big-down.png`, [8, 8, 48, 48], 10),
    // The logo, 2 texture pixels per pixel (its lettering needs them).
    wowLogo: { ...piece(`${GLUE}common/glues-wow-logo.png`, [4, 10, 242, 110], 24), size: 121 },
    // The glue tooltip's background is a flat dark tile: 16 texture pixels a pixel, the page repeats it.
    glueTooltipBg: { ...piece(`${GLUE}common/glue-tooltip-background.png`, [0, 0, 64, 64], 2), size: 4, transparent: false },
    // The popups' red buttons: like the panel button, 3-sliced to any width.
    dialogButton: widget('ui-dialogbox-button-up.png', [1, 0, 126, 24], 12),
    dialogButtonDown: widget('ui-dialogbox-button-down.png', [1, 0, 126, 24], 12),
    dialogButtonOff: widget('ui-dialogbox-button-disabled.png', [1, 0, 126, 24], 10),
    // The plate a dialog's title sits on, over its top border (3-sliced too).
    dialogHeader: fine('dialogframe/ui-dialogbox-header.png', [58, 0, 140, 40], 12),
    // The bar between two parts of a dialog (the world map's zone list and the picked zone), 3-sliced.
    dialogDivider: piece('dialogframe/ui-dialogbox-divider.png', [1, 0, 192, 16], 8),
    // The dropdown's box (the game draws its menus' with the character creation's label frame) and the edit box.
    dropDown: fine('glues/charactercreate/charactercreate-labelframe.png', [16, 16, 96, 28], 10),
    inputBox: fine('common/common-input-border.png', [0, 0, 128, 20], 8),
    slotHighlight: glow('buttons/buttonhilight-square.png', [0, 0, 64, 64], 12),
    slotChecked: glow('buttons/checkbuttonhilight.png', [0, 0, 64, 64], 12),
    // Classic's debuff border (BuffFrame.xml: the cell at texcoords 0.296875-0.5703125 × 0-0.515625 of the 128×64 texture), its
    // middle see-through: 24 pixels, the buff icons' size; the page tints it by the debuff's dispel type.
    debuffBorder: { ...piece('buttons/ui-debuff-overlays.png', [38, 0, 35, 33], 8), size: 24, height: 24 },
    // The combo points (comboframe/combopoint.png, 32×16, three cells side by side; measured on its alpha): the empty socket
    // (12×12), the lit gem (6×5, the red one that sits in it) and the shine a new point plays (14×16). 3 texture pixels a pixel, the
    // frame's own density (the gem's rect takes one empty row more, to be 6×6; the shine's 14×16 is resampled to 15×15).
    comboSocket: { ...piece('comboframe/combopoint.png', [0, 0, 12, 12], 8), size: 4, height: 4 },
    comboGem: { ...piece('comboframe/combopoint.png', [12, 3, 6, 6], 6), size: 2, height: 2 },
    comboShine: { ...piece('comboframe/combopoint.png', [18, 0, 14, 16], 8), size: 5, height: 5 },
    // The form bar (shapeshiftbar/*, the stone bar behind the stance buttons): the middle tile (32×32: its top 24 rows, as tall as the
    // end's visible part), the left end (64×32: its visible 54×24 from row 8; the page mirrors it for the right end) and one button
    // well (shapeshiftbar.png, a 64×128 sheet of three rows of the same strip of wells: the first, post to post, 42×38). 2.7 texture
    // pixels a pixel, so a 32-texel button is the action bar's 12-pixel slot.
    stanceBarMiddle: { ...piece('shapeshiftbar/shapeshiftbarmiddle.png', [0, 0, 32, 24], 10), size: 12, height: 9 },
    stanceBarEnds: { ...piece('shapeshiftbar/shapeshiftbarends.png', [0, 8, 54, 24], 10), size: 20, height: 9 },
    stanceWell: { ...piece('shapeshiftbar/shapeshiftbar.png', [4, 0, 42, 38], 10), size: 16, height: 14 },
    // What sits in the windows' rings: the finder's open queue eye, the social frame's icon, the loot frame's skull and
    // crossbones.
    lfgPortrait: { ...piece('lfgframe/lfg-eye.png', [0, 0, 64, 64], 12), size: 20 },
    guildPortrait: { ...piece('friendsframe/friendsframescrollicon.png', [1, 1, 62, 62], 12), size: 20 },
    lootSkull: { ...piece('lootframe/lootpanel-icon.png', [0, 0, 64, 64], 12), size: 20 },
    // The tabs under a frame (the finder's), the picked one and the others; a list's column header. 3-sliced.
    frameTab: piece('paperdollinfoframe/ui-character-inactivetab.png', [6, 0, 114, 30], 8),
    frameTabOn: piece('paperdollinfoframe/ui-character-activetab.png', [6, 0, 114, 30], 8),
    columnTab: piece('friendsframe/whoframe-columntabs.png', [0, 0, 63, 24], 8),
    // The tabs over a panel (the client's PanelTopTabButton, the inspect window's talent trees), the picked one and the others. 3-sliced.
    topTab: piece('optionsframe/ui-optionsframe-inactivetab.png', [6, 0, 114, 32], 8),
    topTabOn: piece('optionsframe/ui-optionsframe-activetab.png', [6, 0, 114, 32], 8),
    // The unit menu (ui/unit-menu.ts: the client's UIDropDownMenu in its « MENU » mode, the unit popup's): the tooltip's border
    // (backdrops.tooltipBorder) over the tooltip's background, a flat tile the client tints with TOOLTIP_DEFAULT_BACKGROUND_COLOR
    // (0.09, 0.09, 0.19) and the page repeats; a line under the pointer gets the quest title's highlight, stretched and added.
    menuBg: { ...piece('tooltips/ui-tooltip-background.png', [0, 0, 64, 64], 2), size: 4, transparent: false },
    menuHighlight: { ...glow('questframe/ui-questtitlehighlight.png', [0, 0, 128, 16], 32), height: 4 },
    // A list's picked row: the social frame's gold bar, stretched and added.
    rowHighlight: { ...glow('friendsframe/ui-friendsframe-highlightbar.png', [0, 0, 256, 32], 32), height: 4 },
    // The ready check's marks (the dungeon proposal's badges: ready, or not yet; a refusal ends the proposal).
    readyYes: sticker('raidframe/readycheck-ready.png'),
    readyWait: sticker('raidframe/readycheck-waiting.png'),
    // The dungeon ready dialog's background, role icons and reward ring (LFGD above).
    ...LFGD,
    // The honor ranks' badges, beside the rank's name on the character window's « Honneur » tab (PVP_RANKS above).
    ...PVP_RANKS,
    // Arathi Basin's bases on the battleground map, in the client's map icons (BG_POI above).
    ...BG_POI,
    // The guild calendar's day cells, weekday strips, today's frame, the picked day's glow and the raids' pictures (CAL above).
    ...CAL,
    // The group loot frame's (and the proposal's) gold trimmings, its item slot, and its timer: the skills bar,
    // stretched and tinted, in its border (3-sliced).
    // The corner lit like the gold dialog's rim it sits on (backdrops below).
    goldCorner: { ...piece('dialogframe/ui-dialogbox-gold-corner.png', [0, 0, 30, 27], 8), brightness: 2 },
    goldDragon: piece('dialogframe/ui-dialogbox-gold-dragon.png', [0, 2, 126, 117], 16),
    itemSlot: piece('buttons/ui-emptyslot.png', [9, 9, 45, 45], 10),
    barFill: { ...glow('paperdollinfoframe/ui-character-skills-bar.png', [0, 0, 256, 32], 32), height: 4 },
    barBorder: fine('paperdollinfoframe/ui-character-skills-barborder.png', [2, 6, 252, 20], 6),
    // The durability figure (COMPOSITES: its pieces put together), tinted red on the HUD when the gear is worn out.
    durabilityFigure: { ...piece('durability/ui-durability-figure.png', [0, 0, 71, 81], 10), size: 18 },
    // The minimap's clock plate, the time written on it (ui/hud.ts initClock): 2 texture pixels a pixel, shown at the
    // minimap's density like the sun and the moon on its ring (at 3, its gold rim keeps only its top). Its horns are
    // too thin to stay.
    minimapClock: { ...piece('minimap/minimapclock.png', [2, 0, 52, 30], 10), size: 26 },
    // The ring round the minimap (ui/hud.ts initMinimapRing): the round part of the client's 256×256 border texture, left of
    // its top bar and zoom grooves (x 93-244, y 31-182, 152 texels), 2 texture pixels a pixel. Its hole is centred at
    // (169, 106) in the texture, i.e. (76, 75) in the rect, and 125 texels across (x 106-231, y 44-167).
    minimapBorder: { ...piece('minimap/ui-minimap-border.png', [93, 31, 152, 152], 12), size: 76 },
    // The ring of the client's minimap tracking button (its visible part, shadow included), round the profession buttons on the minimap's rim
    // (ui/hud.ts): 3 texture pixels a pixel, shown at 3 screen pixels, so its 21-texel hole takes a 16-pixel icon.
    trackBorder: piece('minimap/minimap-trackingborder.png', [2, 1, 36, 36], 12),
    // The mouse cursor: the client's gauntlet (its visible part; the fingertip, the hotspot, at the top left), 12
    // pixels wide, a little over the game's 32-px cursor at FRAME_K on this screen (narrower, it loses its fingers).
    cursor: { ...piece('cursor/point.png', [0, 0, 30, 27], 12), size: 12 },
    // The chat frame's tab, 3-sliced. Its scroll buttons' arrows are too small to keep their point when pixelized: the
    // chat takes the scroll bar's.
    chatTab: piece('chatframe/chatframetab.png', [2, 8, 60, 24], 8),
    // The cast bar (#castbar, ui/menubar.ts): the client's casting bar border, its bar's inside the `fill` area (in texture
    // pixels, like every area: x 35..220, y 28..37; the page fills it in gold as the cast goes, and drains it for a channel).
    // At 3 texture pixels per pixel, the bar's own size.
    castingBar: piece('castingbar/ui-castingbar-border.png', [22, 16, 213, 33], 8, { fill: [35, 28, 185, 9] }),
    // The spellbook's icon well (behind each row's spell icon).
    spellWell: piece('spellbook/ui-spellbook-spellbackground.png', [0, 0, 42, 42], 8),
    // The merchant's goods: the rounded plate the client draws behind an item's name and price (its 108×41 plate, a
    // row more for a whole number of pixels; 3-sliced). The plate is 60 % opaque over the dark body in the client:
    // pixelized opaque, it is darkened to that blend.
    merchantLabel: { ...piece('merchantframe/ui-merchant-labelslots.png', [0, 0, 108, 42], 8), brightness: 0.8 },
    // The achievements window (« Hauts faits », the Wrath-era AchievementFrame): `ach()` cuts `achievementframe/` at 3
    // texture pixels per pixel (the game's own size at FRAME_K), or at `per` for what is small. Mirrored sides are the
    // page's job (`scaleX(-1)`): only one side is cut.
    // The top plaque, as drawn (a tall right half over a low left one), and the gold-rimmed dark bar the total sits in.
    'achf:plaque': ach('header', [2, 11, 510, 90], 24),
    // The header's right arm (the texture's second row, 94 texture pixels lower: its column 0 follows the plaque's column 511).
    'achf:plaqueRight': ach('header', [0, 105, 213, 90], 24),
    'achf:pointsBox': ach('header', [218, 110, 126, 32], 10),
    // A tile of the list's parchment, inside its dark edges (not seamless), and the rows: earned, not earned (its
    // desaturated twin) and the gold glow over the hovered one (opaque, added), 3-sliced.
    'achf:parchment': ach('parchment', [64, 64, 128, 128], 16, 4),
    'achf:row': ach('parchment-horizontal', [0, 90, 510, 75], 16),
    'achf:rowOff': ach('parchment-horizontal-desaturated', [0, 90, 510, 75], 16),
    'achf:rowHi': { ...ach('parchment-highlight', [80, 0, 348, 30], 8), transparent: false },
    // The icon's gold frame (its opening fits a 16-px icon), the gold and the grey shields (the wreathed pair of the
    // texture's top row, 2 texture pixels per pixel) and the little shield of a criterion.
    'achf:iconFrame': ach('iconframe', [0, 0, 72, 72], 14),
    'achf:shield': ach('shields', [0, 0, 64, 54], 14, 2),
    'achf:shieldOff': ach('shields', [64, 0, 64, 54], 14, 2),
    'achf:tinyShield': ach('tinyshield', [0, 0, 20, 20], 10, 2),
    // The category button, its green glow (added), the progress bar's border and the gold glow of its left end. The
    // border's rims are one texture pixel of grey in a black shadow: at 3 per pixel they blur into a flat band, so it is
    // cut at 2 per pixel (shown ×2, its own size), brightened ×2 to bring the grey back. The bar's fill is the game's
    // status bar (TargetingFrame), as Wrath's AchievementProgressBar.
    'achf:cat': ach('category-background', [0, 0, 168, 30], 10),
    'achf:catHi': { ...ach('category-highlight', [0, 0, 168, 30], 8), transparent: false },
    'achf:bar': { ...ach('progressbar-border', [0, 0, 224, 24], 10, 2), brightness: 2 },
    'achf:fill': { ...glow('targetingframe/ui-statusbar.png', [0, 0, 64, 8], 16), height: 4 },
    'achf:barHi': ach('statusbar-highlight', [0, 0, 30, 30], 8, 2),
    // A criterion's green tick, and the plus and minus of the category buttons (the normal state: the top left cells
    // of the sheet's 16-px cells).
    'achf:check': ach('criteria-check', [4, 0, 14, 12], 8, 2),
    'achf:plus': ach('plusminus', [0, 0, 16, 16], 10, 2),
    'achf:minus': ach('plusminus', [0, 16, 16, 16], 10, 2),
    // The stats panel's parchment (the dragon), one of its rows (3-sliced), the metal strips along the window (cut from
    // the start of the long strip, to stretch 3-sliced) with their joint, the wood border's corner ornament, the
    // list's watermark (opaque, added: faint gold lines on black).
    'achf:stats': ach('statsbackground', [0, 0, 510, 510], 24),
    // A row's title bar: earned (dark red with gold rims) and not (grey), 3-sliced, the texture's 20 rows plus the empty
    // one; cut before the strip fades out (x ≈ 392 on), so the date sits on it at its right end.
    'achf:title': ach('title', [0, 0, 390, 21], 12),
    'achf:titleOff': ach('title', [0, 21, 390, 21], 12),
    'achf:statRow': ach('stat-buttons', [0, 71, 255, 22], 10),
    'achf:metalTop': ach('metalborder-top', [0, 0, 240, 12], 10, 2),
    'achf:metalLeft': ach('metalborder-left', [0, 0, 12, 240], 10, 2),
    'achf:metalJoint': ach('metalborder-joint', [0, 0, 26, 26], 10, 2),
    'achf:corner': ach('woodborder-corner', [0, 0, 38, 38], 12, 2),
    'achf:watermark': { ...ach('achievementwatermark', [0, 0, 255, 255], 10), transparent: false },
    // The toast: its frame, the glow that flashes over it and the shine that crosses it (opaque, added), then the
    // sparkles of the cooldown and button folders (added too).
    'achf:alert': ach('alert-background', [0, 3, 309, 87], 24),
    'achf:alertGlow': glow('achievementframe/ui-achievement-alert-glow.png', [0, 0, 384, 153], 128),
    'achf:shine': glow('achievementframe/ui-achievement-alert-glow.png', [402, 0, 72, 66], 24),
    'achf:star': glow('cooldown/star4.png', [0, 0, 128, 128], 32),
    'achf:glowStar': glow('buttons/glowstar.png', [0, 0, 16, 16], 16),
    // The paper doll's empty slots, by slot (and the two the game has that we don't: shirt and tabard).
    ...Object.fromEntries(Object.entries(SLOT_FILES).map(([k, f]) => [`slot:${k}`, sticker(`paperdoll/ui-paperdoll-slot-${f}.png`)])),
    // An empty bag slot (the bag strip's four wells): the paper doll's bag silhouette, in the same well as its other empty slots.
    bagSlotEmpty: sticker('paperdoll/ui-paperdoll-slot-bag.png'),
  },
  // The tooltip's thin line keeps a pixel at 2 texture pixels per pixel (it would vanish at 3). The dialogs' rim is
  // 1-pixel light lines between dark ones: at 32 / 12 texture pixels per pixel (about the game's size on screen) it
  // keeps a light band and its dark inner line, lit twice as bright, since averaging the lines turns them dark grey.
  backdrops: {
    tooltipBorder: { file: 'tooltips/ui-tooltip-border.png', cell: 8, inset: 4, colors: 6 },
    dialogBorder: { file: 'dialogframe/ui-dialogbox-border.png', cell: 12, inset: 12, colors: 12, brightness: 2 },
    dialogGoldBorder: { file: 'dialogframe/ui-dialogbox-gold-border.png', cell: 12, inset: 12, colors: 12, brightness: 2 },
    // The glue screens' tooltip (the character select's list): the same cells as the tooltip's, the game's insets of 5.
    glueTooltip: { file: `${GLUE}common/glue-tooltip-border.png`, cell: 8, inset: 5, colors: 6 },
    // The achievements window's wood: 64-px cells (the wood band 6 to 26 in each), so 4 texture pixels per pixel.
    achWood: { file: 'achievementframe/ui-achievement-woodborder.png', cell: 16, inset: 26, colors: 12 },
  },
  // The windows' frames, at 3 texture pixels per pixel like the quest log (the map's at its pictures' density).
  windows: {
    // The login's account frame: the metal plate (its dark window on top is the texture's own), cut at its opaque part
    // (the file's 512×512 holds it in its top left 399×327), with the two edit fields' gold-rimmed wells: `user` over
    // `pass`. The page sets a glue edit box's text in them.
    loginFrame: piece(`${GLUE}login/glues-accountloginframe.png`, [5, 0, 399, 327], 20, {
      user: [56, 128, 296, 32],
      pass: [56, 227, 296, 32],
    }),
    // The same plate with the progress frame's wells: `text` (the status lines) over `bar` (the loading bar's trough).
    loginProgress: piece(`${GLUE}login/glues-loginprogressframe.png`, [5, 0, 399, 327], 20, {
      text: [56, 127, 296, 88],
      bar: [58, 237, 292, 22],
    }),
    // The character select's right-hand panel (the info panel's four quarters put together, COMPOSITES): a thin grey
    // border round a dark gradient (translucent in the client, opaque here: the page may fade it), `inner` where its
    // rows sit and `bar` the scroll bar's well on its right.
    infoPanel: { ...piece('glues/characterselect/glues-infopanel.png', [6, 6, 288, 444], 12, { inner: [14, 14, 244, 428], bar: [261, 14, 25, 428] }), opaque: 0.3 },
    // The paper doll: the ring, the title bar and the close button's box, the line under the title, 8 slots down
    // each side (the game's shirt and tabard among them), the weapons' 3 below, and between the columns the model
    // and the stats under it.
    charFrame: piece('paperdollinfoframe/ui-character-charactertab.png', [0, 0, 351, 465], 24, {
      portrait: [7, 6, 60, 60],
      title: [69, 15, 256, 18],
      close: [328, 15, 19, 18],
      level: [69, 38, 256, 18],
      model: [66, 74, 234, 210],
      stats: [66, 286, 234, 94],
      ...slotColumn(22, CHAR_LEFT),
      ...slotColumn(305, CHAR_RIGHT),
      weapon: [121, 384, 36, 36],
      offhand: [164, 384, 36, 36],
      ranged: [206, 384, 36, 36],
    }),
    // The guild: the social frame's top (ring, title, the band under it) over the guild's bottom: the roster with its
    // column headers and scroll bar's well, the box under it, and 3 button wells (the bottom half's areas 4 pixels
    // right, as it is pasted). Cut from x 2, each side's bright line (17, and 351-352) falls inside one pixel, so the
    // top's drop shadow doesn't stretch its right side a pixel further than the bottom's; cut at its last opaque row
    // (437), so the picture ends where its border does and the tabs under it (ui/guild.ts) meet it, like the finder's.
    // Widened by GUILD_WIDEN and lengthened by GUILD_LENGTHEN (its composite): the roster on the left, a detail pane
    // beside it, the info box under both, and the patched band for the window's own buttons.
    guildFrame: piece('friendsframe/ui-guildframe.png', [2, 0, 351 + GUILD_WIDEN, 438 + GUILD_LENGTHEN], 24, {
      portrait: [7, 6, 60, 60],
      title: [69, 20, 256 + GUILD_WIDEN, 18],
      close: [328 + GUILD_WIDEN, 20, 19, 19],
      head: [72, 44, 270 + GUILD_WIDEN - 16, 26],
      cols: [22, 78, 306, 16],
      list: [22, 96, 306, 236 + GUILD_LENGTHEN],
      listBar: [328, 78, 19, 256 + GUILD_LENGTHEN],
      pane: [352, 78, 190, 254 + GUILD_LENGTHEN],
      paneBar: [324 + GUILD_WIDEN, 78, 19, 256 + GUILD_LENGTHEN],
      info: [28, 340 + GUILD_LENGTHEN, 316 + GUILD_WIDEN - 16, 62],
      foot: [21, 409 + GUILD_LENGTHEN, 530, 18],
    }),
    // The finder (the « looking for more » frame): ring, title, the band for the roles and the type, the black list
    // and its well, a strip, 3 button wells.
    lfgFrame: piece('lfgframe/lfmframe.png', [0, 0, 351, 441], 24, {
      portrait: [11, 6, 58, 58],
      title: [74, 15, 252, 18],
      close: [331, 15, 19, 19],
      head: [22, 38, 324, 94],
      list: [24, 137, 300, 240],
      listBar: [327, 137, 19, 240],
      strip: [24, 381, 322, 18],
      button1: [24, 407, 86, 18],
      button2: [116, 407, 114, 18],
      button3: [236, 407, 110, 18],
    }),
    // The world map: the title bar, its close button, the ornate band, and the parchment the map pictures (cut from
    // the same 1002×668) cover. Pixelized at their density (1002 / 300), shown like them at 2 screen pixels per pixel.
    mapFrame: {
      ...piece('worldmap/ui-worldmap.png', [0, 0, 1024, 768], 32, { title: [24, 2, 960, 17], close: [1001, 1, 21, 19], band: [10, 21, 1002, 48], map: [10, 70, 1002, 668] }),
      size: 307,
    },
    // The loot window (ui/loot-window.ts): the ring (its skull, lootSkull, behind it), the header band between it and the
    // close box, the client's four LootButtons (a 37-pixel icon well at the left, the name band beside it, 41 apart), and
    // the bottom band above the frame's bottom border (« Page 1/2 » in the client: our timer bar). The buttons and the band
    // sit inside the dark field (x 24..174, y 78..242; the side borders are x 14..23 and 175..186, the bottom one from
    // y 243). Its opaque part (x 4..186, y 3..251) cut at the quest log's density; its rims are 1-pixel light lines, lit
    // twice as bright to keep them.
    lootFrame: {
      ...piece('lootframe/ui-lootpanel.png', [0, 0, 188, 254], 24, {
        portrait: [13, 12, 48, 48],
        title: [70, 16, 88, 16],
        close: [166, 15, 19, 19],
        row1: [26, 72, 147, 38],
        row2: [26, 113, 147, 38],
        row3: [26, 154, 147, 38],
        row4: [26, 195, 147, 38],
        nav: [26, 234, 147, 8],
      }),
      brightness: 2,
    },
    // The spellbook (ui/spellbook.ts, P): the ring, the title bar and the close button's box, the stone band under them
    // (the page's arrows and the class's name), the parchment, where the twelve rows of a page go one under the other (each
    // 308 wide, 24 tall, 26 apart), and the rotation's strip at the foot of the parchment. Its opaque part (x 0..350, y 0..437).
    spellBookFrame: piece('spellbook/ui-spellbookpanel.png', [0, 0, 351, 438], 24, {
      portrait: [7, 6, 60, 60],
      title: [72, 15, 250, 18],
      close: [328, 15, 19, 18],
      tabs: [72, 40, 255, 32],
      page: [24, 80, 312, 340],
      rotation: [26, 396, 308, 24],
      ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`slot${i + 1}`, [26, 80 + i * 26, 308, 24] as const])),
    }),
    // The talent window (ui/talents.ts, N): the character sheet's ring, title bar and close button, a tree's well (the client's 320×384 background, whose own art
    // ends at ≈ 300×336: its dark edges are cut), the buttons over the dark field's last rows, the points' line
    // in the client's gold-rimmed band at the foot. Lengthened by TALENT_LENGTHEN (its composite).
    talentFrame: piece('talentframe/ui-talentframe.png', [0, 0, 351, 438 + TALENT_LENGTHEN], 24, {
      portrait: [7, 6, 60, 60],
      title: [72, 15, 250, 18],
      close: [328, 15, 19, 18],
      tree: [20, 76, 320, 350],
      points: [26, 464, 232, 16],
      buttons: [172, 432, 168, 24],
    }),
    // The scoreboard (the end-of-run summary): the title bar and its close button, the band under it, the black body.
    scoreFrame: piece('worldstateframe/worldstatefinalscoreframe.png', [0, 0, 525, 426], 24, {
      title: [10, 2, 480, 18],
      close: [500, 1, 21, 20],
      head: [8, 23, 510, 31],
      body: [8, 56, 510, 362],
    }),
    // The merchant (the Town window): the quest log's ring, title bar and close button's box (the same template, at the
    // same place, so the same width), the stone band under them, the dark body where the client lays its goods (it has
    // no wells), and the foot: the body's last rows, where the client puts its repair buttons (the innkeeper's restock
    // here), over the bottom row's grey plate and the gold-rimmed money slot. Cut 3 rows under its last opaque one: a
    // whole number of pixels, its drop shadow in the last, like the quest log. Widened and lengthened (MERCHANT_WIDEN,
    // MERCHANT_LENGTHEN, its composite): what lies across the strip or the band grows, what lies past it moves.
    merchantFrame: piece('merchantframe/ui-merchant.png', [0, 0, 351 + MERCHANT_WIDEN, 453 + MERCHANT_LENGTHEN], 24, {
      portrait: [7, 6, 60, 60],
      title: [69, 15, 256 + MERCHANT_WIDEN, 18],
      close: [328 + MERCHANT_WIDEN, 15, 19, 18],
      head: [68, 36, 275 + MERCHANT_WIDEN, 36],
      body: [20, 76, 320 + MERCHANT_WIDEN, 300],
      foot: [20, 376, 322 + MERCHANT_WIDEN, 71 + MERCHANT_LENGTHEN],
      plate: [20, 428 + MERCHANT_LENGTHEN, 159 + MERCHANT_WIDEN, 17],
      money: [186 + MERCHANT_WIDEN, 431 + MERCHANT_LENGTHEN, 155, 14],
    }),
    // The trade-skill window (the Métiers window, ui/trade.ts): the ring, the title bar and the close button's box, the stone band under
    // them (the skill's name and rank bar), the list's dark field and its scroll bar's well, the detail pane's two boxes (the item over its
    // reagents) and the bottom row's four wells (the client's: a button, a count, two buttons). Widened by TRADE_LIST_WIDEN (the list) and
    // TRADE_PANE_WIDEN (the pane), so a name and a reagent's count read in one line. Its opaque part (x 0..350, y 0..437).
    tradeFrame: piece('tradeskillframe/ui-tradeskill.png', [0, 0, 384 + TRADE_LIST_WIDEN + TRADE_PANE_WIDEN, 438], 24, {
      portrait: [7, 6, 60, 60],
      title: [72, 15, 490, 18],
      close: [329 + TRADE_LIST_WIDEN + TRADE_PANE_WIDEN, 14, 19, 20],
      head: [72, 38, 497, 30],
      list: [22, 76, 137 + TRADE_LIST_WIDEN, 332],
      listBar: [161 + TRADE_LIST_WIDEN, 93, 20, 315],
      detail: [187 + TRADE_LIST_WIDEN, 75, 157 + TRADE_PANE_WIDEN, 112],
      reagents: [187 + TRADE_LIST_WIDEN, 192, 157 + TRADE_PANE_WIDEN, 216],
      button1: [20, 412, 79, 17],
      button2: [103, 412, 75 + TRADE_LIST_WIDEN, 17],
      button3: [185 + TRADE_LIST_WIDEN, 412, 77 + TRADE_PANE_WIDEN, 17],
      button4: [268 + TRADE_LIST_WIDEN + TRADE_PANE_WIDEN, 412, 76, 17],
    }),
    // The talent window's rank border, arrows and branches (TALENT_PIECES): the trees' backgrounds come from the world's tabs (talentBackground).
    ...TALENT_PIECES,
  },
  // The backpack: the bag in the ring (baked into the texture), the title bar, the close button's box, 16 slots and
  // the money field under them.
  bag: {
    bagFrame: piece('containerframe/ui-backpackbackground.png', [64, 0, 192, 240], 24, {
      title: [112, 9, 110, 16],
      close: [226, 7, 24, 20],
      ...bagSlots(),
      money: [84, 216, 157, 14],
    }),
    // The bags' own frames, one per size (4, 6… 20 cells), with the ring left empty for the bag's icon.
    ...bagFrames(),
  },
  // The shared rest spell's icon (src/content/base.json `restAbility`). The class spells' icons are not here: they come from the
  // world's spells (`SpellDef.icon`), pixelized by icon name.
  spells: {
    'Manger et boire': REST_ICON,
  },
  // 1002×668 frames, pixelized to 300×200 (the size of the game's canvases).
  maps: {
    world: { size: 300, colors: 48 },
    zones: { dir: 'zones', size: 300, colors: 40 },
    arrow: { file: 'worldmap/worldmaparrow.png', rect: [0, 0, 32, 32], size: 12, colors: 8, crop: 0, transparent: true },
  },
  // The biome of each zone of the world (tools/import-cmangos/config.example.json), by id only.
  scenes: Object.fromEntries([
    ...biome('trees', null, [12, 267, 47, 16]),
    ...biome('trees', 'fireflies', [331]),
    ['141', { props: 'trees', decor: 'fireflies', like: 1657 }],
    ...biome('trees', 'fog', [148, 11, 357]),
    ...biome('pines', null, [38, 44, 406]),
    ...biome('pines', 'snow', [1, 36, 618]),
    ...biome('pines', 'fog', [130]),
    ...biome('dead', 'fog', [85, 10, 15, 8, 28, 139, 41]),
    ...biome('dead', 'fireflies', [361]),
    ...biome('dead', 'embers', [46]),
    ...biome('rocks', null, [14, 400, 405, 3, 4]),
    ...biome('rocks', 'embers', [51]),
    ...biome('plains', null, [215, 40, 17, 45]),
    ...biome('palms', 'fireflies', [33]),
    ...biome('palms', 'fog', [490]),
    ...biome('dunes', null, [440, 1377]),
  ]),
  // The fonts of the game's font styles (STANDARD_TEXT_FONT, QuestTitleFont, ChatFontNormal, DAMAGE_TEXT_FONT), the
  // Latin ones.
  fonts: { friz: 'fonts/frizqt__.ttf', morpheus: 'fonts/morpheus.ttf', arialn: 'fonts/arialn.ttf', skurri: 'fonts/skurri.ttf' },
};

const GRIDS = ['classes', 'races', 'racesF', 'factions', 'crests', 'ui'] as const;
type Grid = (typeof GRIDS)[number];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isRect = (v: unknown): v is Rect => Array.isArray(v) && v.length === 4 && v.every((n) => Number.isInteger(n) && n >= 0);
const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0);

/**
 * The defaults with the entries of a ui.json replacing theirs. In the icon sections an entry is a
 * full slice ({ file, rect, …options }), or { cell: [col, row] } to pick another cell of the same
 * texture, or null to drop it. A banner, frame, bar, quest, widget, window, bag or backdrop entry is merged field by
 * field over its default (or null to drop it); a new piece (a "micro:wNew" button, say) starts transparent,
 * uncropped and without areas, a new backdrop gives its file, cell and inset. A spell entry is an icon file
 * name, or null to drop it. Errors name the bad fields.
 */
export function mergeUiSpec(override: unknown): { spec: UiSpec; errors: string[] } {
  const spec: UiSpec = {
    classes: { ...DEFAULT_UI.classes },
    races: { ...DEFAULT_UI.races },
    racesF: { ...DEFAULT_UI.racesF },
    factions: { ...DEFAULT_UI.factions },
    crests: { ...DEFAULT_UI.crests },
    ui: { ...DEFAULT_UI.ui },
    banners: { ...DEFAULT_UI.banners },
    frames: { ...DEFAULT_UI.frames },
    bar: { ...DEFAULT_UI.bar },
    quest: { ...DEFAULT_UI.quest },
    widgets: { ...DEFAULT_UI.widgets },
    backdrops: { ...DEFAULT_UI.backdrops },
    windows: { ...DEFAULT_UI.windows },
    bag: { ...DEFAULT_UI.bag },
    spells: { ...DEFAULT_UI.spells },
    maps: { ...DEFAULT_UI.maps },
    scenes: { ...DEFAULT_UI.scenes },
    fonts: { ...DEFAULT_UI.fonts },
  };
  const errors: string[] = [];
  if (override === undefined) return { spec, errors };
  if (!isObj(override)) return { spec, errors: ['ui: expected an object'] };
  for (const [section, entries] of Object.entries(override)) {
    if (section === 'banners' || section === 'frames' || section === 'bar' || section === 'quest' || section === 'widgets' || section === 'bag' || section === 'windows') {
      if (!isObj(entries)) {
        errors.push(`ui.${section}: expected an object`);
        continue;
      }
      const target: Record<string, BannerSlice | FrameSlice> = spec[section];
      const fresh = section === 'banners' || section === 'frames' ? {} : { ...BAR_ART, areas: {} };
      for (const [id, e] of Object.entries(entries)) {
        if (e === null) delete target[id];
        else if (!isObj(e)) errors.push(`ui.${section}.${id}: expected an object or null`);
        else if (!target[id] && !(typeof e.file === 'string' && isRect(e.rect))) errors.push(`ui.${section}.${id}: no default, give every field`);
        else if (e.rect !== undefined && !isRect(e.rect)) errors.push(`ui.${section}.${id}.rect: expected [x, y, w, h]`);
        else target[id] = { ...(target[id] ?? fresh), ...e } as BannerSlice & FrameSlice;
      }
      continue;
    }
    if (section === 'backdrops') {
      if (!isObj(entries)) errors.push('ui.backdrops: expected an object');
      else for (const [id, e] of Object.entries(entries)) mergeBackdrop(spec.backdrops, id, e, errors);
      continue;
    }
    if (section === 'spells' || section === 'fonts') {
      if (!isObj(entries)) {
        errors.push(`ui.${section}: expected an object`);
        continue;
      }
      for (const [name, e] of Object.entries(entries)) {
        if (e === null) delete spec[section][name];
        else if (typeof e === 'string' && e) spec[section][name] = e;
        else errors.push(`ui.${section}.${name}: expected ${section === 'spells' ? 'an icon file name' : 'a font file'} or null`);
      }
      continue;
    }
    if (section === 'maps') {
      if (!isObj(entries)) {
        errors.push('ui.maps: expected an object');
        continue;
      }
      for (const [key, e] of Object.entries(entries)) {
        if (key !== 'world' && key !== 'zones' && key !== 'arrow') errors.push(`ui.maps.${key}: unknown entry (expected world, zones or arrow)`);
        else if (e === null) spec.maps[key] = null;
        else if (!isObj(e)) errors.push(`ui.maps.${key}: expected an object or null`);
        else if (key === 'arrow' && e.rect !== undefined && !isRect(e.rect)) errors.push('ui.maps.arrow.rect: expected [x, y, w, h]');
        else spec.maps[key] = { ...DEFAULT_UI.maps[key], ...e } as never;
      }
      continue;
    }
    if (section === 'scenes') {
      if (!isObj(entries)) errors.push('ui.scenes: expected an object');
      else for (const [id, e] of Object.entries(entries)) mergeScene(spec.scenes, id, e, errors);
      continue;
    }
    if (!GRIDS.includes(section as Grid)) {
      errors.push(`ui.${section}: unknown section (expected ${GRIDS.join(', ')}, banners, frames, bar, quest, widgets, backdrops, windows, bag, spells, maps, scenes or fonts)`);
      continue;
    }
    if (!isObj(entries)) {
      errors.push(`ui.${section}: expected an object`);
      continue;
    }
    const target = spec[section as Grid];
    for (const [id, e] of Object.entries(entries)) {
      const at = `ui.${section}.${id}`;
      if (e === null) delete target[id];
      else if (isObj(e) && isPair(e.cell)) {
        const { cell: [col, row], ...opts } = e as { cell: [number, number] };
        const base = target[id] ?? DEFAULT_UI[section as Grid][id];
        if (!base) errors.push(`${at}.cell: no default texture for "${id}", give a file and a rect`);
        else target[id] = { ...base, ...opts, rect: [col * base.rect[2], row * base.rect[3], base.rect[2], base.rect[3]] };
      } else if (isObj(e) && typeof e.file === 'string' && isRect(e.rect)) target[id] = { ...PORTRAIT, ...(e as unknown as Slice) };
      else errors.push(`${at}: expected { file, rect }, { cell: [col, row] } or null`);
    }
  }
  return { spec, errors };
}

/** The fields of a scene entry: whether a value fits, and what was expected. */
const SCENE_FIELDS: Record<keyof SceneEntry, [(v: unknown) => boolean, string]> = {
  props: [(v) => SCENE_PROPS.includes(v as SceneProps), `one of ${SCENE_PROPS.join(', ')}`],
  decor: [(v) => v === null || SCENE_DECOR.includes(v as SceneDecor), `null or one of ${SCENE_DECOR.join(', ')}`],
  like: [(v) => Number.isInteger(v) && (v as number) > 0, 'a zone id'],
  icon: [(v) => typeof v === 'string' && v !== '', 'an icon file name'],
};

/** A ui.json backdrop entry merged field by field over its default (null drops it); a new one gives file, cell and inset. */
function mergeBackdrop(backdrops: Record<string, BackdropSlice>, id: string, e: unknown, errors: string[]): void {
  const at = `ui.backdrops.${id}`;
  if (e === null) return void delete backdrops[id];
  if (!isObj(e)) return void errors.push(`${at}: expected an object or null`);
  const b: Partial<BackdropSlice> = { ...backdrops[id], ...e };
  const before = errors.length;
  if (typeof b.file !== 'string' || !b.file) errors.push(`${at}.file: expected a texture file`);
  if (!(Number.isInteger(b.cell) && b.cell! >= 1)) errors.push(`${at}.cell: expected a positive integer`);
  if (!(typeof b.inset === 'number' && b.inset >= 0)) errors.push(`${at}.inset: expected texture pixels (a number, 0 or more)`);
  if (errors.length === before) backdrops[id] = b as BackdropSlice;
}

/** A ui.json scene entry merged field by field over the zone's (null drops the zone, decor null clears its decor). */
function mergeScene(scenes: Record<string, SceneEntry>, id: string, e: unknown, errors: string[]): void {
  const at = `ui.scenes.${id}`;
  if (!/^\d+$/.test(id)) return void errors.push(`${at}: expected a zone id (a number)`);
  if (e === null) return void delete scenes[id];
  if (!isObj(e)) return void errors.push(`${at}: expected an object or null`);
  const before = errors.length;
  for (const [k, v] of Object.entries(e)) {
    const field = SCENE_FIELDS[k as keyof SceneEntry];
    if (!field) errors.push(`${at}.${k}: unknown field (expected ${Object.keys(SCENE_FIELDS).join(', ')})`);
    else if (!field[0](v)) errors.push(`${at}.${k}: expected ${field[1]}`);
  }
  if (errors.length === before) scenes[id] = { ...scenes[id], ...(e as SceneEntry) };
}

/** A frame's areas in the pixelized picture: relative to its rect, scaled to the bitmap (2 decimals). */
export function scaleAreas(f: FrameSlice, width: number, height: number): Record<string, Rect> {
  const [x0, y0, w, h] = f.rect;
  const sx = width / w;
  const sy = height / h;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return Object.fromEntries(Object.entries(f.areas ?? {}).map(([k, [x, y, aw, ah]]) => [k, [r2((x - x0) * sx), r2((y - y0) * sy), r2(aw * sx), r2(ah * sy)] as const]));
}

/** The slice's rectangle of the texture (mirrored when `flipX`), or why it can't be cut. */
export function cutSlice(img: Rgba, s: Slice): Rgba | string {
  if (!inside(img, s.rect)) return `rect [${s.rect.join(', ')}] is outside the ${img.width}×${img.height} texture`;
  const part = cut(img, s.rect);
  if (!s.flipX) return part;
  const data = new Uint8Array(part.data.length);
  for (let y = 0; y < part.height; y++) {
    for (let x = 0; x < part.width; x++) data.set(part.data.subarray((y * part.width + x) * 4, (y * part.width + x) * 4 + 4), (y * part.width + (part.width - 1 - x)) * 4);
  }
  return { ...part, data };
}

/** The banner rebuilt with n slots (n ≥ 2), and each slot's rectangle in the rebuilt image. */
export function buildBanner(img: Rgba, b: BannerSlice, n: number): { img: Rgba; slots: Rect[] } | string {
  if (n < 2) return `needs at least 2 slots, got ${n}`;
  const [x, y, w] = b.rect;
  const parts: Array<readonly [number, number]> = [b.head, b.repeat, b.tail];
  for (const [y0, y1] of parts) {
    if (!(y1 > y0 && inside(img, [x, y + y0, w, y1 - y0]))) return `part [${y0}, ${y1}] is outside the ${img.width}×${img.height} texture`;
  }
  const part = ([y0, y1]: readonly [number, number]) => cut(img, [x, y + y0, w, y1 - y0]);
  const head = part(b.head);
  const rep = part(b.repeat);
  const centres = [b.slot.head, ...Array.from({ length: n - 2 }, (_, i) => head.height + i * rep.height + b.slot.repeat), head.height + (n - 2) * rep.height + b.slot.tail];
  const s = b.slot.side;
  return {
    img: vstack([head, ...Array<Rgba>(n - 2).fill(rep), part(b.tail)]),
    slots: centres.map((cy) => [b.slot.x - s / 2, cy - s / 2, s, s] as const),
  };
}
