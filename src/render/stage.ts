import { CONFIG } from '../sim/config.ts';

/*
 * The scene's size and the named places on it (DOM-free: the tests read it). The scene is `W × H` canvas pixels; the
 * fight happens on a fixed `STAGE_W`-wide stage placed so that the fight's middle (halfway between the party's leader and
 * the first monster) is the canvas's middle, never so far left that the party's third slot goes behind the chat box. The
 * stage's left edge is therefore at `OX`, which is negative (the part of the stage left of the canvas is not shown: nothing
 * stands there). Every position is one of two kinds:
 *  - stage-relative (`OX + …`): follows the stage: the party's slots, the monsters' spots, the road events' stops (the arena's
 *    places are stage-relative from their own offset, `ARENA_OX`);
 *  - edge-relative (from `W`): follows the canvas's real edges and centre: who walks in or out, the teleport and flight screens.
 * The simulation only knows stage coordinates (CONFIG.zone.pace: the monsters walk from mobStartX to mobStopX), never this file.
 */

/** The fight's stage: fixed, whatever the window. */
export const STAGE_W = 384;
/** The widest view: the glue backdrops are baked this wide. */
export const GLUE_PIC_W = 504;
export const H = 216;
/** The ground line: the rows above are the sky and the far scenery, the 76 below are the road. */
export const GZ = H - 76;
/**
 * The ground's bands, [top, bottom, k]: the verge under the props, the path (everyone's feet: it goes by exactly as far as the group walks), the near ground, each going by
 * at `k` of the road (render/scene.ts). Nothing on the ground straddles two; a shore on the ground goes by at its band's pace (render/water.ts `shoresAt`).
 */
export const BANDS: ReadonlyArray<readonly [number, number, number]> = [[GZ, GZ + 8, 0.8], [GZ + 8, GZ + 24, 1], [GZ + 24, H, 1.3]];
/** The pace of the ground's band at row `y` (the verge's above it, the near ground's below). */
export const groundK = (y: number): number => (BANDS.find(([, y1]) => y < y1) ?? BANDS[BANDS.length - 1])[2];
/** The wrapping layers' width: fixed, wider than any view, so the caches and the flora densities do not move. */
export const LW = 640;
export const CENTER_Y = H / 2;
export const PARTY_GAP = 67;
/** The first monster of a pack stands this far past the sim's stop (render/zone-scene.ts foeSpots). */
export const FOE_NEAR_DX = 4;
/** The fight's middle on the stage: halfway between the party's leader and the first monster's spot. */
export const FIGHT_MID_X = (CONFIG.zone.pace.mobStopX - PARTY_GAP + CONFIG.zone.pace.mobStopX + FOE_NEAR_DX) / 2;
/** The chat box's right edge on the canvas (it is left-anchored on the screen), and the nearest the party's third slot gets to it. */
export const CHAT_EDGE_X = 136;
export const THIRD_SLOT_MIN_X = CHAT_EDGE_X + 2;
/**
 * The arena (a dungeon's or a raid's fights) is placed the same way, with its own stage-relative places: its fight's middle
 * is halfway between its leader's slot and its boss's spot, and its fifth slot (the farthest left) stays clear of the chat,
 * which is what decides it at every width (the five of a group and the boss take about what the chat leaves free).
 */
const ARENA_LEADER_X = CONFIG.zone.pace.mobStopX - PARTY_GAP + 1;
const ARENA_FIFTH_X = ARENA_LEADER_X - 4 * 26;
export const ARENA_MID_X = (ARENA_LEADER_X + STAGE_W - 82) / 2;

/*
 * The view's width and everything that follows it. These are ES module live bindings: setViewWidth() is their only writer
 * and every importer (pixel.ts and scene.ts re-export them too) reads the current value at each use, so a module must
 * never copy one into a constant at load time or at construction.
 */

/** The view's width in canvas pixels (STAGE_W to GLUE_PIC_W, a multiple of 4). */
export let W = STAGE_W;
/** Where the stage's left edge sits on the canvas: the fight's middle at the canvas's middle, the third slot clear of the chat. Negative at every width. */
export let OX = 0;
/** The same for the arena's places: its middle at the canvas's middle, its fifth slot clear of the chat. */
export let ARENA_OX = 0;

