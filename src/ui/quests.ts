import { decimal, nth, percent, tr } from '../i18n/index.ts';
import { art, artTinted, im, itemIcon, itemIconSide, type Art } from '../assets/index.ts';
import type { Rect } from '../assets/types.ts';
import { zoneById } from '../content/index.ts';
import type { QuestDef, QuestGoalKind, ZoneDef } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { conOf, zoneLevel } from '../sim/levels.ts';
import { instantiate } from '../sim/loot-table.ts';
import { questText } from '../sim/quest-text.ts';
import { tierItem } from '../sim/road.ts';
import { questDone, questEntry, questGivenUp } from '../sim/quests.ts';
import { groupedFor, questsWaiting, seekBlock, seekCandidates } from '../sim/quest-group.ts';
import { ofName, questReps } from '../sim/reputation.ts';
import { thousands } from '../sim/text.ts';
import type { Item } from '../sim/types.ts';
import {
  objectiveText, questDef, questGold, skullBlock, questPick, questsEasy, questsFor, questsLeft, questsOpen, questsPassed, questsWaitFor, questsWaitRep, questXp, rewardSupplies, zoneProgress, type QuestPlan, type ZoneTask,
} from '../sim/zone.ts';
import { askConfirm } from './confirm.ts';
import { bindBars, frameArt, frameClose, frameTitle, ringImg, scrollPart, setFramed, syncBars, wellButton } from './frame.ts';
import { artImg, at, cap, FRAME_K, coins, CON_COLOR, esc, frameImg, linkAttr, plural, QC } from './kit.ts';
import { chainOf, linesHTML, planLines } from './quest-lines.ts';
import { whereOf, type Where } from './quest-where.ts';
import type { App } from './types.ts';
import { hookTips } from './windows.ts';
import { onLifeEnd } from './life.ts';

/*
 * The quest log (L), on the client's quest log frame at FRAME_K screen pixels per pixel (the game's own size): the hero's log
 * (sim/zone/log.ts, up to CONFIG.zone.quest.logMax quests, « n/20 » in the corner) listed under the zone where each quest's next step is worked
 * (ui/quest-where.ts, issue #339 step 4: the zone the hero is in first, then the others by name, a header each, the quests in the order taken;
 * a step the dump gives no place for is under the zone that lists the quest and tagged « Lieu inconnu »), then the picked one's text: what it asks
 * in its own words (Classic's Objectives) and how far along it is, its description (Classic's Details), how it plays, and its reward
 * (rewardsHTML, shared with the giver's frames: ui/giver.ts). The game's controls: the book in its ring, the list on the black, the
 * text clipped to the light part of the parchment, each with the game's scroll bar in its well, the rows lit by the game's highlight
 * in their color, and the red buttons in the bottom wells: « Abandonner » (the client asks to confirm: its popup; the quest leaves the
 * log and is not offered again by itself: sim skipQuest), « Partager » greyed or « Chercher un groupe » on a group quest, « Fermer ».
 * Under the zones, in their own sections: those put off that still can't be taken (« En attente »), those handed in (« Terminées »),
 * those the player passed (« Passées ») and the grey ones no giver offers by itself (« Trop faciles »), the last two with « Reprendre »
 * in the first well (sim takeQuestBack: the next giver offers it). A group quest (Classic's « (Groupe) », QuestDef.group) is tagged so,
 * and the middle well calls a group in for it (sim/quest-group.ts, issue #41: the client's « Partager », a departure: Classic's Share Quest).
 */

const Z = CONFIG.zone;
const O = Z.objectives;

/**
 * `doing`: the quest the objective step works; `open`: in the log, to be worked; `ready`: met, to hand in; `done`: handed in, `failed`: given up
 * (it comes back with a level); `waiting`: put off; `passed`: passed by the player; `easy`: grey, not offered by itself; `ahead`: a group quest
 * « Chercher un groupe » called a group for, its giver placed on the road (sim/quest-group.ts placeGiver), not in the log yet.
 */
export type QuestState = 'doing' | 'open' | 'ready' | 'done' | 'failed' | 'waiting' | 'passed' | 'easy' | 'ahead';

