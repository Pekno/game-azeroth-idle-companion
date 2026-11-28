import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDump } from '../import-cmangos/sql.ts';
import { readTable } from '../lib/item-icons.ts';
import { readHeroes, readNpcs, table, type Hero } from './characters.ts';

/*
 * What gets baked: the 80 heroes of heroes.json (committed, edited by the workshop) and every creature display
 * src/content/world.json uses, where their exports are (local/client/heroes/<name>/, local/client/mobs/…) and how a
 * display id resolves to the client's model and skin. The weapons of a humanoid display come from the CMaNGOS dump.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const HEROES_DIR = join(ROOT, 'local/client/heroes');
export const MOBS_DIR = join(ROOT, 'local/client/mobs');
export const OBJECTS_DIR = join(ROOT, 'local/client/objects');
export const NPCS_DIR = join(ROOT, 'local/client/npcs');
export const ITEMS_DIR = join(ROOT, 'local/client/items');
/**
 * The mining pick the client hangs on a miner's right hand (SpellVisualKitModelAttach 367233 of Mining 2575's kit 166,
 * effect name 171 -> FileDataID 166560, spells/miningpick_spellobject.m2, attachment 22 = SpellRightHand): exported by
 * `bake:export -- --pick` into local/client/props/pick/.
 */
export const PICK = { model: 166560, attachment: 22, dir: join(ROOT, 'local/client/props/pick') };
export const BAKE_DIR = join(ROOT, 'local/bake');
export const SHEETS_DIR = join(ROOT, 'src/assets/sheets');
const DISPLAYS_FILE = join(BAKE_DIR, 'displays.json');
const CMANGOS = join(ROOT, 'local/cmangos');

/** The glTF an export wrote under a folder (the one named `file`, lower case, when given: a prop re-exported over another leaves both), or undefined (also for a folder that cannot be read). */
export function gltfIn(dir: string, file?: string): string | undefined {
  try {
    if (!existsSync(dir)) return undefined;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.isDirectory()) {
        const found = gltfIn(path, file);
        if (found) return found;
      } else if (e.name.endsWith('.gltf') && (!file || e.name.toLowerCase() === file)) return path;
    }
  } catch {
    // a folder Windows keeps « delete pending »
  }
  return undefined;
}

/* ---------- the lists ---------- */

/** A model to bake: its sheet is `src/assets/sheets/<sheet>`, its export is under `dir`. */
export interface Model {
  kind: 'hero' | 'monster' | 'steed' | 'rider' | 'object' | 'node' | 'npc';
  /** `<race>.<Class>.<g>` for a hero, `monster.<displayId>`, `steed.<displayId>`, `rider.<hero>.<displayId>`, `object.<displayId>`, `node.<displayId>`, `npc.<key>`. */
  out: string;
  /**
   * The sheet's path under src/assets/sheets/: `heroes/<out>.png`, `monsters/<displayId>.png`, `steeds/<displayId>.png`,
   * `riders/<hero>.<displayId>.png`, `objects/<displayId>.png`, `nodes/<displayId>.png`, `npcs/<key>.png`.
   */
  sheet: string;
  /** The folder of its export. */
  dir: string;
  /** Multiplies the bake's scale (a mob's CreatureModelScale). */
  scale: number;
  /** A monster's display id (a game object's: its GameObjectDisplayInfo id). */
  display?: number;
  /**
   * A humanoid creature display (ExtendedDisplayInfoID ≠ 0): exported as a character, per display, holding weapons. Not
   * the `npc` kind: that one is a game person (the Town's, the quest giver, the escortee) with a look of npcs.json.
   */
  npc?: boolean;
  /** The display name, for a monster. */
  label?: string;
  /** A steed or a rider's: the flight master's flyer (moving is flying), not a mount. */
  flyer?: boolean;
  /** A rider sheet's hero (a key of heroes.json), riding the display. */
  rider?: string;
  /** The model's own scale in the scene, the camera's staying the hero's: a rider's mount (its CreatureModelScale). */
  modelScale?: number;
  /** A rider's own scale in the scene (its race's: the tauren's ×1.35). */
  riderScale?: number;
}

export const heroModel = (name: string): Model => ({ kind: 'hero', out: name, sheet: `heroes/${name}.png`, dir: join(HEROES_DIR, name), scale: heroDisplay(name).scale });
export function mobModel(displayId: number | string): Model {
  const id = Number(displayId);
  const d = displayInfo(id);
  // Many displays share a model and a skin and differ in scale only: those share one export.
  const dir = d.extended ? `npc${id}` : `m${d.model}-${d.textures.join('_') || '0'}`;
  return { kind: 'monster', out: `monster.${id}`, sheet: `monsters/${id}.png`, dir: join(MOBS_DIR, dir), scale: d.scale, display: id, npc: d.extended > 0, label: worldDisplays().get(id)?.names[0] };
}

