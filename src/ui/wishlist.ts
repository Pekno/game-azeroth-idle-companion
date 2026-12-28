import { decimal, percent, pl, tr } from '../i18n/index.ts';
import { itemIcon } from '../assets/index.ts';
import type { DungeonDef, ItemSetDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { bestSources, gameSet, gameWish, ownedOf, setOf, showsSet, sourceNames, wishCount, wishItems } from '../sim/sets.ts';
import { specName } from '../sim/trainer.ts';
import type { Item } from '../sim/types.ts';
import { dropsOf, isWished, wishedIn } from '../sim/wishlist.ts';
import { fitsOwn } from '../sim/guild-farm.ts';
import { scrollWell } from './frame.ts';
import { esc, linkAttr, QC, SLOT_LABEL } from './kit.ts';

/*
 * The endgame's first pillar in the views: the hero's Dungeon Set (« Tenue de donjon ») in the character window, the
 * wishlist's stars and buttons (the set block, the bag's box, the roll frames), the finder's per-run chances.
 */

/** « 11 % », « 0,5 % », « 0,02 % »: a chance as a French percentage. */
export function pctText(x: number): string {
  const v = x * 100;
  const d = v >= 10 ? 0 : v >= 1 ? 1 : 2;
  return `${v.toFixed(d).replace('.', decimal()).replace(/[.,]0+$/, '')}${percent()}`;
}

/** A content item (its template, with its id) as the views show it. */
export const contentItem = (g: Game, id: string): Item | null => {
  const t = g.content.items?.[id];
  return t ? { ...t, id } : null;
};

/** « Wildheart 3/8 »: the hero's Dungeon Set (the pieces it keeps) and how many the hero owns, « + 3 compléments » when it has complements. */
export function setText(g: Game, s: ItemSetDef = gameSet(g)!): string {
  const w = gameWish(g);
  if (w.set?.id !== s.id) {
    const have = ownedOf(g.player, s.pieces.map((x) => x.item));
    return `${esc(s.name)} ${have.size}/${s.pieces.length}`;
  }
  const c = wishCount(g.player, w);
  const more = w.extras.length ? tr` + ${w.extras.length} complément${pl(w.extras.length)}` : '';
  return `${esc(s.name)} ${c.set[0]}/${c.set[1]}${more}`;
}

/** The wishlist button of an item: « ★ Souhaiter », « Retirer de la liste » (`short`: the star alone, its words in its title). */
export function wishButton(g: Game, id: string, short = false): string {
  const on = g.player.wishlist.includes(id);
  const full = !on && g.player.wishlist.length >= CONFIG.wishlist.max;
  const title = on ? tr('Retirer de ta liste de souhaits') : full ? tr`Ta liste de souhaits est pleine (${CONFIG.wishlist.max} objets)` : tr('Ajouter à ta liste de souhaits : le donjon qui le fait tomber aura son étoile');
  const label = short ? '★' : on ? tr('Retirer de la liste') : tr('★ Souhaiter');
  return `<button class="${short ? 'wstar' : 'btn'}${on ? ' on' : ''}" data-wish="${esc(id)}" title="${esc(title)}" aria-pressed="${on}"${full ? ' disabled' : ''}>${label}</button>`;
}

/** Where a piece drops, its likeliest source: « 22 % · Scholomance – Darkmaster Gandling » (per kill, the chance first: a long name is cut), else that it drops nowhere. */
function sourceLine(g: Game, from: ItemSetDef['pieces'][number]['from']): string {
  const best = bestSources(from)[0];
  if (!best) return tr('ne tombe dans aucun donjon');
  const n = sourceNames(g.content, best);
  return `${pctText(best.chance)} · ${n.dungeon} – ${n.foe}`;
}

/** A piece's tooltip: every source per kill, then its chance per run in each dungeon. */
function sourcesTip(g: Game, id: string, from: ItemSetDef['pieces'][number]['from']): string {
  if (!from.length) return tr('Ne tombe dans aucun donjon.');
  const kills = bestSources(from).map((s) => {
    const n = sourceNames(g.content, s);
    return tr`${n.dungeon} – ${n.foe} : ${pctText(s.chance)} par victoire`;
  });
  const runs = dropsOf(g.content, id).map((x) => tr`${x.dungeon.name} : ${pctText(x.chance)} par run`);
  return [...kills, '', ...runs].join('\n');
}

/**
 * The « Tenue de donjon » block (when `showsSet`, else nothing): the hero's Dungeon Set, « Tenue de donjon : Wildheart
 * 3/8 », and a line per piece, owned (worn or in the bag) in green, missing in grey with where it drops and the
 * wishlist's star. Every class has its set: a class without one would say so.
 */
export function setBlock(g: Game): string {
  if (!showsSet(g)) return '';
  const w = gameWish(g);
  const s = w.set;
  if (!s && !w.extras.length) return `<div class="cset none"><span class="csh">${tr`Tenue de donjon`}</span>${tr` : aucune pour cette classe.`}</div>`;
  const have = ownedOf(g.player, wishItems(w));
  const row = (id: string, where: string, tip: string, extra = false): string => {
    const it = contentItem(g, id);
    if (!it) return '';
    const own = have.has(id);
    const icon = `<img class="csi" src="${itemIcon(it)}" alt="" data-tip="1" style="border-color:${QC[it.quality]}">`;
    const place = own ? (Object.values(g.player.equipment).some((x) => x?.id === id) ? tr('porté') : tr('dans ton sac')) : where;
    const star = own ? '' : wishButton(g, id, true);
    const t = own || !tip ? '' : ` title="${esc(tip)}"`;
    return `<div class="csp${own ? ' own' : ''}${extra ? ' csxr' : ''}" data-pid="${esc(id)}">${icon}<span class="csm"><span class="csn"${linkAttr(it)}>${esc(it.name)}</span><span class="css"${t}>${esc(place)}</span></span>${star}</div>`;
  };
  const rows = w.kept.map((pc) => row(pc.item, sourceLine(g, pc.from), sourcesTip(g, pc.item, pc.from))).join('');
  const swapped = w.dropped
    .map((pc, i) => {
      const was = g.content.items?.[pc.item]?.name ?? pc.item;
      const by = g.content.items?.[w.extras[i]?.item]?.name ?? '';
      return `<div class="csr" title="${esc(tr`${was} : remplacée par ${by}, qui sert mieux ta spécialisation.`)}">${tr`${esc(was)} — remplacée par ${esc(by)}`}</div>`;
    })
    .join('');
  const c = wishCount(g.player, w);
  const eligible = (gm: Game, id: string) => dropsOf(gm.content, id).filter((d) => fitsOwn(d.dungeon, CONFIG.levels.max)).sort((a, b) => b.chance - a.chance);
  const perRun = (id: string, chance: number): string => {
    const d = eligible(g, id)[0];
    return d ? tr`${pctText(chance)} par run · ${d.dungeon.name}` : tr('ne tombe dans aucun donjon');
  };
  const xrows = w.extras
    .map((x) => {
      const tip = eligible(g, x.item).map((d) => tr`${d.dungeon.name} : ${pctText(d.chance)} par run`).join('\n');
      return row(x.item, perRun(x.item, x.chance), tip, true);
    })
    .join('');
  const xhead = w.extras.length ? `<div class="csh csx" title="${esc(tr('Un bleu des donjons 55-60 pour un emplacement que ta tenue ne couvre pas, ou qu’il sert mieux pour ta spécialisation.'))}">${tr`Compléments :`} <b>${c.extras[0]}/${c.extras[1]}</b></div>` : '';
  const emptyLine = w.empty.length ? `<div class="csr">${tr`Aucun bleu des donjons 55-60 pour : ${w.empty.map((k) => SLOT_LABEL[k]).join(', ')}.`}</div>` : '';
  const done = c.set[0] >= c.set[1] && c.extras[0] >= c.extras[1];
  const state = done ? tr(' : complète') : c.set[0] >= c.set[1] && c.extras[0] < c.extras[1] ? tr` : compléments ${c.extras[0]}/${c.extras[1]} à chercher` : '';
  const wished = wishItems(w).filter((id) => g.player.wishlist.includes(id)).length;
  const foot = wished ? tr`${wished} pièce${pl(wished)} sur ta liste de souhaits : le chercheur de groupe marque leurs donjons d’une étoile.` : tr('L’étoile met une pièce sur ta liste de souhaits : le chercheur de groupe marque ses donjons.');
  const total = w.kept.length + w.extras.length;
  const repl = w.dropped.length ? tr` ${w.dropped.length} pièce${w.dropped.length > 1 ? tr('s remplacées') : tr(' remplacée')} par mieux pour ta spécialisation.` : '';
  const title = tr`Les bleus de ta spécialisation (${specName(g, g.player.role)}), dans les donjons 55-60 : ${total} pièces. Changer de spécialisation change de tenue quand la tienne ne lui sert pas.${repl}`;
  const name = s ? setText(g, s) : '';
  return `<div class="cset"><div class="csh" title="${esc(title)}">${tr`Tenue de donjon :`} <b>${name}</b>${state}</div>${scrollWell('csrows', rows + swapped + xhead + xrows + emptyLine)}<div class="csf">${foot}</div></div>`;
}

/**
 * Cuts the set block's list to whole rows: its height becomes the sum of the rows that fit in `room` pixels, so the
 * list (its CSS max-height is the room) never shows a row cut across its bottom edge. Run after the window is drawn, before the scroll bar syncs.
 */
export function fitSetRows(el: HTMLElement): void {
  const list = el.querySelector<HTMLElement>('.qscroll.csrows');
  if (!list) return;
  list.style.maxHeight = '';
  const room = parseFloat(getComputedStyle(list).maxHeight) || 0;
  if (!room || list.scrollHeight <= room) return;
  let h = 0;
  for (const c of Array.from(list.children) as HTMLElement[]) {
    const end = c.offsetTop - list.offsetTop + c.offsetHeight;
    if (end > room) break;
    h = end;
  }
  list.style.maxHeight = `${h || room}px`;
}

/** The finder's star on a dungeon: one of its bosses or packs drops a wished item. */
export const starOf = (g: Game, d: DungeonDef): boolean => wishedIn(g, d).length > 0;

/** The finder's tooltip lines for a dungeon: each wished item it drops, « Casque X : 11 % par run ». */
export function wishLines(g: Game, d: DungeonDef): string[] {
  return wishedIn(g, d).map((x) => tr`${g.content.items?.[x.id]?.name ?? x.id} : ${pctText(x.chance)} par run`);
}

/** The tooltip's lines for an item: its set (« Tenue de donjon : Wildheart (3/8) ») and whether it is wished. */
export function tipSetLines(g: Game, it: Item): string {
  let h = '';
  const s = setOf(g.content, it);
  if (s) {
    const mine = gameSet(g)?.id === s.id;
    const n = ownedOf(g.player, s.pieces.map((x) => x.item)).size;
    h += tr`<div style="color:#ffd100">${mine ? tr('Tenue de donjon') : tr('Ensemble')} : ${esc(s.name)} (${n}/${s.pieces.length})</div>`;
  } else if (it.id && gameWish(g).extras.some((x) => x.item === it.id)) {
    h += `<div style="color:#ffd100">${tr`Complément de ta tenue de donjon`}</div>`;
  }
  if (isWished(g, it)) h += `<div style="color:#ffd36b">${tr`★ Sur ta liste de souhaits`}</div>`;
  return h;
}

/** An item can be wished: a content item that drops in one of the dungeons. */
export const canWish = (g: Game, it: Item): boolean => !!it.id && !!g.content.items?.[it.id] && dropsOf(g.content, it.id).length > 0;

/** « Au niveau 60, … » in the finder: the set the 55-60 dungeons drop, and how much of it the hero has. */
export function capLine(g: Game): string {
  const w = gameWish(g);
  if (g.player.level < CONFIG.levels.max || (!w.set && !w.extras.length)) return '';
  const have = ownedOf(g.player, wishItems(w));
  const left = wishItems(w).filter((id) => !have.has(id)).length;
  const best = left ? tr`Il te manque ${left} pièce${pl(left)}.` : tr('Ta tenue est complète.');
  const name = w.set ? ` (<b>${setText(g, w.set)}</b>)` : '';
  return `<p class="f60">${tr`Au niveau ${CONFIG.levels.max}, les donjons 55-60 donnent les bleus de ta tenue de donjon${name}. ${best}`}</p>`;
}