/**
 * A quest of the window's lists: one of the log (its plan, how far along it is), or one of a zone's list seen by its def alone (done, given
 * up, put off, passed, grey: its objective is rolled when it is taken).
 */
export interface Row {
  /** The row's key in the list (`data-qsel`). */
  key: string;
  plan: QuestPlan | null;
  def: QuestDef | null;
  name: string;
  level: number;
  state: QuestState;
  /** Set for a quest of the log. */
  task: ZoneTask | null;
  /** The zone the quest belongs to. */
  zone: ZoneDef;
  /** The quest's dump entry, −1 for one made by hand. */
  entry: number;
  /** Why it waits (state 'waiting': quest-items.ts takeBlock). */
  why?: string;
  /** Where its next step is worked (a quest of the log: ui/quest-where.ts); the list files it under that zone. */
  where?: Where;
}

/** What the list shows: a block a zone (the hero's first), then the sections. */
export interface Listing {
  zones: { zone: ZoneDef; rows: Row[] }[];
  waiting: Row[];
  done: Row[];
  passed: Row[];
  easy: Row[];
}

/** What the window lists (exported for its unit test). */
export function questListing(g: Game): Listing {
  const z = g.zone;
  const zd = g.zoneDef();
  const L = g.player.level;
  const here = (zone: ZoneDef) => zone.id === zd.id;
  const row = (key: string, def: QuestDef, zone: ZoneDef, state: QuestState, extra: Partial<Row> = {}): Row => ({
    key, plan: null, def, name: def.name, level: def.level ?? zoneLevel(L, zone), state, task: null, zone, entry: questEntry(def), ...extra,
  });
  const blocks = new Map<string, { zone: ZoneDef; rows: Row[] }>([[zd.id, { zone: zd, rows: [] }]]);
  z.log.forEach((t, i) => {
    const zone = zoneById(g.content, t.zone) ?? zd;
    const p = t.plan;
    const state: QuestState = t.done ? 'ready' : z.task === t ? 'doing' : 'open';
    const where = whereOf(g, t);
    const r: Row = { key: `l${i}`, plan: p, def: questDef(zone, p) ?? p.def, name: p.name, level: p.level ?? p.def.level ?? zoneLevel(L, zone), state, task: t, zone, entry: p.quest, where };
    const at = zoneById(g.content, where.zone) ?? zone;
    if (!blocks.has(at.id)) blocks.set(at.id, { zone: at, rows: [] });
    blocks.get(at.id)!.rows.push(r);
  });
  const logged = new Set(z.log.map((t) => t.plan.quest));
  const mine = questsFor(g, zd);
  // The zone's quests handed in, and those given up (not in the log, not passed): in the zone's order.
  const done: Row[] = [];
  mine.forEach((def, k) => {
    if (logged.has(questEntry(def))) return;
    if (questDone(g, def)) done.push(row(`z${k}`, def, zd, 'done'));
    else if (questGivenUp(g, def) && g.player.questChoice[questEntry(def)] !== 'skip') blocks.get(zd.id)!.rows.push(row(`z${k}`, def, zd, 'failed'));
  });
  // A group quest a group was called in for, its giver on the road ahead: it is in the log once offered, and listed as « À venir » till then.
  for (const n of z.track.slice(z.outing)) {
    const p = n.plan;
    if (n.kind === 'quest' && !n.done && !n.failed && p && p.quest >= 0 && !logged.has(p.quest) && groupedFor(g, p.quest)) blocks.get(zd.id)!.rows.push(row(`a${p.quest}`, p.def, zd, 'ahead', { name: p.name, level: p.level ?? p.def.level ?? zoneLevel(L, zd) }));
  }
  const waiting = questsWaiting(g)
    .filter(({ def }) => !logged.has(questEntry(def)) && !done.some((r) => r.def === def))
    .map(({ def, why }) => row(`w${zd.quests.indexOf(def)}`, def, zd, 'waiting', { why }));
  const waits = new Set(waiting.map((r) => r.def));
  for (const b of blocks.values()) b.rows = b.rows.filter((r) => !waits.has(r.def!));
  const passed = questsPassed(g).filter(({ def }) => !logged.has(questEntry(def))).map(({ def, zone }) => row(`p${questEntry(def)}`, def, zone, 'passed'));
  const easy = questsEasy(g).map((def) => row(`e${questEntry(def)}`, def, zd, 'easy'));
  return { zones: [...blocks.values()].sort((a, b) => Number(here(b.zone)) - Number(here(a.zone)) || (here(a.zone) ? 0 : a.zone.name.localeCompare(b.zone.name))), waiting, done, passed, easy };
}

