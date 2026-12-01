import { itemIcon, professionIcon, type Art } from '../assets/index.ts';
import { CRAFTS, type CraftId, type RecipeDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { CATEGORIES, categoryOf, cdText, CRAFT_NAME, craftEnabled, craftsOf, recipeById, type Category } from '../sim/crafting.ts';
import { craftersOf, craftSkillOf, guildRecipes, orderBlock, orderStatus } from '../sim/artisans.ts';
import { enchantOf } from '../sim/enchant.ts';
import { available } from '../sim/guild.ts';
import type { Game } from '../sim/game.ts';
import type { GuildMember, SlotKey } from '../sim/types.ts';
import { itemCount } from '../sim/player.ts';
import { frameClose, frameTitle, ringImg, scrollPart, wellButton } from './frame.ts';
import { at, cbx, esc, frameImg, FRAME_K } from './kit.ts';
import { enchantBox, itemBox, stackLine, targetSlot } from './trade.ts';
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
export const guildTab = (g: Game, on: boolean): string => (guildAvailable(g) ? `<button class="cat ftab${on ? ' on' : ''}" data-ttab="guild" role="tab" aria-selected="${on}">Guilde</button>` : '');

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
  if (cd > 0) return `recharge ${cdText(cd)}`;
  if (!m.online) return 'hors ligne';
  if (m.busy) return 'en donjon';
  if (m.train) return 'à l’entraînement';
  return 'en ligne';
}

function headHTML(app: App, craft: CraftId): string {
  const g = app.game;
  const crafts = rosterCrafts(g)
    .map((c) => `<option value="${c}"${c === craft ? ' selected' : ''}>${esc(CRAFT_NAME[c])}</option>`)
    .join('');
  const kinds = CATEGORIES.filter((c) => guildRecipes(g, craft).some((r) => categoryOf(g.content, r) === c));
  const opts = ['all', ...kinds].map((c) => `<option value="${c}"${app.ui.tradeFilter === c ? ' selected' : ''}>${c === 'all' ? 'Tout' : c}</option>`).join('');
  return (
    `<span class="tname">Commandes de guilde</span>` +
    `<label class="tfl"><select id="tgcraft" aria-label="Métier">${crafts}</select></label>` +
    `<label class="tfl">Filtre : <select id="tfilter" aria-label="Filtre">${opts}</select></label>` +
    `<span class="dr tmk" data-act="tradeMakeable" title="N’afficher que ce que tes sacs permettent de payer">${cbx(app.ui.tradeMakeable)}<span>Commandable seulement</span></span>`
  );
}

function listHTML(app: App, rows: RecipeDef[], sel: RecipeDef | null): string {
  const g = app.game;
  if (!rows.length) return `<div class="tnone">${app.ui.tradeMakeable ? 'Tes sacs ne permettent de commander rien de ce filtre.' : 'Aucune recette de ce filtre chez tes artisans.'}</div>`;
  let out = '';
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
  let h = `<div class="tsub">Commandes (${orders.length}/${CONFIG.artisans.orders.max})</div>`;
  if (!orders.length) return h + '<div class="tline">Aucune commande.</div>';
  for (const o of orders) {
    const st = orderStatus(g, o);
    const r = recipeById(g.content, o.recipe);
    const btn =
      o.state === 'cast'
        ? `<button class="tx" data-act="orderCancel" data-seq="${o.seq}">Annuler</button>`
        : o.state === 'done'
          ? `<button class="tx" data-act="orderCancel" data-seq="${o.seq}" aria-label="Retirer de la liste">×</button>`
          : '';
    h +=
      `<div class="tq tgo"><span class="tn">${esc(r?.name ?? o.recipe)} · ${esc(o.member)} · <b class="tgs ${o.state}">${st.state}</b>${st.note ? ` <span class="tgnote">(${esc(st.note)})</span>` : ''}</span>${btn}</div>`;
  }
  return h;
}

function reagentsBox(app: App, r: RecipeDef, m: GuildMember | null, others: GuildMember[]): string {
  const g = app.game;
  const crafters = others
    .map((c) => `<option value="${esc(c.name)}"${c.name === m?.name ? ' selected' : ''}>${esc(c.name)} · ${craftSkillOf(c, r.craft)} · ${standing(c, r)}</option>`)
    .join('');
  let h = `<div class="tline tgcr">Artisan : <select id="tcrafter" aria-label="Artisan">${crafters}</select></div>`;
  h += `<div class="tsub">Réactifs</div>${r.reagents.map((x) => stackLine(g, x.item, x.count)).join('')}`;
  if (r.tools?.length) h += `<div class="tline">Outils : ceux de l’artisan</div>`;
  const facts = [`Fabrication ${r.castMs >= 1000 ? `${+(r.castMs / 1000).toFixed(1)} s` : 'instantanée'}`];
  if (r.cooldownMs) facts.push(`recharge ${cdText(r.cooldownMs)}${m && (m.craftCds?.[r.id] ?? 0) > 0 ? ` (encore ${cdText(m.craftCds![r.id])})` : ''}`);
  h += `<div class="tline">${facts.join(' · ')}</div>`;
  const slot = r.enchant ? targetSlot(app, r) : null;
  const old = slot ? enchantOf(g.content, g.player.equipment[slot]) : undefined;
  const why = m ? orderBlock(g, m.name, r.id, slot, !!old) : 'Personne ne connaît cette recette.';
  if (why) h += `<div class="tline" style="color:#ff7a6e">${esc(why)}</div>`;
  h += `<div class="tline tnote">Livraison à ta prochaine nuit en ville.${g.player.orderWants.includes(r.id) ? ' Réactifs gardés de la vente de l’aubergiste.' : ''}</div>`;
  return h + ordersHTML(app);
}