/* ---------- stage-relative ---------- */

/** The party's slots (middles), leader first, a slot every 26 px. */
export let PARTY_HOME: number[] = [];
/** The farthest a monster that stands back holds (the stage's right edge less 20), in canvas coordinates like the monsters' x it is compared with. */
export let FOE_MAX_X = 0;
/** Where a leeroy runs to (the monsters' stop, less a body). */
export let LEEROY_X = 0;
/** A road event's visitor stops here, the chest lands here (its left side), the gathering's first node starts here. */
export let EVENT_STOP_X = 0;
export let EVENT_SPOT_X = 0;
export let EVENT_CHEST_X = 0;
export let GATHER_X = 0;

/** The arena's (a dungeon's or a raid's fights; stage-relative from `ARENA_OX`): the party's slots, a boss, a group's first x, the pulled pack's and the patrol's. */
export let ARENA_HOME: number[] = [];
export let ARENA_BOSS_X = 0;
export let ARENA_PACK_X = 0;
export let ARENA_PULLED_X = 0;
export let ARENA_PATROL_X = 0;
/** How far from its place a patrol starts its walk in (the original 320-px scene's approach, whatever the view). */
export const PATROL_APPROACH_PX = 34;
/** A patrol's pace on the arena's floor: the original scene's PATROL_APPROACH_PX in 700 ms, px per ms (kept, never faster). */
export const PATROL_SPEED = PATROL_APPROACH_PX / 700;
/** The time a patrol needs to walk from just past the right edge (`half` its half-width) to its place. */
export const patrolWalkMs = (placeX: number, half: number): number => Math.max(0, (W + half - placeX) / PATROL_SPEED);
/** A patrol's x at fight time `t`: on its place at `afterMs` (when the sim makes it live), the ground it still has to cover before. */
export const patrolX = (t: number, placeX: number, afterMs: number): number => placeX + PATROL_SPEED * Math.max(0, afterMs - t);
/** A raid's crowd stands across this stretch of the floor, left to right. */
export let ARENA_CROWD_X: readonly [number, number] = [0, 0];
/** The arena's feet line and the crowd's three rows (their feet, the back row first). */
export const ARENA_FLOOR = GZ + 16;
export const ARENA_CROWD_FEET = [GZ + 2, GZ + 6, GZ + 10];

/* ---------- edge-relative ---------- */

/** Where who walks in from the right starts (the joiner who answered late; the dungeon's patrol is `ARENA_PATROL_FROM_X`). */
export let JOIN_EDGE_X = 0;
/**
 * Where a dead hero's ghost enters the zone scene, and the step between them: the west end of the road, just right of
 * the chat box (left-anchored on the screen, its right edge at canvas x 136), so the ghosts walk the whole visible path.
 */
export const GHOST_FROM_X = 134;
export const GHOST_STEP = 16;
/** The canvas's middle. */
export let CENTER_X = 0;

/* ---------- the glue scenes (the login, the select, the creation) ---------- */

/**
 * The glue backdrops are baked as wide as the widest view the game will have (tools/bake-models/glues.ts: 504 x 216) and
 * the scene draws the middle `W` columns of one: a mark or a hero point of glues.json (the picture's pixels) is on the canvas
 * at its x less `GLUE_CROP_X`.
 */
export let GLUE_CROP_X = 0;

/* ---------- the Town (relative to the Town window, which stands at the screen's left edge) ---------- */

/**
 * The Town window's left edge, in screen pixels (styles/main/town/town.css: `.win.town{left:8px}`, at every screen width, issue #67), and
 * its frame's width in canvas pixels (the client's merchant frame, ui/town.ts townFramed: 540 screen pixels at `SCREEN_PER_PX`).
 * The scene is drawn `SCREEN_PER_PX` screen pixels to a canvas pixel at every width (ui/screen.ts), so the window's right edge
 * on the canvas is the same whatever the view's width.
 */