/** Every row of the listing, in the order it is drawn. */
const flat = (l: Listing): Row[] => [...l.zones.flatMap((b) => b.rows), ...l.waiting, ...l.done, ...l.passed, ...l.easy];

/** A waiting quest's tag in the list: « Groupe » for a group quest too strong alone, else the reason in a word. */
function waitTag(g: Game, r: Row): string {
  if (r.def && r.why === skullBlock(g, r.def)) return r.def.group ? tr('Groupe') : tr('Trop fort');
  return r.why?.startsWith(tr('Ton sac')) ? tr('Sac plein') : tr('Or');
}

/** The quest picked in the list, else the one in hand, else the first one handed in the log, else the first of the log. */
function picked(app: App, list: Row[]): Row | null {
  const sel = app.ui.questSel;
  return (
    (sel && list.find((r) => (r.plan ?? r.def) === sel)) ||
    list.find((r) => r.state === 'doing') ||
    list.find((r) => r.state === 'ready') ||
    list.find((r) => r.task) ||
    null
  );
}

/** A number the French way (2,4), and a fraction as a percentage (4,3 %). */
const num = (x: number) => String(Math.round(x * 100) / 100).replace('.', decimal());
const pct = (x: number) => `${num(Math.round(x * 1000) / 10)}${percent()}`;

/* ---------- the list ---------- */

/** A header's − / + button: the game's. */
const fold = (folded: boolean): string => artImg(art(folded ? 'plusButton' : 'minusButton'), 'qpmi');

/** The zones the player folded in the list (a zone's header), by id. */
const folded = new Set<string>();

function listHTML(app: App, ls: Listing, sel: Row | null): string {
  const g = app.game;
  const zd = g.zoneDef();
  const [did, all] = zoneProgress(g, zd);
  const row = (r: Row): string => {
    const on = r === sel;
    const def = r.plan?.def ?? r.def;
    const c = def ? chainOf(g, def) : null;
    // Met: « À rendre »; the one worked: « En cours »; else a group quest says so (Classic's « (Groupe) »), a part of a chain where it stands (3/13).
    const tag =
      r.state === 'waiting' ? waitTag(g, r)
      : r.state === 'ready' ? tr('À rendre')
      : r.state === 'doing' ? tr('En cours')
      : r.state === 'failed' ? tr('Échec')
      : r.where?.unknown ? tr('Lieu inconnu')
      : r.state === 'passed' ? (r.zone.id === zd.id ? '' : r.zone.name)
      : def?.group && r.state !== 'done' ? tr('Groupe')
      : c ? tr`étape ${c.step}/${c.of}` : '';
    const color = CON_COLOR[conOf(g.player.level, r.level)];
    const title = tr`Niveau ${r.level}${c && !['waiting', 'ready', 'doing', 'failed', 'passed'].includes(r.state) ? tr` · étape ${c.step} sur ${c.of} de la chaîne « ${c.first} »` : ''}${r.state === 'waiting' ? tr` · en attente : ${r.why}` : r.state === 'failed' ? tr(' · abandonnée après ') + Z.quest.maxTries + tr(' morts') : ''}`;
    // The game lights the picked row (and the one under the mouse) with its highlight, tinted in the quest's color.
    return (
      `<button class="qr${on ? ' on' : ''}${r.state === 'done' ? ' qdone' : ''}" data-qsel="${r.key}" style="--c:${color}" title="${esc(title)}"${on ? ' aria-current="true"' : ''}>` +
      `<img class="qhl" src="${artTinted('questHighlight', color)}" alt=""><span class="qn">${esc(r.name)}</span>${tag ? `<span class="qtag">(${esc(tag)})</span>` : ''}</button>`
    );
  };
  const section = (cls: string, label: string, rows: Row[]): string =>
    rows.length ? `<div class="qh ${cls}">${fold(false)}<span class="qn">${label} (${rows.length})</span></div>${rows.map(row).join('')}` : '';
  const zones = ls.zones.map(({ zone, rows }) => {
    const shut = folded.has(zone.id);
    const here = zone.id === zd.id;
    const head = `<button class="qh" data-qfold="${esc(zone.id)}" aria-expanded="${!shut}" title="${tr`Zone de niveau ${zone.minLevel} à ${zone.maxLevel}${here ? tr` · ${did} quêtes faites sur ${all}` : ''}`}">${fold(shut)}<span class="qn">${esc(zone.name)}</span>${here ? `<span class="qtag">${tr`${did}/${all} faites`}</span>` : ''}</button>`;
    if (shut) return head;
    return head + (rows.length ? rows.map(row).join('') : `<div class="qnone">${here ? (ls.waiting.length ? tr('Aucune quête dans ton journal : voir « En attente », plus bas.') : tr('Aucune quête dans ton journal.')) : ''}</div>`);
  });
  return zones.join('') + section('qwaithead', tr('En attente'), ls.waiting) + section('qdonehead', tr('Terminées'), ls.done) + section('qpasshead', tr('Passées'), ls.passed) + section('qeasyhead', tr('Trop faciles'), ls.easy);
}

