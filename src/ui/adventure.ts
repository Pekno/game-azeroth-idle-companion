import { percent, tr } from '../i18n/index.ts';
import { itemIcon } from '../assets/index.ts';
import { zoneById } from '../content/index.ts';
import { CONFIG } from '../sim/config.ts';
import { ME, lootTrips, type LootTrip } from '../sim/player.ts';
import { bestTier, carriedTier, isPotionKind, mealKinds, supplyKinds, tierItem, tiersOf } from '../sim/road.ts';
import { clockStr } from '../sim/text.ts';
import { INVITE_POLICIES, LOOT_POLICIES, RECRUIT_POLICIES, ROLL_POLICIES, SUPPLY_KINDS, type InvitePolicy, type Item, type LootPolicy, type RecruitPolicy, type RollPolicy, type SupplyKind } from '../sim/types.ts';
import { dropdown as ddHTML, onPick, type DdOption } from './dropdown.ts';
import { cap, cbx, esc, link, linkAttr, QC } from './kit.ts';
import { autoBagBox, autoRepairBox, autoTrainBox, healText, innShopBox, keepTip, KIND_NAME, pauseText, potionText, stepper, supplyPic, wornMemory } from './town.ts';
import type { AdvTab, App } from './types.ts';
import { AUTO_TRAVEL_TIP } from './worldmap.ts';

/*
 * The « Aventure » window (A, or a click on the outing bar), in the dialog's border, in two tabs under it. « Règles »:
 * every standing rule of the hero in one place. The road (how far an outing goes, when to go home, the trip when the zone
 * gets too easy), the meals (what the innkeeper keeps for the hero each night, and which tier), the night in town (the
 * innkeeper's window, the Forge), the strangers met (the road's invitations, who is recruited), the finder, the loot. Each control dispatches the sim's
 * own command (the bag's boxes, the finder, the world map, the Town window and the invitation popup keep theirs).
 * « Butin »: the loot history, grouped by outing or run (lootHistory).
 */

const Z = CONFIG.zone;
const S = CONFIG.supplies;

/** The roll policies as the windows name and explain them, one line each (the Aventure window). */
export const ROLL_POLICY: Record<RollPolicy, { n: string; d: string }> = {
  manual: { n: tr('Je décide'), d: tr`Tu choisis à chaque objet ; sans réponse au bout de ${Math.round(CONFIG.loot.rollMs / 1000)} s, tu passes.` },
  fair: { n: tr('Honnête'), d: tr('Besoin si l’objet est une amélioration pour toi, sinon Cupidité.') },
  aggressive: { n: tr('Agressif'), d: tr('Besoin sur tout ce que ta classe peut porter : le groupe et ta réputation en pâtissent.') },
};

/** The loot window's rules (« Ramassage ») as the windows name and explain them, one line each. */
export const LOOT_POLICY: Record<LootPolicy, { n: string; d: string }> = {
  all: { n: tr('Tout ramasser'), d: tr`Au bout de ${Math.round(CONFIG.loot.window.ms / 1000)} s, ton héros prend tout ce qui reste.` },
  keep: { n: tr('Seulement l’utile'), d: tr('Il prend l’argent et les améliorations, laisse le reste : le sac reste libre.') },
  manual: { n: tr('Je décide'), d: tr('Ce que tu n’as pas cliqué reste sur place.') },
};

/** What the hero answers an adventurer's invitation on the road (sim zone.ts meetAdventurer), named and explained. */
export const INVITE_POLICY: Record<InvitePolicy, { n: string; d: string }> = {
  manual: { n: tr('Je décide'), d: tr('L’invitation attend ta réponse ; sans réponse, tu déclines.') },
  all: { n: tr('Tout accepter'), d: tr('Tu rejoins chaque aventurier qui t’invite (un groupe de trois au plus).') },
  support: { n: tr('Tanks et soigneurs seulement'), d: tr('Tu rejoins un tank ou un soigneur, tu salues les autres et poursuis ta route.') },
  none: { n: tr('Tout refuser'), d: tr('Tu poursuis ta route seul.') },
};

