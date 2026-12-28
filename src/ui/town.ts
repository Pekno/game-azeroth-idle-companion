import { nth, percent, pl, tr } from '../i18n/index.ts';
import { art, im, itemIcon, itemIconSide, professionIcon, spellIcon, uiIcon, uiIconSide, type Art } from '../assets/index.ts';
import { thisWeek } from './raid.ts';
import { heroFace } from '../render/monsters.ts';
import type { Rect } from '../assets/types.ts';
import { PROFESSIONS, type CraftSkillId, type ProfessionId, type RecipeDef, type SupplyTier } from '../content/types.ts';
import { bagBlock, bagCells, bagGain, bagsNews, bagUp, merchantBags, wornBags } from '../sim/bags.ts';
import { CONFIG } from '../sim/config.ts';
import { damagedItems, repairBill, repairPrice } from '../sim/forge.ts';
import type { Game } from '../sim/game.ts';
import type { PvpFactionDef, ReputationDef } from '../content/types.ts';
import { factionsHere, pageOpen, quartermasterNames, quartermastersHere, sellingHere, takingHere } from '../sim/emissary.ts';
import { charterBlock, charterPrice, MAX_PLACES, nextTier, placeBlock, placePrice, rosterSize, tierBlock } from '../sim/guild.ts';
import { itemCount, worth } from '../sim/player.ts';
import { learnBlock, nextRank, professionOf, profName, rankIndex, rankName } from '../sim/professions.ts';
import {
  CRAFT_NAME,
  CRAFT_WHAT,
  craftActive,
  craftDef,
  craftEnabled,
  craftLearnBlock,
  craftName,
  craftNextRank,
  craftProgress,
  craftsOf,
  craftState,
  knows,
  learnableCrafts,
  queueTotals,
  shadeOf,
  specBlock,
  specName as craftSpecName,
  trainable,
  trainRecipeBlock,
  trainTerms,

} from '../sim/crafting.ts';
import { buffOf, buffText, isFoodOnly, restoration } from '../sim/buffs.ts';
import { enchantText } from '../sim/enchant.ts';
import { learnersOf } from '../sim/artisans.ts';
import { emissaryFood, emissaryFoodBlock, emissaryMantleBlock, emissaryMantles, emissaryRecipeBlock, emissaryRecipes, merchantGoodBlock, merchantGoods as crafterGoods, merchantRecipes } from '../sim/goods.ts';
import { mountBlock, mountDiscount, mountName, mountPrice } from '../sim/mount.ts';
import { repRank } from '../sim/rep.ts';
import { attuneBlock, attunePrice, attuneTerms, doorOf } from '../sim/attunement.ts';
import { factionById, factionOfZone, factionPoints, goodBlock, goodPrice, goodRank, ofName, reached, reputationRank, tabardName } from '../sim/reputation.ts';
import { heroRank, rankTitle } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { bgFactionHere, bgGoodBlock, bgGoods, markAsk, markBlock, markHeld, markPays, markTurnIns, marksHeld, quartermasterNews, rankBlock, rankShop } from '../sim/quartermaster.ts';
import { exchangeAsk, exchangeBlock, exchangeOffered, exchangesOf } from '../sim/exchange.ts';
import { turnInAsk, turnInBlock, turnInHeld, turnInOffered, turnInPays, turnInsOf } from '../sim/turnin.ts';
import { bestTier, buyBackValue, carriedTier, isPotionKind, mealKinds, mealSeconds, pickedTier, soldTiers, supplyBlock, supplyCost, supplyKinds, tierItem, tiersOf, type RoadCell } from '../sim/road.ts';
import { heroSet } from '../sim/sets.ts';
import { durOf, STAT_NAME, tierHeal, tierSeconds } from '../sim/scale.ts';
import { money, thousands } from '../sim/text.ts';
import { buyStableSlotBlock, heroBeast, stableBlock } from '../sim/hunter-pet.ts';
import { petPaneHTML } from './pet-pane.ts';
import { specLabel, spent } from '../sim/talents.ts';
import { learnable, upcoming, resetBlock, respecPrice, roleBlock, specName, trainBlock, trainerName, type Learnable } from '../sim/trainer.ts';
import { SUPPLY_KINDS, type Item, type MealKind, type PotionKind, type Role, type SupplyKind } from '../sim/types.ts';
import { hearthBlocked, homeNameOf, nightTown, townNameOf } from '../sim/zone.ts';
import { buildTowns, townPages } from '../sim/towns.ts';
import { bindBars, frameArt, frameTitle, frameX, ringImg, scrollPart, scrollWidth, setFramed, syncBars } from './frame.ts';
import { $, artImg, at, cap, cbx, coins, durText, esc, FACTION_COLOR, factionCrest, FRAME_K, frameImg, linkAttr, QC, RANK_COLOR, repBar, RL, slotLine, standingText, TONE, wearCls } from './kit.ts';
import { dummyBody, dummyDoor } from './dummy.ts';
import { dummyRunning } from '../sim/dummy.ts';
import { effectSummary } from './spell-text.ts';
import { SHADE_COLOR } from './trade.ts';
import { bindTip, bindTipOf, hideTip, placeTip } from './tooltip.ts';
import { GOAL_NAMES } from './goal-model.ts';
import type { App, TownTab } from './types.ts';
import { townTabLevel, townTabShown, type Taught } from './unlocks.ts';

/*
 * The road in the UI: the bag's first slots (the hearthstone, then the food, drink and potions carried) and the box a click
 * on one opens (the stone: use it; a supply: what it is and what the Town restocks; both point at the Aventure window,
 * ui/adventure.ts, where the outing's rules are set), their tooltips, and the Town window on the client's merchant
 * frame, open while the group is in for the night: its innkeeper (every tier of food and drink, and only those, as the
 * merchant's items, the one carried, the restock and its pick), its blacksmith (the worn items and their repairs), its
 * registrar, its goods vendor (the potions he sells, and the bags), its emissary and its stables, a tab each. It waits for
 * the player, and closes by itself when nothing happens (its countdown), like an invitation.
 */

const Z = CONFIG.zone;
const S = CONFIG.supplies;

/** A kind's name as the innkeeper's tab heads it. */
export const KIND_NAME: Record<SupplyKind, string> = { food: tr('Nourriture'), drink: tr('Boisson'), potion: tr('Potions de soins'), mana: tr('Potions de mana') };

const POINTS: Record<MealKind, string> = { food: tr('points de vie'), drink: tr('points de mana') };

/** A cooldown in words: « 2 min » (« 90 s » when it is not a whole number of minutes). */
const coolText = (ms: number): string => (ms % 60000 === 0 ? tr`${ms / 60000} min` : `${Math.round(ms / 1000)} s`);

/**
 * What a tier restores, as its tooltip says it: « rend 552 points de vie en 24 s »; a healing potion's is instant, and rolls
 * between its two numbers: « rend 70 à 90 points de vie ».
 */
export const healText = (kind: SupplyKind, t: SupplyTier): string =>
  kind === 'potion' || kind === 'mana'
    ? tr`rend ${thousands(tierHeal(kind, t))} à ${thousands(t.healMax ?? tierHeal(kind, t))} points de ${kind === 'potion' ? tr('vie') : tr('mana')}`
    : tr`rend ${thousands(tierHeal(kind, t))} ${POINTS[kind]} en ${Math.round(tierSeconds(t))} s`;

/**
 * A potion's whole line, for its tooltip and its bag box (the numbers are the world's and CONFIG.potion's): the healing one's
 * « Rend 70 à 90 points de vie. Bue d’elle-même sous 20 % de vie, quand le combat tourne mal, ou à la main d’un clic droit (une
 * toutes les 2 min). », the mana one's « Rend 280 à 360 points de mana. Bue d’elle-même sous 20 % de mana quand elle manquerait
 * avant la fin du combat, ou à la main d’un clic droit (une toutes les 2 min, partagée avec les potions de soins). »
 */
export const potionText = (t: SupplyTier, kind: PotionKind = 'potion'): string =>
  kind === 'mana'
    ? tr`${cap(healText('mana', t))}. Bue d’elle-même sous ${CONFIG.potion.below} % de mana quand elle manquerait avant la fin du combat, ou à la main d’un clic droit (une toutes les ${coolText(t.cooldownMs ?? 0)}, partagée avec les potions de soins).`
    : tr`${cap(healText('potion', t))}. Bue d’elle-même sous ${CONFIG.potion.below} % de vie, quand le combat tourne mal, ou à la main d’un clic droit (une toutes les ${coolText(t.cooldownMs ?? 0)}).`;

/** A meal's length with a tier, for the hero, from the meal's threshold to full (road.ts mealSeconds): « ta pause ≈ 4 s ». A potion has none. */
export const pauseText = (g: Game, kind: SupplyKind, t: SupplyTier): string =>
  kind === 'potion' || kind === 'mana' ? '' : tr`ta pause ≈ ${Math.max(1, Math.round(mealSeconds(g, kind, t)))} s`;

/**
 * A supply's picture: its tier's own world-item icon, the bread's, the water's, the potion's (client.json has one per item
 * id; the UI's `food`, `drink` and `potion` icons are the kinds', not a tier's). `side`: its pixels.
 */
export function supplyPic(g: Game, k: SupplyKind, tier: SupplyTier = carriedTier(g, k)): { src: string; side: number } {
  const it = { id: tier.item, kind: 'potion' as const, name: tier.name };
  return { src: itemIcon(it), side: itemIconSide(it) };
}

/** A supply's small inline picture (the tracker's, the Aventure window's): `size` pixels, whole. */
export const supplyImg = (g: Game, k: SupplyKind, size = 14, tier?: SupplyTier): string => {
  const pic = supplyPic(g, k, tier);
  return `<img class="px" src="${pic.src}" width="${size}" height="${size}" alt="">`;
};

/** How far the group is, in words: « étape 7 », or '' at the inn's door. */
export function distanceText(g: Game): string {
  const z = g.zone;
  const k = Math.min(z.outing, z.track.length);
  if (!k || z.phase === 'inn') return '';
  return tr`étape ${k}`;
}

/** The last « équipement < » value the hero had on (25 % by default), put back when its box is checked again (the Aventure window). */
export const wornMemory: { v: number } = { v: CONFIG.zone.route.wornBelow };

/* ---------- controls ---------- */

/** A − or + button (the game's), greyed at the end of its range. */
const pm = (sign: '-' | '+', attrs: string, off: boolean): string =>
  `<button class="stp" ${attrs} aria-label="${sign === '-' ? tr('Moins') : tr('Plus')}"${off ? ' disabled' : ''}>${artImg(art(sign === '-' ? 'minusButton' : 'plusButton'), 'qpmi')}</button>`;

/** [−] value [+], for a data-act and a step. */
export const stepper = (act: string, value: number, min: number, max: number, by: number, extra = ''): string =>
  `<span class="stpr">${pm('-', `data-act="${act}" data-d="${-by}"${extra}`, value <= min)}<b>${value}</b>${pm('+', `data-act="${act}" data-d="${by}"${extra}`, value >= max)}</span>`;

/** A road cell's name, as its slot and tooltip say it: the stone, or the tier of food or drink carried. */
const cellName = (g: Game, c: RoadCell): string => (c === 'hearth' ? tr('Pierre de foyer') : carriedTier(g, c).name);

/**
 * A backpack slot holding the stone (lit while it is pending, greyed when it can't be used) or a supply and its count,
 * like a stack: on its area `r` of the backpack's frame, with the game's glows.
 */
export function roadSlot(app: App, c: RoadCell, r: Rect, glows: string, k = FRAME_K): string {
  const g = app.game;
  const n = c === 'hearth' ? null : g.player.supplies[c];
  const state = c === 'hearth' ? `${g.zone.hearth ? ' lit' : ''}${hearthBlocked(g) ? ' off' : ''}` : n ? '' : ' empty';
  const cls = `bslot rcell ${c}${state}${app.ui.bagRoad === c ? ' picked' : ''}`;
  const cnt = n === null ? '' : `<b class="cnt${n ? '' : ' none'}">${n}</b>`;
  const attrs = `data-road="${c}" data-rtip="${c}" aria-label="${esc(cellName(g, c))}"${c === 'hearth' ? ` aria-pressed="${g.zone.hearth}"` : ''}`;
  // The icon at a whole multiple of its pixels, as big as the slot takes (like an item's).
  const pic = c === 'hearth' ? { src: uiIcon(c), side: uiIconSide(c) } : supplyPic(g, c);
  const side = pic.side * Math.max(1, Math.floor((r[2] * k) / pic.side));
  // The stone and the potion have a cooldown: its sweep and its time, empty here and written each frame (ui/sweep.ts bagCooldowns).
  const cd = c === 'food' || c === 'drink' ? '' : '<i class="cd"></i><span class="cdt"></span>';
  return `<button class="${cls}" ${attrs} style="${at(r, k)}"><img class="bic" src="${pic.src}" alt="" style="width:${side}px;height:${side}px">${cd}${cnt}${glows}</button>`;
}

/** « Ouvrir la boutique chaque nuit »: off (the default), the innkeeper's window opens only when the restock fell short. */
export const innShopBox = (g: Game): string =>
  `<div class="dr" data-act="innShop" title="${tr`Sinon, sa fenêtre ne s’ouvre que s’il manque des provisions après le réassort (pas assez d’argent, ou plus rien à emporter)`}">${cbx(g.settings.innShop)}<span>${tr`Ouvrir la boutique chaque nuit`}</span></div>`;

/* ---------- tooltips, and the box of a picked cell ---------- */

const tipName = (name: string, attrs = '') => `<div${attrs} style="color:#fff;font-weight:700;font-size:14px">${esc(name)}</div>`;

/** A tier's name, as a link to the world item it is. */
const tierLink = (g: Game, t: SupplyTier, text = t.name): string => `<span${linkAttr(tierItem(g.content, t))}>${esc(text)}</span>`;

function hearthTip(g: Game): string {
  const z = g.zone;
  const inn = homeNameOf(g);
  const no = hearthBlocked(g);
  const far = distanceText(g);
  return (
    `${tipName(tr('Pierre de foyer'))}<div>${tr`Unique`}</div>` +
    `<div style="color:#2fe04a">${tr`Utiliser : te ramène à ${esc(inn)} après le combat en cours. La sortie s’arrête là, et l’éloignement retombe à zéro.`}</div>` +
    (far ? `<div>${tr`Éloignement : ${esc(far)}`}</div>` : '') +
    (z.hearth ? `<div style="color:${TONE.gold}">${tr`En route dès la fin du combat.`}</div>` : no ? `<div style="color:${TONE.red}">${esc(no)}</div>` : '')
  );
}

/** The night's pick, in words: its name, and « (la meilleure de ton niveau) » for « Toujours la meilleure ». */
export const pickText = (g: Game, k: SupplyKind): string => `${tierLink(g, pickedTier(g, k))}${g.player.supplyPick[k] ? '' : tr(' (la meilleure de ton niveau)')}`;

/** The food or drink carried: what one restores and how fast, the count, the night's restock and its pick, the price. */
function supplyTip(g: Game, k: SupplyKind): string {
  const p = g.player;
  const R = Z.rest;
  const t = carriedTier(g, k);
  const what = k === 'food' ? tr('ta vie') : tr('ta mana');
  return (
    tipName(t.name) +
    (isPotionKind(k)
      ? `<div style="color:#2fe04a">${tr`Utiliser : ${esc(potionText(t, k))}`}</div>`
      : `<div style="color:#2fe04a">${tr`Utiliser : ${healText(k, t)} pendant une pause, quand ${what} est sous ${R.eatBelow} % (${pauseText(g, k, t)} ; ${R.natural} % par seconde sans rien).`}</div>`) +
    // The potions come from the Town's merchant, the meals from the innkeeper.
    (isPotionKind(k)
      ? `<div>${tr`${p.supplies[k]} dans ton sac · le marchand t’en garde ${p.restock[k]} chaque nuit`}</div>`
      : `<div>${tr`${p.supplies[k]} dans ton sac · l’aubergiste t’en garde ${p.restock[k]} chaque nuit : ${pickText(g, k)}`}</div>`) +
    `<div style="color:${TONE.gold}">${tr`Prix : ${coins(supplyCost(g, k, t))}`}</div>`
  );
}