/* ---------- the picked quest's text ---------- */

/** How each kind of goal plays, as its description (with the game's numbers). */
const HOW: Record<QuestGoalKind, (p: QuestPlan, i: number) => string> = {
  kill: () => tr('Les monstres à abattre se présentent un par un (ou par groupe, selon ton rôle) : chaque mort compte, même celle d’un monstre croisé en chemin.'),
  loot: () => tr('L’objet tombe de ces monstres, à leur chance dans le jeu : il ne tombe que tant que tu as la quête. Il va dans ton sac.'),
  gather: () => tr`Rien à combattre, il n’y a qu’à ouvrir ces objets, un à la fois… mais gare à une embuscade (${pct(O.gather.ambush)} de risque). L’objet va dans ton sac.`,
  use: () => tr('Il n’y a qu’à utiliser ce qu’elle demande, un à la fois.'),
  bring: () => tr('L’objet est dans ton sac dès que tu prends la quête (ou le marchand le vend, à son prix) : il n’y a qu’à le porter.'),
  explore: () => tr('Il faut marcher jusqu’au lieu demandé : la quête avance quand on y arrive.'),
  escort: (p, i) => tr`${cap(p.names[i])} fait la route avec toi : il faudra repousser ${O.escort.ambushes} embuscades en chemin.`,
  standing: () => tr('Elle ne s’ouvre que lorsque ta réputation est assez haute : elle est rendue aussitôt.'),
};


function stateLine(g: Game, r: Row): string {
  const away = r.where ? !r.where.here : r.zone.id !== g.zoneDef().id;
  const at = r.where?.name ?? r.zone.name;
  const unknown = r.where?.unknown ? tr(' Le jeu ne donne pas de lieu pour cette étape : elle se joue là où tu es, dans la zone qui la compte.') : '';
  switch (r.state) {
    case 'doing': return tr`En cours${r.task!.tries ? tr` · échecs : ${r.task!.tries}/${Z.quest.maxTries}` : ''}.`;
    case 'open': return (away ? tr`Dans ton journal : sa prochaine étape se fait dans ${at}, où le groupe ira quand le travail d’ici sera fini.` : tr('Dans ton journal : elle se fait à l’un des prochains objectifs, les quêtes les plus faciles d’abord.')) + unknown;
    case 'ready': return tr`Objectif atteint : à rendre à ${r.plan!.ender}${away ? tr`, dans ${at}` : ''}.${unknown}`;
    case 'done': return tr('Terminée : récompense reçue.');
    case 'failed': return tr`Abandonnée après ${Z.quest.maxTries} morts. Elle reviendra quand tu auras gagné un niveau.`;
    case 'waiting': return tr`En attente : ${r.why ?? ''}`;
    case 'passed': return tr`Passée : elle ne te sera plus proposée. « Reprendre » la fait proposer par le prochain donneur de quêtes${away ? tr` de ${r.zone.name}` : ''}.`;
    case 'ahead': return tr('Ton groupe est là : son donneur de quête est sur la route, quelques étapes plus loin.');
    case 'easy': return tr('Trop facile : elle est grise, tes donneurs ne te la proposent pas d’eux-mêmes. « Reprendre » la fait proposer par le prochain donneur de quêtes.');
  }
}

