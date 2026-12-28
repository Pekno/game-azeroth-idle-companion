import { tr } from '../i18n/index.ts';
import { art, itemIcon, itemIconSide, type Art } from '../assets/index.ts';
import type { Rect } from '../assets/types.ts';
import { lootSpotAt } from '../render/zone-scene.ts';
import type { LootPile, LootRow } from '../sim/loot-window.ts';
import { frameArt, frameTitle, frameX, ringImg, setFramed, wellButton } from './frame.ts';
import { holdOver } from './hold.ts';
import { $, at, coins, esc, frameImg, imWhole, QC } from './kit.ts';
import { bindTip, hideTip } from './tooltip.ts';
import type { App } from './types.ts';
import { lifeSignal, onLifeEnd } from './life.ts';

/*
 * The loot window (« Butin », sim/loot-window.ts): the corpse's (or the chest's) coins and the hero's drops, one row
 * each, for CONFIG.loot.window.ms of game time (the bar at the bottom); a click takes a row, « Tout ramasser » takes them
 * all, the × (or Escape) hides it for this pile, and a right click on what sparkles (the road's body, chest or node, a
 * dungeon's fallen monsters: the pointer is the client's loot purse over it) shows it again, as the client's corpses do. When the time is up, the
 * player's « Ramassage » rule takes what is left; the pointer moving over it holds the game (ui/hold.ts). On the
 * client's loot frame: the skull in its ring, the rows on its four buttons' places (more than four: the next ones take
 * the place of those taken), the bar on its bottom band.
 */

/** The rows the frame has room for. */
const FRAME_ROWS = 4;

/** A pile held while someone lies dead (sim/loot-window.ts) counts as none: the window stays shut, the pointer plain. */
const heldOff = (pile: LootPile | null): LootPile | null => (pile && !pile.held ? pile : null);

/** The pile the window shows: there, and not hidden by the player. */
const shownPile = (app: App): LootPile | null => {
  const pile = heldOff(app.game.loot);
  return pile && app.ui.lootHidden !== pile.id ? pile : null;
};

/** The coin item icon a row of coins shows: the biggest coin it holds (5 po 2 pa 40 pc: gold; 5 pa 4 pc: silver). */
const coinIcon = (copper: number): string => (copper >= 10000 ? 'lootGold' : copper >= 100 ? 'lootSilver' : 'lootCopper');

/** A row's icon at a whole multiple of its pixels, as big as `px` takes. */
function rowIcon(r: LootRow, px: number): string {
  if (r.kind === 'coins') return imWhole(coinIcon(r.copper), px);
  const n = itemIconSide(r.it);
  const side = n * Math.max(1, Math.floor(px / n));
  return `<img src="${itemIcon(r.it)}" alt="" width="${side}" height="${side}">`;
}

/** A row's name: the coins as the money frame shows them, an item in its quality's color, « Sac plein » when the bag can't take it. */
function rowName(r: LootRow): string {
  if (r.kind === 'coins') return `<span class="lnm">${coins(r.copper)}</span>`;
  return `<span class="lnm" style="color:${QC[r.it.quality]}">${esc(r.it.name)}</span>` + (r.full ? '<span class="lful">' + tr('Sac plein') + '</span>' : '');
}

/** A row: its icon in its well (a stack's count on its corner, as the client's loot buttons show it), its name; a click takes it. */
const rowHTML = (r: LootRow, i: number, style: string): string => {
  const q = r.kind === 'item' && r.it.quality !== 'white' && r.it.quality !== 'gray' ? `;--q:${QC[r.it.quality]}` : '';
  const label = r.kind === 'coins' ? tr('Ramasser l’argent') : tr`Ramasser ${r.it.name}${r.count > 1 ? ` ×${r.count}` : ''}`;
  const cnt = r.kind === 'item' && r.count > 1 ? `<b class="cnt">${r.count}</b>` : '';
  return `<button class="lrow${r.kind === 'item' && r.full ? ' full' : ''}${q ? ' q' : ''}" data-lr="${i}" style="${style}${q}" aria-label="${esc(label)}"><span class="lic">${rowIcon(r, 32)}${cnt}</span>${rowName(r)}</button>`;
};

/** The bar running down the window's time, on the frame's bottom band. */
const timer = (style: string): string => `<div class="bar lbar" style="${style}"><i style="width:100%;background:#e8b84a"></i></div>`;

