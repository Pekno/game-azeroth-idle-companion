import { drawFoe, foeBox, foeIdleFrame, type FoeSpec } from './monsters.ts';
import type { Ctx2D } from './pixel.ts';
import { dropAt, DROP_MS, PUFF_MS, type Planted } from './totem-field.ts';

/*
 * A planted shaman's totem: the baked sheet standing still, its fall when it is planted and the dust of its landing, and what
 * Classic's own totems wear (a coloured aura circling the base, a pulsing rune on the body, a glow on top), tinted by what the
 * totem does so no two read alike. Canvas pixels only, ambient on the real clock (no sim stream, no randomness); every effect is
 * a few px at a low alpha: with a group's totems and pets the scene must not clutter.
 */

/** What the top of a totem does: a flame with embers, a soft wisp with motes, grit floating up, a curl of air. */
export type TotemLook = 'flame' | 'wisp' | 'grit' | 'swirl';

/** A totem's colours, dark to bright, and its look. */
export interface TotemTint {
  look: TotemLook;
  /** The totem slams the ground every pulse (Tremor Totem, every 4 s): it jumps, a shock ring runs over the floor, cracks tear, dust and pebbles fly. */
  quake?: boolean;
  dark: string;
  mid: string;
  bright: string;
}

const FIRE: TotemTint = { look: 'flame', dark: '#8a2208', mid: '#f06a1e', bright: '#ffd27a' };
const STONE: TotemTint = { look: 'grit', dark: '#4c4f58', mid: '#9a9da6', bright: '#e4e6ea' };
const MOSS: TotemTint = { look: 'grit', dark: '#3f3a1c', mid: '#86803a', bright: '#c9c96a' };
const CLAY: TotemTint = { look: 'grit', dark: '#4a3220', mid: '#8a6038', bright: '#d1a56e' };
const SPRING: TotemTint = { look: 'wisp', dark: '#175a52', mid: '#3fc0a0', bright: '#c4f7dc' };
const MANA: TotemTint = { look: 'wisp', dark: '#183f8c', mid: '#3d8cff', bright: '#c2e4ff' };
const VENOM: TotemTint = { look: 'wisp', dark: '#1d5a1a', mid: '#4fc43a', bright: '#ccff9c' };
const FROST: TotemTint = { look: 'wisp', dark: '#3a6a9a', mid: '#8fd0ff', bright: '#f2fcff' };
const AIR: TotemTint = { look: 'swirl', dark: '#6a82a6', mid: '#bcd2ee', bright: '#f6fbff' };

/** The tint of each totem line (the summon spell's line, lower case, without « totem »): one place for every look. */
export const TOTEM_TINTS: Readonly<Record<string, TotemTint>> = {
  // Fire
  'searing': FIRE,
  'magma': FIRE,
  'fire nova': FIRE,
  'flametongue': FIRE,
  'fire resistance': { ...FIRE, mid: '#e07a2a', dark: '#7a3410' },
  // Earth
  'stoneskin': STONE,
  'strength of earth': MOSS,
  'stoneclaw': CLAY,
  'earthbind': CLAY,
  'tremor': { ...CLAY, quake: true },
  // Water
  'healing stream': SPRING,
  'mana spring': MANA,
  'poison cleansing': VENOM,
  'disease cleansing': { ...VENOM, mid: '#a8c43a', dark: '#4e5a1a' },
  'frost resistance': FROST,
  // Air
  'windfury': AIR,
  'grace of air': AIR,
  'grounding': AIR,
  'windwall': AIR,
  'tranquil air': AIR,
  'sentry': AIR,
  'nature resistance': VENOM,
};

/** What an element wears when its line has no tint of its own. */
const ELEMENT_TINTS: Readonly<Record<string, TotemTint>> = { earth: CLAY, fire: FIRE, water: MANA, air: AIR };