/** A reward item: its icon in its slot (at a whole multiple of its pixels), its name in its quality's color, its tooltip. */
function rewardItem(it: Item, pick = false): string {
  const n = itemIconSide(it);
  const side = n * Math.max(1, Math.floor(32 / n));
  // The client's highlight over the hero's pick, added over the row: its icon's box on the icon, its name's box on the
  // name frame (the same picture twice, each part fitted: main.css .qpki, .qpkn).
  const tip = it.id ? ` data-tip="1" data-pid="${esc(it.id)}"` : '';
  const bg = pick ? ` style="background-image:url(${art('questPick').url})"` : '';
  return (
    `<div class="qitem${pick ? ' pick' : ''}"${tip}>` +
    (pick ? `<i class="qpk qpki"${bg}></i><i class="qpk qpkn"${bg}></i>` : '') +
    `<span class="qic"><img src="${itemIcon(it)}" alt="" width="${side}" height="${side}"></span>` +
    `<span class="qin"${linkAttr(it)} style="color:${QC[it.quality]}">${esc(it.name)}${pick ? '<span class="qpt">' + tr('ton choix') + '</span>' : ''}</span></div>`
  );
}

/** A food or drink reward: the bag's icon, « 5 × Pain de maïs ». */
const supplyRow = (kind: string, n: number, name: string, attrs: string): string =>
  `<div class="qitem"><span class="qic">${im(kind, 24)}</span><span class="qin qsup"${attrs}>${n} × ${esc(name)}</span></div>`;

/**
 * The rewards, as the game lists them, the quest's objective won `at` steps from the inn: the money on the « Tu
 * recevras » line, the items given, « Choisis ta récompense : » and every choice (the hero's pick lit: sim questPick),
 * the food and drink; then the XP and the reputation. Shared by the quest log and the giver's frames.
 */
export function rewardsHTML(g: Game, plan: QuestPlan, at: number): string {
  const xp = questXp(g, plan, at);
  // What the quest gives each faction it rewards, won on its objective's step.
  const reps = questReps(g, plan, at);
  const R = plan.reward;
  const given = (R.items ?? []).flatMap((id) => instantiate(g.content, id) ?? []);
  const choices = (R.choices ?? []).flatMap((id) => instantiate(g.content, id) ?? []);
  const pick = choices.length ? questPick(g, R.choices!) : null;
  const supplies = rewardSupplies(g, R);
  return (
    `<div class="qhd">${tr`Récompenses`}</div>` +
    `<p>${tr`Tu recevras : ${coins(questGold(g, plan))}`}</p>` +
    given.map((it) => rewardItem(it)).join('') +
    (choices.length ? `<p class="qch">${tr`Choisis ta récompense :`}</p>${choices.map((it) => rewardItem(it, it.id === pick?.id)).join('')}` : '') +
    supplies.map((s) => supplyRow(s.kind, s.n, s.tier.name, linkAttr(tierItem(g.content, s.tier)))).join('') +
    // At the level cap the quest pays its money and no XP (as in the genre, where it turns into more money): its
    // reputation shows in its place.
    (g.player.level >= CONFIG.levels.max ? (reps.length ? '' : `<p>${tr`Expérience : (niveau maximum : plus d’XP)`}</p>`) : `<p>${tr`Expérience : ${thousands(xp)} XP.`}</p>`) +
    reps.map(({ faction, points }) => `<p>${tr`Réputation : +${thousands(points)} auprès ${esc(ofName(faction.name))}.`}</p>`).join('')
  );
}

