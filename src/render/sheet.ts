import { DRAWN } from '../assets/drawn.ts';
import type { MonsterKey } from '../assets/sheets.ts';
import { heroSheet, heroSheetKey, loadMonsterSheets, loadRiderSheets, monsterSheet, nodeSheet, npcSheet, objectSheet, riderSheet, riderSheetKey, sheetTiming, steedSheet } from '../assets/sheets.ts';
import { dummyDisplays, instanceDisplays, instanceLooks, morphDisplays, totemDisplays, zoneDisplays, zoneLooks } from '../content/displays.ts';
import { zoneById } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import type { BgPlayer } from '../sim/bg/types.ts';
import type { Game } from '../sim/game.ts';
import { canPlay, raceById } from '../sim/hero.ts';
import { flyerAt, roadByLevel } from '../sim/mount.ts';
import { knownSpell } from '../sim/known.ts';
import { creatureOf, petsOf, strangerPet } from '../sim/pet.ts';
import { activePosture } from '../sim/posture.ts';
import type { PvpEnemy } from '../sim/pvp.ts';
import { totemsDef } from '../sim/totems.ts';
import { clamp } from '../sim/text.ts';
import type { Gender } from '../sim/types.ts';
import type { Sprite, Tint } from './actor.ts';
import { NPC_POSES, POSE_FRAMES, POSES, type Pose } from './body.ts';
import type { Ctx2D } from './pixel.ts';

/*
 * The baked sheets sliced into sprites (assets/sheets.ts holds the images). A sheet is 4 columns of square cells, the
 * creatures facing right, the feet's middle at (cell / 2, cell - 3): a hero has a row per pose in POSES order (POSE_FRAMES
 * frames in each, the ghost row already tinted), a creature five rows (MONSTER_POSES) of 4 frames. Each frame is cropped
 * to its opaque box, the outline included, and its anchor moves with it, so `ay` still means "the head's height"
 * (plates, skulls and purses read it). One read of the whole sheet finds every box; crops are made when first asked for.
 */

export const MONSTER_POSES = ['idle', 'walk', 'attack', 'hit', 'dead', 'cast', 'shoot'] as const;
export type MonsterPose = (typeof MONSTER_POSES)[number];
export const MONSTER_FRAMES = 4;
/** The cell sizes a bake can make (tools/bake-models). */
export const CELLS: readonly number[] = [48, 64, 96, 128, 192];
/** The baked outline, #100c12: kept through the tints, lit when hovered. */
const OUTLINE = [16, 12, 18] as const;

/** The opaque part of a frame in its cell: x0..x1, y0..y1 (exclusive ends). */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The opaque box of every cell of a sheet's pixels (RGBA, `w` × `h`, square cells of `cell`): a row of boxes per row of cells, null where a cell is empty. */
export function frameBoxes(rgba: ArrayLike<number>, w: number, h: number, cell: number): Array<Array<Box | null>> {
  const rows: Array<Array<Box | null>> = [];
  for (let r = 0; r < h / cell; r++) {
    const row: Array<Box | null> = [];
    for (let c = 0; c < w / cell; c++) {
      let x0 = cell;
      let y0 = cell;
      let x1 = 0;
      let y1 = 0;
      for (let y = 0; y < cell; y++) {
        const base = ((r * cell + y) * w + c * cell) * 4 + 3;
        for (let x = 0; x < cell; x++) {
          if (!rgba[base + x * 4]) continue;
          if (x < x0) x0 = x;
          if (x + 1 > x1) x1 = x + 1;
          if (y < y0) y0 = y;
          y1 = y + 1;
        }
      }
      row.push(x1 ? { x0, y0, x1, y1 } : null);
    }
    rows.push(row);
  }
  return rows;
}

/** Where a box's feet stand in its crop (the cell's feet are at (cell / 2, cell - 3)). */
export const anchorOf = (b: Box, cell: number): { ax: number; ay: number } => ({ ax: cell / 2 - b.x0, ay: cell - 3 - b.y0 });

/* ---------- slicing ---------- */

