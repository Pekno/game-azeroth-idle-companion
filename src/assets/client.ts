import { pl, tr } from '../i18n/index.ts';
import { BASE } from '../content/index.ts';
import { fnv1a } from '../sim/rng.ts';
import { TALENT_ART_IDS } from './talents.ts';
import { ITEM_KINDS, type Item, type ItemKind } from '../sim/types.ts';
import { keepsPixels } from './scene-pictures.ts';
import { nativeFactor, NATIVE_KEY } from './native-index.ts';
import { LIQUID_KINDS, REST_ICON, SCENE_DECOR, SCENE_PROPS, type ArtPicture, type Assets, type ClientPicture, type Drawn, type Liquid, type LiquidKind, type PixelIcon, type ZoneScene, type ZoneWater } from './types.ts';

/*
 * The client's pictures: src/assets/client.json, built by tools/pixelize-client.ts from the icons and interface
 * textures exported out of the game client into local/client (gitignored). The pixelized item icons (each world item's
 * own, by the client's tables, and a pool per item kind for the items with no id), class icons,
 * race faces (both genders), faction medallions and crests, UI icons, spell icons, the creation screen's race banners,
 * the HUD's unit frames and main menu bar, the windows' frames, the game's controls (buttons, scroll bars,
 * checkboxes…), the tooltip's and dialogs' borders, the maps, the zone scenes (colors from the zone vignettes), and the
 * client's fonts. Checked once at boot (assertClient), then put together with the drawn art (buildAssets). Pure: no
 * DOM, so the tests and the pixelizer check it directly.
 */

/**
 * The client's fonts the game writes with, by our id: the CSS family each is registered under at boot (index.ts
 * loadFonts), which main.css names. As the game's font styles use them: Friz Quadrata for every label, title, button,
 * tooltip, name and the quests' text (STANDARD_TEXT_FONT, QuestFont), Morpheus for the quests' titles and headings
 * (QuestTitleFont), Arial Narrow for the chat and the numbers (ChatFontNormal, NumberFontNormal, the bars' text),
 * Skurri for the fights' numbers floating off the struck (DAMAGE_TEXT_FONT).
 */
export const FONTS = { friz: 'Friz Quadrata', morpheus: tr('Morpheus'), arialn: 'Arial Narrow', skurri: tr('Skurri') } as const;
export type FontId = keyof typeof FONTS;

/** A font file in base64: a TrueType or OpenType file's first bytes ("\0\1\0\0", "OTTO" or "true"). */
const FONT_DATA = /^(AAEAAA|T1RUTw|dHJ1ZQ)[A-Za-z0-9+/]*={0,2}$/;

/** The native atlas's page and where each sized picture sits in it, by `NATIVE_KEY` (x, y, width, height in the page's pixels). */
export interface ClientAtlas {
  width: number;
  height: number;
  rects: Record<string, readonly [x: number, y: number, w: number, h: number]>;
}

