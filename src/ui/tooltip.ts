import { decimal, pl, tr } from '../i18n/index.ts';
import { bagGain, isBag } from '../sim/bags.ts';
import { buffOf, buffText } from '../sim/buffs.ts';
import { enchantLines, enchantText, mantleOf } from '../sim/enchant.ts';
import { craftActive, craftName, recipeItemBlock, recipeOfItem, usesOf } from '../sim/crafting.ts';
import type { Game } from '../sim/game.ts';
import { fillsSlot, isCosmetic, wearLevel, wearTalentFor } from '../sim/items.ts';
import { isJunk, isUp, upGain, usable } from '../sim/player.ts';
import type { Item } from '../sim/types.ts';
import { CONFIG } from '../sim/config.ts';
import { durOf, hasDurability } from '../sim/scale.ts';
import { $, coins, durText, esc, QC, slotLine, TONE } from './kit.ts';
import { rel, screenH, screenW } from './screen.ts';
import { itemHeldProcLines, itemUseLines } from './spell-text.ts';
import { tipSetLines } from './wishlist.ts';

/** The French of a wand's damage school (« 35 - 66 Dégâts de feu »). */
const WAND_SCHOOL: Partial<Record<string, string>> = { holy: tr('sacrés'), fire: tr('de feu'), nature: tr('de nature'), frost: tr('de givre'), shadow: tr('d’ombre'), arcane: tr('d’arcanes') };

/** [sentence, color, short label] describing how an item fits the hero; null for an item nobody wears (a quest item, a trade good, junk), which the client gives no such line. */
export function itemFit(g: Game, it: Item): [string, string, string] | null {
  // The very item the hero wears (a bag worn too): never an upgrade on itself.
  if (Object.values(g.player.equipment).includes(it) || g.player.bags.includes(it)) return [tr('Équipé'), TONE.dim, tr('Équipé')];
  // A bag fits by the cells it would add (bags.ts), not by gear's rules.
  if (isBag(it)) {
    const n = bagGain(g, it) ?? 0;
    return n > 0 ? [tr`Ajoute ${n} emplacement${pl(n)}`, '#4cc75a', tr('Amélioration')] : [tr('Pas plus grand que tes sacs'), TONE.dim, tr('Pas une amélioration')];
  }
  if (!it.slot) return null;
  const from = wearLevel(it, g.content, g.player.cls, g.player.talents);
  if (from === null) {
    // A weapon only a talent of the hero's tree would let them wield (Two-Handed Axes and Maces): say which.
    const talent = wearTalentFor(it, g.content, g.player.cls);
    return [talent ? tr`Requiert le talent ${talent.name}` : tr('Ta classe ne peut pas le porter'), '#ff7a6e', tr('Inutilisable')];
  }
  if (from > (it.req ?? 0) && g.player.level < from) return [tr`Tu porteras les ${tr(it.type ?? '').toLowerCase()} au niveau ${from}`, '#ff7a6e', tr('Trop tôt')];
  if (g.player.level < (it.req ?? 0)) return [tr`Utilisable au niveau ${it.req}`, '#ff7a6e', tr('Trop tôt')];
  // A shirt or a tabard is dress, not gear: worn in an empty slot, never an upgrade.
  if (isCosmetic(it)) return [fillsSlot(g.player, it, g.content) ? tr('Tu peux le porter (esthétique)') : tr('Esthétique : ton emplacement est pris'), TONE.dim, tr('Esthétique')];
  if (!usable(g, it)) return [tr('Tu peux le porter, mais il n’est pas fait pour ta classe'), '#e6a23c', tr('Pas pour ta classe')];
  if (isUp(g, it)) return [tr`Amélioration (+${String(upGain(g, it) ?? 0).replace('.', decimal())} de score)`, '#4cc75a', tr('Amélioration')];
  return [tr('Moins bien que ton objet équipé'), '#e6a23c', tr('Pas une amélioration')];
}

const comma = (n: number, d: number) => n.toFixed(d).replace('.', decimal());
const split = (a: string, b: string) => `<div style="display:flex;justify-content:space-between"><span>${a}</span><span>${b}</span></div>`;

/**
 * What a crafter wants to read on an item: a recipe item says what it teaches and whether the hero can learn it (the button is in the bag's box and the item's
 * card), a reagent or a tool says which crafts ask for it, in green when the hero practices one.
 */