interface Info {
  cell: number;
  w: number;
  rgba: Uint8ClampedArray;
  boxes: Array<Array<Box | null>>;
  crops: Map<string, Sprite>;
}
const infos = new WeakMap<HTMLImageElement, Info>();

function infoOf(im: HTMLImageElement, rows: number, what: string): Info {
  const hit = infos.get(im);
  if (hit) return hit;
  const w = im.naturalWidth;
  const cell = w / 4;
  if (!CELLS.includes(cell)) throw new Error(`${what}: ${w} px wide is not 4 cells of ${CELLS.join(', ')}`);
  if (im.naturalHeight !== rows * cell) throw new Error(`${what}: ${w}×${im.naturalHeight} is not ${rows} rows of ${cell}`);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = im.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  const rgba = g.getImageData(0, 0, w, im.naturalHeight).data;
  const out = { cell, w, rgba, boxes: frameBoxes(rgba, w, im.naturalHeight, cell), crops: new Map<string, Sprite>() };
  infos.set(im, out);
  return out;
}

interface SheetOpts {
  left?: boolean;
  tint?: Tint;
  lit?: boolean;
}

/**
 * One pixel in Shadowform's body: the colour pulled toward the client's tint (#270042, a dark violet shaded by the pixel's own light), the
 * body's own colours still there under it (the client mixes its tint in, it does not paint over).
 */
export function shadowShade(r: number, g: number, b: number): [number, number, number] {
  const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  return [Math.round(r * 0.4 + (39 + l * 95) * 0.6), Math.round(g * 0.4 + l * 40 * 0.6), Math.round(b * 0.4 + (66 + l * 140) * 0.6)];
}

/** One pixel through a tint (actor.ts's formulas). */
function tinted(r: number, g: number, b: number, tint: Tint): [number, number, number] {
  if (tint === 'white') return [255, 255, 255];
  if (tint === 'shadow') return shadowShade(r, g, b);
  const l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  if (tint === 'grey') {
    const v = Math.round(48 + l * 110);
    return [v, v, v + 8];
  }
  return [Math.round(110 + l * 130), Math.round(140 + l * 105), Math.round(190 + l * 65)];
}

/** A frame of a sheet: its box cropped, tinted, mirrored when `left`, cached. */
function crop(im: HTMLImageElement, rows: number, what: string, row: number, col: number, o: SheetOpts, tint: Tint): Sprite {
  const info = infoOf(im, rows, what);
  const key = `${row}|${col}|${tint}|${!!o.lit}|${!!o.left}`;
  const hit = info.crops.get(key);
  if (hit) return hit;
  const box = info.boxes[row]?.[col];
  if (!box) throw new Error(`${what}: the cell ${col + 1} of row ${row + 1} is empty`);
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  const out = new ImageData(bw, bh);
  const px = out.data;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const from = ((row * info.cell + box.y0 + y) * info.w + col * info.cell + box.x0 + x) * 4;
      const a = info.rgba[from + 3];
      if (!a) continue;
      const to = (y * bw + (o.left ? bw - 1 - x : x)) * 4;
      let [r, g, b] = [info.rgba[from], info.rgba[from + 1], info.rgba[from + 2]];
      if (r === OUTLINE[0] && g === OUTLINE[1] && b === OUTLINE[2]) {
        if (o.lit) [r, g, b] = [255, 243, 192];
        else if (tint === 'ghost') [r, g, b] = [28, 42, 72];
      } else if (tint !== 'none') [r, g, b] = tinted(r, g, b, tint);
      px[to] = r;
      px[to + 1] = g;
      px[to + 2] = b;
      px[to + 3] = a;
    }
  }
  const c = document.createElement('canvas');
  c.width = bw;
  c.height = bh;
  c.getContext('2d')!.putImageData(out, 0, 0);
  const a = anchorOf(box, info.cell);
  const sprite: Sprite = { c, ax: o.left ? bw - a.ax : a.ax, ay: a.ay };
  info.crops.set(key, sprite);
  return sprite;
}