export interface Client {
  /** The UI atlas (src/assets/ui-atlas.png), written by the pixelizer: required by `clientErrors`. */
  atlas?: ClientAtlas;
  /** The pixelizer's options for the item icons, kept for the record. */
  options?: Readonly<Record<string, unknown>>;
  /** Item icons by icon name (the client's file base name, lower case: "inv_misc_branch_01"), each one once. */
  icons: Record<string, ClientPicture>;
  /** Each world item's icon name, by item id ("item:5375"): the client's own (its Item table). */
  items: Record<string, string>;
  /** Each world achievement's icon name, by achievement id ("ach:<id>"): one of the icons above, which items may share. */
  achievements: Record<string, string>;
  /** Each world profession's icon name, by profession id ("mining"): one of the icons above. */
  professions: Record<string, string>;
  /** For each item kind (every kind has one), the icon names its world items use: the pool of an item with no id. */
  kinds: Record<ItemKind, readonly string[]>;
  /** By class id. */
  classes: Record<string, ClientPicture>;
  /** By race id. */
  races: Record<string, ClientPicture>;
  /** Heroines' faces, by race id. */
  racesF: Record<string, ClientPicture>;
  /** Medallions over the creation screen's race columns, by faction id. */
  factions: Record<string, ClientPicture>;
  /** Small crests, by faction id. */
  crests: Record<string, PixelIcon>;
  /** By UI icon id. */
  ui: Record<string, ClientPicture>;
  /** By icon name (`SpellDef.icon`). */
  spells: Record<string, PixelIcon>;
  art: Record<string, ArtPicture>;
  /** By zone id ("zone:<id>"). */
  scenes: Record<string, ZoneScene>;
  /** The client's water textures, by kind (every one of LIQUID_KINDS). */
  liquids: Record<LiquidKind, Liquid>;
  /** Each zone's water colours, by zone id ("zone:<id>"). */
  waters: Record<string, ZoneWater>;
  /** The client's font files, base64, by font id (every one of FONTS). */
  fonts: Record<FontId, string>;
}

/** The sections of client.json, all required (`options` aside). */
const SECTIONS = ['icons', 'items', 'achievements', 'professions', 'kinds', 'classes', 'races', 'racesF', 'factions', 'crests', 'ui', 'spells', 'art', 'scenes', 'liquids', 'waters', 'fonts'] as const;

