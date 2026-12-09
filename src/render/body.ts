import { LIPS, shade } from '../assets/index.ts';
import type { ClassLook, HeroLook, SchoolPalette } from '../assets/types.ts';
import type { Gender, ItemKind } from '../sim/types.ts';

/*
 * Characters as rectangles, shared by the creation screen, the character window and the scenes.
 * Body space: 16 px wide, the feet's bottom at y 24, the head around y 3; the anchor is the feet's
 * middle, (8, 24). The race gives the face (HeroLook), the class the tunic's color and an outfit
 * (ClassLook: armor and head gear), the gear what the hands hold. A pose moves the arms, the legs
 * and the weapon; render/actor.ts outlines and caches the result.
 */

export type Rect = [x: number, y: number, w: number, h: number, color: string];
type R4 = [number, number, number, number];

export const POSES = ['idle', 'walk', 'ready', 'windup', 'strike', 'shoot', 'cast', 'heal', 'hit', 'sit', 'eat', 'drink', 'wave', 'lying', 'ghost', 'mine', 'gather', 'craft', 'swim'] as const;
/** The rows of a game person's sheet (the Town's people, the quest givers): the heroes' but the swim, which only a hero does (a person of the street never enters the water). */
export const NPC_POSES = POSES.slice(0, -1);
export type Pose = (typeof POSES)[number];

/** How many frames each pose has; the caller picks one by time (the walk, by the road walked; lying, the fall played once). */
export const POSE_FRAMES: Readonly<Record<Pose, number>> = {
  idle: 1, walk: 4, ready: 1, windup: 1, strike: 1, shoot: 2, cast: 2, heal: 2, hit: 1, sit: 1, eat: 2, drink: 2, wave: 2, lying: 4, ghost: 2, mine: 4, gather: 4, craft: 4, swim: 4,
};
/** The body on the ground: the fall's last frame (a painted body has the one, whatever the frame). */
export const LYING_HELD = POSE_FRAMES.lying - 1;

export interface BodySpec {
  look: HeroLook;
  gender: Gender;
  /** The tunic: the class color. */
  col: string;
  outfit: ClassLook;
  /** What the main hand holds (a shooter's bow or gun included). */
  weapon?: ItemKind;
  /** The off hand: a shield, a book ('offhand'), or a second weapon. */
  offhand?: ItemKind;
  /** A quiver on the back. */
  quiver?: boolean;
  /** The school's six tones: the staff's gem, the glows. */
  school: SchoolPalette;
  /** Eyes toward the right, as in the scenes (else straight ahead, as on the creation screen). */
  side?: boolean;
}

/** Rectangles and the anchor (the feet's middle on the ground) in the same space. */
export interface BodyFrame {
  rects: Rect[];
  ax: number;
  ay: number;
}

const STEEL = ['#4a5260', '#6a7280', '#a8b0bc', '#d8dde6'] as const;
const MAIL = '#8a9098';
const MAIL_DOT = '#5a6068';
const LEATHER = '#6a4a2a';
const LEATHER_DARK = '#4a3424';
const GLOVE = '#5a4632';
const LEGS = '#2a2433';
const BOOTS = '#3a2a1e';
const GOLD = '#e8b84a';
const BUCKLE = '#ffd36b';
const WOOD = '#7a4f2a';
const METAL = '#d8dde6';
const METAL_DARK = '#8a93a3';

/* ---------- what the hands hold ---------- */

/**
 * Weapons standing up, 'h' where the hand grips. T tip, m/M metal, g gold, w/W wood,
 * s the bowstring, x/X the school's gem.
 */