/**
 * Who joins the guild (the guild-to-be before the charter) by themselves (settings.recruitPolicy: sim run.ts policyRecruit at a dungeon's
 * end, zone.ts as a road partner leaves), named and explained. The summary shows each one asked as joined or declined.
 */
export const RECRUIT_POLICY: Record<RecruitPolicy, { n: string; d: string }> = {
  manual: { n: tr('Je décide'), d: tr('Tu invites toi-même, sur le bilan du donjon ou quand un partenaire te quitte.') },
  good: { n: tr('Les bons coéquipiers'), d: tr('Ceux dont tu as vu un bon trait (pro, généreux, fiable) et aucun mauvais.') },
  all: { n: tr('Tout le monde'), d: tr('Tous ceux que ta guilde (ou ta future guilde) peut prendre ; ils peuvent refuser.') },
};

/** A dropdown's options as data (the picked one is the dropdown's value). */
const options = <K extends string>(keys: readonly K[], name: (k: K) => string): DdOption[] => keys.map((k) => ({ value: k, label: name(k) }));

/** A section: its header in the game's gold (and a short dimmed hint beside it, with its tooltip), then its rows. */
const section = (title: string, body: string, hint = '', hintTip = ''): string =>
  `<section class="advs"><div class="advh">${title}${hint ? `<span class="advhn" title="${esc(hintTip)}">${hint}</span>` : ''}</div>${body}</section>`;

/** « Rentrer si l’équipement < [25 %] »: the box turns the wear threshold off (0) and back to the last value; the dropdown picks it. */
function wornBox(app: App): string {
  const p = app.game.player;
  if (p.wornBelow > 0) wornMemory.v = p.wornBelow;
  const opts = CONFIG.zone.route.wornOptions.filter((v) => v > 0).map((v) => ({ value: String(v), label: `${Math.round(v * 100)}${percent()}` }));
  const tip = tr('Quand une pièce d’équipement est usée sous ce seuil et que « Réparer automatiquement » est activé : la pierre de foyer, pour que le forgeron la répare.');
  // (One line, the threshold beside its box: a row more and the left column no longer holds without scrolling.)
  return `<div class="advl in"><div class="dr advworn" title="${esc(tip)}" data-act="wornOff">${cbx(p.wornBelow > 0)}<span>${tr`Rentrer si l’équipement &lt;`}</span></div>` +
    `${ddHTML({ id: 'advWorn', options: opts, value: String(wornMemory.v), ariaLabel: tr('Seuil d’usure') })}</div>`;
}

/** The dialog's divider between two sections. */
const DIVIDER = '<div class="mdiv advd"></div>';

/** A checkbox row, on a data-act the delegated handler knows (windows.ts, town.ts roadAct). */
const box = (act: string, on: boolean, label: string, tip: string): string =>
  `<div class="dr" data-act="${act}" title="${esc(tip)}">${cbx(on)}<span>${label}</span></div>`;

/** A dropdown beside its label (`inline`, as the Aventure window's loot rules have them) or under it, the picked one's line under both. */
const dropdown = (id: string, label: string, opts: DdOption[], value: string, note: string, inline: boolean, noteCls = ''): string =>
  `<label class="advl${inline ? ' in' : ''}" for="${id}"><span>${label}</span>${ddHTML({ id, options: opts, value, ariaLabel: label.replace(/\s*:$/, '') })}</label><div class="snote advn${noteCls ? ` ${noteCls}` : ''}">${note}</div>`;

/** « La route »: how far an outing goes (and what the gear holds), when to go home early, the trip when the zone gets too easy. */
function roadSection(app: App): string {
  const g = app.game;
  const p = g.player;
  return section(
    tr('La route'),
    box('hearthOut', p.hearthWhenOut, tr('Rentrer s’il n’y a plus rien'), tr('Quand il faut manger ou boire et qu’il n’y a plus rien : la pierre de foyer, plutôt qu’une pause sans provisions (lente)')) +
      box('hearthFull', p.hearthWhenFull, tr('Rentrer quand le sac est plein'), tr('Quand le sac n’a plus de place et qu’il y a de quoi vendre à l’aubergiste : la pierre de foyer, plutôt que de laisser le butin sur place')) +
      wornBox(app) +
      box('autoTravel', g.settings.autoTravel, tr('Voyager automatiquement vers la meilleure zone'), AUTO_TRAVEL_TIP),
  );
}

