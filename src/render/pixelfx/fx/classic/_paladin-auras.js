// The paladin's three auras, shared by paladin-aura (the Stand sequence, a one-shot) and paladin-aura-loop (the Hold sequence):
// Devotion Aura (devotionaura_base.m2), Retribution Aura (retributionaurared_base.m2) and Sanctity Aura (resistanceaura_base.m2),
// read from the classic client's own models. They are meshes only (no particles): flat quads lying on the ground and scaled by
// their bones, each layer fading in and out by the model's own texture weights.
//   - Rune rings: a quad bearing one quarter of a rune, turned four times round the caster to make a pinwheel. Devotion has two
//     (the big one swells x1.62 over 0.8 s, the small one holds its size), Retribution three, Sanctity three (a gear that swells, a
//     quick thick arc, a bigger arc).
//   - Four arrows set north, west, south and east of the caster 0.9 yd out, heads pointing away, carved with runes (Retribution
//     has two sets of them, one after the other).
//   - A soft coloured glow on the ground under the whole thing.
// Whole model x0.794 (its root bone) except the glow. The client's tint colours multiply the textures: Devotion blue, Retribution
// red and orange and amber, Sanctity the textures' own peach and orange with a red glow.
// The pictures are the client's textures (aurarune10, aurarunearrow1, aurarune11, aurarune11b) sampled down to a grid of ten
// levels (the texts below), drawn on the floor tilted to the game's view.
import { clamp, hex, mix, smooth, WHITE } from "../../core/index.js";

/** The textures: a digit of intensity 0 to 9 per cell (the brightest channel times the alpha). */
const RUNE = [
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
  "00000011110000000000000011110000",
  "00000145542210000000001145771000",
  "00000159997532110000123799981000",
  "00000159999997543312579999951000",
  "00000049999999997457999986330000",
  "00000039999979999999997421000000",
  "00000036999966569999852200000000",
  "00000015995797221354210000000000",
  "00000013996379620000000000000000",
  "00000001997326972100110000000000",
  "00000001699312797235886310000000",
  "00000000499511279999999962000000",
  "00000000299710239997335596100000",
  "00000000189920039897111149210000",
  "00000000169930159779510149610000",
  "00000000499930189315941028810000",
  "00000001599710189311481028810000",
  "00000012999510169510111149610000",
  "00000015996500149621001259210000",
  "00000037995100017965335596100000",
  "00000039992100004799999962000000",
  "00000049951000001247885310000000",
  "00000048741000000011110000000000",
  "00000011100000000000000000000000",
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
  "00000000000000000000000000000000",
];
const ARROW = [
  "000000000000000000000000000000000000000000000000",
  "000000000000000000000000000000000000000000000000",
  "000000000001441000000000000000000000000000000000",
  "000000000126994000000000000000000000000000000000",
  "000000001259998210000000000000000000000000000000",
  "000000013899469620000000000000000000000000000000",
  "000000139992129962111111111222222222112222222100",
  "000001399720015998877777777777777777777777777510",
  "000015995112111799999999999999999999999999999710",
  "000359941379961145876666887555587689666876778200",
  "002699311842374127984784986333377479643896888100",
  "018993004810028112376444746679249777882689747200",
  "019983005810028101876457673344126345682778968200",
  "013996112821246112888556442393124477642867964100",
  "000479821478762256888777766787667888777887876300",
  "000028994112211799999999999999999999999999999710",
  "000013898210015998777777888778877777777777777410",
  "000000369940039941111111111111111111111000000000",
  "000000016994389410000000000000000000000000000000",
  "000000012699896100000000000000000000000000000000",
  "000000000259982000000000000000000000000000000000",
  "000000000014620000000000000000000000000000000000",
  "000000000001110000000000000000000000000000000000",
  "000000000000000000000000000000000000000000000000",
];
const GEAR = [
  "00000000000000000000000000000000",
  "00000000000000000000000000000011",
  "00000000000110000000011241112695",
  "00000011245554311000148951259952",
  "00001148998789983111698454597442",
  "00001598433533489522597994974310",
  "00025952223822235953499758933100",
  "00139621003925213694489689731000",
  "00269310002826001397699999521000",
  "00296311113963001489999959320000",
  "00295656653992113799977939310000",
  "00294777798799239999545949421000",
  "00294333569996499969422889731000",
  "00295378653955998469311399942100",
  "00187441002559942369211299894320",
  "00159421002399511296200138389542",
  "00029743224997212593100029326994",
  "00014964457994224942000015711343",
  "00001598669965479521000001610111",
  "00001159999999994210000001110000",
  "00001134799876421000000011100000",
  "00176465998433211000000224910000",
  "00799999996422221110001763210000",
  "02969957997778763221001393570000",
  "03459549952127977885002969921000",
  "00253599998659932211016498834100",
  "00138986433599621110012798769300",
  "00289533222236941000013858653100",
  "00695321000123792100003226862000",
  "01953200000002496100000011530000",
  "04933100000001269200000000000000",
  "03411000000000125100000000000000",
];
const ARC = [
  "00000000000000000000000000000000",
  "00000000000000000000000000000232",
  "00000000000000000000000000138864",
  "00000000000000000000000001589996",
  "00000000000000000000012347999996",
  "00000000000000000001346689999983",
  "00000000000000000235679999999993",
  "00000000000000013467999999999961",
  "00000000000000246799999999999820",
  "00000000000013578999999999999700",
  "00000000000135899999999999998610",
  "00000000001358999999999999999620",
  "00000000013599999999887899999852",
  "00000000025899999988667899999984",
  "00000000248999999754446799999995",
  "00000001369999998632235566889996",
  "00000002589999996410023344556785",
  "00000014699999985200000111123453",
  "00000025999999853100000000000122",
  "00000036999999641000000000000000",
  "00000157999987531000000000000000",
  "00000369999987532000000000000000",
  "00000589999987543100000000000000",
  "00002689999988653100000000000000",
  "00004899999999964100000000000000",
  "00006999999999964100000000000000",
  "00039999999999985100000000000000",
  "00289999999999985200000000000000",
  "00899999998999996300000000000000",
  "02899999876689997410000000000000",
  "04699886211258998520000000000000",
  "03366331000024565310000000000000",
];

