import { plateDragon, type Plate } from '../render/actor.ts';
import type { NumView } from '../render/juice.ts';
import { petsOf } from '../sim/pet.ts';
import { $, esc, imPx } from './kit.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * Names over heads, WoW style: DOM text over the scene canvas (3 screen px per canvas px), so it
 * stays crisp. A teammate's name in their class color, with their « <guild> » under it, the hero's
 * with a gold mark under it, a monster's in red with its life under it, as Classic's nameplate: an elite's bar ends in the
 * client's gold dragon (a rare's, in the silver one), and a boss or a « ?? » has the client's skull in the level's place. Hovering a name lights its party frame, and hovering a
 * party frame lights the character in the scene (ViewState.hover). The fight's numbers too, over
 * the names, in the client's damage font (render/juice.ts moves them).
 */

const K = 3;
const els = new Map<string, HTMLElement>();

/** The party frame a plate lights: the index in the group (0: the hero's), -1 for the hero's pet, -2 - i for the pet of the partner at index i. */
function frameEl(i: number | undefined): HTMLElement | null {
  if (i === undefined) return null;
  if (i === -1) return document.getElementById('petf');
  if (i < -1) return document.getElementById(`pp${-2 - i}`);
  return i === 0 ? document.getElementById('unit') : document.getElementById(`pf${i}`);
}

/** A name's box on screen, once placed: names that would overlap stack up. */
interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** Puts this frame's names in place; names no longer on screen go away. */
export function syncPlates(plates: readonly Plate[]): void {
  const box = $('plates');
  const seen = new Set<string>();
  const placed: Box[] = [];
  // The group's names stay on their heads; a monster's name moves up out of the way.
  const order = [...plates].sort((a, b) => Number(a.kind === 'foe') - Number(b.kind === 'foe'));
  for (const p of order) {
    seen.add(p.key);
    let el = els.get(p.key);
    if (!el) {
      el = document.createElement('div');
      el.dataset.key = p.key;
      box.appendChild(el);
      els.set(p.key, el);
    }
    const sig = [p.name, p.col, p.kind, p.me, p.guild, p.guildOwn, p.title, p.tag, p.elite, p.rare, p.skull, p.hp !== undefined, p.frame].join('|');
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.dataset.frame = p.frame === undefined ? '' : String(p.frame);
      el.className = `plate ${p.kind}${p.me ? ' me' : ''}${p.elite ? ' elite' : ''}${p.name ? '' : ' bare'}`;
      const d = plateDragon(p);
      el.innerHTML =
        (p.name ? `<b style="color:${p.col}">${esc(p.title ? `${p.title} ${p.name}` : p.name)}</b>` : '') +
        (p.guild ? `<small${p.guildOwn ? ' class="gown"' : ''}>${esc(`<${p.guild}>`)}</small>` : '') +
        (p.tag ? `<small>${esc(p.tag)}</small>` : '') +
        (p.hp !== undefined ? `<span class="prow"><span class="php"><i></i></span>${p.skull ? imPx('plateSkull', 1, 'pskull') : ''}${d === 'rareNameplate' ? imPx('rareNameplate', 1, 'pdragon') : d === 'eliteNameplate' ? imPx('eliteNameplate', 1, 'pdragon') : ''}</span>` : '');
      el.dataset.w = String(el.offsetWidth);
      el.dataset.h = String(el.offsetHeight);
    }
    if (p.hp !== undefined) (el.querySelector('.php>i') as HTMLElement).style.width = `${Math.round(p.hp * 100)}%`;
    const w = Number(el.dataset.w);
    const h = Number(el.dataset.h);
    const x = Math.round(p.x * K);
    let b = Math.round(p.y * K) - 2;
    for (let moved = true, n = 0; moved && n < 6; n++) {
      moved = false;
      for (const q of placed) {
        if (x - w / 2 < q.r && x + w / 2 > q.l && b - h < q.b && b > q.t) {
          b = q.t - 1;
          moved = true;
        }
      }
    }
    placed.push({ l: x - w / 2, r: x + w / 2, t: b - h, b });
    el.style.transform = `translate(${x - Math.round(w / 2)}px,${b - h}px)`;
  }
  for (const [k, el] of els) {
    if (seen.has(k)) continue;
    el.remove();
    els.delete(k);
  }
}

const nums = new Map<number, HTMLElement>();

/** Puts this frame's numbers in place, each one's foot on its spot; the numbers gone go away. */
export function syncNumbers(views: readonly NumView[]): void {
  const box = $('nums');
  const seen = new Set<number>();
  for (const v of views) {
    seen.add(v.id);
    let el = nums.get(v.id);
    if (!el) {
      el = document.createElement('span');
      el.className = `dmg${v.big ? ' big' : ''}`;
      el.style.color = v.col;
      el.textContent = v.text;
      box.appendChild(el);
      nums.set(v.id, el);
    }
    el.style.transform = `translate(${Math.round(v.x * K)}px,${Math.round(v.y * K)}px) translate(-50%,-100%)`;
    el.style.opacity = String(v.alpha);
  }
  for (const [id, el] of nums) {
    if (seen.has(id)) continue;
    el.remove();
    nums.delete(id);
  }
}

/** Hovering a name lights its party frame; hovering a party frame (or the hero's) lights the character. */
export function bindPlates(app: App): void {
  const lit = (i: number | undefined, on: boolean) => frameEl(i)?.classList.toggle('hl', on);
  $('plates').addEventListener('mouseover', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.plate');
    if (!el?.dataset.key) return;
    app.view.hover = el.dataset.key;
    lit(el.dataset.frame ? Number(el.dataset.frame) : undefined, true);
  });
  $('plates').addEventListener('mouseout', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.plate');
    if (!el) return;
    app.view.hover = null;
    lit(el.dataset.frame ? Number(el.dataset.frame) : undefined, false);
  });
  const who = (i: number) => (app.game.mode === 'zone' ? app.game.group[i] : app.game.run?.mates[i]);
  $('party').addEventListener('mouseover', (e) => {
    const pf = (e.target as Element).closest<HTMLElement>('.pf');
    if (!pf) return;
    const owner = who(Number(pf.id.slice(2)));
    // A partner's pet frame lights the beast, not its owner.
    app.view.hover = pf.classList.contains('ppet') ? (petsOf(app.game).find((p) => p.owner === owner?.name)?.name ?? null) : (owner?.name ?? null);
  });
  $('party').addEventListener('mouseleave', () => (app.view.hover = null));
  $('unit').addEventListener('mouseenter', () => (app.view.hover = app.game.group[0]?.name ?? null));
  $('unit').addEventListener('mouseleave', () => (app.view.hover = null));
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  els.clear();
  nums.clear();
});
