import { actorSprite, mateSpec, type ActorSpec, type Tint } from './actor.ts';
import type { Content } from '../content/types.ts';
import type { Gender } from '../sim/types.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import type { FoeAct } from './combat.ts';
import { fallFrame, frameByDistance, frameByTime } from './clock.ts';
import { MONSTER_FRAMES, monsterClip, monsterSheetSprite } from './sheet.ts';

/*
 * The creatures of the world as the client's models wear them (the baked sheets of render/sheet.ts): a display id, a
 * pose, a frame; drawn at the size the client gives them, with their target-frame portrait cut from the idle frame.
 * Every monster of a zone or a dungeon is one, and so is a druid's beast form. NPCs and the quest giver's face are
 * characters (render/actor.ts), framed here the same way.
 */

export type MonsterPose = 'idle' | 'walk' | 'attack' | 'hit' | 'dead' | 'cast' | 'shoot';

export interface Painted {
  c: HTMLCanvasElement;
  ax: number;
  ay: number;
}

/* ---------- the target frame's portrait ---------- */

const PORTRAIT = 16;
const portraits = new Map<string, string>();

/* ---------- the baked creatures ---------- */

/**
 * A creature of the world as the client's model wears it: its display id, the baked sheet of render/sheet.ts. Every
 * monster of a zone or a dungeon is one, and so is a druid's bear or cat. All of these answer null while the sheet loads
 * (the scene skips the creature for that frame).
 */
export interface FoeSpec {
  display: number;
  /** The look (content/displays.ts lookKey) the scene picked for it; its bare display when left out. */
  look?: string;
}

/** The key of a foe's sheet: its look, or its display. */
export const foeKey = (f: FoeSpec): string | number => f.look ?? f.display;

/** A creature in a pose, facing the party (left) unless `right` (a druid's form faces the monsters); `lit`: hovered. Null while its sheet loads. */
export const foeSprite = (f: FoeSpec, pose: MonsterPose, frame: number, tint: Tint = 'none', right = false, lit = false): Painted | null =>
  monsterSheetSprite(foeKey(f), pose, frame, tint, right, lit);

/**
 * What a foe is drawn as: its own creature, or, while a transform holds it (Polymorph: `FoeAct.morph`), the transform's look. Its sheet,
 * its size, its shadow and its effects' height all follow the one returned.
 */
export const foeDress = (spec: FoeSpec, fa: FoeAct | undefined): FoeSpec => (fa && fa.morph !== null ? { display: fa.morph } : spec);

/** The frame of a creature standing at `now` (`k`: each of a pack apart): its idle row at the client's own pace. */
export const foeIdleFrame = (f: FoeSpec, now: number, k = 0): number => frameByTime(now, monsterClip(foeKey(f), 'idle').ms, k);

/** The frame of a creature `since` ms after its killing blow: the dead row played at its pace, then held on its last frame. */
export const foeDeadFrame = (f: FoeSpec, since: number): number => fallFrame(since, monsterClip(foeKey(f), 'dead').ms);

/** The share of a cast at which the row holds its last frame (the spell is about to land). */
const CAST_HOLD = 0.85;

/**
 * A creature's pose and frame in a fight, a monster's or an enemy druid's beast, from what the choreography says (render/combat.ts
 * FoeAct), in this order: dead (its fall plays out, then the body lies on its last frame) > running away (its walk row by the
 * ground covered) > casting (the cast row at the client's pace, held on its last frame as the spell is about to land) > shooting
 * (the shoot row over the shot) > a blow (the attack row over the swing) > walking to its victim or back (the walk row by the
 * ground covered, by time for a clip with no stride) > `charge`, the frame of its charge when the group walks up to it (the
 * walk row) > standing, breathing in its idle row. `i` offsets the packs' frames apart.
 */
export function foePose(spec: FoeSpec, fa: FoeAct | undefined, now: number, i: number, charge?: number): [MonsterPose, number] {
  if (fa && !fa.alive) return ['dead', foeDeadFrame(spec, fa.since)];
  const walk = (): [MonsterPose, number] => {
    const clip = monsterClip(foeKey(spec), 'walk');
    return ['walk', clip.px > 0 ? frameByDistance(fa?.trod ?? 0, clip.px, i, MONSTER_FRAMES) : frameByTime(now, clip.ms, i)];
  };
  if (fa && fa.fleeing >= 0) return walk();
  if (fa && fa.casting >= 0) return ['cast', fa.casting >= CAST_HOLD ? MONSTER_FRAMES - 1 : frameByTime(now, monsterClip(foeKey(spec), 'cast').ms, i)];
  if (fa && fa.shooting >= 0) return ['shoot', Math.min(MONSTER_FRAMES - 1, (fa.shooting * MONSTER_FRAMES) | 0)];
  if (fa?.attacking) return ['attack', Math.min(MONSTER_FRAMES - 1, (fa.swing * MONSTER_FRAMES) | 0)];
  if (fa?.walking) return walk();
  return charge !== undefined ? ['walk', charge] : ['idle', foeIdleFrame(spec, now, i)];
}

/**
 * A body lies this long after its fall (game ms: past the loot window, CONFIG.loot.window), then fades out over
 * CORPSE_FADE_MS, as the client's corpses despawn: on the spot, wherever the group is.
 */
export const CORPSE_MS = 4000;
export const CORPSE_FADE_MS = 1000;

/** How much of a body still shows `since` ms after its fall (1 → 0). */
export const corpseAlpha = (since: number): number => 1 - Math.max(0, Math.min(1, (since - CORPSE_MS) / CORPSE_FADE_MS));