function craftLines(g: Game, it: Item): string {
  const r = recipeOfItem(g.content, it.id);
  if (r) {
    const why = recipeItemBlock(g, r);
    return `<div>${tr`Apprend : ${esc(r.name)} (${esc(craftName(r.craft))} ${r.skill})`}</div><div style="color:${why ? '#ff7a6e' : '#4cc75a'}">${why ? esc(why) : tr('Tu peux l’apprendre.')}</div>`;
  }
  const uses = usesOf(g.content, it.id);
  if (!uses.length) return '';
  const mine = uses.some((c) => craftActive(g, c));
  return `<div style="color:${mine ? '#4cc75a' : TONE.dim}">${tr`Sert en : ${uses.map((c) => esc(craftName(c))).join(', ')}`}</div>`;
}

/** An item's tooltip; `foreign`: it is another person's (the inspect window): no fit line, set count or price, which speak of the hero. */
export function tipHTML(g: Game, it: Item, foreign = false): string {
  const gray = it.quality === 'gray';
  // Older saves have neither type nor grip on their items: the content's base of that kind fills in.
  const base = it.type === undefined ? g.content.itemBases.find((b) => b.kind === it.kind) : undefined;
  let h = `<div style="color:${QC[it.quality]};font-weight:700;font-size:14px">${esc(it.name)}</div>`;
  // A bag: its cells, where gear shows its slot (Classic's « Sac de 8 emplacements »).
  if (isBag(it)) h += `<div>${tr`Sac de ${it.slots} emplacements`}</div>`;
  // The client's line under the name of a class-12 item: it is for its quest, and nobody buys it.
  if (it.kind === 'quest') h += `<div>${tr`Objet de quête`}</div>`;
  if (!gray && it.slot) h += `<div>${tr`Lié quand ramassé`}</div>${split(base ? tr(base.slotLabel) : slotLine(it), esc(tr(it.type ?? base?.typeLabel ?? '')))}`;
  if (it.dmg) {
    const { min, max, speed, school } = it.dmg;
    // (A wand shoots in a school: « 35 - 66 Dégâts d’arcanes ».)
    h += split(tr`${min} - ${max} Dégâts${school ? ` ${WAND_SCHOOL[school] ?? ''}` : ''}`, tr`Vitesse ${comma(speed, 2)}`);
    h += `<div>${tr`(${comma((min + max) / 2 / speed, 1)} dégâts par seconde)`}</div>`;
  }
  if (it.armor) h += `<div>${tr`${it.armor} Armure`}</div>`;
  for (const s of it.stats) h += `<div>+${s.v} ${esc(tr(s.stat))}</div>`;
  // Spells and enchantments, green; an unrolled template (a quest reward's preview) says its suffix is rolled on pickup.
  for (const line of it.effects ?? []) h += `<div style="color:#2fe04a">${esc(line)}</div>`;
  // The enchantment on the piece (the hero's own), green like the client's.
  for (const line of enchantLines(g.content, it)) h += `<div class="tenchant" style="color:#2fe04a">${esc(line)}</div>`;
  if (it.suffixPool) h += `<div style="color:#2fe04a">${tr`&lt;Enchantement aléatoire&gt;`}</div>`;
  for (const line of it.extra ?? []) h += `<div>${esc(line)}</div>`;
  if (it.effect) h += `<div style="color:#2fe04a">${esc(it.effect)}</div>`;
  // A conjured stone's own spells: the Healthstone's and the Spellstone's use, the Firestone's proc on the main hand's blows.
  const scope = { item: (id: string) => g.content.items[id], useSpell: (id: number) => g.content.spells[id] };
  const useSpell = it.cast ? g.content.spells[it.cast.spell] : undefined;
  if (useSpell) for (const line of itemUseLines(useSpell, scope)) h += `<div style="color:#2fe04a">${esc(line)}</div>`;
  if (it.heldProc) for (const line of itemHeldProcLines(it.heldProc, g.content.spells[it.heldProc.spell], scope)) h += `<div style="color:#2fe04a">${esc(line)}</div>`;
  // Under the stats, as the genre's tooltips have it; red when worn out, and what a broken item no longer does.
  if (hasDurability(it)) {
    const d = durOf(it);
    h += `<div${d < CONFIG.repair.warnBelow ? ` style="color:${TONE.red}"` : ''}>${durText(it)}</div>`;
    if (d <= 0) h += `<div style="color:${TONE.red}">${tr`Cassé : ni armure, ni caractéristiques, ni score tant que le forgeron ne l’a pas réparé.`}</div>`;
  }
  // Only the level the item asks, as the genre's tooltips have it: a quest's reward asks none (the quest was its gate).
  if (it.req && it.slot) h += `<div style="color:${!foreign && g.player.level < it.req ? '#ff7a6e' : 'inherit'}">${tr`Niveau ${it.req} requis`}</div>`;
  if (foreign) return h;
  // A consumable that lays a timed buff says what it does and for how long (« Utiliser » is the bag's button).
  const buff = buffOf(g.content, it.id);
  const mantle = mantleOf(g.content, it.id);
  if (mantle) h += `<div style="color:#2fe04a">${tr`Utiliser : enchante tes épaulières (${esc(enchantText(mantle.enchant).join(', '))}).`}</div>`;
  if (buff) h += buff.playable ? `<div style="color:#2fe04a">${tr`Utiliser : ${esc(buffText(g.content, buff))}.`}</div>` : `<div style="color:${TONE.dim}">${tr`Son effet n’existe pas dans ce jeu.`}</div>`;
  h += craftLines(g, it);
  // Its set and how many of its pieces the hero has (« Tenue de donjon : Wildheart (3/8) »), and the wishlist.
  h += tipSetLines(g, it);
  // (Only what is worn has a fit: a Healthstone or a quest item is used, never worn: `itemFit` gives none.)
  const f = gray ? null : itemFit(g, it);
  if (f) h += `<div style="color:${f[1]}">${f[0]}</div>`;
  // Junk in the bag: what the innkeeper does with it (the bag had it in the picked item's box until #102).
  if (!foreign && g.player.bag.includes(it) && isJunk(g, it)) h += `<div style="color:${TONE.dim}">${tr`L’aubergiste te le rachètera cette nuit.`}</div>`;
  // A stack sells whole: its price, then one's. No price (the dump's SellPrice 0: a quest's ring, a key) is no line, as
  // the genre's tooltips have it.
  const n = it.count ?? 1;
  if (!it.price || it.kind === 'quest') return h;
  return h + `<div style="color:${TONE.gold}">${tr`Prix de vente : ${coins(it.price * n)}${n > 1 ? ` <span style="color:var(--muted)">(${n} × ${coins(it.price)})</span>` : ''}`}</div>`;
}