const WEAPONS: Partial<Record<ItemKind, readonly string[]>> = {
  sword: ['.T.', '.m.', '.m.', '.m.', '.m.', '.m.', '.m.', '.m.', '.m.', '.m.', 'gMg', '.h.', '.w.'],
  axe: ['.mm.', 'wmmm', 'wmmM', 'w.M.', 'w...', 'w...', 'w...', 'w...', 'w...', 'h...', 'w...'],
  mace: ['.m.', 'mMm', 'MmM', '.M.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.h.', '.w.'],
  dagger: ['.T.', '.m.', '.m.', '.m.', '.m.', 'gMg', '.h.', '.w.'],
  fist: ['m.m', 'm.m', 'MMM', '.h.'],
  polearm: ['.T..', '.mm.', '.mmm', '.mM.', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.h..', '.w..', '.w..', '.w..'],
  staff: ['xxx', 'xXx', 'xxx', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.w.', '.h.', '.w.', '.w.', '.w.', '.w.', '.w.'],
  wand: ['.X.', '.x.', '.W.', '.w.', '.w.', '.h.'],
  bow: ['sw..', 's.w.', 's.w.', 's..w', 's..w', 's..h', 's..w', 's..w', 's.w.', 's.w.', 'sw..'],
  gun: ['M.', 'm.', 'm.', 'm.', 'm.', 'mM', 'hw', 'ww', '.w'],
  crossbow: ['.M.', '.m.', 'wmw', 'w.w', '.w.', '.h.', '.w.'],
};

/** Which way a weapon points: up (as drawn), down, forward (right) or back (left). */
type Orient = 'up' | 'down' | 'fwd' | 'back';

const isWeapon = (k: ItemKind | undefined): k is ItemKind => !!k && !!WEAPONS[k];
const SHOOTS: ReadonlySet<ItemKind> = new Set(['bow', 'gun', 'crossbow']);
const LONG: ReadonlySet<ItemKind> = new Set(['staff', 'polearm']);
const SHORT: ReadonlySet<ItemKind> = new Set(['dagger', 'fist']);

function tone(ch: string, school?: SchoolPalette): string {
  switch (ch) {
    case 'T':
      return '#ffffff';
    case 'm':
      return METAL;
    case 'M':
      return METAL_DARK;
    case 'g':
      return GOLD;
    case 'w':
    case 'h':
      return WOOD;
    case 'W':
      return '#5a3a1e';
    case 's':
      return '#d8d0c0';
    case 'x':
      return school?.[3] ?? METAL;
    case 'X':
      return school?.[5] ?? METAL;
    default:
      return METAL;
  }
}

/** The pixels of a weapon whose grip lands on (gx, gy), pointing `orient`. */
function weaponAt(kind: ItemKind, orient: Orient, gx: number, gy: number, school?: SchoolPalette, noString = false): Rect[] {
  const t = WEAPONS[kind];
  if (!t) return [];
  let hx = 0;
  let hy = 0;
  t.forEach((row, y) => {
    const x = row.indexOf('h');
    if (x >= 0) [hx, hy] = [x, y];
  });
  const out: Rect[] = [];
  t.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || (noString && ch === 's')) continue;
      const dx = x - hx;
      const dy = y - hy;
      const [ox, oy] = orient === 'up' ? [dx, dy] : orient === 'down' ? [-dx, -dy] : orient === 'fwd' ? [-dy, dx] : [dy, -dx];
      out.push([gx + ox, gy + oy, 1, 1, tone(ch, school)]);
    }
  });
  return out;
}

/** Where the weapon's far end lands (the staff's gem, the gun's muzzle): its first row's middle. */
function tipAt(kind: ItemKind, orient: Orient, gx: number, gy: number): [number, number] {
  const px = weaponAt(kind, orient, gx, gy);
  if (!px.length) return [gx, gy];
  const pick = orient === 'up' ? (a: Rect, b: Rect) => a[1] - b[1] : orient === 'down' ? (a: Rect, b: Rect) => b[1] - a[1] : orient === 'fwd' ? (a: Rect, b: Rect) => b[0] - a[0] : (a: Rect, b: Rect) => a[0] - b[0];
  const [x, y] = [...px].sort(pick)[0];
  return [x, y];
}

/* ---------- arms ---------- */

type Arm = 'down' | 'guard' | 'fwd' | 'up' | 'lap' | 'mouth';

