import { art, professionIcon, spellIcon, type Art } from '../assets/index.ts';
import { heroFace } from '../render/monsters.ts';
import { lineOf, spellById } from '../content/index.ts';
import { PROFESSIONS, type SpellDef, type TotemElement } from '../content/types.ts';
import { barViewOf } from '../sim/bar-cells.ts';
import { playedBar } from '../sim/trainer.ts';
import type { Game } from '../sim/game.ts';
import { knownSpell } from '../sim/known.ts';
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
import { autoPick, NONE_TIP, waitingWhy } from './posture-model.ts';
import { bookRows, PAGE_CELLS, pages, poisonPages, totemPages, type BookRow, type PoisonRow, type TotemRow } from './spellbook-model.ts';
import type { App } from './types.ts';

/*
 * The spellbook (K, or P), on the client's spellbook panel. Four tabs in its stone band: « Sorts », the class's lines eleven to
 * a page (each with its icon, its French name, what it is for and the rank the hero knows, or the level and the price of the
 * first, greyed, while none is; « Placer » picks a rotation line up for the action bar, « Retirer » takes it off), and the
 * class's posture (the warlock's « Démon », the druid's « Forme »…; none for the priest): one row per choice, « Choisir » casts
 * it for real, the class's totems (the shaman's: per element « Par défaut », each line and « Aucun », « Choisir » takes
 * effect at the next fight), the class's poisons (the rogue's: per hand « Par défaut », each line and « Aucun »; « Choisir » casts it for real and it stays on the weapon), and « Métiers »: a row per profession learned (its icon, its rank, the skills bar at skill / cap) and, under it, the
 * next rank. The foot strip reads the rotation on the first tab, the posture on the second, the totems on the third, the trainer's on the last. Every row carries `data-spell`
 * (ui/spell-tip.ts draws its tooltip: the numbers at the hero's stats). The bar is the editor.
 */

type Area = Parameters<typeof at>[0];

/** What a line is for, in the row's small print (sim/uses.ts). */
function useTags(r: BookRow): string {
  const tags: string[] = [];
  if (r.uses.has('rotation')) tags.push('Rotation');
  if (r.uses.has('utility')) tags.push('Hors combat');
  if (r.uses.has('road')) tags.push('Sur la route');
  return tags.join(' · ');
}

/** One row of the « Sorts » page, on its slot area. */
function rowHTML(app: App, r: BookRow, area: Area, shown: number | null): string {
  const g = app.game;
  const spell = r.known ?? spellById(g.content, r.first.id);
  const pick = app.ui.pick;
  const armed = !!pick && 'line' in pick && pick.line === r.line.line;
  const rank = r.known
    ? r.line.ranks.length > 1
      ? `Rang ${r.known.rank}`
      : ''
    : `Niveau ${r.first.level} · ${money(r.first.price)}`;
  // « Placer » only for a learned line the fight plays; an unlearned row reads its level and price and has no button.
  let action = '';
  if (r.known && r.uses.has('rotation')) {
    action = r.slot !== null
      ? `<button class="bact" data-book="remove" data-slot="${r.slot}" aria-label="Retirer ${esc(r.line.fr)} de la barre">Retirer</button>`
      : `<button class="bact${armed ? ' on' : ''}" data-book="place" data-line="${esc(r.line.line)}" aria-label="Placer ${esc(r.line.fr)} sur la barre">${armed ? 'Annuler' : 'Placer'}</button>`;
  }
  const pri = shown !== null ? `<i class="bpri">${shown + 1}</i>` : '';
  const tags = r.known ? useTags(r) : '';
  return (
    `<div class="brow${r.known ? '' : ' locked'}${shown !== null ? ' onbar' : ''}" style="${at(area)}" data-spell="${esc(r.line.line)}" tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}<img class="px" src="${spellIcon(spell)}" alt=""></span>` +
    `<span class="bname">${pri}${esc(r.line.fr)}${tags ? `<small class="btag">${esc(tags)}</small>` : ''}</span><span class="brank">${esc(rank)}</span>${action}</div>`
  );
}

/** A row of the posture tab. */
interface PostureRow {
  /** What « Choisir » sends: a line, '' for « Par défaut », NO_POSTURE for « Aucune ». */
  val: string;
  /** The line, for the tooltip; absent on « Par défaut » and « Aucune ». */
  line?: string;
  name: string;
  /** The small print: the rank, or the level and the price while the line is not learned. */
  rank: string;
  /** A line not learned yet. */
  locked: boolean;
  icon: string | null;
  /** The tooltip of a row that is not a spell. */
  stip?: string;
}