/** What the game asks of each section by id: every class, race (both genders) and side of base.json, every spell. */
const REQUIRED: Partial<Record<(typeof SECTIONS)[number], { ids: readonly string[]; what: string }>> = {
  classes: { ids: Object.keys(BASE.classes), what: 'class' },
  races: { ids: BASE.races.map((r) => r.id), what: 'race' },
  racesF: { ids: BASE.races.map((r) => r.id), what: 'race' },
  factions: { ids: (BASE.factions ?? []).map((f) => f.id), what: 'faction' },
  crests: { ids: (BASE.factions ?? []).map((f) => f.id), what: 'faction' },
  // The class spells' icons depend on the world (tests/unit/assets.test.ts checks them); the rest spell's is the base's.
  spells: { ids: [REST_ICON], what: 'spell icon' },
  // The talent window's rank border, arrows and branches (src/assets/talents.ts); the trees' backgrounds depend on the world (tests/unit/talents-import.test.ts checks them).
  art: { ids: TALENT_ART_IDS, what: 'talent picture' },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const COLOR = /^#[0-9a-f]{6}$/i;

/** Every problem with the client's pictures (none: they are usable as a Client). */
export function clientErrors(data: unknown): string[] {
  const errors: string[] = [];
  const err = (at: string, msg: string) => errors.push(`${at}: ${msg}`);
  if (!isObj(data)) return ['client: expected an object'];
  for (const k of Object.keys(data)) if (k !== 'options' && k !== 'atlas' && !SECTIONS.includes(k as never)) err(k, 'unknown section');
  if (data.options !== undefined && !isObj(data.options)) err('options', 'expected an object');
  if (data.atlas === undefined) err('atlas', 'missing: run npm run client:pixelize');
  else checkAtlas(data.atlas, err);
  const icons = isObj(data.icons) ? data.icons : {};
  const iconName = (name: unknown, at: string) => {
    if (typeof name !== 'string') err(at, 'expected an icon name');
    else if (!Object.hasOwn(icons, name)) err(at, `unknown icon "${name}"`);
  };
  for (const section of SECTIONS) {
    const map = data[section];
    if (!isObj(map)) {
      err(section, 'expected an object');
      continue;
    }
    if (section === 'items' || section === 'achievements' || section === 'professions') {
      for (const [id, name] of Object.entries(map)) iconName(name, `${section}.${id}`);
      continue;
    }
    if (section === 'kinds') {
      for (const [k, pool] of Object.entries(map)) {
        if (!ITEM_KINDS.includes(k as ItemKind)) err(`kinds.${k}`, 'unknown item kind');
        else if (!Array.isArray(pool) || !pool.length) err(`kinds.${k}`, tr('expected a non-empty list of icon names'));
        else pool.forEach((name, i) => iconName(name, `kinds.${k}[${i}]`));
      }
      const missing = ITEM_KINDS.filter((k) => !(k in map));
      if (missing.length) err('kinds', `no pool for ${missing.join(', ')}`);
      continue;
    }
    if (section === 'scenes') {
      for (const [id, sc] of Object.entries(map)) checkScene(sc, `scenes.${id}`, err);
      continue;
    }
    if (section === 'liquids') {
      for (const [k, l] of Object.entries(map)) checkLiquid(l, `liquids.${k}`, err);
      const missing = LIQUID_KINDS.filter((k) => !(k in map));
      if (missing.length) err('liquids', `no texture for ${missing.join(', ')}`);
      continue;
    }
    if (section === 'waters') {
      for (const [id, w] of Object.entries(map))
        for (const k of ['lake', 'ocean'] as const) {
          const v = isObj(w) ? w[k] : undefined;
          if (!Array.isArray(v) || v.length !== 2 || !v.every((c) => typeof c === 'string' && COLOR.test(c))) err(`waters.${id}.${k}`, 'expected 2 #rrggbb colors');
        }
      continue;
    }
    if (section === 'fonts') {
      for (const [id, data] of Object.entries(map)) {
        if (!Object.hasOwn(FONTS, id)) err(`fonts.${id}`, 'unknown font');
        else if (typeof data !== 'string' || data.length % 4 || !FONT_DATA.test(data)) err(`fonts.${id}`, tr('expected a TrueType or OpenType file in base64'));
      }
      const missing = Object.keys(FONTS).filter((id) => !(id in map));
      if (missing.length) err('fonts', `no file for the font${pl(missing.length)} ${missing.join(', ')}`);
      continue;
    }
    for (const [id, icon] of Object.entries(map)) {
      checkPicture(icon, section, id, err);
      if (section === 'art' && isObj(icon) && icon.slots !== undefined) checkSlots(icon.slots, `art.${id}.slots`, err);
      if (section === 'art' && isObj(icon) && icon.areas !== undefined) {
        if (!isObj(icon.areas)) err(`art.${id}.areas`, 'expected { name: [x, y, width, height] }');
        else checkSlots(Object.values(icon.areas), `art.${id}.areas`, err);
      }
    }
    const need = REQUIRED[section];
    const missing = need?.ids.filter((id) => !(id in map)) ?? [];
    if (need && missing.length) err(section, `no picture for the ${need.what}${pl(missing.length)} ${missing.join(', ')}`);
  }
  if (isObj(data.atlas)) checkTwins(data, errors);
  return errors;
}

/** The client's pictures, checked: throws with every problem found. */
export function assertClient(data: unknown): Client {
  const errors = clientErrors(data);
  if (errors.length) throw new Error(`Invalid client pictures (src/assets/client.json):\n  ${errors.join('\n  ')}`);
  return data as Client;
}

function checkScene(sc: unknown, at: string, err: (at: string, msg: string) => void): void {
  if (!isObj(sc)) return err(at, 'expected an object');
  const color = (c: unknown) => typeof c === 'string' && COLOR.test(c);
  for (const [k, n] of [['sky', 2], ['leaf', 4], ['ground', 3], ['path', 2]] as const) {
    const v = sc[k];
    if (!Array.isArray(v) || v.length !== n || !v.every(color)) err(`${at}.${k}`, `expected ${n} #rrggbb colors`);
  }
  for (const k of ['far', 'trunk'] as const) if (!color(sc[k])) err(`${at}.${k}`, 'expected a #rrggbb color');
  if (!SCENE_PROPS.includes(sc.props as never)) err(`${at}.props`, `expected one of ${SCENE_PROPS.join(', ')}`);
  if (sc.dots !== undefined && !(Array.isArray(sc.dots) && sc.dots.every(color))) err(`${at}.dots`, 'expected a list of #rrggbb colors');
  if (sc.decor !== undefined && !SCENE_DECOR.includes(sc.decor as never)) err(`${at}.decor`, `expected one of ${SCENE_DECOR.join(', ')}`);
}

/** A water texture: its frames, squares of the same size whose rows hold only its levels' digits. */
function checkLiquid(l: unknown, at: string, err: (at: string, msg: string) => void): void {
  if (!isObj(l) || !Number.isInteger(l.levels) || (l.levels as number) < 2 || (l.levels as number) > 10) return err(at, 'expected { levels: 2 to 10, frames }');
  const frames = l.frames;
  if (!Array.isArray(frames) || !frames.length) return err(`${at}.frames`, tr('expected a non-empty list of bitmaps'));
  const n = frames[0]?.length;
  const row = new RegExp(`^[0-${(l.levels as number) - 1}]{${n}}$`);
  frames.forEach((f, i) => {
    if (!Array.isArray(f) || f.length !== n || !f.every((r) => typeof r === 'string' && row.test(r))) err(`${at}.frames[${i}]`, `expected ${n} rows of ${n} level digits`);
  });
}

function checkSlots(slots: unknown, at: string, err: (at: string, msg: string) => void): void {
  const ok = Array.isArray(slots) && slots.every((r) => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n)));
  if (!ok) err(at, 'expected a list of [x, y, width, height]');
}