/** A quest's own text (Classic's, raw), filled in for the hero (sim questText), a paragraph per line. */
export function textHTML(g: Game, raw: string | undefined, cls = ''): string {
  if (!raw) return '';
  return questText(g, raw)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `<p${cls ? ` class="${cls}"` : ''}>${esc(s)}</p>`)
    .join('');
}

/** « Suite de « X » · étape 3 sur 13 » under the title of a part of a chain; '' for a quest on its own. */
function chainLine(g: Game, def: QuestDef | null): string {
  const c = def ? chainOf(g, def) : null;
  if (!c) return '';
  return `<p class="qchain">${tr`${c.step > 1 ? tr`Suite de « ${esc(c.first)} »` : tr`Début de la chaîne « ${esc(c.first)} »`} · étape ${c.step} sur ${c.of}`}</p>`;
}

/**
 * Under a group quest's title: « Quête de groupe », and while it isn't done who « Chercher un groupe » would call in (sim quest-group.ts),
 * or why it can't now; '' for another quest.
 */
function groupLine(g: Game, def: QuestDef | null, state: QuestState): string {
  if (!def?.group) return '';
  if (state === 'done' || state === 'failed') return `<p class="qgrp">${tr`Quête de groupe`}</p>`;
  const entry = questEntry(def);
  const why = seekBlock(g, entry);
  const { members, contacts } = seekCandidates(g, entry);
  const who = [members.length ? plural(members.length, tr('membre')) + tr(' de ta guilde en ligne') : '', contacts.length ? plural(contacts.length, 'contact') + tr(' à ton niveau') : ''].filter(Boolean).join(tr(' et '));
  const call = why ? why : tr`« Chercher un groupe » appelle ${who} (jusqu’à ${CONFIG.zone.party.max} dans le groupe) : ils font cette quête avec toi, puis le groupe se sépare.`;
  return `<p class="qgrp">${tr`Quête de groupe`}</p><p class="qseek">${esc(call)}</p>`;
}

function detailHTML(g: Game, r: Row | null): string {
  const zd = g.zoneDef();
  if (!r) {
    // Each quest is done once: a zone whose quests are all done has no more givers; the rest wait for the hero's level.
    const over = !questsLeft(g, zd).length;
    const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
    const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
    const asks = wait ? tr`le niveau ${wait}` : rep ? esc(rep) : '';
    return (
      `<div class="qt">${esc(zd.name)}</div><p>${over ? tr`Tu as fait toutes les quêtes ${esc(ofName(zd.name))} : plus aucun donneur de quête ici.` : asks ? tr`Les prochaines quêtes ${esc(ofName(zd.name))} demandent ${asks} : d’ici là, plus de donneur de quête.` : tr('Ton journal est vide : les donneurs de quête de la zone t’en proposeront.')}</p>` +
      `<div class="qhd">${tr`Le journal`}</div><p>${tr`Il garde jusqu’à ${Z.quest.logMax} quêtes, de toutes les zones : celles de la zone où tu es se font d’abord, la plus facile en premier, et chaque monstre tué compte pour toutes celles qui le demandent.`} ` +
      `${tr`Chaque quête ne se fait qu’une fois${over ? tr(' : d’autres zones en ont encore (la carte du monde, M).') : '.'}`}</p>`
    );
  }
  // One of a zone's list (handed in, given up, put off, passed, grey): its own words and its state (its objective is rolled when it is taken).
  if (!r.plan) {
    const text = r.def?.text;
    return (
      `<div class="qt">${esc(r.name)}</div>` +
      groupLine(g, r.def, r.state) +
      chainLine(g, r.def) +
      textHTML(g, text?.objectives) +
      (text?.details ? `<div class="qhd">${tr`Description`}</div>${textHTML(g, text.details)}` : '') +
      `<p class="qst ${r.state}">${esc(stateLine(g, r))}</p>`
    );
  }
  const p = r.plan;
  const lines = linesHTML(planLines(g, p, r.task, r.state === 'ready'));
  // The quest's own words (Classic's Objectives and Details), in the game's order: what it asks, the goals counted, the
  // description; then how it plays here, dimmed.
  const text = r.def?.text;
  return (
    `<div class="qt">${esc(p.name)}</div>` +
    groupLine(g, r.def ?? p.def, r.state) +
    chainLine(g, r.def ?? p.def) +
    textHTML(g, text?.objectives) +
    `<p>${esc(cap(objectiveText(p)))}.</p>${lines}` +
    `<div class="qhd">${tr`Description`}</div>` +
    textHTML(g, text?.details) +
    `<p class="qhow"><b>${tr`Comment ça se joue :`}</b> ${esc(p.goals.length ? [...new Set(p.goals.map((x, i) => HOW[x.kind](p, i)))].join(' ') : tr`Il n’y a rien à faire qu’aller voir ${p.ender} : il vient à ta rencontre sur la route.`)} ` +
    `${tr`On mange à fond avant de s’y mettre (avec tes provisions), et on recommence après une mort. À la ${nth(Z.quest.maxTries)} mort, la quête est abandonnée.`}</p>` +
    `<p class="qst ${r.state}">${esc(stateLine(g, r))}</p>` +
    rewardsHTML(g, p, g.zone.outing + 1)
  );
}

