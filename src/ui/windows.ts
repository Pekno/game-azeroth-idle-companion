import { tr } from '../i18n/index.ts';
import { petFramed, petClick } from './pet-window.ts';
import { bagFrameId } from '../assets/frames.ts';
import { art, itemIcon, itemIconSide, type Art } from '../assets/index.ts';
import type { Rect } from '../assets/types.ts';
import { bagLayout } from '../sim/bag-cells.ts';
import { wornBags } from '../sim/bags.ts';
import { countOf } from '../sim/player.ts';
import { talentsLocked, talentStart } from '../save/sanitize/tips.ts';
import { roadCells, type RoadCell } from '../sim/road.ts';
import { LOOT_RULES, type Item, type LootRule } from '../sim/types.ts';
import { achClick, achWin, scrollList, takeScroll } from './achievements.ts';
import { advBody, advTabs, bindAdventure, lootHistory } from './adventure.ts';
import { BAG_GAP, BOX_W, planBags } from './bag-layout.ts';
import { charFramed } from './character.ts';
import { uiSay } from './chat.ts';
import { bindLfg, lfgFramed } from './finder.ts';
import { bindBars, closeButton, frameArt, frameClose, setFramed, syncBars } from './frame.ts';
import { toggleGameMenu } from './game-menu.ts';
import { guildFramed } from './guild.ts';
import { bindHelp, helpFramed } from './help.ts';
import { closeInspect, openInspect } from './inspect.ts';
import { closeBgMap, toggleBgMap } from './bg-map.ts';
import { closeUnitMenu } from './unit-menu.ts';
import { letGo } from './hold.ts';
import { askConfirm } from './confirm.ts';
import { closeItemCard, refreshItemCard, replaceQuestion, rightClickCommand } from './item-card.ts';
import { bagCooldowns } from './sweep.ts';
import { $, artImg, at, bagMoney, esc, FRAME_K, frameImg, QC, wearCls } from './kit.ts';
import { onPick } from './dropdown.ts';
import { microDots, renderBagStrip, renderBar, renderMicro } from './menubar.ts';
import { renderQueueIndicator } from './queue-indicator.ts';
import { renderQuestLog } from './quests.ts';
import { calForm, formPlan, shownMonth } from './calendar.ts';
import { dateText, eventName } from '../sim/calendar.ts';
import { startRaidFromUi } from './raid.ts';
import { rel, screenH, screenW } from './screen.ts';
import { bookClick, spellbookFramed } from './spellbook.ts';
import { dropPending, talentClick, talentsFramed } from './talents.ts';
import { bindRoadTips, roadAct, roadDetail, roadSlot } from './town.ts';
import { markTradeButtons } from './trade-buttons.ts';
import { bindTrade, tradeClick, tradeFramed } from './trade.ts';
import { openGuildTab } from './trade-orders.ts';
import type { CraftId } from '../content/types.ts';
import { hideTip, placeTip, showTip } from './tooltip.ts';
import { winShown, winWhy } from './unlocks.ts';
import { nextSort } from './sort.ts';
import type { AdvTab, App, CharTab, GuildSortCol, RecruitSortCol, WinId } from './types.ts';
import { bindGoal, goalWin, openGoal } from './goal.ts';
import type { GoalContext } from './goal-model.ts';
import { bindMap, MAP_K, mapFramed, pickZone, resetMapView } from './worldmap.ts';
import { contentItem, fitSetRows } from './wishlist.ts';
import { lifeSignal } from './life.ts';
import { heroMapZone } from './map-marks.ts';

/**
 * A window the client has no frame for (the Aventure window): in the dialog's border, its title on the dialog's plate
 * astride the top (ui/skin.ts, main.css), its ×, then its body.
 */
const shell = (id: WinId, title: string, body: string) =>
  `<div class="wt"><span class="wtt">${title}</span>${closeButton(id, 'wx')}</div><div class="wb">${body}</div>`;

/* ---------- open / close ---------- */

/**
 * Opens or closes a window. `tab` is the Aventure window's tab to open on; without one it opens on « Butin » in a dungeon
 * (the history is what a run has to show) and on the last tab used in a zone.
 * The world map opens on the zone it is given (`opts.mapZone`: the minimap, M, the micro-button), else on the whole world.
 */
export function toggleWin(app: App, id: WinId, tab?: AdvTab, opts?: { mapZone?: string; goal?: GoalContext }): void {
  const ui = app.ui;
  if (id === 'wBag') {
    ui.bag = !ui.bag;
    if (!ui.bag) ui.bagRoad = null;
    $('wBag').hidden = !ui.bag;
    drawn.delete($('wBag'));
    if (ui.bag) renderWin(app, 'wBag');
    markMicro(app);
    return;
  }
  // In a match the map's key opens the battleground's window instead of the world map.
  if (id === 'wMap' && app.game.mode === 'bg') {
    toggleBgMap(app);
    return;
  }
  if (id === 'wLfg' && app.game.mode !== 'zone') {
    uiSay(app.game.mode === 'bg' ? tr('Tu es déjà dans un champ de bataille.') : tr('Tu es déjà dans un donjon.'));
    return;
  }
  if (id === 'wTalent' && ui.win !== 'wTalent' && talentsLocked(app.game.content, app.game.player.level)) {
    uiSay(tr`Talents : débloqués au niveau ${talentStart(app.game.content)}.`);
    return;
  }
  // A window that is not unlocked yet keeps its key shut too (ui/unlocks.ts).
  if (ui.win !== id && !winShown(app.game, id, app.tips)) {
    uiSay(tr`${id === 'wAch' ? tr('Hauts faits') : id === 'wGuild' ? tr('Guilde') : tr('Recherche de groupe')} : ${winWhy(app.game, id).toLowerCase()}.`);
    return;
  }
  const was = ui.win;
  if (was) $(was).hidden = true;
  // The talent points chosen and not validated are the window's: gone with it.
  if (was === 'wTalent') dropPending(app);
  ui.win = was === id ? null : id;
  if (ui.win) {
    // The world map opens zoomed on the zone it is given (no grow: the state is set before the first draw), else on the whole world.
    if (ui.win === 'wMap') {
      resetMapView();
      ui.mapZoom = !!opts?.mapZone;
      if (opts?.mapZone) ui.mapSel = opts.mapZone;
    }
    // A window opened is drawn afresh (its scroll bars may have missed a scroll while it was hidden).
    drawn.delete($(ui.win));
    if (ui.win === 'wGoal') openGoal(app, opts?.goal ?? 'bar');
    if (ui.win === 'wAdv') ui.advTab = tab ?? (app.game.mode === 'dungeon' ? 'loot' : ui.advTab);
    $(ui.win).hidden = false;
    renderWin(app, ui.win);
  }
  markMicro(app);
}