/** A frame of any hero-layout image (a row per pose, in POSES order): a hero's sheet and a game person's. */
export function imageSheetSprite(im: HTMLImageElement, pose: Pose, frame: number, o: SheetOpts = {}, what = 'hero sheet', rows: readonly Pose[] = POSES): Sprite {
  // The ghost row comes tinted: never again.
  const tint: Tint = pose === 'ghost' ? 'none' : (o.tint ?? 'none');
  return crop(im, rows.length, what, rows.indexOf(pose), frame % POSE_FRAMES[pose], o, tint);
}

/** A hero's frame (`frame` % the pose's frames); `front` has no view here, the sheets only look sideways. */
export const heroSheetSprite = (key: string, pose: Pose, frame: number, o: SheetOpts = {}): Sprite => imageSheetSprite(heroSheet(key), pose, frame, o, `hero sheet ${key}`);

/** A people-of-the-world character's frame (an innkeeper, a quest giver...): the hero layout, from its own sheet. Throws when the sheet is missing. */
export const npcSheetSprite = (key: string, pose: Pose, frame: number, o: SheetOpts = {}): Sprite => imageSheetSprite(npcSheet(key), pose, frame, o, `npc sheet ${key}`, NPC_POSES);

/** Which baked sheet a character is drawn from: a hero's (race × class × gender) or an NPC's (role × race × gender). */
export type SheetRef = { kind: 'hero' | 'npc'; key: string };

/** A frame of any character sheet (both have the hero layout). */
export const sheetSprite = (ref: SheetRef, pose: Pose, frame: number, o: SheetOpts = {}): Sprite =>
  ref.kind === 'npc' ? npcSheetSprite(ref.key, pose, frame, o) : heroSheetSprite(ref.key, pose, frame, o);

/** A creature's frame (`frame` % 4), facing the party (left) unless `right`; null while its sheet loads. */
export function monsterSheetSprite(display: MonsterKey, pose: MonsterPose, frame: number, tint: Tint = 'none', right = false, lit = false): Sprite | null {
  const im = monsterSheet(display);
  if (!im) return null;
  return crop(im, MONSTER_POSES.length, `monster sheet ${display}`, MONSTER_POSES.indexOf(pose), ((frame % MONSTER_FRAMES) + MONSTER_FRAMES) % MONSTER_FRAMES, { left: !right, lit }, tint);
}

/** A steed's or a rider's two rows: still (the mount at a stand, a flyer hovering on its perch) and on the move (a run, a flight). */
export const STEED_POSES = ['idle', 'move'] as const;
export type SteedPose = (typeof STEED_POSES)[number];

const steedCrop = (im: HTMLImageElement, what: string, pose: SteedPose, frame: number, o: SheetOpts): Sprite =>
  crop(im, STEED_POSES.length, what, STEED_POSES.indexOf(pose), ((frame % MONSTER_FRAMES) + MONSTER_FRAMES) % MONSTER_FRAMES, o, o.tint ?? 'none');

/** A steed's frame (`frame` % 4), alone, facing right unless `left`. Throws when the sheet is not loaded (they are all, at boot). */
export const steedSheetSprite = (display: number, pose: SteedPose, frame: number, o: SheetOpts = {}): Sprite =>
  steedCrop(steedSheet(display), `steed sheet ${display}`, pose, frame, o);

/** A hero on a steed (`heroKey` the hero sheet's key, `display` the steed's): facing right unless `left`; null while the sheet loads. */
export function riderSheetSprite(heroKey: string, display: number, pose: SteedPose, frame: number, o: SheetOpts = {}): Sprite | null {
  const key = riderSheetKey(heroKey, display);
  const im = riderSheet(key);
  return im ? steedCrop(im, `rider sheet ${key}`, pose, frame, o) : null;
}

/** How wide a steed stands (its idle frame): what its shadow follows. */
export const steedWidth = (display: number): number => steedSheetSprite(display, 'idle', 0).c.width;

/** Draws a steed alone with its feet's middle on (x, feet). Returns its top. */
export function drawSteed(g: Ctx2D, display: number, pose: SteedPose, frame: number, x: number, feet: number, o: SheetOpts = {}): number {
  const sp = steedSheetSprite(display, pose, frame, o);
  const top = Math.round(feet - sp.ay);
  g.drawImage(sp.c, Math.round(x - sp.ax), top);
  return top;
}