const PICK_TIP = tr('Chaque nuit, l’aubergiste te vend la meilleure de ton niveau, et la suivante dès que tu y arrives ; ou celle que tu choisis ici.');

/** A supply's icon at the dialog's size: the UI icon's whole multiple of pixels closest to `px`, a potion tier's own item icon. */
function supplyIcon(app: App, k: SupplyKind, px: number): string {
  const { src, side } = supplyPic(app.game, k);
  const w = Math.max(1, Math.round(px / side)) * side;
  return `<img class="px" src="${src}" width="${w}" height="${w}" alt="">`;
}

/**
 * Per meal (the food and the drink): its icon (the supply's tooltip), how many the innkeeper keeps each night, which tier
 * (« Toujours la meilleure » or one the hero reaches), and what is carried.
 */
function supplyRows(app: App, kinds: SupplyKind[]): string[] {
  const g = app.game;
  const p = g.player;
  return kinds.map((k) => {
    const t = carriedTier(g, k);
    const best = bestTier(g.content, k, p.level);
    const tiers = tiersOf(g.content, k).filter((x) => x.level <= p.level);
    // The pick, when it is a tier the hero reaches; else (0, a level the world lacks or one above theirs) the best.
    const pick = tiers.some((x) => x.level === p.supplyPick[k]) ? p.supplyPick[k] : 0;
    const opts: DdOption[] = [{ value: '0', label: tr`Toujours la meilleure (${best.name})` }, ...tiers.map((x) => ({ value: String(x.level), label: tr`${x.name} (niveau ${x.level})` }))];
    // The dropdown takes the column's whole width: « Toujours la meilleure (…) » reads whole.
    return (
      `<div class="advk"><span class="advki" data-rtip="${k}">${supplyIcon(app, k, 16)}</span>` +
      `<div class="rline advr" title="${esc(tr`${KIND_NAME[k]} : ${keepTip(g, k)}`)}">${tr`garder ${stepper('restock', p.restock[k], 0, S.max, 1, ` data-kind="${k}"`)} à l’auberge`}</div></div>` +
      ddHTML({ id: `advPick-${k}`, options: opts, value: String(pick), cls: ' advpick', data: { kind: k }, ariaLabel: tr`${KIND_NAME[k]} : ce que l’aubergiste te garde`, title: PICK_TIP }) +
      `<div class="snote advn" title="${esc(isPotionKind(k) ? potionText(t, k) : `${cap(healText(k, t))} · ${pauseText(g, k, t)}`)}">${p.supplies[k]} × <span${linkAttr(tierItem(g.content, t))}>${esc(t.name)}</span></div>`
    );
  });
}

/**
 * « Les repas »: per kind the hero eats or drinks (supplyRows); then when they do.
 */
function mealsSection(app: App): string {
  const g = app.game;
  const kinds = mealKinds(g);
  const rows = supplyRows(app, kinds);
  // When the hero eats and drinks, beside the header (no row of its own): « sous 80 % de vie et de mana ».
  const below = Z.rest.eatBelow;
  const drinks = kinds.includes('drink');
  const hint = drinks ? tr`sous ${below} % de vie et de mana` : tr`sous ${below} % de vie`;
  const tip = tr`Pendant une pause, tu manges sous ${below} % de vie${drinks ? tr`, tu bois sous ${below} % de mana` : ''}.`;
  return section(tr('Les repas'), rows.join('') + potionRows(app), hint, tr`${tip} En combat, ton héros boit une potion sous ${CONFIG.potion.below} % de vie, quand le combat tourne mal.`);
}