/** The tint of a totem: its line's, else its element's, else the earth's. */
export function totemTint(line: string | null | undefined, element?: string): TotemTint {
  const key = (line ?? '').toLowerCase().replace(/\s*totem$/, '').trim();
  return TOTEM_TINTS[key] ?? ELEMENT_TINTS[element ?? ''] ?? CLAY;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const frac = (v: number) => v - Math.floor(v);

function dot(g: Ctx2D, x: number, y: number, c: string, a: number): void {
  if (a <= 0.02) return;
  g.globalAlpha = a;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** The ground the totem stands on: a soft shadow that firms up as it lands. */
function drawShadow(g: Ctx2D, x: number, feet: number, w: number, fell: number, a: number): void {
  g.globalAlpha = a * (0.4 + 0.6 * fell);
  g.fillStyle = 'rgba(0,0,0,0.28)';
  const ww = Math.round(w * (0.55 + 0.45 * fell));
  g.fillRect(Math.round(x - ww / 2), feet - 1, ww, 2);
  g.globalAlpha = 1;
}

/** The aura's ellipse about a totem's base: radii in px. */
const ringOf = (w: number): [number, number] => {
  const rx = Math.max(6, Math.min(10, Math.round(w / 2) + 3));
  return [rx, Math.max(2, Math.round(rx * 0.36))];
};

/** A soft light about (x, y): a diamond of dots of radius `r`, brightest at the middle, `a` at most. */
function halo(g: Ctx2D, c: string, x: number, y: number, r: number, a: number): void {
  g.fillStyle = c;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > r) continue;
      g.globalAlpha = a * (1 - d / (r + 1));
      g.fillRect(Math.round(x) + dx, Math.round(y) + dy, 1, 1);
    }
  }
}

/** The glow on the ground under the totem and the dots circling it; `back`: the far half (before the body), else the near. */
function aura(g: Ctx2D, tint: TotemTint, x: number, feet: number, rx: number, ry: number, now: number, k: number, a: number, pulse: number, back: boolean): void {
  if (back) {
    // The ground's glow: filled, faint, firmer when the totem acts.
    g.fillStyle = tint.mid;
    g.globalAlpha = a * (0.2 + 0.16 * pulse);
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.round((rx + 1) * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
      g.fillRect(x - half, feet + dy, half * 2 + 1, 1);
    }
  }
  // Four heads circling, each trailing four dimmer dots (the far half of the circle is behind the body).
  const dir = k % 2 ? -1 : 1;
  for (let h = 0; h < 4; h++) {
    for (let s = 0; s < 5; s++) {
      const ang = (now / 1700) * TAU * dir + (h / 4) * TAU - s * 0.24 * dir + k;
      const far = Math.sin(ang) < 0;
      if (far !== back) continue;
      dot(g, x + Math.cos(ang) * (rx + 1), feet + Math.sin(ang) * (ry + 0.5), s === 0 ? tint.bright : s < 3 ? tint.mid : tint.dark, a * (0.95 - s * 0.16));
    }
  }
  // An action's ring spreading from the base.
  if (pulse > 0) {
    const r = rx + (1 - pulse) * 7;
    const ryy = Math.max(2, Math.round(r * 0.36));
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * TAU;
      if ((Math.sin(ang) < 0) !== back) continue;
      dot(g, x + Math.cos(ang) * r, feet + Math.sin(ang) * ryy, tint.bright, a * pulse * 0.9);
    }
  }
}

/** The rune on the body: a glyph of a ring, a core that beats and four ticks that turn it on and off, brighter when the totem acts. */
function rune(g: Ctx2D, tint: TotemTint, x: number, y: number, now: number, k: number, a: number, pulse: number): void {
  const beat = 0.5 + 0.5 * Math.sin(now / 420 + k * 1.7);
  halo(g, tint.mid, x, y, 3, a * (0.22 + 0.25 * beat + 0.3 * pulse));
  const ring = a * (0.5 + 0.3 * beat + 0.3 * pulse);
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) dot(g, x + dx, y + dy, tint.bright, ring);
  const ticks = Math.floor(now / 380 + k) % 2;
  for (const [dx, dy] of ticks ? ([[-2, 0], [2, 0]] as const) : ([[0, -2], [0, 2]] as const)) dot(g, x + dx, y + dy, tint.mid, a * (0.45 + 0.3 * pulse));
}