/** A game object's rows (the road chest): shut, opening over `OBJECT_FRAMES.open` frames, open. Its feet's middle is the object's origin. */
export const OBJECT_POSES = ['closed', 'open', 'opened'] as const;
export type ObjectPose = (typeof OBJECT_POSES)[number];
export const OBJECT_FRAMES: Readonly<Record<ObjectPose, number>> = { closed: 1, open: 4, opened: 1 };

/** A game object's frame (`frame` clamped to the pose's), facing right unless `left`. Throws when the sheet is not loaded (they are all, at boot). */
export const objectSheetSprite = (display: number, pose: ObjectPose, frame: number, o: SheetOpts = {}): Sprite =>
  crop(objectSheet(display), OBJECT_POSES.length, `object sheet ${display}`, OBJECT_POSES.indexOf(pose), clamp(frame | 0, 0, OBJECT_FRAMES[pose] - 1), o, o.tint ?? 'none');

/** Draws a game object with its feet's middle on (x, feet). Returns its top. */
export function drawObject(g: Ctx2D, display: number, pose: ObjectPose, frame: number, x: number, feet: number, o: SheetOpts = {}): number {
  const sp = objectSheetSprite(display, pose, frame, o);
  const top = Math.round(feet - sp.ay);
  g.drawImage(sp.c, Math.round(x - sp.ax), top);
  return top;
}

/** A resource node's row (a vein or an herb bush): one row of 4 frames, the `Stand` clip. Its feet's middle is the node's origin. */
export const NODE_POSES = ['stand'] as const;
export type NodePose = (typeof NODE_POSES)[number];
export const NODE_FRAMES: Readonly<Record<NodePose, number>> = { stand: 4 };

/** A node's frame (`frame` clamped to the pose's), facing right unless `left`. Throws when the sheet is not loaded (they are all, at boot). */
export const nodeSheetSprite = (display: number, frame: number, o: SheetOpts = {}): Sprite =>
  crop(nodeSheet(display), NODE_POSES.length, `node sheet ${display}`, 0, clamp(frame | 0, 0, NODE_FRAMES.stand - 1), o, o.tint ?? 'none');

/** Draws a resource node with its feet's middle on (x, feet). Returns its top. */
export function drawNode(g: Ctx2D, display: number, x: number, feet: number, frame: number, o: SheetOpts = {}): number {
  const sp = nodeSheetSprite(display, frame, o);
  const top = Math.round(feet - sp.ay);
  g.drawImage(sp.c, Math.round(x - sp.ax), top);
  return top;
}

/* ---------- each row's clock ---------- */

/** What a row of a sheet asks of its clock (assets/sheets.ts, timing.json): `ms` a frame lasts, `px` of ground a frame covers while the row moves (0 when it doesn't). */
export interface Clip {
  ms: number;
  px: number;
}
const clip = (path: string, row: number): Clip => {
  const r = sheetTiming(path)[row];
  return { ms: r[0], px: r[1] };
};
export const heroClip = (key: string, pose: Pose): Clip => clip(`heroes/${key}`, POSES.indexOf(pose));
export const npcClip = (key: string, pose: Pose): Clip => clip(`npcs/${key}`, NPC_POSES.indexOf(pose));
export const sheetClip = (ref: SheetRef, pose: Pose): Clip => (ref.kind === 'npc' ? npcClip(ref.key, pose) : heroClip(ref.key, pose));
export const monsterClip = (display: MonsterKey, pose: MonsterPose): Clip => clip(`monsters/${display}`, MONSTER_POSES.indexOf(pose));
export const steedClip = (display: number, pose: SteedPose): Clip => clip(`steeds/${display}`, STEED_POSES.indexOf(pose));
export const objectClip = (display: number, pose: ObjectPose): Clip => clip(`objects/${display}`, OBJECT_POSES.indexOf(pose));
export const nodeClip = (display: number, _pose: NodePose = 'stand'): Clip => clip(`nodes/${display}`, 0);
export const riderClip =(heroKey: string, display: number, pose: SteedPose): Clip => clip(`riders/${riderSheetKey(heroKey, display)}`, STEED_POSES.indexOf(pose));

