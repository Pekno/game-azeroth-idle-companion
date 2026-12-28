import { decimal, percent, tr } from '../i18n/index.ts';
import { itemIcon, professionIcon, type Art } from '../assets/index.ts';
import type { CraftId, RecipeDef } from '../content/types.ts';
import { buffOf, buffText } from '../sim/buffs.ts';
import { CATEGORIES, canMake, castBlock, categoryOf, cdText, CRAFT_NAME, craftName, craftProgress, craftsOf, craftState, disenchantRows, enchantBlock, enchantOfRecipe, knownRecipes, missingText, noTargetWhy, queueBlock, queueTotals, recipeById, recipeTargets, shadeOf, skillUpChance, specName, type Category, type Shade } from '../sim/crafting.ts';
import { DISENCHANT_ID } from '../content/enchants.ts';
import { enchantOf, enchantText } from '../sim/enchant.ts';
import type { SlotKey } from '../sim/types.ts';
import type { Game } from '../sim/game.ts';
import { itemCount } from '../sim/player.ts';
import { rankIndex, rankName } from '../sim/professions.ts';
import { span } from './aura-text.ts';
import { frameClose, frameTitle, ringImg, scrollPart, wellButton } from './frame.ts';
import { at, cbx, esc, frameImg, FRAME_K, QC, SLOT_LABEL, slotLine } from './kit.ts';
import { itemFit, bindTip } from './tooltip.ts';
import { isBag } from '../sim/bags.ts';
import { stepper } from './town.ts';
import { dropdown, onPick, type DdOption } from './dropdown.ts';
import type { App } from './types.ts';
import { bindGuildTab, guildAvailable, guildClick, guildFramed, guildTab } from './trade-orders.ts';

/*
 * The trade-skill window (T): the client's trade-skill frame, widened (tools/lib/ui-spec.ts tradeFrame). A tab per craft the hero practices; the head band
 * holds the craft's skill and its rank bar, a filter by kind of product and « Fabricable seulement »; the list (the recipes the hero knows, under their kind,
 * in Classic's colors: orange, yellow, green, gray; the number is how many the bags can make) beside the picked recipe: its item over its reagents, its tools,
 * its cast time, its chance of a skill point, the queue and the cast under way. « Créer » puts copies in the queue (a saved queue: it plays at the Town, where
 * the Town window opens and stays open while a cast runs); « Tout créer » as many as the bags allow. Readable anywhere: away from the Town, it says the queue
 * plays at the next stop. Every fact is on the page: nothing is a tooltip alone.
 *
 * Enchanting (Phase 6): an enchantment recipe has no product, so its top box says its effect, the worn piece it is aimed at (a list of the pieces that can take it, or why
 * none can) and the enchantment already there; its button reads « Enchanter », or « Remplacer <the old one> » when there is one (that click is the player's word). The tab's
 * other view, « Désenchanter », lists the bag items that can be (what the skill asks, a red warning on anything better than what is worn or part of a set) with a button each.
 */

/** Classic's recipe colors. */
export const SHADE_COLOR: Readonly<Record<Shade, string>> = { orange: '#ff8040', yellow: '#ffff00', green: '#40c040', gray: '#9d9d9d' };
const SHADE_WORD: Readonly<Record<Shade, string>> = { orange: 'orange', yellow: tr('jaune'), green: tr('vert'), gray: tr('gris') };

/** The craft the window shows: the one picked if the hero still has it, else their first. */
function craftOf(app: App): CraftId | null {
  const mine = craftsOf(app.game);
  const want = app.ui.tradeCraft;
  return want && mine.includes(want) ? want : (mine[0] ?? null);
}

/** The recipes the list shows: the filter's kind, and only what the bags can make when asked; ordered by color (orange first) then the skill they ask, hardest first. */
function listed(app: App, craft: CraftId): RecipeDef[] {
  const g = app.game;
  const order: Shade[] = ['orange', 'yellow', 'green', 'gray'];
  return knownRecipes(g, craft)
    .filter((r) => r.product || r.enchant)
    .filter((r) => app.ui.tradeFilter === 'all' || categoryOf(g.content, r) === app.ui.tradeFilter)
    .filter((r) => !app.ui.tradeMakeable || canMake(g, r) > 0)
    .sort((a, b) => order.indexOf(shadeOf(g, a)) - order.indexOf(shadeOf(g, b)) || b.skill - a.skill || (a.name < b.name ? -1 : 1));
}

