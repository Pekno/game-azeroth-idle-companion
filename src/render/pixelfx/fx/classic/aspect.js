import { clamp, lerp, hex, mix, WHITE } from "../../core/index.js";

// The hunter's three aspects, read from the classic client's own impact models on the caster's head
// (spells/aspecthawk_impact_head.m2, aspectmonkey_impact_head.m2, aspectcheetah_impact_head.m2: one structure, three pictures): no
// particles, two flat squares 0.7 yd wide a yard over the head, each the animal's head in a white outline on black (aspect_hawk,
// aspect_monkey, aspect_cheetah), both additive and both tinted, over 0.67 s: the first (hawk #df3400, monkey #000080, cheetah #559008)
// swells to 3.6 x in 0.17 s and shrinks back to 0.6 x by the end; the second (hawk #ffc900, monkey #9000ff, cheetah #c8da00) swells to
// 1.8 x in 0.17 s and on to 2.7 x; each one fades in to half its strength at 0.17 s (0.5 yd later, 0.67 s, for the first, the second
// at 0.5 s). So the animal's head bursts out of the caster's head as a faint big glow in the first colour while a smaller one in the
// second keeps growing, and both fade.
// The three pictures are the textures' own, boxed down to 48 x 48 and kept as rows of hex digits (0 black, f white).
// On purpose: the light is stronger than the client's half (`k`, 1.6) so the thin outlines read at this size; `size` scales the
// squares (1: the client's, a 30 px head at the swell's peak on a 28 px body).

const D = 0.7;
const N = 48;
/** The squares' width (yards) at 12 px a yard. */
const SIDE = 0.698 * 12;