/* ---------- which sheets a scene needs ---------- */

/** The baked sheet of a race × class × gender, when Classic has the pair (none: painted). */
export const heroSheetOf = (content: Content, m: { cls: string; race: string; gender: Gender }): SheetRef | undefined =>
  canPlay(content, m.race, m.cls) ? { kind: 'hero', key: heroSheetKey(m.race, m.cls, m.gender) } : undefined;

/** The match's players on the hero's side (`mine`) or the other (a battleground's scene draws up to five of each at the hero's fight). */
const matchSide = (game: Game, mine: boolean): BgPlayer[] => (game.mode === 'bg' && game.match ? game.match.players.filter((p) => (p.team === game.match!.hero) === mine) : []);

/** Who is in the scene: the group, the run's party, and in a match the hero's team. The hero's race and gender are the player's (their Mate carries a look of its own). */
function members(game: Game): Array<{ me: boolean; cls: string; race: string; gender: Gender; level: number }> {
  const p = game.player;
  const out = [...new Set([...game.group, ...(game.run?.mates ?? [])])].map((m) => (m.me ? { me: true, cls: p.cls, race: p.race, gender: p.gender, level: p.level } : { me: false, cls: m.cls, race: m.race, gender: m.gender, level: m.level ?? p.level }));
  for (const m of matchSide(game, true)) out.push(m.me ? { me: true, cls: p.cls, race: p.race, gender: p.gender, level: p.level } : { me: false, cls: m.cls, race: m.race, gender: m.gender, level: m.level });
  return out;
}

/** The enemy players on the road ahead, and the ones being fought; in a match, the other team. */
const enemiesOf = (game: Game): PvpEnemy[] => [...game.zone.track.flatMap((n) => n.pvp ?? []), ...(game.zone.fight?.pvp ?? []), ...matchSide(game, false)];

/** The displays of the beast forms the party's druids can take (their races'), and the hero's travel form once learned. */
function formsOf(game: Game): number[] {
  const out: number[] = [];
  for (const m of members(game)) {
    if (!DRAWN.outfits[m.cls]?.forms) continue;
    const f = raceById(game.content, m.race)?.forms;
    if (!f) throw new Error(`The race ${m.race} has no beast forms for its druid`);
    out.push(f.bear, f.cat, ...(f.moonkin ? [f.moonkin] : []));
    // The cheetah they walk the road as, once they have Travel Form (render/actor.ts travelFormOf, roadShapeOf).
    if (f.travel && (m.me ? knownSpell(game, 'Travel Form') : roadByLevel(game.content, m.cls, m.level).travel)) out.push(f.travel);
  }
  return out;
}

/** The beasts of the enemy druids (render/actor.ts enemyFormOf) and the enemies' pets: their sheets are in before they come on. */
function enemyForms(game: Game): number[] {
  const out: number[] = [];
  // (A match's strangers on the hero's side wear the same: their pets and beasts are not in the group.)
  for (const e of [...enemiesOf(game), ...matchSide(game, true)]) {
    const pet = strangerPet(game, e);
    if (pet) out.push(pet.display);
    if (!DRAWN.outfits[e.cls]?.forms) continue;
    const f = raceById(game.content, e.race)?.forms;
    if (!f) throw new Error(`The race ${e.race} has no beast forms for its druid`);
    out.push(f.bear, f.cat, ...(f.moonkin ? [f.moonkin] : []));
    if (f.travel && roadByLevel(game.content, e.cls, e.level).travel) out.push(f.travel);
  }
  return out;
}

/** The displays of the pets, the group's or the run's (a hunter's race's basic beast, a warlock's demon: world creatures). */
const petShown = (game: Game): number[] => petsOf(game).map((pet) => creatureOf(game, pet)!.display);

/** The totems' displays when a shaman is in the scene (the group's, the run's, the enemy's): their sheets are in before the pull plants them. */
const totemShown = (game: Game): number[] => ([...members(game), ...enemiesOf(game)].some((m) => totemsDef(game.content, m.cls)) ? totemDisplays(game.content) : []);