/**
 * The potions' lines, at the end of « Les repas » (the Town's goods vendor keeps them for the hero each night; the healing potion is
 * drunk in a fight when they are nearly dying, the mana potion when they would run dry, for a hero with a mana pool): one line each,
 * the restock (the window's two columns hold without scrolling); the tier is the merchant's, the numbers are the icon's tooltip.
 */
function potionRows(app: App): string {
  const g = app.game;
  return supplyKinds(g)
    .filter(isPotionKind)
    .map(
      (k) =>
        `<div class="advk"><span class="advki" data-rtip="${k}">${supplyIcon(app, k, 16)}</span><div class="rline advr" title="${esc(tr`${KIND_NAME[k]} : ${keepTip(g, k)}`)}">${tr`garder ${stepper('restock', g.player.restock[k], 0, S.max, 1, ` data-kind="${k}"`)} au marchand`}</div></div>`,
    )
    .join('');
}


/** « La nuit en ville »: the innkeeper's window every night, the Forge's repairs, the bigger bag and the lessons. */
const nightSection = (app: App): string => section(tr('La nuit en ville'), innShopBox(app.game) + autoRepairBox(app.game) + autoBagBox(app.game) + autoTrainBox(app.game, false));

/** « Les rencontres »: what the hero answers an adventurer's invitation on the road, and whom they recruit by themselves. */
function meetSection(app: App): string {
  const s = app.game.settings;
  return section(
    tr('Les rencontres'),
    dropdown('advInv', tr('Invitations sur la route :'), options(INVITE_POLICIES, (k) => INVITE_POLICY[k].n), s.invitePolicy, INVITE_POLICY[s.invitePolicy].d, false) +
      dropdown('advRec', tr('Recrutement :'), options(RECRUIT_POLICIES, (k) => RECRUIT_POLICY[k].n), s.recruitPolicy, RECRUIT_POLICY[s.recruitPolicy].d, true),
  );
}

/** The option's line, in « La route » (the window has no room for a note under it): what it does, in full, beside the label. */
const AWAY_NOTE = tr('à ton rythme, jamais de raid');
const AWAY_TIP = tr('Pendant ton absence, ton héros fait la queue pour des donjons aléatoires la part de ton temps en ligne que tu passes en donjon (un quart tant que tu n’as pas d’historique), le reste en zone. Les donjons sont ceux de la recherche de groupe, avec tes jets, ton recrutement et ta liste de souhaits. Décoché, ton absence se joue en zone seulement.');

/** « La recherche de groupe »: the finder's proposals accepted by themselves, and the wishlist's dungeons first. */
function finderSection(app: App): string {
  const s = app.game.settings;
  return section(
    tr('La recherche de groupe'),
    box('autoAccept', s.autoAccept, tr('Accepter d’office les propositions'), tr('Quand la recherche te trouve un groupe, ton héros accepte la proposition sans attendre ton clic.')) +
      box('wishFirst', s.wishFirst, tr('Préférer ma liste de souhaits'), tr('Le donjon aléatoire sera l’un de ceux qui font tomber un objet de ta liste de souhaits, quand il y en a un à ton niveau.')) +
      box('awayDungeons', s.awayDungeons, `${tr`Donjons en mon absence`} <span class="advan">: ${AWAY_NOTE}</span>`, AWAY_TIP),
  );
}

/** « Le butin »: the automatic rolls and the loot window's rule. */
function lootSection(app: App): string {
  const s = app.game.settings;
  return section(
    tr('Le butin'),
    dropdown('advRoll', tr('Jets automatiques :'), options(ROLL_POLICIES, (k) => ROLL_POLICY[k].n), s.rollPolicy, ROLL_POLICY[s.rollPolicy].d, true, s.rollPolicy === 'aggressive' ? 'advbad' : '') +
      dropdown('advLoot', tr('Ramassage :'), options(LOOT_POLICIES, (k) => LOOT_POLICY[k].n), s.lootPolicy, LOOT_POLICY[s.lootPolicy].d, true),
  );
}