const GRIDS = { RUNE, ARROW, GEAR, ARC };
for (const k of Object.keys(GRIDS)) GRIDS[k] = { w: GRIDS[k][0].length, h: GRIDS[k].length, d: GRIDS[k].map((r) => Array.from(r, (c) => +c / 9)) };

const smoothstep = (a, b, x) => smooth(a, b, x);

/** A grid sampled at (u, v) in 0..1 (bilinear). */
function sample(g, u, v) {
  const x = clamp(u, 0, 1) * (g.w - 1), y = clamp(v, 0, 1) * (g.h - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(g.w - 1, x0 + 1), y1 = Math.min(g.h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  return (g.d[y0][x0] * (1 - fx) + g.d[y0][x1] * fx) * (1 - fy) + (g.d[y1][x0] * (1 - fx) + g.d[y1][x1] * fx) * fy;
}

/** The model's own keys: [[seconds, value], ...] read linearly, held before the first and after the last. */
function at(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++)
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      return t1 > t0 ? a + ((b - a) * (t - t0)) / (t1 - t0) : b;
    }
  return keys[keys.length - 1][1];
}

// ---- the layers. type: rune (four quarter tiles round the middle), arrows (four, north west south east), glow.
// q: the rune quad's side in yards; ws, wh: the texture's weight over the Stand and over the Hold; ss, sh: the bone's scale over
// each (1 when absent). Colour: a tint the client multiplies the texture by, or a ramp of its own.
const A_STAND = [[0, 0], [0.5, 0], [0.9, 1], [1.434, 0]], A_HOLD = [[0, 0], [8.3, 0], [8.6, 1], [8.9, 1], [9.233, 0]];
const BIG_S = [[0, 1], [0.8, 1.62], [1.434, 1.62]], BIG_H = [[0, 1.266], [7.8, 1], [8.6, 1.62], [9.233, 1.62]];
const SMALL_S = [[0, 0], [0.1, 0.8], [0.634, 0.8], [1.034, 0], [1.434, 0]], SMALL_H = [[0, 0], [7.8, 0], [7.9, 0.8], [8.433, 0.8], [8.833, 0], [9.233, 0]];
const GLOW_S = [[0, 0], [0.1, 0.4], [1.034, 0.4], [1.434, 0]], GLOW_H = [[0, 0], [7.8, 0], [7.9, 0.4], [8.833, 0.4], [9.233, 0]];
const BIG_W_S = [[0, 0], [0.8, 1], [1.134, 1], [1.434, 0]], BIG_W_H = [[0, 0], [7.8, 0], [8.6, 1], [8.9, 1], [9.233, 0]];
const SANCT = ["#3a0e06", "#8a2a0c", "#d8561a", "#ff8630", "#ffc080"];