/** The classes that cast a transform (a mage's Polymorph), and the creatures that do (a witch doctor's Hex, a mage's Polymorph), by content. */
const morphers = new WeakMap<Content, { classes: ReadonlySet<string>; creatures: ReadonlySet<string> }>();

function morphersOf(content: Content): { classes: ReadonlySet<string>; creatures: ReadonlySet<string> } {
  let m = morphers.get(content);
  if (!m) {
    const classes = new Set<string>();
    for (const [cls, book] of Object.entries(content.classSpells)) if (book.lines.some((l) => l.ranks.some((r) => content.spells[r.id]?.morph))) classes.add(cls);
    const creatures = new Set(Object.values(content.creatures).filter((c) => c.casts?.some((x) => content.spells[x.spell]?.morph)).map((c) => c.id));
    morphers.set(content, (m = { classes, creatures }));
  }
  return m;
}

/**
 * The sheep (and the other looks a transform gives) a scene can need: when a member of the group or the run, or an enemy player (the encounter's or a PvP node ahead), is of a class that casts one
 * (the mage's Polymorph) or a creature of the zone or the dungeon does (a Hex), before the cast lands, so that a foe never goes missing for want of its sheet.
 */
function morphShown(game: Game): number[] {
  const { classes, creatures } = morphersOf(game.content);
  const places: Array<readonly string[]> = [];
  for (const id of [game.player.zone, game.zone.travel?.to]) {
    const z = id ? zoneById(game.content, id) : undefined;
    if (z) places.push(z.mobs.map((x) => x.id));
  }
  for (const d of [game.run?.dungeon, game.queue?.final?.dungeon]) if (d) places.push([...d.bosses.map((b) => b.id), ...d.packs.flatMap((p) => p.mobs.map((x) => x.id))]);
  const need = members(game).some((m) => classes.has(m.cls)) || enemiesOf(game).some((e) => classes.has(e.cls)) || places.some((ids) => ids.some((id) => creatures.has(id)));
  return need ? morphDisplays(game.content) : [];
}

/** The creatures a creature summons onto its side of the fight (a `summon` of `what: 'add'`, in its casts or in what they trigger: Ouro's Berserk), by creature id. */
const summoners = new WeakMap<Content, ReadonlyMap<string, readonly number[]>>();

function summonsOf(content: Content): ReadonlyMap<string, readonly number[]> {
  let m = summoners.get(content);
  if (!m) {
    const adds = (id: number, depth: number): number[] => {
      const s = content.spells[id];
      if (!s) return [];
      return s.effects.flatMap((e) => {
        if (e.kind === 'summon' && e.what === 'add') return content.creatures[e.creature] ? [content.creatures[e.creature].display] : [];
        const next = e.kind === 'trigger' ? e.spell : e.kind === 'aura' && e.aura === 'periodicTrigger' ? e.spell : undefined;
        return next !== undefined && depth < 2 ? adds(next, depth + 1) : [];
      });
    };
    const built = new Map<string, number[]>();
    for (const c of Object.values(content.creatures)) {
      const ds = [...new Set((c.casts ?? []).flatMap((x) => adds(x.spell, 0)))];
      if (ds.length) built.set(c.id, ds);
    }
    summoners.set(content, (m = built));
  }
  return m;
}

/** The adds a scene's creatures can summon (the zone's and the dungeon's), so that a summoned add never goes missing for want of its sheet. */
function addShown(game: Game): number[] {
  const by = summonsOf(game.content);
  const ids: string[] = [];
  for (const id of [game.player.zone, game.zone.travel?.to]) {
    const z = id ? zoneById(game.content, id) : undefined;
    if (z) ids.push(...z.mobs.map((x) => x.id));
  }
  for (const d of [game.run?.dungeon, game.queue?.final?.dungeon]) if (d) ids.push(...d.bosses.map((b) => b.id), ...d.packs.flatMap((p) => p.mobs.map((x) => x.id)));
  return ids.flatMap((id) => by.get(id) ?? []);
}