/** The right arm (the weapon's, toward the enemy); the left one is its mirror. */
const ARM: Readonly<Record<Arm, { upper: R4; lower: R4; hand: R4 }>> = {
  down: { upper: [12, 12, 2, 3], lower: [12, 15, 2, 2], hand: [12, 17, 2, 1] },
  guard: { upper: [12, 12, 2, 2], lower: [13, 14, 2, 1], hand: [14, 15, 2, 1] },
  fwd: { upper: [12, 12, 2, 2], lower: [14, 12, 2, 2], hand: [16, 12, 1, 2] },
  up: { upper: [12, 9, 2, 3], lower: [12, 7, 2, 2], hand: [12, 5, 2, 2] },
  lap: { upper: [12, 12, 2, 3], lower: [11, 15, 2, 1], hand: [10, 16, 2, 1] },
  mouth: { upper: [12, 12, 2, 2], lower: [11, 10, 2, 2], hand: [9, 8, 2, 2] },
};
const mirror = ([x, y, w, h]: R4): R4 => [16 - x - w, y, w, h];

/** Sleeve, forearm and hand colors of an outfit. */
function armTones(o: ClassLook, col: string, skin: string): [string, string, string] {
  switch (o.armor) {
    case 'plate':
      return [STEEL[2], STEEL[1], STEEL[0]];
    case 'mail':
      return [col, MAIL, GLOVE];
    case 'leather':
      return [col, LEATHER, skin];
    default:
      return [col, o.trim, skin];
  }
}

/* ---------- the body ---------- */

const SITTING: ReadonlySet<Pose> = new Set(['sit', 'eat', 'drink']);

/** A glow in the school's tones around (x, y): small on frame 0, a bright cross on frame 1. */
function glow(add: (c: string, ...rs: R4[]) => void, x: number, y: number, school: SchoolPalette, frame: number): void {
  if (frame) add(school[2], [x - 2, y, 5, 1], [x, y - 2, 1, 5]);
  add(school[frame ? 4 : 3], [x - 1, y - 1, 3, 3]);
  add(school[5], [x, y, 1, 1]);
}

