import { art, artTinted, im, itemIcon, itemIconSide, type Art } from '../assets/index.ts';
import type { QuestDef, QuestGoalKind } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { Game } from '../sim/game.ts';
import { conOf, zoneLevel } from '../sim/levels.ts';
import { instantiate } from '../sim/loot-table.ts';
import { questText } from '../sim/quest-text.ts';
import { tierItem } from '../sim/road.ts';
import { questDone, questEntry, questGivenUp } from '../sim/quests.ts';
import { questsWaiting, seekBlock, seekCandidates } from '../sim/quest-group.ts';
import { ofName, questReps } from '../sim/reputation.ts';
import { thousands } from '../sim/text.ts';
import type { Item } from '../sim/types.ts';
import {
  objectiveText, questDef, questGold, skullBlock, questPick, questsFor, questsLeft, questsOpen, questsWaitFor, questsWaitRep, questXp, rewardSupplies, stepSeen, zoneProgress, type QuestPlan, type ZoneTask,
} from '../sim/zone.ts';
import { bindBars, frameArt, frameClose, frameTitle, ringImg, scrollPart, setFramed, syncBars, wellButton } from './frame.ts';
import { artImg, at, cap, coins, CON_COLOR, esc, frameImg, linkAttr, objOf, plural, QC } from './kit.ts';
import { chainOf, linesHTML, planLines } from './quest-lines.ts';
import type { App } from './types.ts';
import { hookTips } from './windows.ts';
import { onLifeEnd } from './life.ts';

/*
 * The quest log (L), on the client's quest log frame at FRAME_K screen pixels per pixel (the game's own size): this
 * outing's quests listed under their zone, then the picked one's text: what it asks in its own words (Classic's
 * Objectives) and how far along it is, its description (Classic's Details), how it plays, and its reward (rewardsHTML,
 * shared with the giver's frames: ui/giver.ts). The game's controls: the book in its ring, the list on the black, the
 * text clipped to the light part of the parchment, each with the game's scroll bar in its well, the rows lit by the
 * game's highlight in their color, and the red buttons in the bottom wells (Abandonner greyed, Partager greyed or « Chercher un groupe »
 * on a group quest, Fermer). The quests put off that still can't be taken are listed under « En attente », with their reason; a group
 * quest (Classic's « (Groupe) », QuestDef.group) is tagged so, and the middle well calls a group in for it (sim/quest-group.ts, issue #41:
 * the client's « Partager », a departure: Classic's Share Quest).
 */

const Z = CONFIG.zone;
const O = Z.objectives;

type QuestState = 'ahead' | 'here' | 'doing' | 'done' | 'failed' | 'waiting';

/**
 * A quest of the log: one of this outing (its giver's step `i` on the track, its plan, how far along it is), or one of
 * the zone done or given up on an earlier outing (`i` −1, its def alone: its objective was rolled then and isn't kept).
 */
interface Row {
  /** The row's key in the list (`data-qsel`): `t<step>` for the outing's, `z<index>` for the zone's. */
  key: string;
  i: number;
  plan: QuestPlan | null;
  def: QuestDef | null;
  name: string;
  level: number;
  state: QuestState;
  /** Set while it is the quest in hand. */
  task: ZoneTask | null;
  /** Its index in the zone's list (the list's order), Infinity for a plan that isn't the zone's. */
  order: number;
  /** Why it waits (state 'waiting': quest-items.ts takeBlock). */
  why?: string;
}

