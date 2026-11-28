import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Bone, M2Fx, Particle, Ribbon, Track, Vec } from './m2.ts';
import type { Cue, SpellVisuals } from './visuals.ts';
import { visualsText } from './visuals.ts';
import { modelDir } from './export.ts';

/*
 * A class's reference for pixelfx: per spell, its client cues (when, on whom, which model), then for each model its sequences,
 * its moving bones (a mesh that spins: Frostbolt's shard), every particle emitter and ribbon as one line (texture, blend, shape,
 * rate, life, speed, spread, colour, alpha and size over a particle's life, when it is on, the bones it rides and their spins),
 * sizes and speeds in yards and in game pixels (PX per yard, the bake's scale). reference.md for reading, index.html to see each
 * texture beside its colour and alpha ramps.
 */

/** The bake's pixels per world unit (yard): tools/bake-models/town.ts. */
export const PX = 12;

const hex = (c: Vec) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
const n = (x: unknown, d = 2): string => (typeof x === 'number' ? String(+x.toFixed(d)) : String(x));
const deg = (x: number) => Math.round((x * 180) / Math.PI);
const short = (t: string) => t.replace(/^.*\//, '').replace(/\.blp$/, '');
const isKeys = (v: unknown): v is Array<[number, unknown]> => Array.isArray(v) && Array.isArray(v[0]) && v[0].length === 2 && typeof v[0][0] === 'number';

/** A value or keys over a particle's life as « a → b → c ». */
function ramp<T>(v: T | Array<[number, T]> | null, f: (x: T) => string): string {
  if (v == null) return '—';
  return isKeys(v) ? (v as Array<[number, T]>).map(([, x]) => f(x)).join(' → ') : f(v as T);
}
/** An animated track as « ms:value » keys (per sequence when they differ). */
function anim<T>(v: Track<T> | undefined, f: (x: T) => string): string {
  if (v == null) return '—';
  if (typeof v !== 'object' || (Array.isArray(v) && !isKeys(v))) return f(v as T);
  const keys = (v as { keys?: unknown }).keys ?? v;
  if (isKeys(keys)) return (keys as Array<[number, T]>).map(([t, x]) => `${t}ms:${f(x)}`).join(' ');
  return Object.entries(keys as Record<string, unknown>).map(([s, k]) => `${s} ${isKeys(k) ? (k as Array<[number, T]>).map(([t, x]) => `${t}ms:${f(x)}`).join(' ') : String(k)}`).join('; ');
}
const num = (x: number) => n(x);
const vec = (v: Vec) => `[${v.map((x) => n(x)).join(',')}]`;

/** A rotation track that turns: the angle it sweeps over its keys and in how long, about its main axis; null when it holds still. */
export function spinOf(rot: Track<Vec> | undefined, label: string): string | null {
  if (rot == null || typeof rot !== 'object') return null;
  const keys = (Array.isArray(rot) ? (isKeys(rot) ? rot : null) : isKeys((rot as { keys?: unknown }).keys) ? (rot as { keys: unknown }).keys : Object.values(rot).find(isKeys)) as Array<[number, Vec]> | null | undefined;
  if (!keys || keys.length < 2) return null;
  let sweep = 0;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1][1];
    const b = keys[i][1];
    sweep += 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
  }
  const last = keys[keys.length - 1][1];
  const axis = ['x', 'y', 'z'][[0, 1, 2].reduce((m, k) => (Math.abs(last[k]) > Math.abs(last[m]) ? k : m), 0)];
  return `${label} ${Math.round((sweep * 180) / Math.PI)}° in ${keys[keys.length - 1][0] - keys[0][0]} ms about ${axis}`;
}

/** A bone's motion and its moving ancestors', as text. */
function motion(b: Bone, own = 'bone'): string[] {
  return [
    b.translation ? `${own} ${b.index} moves ${anim(b.translation, vec)}` : null,
    b.scale ? `${own} ${b.index} scales ${anim(b.scale, (v) => n(v[0]))}` : null,
    spinOf(b.rotation, `${own} ${b.index} turns`),
    ...(b.parents ?? []).flatMap((a) => motion(a, 'parent bone')),
  ].filter((x): x is string => !!x);
}