/** « Toujours la meilleure »: the night's restock takes the best tier of the hero's level, and the next one at a new tier. */
const pickBestBox = (g: Game, k: SupplyKind, label: string): string =>
  `<div class="dr tbest" data-act="pickBest" data-kind="${k}" title="${esc(tr('Chaque nuit, l’aubergiste te vend la meilleure de ton niveau, et la suivante dès que tu y arrives. Décoché : celle que tu as choisie.'))}">${cbx(!g.player.supplyPick[k])}<span>${label}</span></div>`;

/** The stone's, the supplies' and the potion's click hint: a right click uses it (a left click picks it, its box says the rest). */
const CLICK_HINT: Partial<Record<RoadCell, string>> = {
  hearth: tr('Clic droit : l’utiliser.'),
  food: tr('Clic droit : t’asseoir et manger maintenant, en chemin.'),
  drink: tr('Clic droit : t’asseoir et boire maintenant, en chemin.'),
  potion: tr('Clic droit : la boire.'),
  mana: tr('Clic droit : la boire.'),
};

/** Hover tooltips on the road's cells under `root`: what the cell does, and the stone's right click (in the bag). */
export function bindRoadTips(app: App, root: Element): void {
  root.querySelectorAll<HTMLElement>('[data-rtip]').forEach((x) => {
    const c = x.dataset.rtip as RoadCell;
    const h = x.dataset.road ? CLICK_HINT[c] : undefined;
    const hint = h ? `<div style="color:var(--muted)">${h}</div>` : '';
    x.addEventListener('pointerenter', () => placeTip((c === 'hearth' ? hearthTip(app.game) : supplyTip(app.game, c)) + hint, x));
    x.addEventListener('pointerleave', hideTip);
  });
}

/** Where the outing's rules are set, from the bag's boxes: « Aventure » opens the window (ui/adventure.ts). */
const ADV_LINK = '<div class="snote radv">' + tr('Les règles de la sortie : fenêtre') + ' <button class="alink" data-act="openAdv">' + tr('Aventure') + '</button> (A)</div>';

/**
 * The bag's box for a picked cell, in place of an item's, short (the tooltip has the rest): the stone's use and
 * state, Utiliser (Ranger while it is pending); a supply's count, price, what it restores and the night's restock.
 * The rules themselves (how far an outing goes, the restock and its pick, when to go home) are the Aventure window's.
 */
export function roadDetail(app: App, c: RoadCell): string {
  const g = app.game;
  const p = g.player;
  if (c !== 'hearth') {
    const t = carriedTier(g, c);
    return (
      `<div class="rdet">${tipName(t.name, linkAttr(tierItem(g.content, t)))}<div>${tr`${p.supplies[c]} dans ton sac · ${coins(supplyCost(g, c, t))} pièce`}</div>` +
      `<div class="snote theal">${esc(isPotionKind(c) ? potionText(t, c) : `${cap(healText(c, t))} · ${pauseText(g, c, t)}`)}</div>` +
      (isPotionKind(c) ? `<div>${tr`Réassort : ${p.restock[c]} chaque nuit chez le marchand`}</div>` : `<div>${tr`Réassort : ${pickText(g, c)} · ${p.restock[c]} chaque nuit`}</div>`) +
      `${ADV_LINK}</div>`
    );
  }
  const no = g.zone.hearth ? null : hearthBlocked(g);
  const far = distanceText(g);
  const state = g.zone.hearth ? `<div style="color:${TONE.gold}">${tr`En route dès la fin du combat.`}</div>` : no ? `<div style="color:${TONE.red}">${esc(no)}</div>` : far ? `<div>${tr`Éloignement : ${esc(far)}`}</div>` : '';
  return (
    `<div class="rdet">${tipName(tr('Pierre de foyer'))}<div style="color:#2fe04a">${tr`Te ramène à ${esc(homeNameOf(g))} après le combat en cours.`}</div>${state}` +
    `<div class="row"><button class="btn" data-act="hearth"${no ? ` disabled title="${esc(no)}"` : ''}>${g.zone.hearth ? tr('Ranger') : tr('Utiliser')}</button></div>${ADV_LINK}</div>`
  );
}

/** « Réparer automatiquement chaque nuit », in the Forge's tab and the Aventure window. */
export const autoRepairBox = (g: Game): string =>
  `<div class="dr" data-act="autoRepair" title="${esc(tr('Chaque nuit en ville, le forgeron répare ton équipement avec ce qui reste après les provisions, les objets les moins chers d’abord. Un objet presque cassé te fait aussi rentrer par la pierre de foyer, dès que tu as de quoi payer.'))}">${cbx(g.player.autoRepair)}<span>${tr`Réparer automatiquement chaque nuit`}</span></div>`;

/** « Acheter chaque nuit un plus grand sac », in the goods vendor's tab and the Aventure window (bags.ts autoBag). */
export const autoBagBox = (g: Game): string =>
  `<div class="dr" data-act="autoBag" title="${esc(tr('Chaque nuit en ville, le marchand te vend le plus grand sac que ta bourse paie et qui ajoute des emplacements, après les provisions et les réparations.'))}">${cbx(g.player.autoBag)}<span>${tr`Acheter chaque nuit un plus grand sac`}</span></div>`;

/**
 * « Apprendre les sorts automatiquement », in the trainer's tab (with its explanation as a line under it) and in the Aventure
 * window (its columns have no room for the line: the explanation is the box's tooltip, as the repairs' is).
 */
export const autoTrainBox = (g: Game, note = true): string => {
  const why = tr`Chaque nuit en ville, le ${trainerName(g.player.cls)} t’enseigne les rangs de ton niveau, tant que l’or suffit.`;
  return (
    `<div class="dr" data-act="autoTrain" title="${esc(why)}">${cbx(g.settings.autoTrain)}<span>${tr`Apprendre les sorts automatiquement`}</span></div>` +
    (note ? `<div class="snote" style="margin:0 0 4px 22px">${esc(why)}</div>` : '')
  );
};

/* ---------- the Town window: the innkeeper and the blacksmith ---------- */

/** The Town's tabs and their names. */
const TOWN_TABS: ReadonlyArray<readonly [TownTab, string]> = [
  ['inn', tr('Aubergiste')],
  ['forge', tr('Forgeron')],
  ['merchant', tr('Fournitures')],
  ['guild', tr('Registre')],
  ['emissary', tr('Émissaire')],
  ['quartermaster', tr('Intendant')],
  ['stables', tr('Écuries')],
  ['trainer', tr('Entraîneur')],
  ['professions', tr('Métiers')],
  ['dummy', tr('Mannequin')],
];

/** The tabs the night's town opens, in the window's fixed order (every tab in a content with no towns). */
export function openTabs(g: Game, tips?: Taught): ReadonlyArray<readonly [TownTab, string]> {
  // In a run, a quartermaster's page alone (#516).
  if (g.mode === 'dungeon') return TOWN_TABS.filter(([t]) => t === 'emissary');
  const town = nightTown(g);
  if (!town) return buildTowns(g.content).length ? [] : TOWN_TABS;
  const pages = townPages(g, town);
  // A tab comes at its level (ui/unlocks.ts); one with news tonight is there whatever the level, and so is an outpost's only one (#516): the window never opens on nothing.
  return TOWN_TABS.filter(([t]) => pages.includes(t) && (pages.length === 1 || townTabShown(g, t, tips) || tabNews(g, t)));
}

/** The hero's level when the tabs were last drawn, and the tabs that came since: they glow until clicked. */
let tabsLevel: number | null = null;
const freshTabs = new Set<TownTab>();

/** The window's title: the town's name, cut with « … » (and the full name in its tooltip) when it is long. */
function townTitle(g: Game): string {
  const name = cap(g.mode === 'dungeon' ? quartermasterNames(g) : townNameOf(g));
  const short = name.length > 24 ? `${name.slice(0, 23).trimEnd()}…` : name;
  return `<span title="${esc(name)}">${esc(short)}</span>`;
}

/** A tab whose news opened the window tonight: the innkeeper's new tier, the goods vendor's bag, the registrar's, the emissary's or the stables' offer. */
function tabNews(g: Game, tab: TownTab): boolean {
  const s = g.zone.shop;
  return tab === 'inn' ? !!s?.supplies?.some((k) => !isPotionKind(k)) : tab === 'merchant' ? !!s?.merchant : tab === 'guild' ? !!s?.registrar : tab === 'emissary' ? !!s?.emissary : tab === 'quartermaster' ? !!s?.quartermaster : tab === 'stables' ? !!s?.stables : tab === 'trainer' ? learnable(g).some((l) => l.price <= g.player.gold) : tab === 'professions' ? PROFESSIONS.some((id) => !learnBlock(g, id)) || learnableCrafts(g).some((id) => !craftLearnBlock(g, id)) || craftsOf(g).some((c) => trainable(g, c).some((r) => !trainRecipeBlock(g, r.id))) : false;
}

/** The dot on each tab under the merchant frame: red on the Forge's when an item is nearly broken, gold on a tab whose news opened the window. */
function tabDots(g: Game): Record<TownTab, string> {
  const worn = damagedItems(g).some(([, it]) => durOf(it) < CONFIG.repair.warnBelow);
  const gold = (t: TownTab) => (tabNews(g, t) ? '<i class="tdot gold"></i>' : '');
  return { inn: gold('inn'), forge: worn ? '<i class="tdot"></i>' : '', merchant: gold('merchant'), guild: gold('guild'), emissary: gold('emissary'), quartermaster: gold('quartermaster'), stables: gold('stables'), trainer: gold('trainer'), professions: gold('professions'), dummy: '' };
}

/** A door's tone: red (something is wrong or missing), gold (news, or something the hero can buy now), dim (nothing here). */
export type DoorTone = 'red' | 'gold' | 'dim' | '';