/** The zone's quests the hero met, in the zone's order: those done or given up before, then this outing's where they fall. */
function rows(g: Game): Row[] {
  const z = g.zone;
  const zd = g.zoneDef();
  const outing = z.track.flatMap((n, i): Row[] => {
    const plan = n.plan;
    if (n.kind !== 'quest' || !plan) return [];
    const goal = z.track[i + 1];
    const task = z.task?.plan === plan ? z.task : null;
    const state: QuestState = goal?.failed ? 'failed' : goal?.done ? 'done' : task ? 'doing' : i > z.outing ? 'ahead' : 'here';
    // A giver beyond the bar's horizon is not known yet (the outing bar's fog): its quest isn't listed.
    if (state === 'ahead' && !stepSeen(z, i)) return [];
    const ix = plan.quest >= 0 ? zd.quests.findIndex((q) => questEntry(q) === plan.quest) : -1;
    const order = ix >= 0 ? ix : Infinity;
    return [{ key: `t${i}`, i, plan, def: questDef(zd, plan), name: plan.name, level: plan.level ?? zoneLevel(g.player.level, zd), state, task, order }];
  });
  const met = new Set(outing.map((r) => r.order));
  // The hero's own quests of the zone that are done or given up (sim/quests.ts questsFor), in the zone's order.
  const mine = new Set(questsFor(g, zd));
  const before = zd.quests.flatMap((def, k): Row[] =>
    met.has(k) || !mine.has(def) || !(questDone(g, def) || questGivenUp(g, def))
      ? []
      : [{ key: `z${k}`, i: -1, plan: null, def, name: def.name, level: def.level ?? zoneLevel(g.player.level, zd), state: questDone(g, def) ? 'done' : 'failed', task: null, order: k }],
  );
  // Those put off that still can't be taken (sim quest-group.ts questsWaiting): their own section, in the order they were put off.
  const waiting = questsWaiting(g).map(({ def, why }): Row => {
    const k = zd.quests.indexOf(def);
    return { key: `w${k}`, i: -1, plan: null, def, name: def.name, level: def.level ?? zoneLevel(g.player.level, zd), state: 'waiting', task: null, order: k, why };
  });
  const waits = new Set(waiting.map((r) => r.order));
  return [...before.filter((r) => !waits.has(r.order)), ...outing.filter((r) => !waits.has(r.order)), ...waiting].sort((a, b) => a.order - b.order || a.i - b.i);
}

/** A waiting quest's tag in the list: « Groupe » for a group quest too strong alone, else the reason in a word. */
function waitTag(g: Game, r: Row): string {
  if (r.def && r.why === skullBlock(g, r.def)) return r.def.group ? 'Groupe' : 'Trop fort';
  return r.why?.startsWith('Ton sac') ? 'Sac plein' : 'Or';
}

/** The quest picked in the list, else the one in hand, else the next one, else the outing's last one. */
function picked(app: App, list: Row[]): Row | null {
  const sel = app.ui.questSel;
  return (
    (sel && list.find((r) => (r.plan ?? r.def) === sel)) ||
    list.find((r) => r.state === 'doing') ||
    list.find((r) => r.plan && (r.state === 'here' || r.state === 'ahead')) ||
    list.findLast((r) => r.plan) ||
    null
  );
}

/** A number the French way (2,4), and a fraction as a percentage (4,3 %). */
const num = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
const pct = (x: number) => `${num(Math.round(x * 1000) / 10)} %`;

/* ---------- the list ---------- */

/** After the quest's name, as in the game: its state, else « Élite ». */
const TAG: Record<QuestState, string> = { ahead: 'À venir', here: 'À venir', doing: '', done: 'Terminée', failed: 'Échec', waiting: '' };

/** A header's − / + button: the game's. */
const fold = (folded: boolean): string => artImg(art(folded ? 'plusButton' : 'minusButton'), 'qpmi');

