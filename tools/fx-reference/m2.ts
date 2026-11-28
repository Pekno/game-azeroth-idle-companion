import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/*
 * What a client spell model (.m2, chunked MD21, version 264+) animates that its glTF export drops: the particle emitters, the
 * ribbons (trails), the mesh colours and texture weights, the sequences, and the bones the emitters ride (with their ancestors'
 * motion: Cone of Cold's snow spins because its PARENT bone does). Layouts from wowdev.wiki's M2 page (the Cataclysm+
 * M2Particle, 0x1EC bytes; the Wrath+ M2Ribbon, 0xB0; M2CompBone, 88), header offsets as wow.export 0.2.19's M2Loader reads them.
 */

export type Vec = number[];
/** Keys [ms, value] of one sequence, or per sequence by name, or a single value when it never changes. */
export type Track<T> = T | Array<[number, T]> | { step: true; keys: Array<[number, T]> | Record<string, Array<[number, T]> | string> } | Record<string, Array<[number, T]> | string> | null;
/** Keys [fraction of a particle's life, value], or a single value. */
export type Life<T> = T | Array<[number, T]> | null;

export interface Bone {
  index: number;
  parent: number;
  pivot: Vec;
  translation?: Track<Vec>;
  rotation?: Track<Vec>;
  scale?: Track<Vec>;
  /** The ancestors that move (an emitter rides their motion too). */
  parents?: Bone[];
  missing?: true;
}

export interface Particle {
  id: number;
  flags: string;
  flagNames: string[];
  bone: Bone;
  position: Vec;
  textures: string[];
  blend: string | number;
  emitter: string | number;
  model?: string;
  recursion?: string;
  /** The flipbook's rows and columns. */
  cells: [number, number];
  tileRotation: number;
  speed: Track<number>;
  speedVary: Track<number>;
  verticalRange: Track<number>;
  horizontalRange: Track<number>;
  gravity: Track<number>;
  lifespan: Track<number>;
  lifespanVary: number;
  rate: Track<number>;
  rateVary: number;
  areaLength: Track<number>;
  areaWidth: Track<number>;
  zSource: Track<number>;
  /** 0..255 per channel, over a particle's life. */
  color: Life<Vec>;
  alpha: Life<number>;
  /** In world units (yards), over a particle's life. */
  scale: Life<Vec>;
  scaleVary: Vec;
  headCells: Life<number>;
  tailCells: Life<number>;
  tailLength: number;
  twinkleSpeed: number;
  twinklePercent: number;
  twinkleScale: Vec;
  burst: number;
  drag: number;
  spin: { base: number; baseVary: number; speed: number; speedVary: number };
  wind: { vector: Vec; time: number };
  follow: number[];
  enabled: Track<number>;
  /** Absurd values: a misread layout. */
  suspect?: string[];
}

export interface Ribbon {
  bone: Bone;
  position: Vec;
  textures: string[];
  materials: Array<{ flags: number; blend: string | number } | undefined>;
  /** 0..255 per channel. */
  color: Track<Vec>;
  alpha: Track<number>;
  heightAbove: Track<number>;
  heightBelow: Track<number>;
  edgesPerSecond: number;
  edgeLifetime: number;
  gravity: number;
  cells: [number, number];
  visible: Track<number>;
}

export interface Sequence {
  id: number;
  name: string;
  variation: number;
  ms: number;
  flags: number;
  next: number;
  /** Its keys are in the .m2 (else in an external .anim, which this reader doesn't open). */
  inFile: boolean;
}

export interface M2Fx {
  file: string;
  version: number;
  flags: string;
  sequences: Sequence[];
  textures: Array<{ i: number; type: number; file: string }>;
  materials: Array<{ flags: number; blend: string | number }>;
  colors: Array<{ color: Track<Vec>; alpha: Track<number> }>;
  textureWeights: Array<Track<number>>;
  /** Every bone that moves, with its ancestors (the meshes ride them: Frostbolt's shard spins on bone 3). */
  bones: Bone[];
  ribbons: Ribbon[];
  particles: Particle[];
}