/** The window's HTML for the « Guilde » tab (ui/trade.ts tradeFramed). */
export function guildFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const craft = craftOf(app);
  const rows = listed(app, craft);
  const sel = picked(app, rows);
  const list = sel ? craftersOf(g, sel) : [];
  const m = crafterOf(app, list);
  const slot = sel?.enchant ? targetSlot(app, sel) : null;
  const old = slot ? enchantOf(g.content, g.player.equipment[slot]) : undefined;
  const why = sel ? (m ? orderBlock(g, m.name, sel.id, slot, !!old) : 'Personne ne connaît cette recette.') : 'Choisis une recette.';
  const last = m && sel ? [...g.player.craftOrders].reverse().find((o) => o.member === m.name && o.state === 'done') : undefined;
  const followed = !!sel && g.player.orderWants.includes(sel.id);
  const wantOff = sel && !followed && g.player.orderWants.length >= CONFIG.artisans.orders.wants ? `Tu suis déjà ${CONFIG.artisans.orders.wants} recettes.` : sel ? '' : 'Choisis une recette.';
  const ordAttr = (): string => `data-act="order" data-member="${esc(m!.name)}" data-recipe="${sel!.id}"${slot ? ` data-slot="${slot}"` : ''}${old ? ' data-replace="1"' : ''}`;
  const tabs = `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${craftsOf(g).map((c) => `<button class="cat ftab" data-ttab="${c}" role="tab" aria-selected="false">${esc(CRAFT_NAME[c])}</button>`).join('')}${guildTab(g, true)}</div>`;
  const buttons =
    wellButton(A.button1, followed ? 'Ne plus suivre' : 'Suivre', `data-act="orderWant" data-recipe="${sel?.id ?? ''}" data-on="${followed ? 0 : 1}"`, wantOff) +
    wellButton(A.button3, sel?.enchant ? (old ? `Remplacer ${esc(old.name)}` : 'Commander l’enchantement') : 'Commander', sel && m ? ordAttr() : '', why ?? '') +
    (last && sel && last.recipe === sel.id ? wellButton(A.button4, 'Commander encore', ordAttr(), why ?? '') : '');
  return (
    ringImg(professionIcon(craft), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, 'Fabrication : guilde') +
    frameClose('wTrade', A.close) +
    `<div class="thead" style="${at(A.head)}">${headHTML(app, craft)}</div>` +
    scrollPart('tlist', A.list, A.listBar, `<div class="tlistin">${listHTML(app, rows, sel)}</div>`) +
    (sel
      ? `<div class="qscroll tdetail" style="${at(A.detail)}">${sel.enchant ? enchantBox(app, sel) : itemBox(g, sel)}</div><div class="qscroll treagents" style="${at(A.reagents)}">${reagentsBox(app, sel, m, list)}</div>`
      : `<div class="tdetail tnone" style="${at(A.detail)}">Les artisans de ta guilde fabriquent sur commande, avec tes réactifs.</div><div class="qscroll treagents" style="${at(A.reagents)}">${ordersHTML(app)}</div>`) +
    buttons +
    tabs
  );
}

/** Hooks after a render: the craft's and the crafter's selects (keys stay out of the game's hotkeys). */
export function bindGuildTab(app: App, el: HTMLElement, redraw: () => void): void {
  const bind = (id: string, on: (v: string) => void): void => {
    const sel = el.querySelector<HTMLSelectElement>(`#${id}`);
    if (!sel) return;
    sel.addEventListener('change', () => {
      on(sel.value);
      redraw();
    });
    sel.addEventListener('keydown', (e) => e.stopPropagation());
  };
  bind('tgcraft', (v) => {
    app.ui.tradeGuildCraft = (CRAFTS as readonly string[]).includes(v) ? (v as CraftId) : null;
    app.ui.tradeSel = null;
    app.ui.tradeFilter = 'all';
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
  app.ui.tradeGuild = true;
  app.ui.tradeGuildCraft = craft;
  app.ui.tradeCrafter = member;
  app.ui.tradeSel = null;
  app.ui.tradeFilter = 'all';
  app.ui.tradeMakeable = false;
}