/** The picked recipe: the one chosen if it is listed, else the first listed. */
function picked(app: App, rows: RecipeDef[]): RecipeDef | null {
  return rows.find((r) => r.id === app.ui.tradeSel) ?? rows[0] ?? null;
}

/** The head band: the craft's name and rank, its skill bar and number, the filter and the toggle. */
function headHTML(app: App, craft: CraftId): string {
  const g = app.game;
  const st = craftState(g, craft)!;
  const def = g.content.crafting.professions.find((d) => d.id === craft)!;
  const k = rankIndex(st.max);
  const spec = st.spec ? ` · ${esc(specName(g.content, craft, st.spec))}` : '';
  const kinds = CATEGORIES.filter((c) => knownRecipes(g, craft).some((r) => (r.product || r.enchant) && categoryOf(g.content, r) === c));
  const opts: DdOption[] = ['all', ...kinds].map((c) => ({ value: c, label: c === 'all' ? tr('Tout') : c }));
  const pct = Math.round((st.skill / st.max) * 100);
  return (
    `<span class="tname" title="${esc(def.name)}">${esc(craftName(craft))} · ${esc(rankName(g.content, k))}${spec}</span>` +
    `<span class="tskill"><span class="bar"><i style="width:${pct}%;background:#3aa0ff"></i></span><b>${st.skill}/${st.max}</b></span>` +
    `<label class="tfl">${tr`Filtre : ${dropdown({ id: 'tfilter', options: opts, value: app.ui.tradeFilter, ariaLabel: tr('Filtre') })}`}</label>` +
    `<span class="dr tmk" data-act="tradeMakeable" title="${tr`N’afficher que ce que tes sacs permettent de fabriquer`}">${cbx(app.ui.tradeMakeable)}<span>${tr`Fabricable seulement`}</span></span>`
  );
}

/** The list: the recipes under their kind. */
function listHTML(app: App, rows: RecipeDef[], sel: RecipeDef | null, craft: CraftId): string {
  const g = app.game;
  // Enchanting's list opens on its other view.
  const dis = craft === 'enchanting' ? `<button class="trow tdisbtn" data-act="tradeView" data-v="disenchant"><img class="px" src="${professionIcon('enchanting')}" width="16" height="16" alt=""><span class="tn">${tr`Désenchanter…`}</span><span class="tc has">(${disenchantRows(g).length})</span></button>` : '';
  if (!rows.length) return `${dis}<div class="tnone">${app.ui.tradeMakeable ? tr('Tes sacs ne permettent de fabriquer rien de ce filtre.') : tr('Aucune recette de ce filtre : apprends-en chez l’entraîneur des métiers, ou dans un plan trouvé.')}</div>`;
  let out = dis;
  for (const cat of CATEGORIES) {
    const inCat = rows.filter((r) => categoryOf(g.content, r) === cat);
    if (!inCat.length) continue;
    out += `<div class="tsec">${cat}</div>`;
    for (const r of inCat) {
      const n = canMake(g, r);
      const tmpl = r.product ? g.content.items[r.product.item] : undefined;
      const made = r.product && r.product.count > 1 ? ` ×${r.product.count}` : '';
      out +=
        `<button class="trow${sel?.id === r.id ? ' on' : ''}" data-tsel="${r.id}" style="color:${SHADE_COLOR[shadeOf(g, r)]}" aria-label="${esc(r.name)}">` +
        `<img class="px" src="${tmpl ? itemIcon(tmpl) : professionIcon(r.craft)}" width="16" height="16" alt=""><span class="tn">${esc(r.name)}${made}</span><span class="tc${n ? ' has' : ''}">(${n})</span></button>`;
    }
  }
  return out;
}