const BLEND = ['opaque', 'alpha key', 'alpha', 'no-alpha add', 'additive', 'mod', 'mod 2x', 'blend add'];
const EMITTER: Record<number, string> = { 1: 'plane', 2: 'sphere', 3: 'spline', 4: 'bone' };
/** The animation ids a spell model's sequences use (AnimationData). */
const ANIM: Record<number, string> = { 0: 'Stand', 1: 'Death', 2: 'Spell', 4: 'Walk', 5: 'Run', 26: 'Attack1H', 158: 'Hold', 159: 'Decay', 160: 'Birth' };
/** The particle flags, wowdev's names; the meaning of a few is still guessed there. */
const PFLAGS: Record<number, string> = {
  0x1: 'lit', 0x8: 'world-up', 0x10: 'no-trail', 0x20: 'unlit', 0x40: 'burst-multiplier', 0x80: 'model-space',
  0x200: 'random-spawn', 0x400: 'pinned', 0x1000: 'xy-quad', 0x2000: 'clamp-ground', 0x10000: 'random-texture',
  0x20000: 'outward', 0x40000: 'inward', 0x80000: 'scale-vary-xy', 0x200000: 'random-flipbook-start',
  0x400000: 'not-throttled', 0x800000: 'compressed-gravity', 0x1000000: 'bone-generator', 0x10000000: 'multi-texture',
};

/** wow.export's cached listfile (4-byte header, then uint32 BE id + cstring): id → client path. */
export function readListfile(dir: string): Map<number, string> {
  const names = new Map<number, string>();
  for (const kind of ['models', 'textures']) {
    const path = join(dir, `listfile-pf-${kind}.dat`);
    if (!existsSync(path)) continue;
    const b = readFileSync(path);
    let p = 4;
    while (p < b.length - 4) {
      const id = b.readUInt32BE(p);
      p += 4;
      const e = b.indexOf(0, p);
      names.set(id, b.toString('utf8', p, e));
      p = e + 1;
    }
  }
  return names;
}

/** The chunks of a chunked M2: the MD20 body (MD21) and the textures' fileDataIDs (TXID). */
function chunks(all: Buffer): { md: Buffer; txid: number[] } {
  let md: Buffer | null = null;
  let txid: number[] = [];
  for (let p = 0; p + 8 <= all.length; ) {
    const tag = all.toString('latin1', p, p + 4);
    const size = all.readUInt32LE(p + 4);
    if (tag === 'MD21') md = all.subarray(p + 8, p + 8 + size);
    if (tag === 'TXID') txid = Array.from({ length: size / 4 }, (_, i) => all.readUInt32LE(p + 8 + i * 4));
    p += 8 + size;
  }
  if (!md && all.toString('latin1', 0, 4) === 'MD20') md = all;
  if (!md) throw new Error('no MD21 chunk');
  return { md, txid };
}

/** The fileDataIDs of a model's textures (its TXID chunk): the particles' too. */
export function textureIds(file: string): number[] {
  return chunks(readFileSync(file)).txid;
}