export function emitterLine(p: Particle): string {
  const flat = (v: Track<number>) => (typeof v === 'number' ? v : 0);
  const parts = [
    `${p.textures.map(short).join('+')}${p.cells[0] * p.cells[1] > 1 ? ` (flipbook ${p.cells[0]}×${p.cells[1]})` : ''}`,
    String(p.blend),
    `${p.emitter} ${n(flat(p.areaLength))}×${n(flat(p.areaWidth))} yd`,
    `rate ${anim(p.rate, num)}/s${p.rateVary ? ` ±${n(p.rateVary)}` : ''}`,
    `life ${anim(p.lifespan, num)} s${p.lifespanVary ? ` ±${n(p.lifespanVary)}` : ''}`,
    `speed ${anim(p.speed, num)} yd/s (${anim(p.speed, (x) => n(x * PX, 0))} px/s)${typeof p.speedVary === 'number' && p.speedVary ? ` ±${Math.round(p.speedVary * 100)}%` : ''}`,
    `spread ${anim(p.verticalRange, (x: number) => String(deg(x)))}° × ${anim(p.horizontalRange, (x: number) => String(deg(x)))}°`,
  ];
  if (p.gravity && p.gravity !== 0) parts.push(`gravity ${anim(p.gravity, num)}`);
  if (p.drag) parts.push(`drag ${n(p.drag)}`);
  parts.push(`colour ${ramp(p.color, hex)}`, `alpha ${ramp(p.alpha, num)}`, `size ${ramp(p.scale, (v) => n(v[0]))} yd (${ramp(p.scale, (v) => n(v[0] * PX, 1))} px)`);
  if (p.scaleVary[0] || p.scaleVary[1]) parts.push(`size ±${Math.round(p.scaleVary[0] * 100)}%`);
  if (p.spin.speed || p.spin.base) parts.push(`spin ${n(p.spin.speed)} rad/s`);
  if (p.twinklePercent && p.twinklePercent < 1) parts.push(`twinkle ${Math.round(p.twinklePercent * 100)}%`);
  if (p.enabled != null && p.enabled !== 1) parts.push(`on ${anim(p.enabled, num)}`);
  parts.push(...motion(p.bone));
  if (p.model) parts.push(`spawns model ${p.model}`);
  if (p.suspect) parts.push(`SUSPECT ${p.suspect.join(', ')}`);
  return parts.join('; ');
}