function listHTML(app: App, list: Row[], sel: Row | null): string {
  const g = app.game;
  const zd = g.zoneDef();
  const folded = app.ui.questFold;
  const head = `<button class="qh" data-qfold aria-expanded="${!folded}" title="Zone de niveau ${zd.minLevel} à ${zd.maxLevel}">${fold(folded)}<span class="qn">${esc(zd.name)}</span></button>`;
  if (folded) return head;
  if (!list.length) return `${head}<div class="qnone">Pas de quête sur cette sortie.</div>`;
  // The ones finished get their own section under those in progress, greyed; those waiting theirs, between the two.
  const active = list.filter((r) => r.state !== 'done' && r.state !== 'waiting');
  const waiting = list.filter((r) => r.state === 'waiting');
  const finished = list.filter((r) => r.state === 'done');
  const row = (r: Row): string => {
    const on = r === sel;
    const def = r.plan?.def ?? r.def;
    const c = def ? chainOf(g, def) : null;
    // A part of a chain under way or done says where it stands (3/13); the others, their state (the pane has its chain).
    // A group quest says so (Classic's « (Groupe) ») until it is done or given up.
    const tag =
      r.state === 'waiting' ? waitTag(g, r)
      : def?.group && r.state !== 'done' && r.state !== 'failed' ? 'Groupe'
      : r.state === 'done' || r.state === 'doing' ? (c ? `${c.step}/${c.of}` : '') : TAG[r.state];
    const color = CON_COLOR[conOf(g.player.level, r.level)];
    const title = r.plan ? `${objOf(r.plan).n} · niveau ${r.level}` : r.state === 'waiting' ? `Niveau ${r.level} · en attente : ${r.why}` : `Niveau ${r.level} · ${r.state === 'done' ? 'faite' : 'abandonnée'} lors d’une sortie précédente`;
    // The game lights the picked row (and the one under the mouse) with its highlight, tinted in the quest's color.
    return (
      `<button class="qr${on ? ' on' : ''}${r.state === 'done' ? ' qdone' : ''}" data-qsel="${r.key}" style="--c:${color}" title="${title}"${on ? ' aria-current="true"' : ''}>` +
      `<img class="qhl" src="${artTinted('questHighlight', color)}" alt=""><span class="qn">${esc(r.name)}</span>${tag ? `<span class="qtag">(${tag})</span>` : ''}</button>`
    );
  };
  return (
    head +
    active.map(row).join('') +
    (waiting.length ? `<div class="qh qwaithead">${fold(false)}<span class="qn">En attente (${waiting.length})</span></div>${waiting.map(row).join('')}` : '') +
    (finished.length ? `<div class="qh qdonehead">${fold(false)}<span class="qn">Terminées (${finished.length})</span></div>${finished.map(row).join('')}` : '')
  );
}

/* ---------- the picked quest's text ---------- */


/** How each kind of goal plays, as its description (with the game's numbers). */
const HOW: Record<QuestGoalKind, (p: QuestPlan, i: number) => string> = {
  kill: () => 'Les monstres à abattre se présentent un par un (ou par groupe, selon ton rôle) : chaque mort compte, même celle d’un monstre croisé en chemin.',
  loot: () => 'L’objet tombe de ces monstres, à leur chance dans le jeu : il ne tombe que tant que tu as la quête. Il va dans ton sac.',
  gather: () => `Rien à combattre, il n’y a qu’à ouvrir ces objets, un à la fois… mais gare à une embuscade (${pct(O.gather.ambush)} de risque). L’objet va dans ton sac.`,
  use: () => 'Il n’y a qu’à utiliser ce qu’elle demande, un à la fois.',
  bring: () => 'L’objet est dans ton sac dès que tu prends la quête (ou le marchand le vend, à son prix) : il n’y a qu’à le porter.',
  explore: () => 'Il faut marcher jusqu’au lieu demandé : la quête avance quand on y arrive.',
  escort: (p, i) => `${cap(p.names[i])} fait la route avec toi : il faudra repousser ${O.escort.ambushes} embuscades en chemin.`,
  standing: () => 'Elle ne s’ouvre que lorsque ta réputation est assez haute : elle est rendue aussitôt.',
};