/**
 * Draws a creature with its feet's middle on (x, feet), at the size the client gives it (×1, whatever its rank).
 * Returns its top (for the name over it), or null while its sheet loads: nothing is drawn.
 */
export function drawFoe(g: Ctx2D, f: FoeSpec, pose: MonsterPose, frame: number, x: number, feet: number, o: { tint?: Tint; right?: boolean; lit?: boolean } = {}): number | null {
  const sp = foeSprite(f, pose, frame, o.tint, o.right, o.lit);
  if (!sp) return null;
  const top = Math.round(feet - sp.ay);
  g.drawImage(sp.c, Math.round(x - sp.ax), top);
  return top;
}

/** How big a creature stands (its idle frame, facing the party): width, head height, and how far its front is from its middle. Null while loading. */
export function foeBox(f: FoeSpec): { w: number; ay: number; front: number } | null {
  const sp = foeSprite(f, 'idle', 0);
  return sp ? { w: sp.c.width, ay: sp.ay, front: sp.ax } : null;
}

/** How tall a creature stands for the effects on its body (its head over its feet, kept to what they are drawn for), or undefined while its sheet loads. */
export function foeHeight(f: FoeSpec): number | undefined {
  const box = foeBox(f);
  return box ? Math.max(16, Math.min(90, box.ay)) : undefined;
}

/** Of the pixels of a canvas in a window, their mean x and y (alpha > 0). */
function centroid(d: ImageData, x0: number, x1: number, y0: number, y1: number): [number, number] | null {
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!d.data[(y * d.width + x) * 4 + 3]) continue;
      n++;
      sx += x;
      sy += y;
    }
  }
  return n ? [sx / n, sy / n] : null;
}

/**
 * The target frame's portrait of a creature: its idle sprite facing the hero's frame, halved when the sheet is a big one
 * (cell 96 and up), centred on its head in a 16-px disc like the heroes' (dark red behind a boss). A creature wider than
 * it is tall (a beast on four legs) has its head at the front, on the top of the front columns; any other on its top rows.
 * A data URL, cached; null while its sheet loads.
 */
export function foePortrait(f: FoeSpec, boss = false): string | null {
  const key = `foe|${foeKey(f)}|${boss}`;
  const hit = portraits.get(key);
  if (hit) return hit;
  const sp = foeSprite(f, 'idle', 0);
  if (!sp) return null;
  const url = headDisc(sp, boss);
  portraits.set(key, url);
  return url;
}

/**
 * An NPC's face for a frame's ring (the quest giver's: ui/giver.ts): their baked idle sprite, cut on the head the way a
 * creature's is, in the same 16-px disc. A data URL, cached by the sheet.
 */
export function npcPortrait(spec: ActorSpec): string {
  if (!spec.sheet) throw new Error(`${spec.id} has no baked sheet to cut a portrait from`);
  const key = `npc|${spec.sheet.key}`;
  const hit = portraits.get(key);
  if (hit) return hit;
  const url = headDisc(actorSprite(spec, 'idle', 0), false);
  portraits.set(key, url);
  return url;
}

/**
 * A character's face for a frame's ring, a roster row or the micro menu: their own baked idle sprite (race × class × gender, or painted
 * for a pair Classic lacks), cut on the head the way a creature's is, as the scenes draw them. A data URL, cached.
 */
export function heroFace(content: Content, who: { race: string; cls: string; gender: Gender }): string {
  const key = `hero|${who.race}|${who.cls}|${who.gender}`;
  const hit = portraits.get(key);
  if (hit) return hit;
  // No level: the disc is cut on the head, which never shows the off hand.
  const url = headDisc(actorSprite(mateSpec(content, { ...who, role: 'dps' }), 'idle', 0), false);
  portraits.set(key, url);
  return url;
}

/** A sprite's head in a 16-px disc (see foePortrait for how the head is found): a data URL. */
function headDisc(sp: Painted, boss: boolean): string {
  const half = sp.c.width > 64 || sp.c.height > 64;
  const sw = Math.max(1, Math.round(sp.c.width / (half ? 2 : 1)));
  const sh = Math.max(1, Math.round(sp.c.height / (half ? 2 : 1)));
  const [src, sg] = canvas(sw, sh);
  sg.imageSmoothingEnabled = false;
  sg.drawImage(sp.c, 0, 0, sw, sh);
  const d = sg.getImageData(0, 0, sw, sh);
  let head: [number, number] | null;
  if (sw > sh * 1.2) {
    // Facing left: the front is the left edge. The head is the top of its first columns.
    const cols = Math.max(2, Math.ceil(sw * 0.3));
    let top = sh;
    for (let y = 0; y < sh && top === sh; y++) for (let x = 0; x < cols; x++) if (d.data[(y * sw + x) * 4 + 3]) top = y;
    head = centroid(d, 0, cols, top, Math.min(sh, top + Math.max(6, Math.round(sh * 0.3))));
  } else head = centroid(d, 0, sw, 0, Math.max(4, Math.round(sh * 0.25)));
  const [hx, hy] = head ?? [sw / 2, sh / 3];
  const [disc, dg] = canvas(PORTRAIT, PORTRAIT);
  dg.fillStyle = boss ? '#3a1010' : '#232a3d';
  for (let j = 0; j < PORTRAIT; j++) for (let i = 0; i < PORTRAIT; i++) if (Math.hypot(i - 7.5, j - 7.5) < 8) dg.fillRect(i, j, 1, 1);
  const [c, g] = canvas(PORTRAIT, PORTRAIT);
  g.drawImage(src, Math.round(8 - hx), Math.round(8 - hy));
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(disc, 0, 0);
  g.globalCompositeOperation = 'destination-over';
  g.drawImage(disc, 0, 0);
  return c.toDataURL();
}
