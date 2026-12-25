import { heroSheetKey } from '../assets/sheets.ts';
import { DRAWN } from '../assets/drawn.ts';
import type { School } from '../assets/types.ts';
import { mateSpec, outfitOf, type Sprite } from '../render/actor.ts';
import { POSE_FRAMES } from '../render/body.ts';
import { handFx, precastFx } from '../render/fx-director.ts';
import { castPoint, DEFAULT_HAND, HAND_SLOTS, handKey, slotOf, type HandPose, type HandSlot, type HandTable } from '../render/hand-points.ts';
import { clearFrame, composite, createFrame, createFx } from '../render/pixelfx/core/index.js';
import type { FxInstance, FxModule, FxOptions } from '../render/pixelfx/api.ts';
import { heroSheetSprite } from '../render/sheet.ts';
import type { CastHand } from '../render/spell-fx.ts';
import { raceById, raceClasses } from '../sim/hero.ts';
import type { Gender } from '../sim/types.ts';
import { isDefault, nudge, pointFromClick, samePoint, type Entry, type Point } from './hands-edit.ts';
import { classLabel, groundColors, raceLabel } from './labels.ts';
import type { Tab, Ws } from './shell.ts';

/*
 * The Hands tab (dev server only): where each race × gender's precast is (src/render/hand-points.json), set by a click on
 * the hero's cast or channeling frames and tried with a hand effect, which is placed by the game's own `castPoint`: the point
 * edited is the one the shown class plays at (its staff's head, its raised shield, else the hand). It talks to the
 * API of tools/hand-points/api.ts, which only `npm run dev` serves, so the built workshop has no Hands tab.
 */

const API = '/api/hand-points';
const ZOOM = 8;
const GENDERS: readonly Gender[] = ['m', 'f'];
const POSES: readonly HandPose[] = ['cast', 'heal'];
/** The sheets' `heal` row is the client's SpellCastOmni, the channeling pose. */
const POSE_LABEL: Record<HandPose, string> = { cast: 'cast', heal: 'channeling' };
const SLOT_LABEL: Record<HandSlot, string> = { cast: 'hand', staff: 'staff head', heal: 'hand', shield: 'shield' };
/** The precasts' schools, the drawn ones: the content's and the shaman's `storm`. */
const SCHOOL_NAMES = Object.keys(DRAWN.schools) as School[];
const HANDS: readonly CastHand[] = ['low', 'med', 'high', 'magic', 'fire', 'dark'];

/** Asks `GET /api/hand-points`: the table as it is on disk under the dev server, else null. Call it once at boot. */
export async function probeHands(): Promise<HandTable | null> {
  try {
    const res = await fetch(API);
    const data = res.ok ? ((await res.json()) as { ok?: boolean; table?: HandTable }) : {};
    return data.ok && data.table ? data.table : null;
  } catch {
    return null;
  }
}

/** An effect of the Effect select: a hand look (`hand:med`) or a school's precast (`school:frost`). */
function effectOf(value: string): [FxModule, FxOptions] {
  const [kind, name] = value.split(':');
  return kind === 'hand' ? handFx(name as CastHand) : precastFx(name as School);
}

/** The frames' box in sprite px: the feet's middle in it (`ax`, `ay`) and its size. */
interface View { ax: number; ay: number; w: number; h: number }