/** « Par défaut », the class's lines (learned or not) and « Aucune » (unless the class requires one). */
function postureRows(g: Game): PostureRow[] {
  const def = postureDef(g.content, g.player.cls)!;
  const rows: PostureRow[] = [];
  const auto = autoPick(g);
  rows.push({ val: '', name: 'Par défaut', rank: auto.name, locked: false, icon: auto.spell ? spellIcon(auto.spell) : null, stip: auto.tip });
  for (const line of def.lines) {
    const l = lineOf(g.content, g.player.cls, line);
    const known = knownSpell(g, line);
    const spell = known ?? spellById(g.content, l.ranks[0].id);
    rows.push({
      val: line, line, name: l.fr, locked: !known, icon: spellIcon(spell),
      rank: known ? (l.ranks.length > 1 ? `Rang ${known.rank}` : '') : `Niveau ${l.ranks[0].level} · ${money(l.ranks[0].price)}`,
    });
  }
  if (!def.required) rows.push({ val: NO_POSTURE, name: 'Aucune', rank: '', locked: false, icon: null, stip: NONE_TIP });
  return rows;
}

/** The posture tab's row, on its slot area: the choice, and its button (« Choisir », « Active », « En attente », « Choisi »). */
function postureRowHTML(g: Game, r: PostureRow, area: Area): string {
  const p = g.player;
  const z = g.zone;
  const inEffect = r.line !== undefined && activePosture(g) === r.line;
  const pending = !!z.cast && r.line !== undefined && z.cast.line === r.line;
  const mine = r.line === undefined && (r.val === '' ? p.posture === null : p.posture === NO_POSTURE);
  let action: string;
  if (r.locked) action = '';
  else if (inEffect) action = '<button class="bact on" disabled aria-label="Posture active">Active</button>';
  else if (pending) {
    const running = z.phase === 'cast';
    action = `<button class="bact on" disabled data-stip="${esc(running ? 'Incantation en cours.' : `En attente : ${waitingWhy(g)}.`)}" aria-label="En attente">${running ? 'Incantation' : 'En attente'}</button>`;
  } else if (mine) action = '<button class="bact on" disabled aria-label="Choix actuel">Choisi</button>';
  else action = `<button class="bact" data-book="posture" data-val="${esc(r.val)}" aria-label="Choisir ${esc(r.name)}">Choisir</button>`;
  const attrs = r.line ? ` data-spell="${esc(r.line)}"` : r.stip ? ` data-stip="${esc(r.stip)}"` : '';
  const icon = r.icon ? `<img class="px" src="${r.icon}" alt="">` : '';
  return (
    `<div class="brow${r.locked ? ' locked' : ''}${inEffect || mine ? ' onbar' : ''}" style="${at(area)}"${attrs} tabindex="0">` +
    `<span class="bwell">${artImg(art('spellWell'), 'bw')}${icon}</span>` +
    `<span class="bname">${esc(r.name)}</span><span class="brank">${esc(r.rank)}</span>${action}</div>`
  );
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
  if (!def && app.ui.bookTab === 'posture') app.ui.bookTab = 'spells';
  if (!totems && app.ui.bookTab === 'totems') app.ui.bookTab = 'spells';
  const poisons = poisonsDef(g.content, p.cls);
  if (!poisons && app.ui.bookTab === 'poisons') app.ui.bookTab = 'spells';
  const tab = app.ui.bookTab;
  const shown = barViewOf(g).cells;
  let rowsHTML: string;
  // The page shown and the tab's page count: one page on the tabs that don't turn (the posture, « Métiers »).
  let page = 0;
  let count = 1;
  if (tab === 'professions') {
    rowsHTML = professionsHTML(g, A);
  } else if (tab === 'posture' && def) {
    rowsHTML = postureRows(g).map((r, i) => postureRowHTML(g, r, A[`slot${i + 1}`])).join('');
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
    // The posture, totem and poison lines are on the other tabs: the spells here are the rotation's, the utilities' and the road's.
    const all = pages(bookRows(g.content, p.cls, known, bar).filter((r) => (!r.line.races || r.line.races.includes(p.race)) && !r.uses.has('posture') && !r.uses.has('totem') && !r.uses.has('poison')), PAGE_CELLS - 1);
    page = app.ui.bookPage = Math.min(app.ui.bookPage, all.length - 1);
    count = all.length;
    rowsHTML = all[page]
      .map((r, i) => {
        const idx = shown.findIndex((c) => c.line === r.line);
        return rowHTML(app, r, A[`slot${i + 1}`], idx >= 0 ? idx : null);
      })
      .join('');
  }
  const tabBtn = (id: 'spells' | 'posture' | 'totems' | 'poisons' | 'professions', label: string): string =>
    `<button class="cat ftab${tab === id ? ' on' : ''}" data-book="tab" data-tab="${id}" role="tab" aria-selected="${tab === id}">${esc(label)}</button>`;
  const tabs = `<div class="ftabs" role="tablist">${tabBtn('spells', 'Sorts')}${def ? tabBtn('posture', def.label) : ''}${totems ? tabBtn('totems', totems.label) : ''}${poisons ? tabBtn('poisons', poisons.label) : ''}${tabBtn('professions', 'Métiers')}</div>`;
  const head = `<div class="bhead" style="${at(A.tabs)}">${tabs}</div>`;
  let foot: string;
  let hint: string;
  if (tab === 'professions') {
    const n = professionSlots(p);
    foot = `<b>Métiers</b> ${n} sur ${CONFIG.professions.max}`;
    hint = 'Deux métiers principaux au plus. La compétence monte à chaque récolte sur la route ; les rangs s’achètent chez l’entraîneur des métiers, en ville.';
  } else if (tab === 'posture' && def) {
    const now = activePosture(g);
    const wants = wantedPosture(g);
    const next = wants !== now && g.zone.cast ? ` → ${esc(wants ? lineOf(g.content, p.cls, wants).fr : 'aucune')}` : '';
    foot = `<b>${esc(def.label)} :</b> ${esc(now ? lineOf(g.content, p.cls, now).fr : 'aucune')}${next}`;
    hint = 'Choisir lance le sort pour de bon : tu t’arrêtes le temps de l’incantation et tu paies son coût. Pendant un combat, elle attend la fin.';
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
    foot = `<b>Rotation</b> ${shown.map((c, i) => `<span><i>${i + 1}</i> ${esc(c.line.fr)}</span>`).join('') || '<span class="off">aucun sort sur la barre</span>'}`;
    hint = app.ui.pick && 'line' in app.ui.pick ? 'Clique sur un emplacement de la barre pour y placer le sort.' : 'Priorité : le combat joue les sorts dans l’ordre de la barre.';
  }
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, 'Livre de sorts') +
    frameClose('wSpell', A.close) +
    head +
    rowsHTML +
    // The foot strip on the page's last slot, the pager under it at the very bottom.
    `<div class="brot" style="${at(A[`slot${PAGE_CELLS}`])}" data-stip="${esc(hint)}">${foot}</div>` +
    pager(page, count, A.rotation)
  );
}