/** The creatures of the game that wear a display. */
export interface WorldDisplay {
  /** CMaNGOS creature entries, the first the one whose weapons an NPC display takes. */
  entries: number[];
  names: string[];
}
interface WorldInstance {
  bosses: Array<{ name: string; loot?: string; look: { display: number }; adds?: Array<{ id: string }> }>;
  packs: Array<{ name: string; look: { display: number }; mobs?: Array<{ id: string; loot?: string }> }>;
}
let worldNow: Map<number, WorldDisplay> | undefined;
/**
 * Every display world.json uses: its zones' mobs, and its dungeons' and raids' bosses and packs (a pack's look by its
 * first mob, and each of its creatures in its own). Read once per process: the world changes with each import.
 */
export function worldDisplays(): Map<number, WorldDisplay> {
  if (worldNow) return worldNow;
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as {
    zones: Array<{ mobs: Array<{ id: string; name: string; display: number }>; questMobs?: Array<{ id: string; name: string; display: number; hidden?: true }> }>;
    dungeons: WorldInstance[];
    raids: WorldInstance[];
    creatures: Record<string, { name: string; display: number }>;
  };
  const out = new Map<number, WorldDisplay>();
  const add = (display: number | undefined, name: string, ref: string | undefined) => {
    if (!display) return;
    const w = out.get(display) ?? { entries: [], names: [] };
    const entry = Number(/(\d+)/.exec(ref ?? '')?.[1]);
    if (entry && !w.entries.includes(entry)) w.entries.push(entry);
    if (!w.names.includes(name)) w.names.push(name);
    out.set(display, w);
  };
  for (const z of world.zones) for (const m of [...z.mobs, ...(z.questMobs ?? []).filter((q) => !q.hidden)]) add(m.display, m.name, m.id);
  for (const d of [...world.dungeons, ...world.raids]) {
    for (const b of d.bosses) {
      add(b.look.display, b.name, b.loot);
      // Each add that fights beside a boss, in its own display (src/content/displays.ts instanceDisplays).
      for (const m of b.adds ?? []) add(world.creatures[m.id]?.display, world.creatures[m.id]?.name ?? b.name, m.id);
    }
    for (const p of d.packs) {
      add(p.look.display, p.name, p.mobs?.[0]?.loot);
      // Each creature a pull puts on the field, in its own display (render/arena.ts).
      for (const m of p.mobs ?? []) add(world.creatures[m.id]?.display, world.creatures[m.id]?.name ?? p.name, m.id);
    }
  }
  return (worldNow = out);
}

/** The 80 heroes, a monster per display of the world and per druid form, then the steeds and their riders, then the game objects. */
export function listModels(): Model[] {
  const heroes = Object.keys(readHeroes()).map(heroModel);
  const mobs = creatureDisplays().map((id) => mobModel(id));
  return [...heroes, ...mobs, ...steedModels(), ...riderModels(), ...objectModels(), ...nodeModels(), ...npcModels()];
}

/** A model by its out name (`troll.Mage.m`, `monster.123`, `steed.2404`, `rider.humain.Guerrier.m.2404`, `object.259`) or a bare display id of the world. */
export function modelByName(name: string): Model | undefined {
  const id = /^(?:monster\.)?(\d+)$/.exec(name)?.[1];
  if (id) return creatureDisplays().includes(Number(id)) ? mobModel(id) : undefined;
  if (/^(steed|rider)\./.test(name)) return [...steedModels(), ...riderModels()].find((m) => m.out === name);
  if (/^object\./.test(name)) return objectModels().find((m) => m.out === name);
  if (/^node\./.test(name)) return nodeModels().find((m) => m.out === name);
  if (/^npc\./.test(name)) return readNpcs()[name.slice(4)] ? npcModel(name.slice(4)) : undefined;
  return readHeroes()[name] ? heroModel(name) : undefined;
}

/* ---------- druid forms, steeds and riders ---------- */

type Side = 'alliance' | 'horde';
interface BaseFile {
  races: Array<{ id: string; faction: Side; mountDisplays?: [number, number]; forms?: Record<string, number>; pet?: { display: number } }>;
  /** The Town's training dummy (its display is baked as a creature). */
  dummy: { display: number };
  objectDisplays?: Record<string, number>;
}
interface WorldFlyers {
  flyers?: Array<{ id: string; display: number }>;
  zones: Array<{ flyers?: Record<Side, string> }>;
}
const readBase = (): BaseFile => JSON.parse(readFileSync(join(ROOT, 'src/content/base.json'), 'utf8'));

/**
 * The displays baked as creatures: the world's, the druid's forms (base.json's races' `forms`, travel included), the hunter's
 * pets (their `pet`), the warlock's demons and the shaman's totems (the creatures a class line summons as a pet or a totem),
 * the looks a transform gives (every spell's `morph`: Polymorph's sheep) and the Town's training dummy (base.json `dummy`), in id order.
 */