/** The options `toggleWin` takes for a window: the map opens on the hero's zone. */
export function mapOpts(app: App, id: WinId): { mapZone?: string } | undefined {
  return id === 'wMap' ? { mapZone: heroMapZone(app) ?? undefined } : undefined;
}

export function closeWin(app: App, id: WinId): void {
  if (id === 'wBag') {
    if (app.ui.bag) toggleWin(app, 'wBag');
    return;
  }
  $(id).hidden = true;
  if (id === 'wTalent') dropPending(app);
  if (app.ui.win === id) app.ui.win = null;
  markMicro(app);
}

export function closeAll(app: App): void {
  if (app.ui.win === 'wTalent') dropPending(app);
  if (app.ui.win) $(app.ui.win).hidden = true;
  // The quest giver's frame too (a teleport); the game runs on (its own time ends it, or the return: sim zoneReset).
  $('wGiver').hidden = true;
  letGo();
  closeInspect();
  closeBgMap(app);
  closeUnitMenu();
  app.ui.win = null;
  app.ui.bag = false;
  app.ui.bagRoad = null;
  $('wBag').hidden = true;
  renderQueueIndicator(app);
  hideTip();
  markMicro(app);
}

export function markMicro(app: App): void {
  markTradeButtons(app);
  // A button that glowed for its window glows no more once that one opens.
  renderMicro(app);
  document.querySelectorAll<HTMLElement>('[data-w]').forEach((b) =>
    b.classList.toggle('on', b.dataset.w === app.ui.win || (b.dataset.w === 'wBag' && app.ui.bag)),
  );
}

/** Re-renders the open windows whose content may have changed (the finder re-renders on its own). */
export function refreshWins(app: App): void {
  // The achievements window follows its own `achievements` flag (a row under the pointer stays put meanwhile).
  if (app.ui.win && app.ui.win !== 'wLfg' && app.ui.win !== 'wAch') renderWin(app, app.ui.win);
  if (app.ui.bag) renderWin(app, 'wBag');
  refreshItemCard(app);
  renderBagStrip(app);
  microDots(app);
}

/* ---------- window bodies ---------- */

/**
 * The picked stone's or supply's box needs this much height to read without scrolling (the tallest, a potion's: 239 px):
 * bag-layout.ts has it ride above a stack that has the room for it, else beside the stacks, in a column of its own.
 */
const BOX_H = 240;
/** The margin the bag window keeps from the screen's top and left edges. */
const BAG_MARGIN = 6;
/** What the window's `bottom` is without the outing bar, if it can't be read (no layout): the HUD, 6 px and the bar. */
const BAG_FLOOR = 72;

/**
 * The picked stone or supply (its use, its settings, the way to its rules); nothing picked: '' (no box). An item of the bag has
 * no box (#102, as the client): its tooltip says everything, a right click acts, a drag moves it or, out of the bag, destroys it.
 */
const bagDetail = (app: App): string => (app.ui.bagRoad ? roadDetail(app, app.ui.bagRoad) : '');

/** A stack's count in its slot, like the supplies'. */
const stackCnt = (it: Item | undefined): string => (it && countOf(it) > 1 ? `<b class="cnt">${countOf(it)}</b>` : '');

/** A frame's cells: its `slot1`… areas. */
const cellsIn = (f: Art): number => Object.keys(f.areas).filter((a) => /^slot\d+$/.test(a)).length;

/**
 * A cell of the bags in reading order: the stone or a supply (the backpack's first), else a cell for items (`cell`, as
 * sim/bag-cells.ts counts them) with the index into the bag of the item sitting in it (`bi`, -1: empty).
 */
type BagCell = { road: RoadCell } | { cell: number; bi: number };

/**
 * The bag's cells in order across the frames: the stone and the supplies first, then the cells for items, one per cell of the
 * backpack and of each bag worn (`frames`, in slot order). An item sits in the cell it was put in (bagLayout), so a cell
 * between two items may be empty.
 */
function bagCells(app: App, frames: readonly Art[]): BagCell[] {
  const road = roadCells(app.game);
  const total = frames.reduce((n, f) => n + cellsIn(f), 0);
  const layout = bagLayout(app.game.player.bag, total - road.length);
  return Array.from({ length: total }, (_, i) => (i < road.length ? { road: road[i] } : { cell: i - road.length, bi: layout[i - road.length] ?? -1 }));
}