function checkAtlas(atlas: unknown, err: (at: string, msg: string) => void): void {
  if (!isObj(atlas)) return err('atlas', 'expected an object');
  const { width, height, rects } = atlas;
  if (!Number.isInteger(width) || !Number.isInteger(height) || (width as number) < 1 || (height as number) < 1) err('atlas', 'expected a positive integer width and height');
  if (!isObj(rects)) return err('atlas.rects', 'expected an object');
  for (const [k, r] of Object.entries(rects)) {
    const ok = Array.isArray(r) && r.length === 4 && r.every((v) => Number.isInteger(v) && v >= 0) && r[2] >= 1 && r[3] >= 1;
    if (!ok) err(`atlas.rects.${k}`, 'expected [x, y, width, height], whole numbers');
    else if (r[0] + r[2] > (width as number) || r[1] + r[3] > (height as number)) err(`atlas.rects.${k}`, `outside the ${String(width)}×${String(height)} page`);
  }
}

/** The key of each section's pictures in the atlas (as tools/pixelize-client.ts writes them); the `icons` and `art` ones are by name. */
const ATLAS_KEY: Record<string, (id: string) => string> = {
  icons: NATIVE_KEY.item,
  classes: NATIVE_KEY.class,
  races: (id) => NATIVE_KEY.race(id, 'm'),
  racesF: (id) => NATIVE_KEY.race(id, 'f'),
  factions: NATIVE_KEY.faction,
  crests: NATIVE_KEY.crest,
  ui: NATIVE_KEY.ui,
  spells: NATIVE_KEY.spell,
  art: NATIVE_KEY.art,
};

/** With an atlas: every sized picture has a rect under its key, a whole multiple of its own size. */
function checkTwins(data: Record<string, unknown>, errors: string[]): void {
  const atlas = data.atlas as ClientAtlas;
  if (!isObj(atlas.rects)) return;
  for (const [section, key] of Object.entries(ATLAS_KEY)) {
    const map = data[section];
    if (!isObj(map)) continue;
    for (const [id, p] of Object.entries(map)) {
      if (!isObj(p) || !isSize(p.size)) continue;
      const k = key(id);
      const r = atlas.rects[k];
      if (!Array.isArray(r) || r.length !== 4) errors.push(`${section}.${id}: no rect "${k}" in the atlas`);
      else if (nativeFactor(r[2], r[3], p.size[0], p.size[1]) === null) errors.push(`${section}.${id}: the atlas rect "${k}" is ${r[2]}×${r[3]}, not a whole multiple of ${p.size[0]}×${p.size[1]}`);
    }
  }
}