/** A mote rising from (x, y): its phase `q` 0..1 gives its height, its sway and its fade. */
function mote(g: Ctx2D, tint: TotemTint, x: number, y: number, now: number, k: number, i: number, rise: number, period: number, a: number): void {
  const q = frac(now / period + i * 0.37 + k * 0.13);
  dot(g, x + Math.sin(q * 6 + i * 2.3 + k) * 2.6, y - 1 - q * rise, q < 0.5 ? tint.bright : tint.mid, a * (1 - q) * 0.95);
}

/** The glow on the totem's top, by its look. (x, top): the middle of its head. */
function crown(g: Ctx2D, tint: TotemTint, x: number, top: number, now: number, k: number, a: number, pulse: number): void {
  const flick = (i: number) => 0.5 + 0.5 * Math.sin(now / 95 + i * 2.1 + k);
  switch (tint.look) {
    case 'flame': {
      // Three columns, tapering and flickering: bright at the heart, red at the tips; a halo about its foot.
      halo(g, tint.mid, x, top - 2, 4, a * (0.3 + 0.2 * pulse));
      const lift = pulse > 0.4 ? 2 : 0;
      const hs: Array<[number, number]> = [[0, 6 + Math.round(flick(0) * 2) + lift], [-1, 3 + Math.round(flick(1) * 2)], [1, 3 + Math.round(flick(2) * 2)]];
      for (const [dx, h] of hs) {
        for (let y = 0; y < h; y++) {
          const u = y / h;
          dot(g, x + dx, top - y, u < 0.3 ? tint.bright : u < 0.7 ? tint.mid : tint.dark, a * (dx === 0 ? 0.95 : 0.8) * (1 - u * 0.25));
        }
      }
      mote(g, tint, x, top - 5, now, k, 0, 9, 1300, a);
      mote(g, tint, x, top - 5, now, k, 1, 8, 1700, a * 0.8);
      break;
    }
    case 'wisp': {
      // A soft pulsing ball with a bright heart, and motes drifting up.
      const s = 0.5 + 0.5 * Math.sin(now / 480 + k) + pulse * 0.6;
      halo(g, tint.mid, x, top - 2, 4, a * (0.35 + 0.25 * s));
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) dot(g, x + dx, top - 2 + dy, tint.bright, a * (0.55 + 0.3 * s));
      dot(g, x, top - 2, '#ffffff', a * (0.7 + 0.3 * s));
      mote(g, tint, x, top - 4, now, k, 0, 9, 1900, a);
      mote(g, tint, x, top - 4, now, k, 1, 8, 2300, a * 0.85);
      mote(g, tint, x, top - 4, now, k, 2, 8, 2700, a * 0.7);
      break;
    }
    case 'grit': {
      // A faint glow and bits of dust lifting off the head.
      halo(g, tint.mid, x, top - 1, 3, a * (0.25 + 0.2 * pulse));
      dot(g, x, top - 1, tint.bright, a * (0.5 + 0.3 * Math.sin(now / 600 + k)) + a * pulse * 0.4);
      for (let i = 0; i < 4; i++) mote(g, tint, x, top - 1, now, k, i, 8, 2200, a * 0.9);
      break;
    }
    case 'swirl': {
      // A curl of air circling the head: pale dots on a tilted loop, the far side dimmer, a wisp trailing.
      halo(g, tint.mid, x, top - 3, 3, a * (0.2 + 0.2 * pulse));
      for (let i = 0; i < 9; i++) {
        const ang = now / 380 + i * 0.42 + k;
        const near = Math.cos(ang) > 0;
        dot(g, x + Math.sin(ang) * (5 - i * 0.3), top - 3 + Math.cos(ang) * 1.8 - i * 0.35, i < 3 ? tint.bright : tint.mid, a * (near ? 0.95 : 0.5) * (1 - i * 0.08));
      }
      break;
    }
  }
}