/** « 2 × Fiery Core 2/4 », an item on a line of the pane, its icon with the item's tooltip. */
export function stackLine(g: Game, item: string, need: number, mark?: string): string {
  const have = itemCount(g.player, item);
  const ok = have >= need;
  const tmpl = g.content.items[item];
  return (
    `<div class="trg"><img class="px" data-mtip="${item}" src="${itemIcon(tmpl)}" width="16" height="16" alt=""><span class="tn">${esc(tmpl?.name ?? item)}</span>` +
    `<b style="color:${ok ? '#4cc75a' : '#ff7a6e'}">${mark ?? `${have}/${need}`}</b></div>`
  );
}

/** The pane's top box: the product as a short card (its icon carries the item's whole tooltip): name, kind, damage or armor, stats, effects, level and how it fits the hero. */
export function itemBox(g: Game, r: RecipeDef): string {
  const it = g.content.items[r.product!.item];
  const n = r.product!.count;
  const range = r.product!.max && r.product!.max > n ? span(n, r.product!.max) : `${n}`;
  const lines: string[] = [];
  if (it.slot) lines.push(`${esc(slotLine(it))}${it.type ? ` · ${esc(tr(it.type))}` : ''}`);
  if (it.dmg) lines.push(tr`${it.dmg.min} - ${it.dmg.max} Dégâts · Vitesse ${it.dmg.speed.toFixed(2).replace('.', decimal())}`);
  const body = [it.armor ? tr`${it.armor} Armure` : '', ...it.stats.map((x) => `+${x.v} ${tr(x.stat)}`)].filter(Boolean);
  if (body.length) lines.push(esc(body.join(' · ')));
  for (const e of [...(it.effects ?? []), ...(it.extra ?? []), ...(it.effect ? [it.effect] : [])]) lines.push(`<span style="color:#2fe04a">${esc(e)}</span>`);
  // An elixir, a flask or a potion of a duration says what it does (« Utiliser » is the bag's button).
  const buff = buffOf(g.content, r.product!.item);
  if (buff?.playable) lines.push(`<span style="color:#2fe04a">${tr`Utiliser : ${esc(buffText(g.content, buff))}`}</span>`);
  if (it.req && it.slot) lines.push(`<span style="color:${g.player.level < it.req ? '#ff7a6e' : 'inherit'}">${tr`Niveau ${it.req} requis`}</span>`);
  if (it.quality !== 'gray' && !isBag(it) && it.slot) {
    const fit = itemFit(g, it);
    if (fit) lines.push(`<span style="color:${fit[1]}">${esc(fit[0])}</span>`);
  }
  if (n > 1 || r.product!.max) lines.push(tr`Fabrique : ${range}`);
  return (
    `<div class="titem"><img class="px" data-mtip="${r.product!.item}" src="${itemIcon(it)}" width="32" height="32" alt="">` +
    `<div class="tcard"><div class="tiname" style="color:${QC[it.quality]}">${esc(it.name)}</div>${lines.map((l) => `<div>${l}</div>`).join('')}</div></div>`
  );
}

/** The slot the enchantment is aimed at: the one picked if it still takes it, else the first piece that does (null: none). */
export function targetSlot(app: App, r: RecipeDef): SlotKey | null {
  const list = recipeTargets(app.game, r);
  return list.find((t) => t.slot === app.ui.tradeSlot)?.slot ?? list[0]?.slot ?? null;
}

/** The pane's top box for an enchantment: its effect, the piece it goes on (a choice among the worn pieces that take it), and what that piece bears now. */
export function enchantBox(app: App, r: RecipeDef): string {
  const g = app.game;
  const def = enchantOfRecipe(g.content, r);
  const targets = recipeTargets(g, r);
  const slot = targetSlot(app, r);
  const cur = slot ? g.player.equipment[slot] : undefined;
  const old = enchantOf(g.content, cur);
  const opts: DdOption[] = targets.map((t) => ({ value: t.slot, label: `${SLOT_LABEL[t.slot]} — ${t.item.name}` }));
  const target = targets.length
    ? dropdown({ id: 'ttarget', options: opts, value: slot ?? '', ariaLabel: tr('Cible') })
    : `<span style="color:#ff7a6e">${tr`aucune pièce : ${esc(def ? noTargetWhy(g, r) : tr('enchantement inconnu'))}`}</span>`;
  const now = !slot ? '—' : old ? `<span style="color:#2fe04a">${esc(old.name)}</span>` : tr('aucun');
  return (
    `<div class="titem"><img class="px" src="${professionIcon(r.craft)}" width="32" height="32" alt="">` +
    `<div class="tcard"><div class="tiname" style="color:#ffd100">${esc(r.name)}</div>` +
    `<div>${tr`Effet :`} <span style="color:#2fe04a">${esc(def ? enchantText(def).join(', ') : '?')}</span></div>` +
    `<div class="tft">${tr`Cible : ${target}`}</div>` +
    `<div>${tr`Enchantement actuel : ${now}`}</div></div></div>`
  );
}