/** The displays the game's scene draws now: the zone's monsters (and the one flown to), the dungeon being run or proposed, the party's druid forms, the hunters' pets, the transforms' looks, the adds its creatures summon. */
export function sceneDisplays(game: Game): number[] {
  // (The training dummy stands on every Town street.)
  const out = new Set<number>([...formsOf(game), ...enemyForms(game), ...petShown(game), ...totemShown(game), ...morphShown(game), ...addShown(game), ...dummyDisplays(game.content)]);
  for (const id of [game.player.zone, game.zone.travel?.to]) {
    const z = id ? zoneById(game.content, id) : undefined;
    if (z) for (const d of zoneDisplays(z)) out.add(d);
  }
  for (const d of [game.run?.dungeon, game.queue?.final?.dungeon]) if (d) for (const x of instanceDisplays(d, game.content.creatures)) out.add(x);
  return [...out];
}

/** The looks (sheet keys) the scene can draw: `sceneDisplays` with every look of the zones' and instances' creatures. */
export function sceneLooks(game: Game): string[] {
  const out = new Set<string>([...formsOf(game), ...enemyForms(game), ...petShown(game), ...totemShown(game), ...morphShown(game), ...addShown(game), ...dummyDisplays(game.content)].map(String));
  for (const id of [game.player.zone, game.zone.travel?.to]) {
    const z = id ? zoneById(game.content, id) : undefined;
    if (z) for (const k of zoneLooks(z)) out.add(k);
  }
  for (const d of [game.run?.dungeon, game.queue?.final?.dungeon]) if (d) for (const k of instanceLooks(d, game.content.creatures)) out.add(k);
  return [...out];
}

/** The sheet of a partner or an enemy player on the mount of their level, if they have one. */
function addRider(game: Game, out: Set<string>, key: string, who: { cls: string; race: string; level: number }): void {
  const { tier, travel } = roadByLevel(game.content, who.cls, who.level);
  const mounts = raceById(game.content, who.race)?.mountDisplays;
  if (tier && !travel && mounts) out.add(riderSheetKey(key, mounts[tier - 1]));
}

/**
 * The riders the scene can draw: the hero on their race's mount of the tier they own, a partner or an enemy player on their race's of
 * the tier of their level, and everyone of the group who has a sheet on the flyer of the zone they leave and of the one they fly to
 * (a member is always of the hero's side).
 */
export function sceneRiders(game: Game): string[] {
  const out = new Set<string>();
  const race = raceById(game.content, game.player.race);
  const flyers = [game.player.zone, game.zone.travel?.to].flatMap((id) => (id ? [flyerAt(game, zoneById(game.content, id)!).display] : []));
  for (const m of members(game)) {
    const key = heroSheetOf(game.content, m)?.key;
    if (!key) continue;
    if (m.me && game.player.mount && race) out.add(riderSheetKey(key, race.mountDisplays[game.player.mount - 1]));
    if (!m.me) addRider(game, out, key, m);
    for (const d of flyers) out.add(riderSheetKey(key, d));
  }
  for (const e of enemiesOf(game)) {
    const key = heroSheetOf(game.content, e)?.key;
    if (key) addRider(game, out, key, e);
  }
  return [...out];
}

let sceneKey = '';

/** Starts loading the sheets of a scene that changed (a trip, a proposal, a run, a new member, a mount); resolves when they are in. */
export function loadSceneSheets(game: Game): Promise<void> {
  // A failed load is reported where it happens (assets/sheets.ts).
  return Promise.all([loadMonsterSheets(sceneLooks(game)), loadRiderSheets(sceneRiders(game))]).then(() => {});
}

/** Called every frame: loads the sheets of a scene that changed. */
export function syncSceneSheets(game: Game): void {
  const key = [enemyForms(game).join(), sceneRiders(game).join(), game.player.zone, game.zone.travel?.to, game.run?.dungeon.id, game.queue?.final?.dungeon.id, game.player.mount, activePosture(game), petShown(game).join(), totemShown(game).join(), morphShown(game).join(), members(game).map((m) => `${m.race}${m.cls}${m.gender}`).join(',')].join('|');
  if (key === sceneKey) return;
  sceneKey = key;
  loadSceneSheets(game).catch(() => {});
}