/** The period of Tremor Totem's pulse (the spell's own, `periodMs` 4000), and how long its slam lasts (ms). */
const QUAKE_MS = 4000;
const QUAKE_FOR = 900;

/** Where the slam is in its course, 0..1, or -1 between two pulses. */
const quakeAt = (now: number, k: number): number => {
  const q = ((((now + k * 997) % QUAKE_MS) + QUAKE_MS) % QUAKE_MS) / QUAKE_FOR;
  return q < 1 ? q : -1;
};

/** The totem's jolt at the slam (px): it jumps up two px and drops back in the first 0.2 of the slam, then settles. */
function quakeLift(now: number, k: number): number {
  const q = quakeAt(now, k);
  return q < 0 || q > 0.22 ? 0 : Math.round(Math.sin((q / 0.22) * Math.PI) * 2);
}

/**
 * Tremor Totem's quake: once every pulse the totem slams the ground, as a Ground Slam would, in about nine tenths of a second. The totem
 * jumps two px and lands; at the landing a flat shock ring runs out of its base to 34 px (two lines thick at first, the totem's colours),
 * eight cracks tear across the floor from it and stay a moment, the dust of the planting rises (the same puff), and a dozen
 * pebbles are thrown up in arcs. A burst, not a loop: nothing is drawn between two pulses, so a fight is not cluttered.
 */
function quake(g: Ctx2D, tint: TotemTint, x: number, feet: number, now: number, k: number, a: number): void {
  const q = quakeAt(now, k);
  if (q < 0) return;
  // The cracks: eight jagged runs out of the base, flat over the floor, growing over the first 0.35 and fading from 0.6.
  const grow = clamp01(q / 0.35), fade = 1 - clamp01((q - 0.6) / 0.4);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TAU + 0.3 + ((i * 7) % 3) * 0.12;
    const len = (9 + (i % 3) * 5) * grow;
    for (let d = 3; d < len; d++) {
      const wob = Math.sin(d * 1.7 + i * 2.1) * 1.1;
      const px = x + Math.cos(ang) * d * 1.5 + Math.sin(ang) * wob, py = feet + Math.sin(ang) * d * 0.5 + 1;
      dot(g, px, py + 1, '#140c06', a * fade);
      dot(g, px, py, tint.mid, a * fade);
      if (d % 2 === 0) dot(g, px, py - 1, tint.bright, a * fade * 0.8);
    }
  }
  // The shock ring on the floor: a thick ring that runs out fast and thins, brightest at the landing, then a second behind it.
  for (let ring = 0; ring < 2; ring++) {
    const u = clamp01((q - 0.05 - ring * 0.12) / 0.8);
    if (u <= 0) continue;
    const r = 4 + u * 30, ry = r * 0.3, al = a * (1 - u) * (ring ? 0.6 : 1);
    const n = Math.round(r * 2.2);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU;
      const px = x + Math.cos(ang) * r, py = feet + Math.sin(ang) * ry;
      dot(g, px, py, u < 0.45 ? '#fff0cc' : tint.bright, al);
      dot(g, px, py + 1, tint.mid, al * 0.9);
      if (u < 0.5) dot(g, px, py - 1, tint.bright, al * 0.8);
      if (u < 0.25) dot(g, px, py + 2, tint.dark, al * 0.8);
    }
  }
  // The dust of the slam: the planting's puff twice over, a flash of light on the floor at the landing and a wider puff behind it.
  if (q < 0.12) {
    g.globalAlpha = a * (1 - q / 0.12) * 0.7;
    g.fillStyle = '#fff0cc';
    g.fillRect(Math.round(x - 7), Math.round(feet - 1), 14, 2);
  }
  if (q < 0.75) {
    dust(g, tint, x, feet, q / 0.75, a);
    dust(g, tint, x - 3, feet + 1, Math.max(0, q / 0.75 - 0.15), a);
    dust(g, tint, x + 3, feet + 1, Math.max(0, q / 0.75 - 0.15), a);
  }
  // The pebbles: twelve thrown up in arcs from the landing and falling back, the far ones higher.
  if (q > 0.08) {
    const u = (q - 0.08) / 0.92;
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1, sp = 4 + (i % 4) * 3.5 + (i % 3);
      const px = x + side * (3 + sp * u * 1.6), py = feet - 1 - (10 + (i % 5) * 2.5) * (4 * u * (1 - u));
      if (u < 1) {
        dot(g, px, py, i % 3 ? tint.mid : tint.bright, a * (1 - u * u));
        if (i % 2) dot(g, px + 1, py, tint.dark, a * (1 - u * u));
        if (i % 4 === 0) dot(g, px, py + 1, tint.mid, a * (1 - u * u));
      }
      if (u < 0.5 && i % 3 === 0) dot(g, px, py + 1, tint.dark, a * 0.6);
    }
  }
}