function stateLine(g: Game, r: Row): string {
  switch (r.state) {
    case 'doing': return `En cours${r.task!.tries ? ` · échecs : ${r.task!.tries}/${Z.quest.maxTries}` : ''}.`;
    case 'done': return 'Terminée : récompense reçue.';
    case 'failed': return `Abandonnée après ${Z.quest.maxTries} morts. Elle reviendra quand tu auras gagné un niveau.`;
    case 'waiting': return `En attente : ${r.why ?? ''}`;
    case 'ahead': return `Son donneur de quête est dans ${plural(r.i - g.zone.outing, 'étape')}.`;
    case 'here': return 'Son donneur de quête est là.';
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
    `<span class="qin"${linkAttr(it)} style="color:${QC[it.quality]}">${esc(it.name)}${pick ? '<span class="qpt">ton choix</span>' : ''}</span></div>`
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
    `<div class="qhd">Récompenses</div>` +
    `<p>Tu recevras : ${coins(questGold(g, plan))}</p>` +
    given.map((it) => rewardItem(it)).join('') +
    (choices.length ? `<p class="qch">Choisis ta récompense :</p>${choices.map((it) => rewardItem(it, it.id === pick?.id)).join('')}` : '') +
    supplies.map((s) => supplyRow(s.kind, s.n, s.tier.name, linkAttr(tierItem(g.content, s.tier)))).join('') +
    // At the level cap the quest pays its money and no XP (as in the genre, where it turns into more money): its
    // reputation shows in its place.
    (g.player.level >= CONFIG.levels.max ? (reps.length ? '' : `<p>Expérience : (niveau maximum : plus d’XP)</p>`) : `<p>Expérience : ${thousands(xp)} XP.</p>`) +
    reps.map(({ faction, points }) => `<p>Réputation : +${thousands(points)} auprès ${esc(ofName(faction.name))}.</p>`).join('')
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
  return `<p class="qchain">${c.step > 1 ? `Suite de « ${esc(c.first)} »` : `Début de la chaîne « ${esc(c.first)} »`} · étape ${c.step} sur ${c.of}</p>`;
}

/**
 * Under a group quest's title: « Quête de groupe », and while it isn't done who « Chercher un groupe » would call in (sim quest-group.ts),
 * or why it can't now; '' for another quest.
 */
function groupLine(g: Game, def: QuestDef | null, state: QuestState): string {
  if (!def?.group) return '';
  if (state === 'done' || state === 'failed') return `<p class="qgrp">Quête de groupe</p>`;
  const entry = questEntry(def);
  const why = seekBlock(g, entry);
  const { members, contacts } = seekCandidates(g, entry);
  const who = [members.length ? plural(members.length, 'membre') + ' de ta guilde en ligne' : '', contacts.length ? plural(contacts.length, 'contact') + ' à ton niveau' : ''].filter(Boolean).join(' et ');
  const call = why ? why : `« Chercher un groupe » appelle ${who} (jusqu’à ${CONFIG.zone.party.max} dans le groupe) : ils font cette quête avec toi, puis le groupe se sépare.`;
  return `<p class="qgrp">Quête de groupe</p><p class="qseek">${esc(call)}</p>`;
}

function detailHTML(g: Game, r: Row | null): string {
  const zd = g.zoneDef();
  if (!r) {
    // Each quest is done once: a zone whose quests are all done has no more givers; the rest wait for the hero's level.
    const over = !questsLeft(g, zd).length;
    const wait = questsOpen(g, zd).length ? null : questsWaitFor(g, zd);
    const rep = questsOpen(g, zd).length ? null : questsWaitRep(g, zd);
    const asks = wait ? `le niveau ${wait}` : rep ? esc(rep) : '';
    return (
      `<div class="qt">${esc(zd.name)}</div><p>${over ? `Tu as fait toutes les quêtes ${esc(ofName(zd.name))} : plus aucun donneur de quête ici.` : asks ? `Les prochaines quêtes ${esc(ofName(zd.name))} demandent ${asks} : d’ici là, plus de donneur de quête.` : 'Pas de quête sur cette sortie.'}</p>` +
      `<div class="qhd">Les quêtes</div><p>Zone de niveau ${zd.minLevel} à ${zd.maxLevel}. Une sortie compte une quête toutes les ${Z.outing.questEvery} étapes : un donneur de quête, puis l’étape suivante à gagner. ` +
      `Chaque quête ne se fait qu’une fois${over ? ' : d’autres zones en ont encore (la carte du monde, M).' : '.'}</p>`
    );
  }
  // One done or given up on an earlier outing: its own words and its state (its objective was rolled then).
  if (!r.plan) {
    const text = r.def?.text;
    return (
      `<div class="qt">${esc(r.name)}</div>` +
      groupLine(g, r.def, r.state) +
      chainLine(g, r.def) +
      textHTML(g, text?.objectives) +
      (text?.details ? `<div class="qhd">Description</div>${textHTML(g, text.details)}` : '') +
      `<p class="qst ${r.state}">${esc(stateLine(g, r))}</p>`
    );
  }
  const p = r.plan;
  const lines = linesHTML(planLines(g, p, r.task, r.state === 'done'));
  // The quest's own words (Classic's Objectives and Details), in the game's order: what it asks, the goals counted, the
  // description; then how it plays here, dimmed.
  const text = r.def?.text;
  return (
    `<div class="qt">${esc(p.name)}</div>` +
    groupLine(g, r.def ?? p.def, r.state) +
    chainLine(g, r.def ?? p.def) +
    textHTML(g, text?.objectives) +
    `<p>${esc(cap(objectiveText(p)))}.</p>${lines}` +
    `<div class="qhd">Description</div>` +
    textHTML(g, text?.details) +
    `<p class="qhow"><b>Comment ça se joue :</b> ${esc(p.goals.length ? [...new Set(p.goals.map((x, i) => HOW[x.kind](p, i)))].join(' ') : `Il n’y a rien à faire qu’aller voir ${p.ender} : il vient à ta rencontre sur la route.`)} ` +
    `On mange à fond avant de s’y mettre (avec tes provisions), et on recommence après une mort. À la ${Z.quest.maxTries}e mort, la quête est abandonnée.</p>` +
    `<p class="qst ${r.state}">${esc(stateLine(g, r))}</p>` +
    rewardsHTML(g, p, r.i + 1)
  );
}

/* ---------- the window ---------- */

/**
 * The bottom wells' buttons, as the game has them: Abandonner (greyed here), Partager (greyed) or, on a group quest not done,
 * « Chercher un groupe » (greyed with its reason when it can't: sim quest-group.ts seekBlock), Fermer.
 */
function wells(g: Game, A: Art['areas'], sel: Row | null): string {
  const def = sel?.plan?.def ?? sel?.def;
  const seek = def?.group && sel && sel.state !== 'done' && sel.state !== 'failed' ? questEntry(def) : null;
  return (
    wellButton(A.button1, 'Abandonner', '', `Une quête n’est abandonnée qu’après ${Z.quest.maxTries} morts sur son objectif.`) +
    (seek != null
      ? wellButton(A.button2, 'Chercher un groupe', `data-qseek="${seek}"`, seekBlock(g, seek) ?? '', 'Appelle des membres de ta guilde en ligne, puis tes contacts, pour cette quête.')
      : wellButton(A.button2, 'Partager', '', 'Tes partenaires font déjà la quête avec toi.')) +
    wellButton(A.button3, 'Fermer', 'data-close="wQuest"')
  );
}

function framedHTML(app: App, f: Art, list: string, detail: string, count: string, sel: Row | null): string {
  const A = f.areas;
  const tab = art('questTab');
  return (
    ringImg(art('questBook').url, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, 'Journal de quêtes') +
    frameClose('wQuest', A.close) +
    `<img class="qtabi" src="${tab.url}" alt="" style="${at([A.tab[0], A.tab[1], tab.width, tab.height])}">` +
    `<button class="qtab" data-qfold aria-label="Tout replier ou déplier" style="${at(A.tab)}">${fold(app.ui.questFold)}Tout</button>` +
    `<div class="qcount" style="${at(A.count)}">${count}</div>` +
    scrollPart('qlist', A.list, A.listBar, list) +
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
  const list = rows(g);
  const sel = picked(app, list);
  const [done, all] = zoneProgress(g, g.zoneDef());
  const count = `<span title="Quêtes faites cette session : ${g.zone.quests}">Quêtes de la zone : ${done}/${all}</span>`;
  const lh = listHTML(app, list, sel);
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
  // A quest newly picked (the window opened, the next one in hand) is scrolled into the list's view: the zone's done
  // quests come before it.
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
  el.querySelectorAll('[data-qfold]').forEach((b) =>
    b.addEventListener('click', () => {
      app.ui.questFold = !app.ui.questFold;
      renderQuestLog(app, el);
    }),
  );
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  shown = null;
  current = '';
});
