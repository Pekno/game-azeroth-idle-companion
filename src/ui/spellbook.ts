import { art, professionIcon, spellIcon, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { lineOf } from '../content/index.ts';
import { PROFESSIONS, type SpellDef, type TotemElement } from '../content/types.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { playedBar } from '../sim/trainer.ts';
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
import { bookCells, bookFoot, bookTabs, cellRect, FOOT_RECT, pages, poisonPages, totemPages, type BookCell, type BookTab, type PoisonRow, type TotemRow } from './spellbook-model.ts';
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

/** A posture cell's badge: « Active », « Incantation » while its cast runs, « En attente » behind a fight; '' when it is none of them. */
export function postureBadge(g: Game, line: string): string {
  if (activePosture(g) === line) return 'Active';
  const z = g.zone;
  if (z.cast && z.cast.line === line) return z.phase === 'cast' ? 'Incantation' : 'En attente';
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
  const chk = c.slot !== null ? `<i class="bchk">${c.slot + 1}</i>` : '';
  return (
    `<div class="bcell ${c.kind}${c.slot !== null ? ' onbar' : ''}${picked ? ' picked' : ''}" style="${at(cellRect(i))}" data-spell="${esc(c.line.line)}"${attrs} tabindex="0">` +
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
      ? `<button class="bact on" disabled data-stip="${esc(tip)}" aria-label="${label} (choix actuel)">Choisi</button>`
      : `<button class="bact" data-book="posture" data-val="${esc(val)}" data-stip="${esc(tip)}" aria-label="${label}">${label}</button>`;
  return btn('', 'Par défaut', p.posture === null, autoPick(g).tip) + (def.required ? '' : btn(NO_POSTURE, 'Aucune', p.posture === NO_POSTURE, NONE_TIP));
}

/** The totems tab's row, on its slot area: the choice and its button (« Choisir », « Choisi »). */
function totemRowHTML(r: TotemRow, area: Area): string {
  // A reserve totem is no choice: a marked button and its small print (when it comes down) under its name, the spell's own tooltip.
  if (r.kind === 'reserve') {
    return (
      `<div class="brow pz" style="${at(area)}" data-spell="${esc(r.line!)}" tabindex="0">` +
      `<span class="bwell">${artImg(art('spellWell'), 'bw')}${r.spell ? `<img class="px" src="${spellIcon(r.spell)}" alt="">` : ''}</span>` +
      `<span class="bname">${esc(r.name)}<small class="btag">${esc(r.rank)}</small></span>` +
      '<button class="bact on" disabled aria-label="Posé automatiquement">Réserve</button></div>'
    );
  }
  const action = r.locked ? '' : r.chosen
    ? '<button class="bact on" disabled aria-label="Choix actuel">Choisi</button>'
    : `<button class="bact" data-book="totem" data-el="${r.element}" data-val="${esc(r.val)}" aria-label="Choisir ${esc(r.name)}">Choisir</button>`;
  const attrs = r.line ? ` data-spell="${esc(r.line)}"` : r.stip ? ` data-stip="${esc(r.stip)}"` : '';
  const icon = r.spell ? `<img class="px" src="${spellIcon(r.spell)}" alt="">` : '';
  return (
    `<div class="brow${r.locked ? ' locked' : ''}${r.chosen ? ' onbar' : ''}" style="${at(area)}"${attrs} tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}${icon}</span>` +
    `<span class="bname">${esc(r.name)}${r.tag ? `<small class="btag">${esc(r.tag)}</small>` : ''}</span><span class="brank">${esc(r.rank)}</span>${action}</div>`
  );
}

/**
 * The poisons tab's row, on its slot area: a hand's heading (a line of text), or the choice and its button (« Choisir », « Choisi »,
 * « En attente » while its cast waits for the fight to end, « Incantation » while it runs).
 */
function poisonRowHTML(g: Game, r: PoisonRow, area: Area): string {
  if (r.kind === 'head') return `<div class="brow phead" style="${at(area)}"><span class="bname">${esc(r.name)}</span></div>`;
  let action: string;
  if (r.locked) action = '';
  else if (r.cast !== 'none') {
    const running = r.cast === 'casting';
    action = `<button class="bact on" disabled data-stip="${esc(running ? 'Incantation en cours.' : `En attente : ${waitingWhy(g)}.`)}" aria-label="${running ? 'Incantation' : 'En attente'}">${running ? 'Incantation' : 'En attente'}</button>`;
  } else if (r.chosen) action = '<button class="bact on" disabled aria-label="Choix actuel">Choisi</button>';
  else action = `<button class="bact" data-book="poison" data-hand="${r.hand}" data-val="${esc(r.val)}" aria-label="Choisir ${esc(r.name)} pour ${esc(HAND_FR[r.hand].toLowerCase())}">Choisir</button>`;
  const attrs = r.line ? ` data-spell="${esc(r.line)}"` : r.stip ? ` data-stip="${esc(r.stip)}"` : '';
  const icon = r.spell ? `<img class="px" src="${spellIcon(r.spell)}" alt="">` : '';
  const chance = r.line && !r.locked && r.spell ? poisonChance(g, r.spell) : '';
  const small = [r.rank, chance].filter(Boolean).join(' · ');
  return (
    `<div class="brow pz${r.locked ? ' locked' : ''}${r.chosen ? ' onbar' : ''}" style="${at(area)}"${attrs} tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}${icon}</span>` +
    `<span class="bname">${esc(r.name)}${small ? `<small class="btag">${esc(small)}</small>` : ''}</span>${action}</div>`
  );
}

/** « 20 % de chances », from the poison spell's enchant. */
function poisonChance(g: Game, spell: SpellDef): string {
  const e = poisonEnchantOf(g.content, spell);
  return e ? `${e.chance} % de chances` : '';
}

/**
 * The « Métiers » tab: a profession learned takes two slots, its row (icon, « Minage · Apprenti », the client's skills bar at
 * skill / cap, « 12 / 75 ») and under it the next rank (what it asks and the trainer's price). None: a line saying where to go.
 */
function professionsHTML(g: Game, A: Record<string, Area>): string {
  const mine = PROFESSIONS.filter((id) => g.player.professions[id]);
  if (!mine.length && !craftsOf(g).length) {
    return `<div class="brow locked" style="${at(A.slot1)}"><span class="bname">Aucun métier : l’entraîneur des métiers, en ville.</span></div>`;
  }
  return mine
    .map((id, i) => {
      const have = g.player.professions[id]!;
      const k = rankIndex(have.max);
      const nk = nextRank(g, id);
      const name = profName(g.content, id);
      const next =
        nk === null
          ? `${rankName(g.content, k)} : le dernier rang.`
          : `${rankName(g.content, nk)} : à ${professionOf(g.content, id).ranks[nk].reqSkill}, ${money(professionOf(g.content, id).ranks[nk].cost)} chez l’entraîneur.`;
      const pct = Math.round((have.skill / have.max) * 100);
      return (
        `<div class="brow onbar" style="${at(A[`slot${2 * i + 1}`])}" data-stip="${esc(`${name} (${professionOf(g.content, id).name}) : ${have.skill} sur ${have.max}. La route nourrit la compétence.`)}">` +
        `<span class="bwell">${artImg(art('spellWell'), 'bw')}<img class="px" src="${professionIcon(id)}" alt=""></span>` +
        `<span class="bname">${esc(name)}<small class="btag">${esc(rankName(g.content, k))}</small></span>` +
        `<span class="pbar"><i style="width:${pct}%"></i></span><span class="brank">${have.skill} / ${have.max}</span></div>` +
        `<div class="brow locked" style="${at(A[`slot${2 * i + 2}`])}"><span class="bname">${esc(next)}</span></div>`
      );
    })
    .join('') + craftsHTML(g, A, mine.length * 2);
}

/**
 * The crafts under the gatherers (sim/crafting.ts), the same two slots each: the row (icon, « Forge · Compagnon », the specialization, the skills bar) and under it
 * the next rank. Smelting is one slot (it is the Mining's skill, with its own bar), after them.
 */
function craftsHTML(g: Game, A: Record<string, Area>, used: number): string {
  let slot = used;
  const rows: string[] = [];
  const place = (): Area => A['slot' + ++slot];
  const bar = (id: string, name: string, tag: string, skill: number, max: number, tip: string): string => {
    const pct = Math.round((skill / max) * 100);
    return (
      `<div class="brow onbar" style="${at(place())}" data-stip="${esc(tip)}">` +
      `<span class="bwell">${artImg(art('spellWell'), 'bw')}<img class="px" src="${professionIcon(id)}" alt=""></span>` +
      `<span class="bname">${esc(name)}<small class="btag">${esc(tag)}</small></span>` +
      `<span class="pbar"><i style="width:${pct}%"></i></span><span class="brank">${skill} / ${max}</span></div>`
    );
  };
  const note = (text: string): string => `<div class="brow locked" style="${at(place())}"><span class="bname">${esc(text)}</span></div>`;
  for (const craft of craftsOf(g)) {
    const st = craftState(g, craft)!;
    const def = craftDef(g.content, craft);
    const k = rankIndex(st.max);
    const name = craftName(craft);
    if (craft === 'smelting') {
      rows.push(bar('smelting', name, 'avec le Minage', st.skill, st.max, `${name} (${def.name}) : la compétence du Minage, ${st.skill} sur ${st.max}. Elle monte à chaque fonte, à la ville.`));
      continue;
    }
    const spec = st.spec ? craftSpecName(g.content, craft, st.spec) : '';
    rows.push(bar(craft, name, spec ? `${rankName(g.content, k)} · ${spec}` : rankName(g.content, k), st.skill, st.max, `${name} (${def.name}) : ${st.skill} sur ${st.max}. Les recettes se fabriquent à la ville (fenêtre Fabrication, T).`));
    const nk = craftNextRank(g, craft);
    rows.push(note(nk === null ? `${rankName(g.content, k)} : le dernier rang.` : `${rankName(g.content, nk)} : à ${def.ranks[nk].reqSkill}, ${money(def.ranks[nk].cost)} chez l’entraîneur.`));
  }
  return rows.join('');
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
/** Every tab's pager, the page's bottom row: the arrows at the far ends (disabled at the first and last page), the count between. */
function pager(page: number, count: number, area: Area): string {
  const arrow = (dir: 'prev' | 'next', off: boolean, label: string, pic: string): string =>
    `<button class="bpg ${dir}${off ? ' off' : ''}" data-book="${dir}" aria-label="${label}"${off ? ' disabled' : ''}>${artImg(art(pic))}</button>`;
  return (
    `<div class="bpager" style="${at(area)}">${arrow('prev', page === 0, 'Page précédente', 'scrollUp')}` +
    `<span class="bpage">Page ${page + 1} / ${count}</span>${arrow('next', page >= count - 1, 'Page suivante', 'scrollDown')}</div>`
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
    rowsHTML = professionsHTML(g, A);
  } else if (tab === 'totems' && totems) {
    // One page per element.
    const all = totemPages(g);
    page = app.ui.totemPage = Math.min(app.ui.totemPage, all.length - 1);
    count = all.length;
    rowsHTML = all[page].map((r, i) => totemRowHTML(r, A[`slot${i + 1}`])).join('');
  } else if (tab === 'poisons' && poisons) {
    // Both hands on one page; one page per hand when the lines grow past it.
    const all = poisonPages(g);
    page = app.ui.poisonPage = Math.min(app.ui.poisonPage, all.length - 1);
    count = all.length;
    rowsHTML = all[page].map((r, i) => poisonRowHTML(g, r, A[`slot${i + 1}`])).join('');
  } else {
    const all = pages(bookCells(g.content, p.cls, p.race, known, bar, tab));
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
    const label = id === 'general' ? 'Général' : id === 'totems' ? totems!.label : id === 'poisons' ? poisons!.label : 'Métiers';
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
    foot = `<b>Métiers</b> ${n} sur ${CONFIG.professions.max}`;
    hint = 'Deux métiers principaux au plus. La compétence monte à chaque récolte sur la route ; les rangs s’achètent chez l’entraîneur des métiers, en ville.';
  } else if (tab === 'totems' && totems) {
    const names = Object.values(wantedTotems(g)).map((l) => lineOf(g.content, p.cls, l).fr);
    foot = `<b>${esc(totems.label)} :</b> ${esc(names.join(' · ') || 'aucun')}`;
    hint = 'Posés au début de chaque combat, un par élément : tu paies leur mana à chaque combat. Un choix vaut pour le combat suivant.';
  } else if (tab === 'poisons' && poisons) {
    const picks = wantedPoisons(g);
    const names = poisonHands(g).map((h) => (picks[h] ? lineOf(g.content, p.cls, picks[h]!).fr : 'aucun'));
    foot = `<b>${esc(poisons.label)} :</b> ${esc(names.join(' · ') || 'aucune arme')}`;
    hint = 'Une arme, un poison : Choisir lance l’incantation pour de bon (tu t’arrêtes le temps qu’elle dure), puis le poison reste sur l’arme jusqu’au changement. Pendant un combat, elle attend la fin.';
  } else {
    const what = bookFoot(!!app.ui.pick && 'line' in app.ui.pick, shown.length);
    if (what === 'pick') foot = 'Clique un emplacement de la barre (clic droit : annuler).';
    else if (what === 'empty') foot = 'Barre vide : glisse un sort sur la barre.';
    else if (postureFoot) {
      const now = activePosture(g);
      const wants = wantedPosture(g);
      const next = wants !== now && g.zone.cast ? ` → ${esc(wants ? lineOf(g.content, p.cls, wants).fr : 'aucune')}` : '';
      foot = `<b>${esc(def!.label)} :</b> ${esc(now ? lineOf(g.content, p.cls, now).fr : 'aucune')}${next}`;
      hint = 'Choisir lance le sort pour de bon : tu t’arrêtes le temps de l’incantation et tu paies son coût. Pendant un combat, elle attend la fin.';
    } else foot = 'Glisse un sort sur la barre : l’ordre de la barre est la priorité.';
    if (postureFoot) buttons = postureButtons(g);
  }
  const [fx, fy, fw, fh] = FOOT_RECT;
  const half = Math.floor(fw / 2);
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, 'Livre de sorts') +
    frameClose('wSpell', A.close) +
    head +
    rowsHTML +
    // The foot strip: the text on the left half, the small buttons on the right half; the pager under it at the very bottom.
    `<div class="bfoot" style="${at([fx, fy, half, fh])}"${hint ? ` data-stip="${esc(hint)}"` : ''}>${foot}</div>` +
    (buttons ? `<div class="bfoot-b" style="${at([fx + half, fy, fw - half, fh])}">${buttons}</div>` : '') +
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