export function createHandsTab(table: HandTable): Tab {
  let ws: Ws;
  let root: HTMLElement;
  let saved: HandTable = table;
  /** The entries edited and not saved, by key. */
  const drafts = new Map<string, Entry>();
  let race = '';
  let gender: Gender = 'm';
  let cls = '';
  let pose: HandPose = 'cast';
  let effect = '';
  let playing = false;
  let fx: FxInstance | null = null;
  let fxModule: FxModule | null = null;
  let last = 0;
  let view: View = { ax: 0, ay: 0, w: 1, h: 1 };
  let sprites: Sprite[] = [];
  let canvases: HTMLCanvasElement[] = [];
  let error = '';

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const key = (): string => handKey(race, gender);
  const entry = (k = key()): Entry => drafts.get(k) ?? saved[k];
  const unsaved = (): boolean => HAND_SLOTS.some((s) => !samePoint(entry()[s], saved[key()][s]));
  /** The table with the edited entry in it: what the game's `castPoint` is asked about. */
  const edited = (): HandTable => ({ ...saved, [key()]: entry() });
  const spec = () => mateSpec(ws.content, { cls, race, gender, role: 'tank' });
  const sheet = (): string => heroSheetKey(race, cls, gender);
  /** The point edited: the one the shown class's precast plays at in the pose. */
  const slot = (): HandSlot => slotOf(spec(), pose);

  const classesOf = (id: string): string[] => raceClasses(ws.content, raceById(ws.content, id)!);

  /** Another race or gender: the race's first caster class. */
  function pick(r: string, g: Gender): void {
    race = r;
    gender = g;
    const classes = classesOf(r);
    pickClass(classes.find((c) => outfitOf(c).attack === 'cast') ?? classes[0]);
  }

  function pickClass(c: string): void {
    cls = c;
    effect = `school:${outfitOf(c).school}`;
    fx = null;
  }

  function set(pt: Point): void {
    drafts.set(key(), { ...entry(), [slot()]: pt });
    text();
  }

  function list(): void {
    const box = q('.hands-list');
    box.replaceChildren(
      ...ws.content.races.flatMap((r) =>
        GENDERS.map((g) => {
          const b = document.createElement('button');
          const k = handKey(r.id, g);
          b.textContent = `${isDefault(saved[k]) ? '·' : '✓'} ${raceLabel(r.id)} ${g.toUpperCase()}`;
          b.dataset.key = k;
          b.classList.toggle('on', k === key());
          b.onclick = () => {
            pick(r.id, g);
            build();
          };
          return b;
        }),
      ),
    );
  }

  /** The numbers and the « unsaved » label. */
  function text(): void {
    const s = slot();
    const [x, y] = entry()[s];
    q('.hands-point').textContent = `Point (${SLOT_LABEL[s]}): ${x}, ${y}`;
    q('.hands-default').textContent = `Default: ${DEFAULT_HAND[s][0]}, ${DEFAULT_HAND[s][1]}`;
    q('.hands-unsaved').textContent = unsaved() ? 'unsaved' : '';
    q('.hands-error').textContent = error;
  }

  /** The picked hero's frames of the pose, in one box for both poses so switching doesn't move the feet. */
  function frames(): void {
    const all = POSES.flatMap((p) => Array.from({ length: POSE_FRAMES[p] }, (_, i) => heroSheetSprite(sheet(), p, i)));
    const ax = Math.max(24, ...all.map((s) => s.ax)) + 2;
    const ay = Math.max(40, ...all.map((s) => s.ay)) + 4;
    const right = Math.max(24, ...all.map((s) => s.c.width - s.ax)) + 2;
    const down = Math.max(2, ...all.map((s) => s.c.height - s.ay)) + 2;
    view = { ax, ay, w: ax + right, h: ay + down };
    sprites = Array.from({ length: POSE_FRAMES[pose] }, (_, i) => heroSheetSprite(sheet(), pose, i));
    canvases = sprites.map(() => {
      const cv = document.createElement('canvas');
      cv.width = view.w * ZOOM;
      cv.height = view.h * ZOOM;
      const at = (ev: MouseEvent): [number, number] => pointFromClick(ev.offsetX, ev.offsetY, ZOOM, [view.ax, view.ay]);
      cv.onclick = (ev) => {
        (document.activeElement as HTMLElement | null)?.blur();
        set(at(ev));
      };
      cv.onmousemove = (ev) => {
        const [x, y] = at(ev);
        q('.hands-cursor').textContent = `Cursor: ${x}, ${y}`;
      };
      cv.onmouseleave = () => (q('.hands-cursor').textContent = 'Cursor: –');
      return cv;
    });
    q('.hands-frames').replaceChildren(...canvases);
  }

  /** Everything that depends on the picked hero and pose. */
  function build(): void {
    error = '';
    list();
    q<HTMLSelectElement>('.hands-class').innerHTML = classesOf(race).map((c) => `<option value="${c}">${classLabel(c)}</option>`).join('');
    q<HTMLSelectElement>('.hands-class').value = cls;
    q<HTMLSelectElement>('.hands-pose').value = pose;
    q<HTMLSelectElement>('.hands-effect').value = effect;
    q('.hands-play').classList.toggle('on', playing);
    frames();
    text();
  }

  /** The effect at the point, aged by `dt` seconds; null while not playing. */
  function live(dt: number): FxInstance | null {
    if (!playing) return (fx = null);
    const [mod, o] = effectOf(effect);
    const [x, y] = castPoint(spec(), pose, edited());
    if (!fx || fxModule !== mod || fx.done()) {
      fx = createFx(mod, { x: view.ax + x, y: view.ay + y, ...o });
      fxModule = mod;
    }
    fx.options.x = view.ax + x;
    fx.options.y = view.ay + y;
    fx.update(dt);
    return fx;
  }

  function paint(cv: HTMLCanvasElement, sp: Sprite, effectNow: FxInstance | null): void {
    const { ax, ay, w, h } = view;
    const off = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = off.getContext('2d', { willReadFrequently: true })!;
    const [sky, ground] = groundColors(ws.state.ground);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = ground;
    g.fillRect(0, ay, w, h - ay);
    const layer = (which: 'back' | 'front'): void => {
      if (!effectNow) return;
      const frame = clearFrame(createFrame(w, h));
      effectNow.draw(frame, which);
      const img = g.getImageData(0, 0, w, h);
      composite(frame, img.data, new Uint32Array(img.data.buffer));
      g.putImageData(img, 0, 0);
    };
    if (fxModule?.create || fxModule?.drawBack) layer('back');
    g.drawImage(sp.c, ax - sp.ax, ay - sp.ay);
    layer('front');

    const v = cv.getContext('2d')!;
    v.imageSmoothingEnabled = false;
    v.drawImage(off, 0, 0, cv.width, cv.height);
    v.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 1; x < w; x++) v.fillRect(x * ZOOM, 0, 1, cv.height);
    for (let y = 1; y < h; y++) v.fillRect(0, y * ZOOM, cv.width, 1);
    v.fillStyle = 'rgba(255,255,255,0.5)';
    v.fillRect(0, ay * ZOOM, cv.width, 1);

    /** The middle of a feet-relative pixel, in canvas px. */
    const mid = ([x, y]: Point): [number, number] => [(ax + x + 0.5) * ZOOM, (ay + y + 0.5) * ZOOM];
    const [sx, sy] = mid(saved[key()][slot()]);
    v.strokeStyle = '#ffd36b';
    v.lineWidth = 2;
    v.strokeRect(sx - ZOOM / 2, sy - ZOOM / 2, ZOOM, ZOOM);
    const [cx, cy] = mid(entry()[slot()]);
    // Outlined, or it is lost inside a bright effect.
    v.fillStyle = '#000';
    v.fillRect(cx - ZOOM - 1, cy - 2, ZOOM * 2 + 2, 4);
    v.fillRect(cx - 2, cy - ZOOM - 1, 4, ZOOM * 2 + 2);
    v.fillStyle = '#fff';
    v.fillRect(cx - ZOOM, cy - 1, ZOOM * 2, 2);
    v.fillRect(cx - 1, cy - ZOOM, 2, ZOOM * 2);
  }

  async function save(): Promise<void> {
    const k = key();
    const e = entry(k);
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k, ...e }) });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      saved = { ...saved, [k]: e };
      // A point moved while the save ran stays unsaved.
      if (drafts.get(k) === e) drafts.delete(k);
      error = '';
    } catch (err) {
      error = `${k}: ${(err as Error).message}`;
    }
    list();
    text();
  }

  const onKey = (ev: KeyboardEvent): void => {
    if ((ev.target as HTMLElement).closest('select, input') || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const next = nudge(entry()[slot()], ev.key);
    if (!next) return;
    ev.preventDefault();
    set(next);
  };

  return {
    id: 'hands',
    title: 'Hands',
    mount(r, w) {
      root = r;
      ws = w;
      const options = [...HANDS.map((h) => `<option value="hand:${h}">Hand: ${h}</option>`), ...SCHOOL_NAMES.map((s) => `<option value="school:${s}">Precast: ${s}</option>`)].join('');
      root.innerHTML = `<div class="hands">
        <div class="hands-side">
          <div class="hands-list"></div>
          <div class="hands-legend">✓ differs from the default<br>· still the default</div>
        </div>
        <div class="hands-main">
          <div class="hands-bar">
            <label>Class <select class="hands-class"></select></label>
            <label>Pose <select class="hands-pose">${POSES.map((p) => `<option value="${p}">${POSE_LABEL[p]}</option>`).join('')}</select></label>
            <label>Effect <select class="hands-effect">${options}</select></label>
            <button class="hands-play">Play effect</button>
            <button class="hands-reset">Reset</button>
            <button class="hands-save">Save</button>
            <span class="hands-unsaved"></span>
          </div>
          <div class="hands-info">
            <span class="hands-point"></span><span class="hands-default"></span><span class="hands-cursor">Cursor: –</span>
            <span class="hands-keys">click or arrow keys · yellow: saved · white: edited · the class's staff or shield has its own point</span>
            <span class="hands-error err"></span>
          </div>
          <div class="hands-frames"></div>
        </div>
      </div>`;
      q<HTMLSelectElement>('.hands-class').onchange = (ev) => {
        pickClass((ev.target as HTMLSelectElement).value);
        build();
      };
      q<HTMLSelectElement>('.hands-pose').onchange = (ev) => {
        pose = (ev.target as HTMLSelectElement).value as HandPose;
        fx = null;
        build();
      };
      q<HTMLSelectElement>('.hands-effect').onchange = (ev) => {
        effect = (ev.target as HTMLSelectElement).value;
        fx = null;
      };
      q('.hands-play').onclick = () => {
        playing = !playing;
        q('.hands-play').classList.toggle('on', playing);
      };
      q('.hands-reset').onclick = () => set(DEFAULT_HAND[slot()]);
      q('.hands-save').onclick = () => void save();
      pick(ws.content.races[0].id, 'm');
    },
    show() {
      document.addEventListener('keydown', onKey);
      build();
    },
    hide() {
      document.removeEventListener('keydown', onKey);
    },
    frame(now) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const effectNow = live(dt);
      canvases.forEach((cv, i) => paint(cv, sprites[i], effectNow));
    },
  };
}