// Just right of the player frame (issue #183): its left 8 px, its width (the client's 80 art px at FRAME_K 3), an 8 px gap.
export const TOWN_WIN_LEFT = 256;
export const TOWN_WIN_W = 180;
export const SCREEN_PER_PX = 3;

/** The Town's feet line, and its lines' (the people standing in rows, nearest last). */
export const TOWN_FEET = GZ + 20;
export const TOWN_LINE_FEET = [TOWN_FEET + 4, TOWN_FEET + 2, TOWN_FEET + 6];
/** The screen x of the inn's door when the Town window is shut, where the inn always stood. */
export let INN_DOOR_X = 0;
/** The Town window's right edge (it hides the scene's x 3..183), the stage right of it (the picked one), and the hero. */
export let TOWN_WIN_X1 = 0;
export let TOWN_STAGE_X = 0;
export let TOWN_HERO_X = 0;
/**
 * The Town walk-out's reach (px of the walk's clock, a render constant): the stay's last 15 % (from OUT_AT, 0.85) carries
 * the leader from the door to one pixel past the canvas's right edge.
 */
export let TOWN_WALK_OUT = 0;

/** Called by setViewWidth after the anchors are recomputed. */
const listeners: Array<(w: number) => void> = [];
/** Subscribes to a change of the view's width (the caches sized by it rebuild there). */
export const onViewWidth = (fn: (w: number) => void): void => {
  listeners.push(fn);
};

/** Sets the view's width (clamped to STAGE_W..GLUE_PIC_W, snapped down to a multiple of 4) and recomputes every anchor. */
export function setViewWidth(width: number): number {
  const w = Math.max(STAGE_W, Math.min(GLUE_PIC_W, Math.floor((Number.isFinite(width) ? width : STAGE_W) / 4) * 4));
  const changed = w !== W;
  W = w;
  const thirdSlot = CONFIG.zone.pace.mobStopX - PARTY_GAP - 52;
  OX = Math.max(Math.round(W / 2 - FIGHT_MID_X), THIRD_SLOT_MIN_X - thirdSlot);
  ARENA_OX = Math.max(Math.round(W / 2 - ARENA_MID_X), THIRD_SLOT_MIN_X - ARENA_FIFTH_X);
  const stop = OX + CONFIG.zone.pace.mobStopX;
  PARTY_HOME = [stop - PARTY_GAP, stop - PARTY_GAP - 26, stop - PARTY_GAP - 52];
  FOE_MAX_X = OX + STAGE_W - 20;
  LEEROY_X = stop - 14;
  EVENT_STOP_X = PARTY_HOME[0] + 26;
  EVENT_SPOT_X = PARTY_HOME[0] + 21;
  EVENT_CHEST_X = EVENT_SPOT_X + 6;
  GATHER_X = PARTY_HOME[0] + 11;
  ARENA_HOME = [0, 1, 2, 3, 4].map((k) => ARENA_OX + ARENA_LEADER_X - 26 * k);
  ARENA_BOSS_X = ARENA_OX + STAGE_W - 82;
  ARENA_PACK_X = ARENA_OX + STAGE_W - 96;
  ARENA_PULLED_X = ARENA_OX + STAGE_W - 32;
  ARENA_PATROL_X = ARENA_OX + STAGE_W - 24;
  ARENA_CROWD_X = [Math.max(ARENA_OX + 14, 14), ARENA_OX + ARENA_LEADER_X - 1 + 11];
  JOIN_EDGE_X = W + 10;
  CENTER_X = W / 2;
  GLUE_CROP_X = (GLUE_PIC_W - W) / 2;
  TOWN_WIN_X1 = Math.round(TOWN_WIN_LEFT / SCREEN_PER_PX + TOWN_WIN_W);
  // The inn's door stands under the window's right end, as it always did (24 px from its edge).
  INN_DOOR_X = TOWN_WIN_X1 - 24;
  TOWN_STAGE_X = TOWN_WIN_X1 + 36;
  TOWN_HERO_X = TOWN_STAGE_X - 22;
  TOWN_WALK_OUT = Math.round((W - INN_DOOR_X - 1) / 0.15);
  if (changed) for (const fn of listeners) fn(W);
  return W;
}

setViewWidth(STAGE_W);