const RAW = {
/*MASKS*/
  hawk: [
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000036aaaaaa630000000000000000",
    "00000000000000000003aabaccdddcaaaaa0000000000000",
    "000000000000000003accdedccaaabddddca000000000000",
    "0000000000000001abcfdabaaa6339aaabedb60000000000",
    "00000000000005abcedca6000000000026bdeb6000000000",
    "0000000000006bcecba9000000000000059bbeb600000000",
    "00000000016abecba600001100004aabaa998bdcba000000",
    "000000008aaddba100009aaaaaaabcdedcb926cfeca60000",
    "0000006aaddba6000009bcddddddeeffdca6aadfffdb6000",
    "00aa99addaa9000000269aaacdebbedcaaaadcdffffeb000",
    "0accbbcaaaa820000009bbacbefccda609bbacefffffca00",
    "06acbabcccda8000000399bcdcddca5aaaaacfffffffeb40",
    "006a989aaca800000000329aaacaaaacdcccfffffffffda0",
    "00009aaccaa900000000000688a9bcbaaaacfffffffffeb0",
    "008abdcaaacb90000000000039bb9a985049cefffffffeb0",
    "08accabcbbb90000000000006adcb9aaaaaa9bcccceffeb0",
    "028aa79abb9246000000000006aa9accccccaaacccbdfeb0",
    "002365acb988a860000000000008abaaaaaaca8aaa9beca0",
    "00003aca98aaca400000000000008960008aa4000008ba00",
    "0003ada8988aa8000000000000000000009b900000008000",
    "00003a6678a980000000000000000000008a800000000000",
    "0000000078a8006a4000000000000000008a800000000000",
    "000000079a87aaaca40000000000000000aca20000000000",
    "0000006a98aaccdda030000000000000009ba70000000000",
    "000006adaacbaada2aa3000000000000006aca0000000000",
    "0000036a78a98adaacda000300000000000ada0000000000",
    "000000332000adaaceb9003a30000000000acb9000000000",
    "000000000009bcacbbda03aca00009a000a6ab9000000000",
    "00000000009bcbda9ada6bdca0009bca0acaaca000000000",
    "0000000006adbba86bebbebaa700acecabedbcb900000000",
    "00000000026a99006adadb9aca03adbebadabbda00000000",
    "00000000002100006adcca0ada0acbaddbeb9beb20000000",
    "00000000000000009beda00aca9bca3beeeb59b650000000",
    "0000000000000000acda0006abada208cffc506500000000",
    "00000000000000009ba00006acda8000acfc600000000000",
    "000000000000000009000003beca00000ac9600000000000",
    "0000000000000000000000009ba000000096000000000000",
    "000000000000000000000000090000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
  ],
  monkey: [
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "0000000000000000000682000023c0000000000000000000",
    "00000000000000000004fd3000cf90000000000000000000",
    "000000000000000000009f9004fd00000000000000000000",
    "000000000000000000003fc008f500000000000000000000",
    "000000000000000004631ffccdf225500000000000000000",
    "00000000000000009fffdffffffdfffd1000000000000000",
    "000000000000000040cffffffffffc031000000000000000",
    "0000000000000000004ffffffffff8000000000000000000",
    "00000000000000006dfffffffffffffa1000000000000000",
    "000000000000000cffffffffffffffffd000000000000000",
    "000000000000000affffffffffffffffc000000000000000",
    "000000000000003dffffffffffffffffd500000000000000",
    "00000000001002dfffdffffffffffdffff50010000000000",
    "000000005cddadff8224affffffd5224dfdacfc800000000",
    "00000002dfffffd3000006ffff9000002dfffdfd60000000",
    "00000009fc0aff5009a2008ffc0008a302dff08fd0000000",
    "0000000d901dfa00affd500ad304affd305ff406f4000000",
    "0000001f408ff22dfffffa20008fffdfd30cfd00f5000000",
    "0000001f40dfa08fa008df9004fdc206fd06ff20f5000000",
    "0000000d80ff50cf2120affcadfd2110cf23ff55f3000000",
    "00000005ffff30df26d06ffffffa09a0ad32ffffa0000000",
    "000000009fff80cf98f2cffffffd4cc4ff24fffd00000000",
    "00000000afffa09ffdfdffffffffdffdff06fffd20000000",
    "0000008dfc4100afffff50affd22dffffd1012aff9100000",
    "000009ff400039ffffff004ff9009fffffc50002cfc00000",
    "00004fc315acdfffffff205ffa00afffffffcc611af90000",
    "0002dc04dfffffffffffdaffffccfffffffffffd90af5000",
    "0008f50dfffffffffffffffffffffffffffffffff30fa000",
    "000cf25ffffccffffffffffffffffffffffdadfff80cd000",
    "000cf25ffff5008cfffdcca549cccfffc9202dfff80cd000",
    "0008f42ffffd910012000000000000220008dffff60fa000",
    "0002d80cfffffc82000000000000000028affffff25f5000",
    "00005f89ffffffffc64100000000036affffffffd8fa0000",
    "00000affffffffffffffa46aa849dfffffffffffffd10000",
    "0000018dfffffffffffffffffffffffffffffffffa100000",
    "000000018dffffffffffffffffffffffffffffd930000000",
    "00000000002cffffffffffffffffffffffffd50000000000",
    "00000000000046adffffffffffffffffdc84000000000000",
    "000000000000000022556999999655220000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
  ],
  cheetah: [
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000131000000000001000000000000000000011000000",
    "000005656200002353333230034445553200000566520000",
    "000059bab6523666a6555465568889aa6665046abca62000",
    "000599656aa76bc85335985aa56965559cc978b8668b6200",
    "00369503258db6647647bb69959bb647567deb640046a500",
    "00485677755ab627db7dcc7556c8f87e9559b65365159500",
    "005a6bedd975646bea7ad8c66b7bd78dd75a6598ca559500",
    "00057effffd95206bde9dfe76cef9ded73555afffd715000",
    "00037efffff9500067eb7ef87dfa7d973655affffe700000",
    "00005afffea5063026b9a7d77d9a6b846b956cffea500000",
    "000048ffd7636b630267d7e76caea6459b9559ffe7650000",
    "000036ce8ac6cea5046475a5595756505673058efec95000",
    "000048fd7cb6696748b8448448436b956ae7336bffeb6000",
    "00048cfe766756cd7595304004005a56bea67778ffd95000",
    "00059effa57ea567205305655630050167abeeb8fffc6000",
    "000257de72475567668659c9ab635a8777ba7a66ce863000",
    "00006bfb64788abebcc6159efa506cfddedbaa759fd95000",
    "00059efb65aea57eddb6305a95006bcee7a6cf838ffe7300",
    "0035adfba57c658bc98a500550016c7cca57d9518ffa7400",
    "0016befb6146b959bceb600000027edca56a75037efd7200",
    "0159cdfd70016aa667dd700000047e7666c84105afe76300",
    "01157dff9500059b957d70000005ac66ba641117dfe84000",
    "001248ffd71000569a7e70566605ab8b6520116bfdba5200",
    "000027dffc72011158ad759ccb65acc6211005affb652000",
    "000048ffffd720105adb605ac6337ed711115aeffe700000",
    "000037deebcc61006bc6001563005ae7011479afed740000",
    "0000037bf86610007d730001200027e7300146bfc7400000",
    "0000015af95000546c603565056236ca552115afd7300000",
    "0000136be7760597aa536ab96ab6636c6a52159e98400000",
    "00000137eeeb606cb636beeebfdc846cb62048cfd7000000",
    "0000025aa9bc7427e724877ebd7a557da500148995200000",
    "0000002555664006b64546cfde95857d7200014552000000",
    "00000000000000059974459ebd76436c6000000000000000",
    "00000000000000036a5474578753355a5000000000000000",
    "000000000000000036574258c65343350000000000000000",
    "00000000000000000334559bac8553200000000000000000",
    "000000000000000000159976568974000000000000000000",
    "000000000000000000015540014540000000000000000000",
    "000000000000000000001110000000000000000000000000",
    "000000000000000000000100000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
    "000000000000000000000000000000000000000000000000",
  ],
  /*END*/
};
const MASKS = {};
for (const k of Object.keys(RAW)) MASKS[k] = RAW[k].map((r) => Array.from(r, (c) => parseInt(c, 16) / 15));