/**
 * A cell for items on its area `r` of a frame drawn at `k`: the icon at a whole multiple of its pixels, the stack's count, the
 * game's glows. `data-cell` is the cell (what a drag moves from and to, ui/bag-drag.ts), `data-bi` the item's index in the bag
 * (-1: an empty cell), which the clicks and the tooltips read.
 */
function itemCell(app: App, cell: number, bi: number, r: Rect, glows: string, k: number): string {
  const it = bi >= 0 ? app.game.player.bag[bi] : undefined;
  // The icon at a whole multiple of its pixels, as big as the slot takes; a green or better keeps its color's outline.
  const n = it ? itemIconSide(it) : 1;
  const side = n * Math.max(1, Math.floor((r[2] * k) / n));
  const icon = it ? `<img class="bic" src="${itemIcon(it)}" alt="" draggable="false" data-tip="1" style="width:${side}px;height:${side}px">` : '';
  const q = it && it.quality !== 'white' && it.quality !== 'gray' ? `;--q:${QC[it.quality]}` : '';
  const cls = `${q ? ' q' : ''}${it && cell === app.ui.bagDrag ? ' dragging' : ''}${wearCls(it)}`;
  return `<button class="bslot${cls}" data-bi="${bi}" data-cell="${cell}" style="${at(r, k)}${q}" aria-label="${it ? esc(it.name) : tr('Emplacement vide')}">${icon}${stackCnt(it)}${glows}</button>`;
}

/** A bag's icon in the round of its frame's ring, at a whole multiple of its pixels (the ring clips it). */
function bagRing(it: Item, r: Rect, k: number): string {
  const n = itemIconSide(it);
  const side = n * Math.max(1, Math.round((r[2] * k) / n));
  return `<div class="bring" style="${at(r, k)}"><img src="${itemIcon(it)}" alt="" style="width:${side}px;height:${side}px"></div>`;
}

/**
 * One of the bag window's frames, at `k` screen pixels a pixel: the backpack's (« Sac à dos », the money) or a bag's (the
 * client's frame of its size, its icon round in the ring, its name), the cells on their areas (`cells`, the frame's own, lit by
 * the game's glows when hovered or picked) and the × that closes the window.
 */
function bagFrame(app: App, f: Art, k: number, cells: readonly BagCell[], bag: Item | null): string {
  const A = f.areas;
  const glows = artImg(art('slotHighlight'), 'bhl', '', k) + artImg(art('slotChecked'), 'bck', '', k);
  const slots = cells.map((s, j) => {
    const r = A[`slot${j + 1}`];
    return 'road' in s ? roadSlot(app, s.road, r, glows, k) : itemCell(app, s.cell, s.bi, r, glows, k);
  }).join('');
  // The title in the frame's own width: 14 px at the usual scale, smaller for a long name (Friz Quadrata is about 0.6 em a letter).
  const name = bag ? bag.name : tr('Sac à dos');
  const font = `font-size:${Math.max(8, Math.min(Math.round((14 * k) / FRAME_K), Math.floor((A.title[2] * k) / (name.length * 0.6))))}px`;
  return (
    `<div class="bframe" style="width:${f.width * k}px;height:${f.height * k}px">${bag ? bagRing(bag, A.portrait, k) : ''}${frameImg(f, k)}` +
    `<div class="btitle" style="${at(A.title, k)};${font}"><span>${esc(name)}</span></div>${frameClose('wBag', A.close, k)}` +
    `${slots}${bag ? '' : `<div class="bmoney" style="${at(A.money, k)}">${bagMoney(app.game.player.gold)}</div>`}</div>`
  );
}

/**
 * One slot of the main menu bar's bag strip (ui/menubar.ts; the bag window has no bag bar of its own since 2026-11-10: the strip
 * shows the same bags right under it): a worn bag's icon (its tooltip is the item's) or an empty slot (its tooltip says where to
 * find a bag), with the game's glows at `k` screen pixels a pixel. The strip's picture already has the wells and their empty
 * bags, so the cell is the icon and the glows alone. `room` is the icon's room, in screen pixels. Worn bags are never taken
 * off: a click opens the bag window.
 */
export function bagSlotCell(app: App, j: number, k: number, room: number, extra = ''): string {
  const b = app.game.player.bags[j];
  const glows = artImg(art('slotHighlight'), 'bhl', '', k) + artImg(art('slotChecked'), 'bck', '', k);
  if (!b) return `<div class="bsl empty" data-btip="empty" aria-label="${tr`Emplacement de sac vide`}"${extra}>${glows}</div>`;
  const n = itemIconSide(b);
  const side = n * Math.max(1, Math.floor(room / n));
  return `<div class="bsl" data-bag="${j}" data-tip="1" aria-label="${esc(b.name)}"${extra}><img class="bic" src="${itemIcon(b)}" alt="" style="width:${side}px;height:${side}px">${glows}</div>`;
}

/**
 * The left edge of the room the bag window has, in screen pixels: its margin from the screen's left, or, while the Town window is
 * open (it stands at the left, `.win.town`), a gap right of its edge: the bag frames never cover it (issue #67).
 */
const bagLeft = (): number => {
  const town = $('wTown');
  return town.hidden ? BAG_MARGIN : Math.max(BAG_MARGIN, Math.ceil(rel(town).r) + BAG_GAP);
};

/** The window's right margin (`.win.bag{right:8px}`), in screen pixels. */
const BAG_RIGHT = 8;

/** The room the bag window has above its floor, in screen pixels: from its `bottom` (the HUD, the outing bar when it shows) up to the top margin. */
const bagAvail = (el: HTMLElement): number => {
  const bottom = parseFloat(getComputedStyle(el).bottom);
  return screenH() - BAG_MARGIN - (Number.isFinite(bottom) ? bottom : BAG_FLOOR);
};