/** The pane's lower box: where the queue plays, the chance of a skill point, the reagents, the tools, the times, what is missing, the queue and the cast under way. */
function reagentsBox(app: App, r: RecipeDef): string {
  const g = app.game;
  const p = g.player;
  const shade = shadeOf(g, r);
  const chance = skillUpChance(shade) / 10;
  const color = SHADE_COLOR[shade];
  let h = `<div class="tline tnote">${g.zone.shop ? tr('En ville : la file joue tant que la fenêtre de la ville reste ouverte.') : tr('Hors de la ville : la file joue à ta prochaine nuit à l’auberge.')}</div>`;
  h += `<div class="tline">${tr`Progression :`} <b style="color:${color}">${chance}${percent()}</b> ${tr`(${SHADE_WORD[shade]}) · orange sous ${r.yellow}, jaune ${r.yellow}, vert ${r.green}, gris ${r.gray}`}</div>`;
  h += `<div class="tsub">${tr`Réactifs`}</div>${r.reagents.map((x) => stackLine(g, x.item, x.count)).join('')}`;
  if (r.tools?.length) h += `<div class="tsub">${tr`Outils`}</div>${r.tools.map((t) => stackLine(g, t, 1, itemCount(p, t) >= 1 ? '✓' : '✗')).join('')}`;
  const cd = p.craftCds[r.id] ?? 0;
  const facts = [tr`Fabrication ${r.castMs >= 1000 ? `${+(r.castMs / 1000).toFixed(1)} s` : tr('instantanée')}`];
  if (r.cooldownMs) facts.push(tr`recharge ${cdText(r.cooldownMs)}${cd > 0 ? tr` (encore ${cdText(cd)})` : ''}`);
  if (r.spec) facts.push(tr`spécialité ${esc(specName(g.content, r.craft, r.spec))}`);
  if (r.focus) facts.push(tr`poste : ${esc(r.focus)}, remplacé par la forge de la ville`);
  h += `<div class="tline">${facts.join(' · ')}</div>`;
  const lack = missingText(g, r);
  if (lack) h += `<div class="tline" style="color:#ff7a6e">${tr`Il te manque : ${esc(lack)}.`}</div>`;
  return h + queueHTML(app);
}

/** The queue: the cast under way with its bar, and each entry with a cancel button. */
function queueHTML(app: App): string {
  const g = app.game;
  const q = g.player.craftQueue;
  if (!q.length) return `<div class="tsub">${tr`File`}</div><div class="tline">${tr`Rien en attente.`}</div>`;
  const t = queueTotals(g);
  const now = craftProgress(g);
  const mins = Math.max(1, Math.round(t.ms / 60000));
  let h = `<div class="tsub">${tr`File : ${t.copies} à fabriquer, ≈ ${t.ms >= 60000 ? tr`${mins} min` : `${Math.round(t.ms / 1000)} s`}`} <button class="tx" data-act="tradeCancel" data-i="all" title="${tr`Vider la file`}">${tr`Tout annuler`}</button></div>`;
  if (now) h += `<div class="tline">${tr`En cours : ${esc(now.recipe.id === DISENCHANT_ID ? tr('Désenchantement') : now.recipe.name)}`} <span class="bar tcastw"><i class="tcastbar" style="width:${Math.round(now.frac * 100)}%"></i></span></div>`;
  q.forEach((e, i) => {
    const r = recipeById(g.content, e.recipe);
    const what = e.recipe === DISENCHANT_ID ? tr`Désenchanter ${e.name ?? ''}` : e.slot ? `${r?.name ?? e.recipe} → ${SLOT_LABEL[e.slot]}` : (r?.name ?? e.recipe);
    h += `<div class="tq"><span class="tn">${esc(what)}${e.slot ? '' : ` × ${e.n}`}</span><button class="tx" data-act="tradeCancel" data-i="${i}" aria-label="${tr`Retirer de la file`}">×</button></div>`;
  });
  return h;
}

