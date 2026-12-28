import { tr } from '../i18n/index.ts';
import { art, type Art } from '../assets/index.ts';
import { giverSpec } from '../render/events.ts';
import { npcPortrait } from '../render/monsters.ts';
import type { Game } from '../sim/game.ts';
import { takeBlock } from '../sim/quest-items.ts';
import { seekBlock } from '../sim/quest-group.ts';
import { objectiveText, questDef, skullBlock, type QuestPlan } from '../sim/zone.ts';
import { bindBars, frameArt, frameTitle, frameX, ringImg, scrollPart, setFramed, syncBars, wellButton } from './frame.ts';
import { $, at, cap, esc, frameImg } from './kit.ts';
import { chainOf, chainWords, linesHTML, offerBlock, planLines } from './quest-lines.ts';
import { rewardsHTML, textHTML } from './quests.ts';
import { holdOver } from './hold.ts';
import { hideTip } from './tooltip.ts';
import type { App } from './types.ts';
import type { Rect } from '../assets/types.ts';
import { hookTips, toggleWin } from './windows.ts';
import { onLifeEnd } from './life.ts';

/*
 * The quest giver's frames (sim zone.ts: the `offer` and `turnin` road events), where the quest log opens: the giver's
 * name as the title and their face in the ring, the quest on the parchment (its own words: Classic's Details and
 * Objectives, then OfferRewardText at the turn-in), the rewards as the quest log lists them, and the wells:
 * « Accepter » and « Refuser » (the quest is not offered again by itself: sim skipQuest), « Terminer la quête ». The × and Escape accept or complete
 * (the only way forward). The bar runs down the frame's time (game time); the pointer over the frame holds the game
 * (the player is reading: ui/hold.ts). On the client's quest details frame.
 * A group quest (Classic's « (Groupe) ») says so after its title; too strong for the hero alone, its « Accepter » becomes « Chercher un
 * groupe »: partners are called in (sim/quest-group.ts) and the quest is taken at once (issue #41).
 */

type GiverKind = 'offer' | 'turnin';

/** The frame the game waits on now, if any: the giver's offer, or the reward at the turn-in. */
export function giverKind(g: Game): GiverKind | null {
  const z = g.zone;
  const k = g.mode === 'zone' && z.phase === 'event' ? z.event?.kind : undefined;
  return k === 'offer' || k === 'turnin' ? k : null;
}

/** The quest the frame is about, and the step its objective is won on (its XP and reputation are counted there). */
function shownQuest(g: Game, kind: GiverKind): { plan: QuestPlan; at: number } | null {
  const z = g.zone;
  // Each frame of a giver's step carries its own quest (`ZoneEvent.plan`); the offer's objective is won on the step after the giver's, a turn-in's on the one under way.
  const plan = z.event?.plan;
  return plan ? { plan, at: kind === 'offer' ? z.outing + 1 : z.outing } : null;
}

/** « Refuser »'s tooltip: what it does (the quest is not offered again by itself), or why it is greyed (a quest the world does not give). */
const REFUSE = tr('Tu refuses la quête : elle ne te sera plus proposée, jusqu’à ce que tu la reprennes (journal de quêtes, « Passées »).');
const NO_REFUSE = tr('Cette quête n’est pas celle d’un donneur du monde : elle ne se refuse pas.');