export function creatureDisplays(): number[] {
  const forms = readBase().races.flatMap((r) => Object.values(r.forms ?? {}));
  const pets = readBase().races.flatMap((r) => (r.pet ? [r.pet.display] : []));
  return [...new Set([...worldDisplays().keys(), ...forms, ...pets, ...summonDisplays(), readBase().dummy.display])].sort((x, y) => x - y);
}

/** The displays of the creatures a class line summons as a pet or a totem (classSpells → spells → creatures of world.json) and of the creatures a spell's `morph` makes of its victim (any spell). */
function summonDisplays(): number[] {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as {
    classSpells: Record<string, { lines: Array<{ ranks: Array<{ id: number }> }> }>;
    spells: Record<string, { morph?: string; effects: Array<{ kind: string; what?: string; creature?: string }> }>;
    creatures: Record<string, { display: number }>;
  };
  const out = new Set<number>();
  for (const c of Object.values(world.classSpells)) {
    for (const l of c.lines) {
      for (const r of l.ranks) {
        for (const e of world.spells[String(r.id)]?.effects ?? []) {
          const creature = e.kind === 'summon' && (e.what === 'pet' || e.what === 'totem') && e.creature ? world.creatures[e.creature] : undefined;
          if (creature) out.add(creature.display);
        }
      }
    }
  }
  for (const s of Object.values(world.spells)) {
    const creature = s.morph ? world.creatures[s.morph] : undefined;
    if (creature) out.add(creature.display);
    // (A creature's summon that joins its side of the fight, `what: 'add'`: src/content/displays.ts addDisplays.)
    for (const e of s.effects) {
      const add = e.kind === 'summon' && e.what === 'add' && e.creature ? world.creatures[e.creature] : undefined;
      if (add) out.add(add.display);
    }
  }
  return [...out];
}

/** Each side's flyers: the displays of the world's flight masters' beasts, the zones' `flyers`. */
export function flyerDisplays(): Record<Side, number[]> {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as WorldFlyers;
  const display = new Map((world.flyers ?? []).map((f) => [f.id, f.display]));
  const out: Record<Side, Set<number>> = { alliance: new Set(), horde: new Set() };
  for (const z of world.zones) {
    for (const side of ['alliance', 'horde'] as const) {
      const d = z.flyers && display.get(z.flyers[side]);
      if (d) out[side].add(d);
    }
  }
  return { alliance: [...out.alliance].sort((x, y) => x - y), horde: [...out.horde].sort((x, y) => x - y) };
}

/** A mount or a flyer alone (the stable's stall, the perch): two rows, standing and moving. */
export function steedModel(display: number, flyer: boolean): Model {
  return { ...mobModel(display), kind: 'steed', out: `steed.${display}`, sheet: `steeds/${display}.png`, flyer, label: undefined };
}

/** A hero on a mount or a flyer: the mount at its CreatureModelScale, the hero at the camera's scale. */
export function riderModel(hero: string, display: number, flyer: boolean): Model {
  const m = mobModel(display);
  return { ...m, kind: 'rider', out: `rider.${hero}.${display}`, sheet: `riders/${hero}.${display}.png`, scale: 1, modelScale: m.scale, riderScale: heroDisplay(hero).scale, flyer, rider: hero, label: undefined };
}

/** Every race's two mounts (base.json's `mountDisplays`), then each side's flyers. */
export function steedModels(): Model[] {
  const mounts = [...new Set(readBase().races.flatMap((r) => r.mountDisplays ?? []))].sort((x, y) => x - y);
  const flyers = flyerDisplays();
  return [...mounts.map((d) => steedModel(d, false)), ...[...new Set([...flyers.alliance, ...flyers.horde])].map((d) => steedModel(d, true))];
}

/** Each hero on its race's two mounts and on its side's flyers (a party member is always of the hero's side). */
export function riderModels(): Model[] {
  const races = new Map(readBase().races.map((r) => [r.id, r]));
  const flyers = flyerDisplays();
  const out: Model[] = [];
  for (const hero of Object.keys(readHeroes())) {
    const race = races.get(hero.split('.')[0]);
    if (!race) throw new Error(`${hero}: race ${hero.split('.')[0]} is not in base.json`);
    for (const d of race.mountDisplays ?? []) out.push(riderModel(hero, d, false));
    for (const d of flyers[race.faction]) out.push(riderModel(hero, d, true));
  }
  return out;
}

/**
 * The game objects drawn from a sheet: base.json's `objectDisplays`, a GameObjectDisplayInfo id each. The M2 carries its
 * own textures, and its size is the client's (the CMaNGOS gameobject_template `size` of the game's chests is 1).
 */
export function objectModel(display: number): Model {
  return { kind: 'object', out: `object.${display}`, sheet: `objects/${display}.png`, dir: join(OBJECTS_DIR, `g${display}`), scale: 1, display };
}
export function objectModels(): Model[] {
  return [...new Set(Object.values(readBase().objectDisplays ?? {}))].sort((x, y) => x - y).map(objectModel);
}