/** The dust of the landing: streaks of the ground thrown out flat, a ring of the totem's colour, gone as it settles. */
function dust(g: Ctx2D, tint: TotemTint, x: number, feet: number, puff: number, a: number): void {
  if (puff < 0 || puff >= 1) return;
  const d = 2 + puff * 9;
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TAU + 0.4;
    const px = x + Math.cos(ang) * d;
    const py = feet + Math.sin(ang) * d * 0.36 - puff * 2;
    const al = a * (1 - puff) * 0.75;
    dot(g, px, py, i % 2 ? '#d6c8a8' : '#9a8a6c', al);
    if (puff < 0.5) dot(g, px + (Math.cos(ang) > 0 ? 1 : -1), py, '#9a8a6c', al * 0.7);
  }
  if (puff < 0.35) {
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * TAU;
      dot(g, x + Math.cos(ang) * (3 + puff * 18), feet + Math.sin(ang) * (1 + puff * 6), tint.bright, a * (1 - puff / 0.35) * 0.7);
    }
  }
}

/**
 * One planted totem at (x, p.feet) on screen, `alpha` of it showing (the road's fade, a gone totem's), at game time `time` and
 * real time `now`: its drop, its sheet's idle row and its effects. `pulse` 0..1: an action of its own lighting it now. Skipped
 * while its sheet loads (render/sheet.ts).
 */
export function drawPlanted(g: Ctx2D, p: Planted, x: number, alpha: number, now: number, time: number, pulse = 0): void {
  const spec: FoeSpec = { display: p.display };
  const box = foeBox(spec);
  if (!box) return;
  const age = time - p.born;
  const d = dropAt(age);
  if (!d.visible || alpha <= 0) return;
  const tint = totemTint(p.line, p.element);
  const a = alpha * clamp01(age / 70);
  // Its effects come in once it stands.
  const fx = alpha * clamp01((age - DROP_MS) / 220);
  const [rx, ry] = ringOf(box.w);
  const feet = p.feet;
  drawShadow(g, x, feet, Math.min(60, Math.max(10, box.w)), d.fell, a);
  if (fx > 0) aura(g, tint, x, feet, rx, ry, now, p.k, fx, pulse, true);
  const jolt = tint.quake && fx > 0 ? quakeLift(now, p.k) : 0;
  if (fx > 0 && tint.quake) quake(g, tint, x, feet, now, p.k, fx);
  g.globalAlpha = a;
  drawFoe(g, spec, 'idle', foeIdleFrame(spec, now, p.k), x, feet - d.lift - jolt, { right: true });
  g.globalAlpha = 1;
  if (fx > 0) {
    aura(g, tint, x, feet, rx, ry, now, p.k, fx, pulse, false);
    rune(g, tint, x, feet - Math.round(box.ay * 0.42), now, p.k, fx, pulse);
    crown(g, tint, x, feet - box.ay + 1, now, p.k, fx, pulse);
  }
  if (d.puff >= 0 && age - DROP_MS < PUFF_MS) dust(g, tint, x, feet, d.puff, alpha);
  g.globalAlpha = 1;
}