/**
 * The bag window as the game's containers: the backpack's frame and one client frame per bag worn, in slot order (bag-layout.ts
 * stacks them upward from the bottom right, a new column to the left where the screen runs out), and the picked stone's or supply's box
 * above the first stack with room for it, else beside them. Its cells flow across the frames in order. The bags worn show on the
 * main menu bar's strip, right under the window (ui/menubar.ts).
 */
function bagWindow(app: App, avail: number): string {
  const g = app.game;
  const worn = wornBags(g);
  const frames = [frameArt('bagFrame'), ...worn.map((b) => frameArt(bagFrameId(b.slots!)))];
  // Block 0 is the backpack, then the bags.
  const detail = bagDetail(app);
  const plan = planBags({ heights: frames.map((f) => f.height), frameW: frames[0].width, avail, width: screenW() - BAG_RIGHT - bagLeft(), box: detail ? BOX_H : 0 });
  const cells = bagCells(app, frames);
  let from = 0;
  const blocks = frames.map((f, i) => {
    const own = cells.slice(from, from + cellsIn(f));
    from += own.length;
    return bagFrame(app, f, plan.k, own, i ? worn[i - 1] : null);
  });
  const box = detail ? `<div class="bdet" style="width:${BOX_W}px;max-height:${plan.boxMax}px">${detail}</div>` : '';
  app.ui.bagAvail = avail;
  app.ui.bagLeft = bagLeft();
  return plan.columns.map((c, i) => `<div class="bcol">${c.map((b) => blocks[b]).join('')}${i === plan.boxColumn ? box : ''}</div>`).join('');
}

/**
 * The room above the bag window's floor moves with the outing bar (it shows in the zone, not in a dungeon or in the Town), and
 * the room to its left with the Town window (open or shut): the window is laid out again when either does, and (`force`) when
 * the screen's width changes (it flows its columns across it).
 */
export function reflowBag(app: App, force = false): void {
  const el = $('wBag');
  if (app.ui.bag && !el.hidden && (force || bagAvail(el) !== app.ui.bagAvail || bagLeft() !== app.ui.bagLeft)) renderWin(app, 'wBag');
}

/**
 * What each window last drew (its markup, and for the world map what its canvas paints too): a change flag that changes
 * nothing a window shows (a kill, a loot, a guild member coming online) leaves it alone, as a rebuild replaces the box under
 * the pointer and a click in between is lost. A window opened forgets it (`toggleWin`), so it is always drawn on opening.
 */
const drawn = new WeakMap<HTMLElement, string>();

/** True when `el` already shows exactly this: the markup is left as it is (its listeners, its scrolls and its focus with it). */
function unchanged(el: HTMLElement, key: string): boolean {
  if (drawn.get(el) === key && el.firstElementChild) return true;
  drawn.set(el, key);
  return false;
}

/** Opens a window on a tab, and only re-renders it when it is already open (toggleWin would close it). */
export function showWin(app: App, id: WinId): void {
  if (app.ui.win === id) renderWin(app, id);
  else toggleWin(app, id);
}

export function renderWin(app: App, id: WinId): void {
  renderWinBody(app, id);
}