export const AURAS = {
  devotion: {
    name: "Devotion Aura",
    layers: [
      { type: "glow", tint: "#1d48ff", ws: [[0, 0], [0.1, 0.4], [1.034, 0.4], [1.434, 0]], wh: [[0, 0], [7.8, 0], [7.9, 0.75], [8.833, 0.75], [9.233, 0]] },
      { type: "rune", grid: "RUNE", q: 0.77, tint: "#73a4ff", ws: SMALL_S, wh: SMALL_H },
      { type: "rune", grid: "RUNE", q: 0.83, tint: "#70b2fb", ws: BIG_W_S, wh: BIG_W_H, ss: BIG_S, sh: BIG_H },
      { type: "arrows", tint: "#4242e1", ws: A_STAND, wh: A_HOLD },
    ],
  },
  retribution: {
    name: "Retribution Aura",
    layers: [
      { type: "glow", tint: "#ff3a0c", ws: GLOW_S, wh: GLOW_H },
      { type: "rune", grid: "RUNE", q: 0.83, tint: "#ff0000", ws: SMALL_S, wh: SMALL_H },
      { type: "rune", grid: "RUNE", q: 0.83, tint: "#ffa200", ws: [[0, 0], [0.4, 0.8], [0.834, 0.8], [1.234, 0], [1.434, 0]], wh: [[0, 0], [7.8, 0], [8.2, 0.8], [8.633, 0.8], [9.033, 0], [9.233, 0]], ss: [[0, 1], [0.4, 1.31], [1.434, 1.31]], sh: [[0, 1], [7.8, 1], [8.2, 1.31], [9.233, 1.31]] },
      { type: "rune", grid: "RUNE", q: 0.83, tint: "#fc5d0c", ws: [[0, 0], [0.8, 1], [1.034, 1], [1.434, 0]], wh: [[0, 0], [7.8, 0], [8.6, 1], [8.833, 1], [9.233, 0]], ss: BIG_S, sh: BIG_H },
      { type: "arrows", tint: "#d20000", ws: A_STAND, wh: A_HOLD },
      { type: "arrows", tint: "#fd5300", ws: [[0, 0], [0.5, 0], [0.9, 1], [1.3, 0], [1.434, 0]], wh: [[0, 0], [8.3, 0], [8.7, 1], [9.1, 0], [9.233, 0]] },
    ],
  },
  sanctity: {
    name: "Sanctity Aura",
    layers: [
      { type: "glow", tint: "#a01008", ws: [[0, 0], [0.167, 0.35], [1.033, 0.35], [1.433, 0]], wh: [[0, 0], [7.6, 0], [7.967, 0.35], [8.833, 0.35], [9.233, 0]] },
      { type: "rune", grid: "ARC", q: 0.6, ramp: SANCT, ws: [[0, 0], [0.3, 0.4], [0.733, 0.4], [1.133, 0], [1.433, 0]], wh: [[0, 0], [7.7, 0], [8.1, 0.4], [8.533, 0.4], [8.933, 0], [9.233, 0]], ss: [[0, 1.795]], sh: [[0, 1], [7.7, 0.513], [8.667, 1.795], [9.233, 1]] },
      { type: "rune", grid: "ARC", q: 0.78, ramp: SANCT, ws: [[0, 0], [0.367, 0.5], [0.767, 0], [1.433, 0]], wh: [[0, 0], [7.533, 0], [7.633, 0.5], [8.167, 0.5], [8.567, 0], [9.233, 0]], ss: [[0, 1.05]], sh: [[0, 1], [7.5, 0.368], [8.967, 1.05], [9.233, 1]] },
      { type: "rune", grid: "GEAR", q: 0.78, ramp: ["#4a1a0c", "#9a3a14", "#e07030", "#ffa860", "#ffe0c0"], ws: [[0, 0], [0.8, 0.5], [1.033, 0.4], [1.433, 0]], wh: [[0, 0], [7.8, 0], [8.6, 0.5], [8.833, 0.4], [9.233, 0]], ss: BIG_S, sh: BIG_H },
    ],
  },
};
/** The Stand plays 1.434 s, the Hold 9.233 s. */
export const STAND_S = 1.434, HOLD_S = 9.233;

/** The steps of a layer, dark to bright, from its tint (the client multiplies the texture by it) or its own ramp. */
function rampOf(L) {
  if (L.ramp) return L.ramp.map(hex);
  const T = hex(L.tint), K = hex("#000000");
  return [mix(K, T, 0.3), mix(K, T, 0.55), mix(K, T, 0.8), T, mix(T, WHITE, 0.5)];
}

/** A step of a caller's ramp (dark to bright), five of them out of its colours. */
function userRamp(ramp) {
  const at5 = (u) => {
    const c = ramp[Math.min(ramp.length - 1, Math.round(u * (ramp.length - 1)))];
    return typeof c === "string" ? hex(c) : c;
  };
  return [at5(0.25), at5(0.45), at5(0.65), at5(0.85), at5(1)];
}

/** One quarter of a rune tile, turned four ways round the middle, at the normalized point (nx, nz) (-1..1) of the whole tile: 0..1. */
function runeAt(g, nx, nz) {
  // turn the point into the quarter x <= 0, z >= 0 the texture lies in: (x, z) -> (z, -x) undoes a turn of -90 degrees
  let x = nx, z = nz;
  for (let k = 0; k < 4; k++) {
    if (x <= 0 && z >= 0) return sample(g, 1 - z, 1 + x);
    [x, z] = [z, -x];
  }
  return 0;
}