/** A faction's name without its article, as a door says it: « Veilleurs du Vent Rouge ». */
const bareName = (name: string): string => cap(name.replace(/^(les |la |le |l’|l')/i, ''));

/** A door's status: one or two short lines, and its tone. */
export interface DoorStatus {
  lines: string[];
  tone: DoorTone;
}

/** A door's status in one line, « · » between its lines: the merchant frame's tabs' tooltips and the band's preview. */
export const doorText = (st: DoorStatus): string => st.lines.join(' · ');

/**
 * What a service of the Town has for the hero tonight, in one or two short lines, before any click (the merchant
 * frame's tabs' tooltips, and the band's preview while a tab is hovered): the supplies carried against the restock (then
 * what is missing, new, or what the loot fetched), the Forge's work and its bill, the guild's state, the faction and the
 * rank, the mount.
 */
export function doorStatus(g: Game, tab: TownTab): DoorStatus {
  const s = g.zone.shop;
  const p = g.player;
  switch (tab) {
    case 'inn': {
      const stock = mealKinds(g).map((k) => `${KIND_NAME[k]} ${p.supplies[k]}/${p.restock[k]}`).join(' · ');
      const fresh = s?.supplies?.filter((k) => !isPotionKind(k)) ?? [];
      if (s?.short) return { lines: [stock, tr('Provisions manquantes')], tone: 'red' };
      if (fresh.length) return { lines: [stock, tr`Nouveau : ${fresh.map((k) => bestTier(g.content, k, p.level).name).join(', ')}`], tone: 'gold' };
      // What the loot fetched, short (the receipt says it whole).
      return { lines: s?.sold?.n ? [stock, tr`Butin +${money(s.sold.copper)}`] : [stock], tone: '' };
    }
    case 'forge': {
      const worn = damagedItems(g);
      if (!worn.length) return { lines: [s?.repaired ? tr`Réparé : ${money(s.repaired)}` : tr('Rien à réparer')], tone: '' };
      const bill = money(repairBill(g));
      if (s?.repairShort) return { lines: [tr('Réparations impayées'), bill], tone: 'red' };
      if (worn.some(([, it]) => durOf(it) <= 0)) return { lines: [tr('Objet cassé !'), bill], tone: 'red' };
      const n = worn.length;
      const low = worn.some(([, it]) => durOf(it) < CONFIG.repair.warnBelow);
      return { lines: [tr`${n} objet${pl(n)} usé${pl(n)}`, bill], tone: low ? 'red' : '' };
    }
    case 'guild': {
      if (!p.guild.founded) {
        const n = CONFIG.guild.charter.signatures;
        return { lines: [tr`Charte : ${Math.min(g.members.length, n)}/${n} signatures`], tone: charterBlock(g) ? '' : 'gold' };
      }
      return { lines: [tr`${g.members.length}/${rosterSize(g)} membres`, tr`${p.guild.places}/${MAX_PLACES} places`], tone: tierBlock(g) && placeBlock(g) ? '' : 'gold' };
    }
    case 'emissary': {
      const here = factionsHere(g);
      const bgf = bgFactionHere(g);
      if (!here.length && bgf) return { lines: [bareName(bgf.name), reputationRank(factionPoints(g, bgf.id)).name], tone: bgGoods(g, bgf).some((x) => !bgGoodBlock(g, x.good.item)) ? 'gold' : '' };
      if (!here.length) return { lines: [tr('Pas d’émissaire ici')], tone: 'dim' };
      const buy = here.some((f) => !goodBlock(g, 'tabard', f.id) || takingHere(g).some((x) => x.id === f.id && turnInsOf(g, f.id).some((t) => turnInOffered(g, t) && turnInHeld(g, t) > 0 && !turnInBlock(g, t.id))) || (sellingHere(g).some((x) => x.id === f.id) && emissaryRecipes(g, f.id).some((x) => !emissaryRecipeBlock(g, x.good.item))));
      const f = here[0]!;
      return { lines: [here.length > 1 ? here.map((x) => bareName(x.name)).join(' · ') : bareName(f.name), here.length > 1 ? tr`${here.length} factions` : reputationRank(factionPoints(g, f.id)).name], tone: buy ? 'gold' : '' };
    }
    case 'quartermaster': {
      const rank = heroRank(p);
      const marks = marksHeld(g);
      return { lines: [rank ? `${rankTitle(heroSide(g), rank)} (${rank})` : tr('Aucun grade'), tr`${marks} marque${pl(marks)}`], tone: quartermasterNews(g) ? 'gold' : '' };
    }
    case 'trainer': {
      const lessons = learnable(g);
      const total = lessons.reduce((n, l) => n + l.price, 0);
      const affordable = lessons.some((l) => l.price <= p.gold);
      const spec = tr`${specLabel(g)} · Oublier : ${money(respecPrice(g))}`;
      if (lessons.length) return { lines: [tr`${lessons.length} sort${pl(lessons.length)} à apprendre · ${money(total)}`, spec], tone: affordable ? 'gold' : '' };
      return { lines: [specLabel(g), tr`Oublier : ${money(respecPrice(g))}`], tone: '' };
    }
    case 'professions': {
      const known = PROFESSIONS.filter((id) => p.professions[id]);
      const mine = craftsOf(g).filter((c) => c !== 'smelting');
      const buy = PROFESSIONS.some((id) => !learnBlock(g, id)) || learnableCrafts(g).some((id) => !craftLearnBlock(g, id));
      if (!known.length && !mine.length) return { lines: [tr('Aucun métier')], tone: buy ? 'gold' : 'dim' };
      const names = [...known.map((id) => `${profName(g.content, id)} ${p.professions[id]!.skill}`), ...mine.map((c) => `${CRAFT_NAME[c]} ${craftState(g, c)!.skill}`)];
      return { lines: [names.join(' · ')], tone: buy ? 'gold' : '' };
    }
    case 'dummy': return dummyDoor(g);
    case 'merchant': {
      const worn = wornBags(g).length;
      const cells = CONFIG.player.bagSize + bagCells(g);
      const news = bagsNews(g);
      const lines = [worn ? tr`${worn} sac${pl(worn)} · ${cells} emplacements` : tr('Aucun sac')];
      if (news) lines.push(tr`Nouveau : ${g.content.items[news.slice(4)].name}`);
      return { lines, tone: news ? 'gold' : '' };
    }
    case 'stables': {
      const buy = !mountBlock(g, 1) || !mountBlock(g, 2);
      if (p.mount) return { lines: [mountName(g, p.mount === 2 ? 2 : 1)], tone: buy ? 'gold' : '' };
      const then = p.level < MT.level[0] ? tr`dès le niveau ${MT.level[0]}` : buy ? tr('monture en vente') : tr`monture à ${money(mountPrice(g, 1))}`;
      return { lines: [tr('À pied'), then], tone: buy ? 'gold' : '' };
    }
  }
}

/**
 * Where the night's money went, in one line (the merchant frame's band): the loot the innkeeper bought back, the
 * restock, the Forge's night; a shortfall in red. Nothing at all: « Cette nuit : rien à régler. ».
 */
export function receipt(g: Game): string {
  // A quartermaster's page in a run (#516): no night, no receipt.
  if (g.mode === 'dungeon') return tr('Sa page reste ouverte jusqu’à la fin de la sortie.');
  // Nor at an outpost (Gorn One Eye's): no inn, no smith.
  if (nightTown(g)?.kind === 'quartermaster') return tr('Un simple poste : ni auberge, ni forge.');
  const s = g.zone.shop;
  // Each part ends on its amount, kept on one line with it (and the sentence's last period): `end` is '.' on the last.
  const nb = (html: string) => `<span class="tnb">${html}</span>`;
  const parts: Array<(end: string) => string> = [];
  const sold = s?.sold;
  if (sold?.n) parts.push((end) => nb(tr`butin repris ${sold.n} objet${pl(sold.n)} (${coins(sold.copper)})${end}`));
  const bought = SUPPLY_KINDS.flatMap((k) => {
    const b = s?.bought?.[k];
    if (!b) return [];
    // The receipt keeps the name alone: its tier, for the link.
    const t = tiersOf(g.content, k).find((x) => x.name === b.name);
    const name = t ? tierLink(g, t) : esc(b.name);
    return [b.conjured ? tr`${name} (invoquée)` : `${b.n} × ${name}`];
  });
  if (bought.length) parts.push((end) => tr`réassort ${bought.join(', ')} ${nb(`(${coins(s?.spent ?? 0)})${end}`)}`);
  const repaired = s?.repaired ?? 0;
  if (repaired) parts.push((end) => nb(tr`forge ${coins(repaired)}${end}`));
  if (s?.trained) parts.push((end) => nb(tr`sorts ${coins(s.trainSpent ?? 0)}${end}`));
  if (g.player.craftQueue.length) parts.push((end) => nb(tr`fabrication : ${queueTotals(g).copies} à faire${end}`));
  const short = [s?.short ? tr('Il te manque des provisions.') : '', s?.repairShort ? tr('Réparations impayées.') : '', s?.trainShort ? tr('Sorts non appris.') : ''].filter(Boolean).map((t) => `<span class="tred">${t}</span>`);
  if (!parts.length && !short.length) return tr('Cette nuit : rien à régler.');
  const spent = parts.map((p, i) => p(i === parts.length - 1 ? '.' : '')).join(' · ');
  return tr`Cette nuit : ${[spent, ...short].filter(Boolean).join(' ')}`;
}

/** The countdown's words, in game seconds: « Tu repars dans 6 s ». */
const countText = (g: Game, t: number): string => {
  if (g.mode === 'dungeon') return tr('Jusqu’à la fin de la sortie');
  if (g.craftCast) return tr('Fabrication en cours…');
  // The sim holds the countdown while the training dummy's fight runs.
  if (dummyRunning(g)) return tr('Entraînement en cours');
  const n = Math.ceil((Z.inn.shopMs - t) / 1000);
  return n > 0 ? tr`Tu repars dans ${n} s` : tr('Tu repars…');
};

const COUNT_TIP = tr('Chaque action relance le compte à rebours ; quand il tombe à zéro, la nuit continue.');

/* ---------- the innkeeper's goods: every tier, the one carried, the night's pick ---------- */

/** A tier of the innkeeper's food or drink as the shop shows it. */
export interface GoodView {
  kind: SupplyKind;
  tier: SupplyTier;
  /** The tier carried (its units in the bag), and how many (0 on the other rows). */
  isCarried: boolean;
  carried: number;
  /** The night's restock buys it (with « Toujours la meilleure », the best tier's row). */
  picked: boolean;
  /** The hero's level reaches it (else its row is greyed). */
  reached: boolean;
  /** « Rend 552 points de vie en 24 s », and « ta pause ≈ 4 s » (a meal from the threshold to full, for the hero). */
  heal: string;
  pause: string;
  /** One, as the hero pays it, in copper. */
  price: number;
  /** Why one, and five, can't be bought now (road.ts supplyBlock; null: they can). */
  block1: string | null;
  block5: string | null;
  /** Another tier carried, that the innkeeper would take back first: « 3 × Morceau de pain rassis (3 pc) », else ''. */
  buyBack: string;
}

/** A kind's tiers, in level order, as the shop shows them. */
export function innGoods(g: Game, kind: SupplyKind): GoodView[] {
  const p = g.player;
  const carried = carriedTier(g, kind);
  const pick = pickedTier(g, kind);
  return tiersOf(g.content, kind).map((tier) => {
    const isCarried = tier.level === carried.level;
    return {
      kind,
      tier,
      isCarried,
      carried: isCarried ? p.supplies[kind] : 0,
      picked: tier.level === pick.level,
      reached: tier.level <= p.level,
      heal: cap(healText(kind, tier)),
      pause: pauseText(g, kind, tier),
      price: supplyCost(g, kind, tier),
      block1: supplyBlock(g, kind, tier, 1),
      block5: supplyBlock(g, kind, tier, 5),
      buyBack: !isCarried && p.supplies[kind] ? `${p.supplies[kind]} × ${carried.name} (${money(buyBackValue(g, kind))})` : '',
    };
  });
}

/** A tier's tooltip: the level it wants, what it restores and the hero's pause, the bag, the night's restock, a buy-back, the price. */
export function goodTip(g: Game, v: GoodView): string {
  const p = g.player;
  const what = v.kind === 'food' ? tr('ta vie') : tr('ta mana');
  return (
    tipName(v.tier.name) +
    `<div${v.reached ? '' : ` style="color:${TONE.red}"`}>${tr`Niveau ${v.tier.level} requis`}</div>` +
    (isPotionKind(v.kind)
      ? `<div style="color:#2fe04a">${tr`Utiliser : ${esc(potionText(v.tier, v.kind))}`}</div>`
      : `<div style="color:#2fe04a">${tr`Utiliser : ${esc(healText(v.kind, v.tier))} pendant une pause, quand ${what} est sous ${Z.rest.eatBelow} % (${esc(v.pause)}).`}</div>`) +
    (v.isCarried ? `<div>${tr`Dans ton sac : ${v.carried}`}</div>` : '') +
    (v.picked ? `<div>${tr`Réassort : ${p.restock[v.kind]} chaque nuit${p.supplyPick[v.kind] ? '' : tr(' (la meilleure de ton niveau)')}`}</div>` : '') +
    (v.buyBack && v.reached ? `<div style="color:${TONE.orange}">${tr`En l’achetant, l’aubergiste te reprend d’abord tes ${esc(v.buyBack)}.`}</div>` : '') +
    `<div style="color:${TONE.gold}">${tr`Prix : ${coins(v.price)}`}</div>`
  );
}

/** Hover tooltips on the shop's tiers under `root` (`data-stip="food:15"`): a tier's, and what the clicks on it do. */
export function bindGoodTips(app: App, root: Element): void {
  root.querySelectorAll<HTMLElement>('[data-stip]').forEach((x) => {
    const [k, lv] = (x.dataset.stip ?? '').split(':');
    x.addEventListener('pointerenter', () => {
      const v = innGoods(app.game, k as SupplyKind).find((t) => t.tier.level === Number(lv));
      if (v) placeTip(goodTip(app.game, v) + goodHint(v), x);
    });
    x.addEventListener('pointerleave', hideTip);
  });
}

/**
 * The innkeeper's greeting: their new goods, what the restock couldn't buy (what they bought back on arrival is the
 * receipt's, right above it).
 */
export function innGreeting(g: Game): string {
  const s = g.zone.shop;
  const inn = townNameOf(g);
  // A new tier at the hero's level (the news that opened the window).
  const news = s?.supplies?.filter((k) => !isPotionKind(k)) ?? [];
  const fresh = news.length ? tr` J’ai du nouveau pour toi : ${news.map((k) => esc(bestTier(g.content, k, g.player.level).name)).join(', ')}.` : '';
  // Opened by itself: the restock fell short.
  const short = s?.short ? tr(' Il te manque des provisions pour la route.') : '';
  return tr`« Bienvenue à ${esc(inn)} !${fresh}${short} Du pain et de quoi boire pour la route ? »`;
}

/** The restock's tooltip: what the innkeeper sells back each night, at what price. */
export const keepTip = (g: Game, k: SupplyKind): string =>
  tr`${isPotionKind(k) ? tr('Le marchand te revend') : tr('L’aubergiste te revend')} chaque nuit ce qui manque, à ${money(supplyCost(g, k))} pièce`;

/** The night's pick of a tier, in words: why it can't be picked, or what picking it does. */
function pickWhyText(v: GoodView): string {
  if (!v.reached) return tr`Il faut être niveau ${v.tier.level}.`;
  return v.picked ? tr('L’aubergiste te garde celle-ci chaque nuit') : tr('La garder chaque nuit à l’auberge');
}

/** A worn item at the Forge: its icon (its tooltip), its name, its durability and what its repair costs the hero. */
function forgeRow(g: Game, k: string, it: Item): string {
  const d = durOf(it);
  const low = d < CONFIG.repair.warnBelow;
  return (
    `<div class="srow frow" data-slot="${k}"><span class="fic${wearCls(it)}" style="border-color:${QC[it.quality]}"><img src="${itemIcon(it)}" alt="${esc(it.name)}" data-ftip="1"></span>` +
    `<div class="sname"><div${linkAttr(it)} style="color:${QC[it.quality]}">${esc(it.name)}</div><div class="fdur"${low ? ` style="color:${TONE.red}"` : ''}>${durText(it)}</div>` +
    `<div class="bar fbar"><i style="width:${Math.round(d * 100)}%;background:${low ? '#e0564a' : '#e8b84a'}"></i></div></div>` +
    `<div class="sprice">${coins(repairPrice(g, it))}</div></div>`
  );
}

/** The blacksmith's tab: what the night's repair did, the worn items and their price, the total, « Réparer tout », the option. */
function forgeBody(app: App): string {
  const g = app.game;
  const p = g.player;
  const s = g.zone.shop;
  const worn = damagedItems(g);
  const bill = repairBill(g);
  const done = s?.repaired ? tr` Cette nuit, j’ai réparé pour ${coins(s.repaired)}.` : '';
  const say = worn.length ? (s?.repairShort ? tr(' Il te manque de quoi tout payer.') : tr(' Voilà ce qui reste à faire.')) : tr(' Ton équipement est en bon état.');
  const all = repairWhy(g);
  const part = worn.length && p.gold > 0 && p.gold < bill;
  return (
    `<div class="shopq">${tr`« Bienvenue à la forge !${done}${say} »`}</div>` +
    (worn.length ? `<div class="flist">${worn.map(([k, it]) => forgeRow(g, k, it)).join('')}</div>` : `<div class="snote">${tr`Les bijoux, la cape et ce qui se tient en main gauche ne s’usent pas.`}</div>`) +
    `<div class="sep"></div><div class="row ftotal"><span>${tr`Total : ${coins(bill)}`}</span>` +
    `<button class="btn" data-act="repair"${all ? ` disabled title="${esc(all)}"` : ''}>${tr`${im('forge', 14)} Réparer tout`}</button></div>` +
    (part ? `<div class="snote">${PART_REPAIR}</div>` : '') +
    autoRepairBox(g)
  );
}

/** Why « Réparer tout » can't be used now (nothing worn, no money), or ''. */
const repairWhy = (g: Game): string => (repairBill(g) <= 0 ? tr('Rien à réparer') : g.player.gold <= 0 ? tr('Pas assez d’argent') : '');

const PART_REPAIR = tr('Pas assez pour tout : le forgeron répare chaque objet en entier dans l’ordre de l’équipement, et laisse ceux que ta bourse ne couvre pas.');

/* ---------- the guild registrar (Phase E): the charter, the roster's tiers, the places in a group ---------- */

/** A row of the registrar, the emissary or the stables (townRow). */
interface TownRowOpts {
  /** The row's icon, as HTML. */
  icon: string;
  /** Its name, as HTML. */
  title: string;
  /** What it does, its state, as HTML. */
  what: string;
  /** What it wants (« Dès Amical », « Niveau 40 », « 5 signatures »), as a pill after the name, green once met. */
  pill?: string;
  pillOk?: boolean;
  /** Its price as the hero pays it (null: nothing to buy, no button). */
  price: number | null;
  act?: string;
  /** More attributes on the button (` data-tier="2"`). */
  attrs?: string;
  label?: string;
  /** Why it can't be bought now (the greyed button's tooltip), or null. */
  block: string | null;
  /** Say it under the row too (default): false while the pill already says what is missing. */
  sayBlock?: boolean;
}

/**
 * A row of the registrar, the emissary or the stables: its icon, its name and the pill of what it wants, its price and
 * its button (greyed with the reason, in its tooltip; said in red under it when `sayBlock`), what it does.
 */
function townRow(o: TownRowOpts): string {
  const off = o.block ? ` disabled title="${esc(o.block)}"` : '';
  const pill = o.pill ? ` <span class="tpill${o.pillOk ? ' ok' : ''}">${esc(o.pill)}</span>` : '';
  const buy = o.price !== null && o.act ? `<div class="sprice">${o.price === 0 ? tr('Gratuit') : coins(o.price)}</div><button class="btn" data-act="${o.act}"${o.attrs ?? ''}${off}>${o.label ?? tr('Acheter')}</button>` : '';
  const say = o.block && o.price !== null && (o.sayBlock ?? true) ? `<div class="snote rwhy">${esc(o.block)}</div>` : '';
  return (
    `<div class="rrow"><div class="srow"><span class="ric">${o.icon}</span><div class="sname">${o.title}${pill}</div>${buy}</div>` +
    `<div class="snote">${o.what}</div>${say}</div>`
  );
}

/**
 * The registrar's tab: before the guild, the charter (its price, the recruits who would sign it, « Acheter la
 * charte »); after it, the roster's size and the next tier, the places in a dungeon group and the next one. Prices at
 * the hero's reputation rate, like the innkeeper's and the Forge's.
 */
function registrarBody(app: App): string {
  const g = app.game;
  const p = g.player;
  const S = CONFIG.guild.charter.signatures;
  if (!p.guild.founded) {
    const n = g.members.length;
    const names = g.members.slice(0, S).map((m) => esc(m.name)).join(', ');
    const signed = n ? tr`Signatures : ${Math.min(n, S)}/${S} (${names}${n > S ? '…' : ''}).` : tr`Il faut ${S} signatures : celles de tes recrues.`;
    return (
      `<div class="shopq">${tr`« Une guilde ? Il te faut une charte, et ${S} recrues pour la signer. Ensuite, on parle de sa taille et des places en donjon. »`}</div>` +
      townRow({
        icon: im('townRegistrar', 18),
        title: tr('Charte de guilde'),
        pill: tr`${S} signatures`,
        pillOk: n >= S,
        what: tr`${signed} Tes recrues fondent « ${esc(p.guild.name)} », et ses membres prennent tes places de groupe en donjon.`,
        price: charterPrice(g),
        act: 'charter',
        block: charterBlock(g),
      })
    );
  }
  const t = nextTier(g);
  const place = placePrice(g);
  return (
    `<div class="shopq">${tr`« Ta guilde grandit ? Plus de membres, plus de places à tes côtés en donjon : tout se paie. »`}</div>` +
    townRow({
      icon: im('townRegistrar', 18),
      title: tr`Membres : ${g.members.length}/${rosterSize(g)}`,
      what: t ? tr`Agrandir la guilde à ${t.size} membres : une recrue de plus ne trouve plus de place une fois la guilde pleine.` : tr('Ta guilde a sa plus grande taille : celle d’un raid.'),
      price: t?.price ?? null,
      act: 'buyTier',
      block: tierBlock(g),
      label: tr`Agrandir à ${t?.size ?? ''}`,
    }) +
    townRow({
      icon: im('townRegistrar', 18),
      title: tr`Places de groupe : ${p.guild.places}/${MAX_PLACES}`,
      what:
        place !== null
          ? tr('Les membres en ligne qui viennent avec toi en donjon (le compagnon d’abord), à la place des inconnus : une de plus.')
          : tr('Toutes achetées : un groupe de guilde complet, sans inconnus.'),
      price: place,
      act: 'buyPlace',
      block: placeBlock(g),
      label: tr`${nth(p.guild.places + 1)} place`,
    })
  );
}

/* ---------- the faction's emissary and the stables (the endgame's second and fourth pillars) ---------- */

const RP = CONFIG.reputation;
const MT = CONFIG.mount;

/** A turn-in's standing gate as a pill (« Dès Amical », « Avant Honoré »), null when it asks nothing worth saying (a point or two). */
function turnInGate(t: { minRep?: { value: number }; maxRep?: { value: number } }): string | null {
  const ranks = RP.ranks;
  if (t.minRep && t.minRep.value >= ranks[1].min) return tr`Dès ${[...ranks].reverse().find((r) => r.min <= t.minRep!.value)!.name}`;
  if (t.maxRep) return tr`Avant ${(ranks.find((r) => r.min >= t.maxRep!.value) ?? ranks[ranks.length - 1]).name}`;
  return null;
}

/** What a recipe makes, as a row says it: « Fabrique Lava Belt », or « Enchante : +22 Intelligence » for an enchantment. */
const makes = (g: Game, r: RecipeDef): string =>
  r.enchant ? tr`Enchante : ${esc(g.content.crafting.enchants[r.enchant] ? enchantText(g.content.crafting.enchants[r.enchant]).join(', ') : r.name)}` : tr`Fabrique ${esc(g.content.items[r.product!.item]?.name ?? '')}`;

/**
 * The emissary's « Recettes » (sim/goods.ts): a row for each recipe item the faction sells, at its rank and its price at the hero's rate, the enabled crafts' alone:
 * the item (« Plans: Dark Iron Helm ») with the rank pill and the craft and skill the recipe asks, greyed with its reason (the rank, the craft the hero doesn't
 * practice, the specialization, bought already) so a player sees what a rank unlocks.
 */
function recipeRows(g: Game, factionId: string): string {
  const list = emissaryRecipes(g, factionId);
  if (!list.length) return '';
  const rows = list.map((x) => {
    const rank = RP.ranks.find((r) => r.id === x.rank)!;
    const ok = reached(g, factionId, x.rank);
    const mineCraft = craftActive(g, x.recipe.craft);
    const block = emissaryRecipeBlock(g, x.good.item);
    const spec = x.recipe.spec ? ` · ${esc(craftSpecName(g.content, x.recipe.craft, x.recipe.spec))}` : '';
    const learners = mineCraft ? [] : learnersOf(g, x.recipe, x.good.item);
    const forMember = learners.length ? tr`Pour ${esc(learners[0].name)} (${esc(craftName(x.recipe.craft))} ${x.recipe.skill}) : à lui confier dans Fabrication, onglet Guilde.` : '';
    const row = townRow({
      icon: `<img class="px" data-mtip="${x.good.item}" style="width:32px;height:32px" src="${itemIcon(x.item)}" alt="">`,
      title: `${esc(x.item.name)} <span class="tpill${ok ? ' ok' : ''}">${tr`Dès ${esc(rank.name)}`}</span> <span class="tpill${mineCraft && craftState(g, x.recipe.craft)!.skill >= x.recipe.skill ? ' ok' : ''}">${esc(craftName(x.recipe.craft))} ${x.recipe.skill}</span>`,
      what: `${makes(g, x.recipe)}${spec}.${mineCraft ? '' : forMember ? ` ${forMember}` : tr` Il te faut ${esc(craftName(x.recipe.craft))}.`}`,
      price: x.price,
      act: 'buyRecipe',
      attrs: ` data-item="${x.good.item}"`,
      block,
      sayBlock: ok && (mineCraft || learners.length > 0),
    });
    return mineCraft || learners.length ? row : row.replace('class="rrow"', 'class="rrow off"');
  });
  return `<div class="tsec">${tr`Recettes`}</div>${rows.join('')}`;
}

/**
 * The emissary's food (sim/goods.ts), under « Biens »: a row a lot (Argent Dawn's Enriched Manna Biscuit, Blessed Sunfruit and its Juice), the rank pill, what it
 * does (the buff, the points it gives back at the camp's rest), the lot's price at the hero's rate and « Acheter », how many the bags hold.
 */
function foodRows(g: Game, factionId: string): string {
  return emissaryFood(g, factionId)
    .map((x) => {
      const rank = RP.ranks.find((r) => r.id === x.rank)!;
      const ok = reached(g, factionId, x.rank);
      const def = buffOf(g.content, x.good.item);
      const back = def ? restoration(g, def) : { food: 0, drink: 0 };
      const gives = [back.food ? tr`${thousands(back.food)} points de vie` : '', back.drink ? tr`${thousands(back.drink)} mana` : ''].filter(Boolean).join(tr(' et '));
      const has = itemCount(g.player, x.good.item);
      const effect = def && !isFoodOnly(def) ? `${esc(buffText(g.content, def))}` : '';
      return townRow({
        icon: `<img class="px" data-mtip="${x.good.item}" style="width:32px;height:32px" src="${itemIcon(x.item)}" alt="">`,
        title: `${esc(x.item.name)} <span class="tpill${ok ? ' ok' : ''}">${tr`Dès ${esc(rank.name)}`}</span> <span class="tpill">${tr`${x.lot} par lot`}</span> <span class="snote">${tr`(${has} en sac)`}</span>`,
        what: `${[effect ? effect.charAt(0).toUpperCase() + effect.slice(1) : '', gives ? tr`Rend ${gives} à la pause du camp (« Utiliser » dans le sac)` : ''].filter(Boolean).join(' · ')}.`,
        price: x.price,
        act: 'buyFood',
        attrs: ` data-item="${x.good.item}" data-n="1"`,
        label: tr`Acheter (${x.lot})`,
        block: emissaryFoodBlock(g, x.good.item),
        sayBlock: ok,
      });
    })
    .join('');
}

/**
 * The emissary's mantles (sim/goods.ts), under « Biens »: Argent Dawn's shoulder enchants, usable by every class with no profession (« Utiliser » in the bag enchants the
 * shoulders worn): a row each, the rank pill, the enchantment's real effect, the price at the hero's rate and « Acheter », how many the bags hold.
 */
function mantleRows(g: Game, factionId: string): string {
  return emissaryMantles(g, factionId)
    .map((x) => {
      const rank = RP.ranks.find((r) => r.id === x.rank)!;
      const ok = reached(g, factionId, x.rank);
      return townRow({
        icon: `<img class="px" data-mtip="${x.good.item}" style="width:32px;height:32px" src="${itemIcon(x.item)}" alt="">`,
        title: `${esc(x.item.name)} <span class="tpill${ok ? ' ok' : ''}">${tr`Dès ${esc(rank.name)}`}</span> <span class="snote">${tr`(${itemCount(g.player, x.good.item)} en sac)`}</span>`,
        what: tr`Enchante tes épaulières : ${esc(enchantText(x.enchant).join(', '))}. Pour toutes les classes, sans métier (« Utiliser » dans le sac).`,
        price: x.price,
        act: 'buyMantle',
        attrs: ` data-item="${x.good.item}"`,
        block: emissaryMantleBlock(g, x.good.item),
        sayBlock: ok,
      });
    })
    .join('');
}

/**
 * The emissary's « Remises de matériaux »: a row for each repeatable quest of the faction the hero's side can hand in (the dump's), whether
 * or not the bags hold its items yet: the item's icon, what it asks, the reputation it pays, how many the bags hold, « Remettre » (once) and
 * « Tout » (as many times as the bags allow). A quest whose standing isn't met is greyed with the reason.
 */
function turnInRows(g: Game, factionId: string): string {
  const list = turnInsOf(g, factionId);
  if (!list.length) return '';
  const rows = list.map((t) => {
    const held = turnInHeld(g, t);
    const offered = turnInOffered(g, t);
    const block = turnInBlock(g, t.id);
    const off = block ? ` disabled title="${esc(block)}"` : '';
    const first = g.content.items[t.items[0].item];
    const pays = turnInPays(g, t)
      .map((p) => (turnInPays(g, t).length > 1 ? `+${thousands(p.points)} ${esc(factionById(g, p.faction)?.name ?? '')}` : tr`+${thousands(p.points)} rép.`))
      .join(' · ');
    const gate = turnInGate(t);
    const pill = gate ? ` <span class="tpill${offered ? ' ok' : ''}">${esc(gate)}</span>` : '';
    const inBag = (id: string) => thousands(itemCount(g.player, id));
    const have = t.items.length > 1 ? tr`en sac : ${t.items.map((i) => `${inBag(i.item)}/${i.count} ${g.content.items[i.item]?.name ?? ''}`).join(' · ')}` : tr`${inBag(t.items[0].item)} en sac`;
    const say = !offered && block ? `<div class="snote rwhy">${esc(block)}</div>` : '';
    return (
      `<div class="rrow"><div class="srow"><span class="ric"><img class="px" data-mtip="${t.items[0].item}" style="width:32px;height:32px" src="${itemIcon(first)}" alt=""></span>` +
      `<div class="sname">${esc(turnInAsk(g, t))}${pill}</div>` +
      `<button class="btn" data-act="turnIn" data-id="${t.id}" data-n="1"${off}>${tr`Remettre`}</button>` +
      `<button class="btn" data-act="turnIn" data-id="${t.id}" data-n="all"${off}>${tr`Tout${held > 1 ? ` (${held})` : ''}`}</button></div>` +
      `<div class="snote"><span style="color:${held > 0 ? '#4cc75a' : 'inherit'}">${pays}</span> (${esc(have)}) · ${esc(t.name)}${held > 1 ? tr` · ${held} remises possibles` : ''}</div>${say}</div>`
    );
  });
  const keep = g.player.keepFor.includes(factionId);
  const head =
    `<div class="tsec">${tr`Remises de matériaux`}</div>` +
    `<div class="rrow"><div class="srow"><div class="sname">${tr`Mettre de côté : ${keep ? tr('oui') : tr('non')}`}</div>` +
    `<button class="btn" data-act="keepFor" data-id="${factionId}" data-on="${keep ? 0 : 1}">${keep ? tr('Ne plus garder') : tr`Garder pour ${esc(factionById(g, factionId)?.name ?? '')}`}</button></div>` +
    `<div class="snote">${tr`Au niveau ${CONFIG.levels.max}, garde les matériaux de ces remises au lieu de les vendre à l’aubergiste.`}</div></div>`;
  return `${head}${rows.join('')}`;
}

/**
 * The emissary's « Armures » (sim/exchange.ts): the class quests that give a piece of gear for items and gold (tier 3: a Desecrated token, the Wartorn scraps,
 * the materials and the copper), one row for each of the hero's class, whether or not the bags hold the items: the piece's icon, the standing it asks, what it
 * takes, what the bags hold and « Échanger ». A material the world has no source for is paid in gold (the row says so).
 */
function exchangeRows(g: Game, factionId: string): string {
  const list = exchangesOf(g, factionId);
  if (!list.length) return '';
  const rows = list.map((x) => {
    const piece = g.content.items[x.reward];
    const ok = exchangeOffered(g, x);
    const gate = turnInGate({ minRep: { value: x.minRep } });
    const inBag = (id: string) => thousands(itemCount(g.player, id));
    const have = x.items.map((i) => `${inBag(i.item)}/${i.count} ${g.content.items[i.item]?.name ?? ''}`).join(' · ');
    const bought = x.bought?.length ? tr` · payé en or, faute d’en trouver : ${x.bought.map((i) => `${i.count} × ${g.content.items[i.item]?.name ?? ''}`).join(', ')}` : '';
    return townRow({
      icon: `<img class="px" data-mtip="${x.reward}" style="width:32px;height:32px" src="${itemIcon(piece)}" alt="">`,
      title: esc(piece.name),
      pill: gate ?? undefined,
      pillOk: ok,
      what: tr`Contre ${esc(exchangeAsk(g, x))} (en sac : ${esc(have)})${esc(bought)}.`,
      price: x.cost ?? 0,
      act: 'exchange',
      attrs: ` data-id="${x.id}"`,
      label: tr('Échanger'),
      block: exchangeBlock(g, x.id),
      sayBlock: ok,
    });
  });
  return `<div class="tsec">${tr`Armures`}</div>${rows.join('')}`;
}

/**
 * The raid doors of this faction (CONFIG.reputation.attune): a row a door, « Harmonisation : Naxxramas », the rank it wants, the price at the
 * hero's rank (the terms in full on the row), bought once; free at Exalté.
 */
function doorRows(g: Game, factionId: string): string {
  const rows = Object.entries(RP.attune)
    .filter(([, d]) => d.faction === factionId)
    .map(([raidId, d]) => {
      const raid = g.content.raids.find((r) => r.id === raidId);
      if (!raid || !doorOf(raidId)) return '';
      const rank = RP.ranks.find((r) => r.id === d.rank)!;
      const ok = reached(g, factionId, d.rank);
      const done = g.player.attuned.includes(raidId);
      const price = attunePrice(g, raidId);
      return townRow({
        icon: im('townEmissary', 18),
        title: tr`Harmonisation : ${esc(raid.name)}`,
        pill: done ? tr('Harmonisé') : tr`Dès ${rank.name}`,
        pillOk: ok,
        what: tr`${done ? tr('Tu peux entrer. ') : ''}La porte du raid : ${attuneTerms(raidId)}. Les objets de la quête de Classic ne sont pas demandés.`,
        price: done ? null : (price ?? d.price.honore),
        act: 'buyAttunement',
        attrs: ` data-raid="${raidId}"`,
        label: price === 0 ? tr('Obtenir') : tr('Acheter'),
        block: attuneBlock(g, raidId),
        sayBlock: ok,
      });
    });
  return rows.join('') ? `<div class="tsec">${tr`Portes des raids`}</div>${rows.join('')}` : '';
}

/**
 * The emissary's tab: the zone's faction, the hero's rank with it and the bar to the next; its turn-ins (items for reputation); the raid
 * doors it keeps (Naxxramas for the Argent Dawn); then its goods by rank: the tabard (Amical), the epic mount's discount at the
 * stables (Exalté). Prices at the hero's reputation rate.
 */
function emissaryBody(app: App): string {
  const g = app.game;
  const p = g.player;
  const here = factionsHere(g);
  const bgf = bgFactionHere(g);
  if (!here.length && bgf) return `<div class="shopq">${tr`« L’émissaire ${esc(ofName(bgf.name))} te salue : ses champs de bataille font ta réputation. »`}</div>${bgSectionHtml(g, bgf)}`;
  if (!here.length) return `<div class="shopq">${tr`« Aucun émissaire de faction ne se tient ici. »`}</div>`;
  const sells = new Set(sellingHere(g).map((x) => x.id));
  const takes = new Set(takingHere(g).map((x) => x.id));
  const own = factionOfZone(g)?.id;
  const disc = goodRank('discount');
  const off = Math.round(MT.discount * 100);
  // One faction's part: its standing, what the quartermaster sells (recipes, food, mantles) and takes (turn-ins), then the goods every faction has (the tabard, the doors, the exchanges).
  const part = (f: ReputationDef): string => {
    const pts = factionPoints(g, f.id);
    // The pill says the rank it wants (green once reached); the red line only when the rank is there and something else is not.
    const rank = goodRank('tabard');
    const ok = reached(g, f.id, rank.id);
    const tabard = townRow({
      icon: factionCrest(f.id, 18),
      title: esc(tabardName(f)),
      what: p.tabards.includes(f.id) ? tr`Le tien${p.tabard === f.id ? tr(', porté') : ''} : ses couleurs sur l’emplacement Tabard de ta fiche (C).` : tr('Ses couleurs, à porter sur l’emplacement Tabard de ta fiche (C).'),
      act: 'buyTabard',
      attrs: ` data-faction="${f.id}"`,
      pill: tr`Dès ${rank.name}`,
      pillOk: ok,
      price: goodPrice(g, 'tabard'),
      block: goodBlock(g, 'tabard', f.id),
      sayBlock: ok,
    });
    return (
      `<div class="srow erow"><span class="ric">${factionCrest(f.id, 24)}</span><div class="sname"><div>${esc(cap(f.name))}</div>` +
      `<div class="sprice" style="color:${FACTION_COLOR[reputationRank(pts).id]}">${esc(standingText(pts))}</div>${repBar(pts)}</div></div>` +
      (sells.has(f.id) ? recipeRows(g, f.id) : '') +
      (takes.has(f.id) ? turnInRows(g, f.id) : '') +
      exchangeRows(g, f.id) +
      doorRows(g, f.id) +
      `<div class="tsec">${tr`Biens`}</div>` +
      tabard +
      (sells.has(f.id) ? foodRows(g, f.id) + mantleRows(g, f.id) : '') +
      // The epic mount's discount is the stables' of the zone's faction (sim/mount.ts): said where that faction is served.
      (f.id === own
        ? townRow({
            icon: im('mount', 18),
            title: tr`Monture épique : −${off} %`,
            pill: tr`Dès ${disc.name}`,
            pillOk: reached(g, f.id, disc.id),
            what: reached(g, f.id, disc.id) ? tr('Aux écuries de cette ville.') : tr('Aux écuries de ses villes.'),
            price: null,
            block: null,
          })
        : '')
    );
  };
  return tr`<div class="shopq">« ${esc(quartermasterNames(g))} ${quartermastersHere(g).length > 1 ? tr('te saluent') : tr('te salue')}. »</div>` + here.map(part).join('') + (bgf ? bgSectionHtml(g, bgf) : '');
}

/* ---------- the goods vendor: the bags ---------- */

/**
 * One potion the goods vendor sells (issue #27): the client's item slot with the tier's icon and the count carried (the tier
 * carried: the others show none), its name, what it restores, its price and « Acheter » (a click buys one, a right click five:
 * bindMerchant), greyed with its reason (« Niveau N » as the pill above the hero's level), and under it « garder [−] N [+] chaque nuit ».
 * The slot's tooltip is the item's.
 */
function potionRow(g: Game, v: GoodView): string {
  const p = g.player;
  const slot = art('itemSlot');
  const pic = supplyPic(g, v.kind, v.tier);
  const K = FRAME_K;
  const side = pic.side * Math.max(1, Math.floor(((slot.width - 2) * K) / pic.side));
  const icon =
    `<span class="pslot" data-mtip="${v.tier.item}" style="width:${slot.width * K}px;height:${slot.height * K}px">${artImg(slot, 'mwell')}<img class="mic" src="${pic.src}" alt="" style="width:${side}px;height:${side}px">${slotGlows()}` +
    `${v.isCarried ? `<b class="cnt${v.carried ? '' : ' none'}">${v.carried}</b>` : ''}</span>`;
  const keep = `<div class="rline pkeep" title="${esc(tr`${KIND_NAME[v.kind]} : ${keepTip(g, v.kind)}`)}">${tr`garder ${stepper('restock', p.restock[v.kind], 0, S.max, 1, ` data-kind="${v.kind}"`)} chaque nuit`}</div>`;
  return townRow({
    icon,
    title: `<span${linkAttr(tierItem(g.content, v.tier))}>${esc(v.tier.name)}</span>`,
    pill: tr`Niveau ${v.tier.level}`,
    pillOk: v.reached,
    // What it restores; the potions he takes back first when another tier is carried (as the innkeeper does for a meal); the restock.
    what: `${esc(v.heal)}${v.buyBack && v.reached ? `<div style="color:${TONE.orange}">${tr`En l’achetant, le marchand te reprend d’abord tes ${esc(v.buyBack)}.`}</div>` : ''}${keep}`,
    price: v.price,
    act: 'buy',
    attrs: ` data-kind="${v.kind}" data-level="${v.tier.level}" data-n="1"`,
    block: v.block1,
    sayBlock: v.reached,
  });
}

/** The potions the hero needs and the goods vendor sells: each potion kind of the hero (healing, then mana for a hero with a mana pool), its sold tiers in level order. */
export const potionViews = (g: Game): GoodView[] =>
  supplyKinds(g)
    .filter(isPotionKind)
    .flatMap((k) => innGoods(g, k).filter((v) => soldTiers(g.content, k).some((t) => t.level === v.tier.level)));

/** The goods vendor's potions, a row per sold tier (potionViews), under a « Potions » heading; '' when he sells none. */
function potionRows(g: Game): string {
  const rows = potionViews(g).map((v) => potionRow(g, v));
  return rows.length ? `<div class="tsec">${tr`Potions`}</div>${rows.join('')}` : '';
}

/**
 * The goods vendor's tab (« Fournitures », sim/bags.ts): the potions he sells (potionRows), then under « Sacs » « Acheter chaque
 * nuit un plus grand sac » and the bags he sells, fewest cells first, a row each (the bag's icon with
 * its tooltip, its name, a pill with its cells and what it adds, or « Le tien » when it is worn and adds nothing, its price at the
 * hero's reputation rate and « Acheter », greyed with its reason), then what buying does: the bag takes a free slot, or replaces
 * the smallest one worn and the vendor buys that one back.
 */
function merchantBody(app: App): string {
  const g = app.game;
  const p = g.player;
  // The bag a purchase would replace: the smallest one worn, once every slot is taken (bags.ts wearBag).
  const smallest = p.bags.length && !p.bags.includes(null) ? p.bags.reduce<Item>((a, b) => (b!.slots! < a.slots! ? b! : a), p.bags[0]!) : null;
  const rows = merchantBags(g).map((b) => {
    const cells = b.item.slots!;
    const up = bagUp(g, b.item);
    const mine = p.bags.some((w) => w?.id === b.id);
    const what = !up
      ? tr('Tes sacs sont déjà aussi grands.')
      : smallest
        ? `${tr`Remplace ton plus petit sac (`}<span${linkAttr(smallest)}>${esc(smallest.name)}</span>${tr`, ${smallest.slots}) ; le marchand te le reprend ${esc(money(worth(smallest)))}.`}`
        : tr('Va dans un emplacement libre.');
    return townRow({
      icon: `<img class="px" data-mtip="${b.id}" style="width:32px;height:32px" src="${itemIcon(b.item)}" alt="">`,
      title: `<span${linkAttr(b.item)}>${esc(b.item.name)}</span>`,
      // What it adds, green; the pill already says when it adds nothing.
      pill: up ? tr`${cells} emplacements · +${bagGain(g, b.item)}` : mine ? tr('Le tien') : tr`${cells} emplacements`,
      pillOk: up || mine,
      what,
      price: b.price,
      act: 'buyBag',
      attrs: ` data-item="${b.id}"`,
      block: bagBlock(g, b.id),
      sayBlock: up,
    });
  });
  return `<div class="shopq">${tr`« Des potions et des sacs pour la route ? »`}</div>` + potionRows(g) + `<div class="tsec">${tr`Sacs`}</div>` + autoBagBox(g) + rows.join('') + craftGoods(g);
}

/**
 * What the goods vendor sells to a crafter (sim/goods.ts), under the bags: the reagents and tools that the hero's crafts ask (thread, dye, flux, the hammer; a lot,
 * its price at the reputation rate, « Acheter » and ×5), then the recipes he sells for those crafts within reach of the hero's skill (once each).
 */
function craftGoods(g: Game): string {
  const crafts = craftsOf(g);
  if (!crafts.length) return `<div class="tsec">${tr`Matériaux de métier`}</div><div class="shopq">${tr`Un métier de fabrication (onglet Métiers) ouvre ici le fil, les teintures, les fondants et les outils qu’il demande.`}</div>`;
  const goods = crafterGoods(g);
  let out = `<div class="tsec">${tr`Matériaux de métier`}</div>`;
  for (const x of goods) {
    const tmpl = g.content.items[x.item];
    const have = g.player.bag.filter((i) => i.id === x.item).reduce((n, i) => n + (i.count ?? 1), 0);
    const block = merchantGoodBlock(g, x.item);
    const off = block ? ` disabled title="${esc(block)}"` : '';
    out +=
      `<div class="rrow"><div class="srow"><span class="ric"><img class="px" data-mtip="${x.item}" style="width:32px;height:32px" src="${itemIcon(tmpl)}" alt=""></span>` +
      `<div class="sname">${esc(tmpl.name)}${x.lot > 1 ? ` <span class="snote">${tr`(par ${x.lot})`}</span>` : ''}</div><div class="sprice">${coins(x.price)}</div>` +
      `<button class="btn" data-act="buyGood" data-item="${x.item}" data-n="1"${off}>${tr`Acheter`}</button>` +
      (x.tool ? '' : `<button class="btn" data-act="buyGood" data-item="${x.item}" data-n="5"${off}>×5</button>`) +
      `</div><div class="snote">${tr`Sert en : ${x.crafts.map((c) => esc(craftName(c))).join(', ')} · en sac : ${have}${block && block !== tr('Le marchand est en ville : passe la nuit à l’auberge.') ? ` · ${esc(block)}` : ''}`}</div></div>`;
  }
  const recipes = merchantRecipes(g).filter((m) => crafts.includes(m.recipe.craft) && !knows(g, m.recipe) && m.recipe.skill <= craftState(g, m.recipe.craft)!.skill + CRAFT_AHEAD);
  if (recipes.length) out += `<div class="tsec">${tr`Plans, patrons et recettes`}</div>`;
  for (const m of recipes) {
    const st = craftState(g, m.recipe.craft)!;
    const block = merchantGoodBlock(g, m.item.id!);
    out += townRow({
      icon: `<img class="px" data-mtip="${m.item.id}" style="width:32px;height:32px" src="${itemIcon(m.item)}" alt="">`,
      title: esc(m.item.name),
      pill: `${craftName(m.recipe.craft)} ${m.recipe.skill}`,
      pillOk: st.skill >= m.recipe.skill,
      what: tr`${makes(g, m.recipe)}${m.limited ? tr(' · stock limité') : ''}. Une fois dans le sac, « Apprendre ».`,
      price: m.price,
      act: 'buyGood',
      attrs: ` data-item="${m.item.id}" data-n="1"`,
      block,
    });
  }
  return out;
}

/** The stables' tab: the first mount and the epic one, their level, price (the discount when it applies) and speed. */
function stablesBody(app: App): string {
  const g = app.game;
  const p = g.player;
  const row = (tier: 1 | 2) => {
    const speed = Math.round((MT.speed[tier - 1] - 1) * 100);
    const level = MT.level[tier - 1];
    const disc = tier === 2 && mountDiscount(g) ? tr` (−${Math.round(MT.discount * 100)} % : Exalté auprès ${esc(ofName(factionOfZone(g)!.name))})` : '';
    return townRow({
      icon: im('mount', 18),
      title: esc(mountName(g, tier)),
      // The level it wants (green once reached), or « La tienne ».
      pill: p.mount === tier ? tr('La tienne') : tr`Niveau ${level}`,
      pillOk: p.mount === tier || p.level >= level,
      what: tr`+${speed} % de vitesse sur la route : entre deux étapes, en voyage, au retour de l’auberge et en fantôme.${disc}`,
      price: mountPrice(g, tier),
      act: 'buyMount',
      attrs: ` data-tier="${tier}"`,
      block: mountBlock(g, tier),
      sayBlock: p.level >= level,
    });
  };
  const now = p.mount ? tr`Ta monture : ${esc(mountName(g, p.mount))}.` : tr('Tu vas encore à pied.');
  const mounts = `<div class="shopq">${tr`« Une monture ? Plus vite sur la route, et plus vite revenu de l’auberge. ${now} »`}</div>` + row(1) + row(2);
  return p.cls === 'Chasseur' && heroBeast(g) ? `<div class="tsec">${tr`Montures`}</div>${mounts}<div class="tsec">${tr`Familiers`}</div>${petStable(g)}` : mounts;
}

/**
 * The stables' « Familiers » section (a hunter's): the active pet, then each of the stable's slots, the bought ones with the pet they hold (« Échanger » sends
 * `stablePet`) and the others as a purchase row at their price (`buyStableSlot`). A greyed button writes its reason under the row, never in its tooltip alone.
 */
function petStable(g: Game): string {
  const st = g.player.stable;
  const hb = heroBeast(g)!;
  const note = (s: string) => `<div class="snote rwhy">${esc(s)}</div>`;
  let h = `<div class="rrow tpets">${petPaneHTML(g, { creature: hb.creature, level: hb.level, tag: tr('Actif') })}</div>`;
  for (let i = 0; i < CONFIG.pet.stable.slots; i++) {
    const price = CONFIG.pet.stable.prices[i];
    if (i < st.slots) {
      const held = st.pets[i];
      const why = stableBlock(g, i);
      const off = why ? ` disabled title="${esc(why)}"` : '';
      h +=
        `<div class="rrow tpets"><div class="ppg">${tr`Emplacement ${i + 1}`}</div>` +
        (held ? petPaneHTML(g, { creature: held.creature, level: held.level }) : '<div class="ppnone">' + tr('Emplacement libre.') + '</div>') +
        `<div class="srow"><div class="sname"></div><button class="btn" data-act="stablePet" data-slot="${i}"${off}>${held ? tr('Échanger') : tr('Mettre ton familier ici')}</button></div>${why ? note(why) : ''}</div>`;
    } else {
      const label = tr`Acheter un emplacement (${money(price)})`;
      // Only the next slot can be bought: a later one waits for the one before it.
      const why = i === st.slots ? buyStableSlotBlock(g) : tr('Achète d’abord l’emplacement précédent.');
      h += townRow({ icon: im('mount', 18), title: tr`Emplacement ${i + 1}`, what: tr('Garde un autre familier apprivoisé, à échanger ici avec le tien.'), price, act: 'buyStableSlot', label, block: why });
    }
  }
  return h;
}

/**
 * The class trainer's tab: the spell ranks the hero can learn (one row each: icon, name and rank, what it does, its price
 * and « Apprendre », greyed with its reason when the gold is short), then the role and the talents. One row per role of the hero's
 * class (its spec's name, the role, the stats it favors), the current one marked, « Changer » free (sim/talents.ts setRole), then « Oublier tes
 * talents » at Classic's ladder (sim/trainer.ts respecPrice), each greyed with its reason.
 */
function lessonsBody(app: App): string {
  const g = app.game;
  const lessons = learnable(g);
  const head = `<div class="tsec">${tr`Sorts à apprendre`}</div>`;
  const row = (l: Learnable, block: string | null): string =>
    townRow({
      icon: `<img class="px sic" src="${spellIcon(l.spell)}" alt="">`,
      title: `${esc(l.line.fr)}${l.line.ranks.length > 1 ? ` <span class="snote">${tr`(Rang ${l.rank.rank})`}</span>` : ''}`,
      what: esc(effectSummary(l.spell, g.player.level) || tr('Un nouveau sort pour ta barre.')),
      price: l.price,
      act: 'train',
      attrs: ` data-spell="${l.rank.id}"`,
      label: tr('Apprendre'),
      block,
    });
  const now = lessons.length ? lessons.map((l) => row(l, trainBlock(g, l.rank.id))).join('') : `<div class="shopq">${tr`Rien à apprendre pour l’instant : le ${esc(trainerName(g.player.cls))} t’attend à ton prochain niveau.`}</div>`;
  const later = upcoming(g);
  if (!later.length) return head + now;
  const SHOWN = 8;
  const rest = later.length - SHOWN;
  return (
    head +
    now +
    `<div class="tsec">${tr`Plus tard`}</div>` +
    later.slice(0, SHOWN).map((l) => row(l, tr`Niveau ${l.rank.level} requis.`)).join('') +
    (rest > 0 ? `<div class="shopq">${tr`… et ${rest} autre${pl(rest)}`}</div>` : '')
  );
}

/** A recipe's product icon, with the item's tooltip. */
const productIcon = (g: Game, r: RecipeDef): string => {
  // (An enchantment has no item: the craft's own icon.)
  if (r.enchant) return `<img class="px" style="width:32px;height:32px" src="${professionIcon(r.craft)}" alt="">`;
  const item = r.product?.item ?? '';
  const tmpl = g.content.items[item];
  return tmpl ? `<img class="px" data-mtip="${item}" style="width:32px;height:32px" src="${itemIcon(tmpl)}" alt="">` : '';
};

/** A recipe's name in Classic's color for the hero's skill, as the title of a row. */
const recipeTitle = (g: Game, r: RecipeDef): string => `<span style="color:${SHADE_COLOR[shadeOf(g, r)]}">${esc(r.name)}</span>`;

/** « 2 × Fiery Core, Blacksmith Hammer » : what a recipe asks, for a row's line. */
const asks = (g: Game, r: RecipeDef): string => [...r.reagents.map((x) => `${x.count > 1 ? `${x.count} × ` : ''}${esc(g.content.items[x.item]?.name ?? x.item)}`), ...(r.tools ?? []).map((t) => esc(g.content.items[t]?.name ?? t))].join(', ');

/** The crafts the Town's crafting queue is on, as the Métiers tab's first lines: the cast under way with its bar, the copies waiting, the trade window's button and « Tout annuler ». */
function craftStatus(g: Game): string {
  const q = g.player.craftQueue;
  if (!q.length) return '';
  const t = queueTotals(g);
  const now = craftProgress(g);
  const cast = now ? `${tr`En cours : ${esc(now.recipe.name)}`} <span class="bar tcastw"><i class="tcastbar" style="width:${Math.round(now.frac * 100)}%"></i></span>` : tr('La file va se jouer.');
  return (
    `<div class="tsec">${tr`Fabrication`}</div><div class="rrow"><div class="srow"><div class="sname">${tr`${t.copies} à fabriquer`}</div>` +
    `<button class="btn" data-act="openTrade">${tr`Fenêtre de fabrication (T)`}</button><button class="btn" data-act="craftCancelAll">${tr`Tout annuler`}</button></div>` +
    `<div class="snote">${tr`${cast} La fenêtre de la ville reste ouverte tant qu’un objet se fabrique.`}</div></div>`
  );
}

/**
 * The crafts' rows of the Métiers tab: each craft the Town teaches (its icon, name and rank, the next rank's flat price, « Oublier »), Smelting with the Mining
 * (it has no rank of its own), then for each craft the hero practices its specializations (one choice a craft; the Master ones after Weaponsmith) and the recipes
 * the trainer teaches within reach of the hero's skill, in Classic's colors (the Master's, free: the stand-in for a teacher Classic scripts, Gloom'rel's Smelt
 * Dark Iron at Mining 230).
 */
function craftRows(g: Game): string {
  const p = g.player;
  let out = `<div class="tsec">${tr`Métiers de fabrication`}</div>`;
  for (const id of learnableCrafts(g)) {
    const def = craftDef(g.content, id);
    const mine = p.crafts[id];
    const k = craftNextRank(g, id);
    const forget = mine ? ` <button class="btn" data-act="unlearnCraft" data-craft="${id}" title="${esc(tr`Oublier ${craftName(id)} : la compétence et les recettes sont perdues.`)}">${tr`Oublier`}</button>` : '';
    out += townRow({
      icon: `<img class="px" style="width:18px;height:18px" src="${professionIcon(id)}" alt="">`,
      title: `${esc(craftName(id))} <span class="snote">(${esc(def.name)})</span>`,
      pill: mine ? `${rankName(g.content, rankIndex(mine.max))} ${mine.skill}/${mine.max}` : tr('Non appris'),
      pillOk: !!mine,
      what: esc(CRAFT_WHAT[id]) + forget,
      price: k === null ? null : def.ranks[k].cost,
      act: 'learnCraft',
      attrs: ` data-craft="${id}"`,
      label: mine ? tr('Rang suivant') : tr('Apprendre'),
      block: craftLearnBlock(g, id),
    });
  }
  if (craftEnabled('smelting')) {
    const m = p.professions.mining;
    out += townRow({
      icon: `<img class="px" style="width:18px;height:18px" src="${professionIcon('smelting')}" alt="">`,
      title: esc(craftName('smelting')),
      pill: m ? tr`Minage ${m.skill}/${m.max}` : tr('Avec le Minage'),
      pillOk: !!m,
      what: tr`${esc(CRAFT_WHAT.smelting)} Elle ne prend pas de place de métier : sa compétence est celle du Minage.`,
      price: null,
      block: null,
    });
  }
  for (const craft of craftsOf(g)) {
    const st = craftState(g, craft)!;
    const def = craftDef(g.content, craft);
    if (craft !== 'smelting' && def.specs.length) {
      out += `<div class="tsec">${tr`${esc(craftName(craft))} : spécialisation`}</div>`;
      for (const sp of def.specs) {
        const rule = CONFIG.crafting.specs[sp.spell];
        if (!rule) continue;
        const mine = st.spec === sp.spell;
        out += townRow({
          icon: `<img class="px" style="width:18px;height:18px" src="${professionIcon(craft)}" alt="">`,
          title: esc(sp.name),
          pill: mine ? tr('Ton choix') : tr`${rule.skill} en ${craftName(craft)} · niveau ${rule.level}`,
          pillOk: mine || (st.skill >= rule.skill && p.level >= rule.level),
          what: rule.needs ? tr`Un seul choix par métier. Se prend après ${esc(craftSpecName(g.content, craft, rule.needs))} ; ses recettes comprennent les siennes.` : tr('Un seul choix par métier : ses recettes ne s’apprennent qu’avec lui.'),
          price: mine ? null : rule.cost,
          act: 'craftSpec',
          attrs: ` data-craft="${craft}" data-spell="${sp.spell}"`,
          label: tr('Choisir'),
          block: mine ? null : specBlock(g, craft as CraftSkillId, sp.spell),
          sayBlock: st.skill >= rule.skill,
        });
      }
    }
    const lessons = trainable(g, craft);
    const near = lessons.filter((r) => (trainTerms(r)?.skill ?? 0) <= st.skill + CRAFT_AHEAD);
    out += `<div class="tsec">${tr`${esc(craftName(craft))} : recettes du maître`}</div>`;
    if (!near.length) out += `<div class="shopq">${tr`Rien à apprendre pour l’instant${lessons.length ? tr` : les ${lessons.length} recettes suivantes demandent ${Math.min(...lessons.map((r) => trainTerms(r)!.skill))} en ${esc(craftName(craft))} et plus` : ''}.`}</div>`;
    for (const r of near) {
      const t = trainTerms(r)!;
      out += townRow({
        icon: productIcon(g, r),
        title: recipeTitle(g, r),
        pill: tr`${t.skill} en ${craftName(craft)}${t.level ? tr` · niveau ${t.level}` : ''}`,
        pillOk: st.skill >= t.skill && p.level >= t.level,
        what: tr`${r.source.kind === 'master' ? tr('Un maître l’enseigne (Classic le cache derrière une quête : ici, l’entraîneur le remplace). ') : ''}Demande : ${asks(g, r)}.`,
        price: t.cost,
        act: 'trainRecipe',
        attrs: ` data-recipe="${r.id}"`,
        label: tr('Apprendre'),
        block: trainRecipeBlock(g, r.id),
        sayBlock: st.skill >= t.skill,
      });
    }
    if (lessons.length > near.length) out += `<div class="snote" style="margin:2px 0 6px">${tr`+ ${lessons.length - near.length} recettes plus loin (dès ${Math.min(...lessons.filter((r) => !near.includes(r)).map((r) => trainTerms(r)!.skill))} en ${esc(craftName(craft))}).`}</div>`;
  }
  return out;
}

/** How far above the hero's skill the trainer's recipes are listed (the rest is counted, with where it starts). */
const CRAFT_AHEAD = 50;

const PROF_WHAT: Readonly<Record<ProfessionId, string>> = {
  mining: tr('Les filons du chemin : minerai, pierre, gemmes.'),
  herbalism: tr('Les herbes du chemin.'),
  skinning: tr('Les bêtes abattues : cuir et peaux, après le butin.'),
};

/**
 * The profession trainer's tab: one row per gathering profession (its icon, name and rank, what it gives on the road, the
 * next rank's flat price and « Apprendre » / « Rang suivant », greyed with its reason), « Oublier » when learned.
 */
function professionsBody(app: App): string {
  const g = app.game;
  const rows = PROFESSIONS.map((id) => {
    const def = professionOf(g.content, id);
    const mine = g.player.professions[id];
    const k = nextRank(g, id);
    const pill = mine ? `${rankName(g.content, rankIndex(mine.max))} ${mine.skill}/${mine.max}` : tr('Non appris');
    const forget = mine
      ? ` <button class="btn" data-act="unlearnProfession" data-prof="${id}" title="${esc(tr`Oublier ${profName(g.content, id)} : la compétence est perdue.`)}">${tr`Oublier`}</button>`
      : '';
    return townRow({
      icon: `<img class="px" style="width:18px;height:18px" src="${professionIcon(id)}" alt="">`,
      title: `${esc(profName(g.content, id))} <span class="snote">(${esc(def.name)})</span>`,
      pill,
      pillOk: !!mine,
      what: esc(PROF_WHAT[id]) + forget,
      price: k === null ? null : def.ranks[k].cost,
      act: 'learnProfession',
      attrs: ` data-prof="${id}"`,
      label: mine ? tr('Rang suivant') : tr('Apprendre'),
      block: learnBlock(g, id),
    });
  });
  return `<div class="shopq">${tr`« Deux métiers principaux, pas plus : la route en nourrit la compétence, la forge et l’aiguille aussi. »`}</div>` + craftStatus(g) + `<div class="tsec">${tr`Métiers de récolte`}</div>` + rows.join('') + craftRows(g);
}

function trainerBody(app: App): string {
  const g = app.game;
  const costs = CONFIG.respec.costs;
  // Each spec's Dungeon Set, named on its row when the class's specs chase different ones (the druid's).
  const sets = new Map(g.hero.roles.map((r) => [r, heroSet(g.content, g.player.cls, r)] as const));
  const setsDiffer = new Set([...sets.values()].map((s) => s?.id)).size > 1;
  const rows = g.hero.roles.map((r) => {
    const spec = g.hero.def.specs[r];
    const stats = Object.entries(spec?.stats ?? {})
      .filter(([, w]) => (w ?? 0) > 0)
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
      .map(([k]) => STAT_NAME[k as keyof typeof STAT_NAME]);
    const mine = r === g.hero.role;
    return townRow({
      icon: im(RL[r].ic, 18),
      title: `${esc(specName(g, r))} <span class="snote">(${RL[r].n})</span>`,
      pill: mine ? tr('Ta spécialisation') : undefined,
      pillOk: mine,
      what: tr`${stats.length ? tr`Favorise ${esc(stats.join(', '))}. ` : ''}Ton équipement vaut ce qu’il vaut pour cette spécialisation.${setsDiffer && sets.get(r) ? tr` Tenue de donjon : ${esc(sets.get(r)!.name)}.` : ''}`,
      price: mine ? null : 0,
      act: 'setRole',
      attrs: ` data-role="${r}"`,
      label: tr('Changer'),
      block: roleBlock(g, r),
    });
  });
  // Classic's talent reset, on the gold ladder (the role below is free): the points that come back are the ones spent.
  const back = spent(g.player.talents);
  const forget = townRow({
    icon: im(RL[g.hero.role].ic, 18),
    title: tr('Oublier tes talents'),
    pill: back ? tr`${back} point${pl(back)}` : undefined,
    pillOk: back > 0,
    what: tr`Tu retrouves tes points de talent, à dépenser de nouveau (fenêtre Talents, N), et tu oublies les sorts que tes talents t’avaient donnés.${back ? '' : tr(' Tu n’as dépensé aucun point.')}`,
    price: respecPrice(g),
    act: 'resetTalents',
    label: tr('Oublier'),
    block: resetBlock(g),
  });
  return (
    lessonsBody(app) +
    autoTrainBox(g) +
    `<div class="tsec">${tr`Talents`}</div>` +
    `<div class="shopq">${tr`« Oublier tes talents coûte de plus en plus cher : ${esc(money(costs[0]))}, puis ${esc(money(costs[1]))}, puis ${esc(money(costs[2] - costs[1]))} de plus à chaque fois, jusqu’à ${esc(money(costs[costs.length - 1]))}. »`}</div>` +
    forget +
    `<div class="tsec">${tr`Rôle`}</div>` +
    `<div class="shopq">${tr`« Changer de rôle ne coûte rien. »`}</div>` +
    rows.join('')
  );
}

/** The reputation's discount (or surcharge) on the Town's prices, when the hero's rank has one (rep.ts priceK): its sentence, a short tag, its color. */
function rankPrice(g: Game): { say: string; tag: string; color: string } | null {
  const r = repRank(g.player.rep);
  if (r.price === 1) return null;
  const off = r.price < 1;
  const pc = Math.round(Math.abs(1 - r.price) * 100);
  return {
    say: off ? tr`Ta réputation (${r.name}) : −${pc} % sur nos prix.` : tr`Ta réputation (${r.name}) : on te compte ${pc} % de plus.`,
    tag: tr`${r.name} : ${off ? '−' : '+'}${pc}${percent()}`,
    color: off ? RANK_COLOR[r.id] : TONE.red,
  };
}

/**
 * The quartermaster's « Équipement de grade »: a row a piece of `rankShop` (the hero's side's, his class's), the pill « Grade N » (green once reached), the dump's
 * price and « Acheter », « Porté » for a piece worn; a refusal (the rank, the gold, the room) is written under the row, never in a tooltip alone.
 */
function rankRows(g: Game): string {
  const worn = new Set(Object.values(g.player.equipment).map((i) => i?.id));
  return rankShop(g)
    .map((r) => {
      const ok = heroRank(g.player) >= r.rank;
      const mine = worn.has(r.good.item);
      return townRow({
        icon: `<img class="px" data-mtip="${r.good.item}" style="width:32px;height:32px" src="${itemIcon(r.item)}" alt="">`,
        title: `${esc(r.item.name)} <span class="tpill${ok ? ' ok' : ''}">${tr`Grade ${r.rank}`}</span>${mine ? ' <span class="tpill ok">' + tr('Porté') + '</span>' : ''}`,
        what: `${esc(slotLine(r.item))}${r.item.level ? tr` · niveau d’objet ${r.item.level}` : ''}${itemCount(g.player, r.good.item) > (mine ? 1 : 0) ? tr` · ${itemCount(g.player, r.good.item)} en sac` : ''}.`,
        price: mine ? null : r.price,
        act: 'buyRank',
        attrs: ` data-item="${r.good.item}"`,
        block: mine ? null : rankBlock(g, r.good.item),
      });
    })
    .join('');
}

/** The quartermaster's « Marques d’honneur »: a row a quest of `markTurnIns`, what it asks and pays, how many Marks the bags hold, « Remettre » and « Tout », greyed with its reason said under it. */
function markRows(g: Game): string {
  return markTurnIns(g)
    .map((t) => {
      const held = markHeld(g, t);
      const block = markBlock(g, t.id);
      const off = block ? ` disabled title="${esc(block)}"` : '';
      const first = g.content.items[t.items[0].item];
      const pays = [
        ...markPays(g, t).map((p) => `+${thousands(p.points)} ${esc(factionById(g, p.faction)?.name ?? '')}`),
        ...(t.money ? [money(t.money)] : []),
      ].join(' · ');
      const have = t.items.map((i) => tr`${thousands(itemCount(g.player, i.item))} en sac`).join(' · ');
      return (
        `<div class="rrow"><div class="srow"><span class="ric"><img class="px" data-mtip="${t.items[0].item}" style="width:32px;height:32px" src="${itemIcon(first)}" alt=""></span>` +
        `<div class="sname">${esc(t.name)}</div>` +
        `<button class="btn" data-act="markTurnIn" data-id="${t.id}" data-n="1"${off}>${tr`Remettre`}</button>` +
        `<button class="btn" data-act="markTurnIn" data-id="${t.id}" data-n="all"${off}>${tr`Tout${held > 1 ? ` (${held})` : ''}`}</button></div>` +
        `<div class="snote">${esc(markAsk(g, t))} (${esc(have)}) · <span style="color:${held > 0 ? '#4cc75a' : 'inherit'}">${pays || tr('Rien')}</span>${held > 1 ? tr` · ${held} remises possibles` : ''}${t.repeatable ? '' : tr(' · une seule fois')}</div>` +
        `${block ? `<div class="snote rwhy">${esc(block)}</div>` : ''}</div>`
      );
    })
    .join('');
}

/** The quartermaster's page as HTML (the tab's body; exported for the tests). */
export function quartermasterHtml(g: Game): string {
  const rank = heroRank(g.player);
  const side = heroSide(g);
  const bg = Object.values(g.content.pvp?.factions ?? {}).find((f) => f.side === side && f.goods.length > 0 && CONFIG.bg.officers[f.id] && factionPoints(g, f.id) > 0);
  const zoneName = bg ? (g.content.zones.find((z) => z.id === CONFIG.bg.officers[bg.id])?.name ?? tr('de sa zone')) : '';
  const hint = bg ? `<div class="snote">${tr`Biens de ${esc(bg.name)} : chez l’émissaire (${esc(zoneName)}).`}</div>` : '';
  const ranks = rankRows(g);
  const marks = markRows(g);
  return (
    `<div class="shopq">${tr`« Du grade, des marques, de l’or : l’intendant tient les comptes de la guerre. »`}</div>` +
    `<div class="srow erow"><div class="sname"><div>${rank ? tr`Ton grade : ${esc(rankTitle(side, rank))} (${rank})` : tr('Aucun grade')}</div>` +
    `<div class="sprice">${coins(g.player.gold)}</div></div></div>${hint}` +
    `<div class="tsec">${tr`Équipement de grade`}</div>` +
    (ranks || `<div class="snote">${tr`L’intendant n’a rien pour ta classe.`}</div>`) +
    `<div class="tsec">${tr`Marques d’honneur`}</div>` +
    (marks || `<div class="snote">${tr`Aucune quête de marques pour ton niveau.`}</div>`)
  );
}

function quartermasterBody(app: App): string {
  return quartermasterHtml(app.game);
}

/**
 * The emissary's « Champs de bataille »: the goods of the hero's side's Arathi Basin faction (sim/quartermaster.ts, sold in the Arathi Highlands): its crest, name
 * and standing as the zone's faction's head, then a row a good with the rank pill, the lot, the price and « Acheter », greyed with its reason said under it.
 */
export function bgSectionHtml(g: Game, f: PvpFactionDef): string {
  const pts = factionPoints(g, f.id);
  const rows = bgGoods(g, f)
    .map((x) => {
      const rank = RP.ranks.find((r) => r.id === x.rank)!;
      const ok = reached(g, f.id, x.rank);
      const def = buffOf(g.content, x.good.item);
      const what = x.item.slot ? `${esc(slotLine(x.item))}${x.item.level ? tr` · niveau d’objet ${x.item.level}` : ''}.` : def ? `${esc(cap(buffText(g.content, def)))}.` : '';
      return townRow({
        icon: `<img class="px" data-mtip="${x.good.item}" style="width:32px;height:32px" src="${itemIcon(x.item)}" alt="">`,
        title: `${esc(x.item.name)} <span class="tpill${ok ? ' ok' : ''}">${tr`Dès ${esc(rank.name)}`}</span>${x.lot > 1 ? ` <span class="tpill">${tr`${x.lot} par lot`}</span>` : ''}`,
        what: `${what}${itemCount(g.player, x.good.item) ? tr` ${itemCount(g.player, x.good.item)} en sac.` : ''}`,
        price: x.price,
        act: 'buyBgGood',
        attrs: ` data-item="${x.good.item}" data-n="1"`,
        label: x.lot > 1 ? tr`Acheter (${x.lot})` : tr('Acheter'),
        block: bgGoodBlock(g, x.good.item),
      });
    })
    .join('');
  return (
    `<div class="tsec">${tr`Champs de bataille`}</div>` +
    `<div class="srow erow"><span class="ric">${factionCrest(f.id, 24)}</span><div class="sname"><div>${esc(cap(f.name))}</div>` +
    `<div class="sprice" style="color:${FACTION_COLOR[reputationRank(pts).id]}">${esc(standingText(pts))}</div>${repBar(pts)}</div></div>${rows}`
  );
}

/** A tab's page on the frame's body, but the innkeeper's (her goods are the merchant's items): the Forge, the goods vendor, the registrar, the emissary, the stables, the trainers. */
function tabPage(app: App): string {
  const tab = app.ui.townTab;
  return tab === 'forge' ? forgeBody(app) : tab === 'merchant' ? merchantBody(app) : tab === 'guild' ? registrarBody(app) : tab === 'emissary' ? emissaryBody(app) : tab === 'quartermaster' ? quartermasterBody(app) : tab === 'trainer' ? trainerBody(app) : tab === 'professions' ? professionsBody(app) : tab === 'dummy' ? dummyBody(app) : stablesBody(app);
}

/* ---------- the Town window on the client's merchant frame ---------- */

/** The game's glows over a slot: blue under the mouse, gold while pressed (main.css). */
const slotGlows = (): string => artImg(art('slotHighlight'), 'bhl') + artImg(art('slotChecked'), 'bck');

export type Cell = [GoodView, number, number];

/**
 * Where each good sits on the body, as [good, column, row]: the innkeeper sells food and drink only (the potions are the
 * goods vendor's, issue #27): the food down the left column and, for a hero who drinks, the drink down the right one, each in
 * level order.
 */
export function goodCells(g: Game): Cell[] {
  return mealKinds(g).flatMap((k, c) => innGoods(g, k).map((v, r): Cell => [v, c, r]));
}

/**
 * A good on the merchant frame, as the client lays a merchant's item: the game's item slot with the kind's icon (the
 * count on the tier carried), the label plate tucked under its right edge with the name over the price, and the night's
 * pick as the game's checkbox at the plate's end. A click buys one, a right click five (renderTown); greyed when one
 * can't be bought (the reason in its tooltip), the name in the client's grey red above the hero's level, the price in red
 * when the money is short. `x`, `y`: its place on the goods' box, in screen pixels; `plateW`: the plate's width, in pixels.
 */
function merchantGood(g: Game, v: GoodView, x: number, y: number, slot: Art, label: Art, plateW: number): string {
  const p = g.player;
  const k = v.kind;
  const lv = v.tier.level;
  const K = FRAME_K;
  // The plate's left end under the slot's rim, as the client tucks it.
  const tuck = 2;
  const pic = supplyPic(g, k, v.tier);
  // The icon at a whole multiple of its pixels, inside the slot's well.
  const side = pic.side * Math.max(1, Math.floor(((slot.width - 2) * K) / pic.side));
  const poor = v.reached && !!v.block1 && p.gold + (v.isCarried || !p.supplies[k] ? 0 : buyBackValue(g, k)) < v.price;
  const buy = v.block1 ? 'aria-disabled="true"' : `data-act="buy" data-kind="${k}" data-level="${lv}" data-n="1"`;
  const plate = { x: (slot.width - tuck) * K, y: Math.round((slot.height - label.height) / 2) * K, w: plateW * K, h: label.height * K };
  const box = 7 * K;
  const pick = { x: plate.x + plate.w - K - box, y: plate.y + Math.round((label.height - 7) / 2) * K };
  const text = { x: slot.width * K + K, w: pick.x - slot.width * K - 2 * K };
  return (
    `<div class="mgood${v.isCarried ? ' carry' : ''}${v.reached ? '' : ' off'}${v.block1 ? ' no' : ''}" data-stip="${k}:${lv}" style="left:${x}px;top:${y}px;width:${plate.x + plate.w}px;height:${slot.height * K}px">` +
    `<button class="mbuy" ${buy} aria-label="${esc(tr`Acheter : ${v.tier.name}`)}">` +
    `<span class="mplate" style="left:${plate.x}px;top:${plate.y}px;width:${plate.w}px;height:${plate.h}px"></span>` +
    `<span class="mslot" style="width:${slot.width * K}px;height:${slot.height * K}px">${artImg(slot, 'mwell')}<img class="mic" src="${pic.src}" alt="" style="width:${side}px;height:${side}px">${slotGlows()}` +
    `${v.isCarried ? `<b class="cnt${v.carried ? '' : ' none'}">${v.carried}</b>` : ''}</span>` +
    `<span class="mtext" style="left:${text.x}px;top:${plate.y}px;width:${text.w}px;height:${plate.h}px"><span class="mname">${esc(v.tier.name)}</span><span class="mprice${poor ? ' poor' : ''}">${coins(v.price)}</span></span>` +
    `</button>` +
    `<button class="tpick mpick" data-act="pick" data-kind="${k}" data-level="${lv}" aria-label="${esc(tr`Réassort : ${pickWhyText(v)}`)}" aria-pressed="${v.picked}"${v.reached ? '' : ' disabled'} style="left:${pick.x}px;top:${pick.y}px">${cbx(v.picked)}</button>` +
    `</div>`
  );
}

/** What a good's row on the merchant frame adds to its tooltip: why one can't be bought, and what the clicks do. */
function goodHint(v: GoodView): string {
  const why = v.block1 && v.reached ? `<div style="color:${TONE.red}">${esc(v.block1)}</div>` : '';
  const how = [v.block1 ? '' : tr('Clic : en acheter 1 · clic droit : 5'), v.reached && !v.picked ? tr('La case : l’aubergiste te la garde chaque nuit') : ''].filter(Boolean);
  return why + (how.length ? `<div style="color:var(--muted)">${how.join('. ')}.</div>` : '');
}

/**
 * The innkeeper's goods on the frame's body: every tier of the food and, for a hero who drinks, of the drink (two columns of
 * six rows, no potion: the goods vendor sells them), in a box with the game's scroll bar along its right edge, which keeps its
 * scroll while the tab stays (renderTown).
 */
function merchantGoods(g: Game, body: Rect): string {
  const slot = art('itemSlot');
  const label = art('merchantLabel');
  const [bx, by, bw, bh] = body;
  const K = FRAME_K;
  const w = scrollWidth();
  // The client's grid: a column per half of the body (less the bar), a row per sixth; the plate ends a pixel short of the next column.
  const dx = Math.floor((bw - w - 1) / 2);
  const dy = Math.floor(bh / 6);
  const x0 = 2;
  const y0 = 2;
  const plateW = dx - (slot.width - 2) - 2;
  const cells = goodCells(g);
  const rows = Math.max(6, ...cells.map(([, , r]) => r + 1));
  const goods = cells.map(([v, c, r]) => merchantGood(g, v, Math.round((x0 + c * dx) * K), Math.round((y0 + r * dy) * K), slot, label, plateW)).join('');
  const grid = `<div class="mgrid" style="height:${Math.round((y0 + rows * dy) * K)}px;--ml:url(&quot;${label.url}&quot;)">${goods}</div>`;
  return scrollPart('mgoods', [bx, by, bw - w - 1, bh], [bx + bw - w - 1, by, w, bh], grid);
}

/**
 * The stone band under the title: on every tab, the night's receipt first (a tab hovered previews its status there:
 * bindMerchant); then, on the innkeeper's tab, « Ouvrir la boutique chaque nuit » and the reputation's price tag; on
 * the others, the reputation's price note (cut to its tag when it doesn't fit: bindMerchant), but the trainer's, whose
 * talent reset is Classic's flat ladder (sim/trainer.ts).
 */
function merchantBand(app: App, r: Rect): string {
  const g = app.game;
  const price = app.ui.townTab === 'trainer' || app.ui.townTab === 'professions' ? null : rankPrice(g);
  const first = `<div class="mgreet" data-greet="1">${receipt(g)}</div>`;
  if (app.ui.townTab !== 'inn') {
    const note = price ? `<div class="mnote" style="color:${price.color}" data-tag="${esc(price.tag)}">${esc(price.say)}</div>` : '';
    return `<div class="mband" style="${at(r)}">${first}${note}</div>`;
  }
  const tag = price ? `<span class="mtag" style="color:${price.color}" title="${esc(price.say)}">${esc(price.tag)}</span>` : '';
  return `<div class="mband" style="${at(r)}">${first}<div class="mline">${innShopBox(g)}${tag}<button class="mgoal" data-act="openGoal" title="${tr`Objectif de la sortie : Quêtes, Chasser, Récolter ou Traquer.`}">${tr`Objectif : ${GOAL_NAMES[g.player.outingGoal.kind]} ▾`}</button></div></div>`;
}

/**
 * The night's restock on the foot, right of the anvil: per meal the hero needs (food, drink: the potions' is on the goods
 * vendor's tab), its icon, « Toujours la meilleure » and « garder [−] N [+] ».
 */
function merchantKeep(g: Game, r: Rect): string {
  const rows = mealKinds(g).map(
    (k) =>
      `<div class="mkrow">${supplyImg(g, k, supplyPic(g, k).side)}${pickBestBox(g, k, tr('Toujours la meilleure'))}` +
      `<span class="tkeep" title="${esc(keepTip(g, k))}">${tr`garder ${stepper('restock', g.player.restock[k], 0, S.max, 1, ` data-kind="${k}"`)}`}</span></div>`,
  );
  return `<div class="mkeep" style="${at(r)}">${rows.join('')}</div>`;
}

/**
 * The Town window on the client's merchant frame: the hero's face in the ring (the innkeeper's marker reads as a blur
 * that big), the Town's name on the title, the × (it leaves, as Escape does: no « Repartir » here, like the client), the
 * band under the title (the night's receipt, the reputation's prices); on the innkeeper's tab the goods on the body and
 * the night's restock on the foot, on the others their page on the body and the foot with the game's scroll bar (« Réparer
 * tout » is the Forge's); the money in its field, the countdown on the grey plate (its seconds over it), and the nine
 * tabs under the frame (each one's status in its tooltip; the ninth, « Mannequin », is the training dummy's: ui/dummy.ts).
 */
function townFramed(app: App, f: Art): string {
  const g = app.game;
  const A = f.areas;
  const K = FRAME_K;
  const p = g.player;
  const tab = app.ui.townTab;
  const dots = tabDots(g);
  // Each tab's tooltip: what its service has for the hero tonight (hovered, the band previews it too).
  if (tabsLevel !== null) for (const [t] of TOWN_TABS) if (townTabLevel(g, t) > tabsLevel && townTabLevel(g, t) <= p.level) freshTabs.add(t);
  tabsLevel = p.level;
  const tabs = openTabs(g, app.tips).map(
    ([t, label]) =>
      `<button class="cat ftab${tab === t ? ' on' : ''}${freshTabs.has(t) && tab !== t ? ' fresh' : ''}" data-act="townTab" data-tab="${t}" role="tab" aria-selected="${tab === t}" title="${esc(doorText(doorStatus(g, t)))}">${label}${dots[t]}</button>`,
  );
  // A capital's ten tabs do not fit one row at 1152 wide: past seven they go on two rows (the half of them each), never a shortened label.
  const rows = tabs.length > 7 ? [tabs.slice(0, Math.ceil(tabs.length / 2)), tabs.slice(Math.ceil(tabs.length / 2))] : [tabs];
  const tabRows = rows.map((r, i) => `<div class="ftabs${i ? ' row2' : ''}" role="tablist" style="top:${f.height * K - 9}px">${r.join('')}</div>`).join('');
  // The restock's strip: the foot's dark part, a little under the goods, down to the plate.
  const [fx, fy, fw] = A.foot;
  const strip: Rect = [fx + 4, fy + 4, fw - 8, A.plate[1] - fy - 6];
  let body: string;
  if (tab === 'inn') body = merchantGoods(g, A.body) + merchantKeep(g, strip);
  else {
    // The page on the body and the foot, down to the plate, the game's scroll bar along its right edge.
    const w = scrollWidth();
    const [bx, by, bw] = A.body;
    const bh = A.plate[1] - 2 - by;
    body = scrollPart('tbody', [bx, by, bw - w - 1, bh], [bx + bw - w - 1, by, w, bh], `<div class="mpanel">${tabPage(app)}</div>`);
  }
  return (
    ringImg(heroFace(g.content, p), A.portrait) +
    frameImg(f) +
    frameTitle(A.title, townTitle(g)) +
    frameX(`data-act="closeShop" aria-label="${tr('Repartir')}"`, A.close) +
    merchantBand(app, A.head) +
    body +
    `<div class="mbarp" style="${at(A.plate)}" title="${esc(COUNT_TIP)}"><i id="shopbar"></i><span class="scount">${countText(g, g.zone.shop?.t ?? 0)}</span></div>` +
    `<div class="mmoney" style="${at(A.money)}">${coins(g.player.gold, true)}</div>` +
    tabRows
  );
}

/**
 * Shows the Town window while the sim has it open (and only in the zone), else hides it. Opened by itself for the
 * repairs alone (the supplies were bought), it opens on the blacksmith's tab; for the innkeeper's new food or drink, on
 * hers; for the registrar's, the emissary's or the stables' news alone, on theirs. A tab's page keeps its scroll while
 * the tab stays.
 */
/** The run's page has no night's receipt and no countdown: an empty shop. */
const RUN_SHOP = { t: 0 } as NonNullable<Game['zone']['shop']>;

/** What the Town window last drew (renderTown). */
const townDrawn = new WeakMap<HTMLElement, string>();

export function renderTown(app: App): void {
  const el = $('wTown');
  const g = app.game;
  // In a run (#516) the quartermaster's page stands in for the Town window: opened as the group reaches him, again by his line on the tracker, with no countdown.
  const stop = g.mode === 'dungeon' && g.run ? pageOpen(g) : false;
  if (!stop) app.ui.runPage = false;
  else if (app.ui.runPageFor !== g.run!.seed) {
    app.ui.runPageFor = g.run!.seed;
    app.ui.runPage = true;
  }
  const s = g.mode === 'zone' ? g.zone.shop : stop && app.ui.runPage ? RUN_SHOP : null;
  if (!s) {
    if (!el.hidden) hideTip();
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const wasHidden = el.hidden;
  const page = el.hidden || el.dataset.tab !== app.ui.townTab ? null : (el.querySelector<HTMLElement>('.qscroll.tbody, .qscroll.mgoods')?.scrollTop ?? null);
  if (el.hidden) {
    // The window carries the Town's name: the big title over the scene would show behind it.
    $('zone').getAnimations().forEach((a) => a.cancel());
    // Opened for the repairs alone: the Forge's tab; for the registrar's, the stables', the emissary's or the goods vendor's news alone: theirs.
    // The player came for a tab (a goal of the absence summary): that one.
    app.ui.townTab = s.asked ? s.asked : s.short || s.supplies?.length ? 'inn' : s.repairShort ? 'forge' : s.registrar ? 'guild' : s.stables ? 'stables' : s.emissary ? 'emissary' : s.quartermaster ? 'quartermaster' : s.merchant ? 'merchant' : s.crafting ? 'professions' : 'inn';
  }
  // A tab the town does not open falls back to its first open one.
  const open = openTabs(g, app.tips);
  if (open.length && !open.some(([t]) => t === app.ui.townTab)) app.ui.townTab = open[0]![0];
  el.hidden = false;
  const f = frameArt('merchantFrame');
  setFramed(el, f, 'tframed');
  // The window is left as it is when a flag (a kill, a loot, a coin) moved nothing it shows: a rebuild replaces the button under the pointer.
  const html = townFramed(app, f);
  if (!wasHidden && townDrawn.get(el) === html && el.dataset.tab === app.ui.townTab && el.firstElementChild) {
    updateTownBar(app);
    return;
  }
  townDrawn.set(el, html);
  el.innerHTML = html;
  el.dataset.tab = app.ui.townTab;
  bindRoadTips(app, el);
  bindGoodTips(app, el);
  // The goods vendor's bags: the item's tooltip on its icon.
  el.querySelectorAll<HTMLElement>('[data-mtip]').forEach((x) => bindTip(g, x, g.content.items[x.dataset.mtip!]));
  bindMerchant(app, el, page);
  el.querySelectorAll<HTMLElement>('[data-slot] [data-ftip]').forEach((x) => {
    // (Read when the tip opens: a window left as it is is not bound again.)
    bindTipOf(g, x, () => g.player.equipment[x.closest<HTMLElement>('[data-slot]')!.dataset.slot as keyof typeof g.player.equipment] ?? undefined);
  });
  updateTownBar(app);
}

/** A door's tone in the merchant frame's band. */
const BAND_TONE: Record<DoorTone, string> = { red: '#ff9a7a', gold: TONE.gold, dim: '#a8a8a8', '': '#fff' };

/**
 * The merchant frame's own handlers: a right click on a good buys five, the anvil's and the band's tooltips, a tab
 * hovered previewing its status in the band (the receipt back on leaving), the price note cut to its tag when it
 * doesn't fit, and the game's scroll bar of a tab's page (`page`: its scroll before the re-render, kept).
 */
function bindMerchant(app: App, el: HTMLElement, page: number | null): void {
  el.querySelectorAll<HTMLElement>('.mbuy, .rrow .btn[data-act="buy"]').forEach((b) =>
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const kind = b.dataset.kind as SupplyKind | undefined;
      if (!b.dataset.act || !kind || (b as HTMLButtonElement).disabled) return;
      app.send({ type: 'buy', kind, n: 5, level: Number(b.dataset.level) });
      hideTip();
    }),
  );
  const tip = (x: HTMLElement | null, html: () => string) => {
    x?.addEventListener('pointerenter', () => placeTip(html(), x));
    x?.addEventListener('pointerleave', hideTip);
  };
  // The band's first line: the receipt, whole (it may be cut), and on the innkeeper's tab her greeting above it.
  const greet = el.querySelector<HTMLElement>('.mgreet');
  tip(greet, () => (app.ui.townTab === 'inn' ? `<div style="font-style:italic;color:#d8c9a0">${innGreeting(app.game)}</div>` : '') + `<div>${receipt(app.game)}</div>`);
  el.querySelectorAll<HTMLElement>('.ftab[data-tab]').forEach((t) => {
    const tab = t.dataset.tab as TownTab;
    const label = TOWN_TABS.find(([id]) => id === tab)?.[1] ?? '';
    t.addEventListener('pointerenter', () => {
      if (!greet) return;
      const st = doorStatus(app.game, tab);
      greet.innerHTML = `<span class="mprev" style="color:${BAND_TONE[st.tone]}"><b>${esc(label)}</b> · ${esc(doorText(st))}</span>`;
    });
    t.addEventListener('pointerleave', () => {
      if (greet) greet.innerHTML = receipt(app.game);
    });
  });
  const note = el.querySelector<HTMLElement>('.mnote[data-tag]');
  if (note && note.scrollWidth > note.clientWidth + 1) {
    note.title = note.textContent ?? '';
    note.textContent = note.dataset.tag ?? '';
  }
  const s = el.querySelector<HTMLElement>('.qscroll.tbody, .qscroll.mgoods');
  if (s && page !== null) s.scrollTop = page;
  bindBars(el);
  syncBars(el);
}

/** The countdown under the window and its seconds, every frame: they fill back up with each action. */
export function updateTownBar(app: App): void {
  const s = app.game.zone.shop;
  if (!s) return;
  const b = document.getElementById('shopbar');
  if (b) b.style.width = `${Math.max(0, 100 - (s.t / Z.inn.shopMs) * 100)}%`;
  const text = countText(app.game, s.t);
  document.querySelectorAll<HTMLElement>('#wTown .scount').forEach((c) => {
    if (c.textContent !== text) c.textContent = text;
  });
}

/* ---------- clicks (from the delegated handler in windows.ts) ---------- */

/** Handles a road control's click; false when `a` isn't one. */
export function roadAct(app: App, a: HTMLElement): boolean {
  const g = app.game;
  const p = g.player;
  const d = Number(a.dataset.d ?? 0);
  const kind = a.dataset.kind as SupplyKind | undefined;
  switch (a.dataset.act) {
    case 'hearth': app.send({ type: 'hearth' }); break;
    case 'restock': if (kind) app.send({ type: 'setRestock', kind, n: p.restock[kind] + d }); break;
    case 'wornOff': app.send({ type: 'setWornBelow', v: p.wornBelow > 0 ? 0 : wornMemory.v }); break;
    case 'hearthOut': app.send({ type: 'setHearthWhenOut', on: !p.hearthWhenOut }); break;
    case 'hearthFull': app.send({ type: 'setHearthWhenFull', on: !p.hearthWhenFull }); break;
    case 'innShop': app.send({ type: 'setInnShop', on: !g.settings.innShop }); break;
    // A tier's « Acheter » (its level; without one, the tier carried), its night's pick, and « Toujours la meilleure ».
    case 'buy': if (kind) app.send({ type: 'buy', kind, n: Number(a.dataset.n ?? 1), ...(a.dataset.level ? { level: Number(a.dataset.level) } : {}) }); break;
    case 'pick': if (kind) app.send({ type: 'pickSupply', kind, level: Number(a.dataset.level ?? 0) }); break;
    case 'pickBest': if (kind) app.send({ type: 'pickSupply', kind, level: p.supplyPick[kind] ? 0 : bestTier(g.content, kind, p.level).level }); break;
    case 'closeShop':
      // The run's quartermaster page has no night to end: the × only hides it (his line on the tracker brings it back).
      if (g.mode === 'dungeon') {
        app.ui.runPage = false;
        renderTown(app);
      } else app.send({ type: 'closeShop' });
      break;
    case 'runPage':
      app.ui.runPage = true;
      renderTown(app);
      break;
    // The Mannequin tab: play, stop, reset the meter, the dummy's level (ui/dummy.ts).
    case 'dummyStart': app.send({ type: 'dummy', act: 'start' }); break;
    case 'dummyStop': app.send({ type: 'dummy', act: 'stop' }); break;
    case 'dummyReset': app.send({ type: 'dummy', act: 'reset' }); break;
    case 'dummyLevel': app.send({ type: 'dummyLevel', level: a.dataset.level === 'boss' ? 'boss' : 'same' }); break;
    case 'repair': app.send({ type: 'repair' }); break;
    case 'autoRepair': app.send({ type: 'setAutoRepair', on: !p.autoRepair }); break;
    case 'autoBag': app.send({ type: 'setAutoBag', on: !p.autoBag }); break;
    case 'autoTrain': app.send({ type: 'setAutoTrain', on: !g.settings.autoTrain }); break;
    case 'charter': app.send({ type: 'charter', weekId: thisWeek() }); break;
    case 'buyTier': app.send({ type: 'buyTier' }); break;
    case 'buyPlace': app.send({ type: 'buyPlace' }); break;
    case 'buyTabard': app.send({ type: 'buyTabard', ...(a.dataset.faction ? { faction: a.dataset.faction } : {}) }); break;
    // « Remettre » (once) and « Tout » (as many times as the bags hold): the commands clamp `n` to what the bags allow.
    case 'keepFor': app.send({ type: 'keepFor', faction: a.dataset.id!, on: a.dataset.on === '1' }); break;
    case 'turnIn': app.send({ type: 'turnIn', id: a.dataset.id!, n: a.dataset.n === 'all' ? 9999 : Number(a.dataset.n ?? 1) }); break;
    case 'exchange': app.send({ type: 'exchange', id: a.dataset.id! }); break;
    case 'buyAttunement': app.send({ type: 'buyAttunement', raidId: a.dataset.raid! }); break;
    case 'setRole': app.send({ type: 'setRole', role: a.dataset.role as Role }); break;
    case 'resetTalents': app.send({ type: 'resetTalents' }); break;
    case 'learnProfession': app.send({ type: 'learnProfession', prof: a.dataset.prof as ProfessionId }); break;
    case 'learnCraft': app.send({ type: 'learnCraft', craft: a.dataset.craft as CraftSkillId }); break;
    case 'unlearnCraft': app.send({ type: 'unlearnCraft', craft: a.dataset.craft as CraftSkillId }); break;
    case 'craftSpec': app.send({ type: 'craftSpec', craft: a.dataset.craft as CraftSkillId, spell: Number(a.dataset.spell) }); break;
    case 'trainRecipe': app.send({ type: 'trainRecipe', recipe: a.dataset.recipe! }); break;
    case 'buyRecipe': app.send({ type: 'buyRecipe', item: a.dataset.item! }); break;
    case 'buyFood': app.send({ type: 'buyFood', item: a.dataset.item!, n: Number(a.dataset.n ?? 1) }); break;
    case 'buyRank': app.send({ type: 'buyRank', item: a.dataset.item! }); break;
    case 'markTurnIn': app.send({ type: 'markTurnIn', id: a.dataset.id!, n: a.dataset.n === 'all' ? 9999 : Number(a.dataset.n ?? 1) }); break;
    case 'buyBgGood': app.send({ type: 'buyBgGood', item: a.dataset.item!, n: Number(a.dataset.n ?? 1) }); break;
    case 'buyMantle': app.send({ type: 'buyMantle', item: a.dataset.item! }); break;
    case 'buyGood': app.send({ type: 'buyGood', item: a.dataset.item!, n: Number(a.dataset.n ?? 1) }); break;
    case 'craftCancelAll': app.send({ type: 'craftCancel', index: null }); break;
    case 'unlearnProfession': app.send({ type: 'unlearnProfession', prof: a.dataset.prof as ProfessionId }); break;
    case 'train': app.send({ type: 'train', spell: Number(a.dataset.spell) }); break;
    case 'buyStableSlot': app.send({ type: 'buyStableSlot' }); break;
    case 'stablePet': app.send({ type: 'stablePet', slot: Number(a.dataset.slot) }); break;
    case 'buyMount': app.send({ type: 'buyMount', tier: a.dataset.tier === '2' ? 2 : 1 }); break;
    case 'buyBag': app.send({ type: 'buyBag', item: a.dataset.item! }); break;
    // The character window's tabards: wear one, or put it away.
    case 'wearTabard': app.send({ type: 'wearTabard', faction: a.dataset.faction || null }); break;
    // The Town's tabs: a click counts as an action (the countdown restarts: shopTouch), then the page shown is the view's.
    case 'townTab': {
      app.send({ type: 'shopTouch' });
      const t = a.dataset.tab;
      app.ui.townTab = t === 'forge' || t === 'merchant' || t === 'guild' || t === 'emissary' || t === 'quartermaster' || t === 'stables' || t === 'trainer' || t === 'professions' || t === 'dummy' ? t : 'inn';
      freshTabs.delete(app.ui.townTab);
      renderTown(app);
      break;
    }
    default: return false;
  }
  hideTip();
  return true;
}