/** One frame of a standing (or sitting) character. */
function standing(s: BodySpec, pose: Pose, frame: number, closed = false, bare = false): Rect[] {
  const L = s.look;
  const O = s.outfit;
  const f = s.gender === 'f';
  const R: Rect[] = [];
  const d = L.short ? 2 : 0;
  const sit = SITTING.has(pose);
  // The walk: a stride on frames 0 and 2 (one foot up), the feet passing on 1 and 3, the body a pixel higher.
  const pass = pose === 'walk' && frame % 2 === 1 ? 1 : 0;
  const stride = pose === 'walk' && !pass ? frame >> 1 : -1;
  // The upper body sits lower for short races and when sitting; it leans back when hit.
  const up = d + (sit ? 3 : 0) - pass;
  const lean = pose === 'hit' ? -1 : 0;
  const add = (c: string, ...rs: R4[]) => rs.forEach(([x, y, w, h]) => R.push([x, y, w, h, c]));
  const top = (c: string, ...rs: R4[]) => rs.forEach(([x, y, w, h]) => R.push([x + lean, y + up, w, h, c]));
  // What the hands hold never goes through the ground.
  const topPx = (px: Rect[]) => px.forEach(([x, y, w, h, c]) => y + up <= 23 && R.push([x + lean, y + up, w, h, c]));
  const weapon = bare ? undefined : s.weapon;
  const shielded = !bare && s.offhand === 'shield';
  // Who raises a hand to heal: the shield bearer lifts the weapon, the others the free hand.
  const healHigh = pose === 'heal' && shielded;
  const right: Arm =
    pose === 'ready' ? 'guard'
    : pose === 'strike' || pose === 'shoot' || pose === 'cast' ? 'fwd'
    : pose === 'windup' || pose === 'wave' || healHigh ? 'up'
    : pose === 'sit' ? 'lap'
    : pose === 'eat' || pose === 'drink' ? (frame ? 'mouth' : 'lap')
    : 'down';
  const left: Arm = sit ? 'lap' : pose === 'heal' && !healHigh ? 'up' : 'down';

  // Behind the body: a cape, a quiver.
  if (O.cape && !sit && pose !== 'ghost') {
    top(O.cape, [3, 10, 10, 11]);
    top(shade(O.cape, 0.7), [3, 21, 10, 1]);
  }
  if (s.quiver) {
    top(LEATHER, [0, 8, 2, 7]);
    top('#efe6d6', [0, 6, 1, 2]);
    top('#c84a3a', [1, 6, 1, 2]);
  }
  // A weapon put down while sitting: a staff stands beside, a blade is stuck in the ground.
  if (sit && isWeapon(weapon)) {
    const o: Orient = LONG.has(weapon) || SHOOTS.has(weapon) ? 'up' : 'down';
    const px = weaponAt(weapon, o, 15, 0, s.school);
    const low = Math.max(...px.map((p) => p[1]));
    px.forEach((p) => R.push([p[0], p[1] + 23 - low, 1, 1, p[4]]));
  }

  // Legs, or a robe, or a ghost's wisp.
  if (pose === 'ghost') {
    const k = frame ? 1 : 0;
    add(s.col, [5, 18, 6, 2], [6 + k, 20, 4, 2], [7 + k, 22, 2, 1]);
  } else if (O.armor === 'cloth') {
    if (sit) {
      add(shade(s.col, 0.9), [2, 21, 12, 2]);
      add(O.trim, [2, 23, 12, 1]);
    } else {
      if (d < 3) add(s.col, [4, 18 + d - pass, 8, 3 - d + pass]);
      add(shade(s.col, 0.85), [3, 21, 10, 1]);
      add(O.trim, [3, 22, 10, 1]);
      if (stride >= 0) add(BOOTS, stride ? [5, 23, 2, 1] : [3, 23, 3, 1], stride ? [10, 23, 3, 1] : [9, 23, 2, 1]);
      else add(BOOTS, [4, 23, 3, 1], [9, 23, 3, 1]);
    }
  } else {
    const leg = O.armor === 'plate' ? STEEL[1] : O.armor === 'mail' ? '#4a4440' : O.armor === 'leather' ? LEATHER_DARK : LEGS;
    const boot = O.armor === 'plate' ? STEEL[0] : O.armor === 'leather' ? '#2e2016' : BOOTS;
    if (sit) {
      add(leg, [4, 21, 8, 2]);
      add(boot, [2, 22, 3, 2], [11, 22, 3, 2]);
    } else {
      const lift = (side: 0 | 1) => (stride === side ? 1 : 0);
      add(leg, [5, 18 + d - pass, 2, 4 - d + pass - lift(0)], [9, 18 + d - pass, 2, 4 - d + pass - lift(1)]);
      add(boot, [4, 22 - lift(0), 3, 2], [9, 22 - lift(1), 3, 2]);
      if (O.armor === 'plate') add(STEEL[3], [5, 19 + d - lift(0), 2, 1], [9, 19 + d - lift(1), 2, 1]);
    }
  }

  // Torso: the class color, lighter shoulders, a darker hem, the belt.
  top(s.col, [4, 10, 8, 8]);
  top(shade(s.col, 1.25), f ? [4, 10, 8, 2] : [3, 10, 10, 2]);
  top(shade(s.col, 0.65), [4, 17, 8, 1]);
  const belt = f ? 14 : 15;
  const beltCol = O.armor === 'plate' ? STEEL[1] : O.armor === 'cloth' ? O.trim : LEATHER;
  top(beltCol, [4, belt, 8, 1]);
  top(O.armor === 'cloth' ? shade(O.trim, 1.3) : BUCKLE, [7, belt, 2, 1]);
  if (O.armor === 'cloth') top(O.trim, [5, belt + 1, 1, 2]);
  if (O.armor === 'leather') top(LEATHER, [5, 11, 1, 1], [6, 12, 1, 1], [7, 13, 1, 1], [8, 14, 1, 1]);
  top(L.skin, [7, 9, 2, 1]);
  // Shoulders: plate pauldrons, mail ones, or a warlock's spikes.
  if (O.armor === 'plate') {
    const [a, b]: [R4, R4] = f ? [[3, 9, 3, 3], [10, 9, 3, 3]] : [[2, 9, 4, 3], [10, 9, 4, 3]];
    top(STEEL[2], a, b);
    top(STEEL[3], [a[0], 9, a[2], 1], [b[0], 9, b[2], 1]);
    top(O.trim, [a[0], 11, a[2], 1], [b[0], 11, b[2], 1]);
  } else if (O.armor === 'mail') {
    top(MAIL, f ? [4, 10, 2, 2] : [3, 10, 3, 2], f ? [10, 10, 2, 2] : [10, 10, 3, 2]);
    top(MAIL_DOT, [4, 11, 1, 1], [11, 10, 1, 1]);
  } else if (O.spikes) {
    const sp = O.headColor ?? shade(s.col, 0.5);
    top(sp, [3, 10, 2, 1], [11, 10, 2, 1], [3, 9, 1, 1], [12, 9, 1, 1], [2, 8, 1, 1], [13, 8, 1, 1]);
  }

  // The left arm and what it holds.
  const [sleeve, fore, hand] = armTones(O, s.col, L.skin);
  const la = ARM[left];
  top(sleeve, mirror(la.upper));
  top(fore, mirror(la.lower));
  const lh = mirror(la.hand);
  top(hand, lh);
  if (!sit) {
    if (shielded) {
      const [x, y] = [lh[0] - 3, lh[1] - 6];
      top(STEEL[1], [x, y, 5, 7], [x + 1, y + 7, 3, 1]);
      top(shade(s.col, 0.7), [x + 1, y + 1, 3, 5]);
      top(O.trim, [x + 2, y + 1, 1, 5], [x + 1, y + 3, 3, 1]);
      top(STEEL[3], [x, y, 5, 1]);
    } else if (s.offhand === 'offhand') {
      top('#6a2a24', [lh[0] - 1, lh[1] - 3, 3, 4]);
      top(GOLD, [lh[0], lh[1] - 2, 1, 2]);
    } else if (isWeapon(s.offhand) && left === 'down') topPx(SHORT.has(s.offhand) ? weaponAt(s.offhand, 'down', 1, 16, s.school) : weaponAt(s.offhand, 'up', 1, 18, s.school));
  }

  // The head: face, hair, beard, then the head gear, then what pokes out of it, then the eyes.
  head(s, top, closed, f);

  // The right arm.
  const ra = ARM[right];
  const rh: R4 = right === 'up' && pose === 'wave' && frame ? [13, 4, 2, 2] : ra.hand;
  top(sleeve, ra.upper);
  top(fore, ra.lower);
  top(hand, rh);

  // What the right hand holds, and what it does with it.
  if (pose === 'eat' || pose === 'drink') {
    const it: R4 = [rh[0] - 1, rh[1] - 1, 2, 2];
    top(pose === 'eat' ? '#c8955a' : '#8ab0d0', it);
    top(pose === 'eat' ? '#8a5a2a' : '#e8e4dc', [it[0], it[1], 2, 1]);
  }
  if (isWeapon(weapon) && !sit) {
    const shoots = SHOOTS.has(weapon);
    if (pose === 'wave') topPx(weaponAt(weapon, 'up', 1, 18, s.school));
    // At rest a dagger hangs reverse grip, blade down; the rest stand up by the hand.
    else if (right === 'down') topPx(SHORT.has(weapon) ? weaponAt(weapon, 'down', 14, 16, s.school) : weaponAt(weapon, 'up', 14, 18, s.school));
    else if (right === 'guard') topPx(weaponAt(weapon, 'up', 16, 15, s.school));
    else if (right === 'up') topPx(weaponAt(weapon, 'up', 14, 6, s.school));
    else if (pose === 'shoot' && weapon === 'bow') {
      // Drawn: the string pulled back to the chest and an arrow on it; released: the string straight.
      topPx(weaponAt(weapon, 'up', 17, 13, s.school, frame === 0));
      if (frame === 0) {
        top('#d8d0c0', [15, 8, 1, 2], [14, 10, 1, 2], [13, 12, 1, 2], [14, 14, 1, 2], [15, 16, 1, 2]);
        top('#d8c8a0', [13, 13, 7, 1]);
        top(METAL, [20, 13, 1, 1]);
        top('#c84a3a', [12, 12, 1, 1], [12, 14, 1, 1]);
      }
    } else if (pose === 'shoot' && shoots) {
      const gx = frame ? 16 : 17;
      topPx(weaponAt(weapon, 'fwd', gx, 13, s.school));
      if (frame) {
        const [mx, my] = tipAt(weapon, 'fwd', gx, 13);
        top('#ffd36b', [mx + 1, my - 1, 2, 3]);
        top('#fff8d0', [mx + 1, my, 1, 1]);
      }
    } else if (pose === 'cast') {
      const o: Orient = weapon === 'staff' || shoots ? 'up' : 'fwd';
      topPx(weaponAt(weapon, o, 17, 13, s.school));
      // The glow sits on the staff's gem, past a wand's or a blade's tip, else by the hand.
      const [tx, ty] = o === 'fwd' || weapon === 'staff' ? tipAt(weapon, o, 17, 13) : [18, 12];
      glow(top, tx + (o === 'fwd' ? 1 : 0), ty + (weapon === 'staff' ? 1 : 0), s.school, frame);
    } else topPx(weaponAt(weapon, 'fwd', 17, 13, s.school));
  } else if (pose === 'cast' && !sit) glow(top, 18, 12, s.school, frame);
  // The healing hand glows: the raised weapon's tip, or the free hand.
  if (pose === 'heal') {
    if (healHigh && isWeapon(weapon)) {
      const [tx, ty] = tipAt(weapon, 'up', 14, 6);
      glow(top, tx, ty - 1, s.school, frame);
    } else glow(top, lh[0] + 1, lh[1] - 2, s.school, frame);
  }
  return R;
}

