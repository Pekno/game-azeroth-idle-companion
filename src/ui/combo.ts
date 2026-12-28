import { tr } from '../i18n/index.ts';
import { art } from '../assets/index.ts';
import type { Rect } from '../assets/types.ts';
import { reduced } from '../fx/anim.ts';
import { HERO_ID } from '../sim/combat-party.ts';
import { shownEnemy } from '../render/zone-scene.ts';
import { liveFight } from '../sim/auras.ts';
import { $, FRAME_K } from './kit.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';
import { comboSpots } from './combo-layout.ts';

/*
 * The hero's combo points on the target frame (Classic's ComboFrame): five sockets on an arc round the target's portrait, a red
 * gem in each point held, and the shine on the one just gained. Only the hero's, and only while they are on the foe the frame
 * shows (the points are on the target they were built on: sim/combat/spells.ts pointsOn). `#combo` is a sibling of `#target`,
 * whose markup is rewritten when the target changes; hud.ts renderTarget places it, app.ts calls renderCombo each frame.
 */

/** Where the arc is: the portrait's centre and radius in screen pixels. */
interface Ring {
  cx: number;
  cy: number;
  r: number;
}

let ring: Ring | null = null;
/** What is drawn: the count and the ring it sits on ('' when nothing). */
let drawn = '';
let shown = 0;

/** Places the arc round the target frame's portrait (an area of the frame, in pixels of it) once its frame sits at (left, top) screen pixels. */
export function placeCombo(left: number, top: number, portrait: Rect): void {
  const [x, y, w, h] = portrait;
  const next = { cx: left + (x + w / 2) * FRAME_K, cy: top + (y + h / 2) * FRAME_K, r: (Math.min(w, h) * FRAME_K) / 2 };
  if (ring && ring.cx === next.cx && ring.cy === next.cy && ring.r === next.r) return;
  ring = next;
  drawn = '';
  shown = 0;
}

/** The id of the foe the target frame shows, or null with none. */
function shownFoe(app: App): string | null {
  const g = app.game;
  const front = app.view.choreo.front;
  const pf = g.mode === 'zone' ? g.zone.fight : undefined;
  if (pf?.pvp) {
    const k = shownEnemy(pf, front?.i, g.zone.phase === 'come' ? undefined : app.view.choreo.foesSeen);
    return k === null ? null : pf.foeIds[k];
  }
  const ids = g.mode === 'zone' ? g.zone.fight?.foeIds : g.mode === 'dungeon' ? g.run?.fight?.foeIds : undefined;
  if (!ids?.length) return null;
  return ids[g.mode === 'dungeon' ? heroFoeIndex(g, ids) ?? (front && front.i < ids.length ? front.i : 0) : front && front.i < ids.length ? front.i : 0];
}

/** The foe the hero's own unit has targeted, as its place among `ids` (a fight's foeIds), or null: none, or one of another fight. The target frame follows it before the choreography's `front`. */
export function heroFoeIndex(g: App['game'], ids: readonly string[]): number | null {
  const t = liveFight(g)?.units.get(HERO_ID)?.target;
  const i = t ? ids.indexOf(t) : -1;
  return i < 0 ? null : i;
}

/** The points the hero holds on the foe the frame shows (0 with no fight, no target or none held). */
function heldNow(app: App): number {
  if ($('target').hidden) return 0;
  const hero = liveFight(app.game)?.units.get(HERO_ID);
  const foe = shownFoe(app);
  return hero && foe && hero.comboOn === foe ? hero.combo : 0;
}

/** Each frame: the sockets and gems, written only when the count or the placement changes. */
export function renderCombo(app: App): void {
  const el = $('combo');
  const n = ring ? heldNow(app) : 0;
  if (!n) {
    if (!el.hidden) el.hidden = true;
    drawn = '';
    shown = 0;
    return;
  }
  const key = `${n}|${ring!.cx}|${ring!.cy}`;
  if (key === drawn) return;
  const gained = n > shown;
  drawn = key;
  shown = n;
  const sock = art('comboSocket');
  const gem = art('comboGem');
  const shine = art('comboShine');
  const off = (piece: { width: number; height: number }) => ({
    left: Math.round(((sock.width - piece.width) / 2) * FRAME_K),
    top: Math.round(((sock.height - piece.height) / 2) * FRAME_K),
  });
  const gemAt = off(gem);
  const shineAt = off(shine);
  let html = '';
  comboSpots(ring!, sock, FRAME_K).forEach((s, i) => {
    html += `<i class="cps" style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px"><img src="${sock.url}" alt="" width="${s.w}" height="${s.h}">`;
    if (i < n) {
      html += `<img class="cpg" src="${gem.url}" alt="" width="${gem.width * FRAME_K}" height="${gem.height * FRAME_K}" style="left:${gemAt.left}px;top:${gemAt.top}px">`;
      if (gained && i === n - 1) {
        html += `<img class="cpf" src="${shine.url}" alt="" width="${shine.width * FRAME_K}" height="${shine.height * FRAME_K}" style="left:${shineAt.left}px;top:${shineAt.top}px">`;
      }
    }
    html += `</i>`;
  });
  el.innerHTML = html;
  el.dataset.stip = tr`Points de combo : ${n}`;
  el.hidden = false;
  const flash = el.querySelector<HTMLElement>('.cpf');
  if (flash) {
    if (reduced()) flash.remove();
    else flash.animate([{ opacity: 1, transform: 'scale(1.4)' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 450, easing: 'ease-out' }).onfinish = () => flash.remove();
  }
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  ring = null;
  drawn = '';
  shown = 0;
});