/* ---------- the window ---------- */

/**
 * The bottom wells' buttons, as the game has them: « Abandonner » (a quest of the log: the client's popup asks first), or « Reprendre » on a quest
 * passed or grey; « Partager » (greyed) or, on a group quest still to do, « Chercher un groupe » (greyed with its reason when it can't: sim
 * quest-group.ts seekBlock); « Fermer ».
 */
function wells(g: Game, A: Art['areas'], sel: Row | null): string {
  const def = sel?.plan?.def ?? sel?.def;
  const seek = def?.group && sel && (sel.state === 'doing' || sel.state === 'open' || sel.state === 'waiting' || sel.state === 'ahead') ? questEntry(def) : null;
  const first = !sel || !sel.task && sel.state !== 'passed' && sel.state !== 'easy'
    ? wellButton(A.button1, tr('Abandonner'), '', tr('Cette quête n’est pas dans ton journal.'))
    : sel.state === 'passed' || sel.state === 'easy'
      ? wellButton(A.button1, tr('Reprendre'), `data-qtake="${sel.entry}"`, '', tr('Le prochain donneur de quêtes te la propose de nouveau.'))
      : sel.entry < 1
        ? wellButton(A.button1, tr('Abandonner'), '', tr('Cette quête n’est pas celle d’un donneur du monde : elle ne s’abandonne pas.'))
        : wellButton(A.button1, tr('Abandonner'), `data-qdrop="${sel.entry}"`, '', tr('La quête quitte ton journal et ne te sera plus proposée, jusqu’à ce que tu la reprennes (« Passées »).'));
  return (
    first +
    (seek != null
      ? wellButton(A.button2, tr('Chercher un groupe'), `data-qseek="${seek}"`, seekBlock(g, seek) ?? '', tr('Appelle des membres de ta guilde en ligne, puis tes contacts, pour cette quête.'))
      : wellButton(A.button2, tr('Partager'), '', tr('Tes partenaires font déjà la quête avec toi.'))) +
    wellButton(A.button3, tr('Fermer'), 'data-close="wQuest"')
  );
}

/** The client's list shows six rows of 16 px: the frame's black is 94 px tall, 2 short of them, so the last row would be cut. */
const listRect = (r: Rect): Rect => [r[0], r[1], r[2], Math.max(r[3], 96 / FRAME_K)];

function framedHTML(app: App, f: Art, list: string, detail: string, count: string, sel: Row | null): string {
  const A = f.areas;
  const tab = art('questTab');
  return (
    ringImg(art('questBook').url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, tr('Journal de quêtes')) +
    frameClose('wQuest', A.close) +
    `<img class="qtabi" src="${tab.url}" alt="" style="${at([A.tab[0], A.tab[1], tab.width, tab.height])}">` +
    `<button class="qtab" data-qfoldall aria-label="${tr`Tout replier ou déplier`}" style="${at(A.tab)}">${tr`${fold(app.ui.questFold)}Tout`}</button>` +
    `<div class="qcount" style="${at(A.count)}">${count}</div>` +
    scrollPart('qlist', listRect(A.list), A.listBar, list) +
    scrollPart('qdet', A.detail, A.detailBar, detail) +
    wells(app.game, A, sel)
  );
}