/** The two squares' tints, per animal: [the big one that swells and shrinks, the one that keeps growing]. */
export const TINTS = {
  hawk: ["#df3400", "#ffc900"],
  monkey: ["#000080", "#9000ff"],
  cheetah: ["#559008", "#c8da00"],
};

export const meta = {
  name: "Aspect",
  desc: "An aspect taken: the animal's head (a hawk's, a monkey's, a cheetah's) bursts out over the caster's head in two tints, swelling and fading in two thirds of a second.",
  tags: ["classic", "hunter", "aspect", "head", "buff", "character", "one-shot"],
  size: [72, 80],
  origin: [36, 64],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // animal: hawk, monkey or cheetah; h: the body's height (px); size and k: the swell's share of the client's and the light's strength
  options: { animal: "hawk", h: 28, size: 1, k: 1.6, seed: 1 },
};

/** The squares' scales over the sequence: the client's bones (1 at the start, 3.56 at 0.167 s, 0.576 at 0.667 s; 1, 1.78, 2.74). */
export const scaleOf = (layer, t) => {
  if (layer === 0) return t < 0.167 ? lerp(1, 3.56, t / 0.167) : lerp(3.56, 0.576, clamp((t - 0.167) / 0.5));
  return t < 0.167 ? lerp(1, 1.78, t / 0.167) : lerp(1.78, 2.74, clamp((t - 0.167) / 0.5));
};

/** The squares' weights: 0 to a half at 0.167 s, then to 0 at 0.667 s for the first, at 0.5 s for the second. */
export const weightOf = (layer, t) => (t < 0.167 ? 0.5 * (t / 0.167) : 0.5 * (1 - clamp((t - 0.167) / (layer === 0 ? 0.5 : 0.333))));

/** The mask at (u, v) in 0..1, bilinear. */
function sample(m, u, v) {
  const x = u * N - 0.5, y = v * N - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : m[j][i]);
  return lerp(lerp(at(x0, y0), at(x0 + 1, y0), fx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
}

export function draw(p, t, o) {
  const m = MASKS[o.animal] ?? MASKS.hawk, tints = TINTS[o.animal] ?? TINTS.hawk;
  const cy = -(o.h * 0.8 + 12);
  for (let layer = 1; layer >= 0; layer--) {
    const w = weightOf(layer, t) * o.k;
    if (w <= 0.01) continue;
    const half = (SIDE * scaleOf(layer, t) * o.size) / 2, c = hex(tints[layer]);
    p.shade(-half, cy - half, half, cy + half, (x, y, out) => {
      const v = sample(m, (x + half) / (2 * half), (y - cy + half) / (2 * half));
      if (v < 0.05) return;
      out.l = c;
      out.k = clamp(v * w);
    });
  }
}