export function readM2Fx(file: string, names: ReadonlyMap<number, string> = new Map()): M2Fx {
  const { md: b, txid } = chunks(readFileSync(file));
  const u8 = (o: number) => b.readUInt8(o);
  const u16 = (o: number) => b.readUInt16LE(o);
  const i16 = (o: number) => b.readInt16LE(o);
  const u32 = (o: number) => b.readUInt32LE(o);
  const f32 = (o: number) => b.readFloatLE(o);
  const arr = (o: number) => ({ n: u32(o), at: u32(o + 4) });
  const r = (x: number, d = 3) => +x.toFixed(d);
  const vec3 = (o: number): Vec => [r(f32(o)), r(f32(o + 4)), r(f32(o + 8))];
  const vec2 = (o: number): Vec => [r(f32(o)), r(f32(o + 4))];
  const fixed16 = (o: number) => r(i16(o) / 32767);
  const str = (o: number) => {
    const a = arr(o);
    return a.n ? b.toString('utf8', a.at, a.at + a.n).replace(/\0.*$/, '') : '';
  };
  const fx = (o: number) => r(f32(o));
  const rgb = (o: number): Vec => [Math.round(f32(o)), Math.round(f32(o + 4)), Math.round(f32(o + 8))];
  const unit = (o: number): Vec => vec3(o).map((x) => Math.round(x * 255));
  const quat = (o: number): Vec => [i16(o), i16(o + 2), i16(o + 4), i16(o + 6)].map((x) => r((x < 0 ? x + 32768 : x - 32767) / 32767));

  const version = u32(4);
  if (version < 264) throw new Error(`M2 version ${version}: this reader knows 264+`);

  const sq = arr(28);
  const sequences: Sequence[] = Array.from({ length: sq.n }, (_, i) => {
    const o = sq.at + i * 64;
    const id = u16(o);
    const flags = u32(o + 12);
    return { id, name: ANIM[id] ?? `anim ${id}`, variation: u16(o + 2), ms: u32(o + 4), flags, next: i16(o + 60), inFile: !!(flags & 0x20) };
  });
  const seqName = (i: number) => (sequences[i] ? `${sequences[i].name}${sequences[i].variation ? '.' + sequences[i].variation : ''}` : `seq ${i}`);

  // An M2Track<T> (20 bytes): per sequence, keys [ms, value]; a global sequence's under `global n`; collapsed to one value when
  // every sequence holds one same value, to one list when every sequence holds the same keys.
  function track<T>(o: number, read: (at: number) => T, size: number): Track<T> {
    const interp = u16(o);
    const global = i16(o + 2);
    const ts = arr(o + 4);
    const vs = arr(o + 12);
    const out: Record<string, Array<[number, T]> | string> = {};
    for (let i = 0; i < ts.n; i++) {
      if (global < 0 && sequences[i] && !sequences[i].inFile) {
        out[seqName(i)] = 'external .anim';
        continue;
      }
      const t = arr(ts.at + i * 8);
      const v = arr(vs.at + i * 8);
      if (!t.n) continue;
      if (t.at + t.n * 4 > b.length || v.at + v.n * size > b.length) {
        out[seqName(i)] = 'out of file';
        continue;
      }
      out[global >= 0 ? `global ${global}` : seqName(i)] = Array.from({ length: t.n }, (_, k): [number, T] => [u32(t.at + k * 4), read(v.at + k * size)]);
    }
    const lists = Object.values(out);
    if (!lists.length) return null;
    const same = lists.every((l) => JSON.stringify(l) === JSON.stringify(lists[0]));
    const first = lists[0];
    if (same && Array.isArray(first) && first.length === 1) return first[0][1];
    const keys = same && Array.isArray(first) ? first : out;
    return interp === 0 ? { step: true, keys } : keys;
  }
  // A « fake » block (16 bytes): keys over a particle's life, [fraction of life 0..1, value].
  function life<T>(o: number, read: (at: number) => T, size: number): Life<T> {
    const ts = arr(o);
    const vs = arr(o + 8);
    if (!vs.n) return null;
    const keys = Array.from({ length: vs.n }, (_, k): [number, T] => [ts.n ? r(u16(ts.at + k * 2) / 32767, 2) : 0, read(vs.at + k * size)]);
    return keys.length === 1 ? keys[0][1] : keys;
  }

  const tx = arr(80);
  const textures = Array.from({ length: tx.n }, (_, i) => {
    const o = tx.at + i * 16;
    const type = u32(o);
    const id = txid[i] ?? 0;
    return { i, type, file: type ? `replaceable ${type}` : (names.get(id) ?? (id ? `#${id}` : str(o + 8) || '?')).replace(/^spells\//, '') };
  });
  const texName = (i: number) => textures[i]?.file ?? `texture ${i}`;

  const mt = arr(112);
  const materials = Array.from({ length: mt.n }, (_, i) => ({ flags: u16(mt.at + i * 4), blend: BLEND[u16(mt.at + i * 4 + 2)] ?? u16(mt.at + i * 4 + 2) }));

  const cl = arr(72);
  const colors = Array.from({ length: cl.n }, (_, i) => ({ color: track(cl.at + i * 40, unit, 12), alpha: track(cl.at + i * 40 + 20, fixed16, 2) }));
  const tw = arr(88);
  const textureWeights = Array.from({ length: tw.n }, (_, i) => track(tw.at + i * 20, fixed16, 2));

  const bn = arr(44);
  const still = (v: unknown, rest: string) => v == null || JSON.stringify(v) === rest;
  const bone1 = (i: number): Bone => {
    if (i < 0 || i >= bn.n) return { index: i, parent: -1, pivot: [0, 0, 0], missing: true };
    const o = bn.at + i * 88;
    const out: Bone = { index: i, parent: i16(o + 8), pivot: vec3(o + 76) };
    const tr = track(o + 16, vec3, 12);
    if (!still(tr, '[0,0,0]')) out.translation = tr;
    const ro = track(o + 36, quat, 8);
    if (!still(ro, '[0,0,0,1]')) out.rotation = ro;
    const sc = track(o + 56, vec3, 12);
    if (!still(sc, '[1,1,1]')) out.scale = sc;
    return out;
  };
  const moves = (x: Bone) => !!(x.translation || x.rotation || x.scale);
  const bone = (i: number): Bone => {
    const out = bone1(i);
    const up: Bone[] = [];
    for (let p = out.parent, guard = 0; p >= 0 && p < bn.n && guard < 32; guard++) {
      const a = bone1(p);
      if (moves(a)) up.push(a);
      p = a.parent;
    }
    if (up.length) out.parents = up;
    return out;
  };
  const bones = Array.from({ length: bn.n }, (_, i) => bone(i)).filter((x) => moves(x) || x.parents);

  const rb = arr(288);
  const ribbons: Ribbon[] = Array.from({ length: rb.n }, (_, i) => {
    const o = rb.at + i * 0xb0;
    const ti = arr(o + 0x14);
    const mi = arr(o + 0x1c);
    return {
      bone: bone(u32(o + 4)),
      position: vec3(o + 8),
      textures: Array.from({ length: ti.n }, (_, k) => texName(u16(ti.at + k * 2))),
      materials: Array.from({ length: mi.n }, (_, k) => materials[u16(mi.at + k * 2)]),
      color: track(o + 0x24, unit, 12),
      alpha: track(o + 0x38, fixed16, 2),
      heightAbove: track(o + 0x4c, fx, 4),
      heightBelow: track(o + 0x60, fx, 4),
      edgesPerSecond: fx(o + 0x74),
      edgeLifetime: fx(o + 0x78),
      gravity: fx(o + 0x7c),
      cells: [u16(o + 0x80), u16(o + 0x82)],
      visible: track(o + 0x98, u8, 1),
    };
  });

  const pe = arr(296);
  const particles: Particle[] = Array.from({ length: pe.n }, (_, i) => {
    const o = pe.at + i * 0x1ec;
    const pf = u32(o + 4);
    const tex = u16(o + 0x16);
    const texs = pf & 0x10000000 ? [tex & 0x1f, (tex >> 5) & 0x1f, (tex >> 10) & 0x1f] : [tex];
    const rows = u16(o + 0x30);
    const cols = u16(o + 0x32);
    const p: Particle = {
      id: u32(o),
      flags: `0x${pf.toString(16)}`,
      flagNames: Object.entries(PFLAGS).filter(([k]) => pf & +k).map(([, v]) => v),
      bone: bone(u16(o + 0x14)),
      position: vec3(o + 8),
      textures: texs.map(texName),
      blend: BLEND[u8(o + 0x28)] ?? u8(o + 0x28),
      emitter: EMITTER[u8(o + 0x29)] ?? u8(o + 0x29),
      model: str(o + 0x18) || undefined,
      recursion: str(o + 0x20) || undefined,
      cells: [rows, cols],
      tileRotation: i16(o + 0x2e),
      speed: track(o + 0x34, fx, 4),
      speedVary: track(o + 0x48, fx, 4),
      verticalRange: track(o + 0x5c, fx, 4),
      horizontalRange: track(o + 0x70, fx, 4),
      gravity: track(o + 0x84, fx, 4),
      lifespan: track(o + 0x98, fx, 4),
      lifespanVary: fx(o + 0xac),
      rate: track(o + 0xb0, fx, 4),
      rateVary: fx(o + 0xc4),
      areaLength: track(o + 0xc8, fx, 4),
      areaWidth: track(o + 0xdc, fx, 4),
      zSource: track(o + 0xf0, fx, 4),
      color: life(o + 0x104, rgb, 12),
      alpha: life(o + 0x114, fixed16, 2),
      scale: life(o + 0x124, vec2, 8),
      scaleVary: vec2(o + 0x134),
      headCells: life(o + 0x13c, u16, 2),
      tailCells: life(o + 0x14c, u16, 2),
      tailLength: fx(o + 0x15c),
      twinkleSpeed: fx(o + 0x160),
      twinklePercent: fx(o + 0x164),
      twinkleScale: vec2(o + 0x168),
      burst: fx(o + 0x170),
      drag: fx(o + 0x174),
      spin: { base: fx(o + 0x178), baseVary: fx(o + 0x17c), speed: fx(o + 0x180), speedVary: fx(o + 0x184) },
      wind: { vector: vec3(o + 0x1a0), time: fx(o + 0x1ac) },
      follow: [fx(o + 0x1b0), fx(o + 0x1b4), fx(o + 0x1b8), fx(o + 0x1bc)],
      enabled: track(o + 0x1c8, u8, 1),
    };
    const bad: string[] = [];
    if (!(rows >= 1 && rows <= 64 && cols >= 1 && cols <= 64)) bad.push(`cells ${rows}x${cols}`);
    if (typeof p.blend === 'number') bad.push(`blend ${p.blend}`);
    if (typeof p.emitter === 'number') bad.push(`emitter ${p.emitter}`);
    if (bad.length) p.suspect = bad;
    return p;
  });

  return { file: basename(file), version, flags: `0x${u32(16).toString(16)}`, sequences, textures, materials, colors, textureWeights, bones, ribbons, particles };
}