/** The window's body: the road, the meals and the night on the left; the strangers, the finder and the loot on the right. */
export function advBody(app: App): string {
  const col = (parts: string[]) => `<div class="advc">${parts.join(DIVIDER)}</div>`;
  return `<div class="advg">${col([roadSection(app), mealsSection(app), nightSection(app)])}${col([meetSection(app), finderSection(app), lootSection(app)])}</div>`;
}

/** The window's two tabs, under it: the standing rules, the loot history. */
export function advTabs(app: App): string {
  const tab = (t: AdvTab, label: string) => `<button class="cat ftab${app.ui.advTab === t ? ' on' : ''}" data-advtab="${t}">${label}</button>`;
  return `<div class="ftabs">${tab('rules', tr('Règles'))}${tab('loot', tr('Butin'))}</div>`;
}

const itemImg = (it: Item): string => `<img class="eqi" src="${itemIcon(it)}" style="border-color:${QC[it.quality]}" alt="${esc(it.name)}" data-tip="1">`;

/** A group's header: « Sortie · Elwynn Forest », « Donjon · The Deadmines », « Raid · Molten Core ». */
function tripTitle(app: App, t: LootTrip): string {
  const c = app.game.content;
  const kind = { zone: tr('Sortie'), dungeon: tr('Donjon'), raid: tr('Raid') }[t.kind];
  const name = t.kind === 'zone' ? zoneById(c, t.place)?.name : (t.kind === 'raid' ? c.raids : c.dungeons).find((d) => d.id === t.place)?.name;
  return `${kind} · ${esc(name ?? t.place)}`;
}

/**
 * « Butin »: the last items won (CONFIG.loot.logMax), newest first, under one header per outing or run; each row the
 * item's icon and link, who got it and how, and when (the session's clock: an entry of the save has none).
 */
export function lootHistory(app: App): string {
  const trips = lootTrips(app.game.lootLog);
  const rows = (t: LootTrip) =>
    t.rows
      .map(({ e, i }) => {
        const when = e.time >= 0 ? `<span class="lhw">${clockStr(e.time)}</span>` : '';
        return `<div class="eqs" data-log="${i}">${itemImg(e.item)}<div class="lhi"><div class="lhn">${link(e.item)}</div><div class="lhs">${e.who === ME ? '<b style="color:var(--gold)">' + tr('Toi') + '</b>' : esc(e.who)} · ${esc(e.how)}</div></div>${when}</div>`;
      })
      .join('');
  const body = trips.length
    ? trips.map((t) => `<section class="advs"><div class="advh">${tripTitle(app, t)}</div><div class="lhg">${rows(t)}</div></section>`).join('')
    : '<div class="snote">' + tr('Aucun objet pour l’instant.') + '</div>';
  return `<div class="lh"><div class="snote">${tr`Les ${CONFIG.loot.logMax} derniers objets, des sorties et des donjons.`}</div>${body}</div>`;
}

/** The window's dropdowns: each sends its command, then the window is drawn again (its lines follow the pick). */
export function bindAdventure(app: App, el: HTMLElement, rerender: () => void): void {
  const on = (id: string, send: (value: string) => void) => {
    onPick(el.querySelector<HTMLElement>(`#${id}`), (v) => {
      send(v);
      rerender();
    });
  };
  on('advWorn', (v) => app.send({ type: 'setWornBelow', v: Number(v) }));
  on('advInv', (v) => {
    if (INVITE_POLICIES.includes(v as InvitePolicy)) app.send({ type: 'setInvitePolicy', policy: v as InvitePolicy });
  });
  on('advRec', (v) => app.send({ type: 'setRecruitPolicy', policy: v as RecruitPolicy }));
  on('advRoll', (v) => app.send({ type: 'setRollPolicy', policy: v as RollPolicy }));
  on('advLoot', (v) => app.send({ type: 'setLootPolicy', policy: v as LootPolicy }));
  for (const k of SUPPLY_KINDS) on(`advPick-${k}`, (v) => app.send({ type: 'pickSupply', kind: k, level: Number(v) }));
}