/** The parchment: the quest's title, its words, what it asks and its rewards (the offer); its thanks and rewards (the turn-in). */
function body(g: Game, kind: GiverKind, plan: QuestPlan, at: number): string {
  const text = questDef(g.zoneDef(), plan)?.text;
  const rule = `<img class="gvbrk" src="${art('questBreak').url}" alt="">`;
  const block = takeBlock(g, plan.def);
  const seek = kind === 'offer' ? seekOf(g, plan, block) : null;
  const def = questDef(g.zoneDef(), plan) ?? plan.def;
  const chain = chainOf(g, def);
  const head = `<div class="qt">${esc(plan.name)}${def.group ? tr(' (Groupe)') : ''}</div>`;
  if (kind === 'turnin') {
    // Who it is handed in to, and the item the giver gave for it (Classic's SrcItemId).
    const gave = def.give ? g.content.items[def.give.item]?.name : undefined;
    const to = `<p class="gvto">${tr`Rendre à : ${esc(plan.ender)}${gave ? tr` (donné par ${esc(gave)})` : ''}`}</p>`;
    return head + to + (textHTML(g, text?.reward) || '<p>' + tr('Merci ! Voici ta récompense.') + '</p>') + rule + rewardsHTML(g, plan, at);
  }
  return (
    head +
    textHTML(g, text?.details) +
    `<div class="qhd">${tr`Objectifs de la quête`}</div>` +
    textHTML(g, text?.objectives) +
    `<p class="gvgoal">${esc(cap(objectiveText(plan)))}.</p>` +
    linesHTML(planLines(g, plan)) +
    (chain ? `<p class="gvchain">${tr`Chaîne : ${chainWords(chain)}`}</p>` : '') +
    // No room in the bag or no gold for it: « Accepter » is greyed (framed), and the quest waits for another time if the frame runs out.
    (block ? `<p class="qwarn">${tr`⚠ ${esc(block)} Sinon, elle attendra une autre fois.`}</p>` : '') +
    // Too strong alone, a group quest: « Chercher un groupe » in the first well, or why it can't call anyone now.
    (seek ? `<p class="qseek">${esc(seek.off ? tr`Chercher un groupe : ${seek.off}` : tr('Chercher un groupe : des membres de ta guilde en ligne, puis tes contacts, font la quête avec toi.'))}</p>` : '') +
    rule +
    rewardsHTML(g, plan, at)
  );
}

/** The bar running down the frame's time, over the middle well. */
const timer = (style: string): string => `<div class="bar gvbar" style="${style}"><i id="gvbar" style="width:100%;background:#e8b84a"></i></div>`;

/** The third well: « Refuser » (`skipQuest`: the quest is not offered again by itself), and with the bag in the way « Sac » beside it, which opens the bag to destroy something. */
function refuseWells([x, y, w, h]: Rect, bag: boolean, entry: number): string {
  const refuse = (r: Rect): string => (entry < 1 ? wellButton(r, tr('Refuser'), '', NO_REFUSE) : wellButton(r, tr('Refuser'), `data-grefuse="${entry}"`, '', REFUSE));
  if (!bag) return refuse([x, y, w, h]);
  const half = (w - 2) / 2;
  return wellButton([x, y, half, h], tr('Sac'), 'data-gbag="1"', '', tr('Ouvre ton sac : dépose un objet hors du sac pour le détruire et faire de la place.')) + refuse([x + half + 2, y, half, h]);
}

/**
 * The quest the giver offers, when it is a group quest too strong for the hero alone: its entry, for « Chercher un groupe » in the
 * first well, and why that can't be done now (sim quest-group.ts seekBlock), else null.
 */
function seekOf(g: Game, plan: QuestPlan, block: string | null): { entry: number; off: string } | null {
  if (!block || !plan.def.group || plan.quest < 0 || block !== skullBlock(g, plan.def)) return null;
  return { entry: plan.quest, off: seekBlock(g, plan.quest) ?? '' };
}

/** The client's quest details frame: the face in the ring, the parchment, the wells (the bar in the middle one). */
function framed(f: Art, kind: GiverKind, title: string, html: string, face: string, entry: number, block: string | null = null, seek: { entry: number; off: string } | null = null): string {
  const A = f.areas;
  const tip = kind === 'offer' ? tr('Fermer : tu acceptes la quête') : tr('Fermer : tu termines la quête');
  return (
    ringImg(face, A.portrait) +
    frameImg(f) +
    frameTitle(A.title, esc(title)) +
    frameX(`data-gq="${kind}" aria-label="${tr('Fermer')}" title="${tip}"`, A.close) +
    scrollPart('gvtext', A.detail, A.detailBar, html) +
    (kind === 'offer'
      ? (seek
          ? wellButton(A.button1, tr('Chercher un groupe'), `data-gseek="${seek.entry}"`, seek.off, tr('Appelle des membres de ta guilde en ligne, puis tes contacts : la quête est prise avec eux.'))
          : wellButton(A.button1, tr('Accepter'), 'data-gq="offer"', block ?? '')) + refuseWells(A.button3, !!block && !seek, entry)
      : wellButton(A.button1, tr('Terminer la quête'), 'data-gq="turnin"')) +
    // On the well itself: the bar's border is the well's height (5 pixels), as the loot window's is its `nav`.
    timer(at(A.button2))
  );
}

