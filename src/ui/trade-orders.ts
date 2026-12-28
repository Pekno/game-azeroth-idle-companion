import { decimal, tr } from '../i18n/index.ts';
import { itemIcon, professionIcon, type Art } from '../assets/index.ts';
import { CRAFTS, type CraftId, type RecipeDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { CATEGORIES, categoryOf, cdText, CRAFT_NAME, craftEnabled, craftName, craftsOf, recipeById, recipeOfItem, type Category } from '../sim/crafting.ts';
import { craftersOf, craftSkillOf, guildRecipes, learnersOf, memberKnows, orderBlock, orderStatus } from '../sim/artisans.ts';
import { enchantOf } from '../sim/enchant.ts';
import { available } from '../sim/guild.ts';
import type { Game } from '../sim/game.ts';
import type { GuildMember, SlotKey } from '../sim/types.ts';
import { itemCount } from '../sim/player.ts';
import { frameClose, frameTitle, ringImg, scrollPart, wellButton } from './frame.ts';
import { at, cbx, esc, frameImg, FRAME_K } from './kit.ts';
import { enchantBox, itemBox, stackLine, targetSlot } from './trade.ts';
import { dropdown, onPick, type DdOption } from './dropdown.ts';
import type { App } from './types.ts';

/*
 * The trade window's « Guilde » tab (sim/artisans.ts): the recipes a member of the roster knows, with the number of members who do; the picked one's card and
 * its reagents (the hero's: the crafter carries their own tools), the crafter (a choice among those who know it, with where they stand), « Commander » (the
 * reagents leave the bags, the member casts when they are free and delivers at the next night in town), « Suivre » (a followed recipe's reagents are kept
 * from the innkeeper's sale), and the orders, a text row each with its state and, as text, why it waits. Every fact is on the page: nothing is a tooltip alone.
 */

/** The crafts someone of the roster has (a recruit or a trial included). */
export const rosterCrafts = (g: Game): CraftId[] => CRAFTS.filter((c) => craftEnabled(c) && g.members.some((m) => craftSkillOf(m, c) > 0));

/** The tab exists: some member has a craft. */
export const guildAvailable = (g: Game): boolean => rosterCrafts(g).length > 0;

/** The tab's button (only when there is something to order). */
export const guildTab = (g: Game, on: boolean): string => (guildAvailable(g) ? `<button class="cat ftab${on ? ' on' : ''}" data-ttab="guild" role="tab" aria-selected="${on}">${tr`Guilde`}</button>` : '');

/** The craft the tab lists: the one picked while the roster still has it, else the first. */
function craftOf(app: App): CraftId {
  const all = rosterCrafts(app.game);
  const want = app.ui.tradeGuildCraft;
  return want && all.includes(want) ? want : all[0];
}

/** The hero's bags hold every reagent (the tools are the crafter's). */
const hasReagents = (g: Game, r: RecipeDef): boolean => r.reagents.every((x) => itemCount(g.player, x.item) >= x.count);

/** The recipes listed: the filter's kind, and only what the bags can pay when asked; hardest first. */
function listed(app: App, craft: CraftId): RecipeDef[] {
  const g = app.game;
  return guildRecipes(g, craft)
    .filter((r) => app.ui.tradeFilter === 'all' || categoryOf(g.content, r) === app.ui.tradeFilter)
    .filter((r) => !app.ui.tradeMakeable || hasReagents(g, r))
    .sort((a, b) => b.skill - a.skill || (a.name < b.name ? -1 : 1));
}

const picked = (app: App, rows: RecipeDef[]): RecipeDef | null => rows.find((r) => r.id === app.ui.tradeSel) ?? rows[0] ?? null;

/** The crafter picked among those who can: the one chosen, else the first free one, else the first. */
function crafterOf(app: App, list: GuildMember[]): GuildMember | null {
  return list.find((m) => m.name === app.ui.tradeCrafter) ?? list.find((m) => available(m) && !(m.craftCds && Object.keys(m.craftCds).length)) ?? list[0] ?? null;
}

/** Where a crafter stands for a recipe: « en ligne », « hors ligne », « en donjon », « recharge 12 h ». */
function standing(m: GuildMember, r: RecipeDef): string {
  const cd = m.craftCds?.[r.id] ?? 0;
  if (cd > 0) return tr`recharge ${cdText(cd)}`;
  if (!m.online) return tr('hors ligne');
  if (m.busy) return tr('en donjon');
  if (m.train) return tr('à l’entraînement');
  return tr('en ligne');
}

function headHTML(app: App, craft: CraftId): string {
  const g = app.game;
  const crafts: DdOption[] = rosterCrafts(g).map((c) => ({ value: c, label: CRAFT_NAME[c] }));
  const kinds = CATEGORIES.filter((c) => guildRecipes(g, craft).some((r) => categoryOf(g.content, r) === c));
  const opts: DdOption[] = ['all', ...kinds].map((c) => ({ value: c, label: c === 'all' ? tr('Tout') : c }));
  return (
    `<span class="tname">${tr`Commandes de guilde`}</span>` +
    `<label class="tfl">${dropdown({ id: 'tgcraft', options: crafts, value: craft, ariaLabel: tr('Métier') })}</label>` +
    `<label class="tfl">${tr`Filtre : ${dropdown({ id: 'tfilter', options: opts, value: app.ui.tradeFilter, ariaLabel: tr('Filtre') })}`}</label>` +
    `<span class="dr tmk" data-act="tradeMakeable" title="${tr`N’afficher que ce que tes sacs permettent de payer`}">${cbx(app.ui.tradeMakeable)}<span>${tr`Commandable seulement`}</span></span>`
  );
}

/** The recipe items of the bags, each with its recipe: what « Plans à confier » lists. */
export function giveRows(g: Game): Array<{ index: number; item: { id: string; name: string }; recipe: RecipeDef; learners: GuildMember[] }> {
  const out: ReturnType<typeof giveRows> = [];
  g.player.bag.forEach((it, index) => {
    const r = it.id ? recipeOfItem(g.content, it.id) : null;
    if (r && it.id && craftEnabled(r.craft) && r.craft !== 'smelting') out.push({ index, item: { id: it.id, name: it.name }, recipe: r, learners: learnersOf(g, r, it.id) });
  });
  return out;
}

/** What nobody can learn it says: the craft and the skill the guild lacks, or that the recipe is known already. */
function nobodyText(g: Game, r: RecipeDef): string {
  if (g.members.some((m) => memberKnows(g, m, r))) return tr('Tous tes artisans de ce métier la connaissent déjà.');
  return tr`Aucun artisan de ta guilde : il faut ${craftName(r.craft)} ${r.skill}${r.spec ? tr(' et la bonne spécialisation') : ''}.`;
}

/** The « Plans à confier » view: each recipe item of the bags, who can learn it and « Confier ». */
function giveFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const rows = giveRows(g);
  const list = rows.length
    ? rows
        .map((x) => {
          const pick = app.ui.giveTo[x.index];
          const who = x.learners.find((m) => m.name === pick) ?? x.learners[0];
          const body = x.learners.length
            ? `<div class="tdsub">${tr`Peut l’apprendre : ${dropdown({ id: `tgive-${x.index}`, cls: ' tgive', data: { i: String(x.index) }, options: x.learners.map((m) => ({ value: m.name, label: `${m.name} · ${craftSkillOf(m, x.recipe.craft)}` })), value: who.name, ariaLabel: tr('Artisan') })}`}</div>`
            : `<div class="tdsub" style="color:#ff7a6e">${esc(nobodyText(g, x.recipe))}</div>`;
          const btn = x.learners.length ? `<button class="tx" data-act="giveRecipe" data-i="${x.index}" data-member="${esc(who.name)}">${tr`Confier`}</button>` : '';
          return (
            `<div class="tdis"><div class="tdn"><div class="tn">${esc(x.item.name)}</div><div class="tdsub">${esc(x.recipe.name)} · ${esc(craftName(x.recipe.craft))} ${x.recipe.skill}</div>${body}</div>${btn}</div>`
          );
        })
        .join('')
    : `<div class="tnone">${tr`Aucun plan, patron ni recette dans tes sacs. L’émissaire d’une faction en vend, selon ta réputation.`}</div>`;
  const wide: [number, number, number, number] = [A.list[0], A.list[1], A.reagents[0] + A.reagents[2] - A.list[0], A.list[3]];
  const tabs = `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${craftsOf(g).map((c) => `<button class="cat ftab" data-ttab="${c}" role="tab" aria-selected="false">${esc(CRAFT_NAME[c])}</button>`).join('')}${guildTab(g, true)}</div>`;
  return (
    ringImg(professionIcon(rosterCrafts(g)[0]), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Fabrication : plans à confier')) +
    frameClose('wTrade', A.close) +
    `<div class="thead" style="${at(A.head)}"><span class="tname">${tr`Plans à confier`}</span></div>` +
    `<div class="qscroll tdisview" style="${at(wide)}">` +
    `<div class="tline tnote">${tr`L’objet est consommé : l’artisan connaît la recette pour de bon, et ses commandes s’ouvrent. Une recette ne s’apprend qu’une fois par artisan.`}</div>` +
    `<div class="tsub">${tr`Dans tes sacs`}</div>${list}</div>` +
    wellButton(A.button4, tr('Recettes'), 'data-act="tradeView" data-v="recipes"') +
    tabs
  );
}

function listHTML(app: App, rows: RecipeDef[], sel: RecipeDef | null): string {
  const g = app.game;
  const give = `<button class="trow tdisbtn" data-act="tradeView" data-v="give"><img class="px" src="${professionIcon(craftOf(app))}" width="16" height="16" alt=""><span class="tn">${tr`Plans à confier…`}</span><span class="tc has">(${giveRows(g).length})</span></button>`;
  if (!rows.length) return give + `<div class="tnone">${app.ui.tradeMakeable ? tr('Tes sacs ne permettent de commander rien de ce filtre.') : tr('Aucune recette de ce filtre chez tes artisans.')}</div>`;
  let out = give;
  for (const cat of CATEGORIES as readonly Category[]) {
    const inCat = rows.filter((r) => categoryOf(g.content, r) === cat);
    if (!inCat.length) continue;
    out += `<div class="tsec">${cat}</div>`;
    for (const r of inCat) {
      const tmpl = r.product ? g.content.items[r.product.item] : undefined;
      const made = r.product && r.product.count > 1 ? ` ×${r.product.count}` : '';
      out +=
        `<button class="trow${sel?.id === r.id ? ' on' : ''}" data-tsel="${r.id}" aria-label="${esc(r.name)}">` +
        `<img class="px" src="${tmpl ? itemIcon(tmpl) : professionIcon(r.craft)}" width="16" height="16" alt=""><span class="tn">${esc(r.name)}${made}</span><span class="tc has">(${craftersOf(g, r).length})</span></button>`;
    }
  }
  return out;
}

/** The orders, a text row each. */
function ordersHTML(app: App): string {
  const g = app.game;
  const orders = g.player.craftOrders;
  let h = `<div class="tsub">${tr`Commandes (${orders.length}/${CONFIG.artisans.orders.max})`}</div>`;
  if (!orders.length) return h + '<div class="tline">' + tr('Aucune commande.') + '</div>';
  for (const o of orders) {
    const st = orderStatus(g, o);
    const r = recipeById(g.content, o.recipe);
    const btn =
      o.state === 'cast'
        ? `<button class="tx" data-act="orderCancel" data-seq="${o.seq}">${tr`Annuler`}</button>`
        : o.state === 'done'
          ? `<button class="tx" data-act="orderCancel" data-seq="${o.seq}" aria-label="${tr`Retirer de la liste`}">×</button>`
          : '';
    h +=
      `<div class="tq tgo"><span class="tn">${esc(r?.name ?? o.recipe)} · ${esc(o.member)} · <b class="tgs ${o.state}">${tr(st.state)}</b>${st.note ? ` <span class="tgnote">(${esc(st.note)})</span>` : ''}</span>${btn}</div>`;
  }
  return h;
}

function reagentsBox(app: App, r: RecipeDef, m: GuildMember | null, others: GuildMember[]): string {
  const g = app.game;
  const crafters: DdOption[] = others.map((c) => ({ value: c.name, label: `${c.name} · ${craftSkillOf(c, r.craft)} · ${standing(c, r)}` }));
  let h = `<div class="tline tgcr">${tr`Artisan : ${dropdown({ id: 'tcrafter', options: crafters, value: m?.name ?? '', ariaLabel: tr('Artisan') })}`}</div>`;
  h += `<div class="tsub">${tr`Réactifs`}</div>${r.reagents.map((x) => stackLine(g, x.item, x.count)).join('')}`;
  if (r.tools?.length) h += `<div class="tline">${tr`Outils : ceux de l’artisan`}</div>`;
  const facts = [tr`Fabrication ${r.castMs >= 1000 ? `${String(+(r.castMs / 1000).toFixed(1)).replace('.', decimal())} s` : tr('instantanée')}`];
  if (r.cooldownMs) facts.push(tr`recharge ${cdText(r.cooldownMs)}${m && (m.craftCds?.[r.id] ?? 0) > 0 ? tr` (encore ${cdText(m.craftCds![r.id])})` : ''}`);
  h += `<div class="tline">${facts.join(' · ')}</div>`;
  const slot = r.enchant ? targetSlot(app, r) : null;
  const old = slot ? enchantOf(g.content, g.player.equipment[slot]) : undefined;
  const why = m ? orderBlock(g, m.name, r.id, slot, !!old) : tr('Personne ne connaît cette recette.');
  if (why) h += `<div class="tline" style="color:#ff7a6e">${esc(why)}</div>`;
  h += `<div class="tline tnote">${tr`Livraison à ta prochaine nuit en ville.${g.player.orderWants.includes(r.id) ? tr(' Réactifs gardés de la vente de l’aubergiste.') : ''}`}</div>`;
  return h + ordersHTML(app);
}

/** The window's HTML for the « Guilde » tab (ui/trade.ts tradeFramed). */
export function guildFramed(app: App, f: Art): string {
  if (app.ui.tradeView === 'give') return giveFramed(app, f);
  const g = app.game;
  const A = f.areas;
  const craft = craftOf(app);
  const rows = listed(app, craft);
  const sel = picked(app, rows);
  const list = sel ? craftersOf(g, sel) : [];
  const m = crafterOf(app, list);
  const slot = sel?.enchant ? targetSlot(app, sel) : null;
  const old = slot ? enchantOf(g.content, g.player.equipment[slot]) : undefined;
  const why = sel ? (m ? orderBlock(g, m.name, sel.id, slot, !!old) : tr('Personne ne connaît cette recette.')) : tr('Choisis une recette.');
  const last = m && sel ? [...g.player.craftOrders].reverse().find((o) => o.member === m.name && o.state === 'done') : undefined;
  const followed = !!sel && g.player.orderWants.includes(sel.id);
  const wantOff = sel && !followed && g.player.orderWants.length >= CONFIG.artisans.orders.wants ? tr`Tu suis déjà ${CONFIG.artisans.orders.wants} recettes.` : sel ? '' : tr('Choisis une recette.');
  const ordAttr = (): string => `data-act="order" data-member="${esc(m!.name)}" data-recipe="${sel!.id}"${slot ? ` data-slot="${slot}"` : ''}${old ? ' data-replace="1"' : ''}`;
  const tabs = `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${craftsOf(g).map((c) => `<button class="cat ftab" data-ttab="${c}" role="tab" aria-selected="false">${esc(CRAFT_NAME[c])}</button>`).join('')}${guildTab(g, true)}</div>`;
  const buttons =
    wellButton(A.button1, followed ? tr('Ne plus suivre') : tr('Suivre'), `data-act="orderWant" data-recipe="${sel?.id ?? ''}" data-on="${followed ? 0 : 1}"`, wantOff) +
    wellButton(A.button3, sel?.enchant ? (old ? tr`Remplacer ${esc(old.name)}` : tr('Commander l’enchantement')) : tr('Commander'), sel && m ? ordAttr() : '', why ?? '') +
    (last && sel && last.recipe === sel.id ? wellButton(A.button4, tr('Commander encore'), ordAttr(), why ?? '') : '');
  return (
    ringImg(professionIcon(craft), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Fabrication : guilde')) +
    frameClose('wTrade', A.close) +
    `<div class="thead" style="${at(A.head)}">${headHTML(app, craft)}</div>` +
    scrollPart('tlist', A.list, A.listBar, `<div class="tlistin">${listHTML(app, rows, sel)}</div>`) +
    (sel
      ? `<div class="qscroll tdetail" style="${at(A.detail)}">${sel.enchant ? enchantBox(app, sel) : itemBox(g, sel)}</div><div class="qscroll treagents" style="${at(A.reagents)}">${reagentsBox(app, sel, m, list)}</div>`
      : `<div class="tdetail tnone" style="${at(A.detail)}">${tr`Les artisans de ta guilde fabriquent sur commande, avec tes réactifs.`}</div><div class="qscroll treagents" style="${at(A.reagents)}">${ordersHTML(app)}</div>`) +
    buttons +
    tabs
  );
}

/** Hooks after a render: the craft's, the recipe's learner's and the crafter's dropdowns. */
export function bindGuildTab(app: App, el: HTMLElement, redraw: () => void): void {
  const bind = (id: string, on: (v: string) => void): void => {
    onPick(el.querySelector<HTMLElement>(`#${id}`), (v) => {
      on(v);
      redraw();
    });
  };
  bind('tgcraft', (v) => {
    app.ui.tradeGuildCraft = (CRAFTS as readonly string[]).includes(v) ? (v as CraftId) : null;
    app.ui.tradeSel = null;
    app.ui.tradeFilter = 'all';
  });
  el.querySelectorAll<HTMLElement>('.tgive[data-dd]').forEach((box) => {
    onPick(box, (v) => {
      app.ui.giveTo[Number(box.dataset.i)] = v;
      redraw();
    });
  });
  bind('tcrafter', (v) => {
    app.ui.tradeCrafter = v;
  });
}

/** A click of the Guild tab (an order, its cancel, « Suivre »); false when it is none of its own. */
export function guildClick(app: App, a: HTMLElement, redraw: () => void): boolean {
  const d = a.dataset;
  switch (d.act) {
    case 'order':
      app.send({ type: 'order', member: d.member!, recipe: d.recipe!, ...(d.slot ? { slot: d.slot as SlotKey } : {}), ...(d.replace === '1' ? { replace: true } : {}) });
      redraw();
      return true;
    case 'orderCancel':
      app.send({ type: 'orderCancel', seq: Number(d.seq) });
      redraw();
      return true;
    case 'giveRecipe':
      app.send({ type: 'giveRecipe', bagIndex: Number(d.i), member: d.member! });
      redraw();
      return true;
    case 'orderWant':
      if (d.recipe) app.send({ type: 'orderWant', recipe: d.recipe, on: d.on === '1' });
      redraw();
      return true;
    default:
      return false;
  }
}

/** « Commander… » of a member's profile: opens the trade window on the Guild tab, their craft and them picked. */
export function openGuildTab(app: App, craft: CraftId, member: string): void {
  const g = app.game;
  const m = g.member(member);
  const known = m ? guildRecipes(g, craft).filter((r) => memberKnows(g, m, r)).sort((a, b) => b.skill - a.skill || (a.name < b.name ? -1 : 1))[0] : undefined;
  app.ui.tradeGuild = true;
  app.ui.tradeGuildCraft = craft;
  app.ui.tradeView = 'recipes';
  app.ui.tradeCrafter = member;
  app.ui.tradeSel = known?.id ?? null;
  app.ui.tradeFilter = 'all';
  app.ui.tradeMakeable = false;
}
