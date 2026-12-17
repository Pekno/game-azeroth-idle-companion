import type { ClientAtlas } from './client.ts';
import type { MobShape } from '../content/types.ts';
import type { ItemKind, Role } from '../sim/types.ts';

/*
 * The game's pictures, every one a pixel bitmap (ASCII rows, one char per pixel, '.' is transparent) with its
 * palette: the game's own drawn art (drawn.ts: the characters' looks, outfits, schools, NPCs, dungeon themes and a few
 * UI glyphs) and the client's pictures (client.ts: src/assets/client.json, pixelized by tools/pixelize-client.ts from
 * the textures and icons exported out of the game client into local/client), put together once at boot (index.ts).
 */

export type Bitmap = readonly string[];
export type Palette = Readonly<Record<string, string>>;

/** A bitmap with its own palette (pixelized icons each have their colors). */
export interface PixelIcon {
  palette: Palette;
  bitmap: Bitmap;
}

/** A picture of the client served from the native atlas: only its size (in bitmap pixels) is kept, the pixels are in the atlas. */
export interface SizedPicture {
  size: readonly [width: number, height: number];
}

/** A client picture: with its pixels (what a scene canvas draws) or only its size. */
export type ClientPicture = PixelIcon | SizedPicture;

/** Whether a picture keeps its pixels (see scene-pictures.ts). */
export const hasPixels = (p: ClientPicture): p is PixelIcon => 'bitmap' in p;

/** A picture's width and height, in bitmap pixels. */
export const pictureSize = (p: ClientPicture): readonly [number, number] => ('bitmap' in p ? [p.bitmap[0].length, p.bitmap.length] : p.size);

/** x, y, width, height, in bitmap pixels. */
export type Rect = readonly [number, number, number, number];

/**
 * A free-standing picture. `slots` mark where things go on it in order (a race banner's faces),
 * `areas` by name (a unit frame's "portrait", "name", "hp", "mana").
 */
export type ArtPicture = ClientPicture & {
  slots?: readonly Rect[];
  areas?: Readonly<Record<string, Rect>>;
};

export interface DungeonTheme {
  rock: readonly [string, string, string];
  wall: string;
  floor: readonly [string, string, string];
  /** Accent pixels (torches, crystals…). */
  acc: string;
  decor?: 'embers' | 'water' | 'lamps';
}

/** What stands on a zone scene's ground line, and the far layer behind it. */
export const SCENE_PROPS = ['trees', 'pines', 'dead', 'palms', 'rocks', 'dunes', 'plains'] as const;
export type SceneProps = (typeof SCENE_PROPS)[number];

/** What moves over a zone scene. */
export const SCENE_DECOR = ['snow', 'embers', 'fog', 'fireflies'] as const;
export type SceneDecor = (typeof SCENE_DECOR)[number];

/** How a zone looks behind the group: colors by role and a biome, painted by render/scene.ts. */
export interface ZoneScene {
  /** Top of the sky, then the horizon. */
  sky: readonly [string, string];
  /** Far silhouettes: tree line, ridges, mesas, hills. */
  far: string;
  props: SceneProps;
  /** Foliage, or rock in a rocky zone; darkest first. */
  leaf: readonly [string, string, string, string];
  trunk: string;
  /** Base, light and dark speckles. */
  ground: readonly [string, string, string];
  path: readonly [string, string];
  /** Bright dots on the grass (flowers). */
  dots?: readonly string[];
  decor?: SceneDecor;
}

/** The client's two waters (LiquidType.csv): `lake` its lakes' and rivers' (`XTextures\river\lake_a`), `ocean` its sea's (`XTextures\ocean\ocean_h`). */
export const LIQUID_KINDS = ['lake', 'ocean'] as const;
export type LiquidKind = (typeof LIQUID_KINDS)[number];

/**
 * A water texture of the client, animated: grey frames the client tints with its light's water colours, each pixelized to a tileable
 * square of luminance levels, `'0'` (darkest) to `String(levels - 1)`.
 */
export interface Liquid {
  levels: number;
  frames: readonly Bitmap[];
}

/**
 * A zone's water colours, its light's at midday (LightData's `RiverCloseColor`, `RiverFarColor`, `OceanCloseColor`, `OceanFarColor`): the near one where the water
 * is shallow, the far one where it is deep.
 */
export interface ZoneWater {
  lake: readonly [near: string, far: string];
  ocean: readonly [near: string, far: string];
}

/** What sets a race apart on the sprites (render/body.ts; the portraits are the client's race faces). */
export type HeroFeature = 'none' | 'beard' | 'ears' | 'bigEars' | 'horns' | 'fins' | 'tusks' | 'gaunt';

export interface HeroLook {
  skin: string;
  hair: string;
  eye: string;
  feature: HeroFeature;
  /** Horns, fins, tusks. */
  accent?: string;
  /** A head shorter in the creation sprite. */
  short?: boolean;
}