function head(s: BodySpec, top: (c: string, ...rs: R4[]) => void, closed: boolean, f: boolean): void {
  const L = s.look;
  const O = s.outfit;
  const H = O.headColor ?? shade(s.col, 0.8);
  const gear = O.head;
  const mx = s.side ? 1 : 0;
  const mouth = f ? LIPS : shade(L.skin, 0.75);
  top(L.skin, [5, 3, 6, 6]);
  // Hair: a helm or a hood hides it (a heroine's still falls below a helm), a hat its top.
  const side = f ? 8 : L.feature === 'ears' ? 6 : 3;
  if (gear === 'helm') {
    if (f) top(L.hair, [4, 6, 1, 5], [11, 6, 1, 5]);
  } else if (gear === 'hat') top(L.hair, [4, 4, 1, side - 1], [11, 4, 1, side - 1]);
  else if (gear !== 'hood') {
    if (L.feature === 'bigEars') top(L.hair, f ? [5, 1, 6, 2] : [6, 1, 4, 2]);
    else top(L.hair, [5, 2, 6, 2], [4, 3, 1, side], [11, 3, 1, side]);
    if (f && L.feature === 'bigEars') top(L.hair, [3, 0, 2, 2], [11, 0, 2, 2]);
  }
  if (f && L.feature === 'beard' && gear !== 'hood') top(shade(L.hair, 0.75), [4, 5, 1, 1], [11, 5, 1, 1], [4, 8, 1, 1], [11, 8, 1, 1]);
  // The face.
  switch (L.feature) {
    case 'beard':
      if (f) top(mouth, [7 + mx, 7, 2, 1]);
      else {
        top(L.hair, [5, 6, 6, 4], [6, 10, 4, 2]);
        top(shade(L.hair, 0.75), [6, 6, 4, 1]);
      }
      break;
    case 'tusks':
      top(shade(L.skin, 0.8), [5, 4, 6, 1]);
      top(f ? mouth : shade(L.skin, 0.6), [7 + mx, 7, 2, 1]);
      break;
    case 'gaunt':
      top(L.accent ?? '#6a7a72', [5, 6, 1, 2], [10, 6, 1, 2]);
      top(shade(L.skin, 0.55), [6 + mx, 7, 4 - mx, 1]);
      break;
    case 'bigEars':
      top(mouth, [7 + mx, 6, 2, 1]);
      break;
    default:
      top(mouth, [7 + mx, 7, 2, 1]);
  }
  // The head gear.
  switch (gear) {
    case 'helm':
      top(STEEL[2], [5, 1, 6, 2], [4, 4, 1, 3], [11, 4, 1, 3]);
      top(STEEL[3], [6, 1, 3, 1]);
      top(O.trim, [4, 3, 8, 1]);
      break;
    case 'hood':
      top(H, [7, 0, 2, 1], [5, 1, 6, 2], [4, 2, 8, 1], [3, 3, 2, 6], [11, 3, 2, 6]);
      top(shade(H, 0.55), [5, 3, 6, 1]);
      top(shade(H, 0.85), [4, 9, 8, 1]);
      break;
    case 'hat':
      top(H, [5, 1, 6, 1], [6, 0, 4, 1], [6, -1, 4, 1], [7, -2, 3, 1], [8, -3, 2, 1], [9, -4, 2, 1]);
      top(O.trim, [5, 2, 6, 1]);
      top(shade(H, 0.8), [3, 3, 10, 1]);
      break;
    case 'circlet':
      top(O.trim, [5, 2, 6, 1]);
      top(shade(O.trim, 1.3), [4, 1, 1, 1], [11, 1, 1, 1]);
      top('#8a6a4a', [4, 0, 1, 1], [3, -1, 1, 1], [11, 0, 1, 1], [12, -1, 1, 1]);
      break;
    case 'mask':
      top(H, [5, 6, 6, 2]);
      break;
    case 'candle':
      // A kobold's candle, stuck on the head.
      top('#efe6d6', [7, -1, 2, 3]);
      top('#c8b898', [7, 1, 2, 1]);
      top('#ffb14a', [7, -3, 2, 2]);
      top('#fff8d0', [7, -2, 1, 1]);
      break;
  }
  // What pokes out of the head gear: ears, horns, fins, tusks.
  switch (L.feature) {
    case 'tusks':
      top(L.accent ?? '#efe6d6', [6, 7, 1, 1], [9, 7, 1, 1]);
      break;
    case 'ears':
      top(L.skin, [3, 5, 1, 1], [2, 4, 1, 1], [12, 5, 1, 1], [13, 4, 1, 1]);
      break;
    case 'bigEars':
      top(L.skin, [3, 4, 2, 3], [11, 4, 2, 3]);
      top(shade(L.skin, 0.85), [3, 5, 1, 1], [12, 5, 1, 1]);
      break;
    case 'horns':
      top(L.accent ?? '#e8dcc0', [4, 1, 1, 2], [3, 0, 1, 1], [11, 1, 1, 2], [12, 0, 1, 1]);
      break;
    case 'fins':
      top(L.accent ?? '#3f8aa8', [3, 4, 1, 4], [2, 5, 1, 2], [12, 4, 1, 4], [13, 5, 1, 2]);
      break;
  }
  top(closed ? shade(L.skin, 0.55) : L.eye, [6 + mx, 5, 1, 1], [9 + mx, 5, 1, 1]);
}

/** One frame of a character in a pose. Lying is the standing body turned on its back, head to the left. */
export function bodyFrame(s: BodySpec, pose: Pose, frame = 0): BodyFrame {
  const fr = frame % POSE_FRAMES[pose];
  if (pose === 'lying') {
    const rects = standing(s, 'idle', 0, true, true).map(([x, y, w, h, c]): Rect => [y, 16 - x - w, h, w, c]);
    const bottom = Math.max(...rects.map((r) => r[1] + r[3]));
    return { rects, ax: 12, ay: bottom };
  }
  return { rects: standing(s, pose, fr, pose === 'hit', pose === 'ghost'), ax: 8, ay: 24 };
}