/**
 * The spellbook's clicks (delegated on the screen): the tabs, « Choisir » (the posture, a totem), the page arrows, « Placer » (picks the
 * line up, or places it on the slot already picked) and « Retirer »; true when the click was one of them.
 */
export function bookClick(app: App, target: Element, redraw: () => void): boolean {
  const b = target.closest<HTMLElement>('[data-book]');
  if (!b || !b.closest('#wSpell')) return false;
  const act = b.dataset.book;
  const ui = app.ui;
  if (act === 'tab') {
    const t = b.dataset.tab;
    ui.bookTab = t === 'posture' || t === 'totems' || t === 'poisons' || t === 'professions' ? t : 'spells';
  }
  else if (act === 'posture') app.send({ type: 'setPosture', line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'totem') app.send({ type: 'setTotem', element: b.dataset.el as TotemElement, line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'poison') app.send({ type: 'setPoison', hand: b.dataset.hand as PoisonHand, line: b.dataset.val === '' ? null : b.dataset.val! });
  else if (act === 'prev') ui.bookTab === 'totems' ? (ui.totemPage = Math.max(0, ui.totemPage - 1)) : ui.bookTab === 'poisons' ? (ui.poisonPage = Math.max(0, ui.poisonPage - 1)) : (ui.bookPage = Math.max(0, ui.bookPage - 1));
  else if (act === 'next') ui.bookTab === 'totems' ? ui.totemPage++ : ui.bookTab === 'poisons' ? ui.poisonPage++ : ui.bookPage++;
  else if (act === 'remove') app.send({ type: 'removeSlot', slot: Number(b.dataset.slot) });
  else if (act === 'place') {
    const line = b.dataset.line!;
    const pick = ui.pick;
    if (pick && 'slot' in pick) {
      ui.pick = null;
      app.send({ type: 'placeSpell', line, slot: pick.slot });
    } else ui.pick = pick && 'line' in pick && pick.line === line ? null : { line };
  }
  renderBar(app);
  redraw();
  return true;
}