/** What a class wears over its body: sets the arms, legs, boots and head, never the tunic (the class color). */
export type ArmorKind = 'plate' | 'mail' | 'leather' | 'cloth';
export type HeadGear = 'helm' | 'hood' | 'hat' | 'circlet' | 'mask' | 'candle' | 'none';
/** How a class fights in the scenes: up close, with a bow or gun, or with spells. */
export type AttackStyle = 'melee' | 'shoot' | 'cast';
/** The shared rest spell's icon (« Manger et boire »): the client's fork and knife, the only spell icon that isn't a class spell's. */
export const REST_ICON = 'inv_misc_fork&knife';
export const SCHOOLS = ['physical', 'holy', 'frost', 'fire', 'shadow', 'nature', 'arcane', 'storm'] as const;
export type School = (typeof SCHOOLS)[number];
/** Six tones of a school, darkest first: bolts, glows, the staff's gem, sparks that age down the row. */
export type SchoolPalette = readonly [string, string, string, string, string, string];

/** How a class looks and moves in the scenes, the creation screen and the character window. */
export interface ClassLook {
  armor: ArmorKind;
  head: HeadGear;
  /** Hood, hat or mask color. */
  headColor?: string;
  /** Belt, hem, cuffs and the helm's band. */
  trim: string;
  /** Spikes on the shoulders (cloth only; plate and mail have their own pauldrons). */
  spikes?: boolean;
  /** A cape behind the body, this color. */
  cape?: string;
  /** What a `shoot` class aims with when no ranged item says otherwise. */
  ranged?: ItemKind;
  /** A shield in the off hand: always, or when the character is the tank. */
  shield?: 'always' | 'tank';
  /** A second weapon like the first in the off hand (teammates; the hero shows their real off hand). */
  dual?: boolean;
  attack: AttackStyle;
  school: School;
  /** A beast's body to fight in, by role (the druid's bear and cat): it fights in melee, then turns back. */
  forms?: Partial<Record<Role, MobShape>>;
}

/** The game's own drawn art (drawn.ts). */
export interface Drawn {
  /** Hero looks by race id (base.json): the sprites' faces and hair (render/body.ts). */
  heroes: Readonly<Record<string, HeroLook>>;
  /** Class looks by class id (base.json); a class without one is drawn in cloth with a staff. */
  outfits: Readonly<Record<string, ClassLook>>;
  schools: Readonly<Record<School, SchoolPalette>>;
  /** Dimmed UI icons by id, each the id of the icon it greys (`tankOff` → `tank`, the client's role picture). */
  uiOff: Readonly<Record<string, string>>;
  /** Dungeon themes by id (world.json's dungeons' and raids' `theme`). */
  themes: Readonly<Record<string, DungeonTheme>>;
}

/** Every picture the game shows: the drawn art and the client's, by section (index.ts serves them by id). */
export interface Assets extends Drawn {
  /** Where each sized picture sits in the UI atlas page (client.json's `atlas`); absent until the pixelizer wrote one. */
  atlas?: ClientAtlas;
  /** Item icons by icon name (the client's file base name, "inv_misc_branch_01"). */
  itemIcons: Readonly<Record<string, ClientPicture>>;
  /** Each world item's icon name, by item id ("item:5375"): the client's own (client.ts itemIconName). */
  itemIconOf: Readonly<Record<string, string>>;
  /** Each world achievement's icon name, by achievement id ("ach:<id>"), one of `itemIcons`. */
  achievementIconOf: Readonly<Record<string, string>>;
  /** Each world profession's icon name, by profession id ("mining"), one of `itemIcons`. */
  professionIconOf: Readonly<Record<string, string>>;
  /** For each item kind, the icon names its world items use: an item with no id picks one by its name (client.ts pickVariant). */
  itemPools: Readonly<Record<ItemKind, readonly string[]>>;
  /** Class icons by class id. */
  classIcons: Readonly<Record<string, ClientPicture>>;
  /** Race faces by race id. */
  raceIcons: Readonly<Record<string, ClientPicture>>;
  /** The heroines' faces by race id. */
  raceIconsF: Readonly<Record<string, ClientPicture>>;
  /** Crests by faction id (the two sides; the zones' reputation factions have none: the tabard stands for them). */
  crests: Readonly<Record<string, PixelIcon>>;
  /** Medallions over the creation screen's race columns, by faction id. */
  factionIcons: Readonly<Record<string, ClientPicture>>;
  /** The client's UI icons, by UI icon id (the roles, the coins, the roll buttons, the Town's doors…). */
  uiOverrides: Readonly<Record<string, ClientPicture>>;
  /** Spell icons by icon name (`SpellDef.icon`), and the rest spell's (REST_ICON). */
  spellIcons: Readonly<Record<string, PixelIcon>>;
  /**
   * Free-standing pictures by id: the race banners ("banner:<faction id>"), the unit frames, the main menu bar's
   * pieces ("actionBar", "xpBar", "micro:<window id>"…), the windows' frames, the controls, the backdrops, the paper
   * doll's empty slots ("slot:<slot id>"), the world map, each zone's map ("zoneMap:<id>") and the map arrow.
   */
  art: Readonly<Record<string, ArtPicture>>;
  /** Zone scenes by zone id ("zone:<id>"); a zone without one gets the drawn forest (drawn.ts DEFAULT_SCENE). */
  scenes: Readonly<Record<string, ZoneScene>>;
  /** The client's animated water textures, by kind (client.ts LIQUIDS). */
  liquids: Readonly<Record<LiquidKind, Liquid>>;
  /** Each zone's water colours, by zone id ("zone:<id>"). */
  waters: Readonly<Record<string, ZoneWater>>;
  /** The client's font files in base64, by font id (client.ts FONTS: friz, morpheus, arialn). */
  fonts: Readonly<Record<string, string>>;
}