/**
 * The resource nodes drawn from a sheet: a GameObjectDisplayInfo id per display of the world's zones' `nodes` (the veins
 * and herb bushes), in the objects' export folder convention. The model's scale is the node's `size` (the dump's; the
 * most common one when two nodes share a display, else the smallest). The M2 carries its own textures.
 */
export function nodeModel(display: number, size = 1): Model {
  return { kind: 'node', out: `node.${display}`, sheet: `nodes/${display}.png`, dir: join(OBJECTS_DIR, `g${display}`), scale: size, display };
}
export function nodeModels(): Model[] {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as {
    zones: Array<{ nodes?: Array<{ display: number; size: number }>; quests?: Array<{ goals?: Array<{ kind: string; object?: string; from?: Array<{ object?: string }> }> }> }>;
    objects?: Record<string, { display: number; size: number }>;
  };
  const sizes = new Map<number, Map<number, number>>();
  const count = (display: number, size: number) => {
    const by = sizes.get(display) ?? new Map<number, number>();
    by.set(size, (by.get(size) ?? 0) + 1);
    sizes.set(display, by);
  };
  for (const z of world.zones) for (const n of z.nodes ?? []) count(n.display, n.size);
  // The objects the quests gather from or use (src/content/displays.ts questObjectDisplays) go through the same pipeline.
  const used = new Set<string>();
  for (const z of world.zones) {
    for (const q of z.quests ?? []) {
      for (const g of q.goals ?? []) {
        if (g.kind === 'gather') for (const f of g.from ?? []) used.add(f.object!);
        else if (g.kind === 'use' && g.object) used.add(g.object);
      }
    }
  }
  for (const id of used) if (world.objects?.[id]) count(world.objects[id].display, world.objects[id].size);
  return [...sizes].sort((a, b) => a[0] - b[0]).map(([display, by]) => nodeModel(display, [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]));
}

/** A game person (src/assets/npc-sheets.ts): a saved character like a hero's, from npcs.json, with the hero's sheet layout. */
export function npcModel(key: string): Model {
  return { kind: 'npc', out: `npc.${key}`, sheet: `npcs/${key}.png`, dir: join(NPCS_DIR, key), scale: lookDisplay(npcLook(key), key).scale };
}
/** Every key of npcs.json, sorted. */
export function npcModels(): Model[] {
  return Object.keys(readNpcs()).sort().map(npcModel);
}

/** A creature model's attachment point: its bone and its position in the model's space (WoW axes: x forward, y left, z up). */
export type Point = { bone: number; position: [number, number, number] };
let attachmentsNow: Record<string, Record<string, Point>> | undefined;
/**
 * A character model's attachment points by M2 FileDataID (local/bake/attachments.json, read through wow.export by
 * `bake:export -- --sequences` alongside the sequences): where the pick hangs on a hero or an NPC.
 */
export function modelPoints(model: number): Record<string, Point> {
  const file = join(BAKE_DIR, 'attachments.json');
  attachmentsNow ??= existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const points = attachmentsNow![model];
  if (!points) throw new Error(`model ${model} has no attachments in local/bake/attachments.json (npm run bake:export -- --sequences)`);
  return points;
}