export function showTip(g: Game, it: Item, el: Element): void {
  placeTip(tipHTML(g, it), el);
}

/** A tooltip of any content, beside an element (right of it, else left), kept on screen. */
export function placeTip(html: string, el: Element): void {
  const tip = $('tip');
  tip.innerHTML = html;
  tip.hidden = false;
  placeBeside(tip, el);
}

/** A 240-px box beside an element (right of it, else left), kept on screen. */
export function placeBeside(box: HTMLElement, el: Element): void {
  const e = rel(el);
  let x = e.r + 8;
  let y = e.y - 4;
  if (x + 244 > screenW() - 4) x = e.x - 248;
  const h = box.offsetHeight;
  if (y + h > screenH() - 4) y = screenH() - 4 - h;
  box.style.left = `${Math.max(4, x)}px`;
  box.style.top = `${Math.max(4, y)}px`;
}

export function hideTip(): void {
  $('tip').hidden = true;
}

/** Hover and focus tooltips on an element, for the item `get` returns when the tip opens (nothing: no tip). */
export function bindTipOf(g: Game, el: HTMLElement, get: () => Item | undefined): void {
  const open = () => {
    const it = get();
    if (it) showTip(g, it, el);
  };
  el.addEventListener('pointerenter', open);
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', open);
  el.addEventListener('blur', hideTip);
}

/** Hover and focus tooltips on an element, for a given item. */
export function bindTip(g: Game, el: HTMLElement, it: Item): void {
  el.addEventListener('pointerenter', () => showTip(g, it, el));
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', () => showTip(g, it, el));
  el.addEventListener('blur', hideTip);
}