/** The window's HTML for its frame (ui/windows.ts renderWin). */
export function tradeFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const craft = craftOf(app);
  const guildOn = guildAvailable(g) && (app.ui.tradeGuild || !craft);
  if (guildOn) return guildFramed(app, f);
  const tabs =
    craftsOf(g)
      .map((c) => `<button class="cat ftab${c === craft ? ' on' : ''}" data-ttab="${c}" role="tab" aria-selected="${c === craft}">${esc(CRAFT_NAME[c])}</button>`)
      .join('') + guildTab(g, false);
  const tabsBar = `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${tabs}</div>`;
  if (!craft) {
    return (
      ringImg(professionIcon('blacksmithing'), A.portrait) +
      frameImg(f) +
      frameTitle(A.title, tr('Fabrication')) +
      frameClose('wTrade', A.close) +
      `<div class="tempty" style="${at([A.list[0], A.list[1], A.detail[0] + A.detail[2] - A.list[0], A.list[3]])}">` +
      `<p>${tr`Tu n’as aucun métier de fabrication.`}</p><p>${tr`L’entraîneur des métiers, en ville (onglet Métiers de la fenêtre de la ville), enseigne la Forge, le Travail du cuir, la Couture et l’Alchimie ; la Fonderie vient avec le Minage. Deux métiers principaux au plus, récolte comprise.`}</p>${g.members.length ? '<p>' + tr('Les artisans de ta guilde fabriquent sur commande : onglet Guilde.') + '</p>' : ''}</div>`
    );
  }
  if (craft === 'enchanting' && app.ui.tradeView === 'disenchant') return disenchantFramed(app, f);
  const rows = listed(app, craft);
  const sel = picked(app, rows);
  const st = craftState(g, craft)!;
  const make = sel ? queueBlock(g, sel.id) : tr('Choisis une recette.');
  const can = sel ? canMake(g, sel) : 0;
  const qty = Math.max(1, Math.min(app.ui.tradeQty, 200));
  const allOff = make ?? (can > 0 ? '' : sel ? tr`Il te manque : ${missingText(g, sel)}.` : '');
  const cancelOff = g.player.craftQueue.length ? '' : tr('Rien dans la file.');
  const cast = sel ? castBlock(g, sel.id) : null;
  // An enchantment has no copies: the middle wells hold its button (« Désenchanter » is the list's first row).
  const ench = !!sel?.enchant;
  const slot = sel && ench ? targetSlot(app, sel) : null;
  const old = slot ? enchantOf(g.content, g.player.equipment[slot]) : undefined;
  const enchOff = ench ? (make ?? enchantBlock(g, sel!, slot, !!old)) : '';
  const enchTip = ench && !enchOff && sel ? (castBlock(g, sel.id) ?? '') : '';
  const buttons = ench
    ? `<div class="tqty" style="${at(A.button2)}"><span>${tr`Une pièce à la fois`}</span></div>` +
      wellButton(A.button3, old ? tr`Remplacer ${esc(old.name)}` : tr('Enchanter'), `data-act="tradeEnchant" data-slot="${slot ?? ''}"${old ? ' data-replace="1"' : ''}`, enchOff ?? '', enchTip ? tr`${enchTip} L’enchantement entre quand même dans la file.` : '')
    : `<div class="tqty" style="${at(A.button2)}"><span>${tr`Quantité`}</span>${stepper('tradeQty', qty, 1, 200, qty >= 10 ? 5 : 1)}</div>` +
      wellButton(A.button3, qty > 1 ? tr`Créer (${qty})` : tr('Créer'), `data-act="tradeMake" data-n="${qty}"`, make ?? '', cast && !make ? tr`${cast} La recette entre quand même dans la file.` : '') +
      wellButton(A.button4, can > 1 ? tr`Tout (${can})` : tr('Tout créer'), 'data-act="tradeMake" data-n="all"', allOff);
  return (
    ringImg(professionIcon(craft), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(CRAFT_NAME[craft])) +
    frameClose('wTrade', A.close) +
    `<div class="thead" style="${at(A.head)}">${headHTML(app, craft)}</div>` +
    scrollPart('tlist', A.list, A.listBar, `<div class="tlistin">${listHTML(app, rows, sel, craft)}</div>`) +
    (sel
      ? `<div class="qscroll tdetail" style="${at(A.detail)}">${ench ? enchantBox(app, sel) : itemBox(g, sel)}</div><div class="qscroll treagents" style="${at(A.reagents)}">${reagentsBox(app, sel)}</div>`
      : `<div class="tdetail tnone" style="${at(A.detail)}">${tr`${st.skill} sur ${st.max} en ${esc(craftName(craft))}.`}</div><div class="treagents" style="${at(A.reagents)}">${queueHTML(app)}</div>`) +
    wellButton(A.button1, tr('Tout annuler'), 'data-act="tradeCancel" data-i="all"', cancelOff) +
    buttons +
    tabsBar
  );
}