const isSize = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n > 0);

/** A picture is either a bitmap with its palette or only a size; the scenes' pictures must keep their bitmap. */
function checkPicture(p: unknown, section: string, id: string, err: (at: string, msg: string) => void): void {
  const at = `${section}.${id}`;
  if (isObj(p) && !('bitmap' in p) && 'size' in p) {
    if (!isSize(p.size)) err(`${at}.size`, 'expected [width, height], positive whole numbers');
    if (keepsPixels(section, id)) err(at, 'a scene draws this picture: it must keep its bitmap and palette');
  } else checkIcon(p, at, err);
}

function checkIcon(icon: unknown, at: string, err: (at: string, msg: string) => void): void {
  if (!isObj(icon)) return err(at, 'expected an object');
  const pal = icon.palette;
  if (!isObj(pal)) return err(`${at}.palette`, 'expected an object');
  for (const [ch, col] of Object.entries(pal)) {
    if (ch.length !== 1 || ch === '.') err(`${at}.palette`, `bad key "${ch}" (one char, not ".")`);
    if (typeof col !== 'string' || !COLOR.test(col)) err(`${at}.palette.${ch}`, 'expected a #rrggbb color');
  }
  const bm = icon.bitmap;
  if (!Array.isArray(bm) || !bm.length || !bm.every((r) => typeof r === 'string' && r.length)) {
    return err(`${at}.bitmap`, tr('expected a non-empty list of rows'));
  }
  if (new Set(bm.map((r: string) => r.length)).size !== 1) err(`${at}.bitmap`, 'rows must all have the same length');
  const missing = new Set([...bm.join('')].filter((ch) => ch !== '.' && !(ch in pal)));
  if (missing.size) err(`${at}.bitmap`, `chars not in the palette: ${[...missing].join(' ')}`);
}

/** The game's pictures: the drawn art and the client's, each section where the game looks for it. */
export function buildAssets(drawn: Drawn, client: Client): Assets {
  return {
    atlas: client.atlas,
    heroes: drawn.heroes,
    outfits: drawn.outfits,
    schools: drawn.schools,
    uiOff: drawn.uiOff,
    themes: drawn.themes,
    itemIcons: client.icons,
    itemIconOf: client.items,
    achievementIconOf: client.achievements,
    professionIconOf: client.professions,
    itemPools: client.kinds,
    classIcons: client.classes,
    raceIcons: client.races,
    raceIconsF: client.racesF,
    crests: client.crests,
    factionIcons: client.factions,
    uiOverrides: client.ui,
    spellIcons: client.spells,
    art: client.art,
    scenes: client.scenes,
    liquids: client.liquids,
    waters: client.waters,
    fonts: client.fonts,
  };
}

/** Which of `n` pool icons an item gets: stable across sessions, since it only depends on its name. */
export const pickVariant = (name: string, n: number): number => fnv1a(name) % n;

/**
 * The name of an item's icon: a world item's own, by its id; an item with no id (a procedural one, a starter kit's)
 * one of its kind's pool, picked by its name. An id with no icon throws: client.json is older than the world.
 */
export function itemIconName(a: Pick<Assets, 'itemIconOf' | 'itemPools'>, it: Pick<Item, 'id' | 'kind' | 'name'>): string {
  if (it.id !== undefined) {
    const own = a.itemIconOf[it.id];
    if (!own) throw new Error(`No icon for the item ${it.id} (${it.name}): run npm run client:pixelize after the import`);
    return own;
  }
  const pool = a.itemPools[it.kind];
  if (!pool?.length) throw new Error(`No icons for the item kind "${it.kind}"`);
  return pool[pickVariant(it.name, pool.length)];
}