/** The client's loot frame: every part on its area, « Tout ramasser » in a red button under it. */
function framed(f: Art, pile: LootPile): string {
  const A = f.areas;
  const rows = pile.rows.slice(0, FRAME_ROWS).map((r, i) => rowHTML(r, i, at(A[`row${i + 1}`]))).join('');
  const more = pile.rows.length - FRAME_ROWS;
  // The corpse's name under the title band, from the title's left to the close box's right.
  const [tx, ty, , th] = A.title;
  const [cx, , cw] = A.close;
  const sub: Rect = [tx, ty + th + 1, cx + cw - tx, 6];
  const [nx, ny, nw, nh] = A.nav;
  return (
    frameImg(f) +
    ringImg(art('lootSkull').url, A.portrait) +
    frameTitle(A.title, tr('Butin')) +
    `<div class="lsub" style="${at(sub)}">${esc(pile.name)}${more > 0 ? ` <span class="lmore">(+${more})</span>` : ''}</div>` +
    frameX(`data-lootx="1" aria-label="${tr('Fermer')}"`, A.close) +
    rows +
    timer(at(A.nav)) +
    wellButton([nx, ny + nh + 4, nw, 7], tr('Tout ramasser'), 'data-lootall="1"')
  );
}

/** The window as the pile is now (the `loot` change flag). */
export function renderLoot(app: App): void {
  const el = $('lootw');
  const pile = shownPile(app);
  hideTip();
  if (!pile) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const f = frameArt('lootFrame');
  setFramed(el, f, 'ltframed');
  el.innerHTML = framed(f, pile);
  el.hidden = false;
  el.querySelectorAll<HTMLElement>('[data-lr]').forEach((b) => {
    const r = pile.rows[Number(b.dataset.lr)];
    if (r?.kind === 'item') bindTip(app.game, b, r.it);
  });
  updateLootBar(app);
}

/** Each frame: the window's bar runs down with its time (game time, so ×2 halves it), and the pointer wears the purse over what sparkles. */
export function updateLootBar(app: App): void {
  const pile = heldOff(app.game.loot);
  const bar = pile ? document.querySelector<HTMLElement>('#lootw .lbar>i') : null;
  if (pile && bar) bar.style.width = `${Math.max(0, 100 - (pile.t / pile.dur) * 100)}%`;
  $('sc').classList.toggle('loot', onLoot(app));
}

/** Escape: the window hides for this pile (a right click on what sparkles brings it back). True when it was showing. */
export function hideLoot(app: App): boolean {
  const pile = shownPile(app);
  if (!pile) return false;
  app.ui.lootHidden = pile.id;
  renderLoot(app);
  return true;
}

/* ---------- the pointer over what sparkles ---------- */

/** The pointer on the scene, in the canvas's pixels (null: off it). */
let over: { x: number; y: number } | null = null;

/** Is the pointer on what the open pile sparkles over (the road's body, chest or node, a dungeon's fallen: render/zone-scene.ts, arena.ts)? */
const onLoot = (app: App): boolean => !!over && !!heldOff(app.game.loot) && lootSpotAt(over.x, over.y);

/** The window's clicks (delegated) and its hold; on the scene, the pointer followed and the right click that opens the window. */
export function bindLoot(app: App): void {
  const el = $('lootw');
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('[data-lootx]')) {
      hideLoot(app);
      return;
    }
    if (t.closest('[data-lootall]')) {
      app.send({ type: 'lootAll' });
      return;
    }
    const row = t.closest<HTMLElement>('[data-lr]');
    if (row) app.send({ type: 'loot', i: Number(row.dataset.lr) });
  });
  holdOver(el, () => !!shownPile(app));
  const sc = $('sc') as HTMLCanvasElement;
  const signal = lifeSignal();
  sc.addEventListener('pointermove', (e) => {
    const r = sc.getBoundingClientRect();
    over = { x: ((e.clientX - r.left) * sc.width) / r.width, y: ((e.clientY - r.top) * sc.height) / r.height };
  }, { signal });
  sc.addEventListener('pointerleave', () => (over = null), { signal });
  sc.addEventListener('contextmenu', (e) => {
    if (!onLoot(app)) return;
    e.preventDefault();
    app.ui.lootHidden = null;
    renderLoot(app);
  }, { signal });
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  over = null;
});