/**
 * The Enchanting tab's « Désenchanter » view: the bag's items that have a disenchant table, a row each (icon, name, what the skill asks, the red warning on anything better
 * than what is worn or part of a set) with its own button, the queue and the cast under way above. The cast is at the Town (3 s an item); nothing is ever disenchanted by itself.
 */
function disenchantFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const st = craftState(g, 'enchanting')!;
  const tabs =
    craftsOf(g)
      .map((c) => `<button class="cat ftab${c === 'enchanting' ? ' on' : ''}" data-ttab="${c}" role="tab" aria-selected="${c === 'enchanting'}">${esc(CRAFT_NAME[c])}</button>`)
      .join('') + guildTab(g, false);
  const rows = disenchantRows(g);
  const list = rows.length
    ? rows
        .map((x) => {
          const warn = x.warnings.length ? `<div class="twarn">⚠ ${esc(x.warnings.join(' · '))}</div>` : '';
          const ask = `<span style="color:${st.skill >= x.skill ? '#4cc75a' : '#ff7a6e'}">${tr`Exige ${x.skill} en Enchantement`}</span>`;
          return (
            `<div class="tdis${x.warnings.length ? ' warn' : ''}"><img class="px" data-mtip="${x.item.id}" src="${itemIcon(x.item)}" width="16" height="16" alt="">` +
            `<div class="tdn"><div class="tn" style="color:${QC[x.item.quality]}">${esc(x.item.name)}</div><div class="tdsub">${ask}${x.item.req ? tr` · niveau ${x.item.req}` : ''}</div>${warn}</div>` +
            `<button class="tx" data-act="tradeDisenchant" data-i="${x.index}"${x.block ? ` aria-disabled="true" title="${esc(x.block)}"` : ''}>${x.warnings.length ? tr('Désenchanter quand même') : tr('Désenchanter')}</button></div>`
          );
        })
        .join('')
    : `<div class="tnone">${tr`Rien dans tes sacs ne peut être désenchanté : seules les armes et armures vertes, bleues ou violettes ont une table.`}</div>`;
  const wide: [number, number, number, number] = [A.list[0], A.list[1], A.reagents[0] + A.reagents[2] - A.list[0], A.list[3]];
  const cancelOff = g.player.craftQueue.length ? '' : tr('Rien dans la file.');
  return (
    ringImg(professionIcon('enchanting'), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr`${esc(CRAFT_NAME.enchanting)} : désenchanter`) +
    frameClose('wTrade', A.close) +
    `<div class="thead" style="${at(A.head)}">${headHTML(app, 'enchanting')}</div>` +
    `<div class="qscroll tdisview" style="${at(wide)}">` +
    `<div class="tline tnote">${tr`L’objet est détruit : tu reçois les matériaux de sa table (tirés pour de bon). ${g.zone.shop ? tr('En ville : la file joue tant que la fenêtre de la ville reste ouverte.') : tr('Hors de la ville : la file joue à ta prochaine nuit à l’auberge.')} Le désenchantement peut faire monter la compétence (orange jusqu’à 20, jaune 40, vert 60). Rien n’est jamais désenchanté tout seul.`}</div>` +
    `${queueHTML(app)}<div class="tsub">${tr`Dans tes sacs`}</div>${list}</div>` +
    wellButton(A.button1, tr('Tout annuler'), 'data-act="tradeCancel" data-i="all"', cancelOff) +
    wellButton(A.button4, tr('Recettes'), 'data-act="tradeView" data-v="recipes"') +
    `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${tabs}</div>`
  );
}