function renderWinBody(app: App, id: WinId): void {
  const el = $(id);
  if (id === 'wQuest') {
    renderQuestLog(app, el);
    return;
  }
  if (id === 'wBag') {
    const html = bagWindow(app, bagAvail(el));
    if (unchanged(el, html)) return;
    el.innerHTML = html;
    hookTips(app, el);
    bindRoadTips(app, el);
    bagCooldowns(app);
    return;
  }
  // A framed window keeps its lists’ scroll across a re-render (members coming online, a pick), the dialog's body its own.
  const kept = [...el.querySelectorAll<HTMLElement>('.qscroll')].map((s) => [s.className, s.scrollTop] as const);
  const bodyTop = el.querySelector<HTMLElement>('.wb')?.scrollTop ?? 0;
  if (id === 'wMap') {
    const f = frameArt('mapFrame');
    setFramed(el, f, 'mframed', MAP_K);
    const html = mapFramed(app, f);
    const g = app.game;
    const key = `${html}|${g.player.zone}|${g.player.level}|${g.gearScore()}|${app.ui.mapSel}|${app.ui.mapZoom}`;
    if (unchanged(el, key)) return;
    el.innerHTML = html;
    bindMap(app, () => renderWin(app, 'wMap'));
  } else if (id === 'wAch') {
    const html = achWin(app);
    if (unchanged(el, html)) {
      scrollList(app, el, takeScroll());
      return;
    }
    el.innerHTML = html;
  } else if (id === 'wGoal') {
    const html = goalWin(app);
    if (unchanged(el, html)) return;
    el.innerHTML = html;
    bindGoal(app, el, () => renderWin(app, 'wGoal'), () => closeWin(app, 'wGoal'));
  } else if (id === 'wAdv') {
    const loot = app.ui.advTab === 'loot';
    const html = shell(id, tr('Aventure'), loot ? lootHistory(app) : advBody(app)) + advTabs(app);
    if (unchanged(el, html)) return;
    el.innerHTML = html;
    if (!loot) bindAdventure(app, el, () => renderWin(app, 'wAdv'));
    bindRoadTips(app, el);
  } else {
    const [frame, cls, html] = FRAMED[id];
    const f = frameArt(frame);
    setFramed(el, f, cls);
    const body = html(app, f);
    if (unchanged(el, body)) {
      if (id === 'wTrade') markTradeButtons(app);
      return;
    }
    el.innerHTML = body;
  }
  for (const [cls, top] of kept) {
    const s = el.querySelector<HTMLElement>(`.${cls.split(' ').slice(0, 2).join('.')}`);
    if (s) s.scrollTop = top;
  }
  const wb = el.querySelector<HTMLElement>('.wb');
  if (wb && bodyTop) wb.scrollTop = bodyTop;
  if (id === 'wAch') scrollList(app, el, takeScroll());
  if (id === 'wChar') fitSetRows(el);
  bindBars(el);
  syncBars(el);
  if (id === 'wLfg') bindLfg(app);
  if (id === 'wHelp')
    bindHelp(app, el, () => renderWin(app, 'wHelp'), (lesson) => {
      // Aide gives the screen to the lesson and comes back when it is over.
      closeWin(app, 'wHelp');
      if (!app.lesson(lesson, { replay: true, after: () => toggleWin(app, 'wHelp') })) toggleWin(app, 'wHelp');
    });
  if (id === 'wTrade') {
    bindTrade(app, el, () => renderWin(app, 'wTrade'));
    markTradeButtons(app);
  }
  hookTips(app, el);
  // The guild's name, once it is founded (the recruits of the guild-to-be have none to give).
  const gn = id === 'wGuild' ? (document.getElementById('gname') as HTMLInputElement | null) : null;
  if (gn) {
    gn.addEventListener('change', () => app.send({ type: 'renameGuild', name: gn.value }));
    gn.addEventListener('keydown', (e) => e.stopPropagation());
  }
  // The note of a member or a former member: kept on Enter and on blur, when it changed (the `change` event); Enter leaves the field.
  if (id === 'wGuild') {
    el.querySelectorAll<HTMLInputElement>('.gnote').forEach((inp) => {
      inp.addEventListener('change', () => app.send({ type: 'setMemberNote', name: inp.dataset.note!, note: inp.value }));
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') inp.blur();
      });
    });
  }
  // The profession filter of the roster and « Recrutement » tabs.
  const gp = id === 'wGuild' ? document.getElementById('gprof') : null;
  onPick(gp, (v) => {
    app.ui.guildProf = v || null;
    renderGuild(app);
  });
  // The calendar's creation form: a change of raid or hour redraws the pane, so the expected sign-ups stay live.
  if (id === 'wGuild') {
    // Changing the type resets the second dropdown (the pane redraws with the other kind's count).
    onPick(document.getElementById('calkind'), (v) => ((calForm(app).kind = v === 'bg' ? 'bg' : 'raid'), (app.ui.calForm.raid = ''), (app.ui.calForm.bg = ''), renderGuild(app, true)));
    onPick(document.getElementById('calbg'), (v) => ((calForm(app).bg = v), renderGuild(app, true)));
    onPick(document.getElementById('calraid'), (v) => ((calForm(app).raid = v), renderGuild(app, true)));
    onPick(document.getElementById('calhour'), (v) => ((calForm(app).hour = v), renderGuild(app, true)));
    // The raid's loot rule (the guild's « Calendrier » tab).
    onPick(document.getElementById('glootrule'), (v) => {
      if (LOOT_RULES.includes(v as LootRule)) app.send({ type: 'setLootRule', rule: v as LootRule });
      renderWin(app, 'wGuild');
    });
  }
}

/** Draws the guild window again; a new tab or pick starts its pane (and a new tab its list) from the top. */
function renderGuild(app: App, paneOnly = false): void {
  renderWin(app, 'wGuild');
  const el = $('wGuild');
  for (const cls of paneOnly ? ['gpane'] : ['gpane', 'glist']) {
    const s = el.querySelector<HTMLElement>(`.qscroll.${cls}`);
    if (s) s.scrollTop = 0;
  }
  syncBars(el);
}

/** The windows on a frame of their own: the client's frame, their own class (main.css lays their parts out) and their content. */
const FRAMED: Record<'wChar' | 'wGuild' | 'wLfg' | 'wSpell' | 'wTalent' | 'wTrade' | 'wHelp' | 'wPet', [frame: string, cls: string, html: (app: App, f: Art) => string]> = {
  wChar: ['charFrame', 'cframed', charFramed],
  wGuild: ['guildFrame', 'gframed', guildFramed],
  wLfg: ['lfgFrame', 'lframed', lfgFramed],
  wSpell: ['spellBookFrame', 'sframed', spellbookFramed],
  wTalent: ['talentFrame', 'tlframed', talentsFramed],
  wTrade: ['tradeFrame', 'trframed', tradeFramed],
  wHelp: ['questLog', 'hframed', helpFramed],
  wPet: ['tradeFrame', 'pframed', petFramed],
};

/* ---------- tooltips inside windows ---------- */

function tipItem(app: App, x: Element): Item | undefined {
  const p = app.game.player;
  // A bag worn, on the bag bar.
  const worn = x.closest<HTMLElement>('[data-bag]');
  if (worn) return p.bags[Number(worn.dataset.bag)] ?? undefined;
  const bs = x.closest<HTMLElement>('[data-bi]');
  if (bs) return p.bag[Number(bs.dataset.bi)];
  const slot = x.closest<HTMLElement>('[data-slot]');
  if (slot) return p.equipment[slot.dataset.slot as keyof typeof p.equipment];
  const log = x.closest<HTMLElement>('[data-log]');
  if (log) return app.game.lootLog[Number(log.dataset.log)]?.item;
  // A piece of the Dungeon Set: the one worn, else its template.
  const pc = x.closest<HTMLElement>('[data-pid]');
  if (pc) return Object.values(p.equipment).find((e) => e?.id === pc.dataset.pid) ?? contentItem(app.game, pc.dataset.pid!) ?? undefined;
  return undefined;
}