/** What the window holds: a change of something it doesn't show leaves it alone (the pointer on a reward, the scroll). */
let current = '';

/** Shows the frame the game waits on (on its event, and the `tracker` and `inventory` change flags), or hides it. */
export function renderGiver(app: App): void {
  const el = $('wGiver');
  const g = app.game;
  const kind = giverKind(g);
  const q = kind ? shownQuest(g, kind) : null;
  if (!kind || !q) {
    if (!el.hidden) hideTip();
    el.hidden = true;
    el.innerHTML = '';
    current = '';
    return;
  }
  const def = questDef(g.zoneDef(), q.plan) ?? q.plan.def;
  // The turn-in is the ender's (the dump's, else the giver's own).
  const title = (kind === 'turnin' ? (def.ender ?? def.giver) : def.giver) ?? tr('Donneur de quête');
  const html = body(g, kind, q.plan, q.at);
  const f = frameArt('questFrame');
  const block = kind === 'offer' ? takeBlock(g, q.plan.def) : null;
  const out = framed(f, kind, title, html, npcPortrait(giverSpec(g, q.plan)), q.plan.quest, block, kind === 'offer' ? seekOf(g, q.plan, block) : null);
  if (out === current && !el.hidden) return;
  const same = current !== '' && el.dataset.kind === kind && el.dataset.quest === q.plan.name;
  const top = same ? (el.querySelector<HTMLElement>('.gvtext')?.scrollTop ?? 0) : 0;
  current = out;
  setFramed(el, f, 'gvframed');
  el.innerHTML = out;
  el.dataset.kind = kind;
  el.dataset.quest = q.plan.name;
  el.hidden = false;
  const s = el.querySelector<HTMLElement>('.gvtext');
  if (s) s.scrollTop = top;
  bindBars(el);
  syncBars(el);
  hookTips(app, el);
  updateGiverBar(app);
}

/** Each frame: the bar runs down with the frame's time (game time, so ×2 halves it, and the hold stops it). */
export function updateGiverBar(app: App): void {
  const g = app.game;
  const ev = giverKind(g) ? g.zone.event : null;
  const bar = ev ? document.querySelector<HTMLElement>('#wGiver #gvbar') : null;
  if (ev && bar) bar.style.width = `${Math.max(0, 100 - (g.zone.t / ev.dur) * 100)}%`;
}

/** « Accepter » / « Terminer la quête » (the × too): the command of the frame open; true when there was one. */
export function giverGo(app: App): boolean {
  const kind = giverKind(app.game);
  if (!kind) return false;
  app.send({ type: kind === 'offer' ? 'acceptQuest' : 'completeQuest' });
  hideTip();
  return true;
}

/** The window's clicks, and the hold while the pointer moves over it (the player is reading: ui/hold.ts). */
export function bindGiver(app: App): void {
  const el = $('wGiver');
  el.addEventListener('click', (e) => {
    const refuse = (e.target as Element).closest<HTMLElement>('[data-grefuse]');
    if (refuse) {
      if (giverKind(app.game) === 'offer') {
        app.send({ type: 'skipQuest', quest: Number(refuse.dataset.grefuse) });
        hideTip();
      }
      return;
    }
    const seek = (e.target as Element).closest<HTMLElement>('[data-gseek]');
    if (seek) {
      if (seek.getAttribute('aria-disabled') !== 'true') app.send({ type: 'seekGroup', quest: Number(seek.dataset.gseek) });
      return;
    }
    if ((e.target as Element).closest('[data-gbag]')) {
      if (!app.ui.bag) toggleWin(app, 'wBag');
      return;
    }
    const b = (e.target as Element).closest<HTMLElement>('[data-gq]');
    if (b && b.dataset.gq === giverKind(app.game)) giverGo(app);
  });
  holdOver(el, () => !!giverKind(app.game));
  // The bag opened to make room: the game holds while the pointer is on it, the quest's frame waits for the player's hand.
  holdOver($('wBag'), () => !!offerBlock(app.game));
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  current = '';
});
