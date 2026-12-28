import { tr } from '../i18n/index.ts';
import { buffOf, openOf, useBlock } from '../sim/buffs.ts';
import { enchantOf, mantleOf } from '../sim/enchant.ts';
import { recipeOfItem } from '../sim/crafting.ts';
import type { Command } from '../sim/commands.ts';
import type { Game } from '../sim/game.ts';
import { wearable } from '../sim/player.ts';
import type { Item } from '../sim/types.ts';
import { xButton } from './frame.ts';
import { $, esc, linkedItem } from './kit.ts';
import { hideTip, placeBeside, tipHTML } from './tooltip.ts';
import type { App } from './types.ts';
import { canWish, wishButton } from './wishlist.ts';
import { onLifeEnd } from './life.ts';
import { lifeSignal } from './life.ts';

/*
 * An item's card: a click on an item's name (`linkAttr` in ui/kit.ts), in the chat or in any window, keeps its tooltip's
 * lines up beside the name (the bag's own copy when the hero holds one: its count, its enchantment), and under them the
 * wishlist's star for any item that drops in a dungeon. It has no bag action (#102, as the client: what is held is equipped,
 * used, learned or sold with a right click in the bag, destroyed by dropping it out of the bag). The ×, Escape, a click
 * elsewhere or on the same name close it. A tooltip can't be clicked, so a name inside one stays plain text.
 */

/** The item the card shows. */
let shown: Item | null = null;

/** The card's one action: the wishlist's star (« ★ Souhaiter », « Retirer de la liste ») of an item that drops in a dungeon. */
const cardActions = (g: Game, it: Item): string => (canWish(g, it) ? `<div class="row" style="margin-top:6px">${wishButton(g, it.id!)}</div>` : '');

/**
 * What a right click on the bag's item `index` does, as the client's: sells it while the innkeeper's window is open (a quest item
 * has no buyer), else equips a piece of gear, else uses what lays a buff, opens or enchants, else learns a recipe; null when
 * nothing applies. A blocked one is refused by the sim, which says why in the chat.
 */
export function rightClickCommand(g: Game, index: number): Command | null {
  const it = g.player.bag[index];
  if (!it) return null;
  if (g.zone.shop && it.kind !== 'quest') return { type: 'sell', bagIndex: index };
  if (wearable(g, it)) return { type: 'equip', bagIndex: index };
  if (buffOf(g.content, it.id) || mantleOf(g.content, it.id) || openOf(g.content, it.id)) return { type: 'useItem', bagIndex: index };
  if (recipeOfItem(g.content, it.id)) return { type: 'learnRecipe', bagIndex: index };
  return null;
}

/**
 * The client's question before a right click that would take an enchantment off (Argent Dawn's mantle over the shoulders'
 * enchantment): « Remplacer « X » par « Y » ? », the player's word the sim asks for (`replace`); null when nothing would be
 * replaced, or when the use is refused anyway (the sim says why).
 */
export function replaceQuestion(g: Game, index: number): string | null {
  const it = g.player.bag[index];
  const mantle = it ? mantleOf(g.content, it.id) : undefined;
  const old = mantle ? enchantOf(g.content, g.player.equipment.shoulders) : undefined;
  if (!mantle || !old || useBlock(g, index)) return null;
  return tr`Remplacer « ${esc(old.name)} » par « ${esc(mantle.enchant.name)} » ?`;
}

/**
 * Where the bag holds the item: this very one, else one of the same name for a world item (a chat line's stack was
 * merged, a saved loot log's item is a copy, a quest reward is a template). Never for what the hero wears: that one
 * is not in the bag, even with a second copy there.
 */
function bagIndexOf(g: Game, it: Item): number {
  const p = g.player;
  const own = p.bag.indexOf(it);
  if (own >= 0) return own;
  if (!it.id || Object.values(p.equipment).includes(it) || p.bags.includes(it)) return -1;
  return p.bag.findIndex((x) => x.id === it.id && x.name === it.name);
}

function draw(g: Game, it: Item): void {
  const i = bagIndexOf(g, it);
  const held = i >= 0 ? g.player.bag[i] : it;
  const box = $('itemCard');
  box.setAttribute('aria-label', held.name);
  box.innerHTML = xButton(`data-cardx aria-label="${tr('Fermer')}"`, '', 'wx') + tipHTML(g, held) + cardActions(g, held);
}

function open(g: Game, it: Item, el: Element): void {
  shown = it;
  hideTip();
  const box = $('itemCard');
  draw(g, it);
  box.hidden = false;
  placeBeside(box, el);
}

/** Closes the card: true when it was open. */
export function closeItemCard(): boolean {
  if (!shown) return false;
  shown = null;
  $('itemCard').hidden = true;
  return true;
}

/** The bag changed (a wish, a stack sold at the inn): the card follows, where it is. */
export function refreshItemCard(app: App): void {
  if (shown) draw(app.game, shown);
}

/** Item names are clicked before anything they sit in (a capture on the screen): a window's rows never see that click. */
export function initItemCard(app: App): void {
  $('screen').addEventListener(
    'click',
    (e) => {
      const target = e.target as Element;
      const name = target.closest<HTMLElement>('[data-il]');
      const it = name ? linkedItem(name.dataset.il) : undefined;
      if (name && it) {
        e.stopPropagation();
        if (it === shown) closeItemCard();
        else open(app.game, it, name);
      } else if (target.closest('[data-cardx]') || !target.closest('#itemCard')) closeItemCard();
    },
    { capture: true, signal: lifeSignal() },
  );
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = null;
});