/** The tooltip of an empty slot of the bag bar. */
const EMPTY_BAG_TIP = '<div style="color:#fff;font-weight:700;font-size:14px">' + tr('Emplacement de sac') + '</div><div>' + tr('Achète un sac aux Fournitures de la ville, ou trouves-en un sur la route.') + '</div>';

/** Item tooltips on a window's `[data-tip]` parts (its slots, its bag, its log, a content item's `[data-pid]`), and the bag bar's empty slots'. */
export function hookTips(app: App, root: Element): void {
  root.querySelectorAll('[data-btip]').forEach((x) => {
    x.addEventListener('pointerenter', () => placeTip(EMPTY_BAG_TIP, x));
    x.addEventListener('pointerleave', hideTip);
  });
  // The item is read when the pointer enters, not when the window is drawn: a window whose markup did not change is not redrawn.
  root.querySelectorAll('[data-tip]').forEach((x) => {
    x.addEventListener('pointerenter', () => {
      const it = tipItem(app, x);
      if (it) showTip(app.game, it, x);
    });
    x.addEventListener('pointerleave', hideTip);
  });
}

/* ---------- clicks (delegated on the screen) ---------- */

export function bindWindowClicks(app: App): void {
  // A right click uses what is under it, as in the game: the hearthstone, a potion (drunk), the food or the drink (eaten now, on the
  // walk: zone.ts eatByHand), a bag item (sold at the innkeeper's, else equipped, used or learned: ui/item-card.ts rightClickCommand).
  // Over an enchantment, the client's question first.
  $('screen').addEventListener('contextmenu', (e) => {
    // In the spellbook, a right click puts a picked spell down again.
    if ((e.target as Element).closest('#wSpell')) {
      e.preventDefault();
      if (app.ui.pick) {
        app.ui.pick = null;
        renderBar(app);
        renderWin(app, 'wSpell');
      }
      return;
    }
    const cell = (e.target as Element).closest<HTMLElement>('[data-road="hearth"], [data-road="potion"], [data-road="mana"], [data-road="food"], [data-road="drink"], [data-bi]');
    if (!cell) return;
    e.preventDefault();
    if (cell.dataset.road === 'hearth') app.send({ type: 'hearth' });
    else if (cell.dataset.road === 'potion') app.send({ type: 'drinkPotion' });
    else if (cell.dataset.road === 'mana') app.send({ type: 'drinkPotion', kind: 'mana' });
    else if (cell.dataset.road === 'food' || cell.dataset.road === 'drink') app.send({ type: 'eat', kind: cell.dataset.road as 'food' | 'drink' });
    else {
      const i = Number(cell.dataset.bi);
      const cmd = rightClickCommand(app.game, i);
      if (!cmd) return;
      closeItemCard();
      const ask = cmd.type === 'useItem' ? replaceQuestion(app.game, i) : null;
      if (ask) {
        // The answer comes later: the item is found again by itself, wherever the bag has moved it meanwhile.
        const it = app.game.player.bag[i];
        askConfirm(ask, () => {
          const at = app.game.player.bag.indexOf(it);
          if (at >= 0) app.send({ type: 'useItem', bagIndex: at, replace: true });
        });
      } else app.send(cmd);
    }
    hideTip();
  }, { signal: lifeSignal() });
  $('screen').addEventListener('click', (e) => {
    const target = e.target as Element;
    const g = app.game;
    const close = target.closest<HTMLElement>('[data-close]');
    if (close) {
      closeWin(app, close.dataset.close as WinId);
      hideTip();
      return;
    }
    // The micro menu's buttons, and the bag strip's cells and backpack (all open the bag window), the Game Menu's one.
    const mb = target.closest<HTMLElement>('.mbtn, [data-w]');
    if (mb) {
      hideTip();
      if (mb.dataset.w) toggleWin(app, mb.dataset.w as WinId, undefined, mapOpts(app, mb.dataset.w as WinId));
      else if (mb.dataset.menu) toggleGameMenu();
      return;
    }
    // The spellbook's tabs, cells and page arrows.
    if (target.closest('#wSpell') && bookClick(app, target, () => renderWin(app, 'wSpell'))) return;
    // The talent window's talents, tabs and buttons.
    if (target.closest('#wTalent') && talentClick(app, target, () => renderWin(app, 'wTalent'))) return;
    // The trade-skill window's tabs, rows, quantity and buttons.
    if (target.closest('#wTrade') && tradeClick(app, target, () => renderWin(app, 'wTrade'))) return;
    // The pet window's rows and its tame button.
    if (target.closest('#wPet') && petClick(app, target, () => renderWin(app, 'wPet'))) return;
    // The hero's pet frame opens the pet window (a hunter's: a warlock's demon has none).
    if (target.closest('#petf') && g.player.cls === 'Chasseur') {
      hideTip();
      toggleWin(app, 'wPet');
      return;
    }
    // The achievements window's categories, tabs and rows.
    if (target.closest('#wAch') && achClick(app, target, () => renderWin(app, 'wAch'))) return;
    // The outing bar's gear alone opens the outing's rules (the Aventure window); its + and − (data-act) stretch or cut the
    // outing under way, in the branch below. The rest of the bar is inert; its markers carry tooltips (ui/outing.ts), no titles.
    if (target.closest('.tgoal')) {
      hideTip();
      toggleWin(app, 'wGoal', undefined, { goal: 'bar' });
      return;
    }
    if (target.closest('.tgear')) {
      hideTip();
      toggleWin(app, 'wAdv', 'rules');
      return;
    }
    // The stone or a supply: its box, with its settings (Utiliser is in the stone's; a right click uses it too).
    const rd = target.closest<HTMLElement>('[data-road]');
    if (rd) {
      const c = rd.dataset.road as RoadCell;
      app.ui.bagRoad = app.ui.bagRoad === c ? null : c;
      // The box says it now; the slot under the pointer is redrawn, so its tooltip would stay.
      hideTip();
      renderWin(app, 'wBag');
      return;
    }
    // A bag item has no box (#102): a press picks it up (ui/bag-drag.ts), a right click acts. A click puts the stone's box away.
    if (target.closest('[data-bi]')) {
      if (app.ui.bagRoad) {
        app.ui.bagRoad = null;
        renderWin(app, 'wBag');
      }
      return;
    }
    // The wishlist's stars and buttons (the Dungeon Set's block, the item's card): the views follow the `inventory` flag.
    const wb = target.closest<HTMLElement>('[data-wish]');
    if (wb) {
      const id = wb.dataset.wish!;
      app.send({ type: g.player.wishlist.includes(id) ? 'unwish' : 'wish', item: id });
      hideTip();
      return;
    }
    const a = target.closest<HTMLElement>('[data-act]');
    if (a) {
      // The Aventure window's rows: drawn again after any of them (a setting that only raises `save` redraws nothing).
      const adv = !!a.closest('#wAdv') && app.ui.win === 'wAdv';
      // The road's controls: the hearthstone, the steppers, the innkeeper's window.
      if (roadAct(app, a)) {
        if (adv) renderWin(app, 'wAdv');
        return;
      }
      const act = a.dataset.act;
      if (act === 'autoEq') {
        app.send({ type: 'setAutoEquip', on: !g.player.autoEquip });
        renderWin(app, 'wChar');
      } else if (act === 'autoBuffs') {
        app.send({ type: 'setAutoBuffs', on: !g.player.autoBuffs });
        renderWin(app, 'wChar');
      } else if (act === 'autoTravel') {
        app.send({ type: 'setAutoTravel', on: !g.settings.autoTravel });
        renderWin(app, 'wMap');
      } else if (act === 'autoAccept') app.send({ type: 'setAutoAccept', on: !g.settings.autoAccept });
      else if (act === 'wishFirst') app.send({ type: 'setWishFirst', on: !g.settings.wishFirst });
      else if (act === 'hideOffline') {
        app.send({ type: 'setHideOffline', on: !g.settings.hideOffline });
        renderWin(app, 'wGuild');
      } else if (act === 'awayDungeons') app.send({ type: 'setAwayDungeons', on: !g.settings.awayDungeons });
      // The Town's « Fabrication » (the trade window).
      else if (act === 'orderOpen') {
        hideTip();
        openGuildTab(app, a.dataset.craft as CraftId, a.dataset.member!);
        if (app.ui.win !== 'wTrade') toggleWin(app, 'wTrade');
        else renderWin(app, 'wTrade');
      } else if (act === 'openTrade') {
        hideTip();
        if (app.ui.win !== 'wTrade') toggleWin(app, 'wTrade');
      }
      // « Aventure » in the bag's boxes: the outing's rules.
      else if (act === 'openAdv') {
        hideTip();
        if (app.ui.win !== 'wAdv') toggleWin(app, 'wAdv', 'rules');
        else {
          app.ui.advTab = 'rules';
          renderWin(app, 'wAdv');
        }
      }
      if (adv) renderWin(app, 'wAdv');
      return;
    }
    const zb = target.closest<HTMLElement>('[data-zone]');
    if (zb) {
      pickZone(app, zb.dataset.zone!);
      renderWin(app, 'wMap');
      return;
    }
    if (target.closest('[data-mapzoom]')) {
      resetMapView();
      app.ui.mapZoom = false;
      renderWin(app, 'wMap');
      return;
    }
    // A flight master's icon on the map (a flight from the Town: sim zone.ts), « Y aller » and « Rester ici » close the windows: the choice is made.
    const tv = target.closest<HTMLElement>('[data-travel]');
    if (tv) {
      app.send({ type: 'travel', zoneId: tv.dataset.travel! });
      closeAll(app);
      return;
    }
    // The guild window's tabs, and « Lancer le raid » (the guild's raid panel, the finder's raid tab).
    const gt = target.closest<HTMLElement>('[data-gtab]');
    if (gt) {
      app.ui.guildTab = gt.dataset.gtab === 'calendar' ? 'calendar' : gt.dataset.gtab === 'recruit' ? 'recruit' : gt.dataset.gtab === 'rank' ? 'rank' : 'roster';
      if (app.ui.guildTab === 'calendar') Object.assign(app.ui, { calMonth: null, calDay: null, calView: 'day' });
      renderGuild(app);
      return;
    }
    // A guild header sorts its tab (the roster's or the recruit tab's own order): the numbers best first, names and classes A to Z; a second click reverses.
    const so = target.closest<HTMLElement>('[data-gsort]');
    if (so) {
      if (app.ui.guildTab === 'recruit') app.ui.recruitSort = nextSort(app.ui.recruitSort, so.dataset.gsort as RecruitSortCol, ['name', 'cls']);
      else app.ui.guildSort = nextSort(app.ui.guildSort, so.dataset.gsort as GuildSortCol, ['name', 'cls']);
      renderGuild(app);
      return;
    }
    const insp = target.closest<HTMLElement>('[data-inspect]');
    if (insp) {
      openInspect(app, insp.dataset.inspect!, insp.dataset.inspectTab === 'profile' ? 'profile' : undefined);
      return;
    }
    const ct = target.closest<HTMLElement>('[data-ctab]');
    if (ct) {
      app.ui.charTab = (ct.dataset.ctab ?? 'doll') as CharTab;
      renderWin(app, 'wChar');
      return;
    }
    const ab = target.closest<HTMLElement>('[data-advtab]');
    if (ab) {
      app.ui.advTab = ab.dataset.advtab === 'loot' ? 'loot' : 'rules';
      renderWin(app, 'wAdv');
      return;
    }
    const tk = target.closest<HTMLButtonElement>('[data-talk]');
    if (tk) {
      if (!tk.disabled) app.send({ type: 'talkCourted' });
      return;
    }
    const rg = target.closest<HTMLButtonElement>('[data-raidgo]');
    if (rg) {
      if (!rg.disabled) startRaidFromUi(app, rg.dataset.raidgo!);
      return;
    }
    // The calendar tab: « ‹ » and « › » page the month, a day picks itself (the month shown stays, a neighbour's day included).
    const cm = target.closest<HTMLElement>('[data-calmonth]');
    if (cm) {
      const cur = shownMonth(app);
      const i = cur.y * 12 + cur.m + Number(cm.dataset.calmonth);
      app.ui.calMonth = { y: Math.floor(i / 12), m: i % 12 };
      renderGuild(app, true);
      return;
    }
    const cd = target.closest<HTMLElement>('[data-calday]');
    if (cd) {
      app.ui.calMonth = shownMonth(app);
      app.ui.calDay = cd.dataset.calday!;
      app.ui.calView = 'day';
      renderGuild(app, true);
      return;
    }
    // The calendar's pane: the form, « Planifier », « Annuler » (asks first), the DKP view and « Retour ».
    const calAct = target.closest<HTMLElement>('[data-calplan],[data-calrep],[data-calgo],[data-calback],[data-calcancel],[data-caldkp],[data-nightstop]');
    if (calAct) {
      const d = calAct.dataset;
      if (d.calplan !== undefined) app.ui.calView = 'form';
      else if (d.calrep !== undefined) calForm(app).repeat = !calForm(app).repeat;
      else if (d.caldkp !== undefined) app.ui.calView = 'dkp';
      else if (d.nightstop !== undefined) app.send({ type: 'nightStop' });
      else if (d.calback !== undefined) app.ui.calView = 'day';
      else if (d.calgo !== undefined) {
        if ((calAct as HTMLButtonElement).disabled) return;
        const f = formPlan(app);
        app.send({ type: 'planEvent', kind: f.kind, ...(f.kind === 'bg' ? { bg: f.bg } : { raidId: f.raidId }), at: f.at, tz: f.tz, repeat: f.repeat });
        app.ui.calView = 'day';
      } else if (d.calcancel !== undefined) {
        const ev = app.game.player.calendar.events.find((e) => e.id === Number(d.calcancel));
        const label = ev && (ev.kind === 'bg' ? tr`la soirée JcJ ${eventName(app.game, ev)}` : eventName(app.game, ev));
        if (!ev || !label) return;
        askConfirm(tr`Annuler ${esc(label)} du ${esc(dateText(ev.at, ev.tz))} ?`, () => app.send({ type: 'cancelEvent', id: ev.id }));
        return;
      }
      renderGuild(app, true);
      return;
    }
    const gs = target.closest<HTMLElement>('[data-gsel]');
    if (gs) {
      app.ui.guildSel = app.ui.guildSel === gs.dataset.gsel ? null : gs.dataset.gsel!;
      renderGuild(app, true);
      return;
    }
    // « Classement »'s rows (not `data-rsel`, the recruit tab's).
    const ks = target.closest<HTMLElement>('[data-ksel]');
    if (ks) {
      app.ui.rankSel = ks.dataset.ksel!;
      renderGuild(app, true);
      return;
    }
    const rs = target.closest<HTMLElement>('[data-rsel]');
    if (rs) {
      app.ui.recruitSel = app.ui.recruitSel === rs.dataset.rsel ? null : rs.dataset.rsel!;
      renderGuild(app, true);
      return;
    }
    const iv = target.closest<HTMLElement>('[data-invite]');
    if (iv) {
      app.send({ type: 'inviteContact', name: iv.dataset.invite! });
      return;
    }
    const fg = target.closest<HTMLElement>('[data-forget]');
    if (fg) {
      app.send({ type: 'forgetContact', name: fg.dataset.forget! });
      app.ui.recruitSel = null;
      return;
    }
    const trow = target.closest<HTMLElement>('[data-train]');
    if (trow) {
      app.send({ type: 'trainMember', name: trow.dataset.train!, ...(trow.dataset.kind === 'pvp' ? { kind: 'pvp' as const } : {}) });
      return;
    }
    const au = target.closest<HTMLElement>('[data-audit]');
    if (au) {
      app.send({ type: 'toggleAudit', name: au.dataset.audit! });
      return;
    }
    const ti = target.closest<HTMLElement>('[data-titularise]');
    if (ti) {
      app.send({ type: 'titularise', name: ti.dataset.titularise! });
      return;
    }
    const cp = target.closest<HTMLElement>('[data-comp]');
    if (cp) {
      app.send({ type: 'toggleCompanion', name: cp.dataset.comp! });
      return;
    }
    const kk = target.closest<HTMLElement>('[data-kick]');
    if (kk) app.send({ type: 'kickMember', name: kk.dataset.kick! });
  }, { signal: lifeSignal() });
}
