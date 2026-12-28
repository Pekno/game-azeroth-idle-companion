import { tr } from '../i18n/index.ts';
import type { Rect } from '../assets/types.ts';
import { art, professionIcon, spellIcon, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { lineOf } from '../content/index.ts';
import { PROFESSIONS, type SpellDef, type TotemElement } from '../content/types.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { heroForm, playedBar } from '../sim/trainer.ts';
import type { Game } from '../sim/game.ts';
import { nextRank, professionOf, professionSlots, profName, rankIndex, rankName } from '../sim/professions.ts';
import { craftDef, craftName, craftNextRank, craftsOf, craftState, specName as craftSpecName } from '../sim/crafting.ts';
import { activePosture, NO_POSTURE, postureDef, wantedPosture } from '../sim/posture.ts';
import { HAND_FR, poisonEnchantOf, poisonHands, poisonsDef, wantedPoisons, type PoisonHand } from '../sim/poisons.ts';
import { totemsDef, wantedTotems } from '../sim/totems.ts';
import { CONFIG } from '../sim/config.ts';
import { money } from '../sim/text.ts';
import { frameClose, frameTitle, ringImg } from './frame.ts';
import { artImg, at, esc, frameImg } from './kit.ts';
import { renderBar } from './menubar.ts';
import { classTabs } from '../sim/talents.ts';
import { autoPick, NONE_TIP, waitingWhy } from './posture-model.ts';
import { bookCells, bookFoot, bookTabs, cellRect, FOOT_RECT, pages, poisonLayout, poisonPages, totemPages, type BookCell, type BookTab, type PoisonRow, type TotemRow } from './spellbook-model.ts';
import type { App } from './types.ts';

/*
 * The spellbook (K, or P), on the client's spellbook panel. The tabs sit in its stone band: « Général » (every learned spell the world
 * files under no tree: a stopgap until the importer fills `ClassSpellLine.tree`), a tab per talent tree that holds a learned spell,
 * the class's totems (the shaman's), poisons (the rogue's) and « Métiers ». A spell page is a grid of 2 × 6 cells of learned spells
 * (ui/spellbook-model.ts `bookCells`): the icon, the French name, then « Rang N », « Passif », the use or a posture's badge. A click
 * picks a rotation spell up (the next click on a bar slot places it) and a drag drops it on the bar (ui/spell-drag.ts); a posture's
 * cell adopts it. The foot strip says what is picked, an empty bar, the posture or the hint. Every cell carries `data-spell`
 * (ui/spell-tip.ts draws its tooltip: the numbers at the hero's stats). The bar is the editor.
 */

type Area = Parameters<typeof at>[0];

/** A rectangle of `spellbook-model.ts`'s grid, which is in the window's own pixels (the frame is 351 wide): the frame's areas are in thirds of them (`at`'s FRAME_K). */
const atPx = (r: Rect): string => at(r, 1);

/** A posture cell's badge: « Active », « Incantation » while its cast runs, « En attente » behind a fight; '' when it is none of them. */
export function postureBadge(g: Game, line: string): string {
  if (activePosture(g) === line) return tr('Active');
  const z = g.zone;
  if (z.cast && z.cast.line === line) return z.phase === 'cast' ? tr('Incantation') : tr('En attente');
  return '';
}

/** One cell of a spell page, on its grid rectangle. */
function cellHTML(app: App, c: BookCell, i: number): string {
  const g = app.game;
  const pick = app.ui.pick;
  const picked = !!pick && 'line' in pick && pick.line === c.line.line;
  let sub = esc(c.sub);
  let attrs = '';
  if (c.kind === 'rotation') attrs = ` data-pick="${esc(c.line.line)}"`;
  else if (c.kind === 'posture') {
    const badge = postureBadge(g, c.line.line);
    sub = badge ? `<span class="bbadge${badge === 'Active' ? ' on' : ''}">${badge}</span>` : '';
    attrs = ` data-book="posture" data-val="${esc(c.line.line)}"`;
  }
  // A racial passive has no spell to hover: its name and text are its tooltip, and it is neither dragged nor picked.
  const inert = c.racial && c.kind === 'passive';
  const spellAttr = inert ? ` data-stip="${esc(tr`${c.line.fr} : ${c.racial!.text}`)}"` : ` data-spell="${esc(c.line.line)}"`;
  const chk = c.slot !== null ? `<i class="bchk">${c.slot + 1}</i>` : '';
  return (
    `<div class="bcell ${c.kind}${c.slot !== null ? ' onbar' : ''}${picked ? ' picked' : ''}" style="${atPx(cellRect(i))}"${spellAttr}${attrs} tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}<img class="px" src="${spellIcon(c.spell)}" alt=""></span>` +
    `<span class="bname">${esc(c.line.fr)}</span><span class="bsub">${sub}</span>${chk}</div>`
  );
}

/** A row of the posture choice, for the foot's buttons. */
function postureButtons(g: Game): string {
  const def = postureDef(g.content, g.player.cls)!;
  const p = g.player;
  const btn = (val: string, label: string, mine: boolean, tip: string): string =>
    mine
      ? `<button class="bact on" disabled data-stip="${esc(tip)}" aria-label="${tr`${label} (choix actuel)`}">${tr`Choisi`}</button>`
      : `<button class="bact" data-book="posture" data-val="${esc(val)}" data-stip="${esc(tip)}" aria-label="${label}">${label}</button>`;
  return btn('', tr('Par défaut'), p.posture === null, autoPick(g).tip) + (def.required ? '' : btn(NO_POSTURE, tr('Aucune'), p.posture === NO_POSTURE, NONE_TIP));
}

/** A state badge in a cell's `.bsub`. */
const badgeHTML = (text: string, tip = ''): string => `<span class="bbadge${text === tr('Choisi') ? ' on' : ''}"${tip ? ` data-stip="${esc(tip)}"` : ''}>${text}</span>`;

/** A choice cell of the totems and poisons tabs: the click is the choice (`data` holds the `data-book` attributes), the state a badge. */
function choiceCell(rect: Rect, o: { cls: string; attrs: string; data: string; icon: SpellDef | null; name: string; sub: string; label: string }): string {
  const icon = o.icon ? `<img class="px" src="${spellIcon(o.icon)}" alt="">` : '';
  return (
    `<div class="bcell ${o.cls}" style="${atPx(rect)}"${o.attrs}${o.data} aria-label="${esc(o.label)}" tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}${icon}</span>` +
    `<span class="bname">${esc(o.name)}</span><span class="bsub">${o.sub}</span></div>`
  );
}

/** The totems tab's cell: the choice (a click), its state (« Choisi ») a badge; a reserve totem is no choice, its small print its `.bsub`. */
function totemRowHTML(r: TotemRow, i: number): string {
  if (r.kind === 'reserve') {
    return choiceCell(cellRect(i), { cls: 'reserve', attrs: ` data-spell="${esc(r.line!)}"`, data: '', icon: r.spell, name: r.name, sub: esc(r.rank), label: tr`${r.name} : posé automatiquement` });
  }
  const attrs = r.line ? ` data-spell="${esc(r.line)}"` : r.stip ? ` data-stip="${esc(r.stip)}"` : '';
  const data = r.chosen ? '' : ` data-book="totem" data-el="${r.element}" data-val="${esc(r.val)}"`;
  const sub = r.chosen ? badgeHTML(tr('Choisi')) : esc([r.tag, r.rank].filter(Boolean).join(' · '));
  return choiceCell(cellRect(i), { cls: `choice${r.chosen ? ' onbar' : ''}`, attrs, data, icon: r.spell, name: r.name, sub, label: `${r.chosen ? tr('Choix actuel') : tr('Choisir')} ${r.name}` });
}

/**
 * The poisons tab's cell: a hand's heading (a full row, both columns), or the choice (a click) with its state a badge:
 * « Choisi », « En attente » while its cast waits for the fight to end, « Incantation » while it runs.
 */
function poisonRowHTML(g: Game, r: PoisonRow, i: number): string {
  if (r.kind === 'head') {
    const [x0, y, , h] = cellRect(i);
    const [x1, , w1] = cellRect(i + 1);
    return `<div class="bcell phead" style="${atPx([x0, y, x1 + w1 - x0, h])}"><span class="bname">${esc(r.name)}</span></div>`;
  }
  const attrs = r.line ? ` data-spell="${esc(r.line)}"` : r.stip ? ` data-stip="${esc(r.stip)}"` : '';
  const pending = r.cast !== 'none';
  const data = r.chosen ? '' : ` data-book="poison" data-hand="${r.hand}" data-val="${esc(r.val)}"`;
  const chance = r.line && r.spell ? poisonChance(g, r.spell) : '';
  let sub: string;
  if (pending) sub = badgeHTML(r.cast === 'casting' ? tr('Incantation') : tr('En attente'), r.cast === 'casting' ? tr('Incantation en cours.') : tr`En attente : ${waitingWhy(g)}.`);
  else if (r.chosen) sub = badgeHTML(tr('Choisi'));
  else sub = esc([r.rank, chance].filter(Boolean).join(' · '));
  const tip = pending ? ` data-stip="${esc(r.cast === 'casting' ? tr('Incantation en cours.') : tr`En attente : ${waitingWhy(g)}.`)}"` : '';
  const state = pending ? (r.cast === 'casting' ? tr('Incantation') : tr('En attente')) : r.chosen ? tr('Choix actuel') : tr('Choisir');
  return choiceCell(cellRect(i), {
    cls: `choice${r.chosen ? ' onbar' : ''}`, attrs: tip && !r.line ? tip : attrs, data, icon: r.spell, name: r.name, sub,
    label: `${state} ${r.name} (${HAND_FR[r.hand].toLowerCase()})`,
  });
}

/** « 20 % de chances », from the poison spell's enchant. */
function poisonChance(g: Game, spell: SpellDef): string {
  const e = poisonEnchantOf(g.content, spell);
  return e ? tr`${e.chance} % de chances` : '';
}

/** A profession's or craft's cell: icon, name and rank, the skill bar with « 12 / 75 », the next rank in a third small line. */
function profCell(i: number, id: string, name: string, tag: string, skill: number, max: number, next: string, tip: string): string {
  const pct = Math.round((skill / max) * 100);
  return (
    `<div class="bcell prof onbar" style="${atPx(cellRect(i))}" data-stip="${esc(tip)}" tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}<img class="px" src="${professionIcon(id)}" alt=""></span>` +
    `<span class="bname">${esc(name)}<small class="btag">${esc(tag)}</small></span>` +
    `<span class="bsub"><span class="pbar"><i style="width:${pct}%"></i></span> ${skill} / ${max}</span>` +
    (next ? `<span class="bnext">${esc(next)}</span>` : '') +
    '</div>'
  );
}

/**
 * The « Métiers » tab: a profession learned is one cell (icon, « Minage · Apprenti », the client's skills bar at skill / cap, « 12 / 75 », the next
 * rank: what it asks and the trainer's price). None: a line saying where to go.
 */
function professionsHTML(g: Game): string {
  const mine = PROFESSIONS.filter((id) => g.player.professions[id]);
  if (!mine.length && !craftsOf(g).length) {
    return `<div class="bcell empty" style="${atPx(cellRect(0))}"><span class="bname">${tr`Aucun métier : l’entraîneur des métiers, en ville.`}</span></div>`;
  }
  const nextText = (nk: number | null, k: number, req: (n: number) => number, cost: (n: number) => number): string =>
    nk === null ? tr`${rankName(g.content, k)} : dernier rang` : tr`${rankName(g.content, nk)} : à ${req(nk)}, ${money(cost(nk))}`;
  let i = 0;
  const cells = mine.map((id) => {
    const have = g.player.professions[id]!;
    const k = rankIndex(have.max);
    const nk = nextRank(g, id);
    const name = profName(g.content, id);
    const pr = professionOf(g.content, id);
    return profCell(i++, id, name, rankName(g.content, k), have.skill, have.max, nextText(nk, k, (n) => pr.ranks[n].reqSkill, (n) => pr.ranks[n].cost),
      tr`${name} (${pr.name}) : ${have.skill} sur ${have.max}. La route nourrit la compétence.`);
  });
  for (const craft of craftsOf(g)) {
    const st = craftState(g, craft)!;
    const def = craftDef(g.content, craft);
    const k = rankIndex(st.max);
    const name = craftName(craft);
    if (craft === 'smelting') {
      cells.push(profCell(i++, 'smelting', name, tr('avec le Minage'), st.skill, st.max, '', tr`${name} (${def.name}) : la compétence du Minage, ${st.skill} sur ${st.max}. Elle monte à chaque fonte, à la ville.`));
      continue;
    }
    const spec = st.spec ? craftSpecName(g.content, craft, st.spec) : '';
    const nk = craftNextRank(g, craft);
    cells.push(profCell(i++, craft, name, spec ? `${rankName(g.content, k)} · ${spec}` : rankName(g.content, k), st.skill, st.max,
      nextText(nk, k, (n) => def.ranks[n].reqSkill, (n) => def.ranks[n].cost),
      tr`${name} (${def.name}) : ${st.skill} sur ${st.max}. Les recettes se fabriquent à la ville (fenêtre Fabrication, T).`));
  }
  return cells.join('');
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
/** Every tab's pager, the page's bottom row: the arrows at the far ends (disabled at the first and last page), the count between. */
function pager(page: number, count: number, area: Area): string {
  const arrow = (dir: 'prev' | 'next', off: boolean, label: string, pic: string): string =>
    `<button class="bpg ${dir}${off ? ' off' : ''}" data-book="${dir}" aria-label="${label}"${off ? ' disabled' : ''}>${artImg(art(pic))}</button>`;
  return (
    `<div class="bpager" style="${at(area)}">${arrow('prev', page === 0, tr('Page précédente'), 'scrollUp')}` +
    `<span class="bpage">${tr`Page ${page + 1} / ${count}`}</span>${arrow('next', page >= count - 1, tr('Page suivante'), 'scrollDown')}</div>`
  );
}

export function spellbookFramed(app: App, f: Art): string {
  const g = app.game;
  const p = g.player;
  const A = f.areas;
  const known = new Set(p.spells);
  const bar = playedBar(g);
  const def = postureDef(g.content, p.cls);
  const totems = totemsDef(g.content, p.cls);
  const poisons = poisonsDef(g.content, p.cls);
  const tabs = bookTabs(g.content, p.cls, p.race, known);
  // A stale tab (one the book no longer holds: an emptied tree) falls back to « Général ».
  if (!tabs.includes(app.ui.bookTab)) app.ui.bookTab = 'general';
  const tab = app.ui.bookTab;
  const shown = barViewOf(g).cells;
  let rowsHTML: string;
  // The page shown and the tab's page count: one page on « Métiers ».
  let page = 0;
  let count = 1;
  if (tab === 'professions') {
    rowsHTML = professionsHTML(g);
  } else if (tab === 'totems' && totems) {
    // One page per element.
    const all = totemPages(g);
    page = app.ui.totemPage = Math.min(app.ui.totemPage, all.length - 1);
    count = all.length;
    rowsHTML = all[page].map((r, i) => totemRowHTML(r, i)).join('');
  } else if (tab === 'poisons' && poisons) {
    // Both hands on one page; one page per hand when the lines grow past it.
    const all = poisonPages(g);
    page = app.ui.poisonPage = Math.min(app.ui.poisonPage, all.length - 1);
    count = all.length;
    rowsHTML = (() => {
      const idx = poisonLayout(all[page]);
      return all[page].map((r, i) => poisonRowHTML(g, r, idx[i])).join('');
    })();
  } else {
    const all = pages(bookCells(g.content, p.cls, p.race, known, bar, tab, heroForm(g)));
    page = app.ui.bookPage = Math.min(app.ui.bookPage, all.length - 1);
    count = all.length;
    rowsHTML = all[page].map((c, i) => cellHTML(app, c, i)).join('');
  }
  const tabBtn = (id: BookTab): string => {
    const on = tab === id;
    const attrs = `class="cat ftab${typeof id === 'number' ? ' tree' : ''}${on ? ' on' : ''}" data-book="tab" data-tab="${id}" role="tab" aria-selected="${on}"`;
    if (typeof id === 'number') {
      const t = classTabs(g.content, p.cls).find((x) => x.id === id)!;
      return `<button ${attrs} data-stip="${esc(t.name)}" aria-label="${esc(t.name)}"><img class="px" src="${spellIcon({ icon: t.icon })}" alt=""></button>`;
    }
    const label = id === 'general' ? tr('Général') : id === 'totems' ? totems!.label : id === 'poisons' ? poisons!.label : tr('Métiers');
    return `<button ${attrs}>${esc(label)}</button>`;
  };
  const head = `<div class="bhead" style="${at(A.tabs)}"><div class="ftabs" role="tablist">${tabs.map(tabBtn).join('')}</div></div>`;
  const onSpells = tab !== 'professions' && tab !== 'totems' && tab !== 'poisons';
  const postureFoot = onSpells && tab === 'general' && !!def && !def.bar;
  let foot: string;
  let hint = '';
  let buttons = '';
  if (tab === 'professions') {
    const n = professionSlots(p);
    foot = `<b>${tr`Métiers`}</b> ${tr`${n} sur ${CONFIG.professions.max}`}`;
    hint = tr('Deux métiers principaux au plus. La compétence monte à chaque récolte sur la route ; les rangs s’achètent chez l’entraîneur des métiers, en ville.');
  } else if (tab === 'totems' && totems) {
    const names = Object.values(wantedTotems(g)).map((l) => lineOf(g.content, p.cls, l).fr);
    foot = `<b>${esc(totems.label)}${tr(' :')}</b> ${esc(names.join(' · ') || tr('aucun'))}`;
    hint = tr('Posés au début de chaque combat, un par élément : tu paies leur mana à chaque combat. Un choix vaut pour le combat suivant.');
  } else if (tab === 'poisons' && poisons) {
    const picks = wantedPoisons(g);
    const names = poisonHands(g).map((h) => (picks[h] ? lineOf(g.content, p.cls, picks[h]!).fr : tr('aucun')));
    foot = `<b>${esc(poisons.label)}${tr(' :')}</b> ${esc(names.join(' · ') || tr('aucune arme'))}`;
    hint = tr('Une arme, un poison : Choisir lance l’incantation pour de bon (tu t’arrêtes le temps qu’elle dure), puis le poison reste sur l’arme jusqu’au changement. Pendant un combat, elle attend la fin.');
  } else {
    const what = bookFoot(!!app.ui.pick && 'line' in app.ui.pick, shown.length);
    if (what === 'pick') foot = tr('Clique un emplacement de la barre (clic droit : annuler).');
    else if (what === 'empty') foot = tr('Barre vide : glisse un sort sur la barre.');
    else if (postureFoot) {
      const now = activePosture(g);
      const wants = wantedPosture(g);
      const next = wants !== now && g.zone.cast ? ` → ${esc(wants ? lineOf(g.content, p.cls, wants).fr : tr('aucune'))}` : '';
      foot = `<b>${esc(def!.label)}${tr(' :')}</b> ${esc(now ? lineOf(g.content, p.cls, now).fr : tr('aucune'))}${next}`;
      hint = tr('Choisir lance le sort pour de bon : tu t’arrêtes le temps de l’incantation et tu paies son coût. Pendant un combat, elle attend la fin.');
    } else foot = tr('Glisse un sort sur la barre : l’ordre de la barre est la priorité.');
    if (postureFoot) buttons = postureButtons(g);
  }
  const [fx, fy, fw, fh] = FOOT_RECT;
  const half = Math.floor(fw / 2);
  // The left text takes the whole strip while there are no buttons; it ends in « … » when too long, the tooltip holds it all.
  const plain = foot.replace(/<[^>]+>/g, '');
  const footTip = hint ? `${plain}. ${esc(hint)}` : plain;
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Livre de sorts')) +
    frameClose('wSpell', A.close) +
    head +
    rowsHTML +
    // The foot strip: the text on the left half, the small buttons on the right half; the pager under it at the very bottom.
    `<div class="bfoot" style="${atPx([fx, fy, buttons ? half : fw, fh])}" data-stip="${footTip.replace(/"/g, '&quot;')}">${foot}</div>` +
    (buttons ? `<div class="bfoot-b" style="${atPx([fx + half, fy, fw - half, fh])}">${buttons}</div>` : '') +
    pager(page, count, A.rotation)
  );
}

/**
 * The spellbook's clicks (delegated on the screen): the tabs, « Choisir » (the posture, a totem), the page arrows and a rotation cell (picks the
 * line up, or places it on the slot already picked); true when the click was one of them.
 */
export function bookClick(app: App, target: Element, redraw: () => void): boolean {
  const ui = app.ui;
  // A rotation cell: the click places it on the slot already picked, else picks it up (or puts it down again).
  const cell = target.closest<HTMLElement>('#wSpell [data-pick]');
  if (cell) {
    const line = cell.dataset.pick!;
    const pick = ui.pick;
    if (pick && 'slot' in pick) {
      ui.pick = null;
      app.send({ type: 'placeSpell', line, slot: pick.slot });
    } else ui.pick = pick && 'line' in pick && pick.line === line ? null : { line };
    renderBar(app);
    redraw();
    return true;
  }
  const b = target.closest<HTMLElement>('[data-book]');
  if (!b || !b.closest('#wSpell')) return false;
  const act = b.dataset.book;
  if (act === 'tab') {
    const t = b.dataset.tab;
    ui.bookTab = t === 'general' || t === 'totems' || t === 'poisons' || t === 'professions' ? t : Number(t);
    ui.bookPage = 0;
  }
  else if (act === 'posture') app.send({ type: 'setPosture', line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'totem') app.send({ type: 'setTotem', element: b.dataset.el as TotemElement, line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'poison') app.send({ type: 'setPoison', hand: b.dataset.hand as PoisonHand, line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'prev') ui.bookTab === 'totems' ? (ui.totemPage = Math.max(0, ui.totemPage - 1)) : ui.bookTab === 'poisons' ? (ui.poisonPage = Math.max(0, ui.poisonPage - 1)) : (ui.bookPage = Math.max(0, ui.bookPage - 1));
  else if (act === 'next') ui.bookTab === 'totems' ? ui.totemPage++ : ui.bookTab === 'poisons' ? ui.poisonPage++ : ui.bookPage++;
  renderBar(app);
  redraw();
  return true;
}