/** A creature export's attachment points by id, from its attachment-points.json (control.cjs). */
export function pointsOf(dir: string): Record<string, Point> {
  const file = join(dir, 'attachment-points.json');
  if (!existsSync(file)) throw new Error(`no attachment-points.json in ${dir}: re-export it (npm run bake:export -- --only <it> --force)`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** A mount's seat: its attachment 0 (MountMain). */
export function seatOf(dir: string): Point {
  const seat = pointsOf(dir)['0'];
  if (!seat) throw new Error(`${dir}: the model has no attachment 0, no seat for a rider`);
  return seat;
}

/** Where an item's model is exported, once for every creature that holds it (local/client/items/i<id>/, with its item.json). */
export const itemDir = (item: number) => join(ITEMS_DIR, `i${item}`);

/** A weapon a plain creature holds: its slot (16 main hand, 17 off hand), its item, and the attachment it hangs at. */
export interface HeldWeapon {
  slot: string;
  item: number;
  /** 1 the right hand (HandRight), 2 the left (HandLeft), 0 a shield's place (Shield). */
  attachment: number;
}
const SHIELD = 14; // INVTYPE_SHIELD
/**
 * The weapons a plain creature display holds, as the client hangs them on the model's own attachments (a kobold's pick,
 * a murloc's spear, the Unholy Axe that an invisible stalker holds): those of the first game creature wearing it, as an
 * NPC display's (`weaponsOf`). A humanoid display holds them in its character export already.
 */
export async function heldOf(m: Model): Promise<HeldWeapon[]> {
  if (m.kind !== 'monster' || m.npc) return [];
  return Object.entries(await weaponsOf(m.display!)).map(([slot, item]) => ({
    slot,
    item,
    attachment: slot === '17' ? (itemType(item) === SHIELD ? 0 : 2) : 1,
  }));
}

/* ---------- the client's tables ---------- */

type Rows = Array<Record<string, string>>;
const byId = new Map<string, Map<string, Record<string, string>>>();
/** A client table's row by its ID, read once. */
function row(tableName: string, id: string | number): Record<string, string> | undefined {
  let m = byId.get(tableName);
  if (!m) {
    m = new Map((table(tableName).rows as Rows).map((r) => [r.ID, r]));
    byId.set(tableName, m);
  }
  return m.get(String(id));
}

export interface DisplayInfo {
  /** The model's FileDataID (CreatureModelData). */
  model: number;
  /** The skin's texture FileDataIDs, the non-zero ones in order. */
  textures: number[];
  /** Its size in the client: the display's CreatureModelScale times its model's ModelScale (the tauren woman's 1.25). */
  scale: number;
  /** ExtendedDisplayInfoID: not 0 for a humanoid, whose look is a character's. */
  extended: number;
}
/** What the client says a creature display is made of. */
export function displayInfo(displayId: string | number): DisplayInfo {
  const d = row('CreatureDisplayInfo', displayId);
  if (!d) throw new Error(`display ${displayId} is not in local/client/CreatureDisplayInfo.csv`);
  const m = row('CreatureModelData', d.ModelID);
  if (!m) throw new Error(`display ${displayId}: model ${d.ModelID} is not in local/client/CreatureModelData.csv`);
  const model = Number(m.FileDataID);
  if (!model) throw new Error(`display ${displayId}: model ${d.ModelID} has no file`);
  const scale = Number(d.CreatureModelScale);
  const modelScale = Number(m.ModelScale);
  return {
    model,
    textures: d.TextureVariationFileDataID.split(',').map(Number).filter(Boolean),
    scale: (scale > 0 ? scale : 1) * (modelScale > 0 ? modelScale : 1),
    extended: Number(d.ExtendedDisplayInfoID) || 0,
  };
}

/** A game object display's model file (GameObjectDisplayInfo.FileDataID). */
export function objectFile(displayId: string | number): number {
  const d = row('GameObjectDisplayInfo', displayId);
  if (!d) throw new Error(`object display ${displayId} is not in local/client/GameObjectDisplayInfo.csv`);
  const model = Number(d.FileDataID);
  if (!model) throw new Error(`object display ${displayId} (${d.ModelName}) has no file`);
  return model;
}

/** The M2 file whose clips a sheet plays: the hero's or the NPC's character model, a game object's, else the display's (a rider's: its mount's). */
export const modelFile = (m: Model): number => (m.kind === 'hero' ? heroDisplay(m.out).model : m.kind === 'npc' ? lookDisplay(npcLook(m.out.slice(4)), m.out).model : m.kind === 'object' || m.kind === 'node' ? objectFile(m.display!) : displayInfo(m.display!).model);

/** A character look's model, as the client sizes it: its ChrModel's display (the tauren man ×1.35, the gnomes ×1.15). */
export function lookDisplay(look: Hero, name = 'look'): DisplayInfo {
  const chr = row('ChrModel', look.model_id);
  if (!chr) throw new Error(`${name}: ChrModel ${look.model_id} is not in local/client/ChrModel.csv`);
  return displayInfo(chr.DisplayID);
}

/** A hero's character model. */
export function heroDisplay(hero: string): DisplayInfo {
  const h = readHeroes()[hero];
  if (!h) throw new Error(`${hero} is not in heroes.json`);
  return lookDisplay(h, hero);
}

/** An NPC's look in npcs.json, by sheet key; throws naming the key when it isn't there. */
export function npcLook(key: string): Hero {
  const look = readNpcs()[key];
  if (!look) throw new Error(`${key} is not in npcs.json (npm run bake:characters -- --npcs adds the missing ones)`);
  return look;
}

/* ---------- the game's creatures and their displays ---------- */

export interface Creature {
  entry: number;
  name: string;
  /** The creature's ModelId1–4 that the client knows. */
  displays: number[];
  /** Its main-hand and off-hand item ids (creature_equip_template equipentry1, 2; 0 for none). */
  equip: [number, number];
}
interface DisplaysCache {
  format: number;
  /** The dump's mtime the cache was built from. */
  dump: number;
  creatures: Creature[];
}
const CACHE_FORMAT = 2;

const dumpFiles = () => (existsSync(CMANGOS) ? readdirSync(CMANGOS).filter((f) => /\.sql(\.gz)?$/i.test(f)).map((f) => join(CMANGOS, f)) : []);

let creaturesNow: Promise<Creature[]> | undefined;
/** creature_template's entries, displays and weapons, cached in local/bake/displays.json and rebuilt when the dump is newer. */
export function creatures(): Promise<Creature[]> {
  return (creaturesNow ??= loadCreatures().catch((e) => {
    creaturesNow = undefined;
    throw e;
  }));
}
async function loadCreatures(): Promise<Creature[]> {
  const files = dumpFiles();
  if (!files.length) throw new Error('no CMaNGOS dump in local/cmangos/');
  const mtime = Math.max(...files.map((f) => statSync(f).mtimeMs));
  if (existsSync(DISPLAYS_FILE)) {
    const cache = JSON.parse(readFileSync(DISPLAYS_FILE, 'utf8')) as DisplaysCache;
    if (cache.format === CACHE_FORMAT && cache.dump >= mtime) return cache.creatures;
  }
  const dump = await readDump(files, new Set(['creature_template', 'creature_equip_template']));
  const t = dump.tables.get('creature_template');
  const eq = dump.tables.get('creature_equip_template');
  if (!t) throw new Error('the dump has no creature_template');
  if (!eq) throw new Error('the dump has no creature_equip_template');
  const col = (tb: { columns: string[] }, n: string) => {
    const i = tb.columns.findIndex((c) => c.toLowerCase() === n.toLowerCase());
    if (i < 0) throw new Error(`no ${n} column`);
    return i;
  };
  const equips = new Map<number, [number, number]>();
  const [eEntry, e1, e2] = ['entry', 'equipentry1', 'equipentry2'].map((n) => col(eq, n));
  for (const r of eq.rows) equips.set(Number(r[eEntry]), [Math.max(0, Number(r[e1])) || 0, Math.max(0, Number(r[e2])) || 0]);
  const [entry, name, equip, ...models] = ['Entry', 'Name', 'EquipmentTemplateId', 'ModelId1', 'ModelId2', 'ModelId3', 'ModelId4'].map((n) => col(t, n));
  const out: Creature[] = [];
  for (const r of t.rows) {
    const displays = [...new Set(models.map((i) => Number(r[i])).filter((d) => d > 0 && row('CreatureDisplayInfo', d)))];
    if (displays.length) out.push({ entry: Number(r[entry]), name: String(r[name]), displays, equip: equips.get(Number(r[equip])) ?? [0, 0] });
  }
  mkdirSync(BAKE_DIR, { recursive: true });
  writeFileSync(DISPLAYS_FILE, JSON.stringify({ format: CACHE_FORMAT, dump: mtime, creatures: out } satisfies DisplaysCache));
  return out;
}

/**
 * The weapons an NPC display holds, `{ "16": main hand item, "17": off hand item }` (slots wow.export's): those of the
 * first game creature wearing it.
 */
export async function weaponsOf(displayId: number): Promise<Record<string, number>> {
  const first = worldDisplays().get(displayId)?.entries[0];
  const c = first === undefined ? undefined : (await creatures()).find((x) => x.entry === first);
  const weapons: Record<string, number> = {};
  if (c?.equip[0]) weapons['16'] = c.equip[0];
  if (c?.equip[1]) weapons['17'] = c.equip[1];
  return weapons;
}

/* ---------- the sheets' rows ---------- */

// Copied from src/render/body.ts (POSES, POSE_FRAMES): that module pulls the client's pictures in, not for a Node tool.
export const POSES = ['idle', 'walk', 'ready', 'windup', 'strike', 'shoot', 'cast', 'heal', 'hit', 'sit', 'eat', 'drink', 'wave', 'lying', 'ghost', 'mine', 'gather', 'craft'] as const;

/** A sheet row: the clip it is taken from (the first that exists) and the fractions of its duration. */
export type Row = { label: string; clips: string[]; ts: number[]; /** The mining pick in the right hand, the hero's own weapons put away (the client's Mining visual kit). */ pick?: boolean };
export const HERO_ROWS: Row[] = [
  { label: 'idle', clips: ['Stand'], ts: [0] },
  // The group goes the road at WoW's running pace (≈ 6 yards a second): the hero runs.
  { label: 'walk', clips: ['Run', 'Walk'], ts: [0, 0.25, 0.5, 0.75] },
  { label: 'ready', clips: ['ReadyUnarmed'], ts: [0] },
  { label: 'windup', clips: ['Attack1H'], ts: [0.3] },
  { label: 'strike', clips: ['Attack1H'], ts: [0.5] },
  { label: 'shoot', clips: ['AttackBow'], ts: [0.2, 0.6] },
  { label: 'cast', clips: ['SpellCastDirected'], ts: [0.3, 0.6] },
  { label: 'heal', clips: ['SpellCastOmni'], ts: [0.3, 0.6] },
  { label: 'hit', clips: ['CombatWound'], ts: [0.3] },
  { label: 'sit', clips: ['SitGround'], ts: [0] },
  { label: 'eat', clips: ['EmoteEat'], ts: [0.25, 0.6] },
  { label: 'drink', clips: ['EmoteEat'], ts: [0.25, 0.6] },
  { label: 'wave', clips: ['EmoteWave'], ts: [0.3, 0.6] },
  // The fall, played once (render/actor.ts lyingFrame), the body then held on the ground on its last frame. The first
  // three frames are where the bake measures this model's drop (index.ts landFall); these are a placeholder.
  { label: 'lying', clips: ['Death'], ts: [0.2, 0.45, 0.7, 1] },
  { label: 'ghost', clips: ['Stand'], ts: [0, 0.5] },
  // The trades, looped: the client plays EmoteWork (62) for Mining 2575, with the pick on the right hand (its kit's model
  // attach, PICK) and the weapons sheathed (SpellXSpellVisual -> SpellVisualEvent -> SpellVisualKitEffect type 6 ->
  // SpellVisualAnim.LoopAnimID, and type 2 -> SpellVisualKitModelAttach). Herbs, skinning and chests kneel (KneelLoop,
  // The owner's choice over the client's UseStandingLoop 123); the smith at the anvil hammers (EmoteWorkNoSheathe, the same
  // swing without sheathing the weapon).
  { label: 'mine', clips: ['EmoteWork', 'EmoteWorkNoSheathe', 'Attack1H'], ts: [0, 0.25, 0.5, 0.75], pick: true },
  { label: 'gather', clips: ['KneelLoop', 'Loot', 'SpellKneelLoop', 'UseStandingLoop', 'EmoteUseStanding'], ts: [0, 0.25, 0.5, 0.75] },
  { label: 'craft', clips: ['EmoteWorkNoSheathe', 'EmoteWork', 'UseStandingLoop', 'EmoteUseStanding'], ts: [0, 0.25, 0.5, 0.75] },
];
/**
 * An NPC's rows: the hero layout (the game slices them alike), each pose falling back down a list to Stand, as a
 * creature's do: a non-playable model lacks some of the heroes' clips (the goblin has no SpellCastOmni), and the Town's
 * people and the quest givers never cast or shoot anyway.
 */
const NPC_FALLBACKS: Record<string, string[]> = {
  ready: ['Ready1H', 'Stand'],
  windup: ['AttackUnarmed', 'Stand'],
  strike: ['AttackUnarmed', 'Stand'],
  shoot: ['AttackRifle', 'Attack1H', 'AttackUnarmed', 'Stand'],
  cast: ['SpellCastOmni', 'EmoteTalk', 'Stand'],
  heal: ['SpellCastDirected', 'EmoteTalk', 'Stand'],
  hit: ['StandWound', 'Stand'],
  sit: ['Stand'],
  eat: ['EmoteTalk', 'Stand'],
  drink: ['EmoteTalk', 'Stand'],
  wave: ['EmoteTalk', 'Stand'],
  lying: ['Stand'],
  mine: ['AttackUnarmed', 'Stand'],
  gather: ['EmoteTalk', 'Stand'],
  craft: ['UseStandingLoop', 'AttackUnarmed', 'Stand'],
};
export const NPC_ROWS: Row[] = HERO_ROWS.map((r) => ({ ...r, clips: [...r.clips, ...(NPC_FALLBACKS[r.label] ?? []).filter((c) => !r.clips.includes(c))] }));
export const MONSTER_ROWS: Row[] = [
  // Every creature needs a sheet (the game throws on a missing one), and some models lack a clip: each row falls back
  // to the nearest one the model has, the standing pose last.
  { label: 'idle', clips: ['Stand'], ts: [0, 0.25, 0.5, 0.75] },
  { label: 'walk', clips: ['Walk', 'Run', 'Fly', 'Swim', 'Stand'], ts: [0, 0.25, 0.5, 0.75] },
  {
    label: 'attack',
    clips: ['AttackUnarmed', 'Attack1H', 'Attack2H', 'Attack2HL', 'AttackOff', 'SpellCastDirected', 'SpellCastOmni', 'CreatureSpecial', 'Stand'],
    ts: [0.15, 0.35, 0.55, 0.75],
  },
  { label: 'hit', clips: ['CombatWound', 'StandWound', 'CombatCritical', 'Stand'], ts: [0, 0.25, 0.5, 0.75] },
  // The fall, then the body on the ground (the clip's end). The first three frames are where the bake measures this
  // model's drop (index.ts landFall: Death clips drop anywhere in their length); these are a placeholder (a model with no
  // Death clip stands).
  { label: 'dead', clips: ['Death', 'Stand'], ts: [0.1, 0.25, 0.4, 1] },
  // A caster's and a shooter's stand-off poses (the cast bar holds `cast`, a Shoot or Throw flicks `shoot`); a model without
  // them falls down the chain to its melee swing, then Stand.
  { label: 'cast', clips: ['SpellCastDirected', 'SpellCastOmni', 'ChannelCastDirected', 'ChannelCastOmni', 'CreatureSpecial', 'SpecialUnarmed', 'AttackUnarmed', 'Stand'], ts: [0.2, 0.4, 0.6, 0.8] },
  { label: 'shoot', clips: ['AttackBow', 'AttackRifle', 'AttackThrown', 'SpellCastDirected', 'SpellCastOmni', 'ChannelCastDirected', 'ChannelCastOmni', 'CreatureSpecial', 'SpecialUnarmed', 'AttackUnarmed', 'Stand'], ts: [0.2, 0.4, 0.6, 0.8] },
];
/** A steed's or a rider's rows: standing, then running (a mount) or flying (a flyer). */
export const steedRows = (flyer: boolean): Row[] => [
  { label: 'idle', clips: ['Stand'], ts: [0, 0.25, 0.5, 0.75] },
  { label: 'move', clips: flyer ? ['Fly', 'Run', 'Walk'] : ['Run', 'Walk'], ts: [0, 0.25, 0.5, 0.75] },
];
/** A resource node's row: a bush sways, a vein's four frames are alike. */
export const NODE_ROWS: Row[] = [{ label: 'stand', clips: ['Stand'], ts: [0, 0.25, 0.5, 0.75] }];
/** A chest's rows: shut, opening (the lid lifting over four frames), open. */
export const OBJECT_ROWS: Row[] = [
  { label: 'closed', clips: ['Closed', 'Stand'], ts: [0] },
  { label: 'open', clips: ['Open'], ts: [0.2, 0.45, 0.7, 1] },
  { label: 'opened', clips: ['Opened', 'Stand'], ts: [0] },
];
if (HERO_ROWS.some((r, i) => r.label !== POSES[i])) throw new Error('HERO_ROWS drifted from the POSES of src/render/body.ts');

/* ---------- reading a glTF ---------- */

export interface Gltf {
  nodes: Array<{ name?: string; mesh?: number }>;
  meshes: Array<{ primitives: Array<{ material?: number; attributes: { POSITION: number } }> }>;
  materials?: Array<{ pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }>;
  textures?: Array<{ source: number }>;
  images?: Array<{ uri?: string }>;
  accessors: Array<{ min?: number[]; max?: number[] }>;
  animations: Array<{ name: string }>;
}
export const readGltf = (path: string): Gltf => JSON.parse(readFileSync(path, 'utf8'));
/** A held item's node (`Main-hand_*` / `Off-hand_*`): left out with `--no-weapons`. */
export const isHeld = (name: string) => /^(Main|Off)-hand_/.test(name);
/**
 * Each item of an export: its node prefix (`Head_Item7997`, whose nodes are `<prefix>_<n>`), the bone it hangs at from
 * attachments.json (wow.export leaves the nodes unlinked at the feet), the hand when held (attachment 1 is the right
 * hand, 2 the left) and its turn. The item's type comes from the client's Item table (local/client/Item.csv).
 */
export interface HeldItem {
  bone: number;
  hand?: 'L' | 'R';
  /**
   * Degrees around the vertical, in the rest pose. A bow is a quarter turn: as exported it lies across the body when
   * the troll shoots (AttackBow), where WoW's hunters hold it upright (measured on the troll's Worn Shortbow).
   */
  turn: number;
}
let itemTypes: Map<string, number> | undefined;
/** An item's InventoryType in the client's Item table (local/client/Item.csv), undefined when it is not there. */
function itemType(id: number | string): number | undefined {
  itemTypes ??= new Map(readTable(readFileSync(join(ROOT, 'local/client/Item.csv'), 'utf8')).rows.map((r) => [r.ID, Number(r.InventoryType)]));
  return itemTypes.get(String(id));
}
const BOW = 15; // INVTYPE_RANGED
export function itemsOf(m: Model, g: Gltf): Record<string, HeldItem> {
  const items: Record<string, HeldItem> = {};
  // A plain creature (a steed too) has no items, hence no attachments.json.
  if (m.kind !== 'hero' && m.kind !== 'npc' && !m.npc) return items;
  const file = join(m.dir, 'attachments.json');
  if (!existsSync(file)) throw new Error(`no attachments.json in ${m.dir}: re-export it (npm run bake:export -- --only ${m.display ?? m.out} --force)`);
  const attachments = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { attachment: number; bone: number }>;
  for (const [prefix, { attachment, bone }] of Object.entries(attachments)) {
    // An item the export has no mesh for hangs nothing.
    const mesh = g.nodes.some((n) => n.mesh !== undefined && n.name?.startsWith(`${prefix}_`) && /^\d+$/.test(n.name.slice(prefix.length + 1)));
    if (!mesh) continue;
    const id = /_Item(\d+)$/.exec(prefix)?.[1];
    const type = id ? itemType(id) : undefined;
    if (id && type === undefined) throw new Error(`${prefix}: item ${id} is not in local/client/Item.csv`);
    items[prefix] = { bone, hand: attachment === 1 ? 'R' : attachment === 2 ? 'L' : undefined, turn: type === BOW ? 90 : 0 };
  }
  return items;
}

/** The clip `<Name> (ID n variation 0)` of the model. */
export const findClip = (g: Gltf, name: string) => g.animations.find((a) => a.name.startsWith(`${name} (ID `) && / variation 0\)$/.test(a.name))?.name;