/** The quest shown on the parchment last time: its text keeps its scroll while it stays the same, and the list scrolls to a new one. */
let shown: QuestPlan | QuestDef | null = null;
/** What the window holds: a change of something it doesn't show leaves it alone (a dragged knob, a hovered row). */
let current = '';

/** Renders the quest log into its window. */
export function renderQuestLog(app: App, el: HTMLElement): void {
  const g = app.game;
  const ls = questListing(g);
  const list = flat(ls);
  const sel = picked(app, list);
  const n = g.zone.log.length;
  const count = `<span title="${tr`Quêtes dans ton journal (au plus ${Z.quest.logMax}), de toutes les zones. Faites cette session : ${g.zone.quests}`}">${tr`Quêtes : ${n}/${Z.quest.logMax}`}</span>`;
  const lh = listHTML(app, ls, sel);
  const dh = detailHTML(g, sel);
  const f = frameArt('questLog');
  const html = framedHTML(app, f, lh, dh, count, sel);
  if (html === current && el.firstChild) {
    // Reopened: its scroll bars may have missed a scroll while it was hidden.
    syncBars(el);
    return;
  }
  current = html;
  const was = [...el.querySelectorAll('.qscroll')].map((s) => s.scrollTop);
  const key = sel ? (sel.plan ?? sel.def) : null;
  const fresh = key !== shown;
  const keep = [was[0] ?? 0, fresh ? 0 : (was[1] ?? 0)];
  setFramed(el, f, 'qframed');
  el.innerHTML = html;
  // The rewards' tooltips (renderWin returns before its own hookTips for this window).
  hookTips(app, el);
  el.querySelectorAll('.qscroll').forEach((s, i) => (s.scrollTop = keep[i] ?? 0));
  // A quest newly picked (the window opened, the next one in hand) is scrolled into the list's view.
  const box = el.querySelector<HTMLElement>('.qscroll.qlist');
  const row = box?.querySelector<HTMLElement>('.qr.on');
  if (fresh && box && row && (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)) {
    box.scrollTop = row.offsetTop - Math.max(0, box.clientHeight - row.offsetHeight * 2);
  }
  shown = key;
  bindBars(el);
  syncBars(el);
  el.querySelectorAll<HTMLElement>('[data-qsel]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = list.find((x) => x.key === b.dataset.qsel);
      app.ui.questSel = r ? (r.plan ?? r.def) : null;
      renderQuestLog(app, el);
    }),
  );
  el.querySelectorAll<HTMLElement>('[data-qseek]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true') return;
      app.send({ type: 'seekGroup', quest: Number(b.dataset.qseek) });
      renderQuestLog(app, el);
    }),
  );
  // « Abandonner » asks first, as the client's popup does; « Reprendre » is at once.
  el.querySelectorAll<HTMLElement>('[data-qdrop]').forEach((b) =>
    b.addEventListener('click', () => {
      const entry = Number(b.dataset.qdrop);
      const r = list.find((x) => x.entry === entry && x.task);
      if (r) askConfirm(tr`Abandonner la quête « ${esc(r.name)} » ?`, () => app.send({ type: 'skipQuest', quest: entry }));
    }),
  );
  el.querySelectorAll<HTMLElement>('[data-qtake]').forEach((b) =>
    b.addEventListener('click', () => {
      app.send({ type: 'takeQuestBack', quest: Number(b.dataset.qtake) });
      renderQuestLog(app, el);
    }),
  );
  el.querySelectorAll<HTMLElement>('[data-qfold]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.qfold!;
      if (!folded.delete(id)) folded.add(id);
      renderQuestLog(app, el);
    }),
  );
  // « Tout »: every zone's header folded, or unfolded.
  el.querySelectorAll('[data-qfoldall]').forEach((b) =>
    b.addEventListener('click', () => {
      app.ui.questFold = !app.ui.questFold;
      for (const { zone } of ls.zones) if (app.ui.questFold) folded.add(zone.id);
      if (!app.ui.questFold) folded.clear();
      renderQuestLog(app, el);
    }),
  );
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = null;
  current = '';
  folded.clear();
});