/** Hooks after a render: the filter's and the target's dropdowns and the items' tooltips. */
export function bindTrade(app: App, el: HTMLElement, redraw: () => void): void {
  onPick(el.querySelector<HTMLElement>('#tfilter'), (v) => {
    app.ui.tradeFilter = (['all', ...CATEGORIES] as string[]).includes(v) ? (v as 'all' | Category) : 'all';
    redraw();
  });
  onPick(el.querySelector<HTMLElement>('#ttarget'), (v) => {
    app.ui.tradeSlot = v as SlotKey;
    redraw();
  });
  bindGuildTab(app, el, redraw);
  el.querySelectorAll<HTMLElement>('[data-mtip]').forEach((x) => bindTip(app.game, x, app.game.content.items[x.dataset.mtip!]));
}

/** A click in the window; false when it is none of its own. `redraw` shows the window again. */
export function tradeClick(app: App, target: Element, redraw: () => void): boolean {
  const g = app.game;
  const ui = app.ui;
  const tab = target.closest<HTMLElement>('[data-ttab]');
  if (tab) {
    ui.tradeGuild = tab.dataset.ttab === 'guild';
    if (!ui.tradeGuild) ui.tradeCraft = tab.dataset.ttab as CraftId;
    ui.tradeSel = null;
    ui.tradeView = 'recipes';
    redraw();
    return true;
  }
  const row = target.closest<HTMLElement>('[data-tsel]');
  if (row) {
    ui.tradeSel = row.dataset.tsel!;
    redraw();
    return true;
  }
  const a = target.closest<HTMLElement>('[data-act]');
  if (a && guildClick(app, a, redraw)) return true;
  switch (a?.dataset.act) {
    case 'tradeMakeable':
      ui.tradeMakeable = !ui.tradeMakeable;
      redraw();
      return true;
    case 'tradeQty':
      ui.tradeQty = Math.max(1, Math.min(200, ui.tradeQty + Number(a!.dataset.d ?? 0)));
      redraw();
      return true;
    case 'tradeMake': {
      const craft = craftOf(app);
      const sel = craft ? picked(app, listed(app, craft)) : null;
      if (!sel) return true;
      const n = a!.dataset.n === 'all' ? Math.max(1, canMake(g, sel)) : Number(a!.dataset.n ?? 1);
      app.send({ type: 'craft', recipe: sel.id, n });
      return true;
    }
    case 'tradeView':
      ui.tradeView = a!.dataset.v === 'disenchant' ? 'disenchant' : a!.dataset.v === 'give' ? 'give' : 'recipes';
      redraw();
      return true;
    case 'tradeEnchant': {
      const craft = craftOf(app);
      const sel = craft ? picked(app, listed(app, craft)) : null;
      if (!sel) return true;
      app.send({ type: 'craft', recipe: sel.id, n: 1, slot: a!.dataset.slot as SlotKey, ...(a!.dataset.replace === '1' ? { replace: true } : {}) });
      return true;
    }
    case 'tradeDisenchant':
      app.send({ type: 'disenchant', bagIndex: Number(a!.dataset.i) });
      return true;
    case 'tradeCancel':
      app.send({ type: 'craftCancel', index: a!.dataset.i === 'all' ? null : Number(a!.dataset.i) });
      return true;
    case 'openTrade':
      return false;
    default:
      return false;
  }
}

/** Every frame: the cast bars (in the window and on the Town's profession tab) follow the cast under way. */
export function updateTradeBar(app: App): void {
  const now = craftProgress(app.game);
  const bars = document.querySelectorAll<HTMLElement>('.tcastbar');
  if (!bars.length) return;
  const w = `${Math.round((now?.frac ?? 0) * 100)}%`;
  bars.forEach((b) => {
    if (b.style.width !== w) b.style.width = w;
  });
}