const ARROW_HALF = 0.34, ARROW_FROM = 0.33, ARROW_TO = 1.48;
/** The four arrows' picture at a point (yards, on the floor of the aura, before its x0.794): 0..1, heads out. */
function arrowsAt(g, x, z) {
  for (let k = 0; k < 4; k++) {
    if (Math.abs(x) <= ARROW_HALF && z >= ARROW_FROM && z <= ARROW_TO) return sample(g, (ARROW_TO - z) / (ARROW_TO - ARROW_FROM), (x + ARROW_HALF) / (2 * ARROW_HALF));
    [x, z] = [z, -x];
  }
  return 0;
}

/** The layers in the order they are laid down: the glow, the rune rings from the widest to the narrowest (so the small ones stay readable on top), the arrows. */
function ordered(A, hold, t) {
  const size = (L) => (L.type === "rune" ? L.q * (L.ss ? at(hold ? L.sh : L.ss, t) : 1) : L.type === "glow" ? 99 : -1);
  return [...A.layers].sort((a, b) => (a.type === "arrows") - (b.type === "arrows") || size(b) - size(a));
}

/**
 * Draw an aura of `kind` (devotion, retribution, sanctity) at time t of a sequence (stand, hold) on the floor round (0, 0).
 * o: size (the scene's scale: 1 = the client's 12 px a yard), tilt (the floor's squash), light, palette (null: the client's colours;
 * a ramp: every layer in it), K (an alpha, 1).
 */
export function drawAura(p, kind, seq, t, o) {
  const A = AURAS[kind], S = 12 * o.size, sy = o.tilt, G = 0.794, hold = seq === "hold";
  const user = o.palette && o.palette.length ? userRamp(o.palette) : null;
  const light = o.light ?? 1;
  for (const L of ordered(A, hold, t)) {
    const w = at(hold ? L.wh : L.ws, t) * (o.K ?? 1);
    if (w < 0.01) continue;
    const R = user ?? rampOf(L);
    const s = L.ss ? at(hold ? L.sh : L.ss, t) : 1;
    if (L.type === "glow") {
      const E = 1.44 * S;
      p.each(-E, -E * sy, E, E * sy, (lx, ly) => {
        const d = Math.hypot(lx / E, ly / (E * sy));
        if (d >= 1) return;
        const f = (1 - d) * (1 - d) * (0.6 + 0.4 * (1 - d));
        p.blend(lx, ly, R[1], f * w * 0.55);
        p.light(lx, ly, R[3], f * w * 0.35 * light);
      });
      continue;
    }
    const rune = L.type === "rune", E = rune ? L.q * G * s * S : 0, B = rune ? E : ARROW_TO * G * S;
    const g = rune ? GRIDS[L.grid] : GRIDS.ARROW;
    p.each(-B, -B * sy, B, B * sy, (lx, ly) => {
      let i;
      if (rune) {
        // the mean of a 2 x 2 block of the pixel's footprint, so a thin line is kept and not lost between two cells
        const nx = lx / E, nz = ly / (E * sy), dx = 0.25 / E, dz = 0.25 / (E * sy);
        if (Math.abs(nx) > 1.02 || Math.abs(nz) > 1.02) return;
        const a = runeAt(g, nx - dx, nz - dz), b = runeAt(g, nx + dx, nz - dz), c = runeAt(g, nx - dx, nz + dz), d = runeAt(g, nx + dx, nz + dz);
        i = Math.max((a + b + c + d) / 4, Math.max(a, b, c, d) * 0.7);
      } else {
        const X = lx / (S * G), Z = ly / (S * G * sy), e = 0.04;
        const a = arrowsAt(g, X - e, Z - e), b = arrowsAt(g, X + e, Z - e), c = arrowsAt(g, X - e, Z + e), d = arrowsAt(g, X + e, Z + e);
        i = Math.max((a + b + c + d) / 4, Math.max(a, b, c, d) * 0.7);
      }
      i = Math.min(1, i * 1.25);
      // Sanctity's gear and arcs fill their square: fade the corners so no square edge shows
      if (L.grid === "GEAR" || L.grid === "ARC") i *= 1 - smoothstep(1.0, 1.3, Math.hypot(lx / E, ly / (E * sy)));
      if (i < 0.12) return;
      p.blend(lx, ly, R[Math.min(4, Math.floor(i * 5))], Math.min(1, 0.2 + i * 1.1) * Math.min(1, w * 1.15));
      if (i > 0.5) p.light(lx, ly, R[3], (i - 0.4) * w * 0.2 * light);
    });
  }
}
