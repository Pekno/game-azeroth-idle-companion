import { itemIcon } from '../assets/index.ts';
import type { DungeonDef, ItemSetDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { bestSources, gameSet, ownedPieces, setCount, setOf, showsSet, sourceNames } from '../sim/sets.ts';
import { specName } from '../sim/trainer.ts';
import type { Item } from '../sim/types.ts';
import { dropsOf, isWished, wishedIn } from '../sim/wishlist.ts';
import { esc, linkAttr, QC } from './kit.ts';

/*
 * The endgame's first pillar in the views: the hero's Dungeon Set (« Tenue de donjon ») in the character window, the
 * wishlist's stars and buttons (the set block, the bag's box, the roll frames), the finder's per-run chances.
 */

/** « 11 % », « 0,5 % », « 0,02 % »: a chance as a French percentage. */
export function pctText(x: number): string {
  const v = x * 100;
  const d = v >= 10 ? 0 : v >= 1 ? 1 : 2;
  return `${v.toFixed(d).replace('.', ',').replace(/,0+$/, '')} %`;
}

/** A content item (its template, with its id) as the views show it. */
export const contentItem = (g: Game, id: string): Item | null => {
  const t = g.content.items?.[id];
  return t ? { ...t, id } : null;
};

/** « Wildheart 3/8 »: the hero's Dungeon Set and how many of its pieces they own. */
export function setText(g: Game, s: ItemSetDef = gameSet(g)!): string {
  const [n, m] = setCount(g.player, s);
  return `${esc(s.name)} ${n}/${m}`;
}

/** The wishlist button of an item: « ★ Souhaiter », « Retirer de la liste » (`short`: the star alone, its words in its title). */
export function wishButton(g: Game, id: string, short = false): string {
  const on = g.player.wishlist.includes(id);
  const full = !on && g.player.wishlist.length >= CONFIG.wishlist.max;
  const title = on ? 'Retirer de ta liste de souhaits' : full ? `Ta liste de souhaits est pleine (${CONFIG.wishlist.max} objets)` : 'Ajouter à ta liste de souhaits : le donjon qui le fait tomber aura son étoile';
  const label = short ? '★' : on ? 'Retirer de la liste' : '★ Souhaiter';
  return `<button class="${short ? 'wstar' : 'btn'}${on ? ' on' : ''}" data-wish="${esc(id)}" title="${esc(title)}" aria-pressed="${on}"${full ? ' disabled' : ''}>${label}</button>`;
}

/** Where a piece drops, its likeliest source: « Scholomance – Darkmaster Gandling, 22 % » (per kill), else that it drops nowhere. */
function sourceLine(g: Game, from: ItemSetDef['pieces'][number]['from']): string {
  const best = bestSources(from)[0];
  if (!best) return 'ne tombe dans aucun donjon';
  const n = sourceNames(g.content, best);
  return `${n.dungeon} – ${n.foe}, ${pctText(best.chance)}`;
}

/** A piece's tooltip: every source per kill, then its chance per run in each dungeon. */
function sourcesTip(g: Game, id: string, from: ItemSetDef['pieces'][number]['from']): string {
  if (!from.length) return 'Ne tombe dans aucun donjon.';
  const kills = bestSources(from).map((s) => {
    const n = sourceNames(g.content, s);
    return `${n.dungeon} – ${n.foe} : ${pctText(s.chance)} par victoire`;
  });
  const runs = dropsOf(g.content, id).map((x) => `${x.dungeon.name} : ${pctText(x.chance)} par run`);
  return [...kills, '', ...runs].join('\n');
}

/**
 * The « Tenue de donjon » block (when `showsSet`, else nothing): the hero's Dungeon Set, « Tenue de donjon : Wildheart
 * 3/8 », and a line per piece, owned (worn or in the bag) in green, missing in grey with where it drops and the
 * wishlist's star. Every class has its set: a class without one would say so.
 */
export function setBlock(g: Game): string {
  if (!showsSet(g)) return '';
  const s = gameSet(g);
  if (!s) return `<div class="cset none"><span class="csh">Tenue de donjon</span> : aucune pour cette classe.</div>`;
  const have = ownedPieces(g.player, s);
  const rows = s.pieces
    .map((pc) => {
      const it = contentItem(g, pc.item);
      if (!it) return '';
      const own = have.has(pc.item);
      const icon = `<img class="csi" src="${itemIcon(it)}" alt="" data-tip="1" style="border-color:${QC[it.quality]}">`;
      const where = own ? (Object.values(g.player.equipment).some((x) => x?.id === pc.item) ? 'porté' : 'dans ton sac') : sourceLine(g, pc.from);
      const star = own ? '' : wishButton(g, pc.item, true);
      const tip = own ? '' : ` title="${esc(sourcesTip(g, pc.item, pc.from))}"`;
      return `<div class="csp${own ? ' own' : ''}" data-pid="${esc(pc.item)}">${icon}<span class="csm"><span class="csn"${linkAttr(it)}>${esc(it.name)}</span><span class="css"${tip}>${esc(where)}</span></span>${star}</div>`;
    })
    .join('');
  const wished = s.pieces.filter((pc) => g.player.wishlist.includes(pc.item)).length;
  const foot = wished ? `${wished} pièce${wished > 1 ? 's' : ''} sur ta liste de souhaits : le chercheur de groupe marque leurs donjons d’une étoile.` : 'L’étoile met une pièce sur ta liste de souhaits : le chercheur de groupe marque ses donjons.';
  return `<div class="cset"><div class="csh" title="${esc(`Les bleus de ta spécialisation (${specName(g, g.player.role)}), dans les donjons 55-60 : ${s.pieces.length} pièces. Changer de spécialisation change de tenue quand la tienne ne lui sert pas.`)}">Tenue de donjon : <b>${setText(g, s)}</b></div>${rows}<div class="csf">${foot}</div></div>`;
}

/** The finder's star on a dungeon: one of its bosses or packs drops a wished item. */
export const starOf = (g: Game, d: DungeonDef): boolean => wishedIn(g, d).length > 0;

/** The finder's tooltip lines for a dungeon: each wished item it drops, « Casque X : 11 % par run ». */
export function wishLines(g: Game, d: DungeonDef): string[] {
  return wishedIn(g, d).map((x) => `${g.content.items?.[x.id]?.name ?? x.id} : ${pctText(x.chance)} par run`);
}

/** The tooltip's lines for an item: its set (« Tenue de donjon : Wildheart (3/8) ») and whether it is wished. */
export function tipSetLines(g: Game, it: Item): string {
  let h = '';
  const s = setOf(g.content, it);
  if (s) {
    const [n, m] = setCount(g.player, s);
    const mine = gameSet(g)?.id === s.id;
    h += `<div style="color:#ffd100">${mine ? 'Tenue de donjon' : 'Ensemble'} : ${esc(s.name)} (${n}/${m})</div>`;
  }
  if (isWished(g, it)) h += `<div style="color:#ffd36b">★ Sur ta liste de souhaits</div>`;
  return h;
}

/** An item can be wished: a content item that drops in one of the dungeons. */
export const canWish = (g: Game, it: Item): boolean => !!it.id && !!g.content.items?.[it.id] && dropsOf(g.content, it.id).length > 0;

/** « Au niveau 60, … » in the finder: the set the 55-60 dungeons drop, and how much of it the hero has. */
export function capLine(g: Game): string {
  const s = gameSet(g);
  if (g.player.level < CONFIG.levels.max || !s) return '';
  const left = s.pieces.filter((pc) => !ownedPieces(g.player, s).has(pc.item));
  const best = left.length ? `Il te manque ${left.length} pièce${left.length > 1 ? 's' : ''}.` : 'Ta tenue est complète.';
  return `<p class="f60">Au niveau ${CONFIG.levels.max}, les donjons 55-60 donnent les bleus de ta tenue de donjon (<b>${setText(g, s)}</b>). ${best}</p>`;
}