export function ribbonLine(r: Ribbon): string {
  const h = (v: Track<number>) => (typeof v === 'number' ? v : 0);
  return [
    `ribbon ${r.textures.map(short).join('+')}`,
    r.materials.map((m) => m?.blend).join('+'),
    `colour ${anim(r.color, hex)}`,
    `alpha ${anim(r.alpha, num)}`,
    `width ${n(h(r.heightAbove) + h(r.heightBelow))} yd (${n((h(r.heightAbove) + h(r.heightBelow)) * PX, 1)} px)`,
    `edges ${n(r.edgesPerSecond)}/s`,
    `fades in ${n(r.edgeLifetime)} s`,
    ...motion(r.bone),
  ].join('; ');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const grad = (v: Vec | Array<[number, Vec]> | null) =>
  v == null ? '#000' : isKeys(v) ? `linear-gradient(90deg,${(v as Array<[number, Vec]>).map(([t, c]) => `${hex(c)} ${Math.round(t * 100)}%`).join(',')})` : hex(v as Vec);
const alphaGrad = (v: number | Array<[number, number]> | null) => {
  const keys = v == null ? [[0, 1] as [number, number]] : isKeys(v) ? (v as Array<[number, number]>) : [[0, v as number] as [number, number]];
  return `linear-gradient(90deg,${keys.map(([t, a]) => `rgba(255,255,255,${a}) ${Math.round(t * 100)}%`).join(',')})`;
};

export interface Built {
  md: string;
  html: string;
}

/** The reference of a list of spells, with each model's read effects (`fx`: by model file; null when it couldn't be read). */
export function buildReference(title: string, spells: readonly SpellVisuals[], fx: ReadonlyMap<string, M2Fx | null>, spellsDir: string, outDir: string): Built {
  const rel = (model: string, tex: string): string | null => {
    const dir = modelDir(spellsDir, model);
    const f = join(dir, 'textures', `${short(tex)}.png`);
    return existsSync(f) ? `../../${basename(dir)}/textures/${short(tex)}.png` : null;
  };
  const cuesOf = (s: SpellVisuals): Cue[] => s.ranks[0] ? [...s.ranks[0].cues, ...s.ranks[0].triggers.flatMap((t) => t.cues)] : [];
  let md = `# ${title}: the client's spell effects\n\nRead from the client's own tables and models (local/client). Sizes and speeds in yards and in game pixels (${PX} px per yard, the bake's scale; the fight screen squeezes the distances between bodies).\nAn emitter line: texture; blend; shape and area; particles per second; life; speed and its variation; spread (vertical × horizontal); colour, alpha and size over a particle's life (start → middle → end); when it is on (ms of the model's sequence); the bones it rides and how they move (a parent bone that turns spins the emitter round).\n`;
  let html = `<!doctype html><meta charset="utf-8"><title>${esc(title)} spell effects</title><style>
body{background:#111;color:#ddd;font:13px system-ui;margin:16px;max-width:1400px}h2{margin:28px 0 4px;color:#fc6}h3{margin:12px 0 4px;font-size:13px;color:#9cf}
pre{color:#aaa;font-size:12px;white-space:pre-wrap}.em{display:grid;grid-template-columns:72px 200px 1fr;gap:8px;align-items:center;margin:4px 0 4px 12px;padding:4px;background:#1a1a1a}
.em img{width:68px;height:68px;object-fit:contain;background:#000;image-rendering:pixelated}.bar{height:12px;border:1px solid #333;margin:2px 0}.txt{font-size:12px;color:#bbb}small{color:#888}</style>
<h1>${esc(title)}: the client's spell effects</h1><p><small>Each emitter: its texture on black, its colour (top bar) and alpha (bottom bar) over a particle's life, then its numbers. ${PX} px per yard. The full numbers are in reference.md and each model's particles.json.</small></p>`;
  for (const s of spells) {
    const text = visualsText(s);
    md += `\n${text}\n`;
    html += `<h2>${esc(`${s.line}${s.fr ? ` (${s.fr})` : ''}`)}</h2><pre>${esc(text.split('\n').slice(1).join('\n'))}</pre>`;
    const models = [...new Set(cuesOf(s).map((c) => c.model).filter((m): m is string => !!m && m.endsWith('.m2')))];
    for (const m of models) {
      const f = fx.get(m);
      md += `\n#### ${m}\n`;
      html += `<h3>${esc(m)}${f ? ` <small>${esc(f.sequences.map((q) => `${q.name} ${q.ms} ms`).join(', '))}</small>` : ''}</h3>`;
      if (!f) {
        md += '(not exported)\n';
        continue;
      }
      md += `sequences: ${f.sequences.map((q) => `${q.name} ${q.ms} ms`).join(', ')}\n`;
      const meshBones = f.bones.flatMap((b) => motion(b)).filter((x, i, a) => a.indexOf(x) === i);
      if (meshBones.length) md += `moving bones: ${meshBones.join('; ')}\n`;
      if (f.colors.length) md += `mesh colours: ${f.colors.map((c) => `${anim(c.color, hex)} α ${anim(c.alpha, num)}`).join(' | ')}\n`;
      md += `textures: ${f.textures.map((t) => short(t.file)).join(', ')}\n`;
      for (const p of f.particles) {
        const line = emitterLine(p);
        md += `- ${line}\n`;
        const src = rel(m, p.textures[0]);
        html += `<div class="em">${src ? `<img src="${src}">` : '<span></span>'}<div><div class="bar" style="background:${grad(p.color)}"></div><div class="bar" style="background:${alphaGrad(p.alpha)}"></div><small>${esc(String(p.blend))} · ${esc(String(p.emitter))}</small></div><div class="txt">${esc(line)}</div></div>`;
      }
      for (const r of f.ribbons) {
        const line = ribbonLine(r);
        md += `- ${line}\n`;
        const src = rel(m, r.textures[0]);
        const c = Array.isArray(r.color) && typeof r.color[0] === 'number' ? (r.color as Vec) : [255, 255, 255];
        html += `<div class="em">${src ? `<img src="${src}">` : '<span></span>'}<div><div class="bar" style="background:${hex(c)}"></div><small>ribbon</small></div><div class="txt">${esc(line)}</div></div>`;
      }
      if (!f.particles.length && !f.ribbons.length) {
        const src = f.textures.map((t) => rel(m, t.file)).find(Boolean);
        md += `- (no particles or ribbons: a mesh only, see its glTF)\n`;
        html += `<div class="em">${src ? `<img src="${src}">` : '<span></span>'}<div><small>mesh only</small></div><div class="txt">No particles: a textured mesh (${esc(f.textures.map((t) => short(t.file)).join(', '))})${meshBones.length ? `, ${esc(meshBones.join('; '))}` : ''}; see its glTF.</div></div>`;
      }
    }
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'reference.md'), md);
  writeFileSync(join(outDir, 'index.html'), html);
  return { md, html };
}
