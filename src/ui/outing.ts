import { clockText } from './buffs-model.ts';
import { recapState } from './release.ts';
import { art, im } from '../assets/index.ts';
import { reduced } from '../fx/anim.ts';
import type { Ctx2D } from '../render/pixel.ts';
import { drawRoadFog } from '../render/road-fog.ts';
import { approach } from '../render/walk.ts';
import { metresText, walkLine } from '../render/zone-marks.ts';
import { CONFIG } from '../sim/config.ts';
import { conOf } from '../sim/levels.ts';
import { deSide, isSkull } from '../sim/pvp.ts';
import type { Content } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { gathererFor, heroShort, profName } from '../sim/professions.ts';
import { farDamageAt, safeSteps } from '../sim/road.ts';
import { routed } from '../sim/zone/stops.ts';
import { routeBar, routeCaption, type RouteBar } from './outing-route.ts';
import {
  ghostRunMs, waitLeftMs, hearthLeftMs, legLeft, goalGot, goalLine, goalNeed, nextLine, type QuestPlan, HEARTH_JUMP, heroGhost, innLegOf, objectiveText, rezzer, stepSeen, type OutingNode, type ZoneState, type ZoneTask,
  homeNameOf, townNameOf,
} from '../sim/zone.ts';
import { $, cap, CON_COLOR, esc, imWhole, NODE_PIN, objOf, pvpIcon, TONE, wholeSide } from './kit.ts';
import { enemySideOf, enemyWho } from './pvp.ts';
import { fareText, stageTime, tripView, type TripView } from './route-text.ts';
import { distanceText, HOLDS_WHY, holdsText } from './town.ts';
import { hideTip, placeTip } from './tooltip.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The outing bar over the XP bar's right half (Poke'Catch's step track), drawn as a road: the inn at
 * each end, the whole outing to scale between them, gold as far as the group went. A small dot per
 * fight, a pin per quest (its giver and its objective), chest, stranger and rare monster, the client's food
 * and drink marker per meal taken on the way (before its step); a red mark where the hero's gear stops
 * holding (safeSteps), when that is before the end; the world map's arrow
 * rides above the road, pointing down at the group's spot, ghost-tinted after a death. A quest is a stretch of road (a tick at the
 * giver's end, the pin at the objective's): while its objective is worked the arrow stands at the quest's count (stretchFraction), never back. Under it, a
 * caption: steps done and what is going on. The markers are rebuilt only when the state changes; the
 * arrow follows the group every frame: its walk from step to step (render/walk.ts), the walk back
 * from the inn and the ghost run. Its gear alone opens the Aventure window, the outing's rules
 * (windows.ts, ui/adventure.ts); its + and − stretch or cut the outing under way, and the next ones. Only the steps a few ahead of the
 * group are known (stepSeen): the rest are faint dots under a canvas of drifting fog (render/road-fog.ts), whose edge
 * eases to the horizon. Every marker has a tooltip (stepTip, one delegated listener).
 */

const Z = CONFIG.zone;

/** A quest's pin, a chest's, a rare's, a stranger's and a meal's (smaller: they matter less), the mark of a quest done or given up, a step passed. */
const PIN = 14;
const CHEST = 12;
const RARE = 12;
const NODE = 12;
const STRANGER = 10;
/** A PvP pin's height (the Horde's emblem is square, the Alliance's twice as tall as wide: both read the same height). */
const PVP = 12;
/** The pin's « out of the fog » burst (ms: main.css .tk.pvp.reveal), and its beat: calm, and quick when the step is the next one or the group is on it. */
const BURST = 900;
/** A stop that just joined the route flashes once (main.css .tk.fresh): ms, and the ticks closer than this many px merge into one. */
const FLASH = 900;
const TICK_MERGE = 3;
/** The goals' names on the bar's button. */
const GOAL_NAME = { quests: 'Quêtes', hunt: 'Chasser', gather: 'Récolter', track: 'Traquer' } as const;
const BEAT = 1100;
const BEAT_SOON = 600;
const MEAL = 12;
const MARK = 9;
const DOT = 4;
/** Screen pixels per pixel of the map arrow (12 px: 24 px tall, its tip just above a pin). */
const ARROW = 2;

let key = '';
let shownTrack: OutingNode[] | null = null;
/** The bar's parts, built once. */
let parts: {
  line: HTMLElement; goal: HTMLElement; trail: HTMLElement; fill: HTMLElement; tok: HTMLElement; caption: HTMLElement; inns: HTMLElement[];
  fog: HTMLCanvasElement; fogCtx: Ctx2D;
} | null = null;
/** The fog's edge (px in the trail), eased toward the horizon, and when it was last moved (rAF ms); null: snap on the next draw. */
let fogX: number | null = null;
let fogAt = 0;
/** The route's fog edge (0..1 of the trail), null on a track that is not a route (the rolled steps' own). */
let routeEdge: number | null = null;
/** When each fresh stop first showed (ms, performance.now): its flash plays once, and survives the bar's rebuilds. */
const flashAt = new WeakMap<OutingNode, number>();
/** The trail's width the edge was last placed for. */
let fogW = 0;
/** The step whose tooltip shows (data-i), to place it again when the markers are rebuilt under the pointer. */
let hoverStep: number | null = null;
/** The bar's sentence (aria-valuetext), the body's tooltip. */
let barLabel = '';
/** The caption's seconds (written by textContent when the second changes, never in the rebuild's signature). */
let countEl: HTMLElement | null = null;
let shownSec = -1;
/** The caption's live walk (« · En route vers l’objectif · 273 m · 24 s »): written when the seconds left change, never in the rebuild's signature. */
let walkEl: HTMLElement | null = null;
let shownWalk = '';
/** The ghost's run shows its yards in the countdown's line (« · 0:23 · 312 m »). */
let ghostRun = false;
/** Road x (px in the road row) of the first inn, of each step, of the last inn. */
let spots = { innL: 0, steps: [] as number[], innR: 0 };
/** The arrow's best place on the quest stretch it is on (keepForward). */
const stretchMem: { track: OutingNode[] | null; k: number; f: number } = { track: null, k: -1, f: 0 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/**
 * A step, in words (tooltips). A giver's step and an objective step are not bound to one quest (sim/zone/log.ts): `worked` is the quest an
 * objective step works (the sim's pick, `z.task`), and `ahead` a step not begun, whose plan is only the track's preview, said in general terms.
 */
export function nodeTitle(n: OutingNode, content?: Content, mode: { ahead?: boolean; worked?: QuestPlan | null } = {}): string {
  const p = (n.kind === 'objective' && mode.worked) || n.plan;
  const what =
    n.kind === 'quest' ? (mode.ahead || !p ? 'Un donneur de quête' : `Quête « ${p.name} »`)
      : n.kind === 'objective' ? (mode.ahead || !p ? 'Un objectif de ton journal' : `${objOf(p).n} : ${objectiveText(p)}`)
        : n.kind === 'chest' ? 'Un coffre au bord du chemin'
          : n.kind === 'adventurer' ? 'Un aventurier sur la route'
            : n.kind === 'rare' ? `Un monstre rare${n.mob ? ` : ${n.mob.name}` : ''}`
              : n.kind === 'pvp' ? pvpTitle(n, content)
                : n.kind === 'node' ? (n.node ? `${n.node.prof === 'mining' ? 'Un filon' : 'Une plante'} : ${n.node.name}` : 'Une ressource')
                  : 'Combat';
  return n.failed ? (n.kind === 'pvp' ? `${what} (perdu)` : `${what} (abandonnée)`) : what;
}

/** The quest an objective step is working now (the sim's pick), when it is the current step; else null. */
const workedAt = (z: ZoneState, i: number): QuestPlan | null => (i === z.outing && z.track[i]?.kind === 'objective' ? (z.task?.plan ?? null) : null);

/** A step the group has not reached and that is not done: its plan is the track's preview, no promise. */
const aheadStep = (z: ZoneState, i: number): boolean => i > z.outing && !z.track[i].done && !z.track[i].failed;

/** « Joueurs de la Horde » / « Un joueur de l’Alliance ». */
function pvpTitle(n: OutingNode, content?: Content): string {
  const side = n.pvp?.[0] && content ? enemySideOf(content, n.pvp[0]) : 'horde';
  return (n.pvp?.length ?? 0) > 1 ? `Joueurs ${deSide(side)}` : `Un joueur ${deSide(side)}`;
}

/** When each PvP step first came out of the fog (ms, performance.now): its burst plays once, and survives the bar's rebuilds. */
const revealAt = new WeakMap<OutingNode, number>();

/**
 * Pins (centres in order, and widths) pushed apart so that none touch, kept within 0..width; they
 * squeeze together when they can't all fit.
 */
export function spreadPins(xs: readonly number[], ws: readonly number[], width: number): number[] {
  const n = xs.length;
  if (!n) return [];
  const gap = (i: number) => (ws[i - 1] + ws[i]) / 2 + 1;
  let span = (ws[0] + ws[n - 1]) / 2;
  for (let i = 1; i < n; i++) span += gap(i);
  const k = Math.min(1, width / span);
  const lo = (ws[0] / 2) * k;
  const hi = width - (ws[n - 1] / 2) * k;
  const out = xs.map((x) => Math.min(hi, Math.max(lo, x)));
  for (let i = 1; i < n; i++) out[i] = Math.max(out[i], out[i - 1] + gap(i) * k);
  out[n - 1] = Math.min(out[n - 1], hi);
  for (let i = n - 2; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - gap(i + 1) * k);
  return out;
}

/** Fight, objective done or failed, the meals: what the current step looks like right now. */
const stateKey = (z: ZoneState) => z.track.map((n, i) => (n.failed ? 'x' : n.done ? '1' : '0') + (n.meals ?? '') + (n.kind === 'pvp' && stepSeen(z, i) ? 's' : '')).join(',') + (z.task ? `${z.task.plan.name}:${z.task.got.join('.')}` : '');

/** What the route's bar shows besides the nodes: the goal on its button and the stuck reason. */
const routeKey = (g: Game) => `${g.player.outingGoal.kind}|${g.zone.stuck ?? ''}|${g.player.mapOrder ? routeCaption(g) : ''}`;

/** The count under the pin of the objective step under way (« 7/10 »): the first counted line still to do of the quest it works; '' for a place, an item to take, a met objective or another step. */
function progress(g: Game): string {
  const z = g.zone;
  const t = z.task;
  if (!t || t.done || z.track[z.outing]?.kind !== 'objective') return '';
  const i = nextLine(g, t);
  const goal = i >= 0 ? t.plan.goals[i] : undefined;
  return goal && (goal.kind === 'kill' || goal.kind === 'loot' || goal.kind === 'gather' || goal.kind === 'use') ? `${goalGot(g, t, i)}/${goalNeed(goal)}` : '';
}

const COUNTED = new Set(['kill', 'loot', 'gather', 'use']);

/** A quest's whole count (Σ got / Σ need over its kill, loot, gather and use lines), 1 once done; null when no line is counted (a place, an escort, a delivery, a standing). */
export function questFraction(g: Game, t: ZoneTask): number | null {
  if (t.done) return 1;
  let got = 0;
  let need = 0;
  t.plan.goals.forEach((goal, i) => {
    if (!COUNTED.has(goal.kind)) return;
    got += goalGot(g, t, i);
    need += goalNeed(goal);
  });
  return need > 0 ? got / need : null;
}

/** The arrow's place on a quest's stretch (0 to 1) while the group is on its objective with the quest in hand; null elsewhere. */
export function stretchFraction(g: Game): number | null {
  const z = g.zone;
  if (z.phase === 'inn' || z.phase === 'travel') return null;
  const k = z.outing;
  const o = z.track[k];
  const q = z.track[k - 1];
  // The objective step right after a giver's: it works the log's quest the sim picked (`z.task`), not necessarily the one the giver's pin was drawn with.
  if (!o || !q || o.kind !== 'objective' || q.kind !== 'quest' || o.failed) return null;
  const t = z.task;
  if (!t) return null;
  return questFraction(g, t);
}

/** Holds the arrow's best place on a stretch: never back while the same track and step stand; a new track or step starts over. */
export function keepForward(mem: { track: OutingNode[] | null; k: number; f: number }, track: OutingNode[], k: number, f: number): number {
  if (mem.track === track && mem.k === k) mem.f = Math.max(f, mem.f);
  else { mem.track = track; mem.k = k; mem.f = f; }
  return mem.f;
}

/** The way home on foot, the stone on its cooldown: « Retour à l’auberge à pied · pierre de foyer 23 min » (the metres and the time left follow, live: `walkEl`). */
function walkText(g: Game): string {
  return `Retour à l’auberge à pied · pierre de foyer ${Math.max(1, Math.ceil(hearthLeftMs(g) / 60_000))} min`;
}

/** The meals of the outing so far. */
const mealCount = (z: ZoneState) => z.track.reduce((s, n) => s + (n.meals ?? 0), 0);

const line = (s: string, color?: string) => `<div${color ? ` style="color:${color}"` : ''}>${s}</div>`;
const head = (s: string) => `<div style="color:${TONE.gold};font-weight:700;font-size:14px">${esc(s)}</div>`;

function tipFor(app: App, e: Event): void {
  const g = app.game;
  const t = e.target instanceof Element ? e.target : null;
  const hover = (html: string, el: Element) => {
    placeTip(html, el);
  };
  if ($('trip').classList.contains('routed')) {
    const v = tripView(g);
    return v ? hover(routeTip(v), $('trip')) : undefined;
  }
  const stepEl = t?.closest<HTMLElement>('[data-i]');
  hoverStep = stepEl ? Number(stepEl.dataset.i) : null;
  if (stepEl) return hover(stepTip(g, hoverStep!), stepEl);
  const mealEl = t?.closest<HTMLElement>('[data-meal]');
  if (mealEl) return hover(mealTip(g, Number(mealEl.dataset.meal)), mealEl);
  const safeEl = t?.closest('[data-safe]');
  if (safeEl) return hover(line(esc(`${holdsText(g)}.`), TONE.gold) + line(esc(HOLDS_WHY), TONE.dim), safeEl);
  const goalBtn = t?.closest('.tgoal');
  if (goalBtn) return hover('Objectif de la sortie : Quêtes, Chasser, Récolter ou Traquer.', goalBtn);
  const gear = t?.closest('.tgear');
  if (gear) return hover('Régler ta sortie : la fenêtre Aventure (A).', gear);
  const wait = waitLeftMs(g);
  hover(`${esc(barLabel)}.${wait > 0 ? ` Encore ${clockText(wait)}.` : ''}<br>Régler ta sortie : l’engrenage, ou A.`, t?.closest('#trip') ?? $('trip'));
}

function build(app: App, T: HTMLElement): NonNullable<typeof parts> {
  const inn = imWhole('roadInn', PIN);
  // The world map's arrow at a whole multiple of its pixels (main.css turns it to point down at the road).
  const arrow = art('mapArrow');
  T.innerHTML =
    `<div class="thead"><span class="tcap"></span><span class="tctl">` +
    // No data-act: its click reaches the gear branch (windows.ts), which toggles the Aventure window.
    `<button class="tgoal" aria-label="Objectif de la sortie"></button><button class="tgear" aria-label="Régler ta sortie (Aventure, A)">${im('roadGear', 16)}</button></span></div>` +
    `<div class="troute"></div>` +
    `<div class="troad"><i class="trl"></i><i class="trf"></i><span class="tinn">${inn}</span><div class="trail"></div><span class="tinn">${inn}</span>` +
    `<span class="tok"><img class="tarrow" src="${arrow.url}" width="${arrow.width * ARROW}" height="${arrow.height * ARROW}" alt=""></span>` +
    // The fog over the steps past the horizon (render/road-fog.ts), at half scale; sized to the trail on each rebuild.
    `<canvas class="tfog" width="1" height="19"></canvas></div>`;
  // The tooltips, bound once on the bar: the markers are rebuilt, the bar is not.
  T.addEventListener('pointerover', (e) => tipFor(app, e));
  T.addEventListener('pointerleave', () => {
    hoverStep = null;
    hideTip();
  });
  const q = <E extends HTMLElement>(sel: string) => T.querySelector<E>(sel)!;
  const fog = q<HTMLCanvasElement>('.tfog');
  return {
    fog,
    fogCtx: fog.getContext('2d')!,
    line: q('.trl'),
    goal: q('.tgoal'),
    trail: q('.trail'),
    fill: q('.trf'),
    tok: q('.tok'),
    caption: q('.tcap'),
    inns: [...T.querySelectorAll<HTMLElement>('.tinn')],
  };
}

/**
 * A step in the bar's tooltip (the 240 px .tip): which step, what it is and what will happen, how far from the inn it
 * is, and where the group stands. A step past the horizon (stepSeen) that isn't done is unknown yet.
 */
export function stepTip(g: Game, i: number): string {
  const z = g.zone;
  const N = z.track.length;
  const node = z.track[i];
  if (!node) return '';
  // A giver's pin stands for its objective too (marks): the pair's state is its last step's.
  const pair = node.kind === 'quest' && z.track[i + 1]?.kind === 'objective';
  const last = pair ? i + 1 : i;
  const lastNode = z.track[last];
  const passed = last < z.outing || !!lastNode.done;
  if (!stepSeen(z, i) && !passed) {
    return head(`Étape ${i + 1}/${N} · Encore inconnue`) + line(`Tu verras ce qui t’attend en approchant (${Z.route.ahead} étapes devant toi).`);
  }
  const ahead = aheadStep(z, i);
  const worked = workedAt(z, i);
  let h = head(`Étape ${i + 1}/${N} · ${nodeTitle(node, g.content, { ahead, worked })}`);
  const p = (node.kind === 'objective' && worked) || node.plan;
  if (node.kind === 'fight') h += line(node.met ? `Un combat sur le chemin : ${node.mob ? esc(node.mob.name) : 'un monstre'} te voit passer.` : node.grind ? `Chasse${node.mob ? ` : ${esc(node.mob.name)}` : ''}.` : 'Un combat ordinaire contre les monstres de la zone.');
  else if (node.kind === 'quest') {
    // The giver hands in the quests met and offers the ones the log lacks (several of each); the objective after it works one quest of the log.
    h += line(`Un donneur de quête : il prend les quêtes terminées de la zone et te propose celles qui te manquent (journal : ${z.log.length}/${Z.quest.logMax}), tu acceptes ou refuses chacune. L’objectif vient juste après.`);
    if (!ahead && p) h += line(`Dernière quête proposée : « ${esc(p.name)} ».`);
  } else if (node.kind === 'objective') {
    h += line(
      p && !ahead
        ? `Objectif à faire : « ${esc(p.name)} », ${esc(objOf(p).n)} : ${esc(objectiveText(p))}.`
        : 'Un objectif d’une quête de ton journal : la plus facile de la zone qui reste à faire, et chaque monstre tué compte pour toutes celles qui le demandent.',
    );
    const t = z.task;
    if (worked && t && !t.done) {
      const counts = worked.goals.map((gl, j) => (COUNTED.has(gl.kind) ? goalLine(g, t, j) : '')).filter(Boolean);
      if (counts.length) h += line(counts.map(esc).join(' · '));
    }
    h += line(`${Z.quest.maxTries} morts sur l’objectif et la quête est abandonnée.`, TONE.dim);
  } else if (node.kind === 'chest') h += line('Des pièces, parfois un objet.');
  else if (node.kind === 'node' && node.node) h += nodeTip(g, node.node);
  else if (node.kind === 'adventurer') h += line('Il peut te proposer de faire équipe (selon tes règles d’invitation).');
  else if (node.kind === 'pvp' && node.pvp) h += pvpTip(g, node);
  else if (node.kind === 'rare') {
    h += line(`${node.mob ? `${esc(node.mob.name)} : ` : ''}plus coriace ; le groupe mange avant s’il le faut.`);
  }
  // (None on a route, whose steps are no distance: sim/zone/trip.ts farSteps.)
  const dmg = z.routeTrack !== null && z.track === z.routeTrack ? 0 : Math.round((farDamageAt(i) - 1) * 100);
  // A PvP step has none (the players' own numbers).
  if (dmg && node.kind !== 'pvp') h += line(`Éloignement : monstres +${dmg} %`, TONE.dim);
  const now = (i === z.outing || last === z.outing) && z.phase !== 'inn' && z.phase !== 'travel';
  if (lastNode.failed) h += line('Abandonnée.', TONE.red);
  else if (passed) h += line('Faite.', TONE.green);
  else if (now) h += line('Maintenant.', TONE.gold);
  return h;
}

/** A PvP step's lines: each enemy (a skull: « bien plus fort que toi »), the rules of the fight, the way out. */
function pvpTip(g: Game, node: OutingNode): string {
  const L = g.player.level;
  let h = '';
  for (const e of node.pvp ?? []) {
    const skull = isSkull(L, e.level);
    const lv = skull ? '??' : String(e.level);
    const col = skull ? TONE.red : CON_COLOR[conOf(L, e.level)];
    h += line(`${esc(e.name)} (${esc(enemyWho(g.content, e))} <span style="color:${col}">${lv}</span>)${skull ? ` : <span style="color:${TONE.red}">bien plus fort que toi</span>` : ''}`);
  }
  if (node.failed) return h + line('Perdu : les joueurs sont repartis.', TONE.red);
  return h + line('Ni XP ni butin : de l’honneur.') + line('Une mort ici n’use pas ton équipement.') + line('Ta pierre de foyer te ramène à l’auberge avant.', TONE.dim);
}

/** A resource node's tooltip lines: what the profession gives, its sure item, and who can gather it. */
function nodeTip(g: Game, def: NonNullable<OutingNode['node']>): string {
  const mining = def.prof === 'mining';
  const name = profName(g.content, def.prof);
  let h = line(`${esc(name)} (${def.skill}) : ${mining ? 'minerai, pierre, gemmes' : 'des herbes'}.`);
  const sure = g.content.lootTables[def.loot]?.rows?.find((r) => r.item && r.chance >= 100 && !r.quest);
  const item = sure?.item ? g.content.items[sure.item] : null;
  if (item) h += line(`Toujours : ${esc(item.name)}.`, TONE.dim);
  const who = gathererFor(g, def.prof, def.skill);
  if (who?.me) h += line(mining ? 'Tu peux l’extraire.' : 'Tu peux la cueillir.', TONE.green);
  else if (who) h += line(`${esc(who.name)} peut ${mining ? 'l’extraire' : 'la cueillir'}.`, TONE.green);
  else if (heroShort(g, def.prof, def.skill)) h += line(`Il te faudrait ${esc(name)} (${def.skill}).`, TONE.red);
  else h += line(`Personne ne sait ${mining ? 'l’extraire' : 'la cueillir'} : le groupe passe.`, TONE.dim);
  return h;
}

/** A meal's mark in the bar's tooltip: how many there, on the way to which step, and the outing's count. */
function mealTip(g: Game, i: number): string {
  const z = g.zone;
  const here = z.track[i]?.meals ?? 0;
  const all = mealCount(z);
  return (
    head(here > 1 ? `${here} pauses pour manger et boire` : 'Une pause pour manger et boire') +
    line(`En route vers l’étape ${i + 1}/${z.track.length}.`) +
    line(`Cette sortie : ${all} pause${all > 1 ? 's' : ''}.`, TONE.dim)
  );
}

/** A pin on the trail: where its steps are, how wide it is, the steps it stands for (none for a meal), and its HTML once placed. */
interface Mark {
  x: number;
  w: number;
  steps: number[];
  html: (x: number) => string;
}

/** A PvP emblem's width at the pin's height (the Alliance's is narrower). */
const pvpW = (side: string): number => (side === 'horde' ? PVP : PVP / 2);

/** A quest's stretch of road: the indexes (in marks()'s sorted list) of its giver's tick and its objective's pin, and the segment's state. */
interface Stretch {
  from: number;
  to: number;
  cls: string;
}

function marks(app: App, k: number, trip: boolean, fighting: boolean, W: number, rb: RouteBar | null): { dots: string; pins: Mark[]; stretches: Stretch[] } {
  const g = app.game;
  const z = g.zone;
  const N = z.track.length;
  // A route: each stop as wide as its walk (outing-route.ts); else the rolled steps' even slots.
  const x = (i: number) => (rb ? rb.x[i] * W : ((i + 0.5) * W) / N);
  const seen = (i: number) => (rb ? rb.seen[i] : stepSeen(z, i));
  let lastTick = -Infinity;
  const cur = (i: number, n = 1) => !trip && k >= i && k < i + n;
  // Where the gear stops holding: between its last safe step and the next.
  const safe = rb ? N : safeSteps(g);
  let dots = safe < N ? `<i class="tsafe" data-safe style="left:${Math.round((safe * W) / N)}px" aria-label="${esc(holdsText(g))}"></i>` : '';
  const pins: Mark[] = [];
  const pairs: { tick: Mark; pin: Mark; cls: string }[] = [];
  for (let i = 0; i < N; i++) {
    const node = z.track[i];
    // Past the horizon (and not done), whatever the step is: a faint dot, one per step (a pair gives two).
    if (!seen(i) && i >= k) {
      if (rb && Math.abs(x(i) - lastTick) < TICK_MERGE) continue;
      lastTick = x(i);
      dots += `<i class="td fog" data-i="${i}" style="left:${Math.round(x(i))}px" aria-label="Étape ${i + 1} : encore inconnue"></i>`;
      continue;
    }
    if (node.kind === 'fight') {
      const c = cur(i);
      // A fight met on the way is a tick on its stop's segment: ticks closer than TICK_MERGE px are one (a dense zone), the current one always shows.
      if (rb && node.met && !c && Math.abs(x(i) - lastTick) < TICK_MERGE) continue;
      lastTick = x(i);
      dots += `<i class="td${node.met ? ' met' : ''}${i < k ? ' done' : ''}${c ? ` cur${fighting ? ' fight' : ''}` : ''}" data-i="${i}" style="left:${Math.round(x(i))}px" aria-label="${esc(nodeTitle(node, g.content))}"></i>`;
      continue;
    }
    // A quest: its giver and the objective right after it share one pin, « ! » until the group reaches it.
    const both = !rb && node.kind === 'quest' && z.track[i + 1]?.kind === 'objective';
    const n = both ? 2 : 1;
    const last = z.track[i + n - 1];
    const c = cur(i, n);
    const quest = node.kind === 'quest' || node.kind === 'objective';
    const side = node.kind === 'pvp' && node.pvp?.[0] ? enemySideOf(g.content, node.pvp[0]) : '';
    const failed = !!last.failed;
    const done = !failed && i + n <= k;
    const ic =
      !quest ? (node.kind === 'chest' ? 'roadChest' : node.kind === 'rare' ? 'objRare' : node.kind === 'node' && node.node ? NODE_PIN[node.node.prof].ic : node.kind === 'pvp' && side ? (side === 'horde' ? 'pvpHorde' : 'pvpAlliance') : 'roadStranger')
        : node.kind === 'quest' && !c && k < i ? 'roadQuest'
          : node.plan ? objOf(node.plan).ic : 'roadQuest';
    // The pair's pin names the quest the objective works once the step has begun (the sim's pick), else the track's preview, said in general terms.
    const worked = workedAt(z, i + n - 1);
    const p = worked ?? last.plan ?? node.plan;
    const prog = quest && c ? progress(g) : '';
    // `i` moves past a pair's objective below: the pin's tooltip is its first step's.
    const i0 = i;
    const title = quest
      ? !p ? cap(nodeTitle(node, g.content))
      : aheadStep(z, i + n - 1) && !worked
        ? 'Donneur de quête, puis un objectif de ton journal'
        : `Quête « ${p!.name} » — ${objOf(p!).n} : ${objectiveText(p!)}${failed ? ' (abandonnée)' : done ? ' (terminée)' : ''}`
      : cap(nodeTitle(node, g.content));
    // Behind the group, a quest leaves its mark (done or given up), a chest, a node or a stranger a step passed.
    const mark = failed ? 'roadFailed' : done && quest ? 'roadDone' : '';
    const gone = done && !quest;
    const px = mark ? MARK : quest ? PIN : node.kind === 'chest' ? CHEST : node.kind === 'rare' ? RARE : node.kind === 'node' ? NODE : node.kind === 'pvp' ? PVP : STRANGER;
    const shown = mark || ic;
    // A PvP pin pulses in its faction's color while it lies ahead (main.css .tk.pvp): quicker when it is the next step or the group is on it, a burst the first time it is seen.
    // The phase is the clock's, so a rebuild of the bar goes on beating where it was instead of starting over.
    let pvpCls = '';
    let pvpVars = '';
    if (side) {
      pvpCls = ` pvp ${side}`;
      if (!failed && !done) {
        const soon = i0 === k || c;
        const period = soon ? BEAT_SOON : BEAT;
        const now = performance.now();
        if (!revealAt.has(node)) revealAt.set(node, now);
        const since = now - revealAt.get(node)!;
        pvpCls += soon ? ' pulse soon' : ' pulse';
        if (since < BURST) {
          pvpCls += ' reveal';
          pvpVars = `;--rd:${Math.round(since)}ms`;
        } else pvpVars = `;--pd:-${Math.round(now % period)}ms`;
      }
    }
    // A stop that just joined the route flashes once; the phase is the clock's, so a rebuild goes on where it was.
    let fresh = '';
    let freshVars = '';
    if (node.fresh) {
      const now = performance.now();
      if (!flashAt.has(node)) flashAt.set(node, now);
      const since = now - flashAt.get(node)!;
      if (since < FLASH) {
        fresh = ' fresh';
        freshVars = `;--fd:${Math.round(since)}ms`;
      }
    }
    const cls = `tk${fresh}${quest ? ' q' : ''}${failed ? ' failed' : done ? ' done' : ''}${gone ? ' gone' : ''}${c ? ` cur${fighting ? ' fight' : ''}` : ''}${pvpCls}`;
    const pin: Mark = {
      x: x(i + n - 1),
      w: gone ? DOT : side && !mark ? pvpW(side) : wholeSide(shown, px),
      steps: [i + n - 1],
      html: (at) => `<i class="${cls}" data-i="${i0}" style="left:${Math.round(at)}px${pvpVars}${freshVars}" aria-label="${esc(title)}">${gone ? '' : side && !mark ? pvpIcon(side, PVP) : imWhole(shown, px)}${prog && !mark ? `<b class="tkp">[${prog}]</b>` : ''}</i>`,
    };
    if (both) {
      // A pair is a stretch of road: a tick where the giver is, the pin at the objective's end (renderOuting draws the segment between them).
      const tick: Mark = { x: x(i), w: PIN, steps: [i], html: (at) => `<i class="tqs" style="left:${Math.round(at)}px"></i>` };
      pins.push(tick);
      pairs.push({ tick, pin, cls: failed ? 'failed' : done ? 'done' : '' });
    }
    pins.push(pin);
    i += n - 1;
  }
  // A mark per meal, where the step before ends (a pair's objective's after its pin); spreadPins wants them all in order.
  const meals: Mark[] = [];
  z.track.forEach((node, i) => {
    for (let j = 0; j < (node.meals ?? 0); j++) {
      meals.push({ x: rb ? (i > 0 ? rb.x[i - 1] * W : 0) : (i * W) / N, w: wholeSide('roadMeal', MEAL), steps: [], html: (at) => `<i class="tmeal" data-meal="${i}" style="left:${Math.round(at)}px" aria-label="Pause pour manger et boire">${imWhole('roadMeal', MEAL)}</i>` });
    }
  });
  const all = meals.length ? [...pins, ...meals].sort((a, b) => a.x - b.x) : pins;
  const stretches = pairs.map((q) => ({ from: all.indexOf(q.tick), to: all.indexOf(q.pin), cls: q.cls }));
  return { dots, pins: all, stretches };
}

/** The route bar's last drawing (stage states, the stage's progress in %, the seconds left): rewritten only when it changes. */
let routeSig = '';

/** The trip's tooltip: its stages with their marks and times, the time left, the fare. */
function routeTip(v: TripView): string {
  const mark = (s: TripView['stages'][number], i: number): string => (s.state === 'done' ? '✓' : i === v.now ? '▶' : '·');
  const color = (s: TripView['stages'][number], i: number): string => (s.state === 'done' ? TONE.green : i === v.now ? TONE.gold : TONE.dim);
  const fare = fareText(v);
  return (
    head(`Voyage vers ${v.to} · encore ${stageTime(v.left)}`) +
    v.stages.map((s, i) => line(`${mark(s, i)} ${esc(s.text)} (${stageTime(s.ms)})`, color(s, i))).join('') +
    (fare ? line(esc(fare)) : '') +
    (v.broke ? line('Faute d’or, le groupe fait la route à pied et en bateau.', TONE.red) : '') +
    line('Le voyage ne se change plus une fois commencé.', TONE.dim)
  );
}

/**
 * The bar during a trip to another zone (issue #339, step 4): the road is swapped for the trip as the group will play it, a segment a stage (the walk home or the hearthstone, the flight
 * master, each stretch of the route, the arrival) as long as it takes, the stage under way filling with its progress, the ones behind dimmed; the caption says the stage under way and its time
 * left. The whole list, the fare and the flight masters it teaches are on the tracker and in the bar's tooltip.
 */
function renderRoute(app: App, T: HTMLElement, v: TripView): void {
  const g = app.game;
  T.hidden = false;
  parts ??= build(app, T);
  T.classList.add('routed');
  key = '';
  shownTrack = null;
  fogX = null;
  const s = v.stages[v.now];
  const p = s.ms > 0 ? Math.max(0, Math.min(1, (g.zone.t - s.from) / s.ms)) : 1;
  const leftS = Math.ceil(Math.max(0, s.from + s.ms - g.zone.t) / 1000);
  const sig = `${v.stages.map((x) => x.state).join('')}|${Math.round(p * 100)}|${leftS}|${v.left > 0 ? Math.ceil(v.left / 1000) : 0}`;
  if (sig === routeSig) return;
  routeSig = sig;
  const R = T.querySelector<HTMLElement>('.troute')!;
  const fly = imWhole('townFlight', 12);
  R.innerHTML = v.stages
    .map((x, i) => {
      const now = i === v.now;
      const left = Math.max(0, Math.ceil((now ? x.from + x.ms - g.zone.t : x.ms) / 1000));
      const time = x.state === 'done' ? '✓' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      return `<i class="trs ${x.state} ${x.kind}${now ? ' now' : ''}" style="flex:${Math.max(1, x.ms)} 1 0;${now ? `--p:${Math.round(p * 100)}%` : ''}"><b>${x.kind === 'fly' ? fly : ''}${esc(x.label)}</b><u>${time}</u></i>`;
    })
    .join('');
  parts.caption.innerHTML = `<b class="tn">▶</b> ${esc(s.text)} <span class="tcm">· ${stageTime(Math.max(0, s.from + s.ms - g.zone.t))}</span>`;
  parts.caption.classList.remove('timed');
  countEl = null;
  walkEl = null;
  const label = `Voyage vers ${v.to}. ${s.text}.`;
  barLabel = label;
  T.setAttribute('aria-valuetext', label);
  T.removeAttribute('aria-valuenow');
  T.removeAttribute('aria-valuemax');
}

/** `time`: real ms (the frame's timestamp), for the fog's drift and the easing of its edge. */
export function renderOuting(app: App, time: number): void {
  const g = app.game;
  const z = g.zone;
  const T = $('trip');
  const route = g.mode === 'zone' && z.phase === 'travel' ? tripView(g) : null;
  if (route) {
    renderRoute(app, T, route);
    return;
  }
  if (g.mode !== 'zone' || z.phase === 'travel') {
    // The bar's own tooltip goes with it, once: hidden every frame, any other tooltip (the bag's, a roll's) would never show.
    if (!T.hidden && T.matches(':hover')) hideTip();
    T.hidden = true;
    T.classList.remove('routed');
    routeSig = '';
    key = '';
    fogX = null;
    hoverStep = null;
    return;
  }
  // Back from a trip: the road is drawn again (its signature forgets the one it had).
  if (T.classList.contains('routed')) {
    T.classList.remove('routed');
    routeSig = '';
    key = '';
    shownTrack = null;
  }
  const N = z.track.length;
  const trip = z.phase === 'inn' ? innLegOf(g) : null;
  const back = trip?.leg === 'back';
  // Steps done: all of them after the last one, fewer after the hearthstone; none on the way back out.
  const k = back ? 0 : Math.min(z.outing, N);
  const dead = heroGhost(g);
  // A fight won with someone down and the hero not a ghost: a rez under way, or the group waiting for a partner's ghost.
  const fallen = z.phase === 'fallen' && !dead ? (rezzer(g) ? 'Résurrection' : 'Le groupe attend un fantôme') : '';
  // The hero lies dead before the release popup's countdown ends: no ghost run to show yet.
  const mourn = z.phase === 'mourn' ? 'Tu es mort' : '';
  const fighting = z.phase === 'come' || z.phase === 'fight' || z.phase === 'die';
  const p = g.player;
  const next = `${k}|${trip?.leg ?? ''}|${z.phase === 'fallen' ? fallen : ''}|${mourn}|${dead}${dead && g.deathRecap ? 'r' : ''}|${fighting}|${stateKey(z)}|${p.zone}|${z.hearth}|${z.shop ? 1 : 0}|${safeSteps(g)}|${routeKey(g)}`;
  if (next !== key || z.track !== shownTrack) {
    T.hidden = false;
    parts ??= build(app, T);
    const P = parts;
    const W = P.trail.clientWidth;
    // Not laid out yet: try again next frame.
    if (W > 0) {
      key = next;
      shownTrack = z.track;
      // The fog canvas covers the trail at half scale (the numbers `spots` uses below); resizing clears it, the draw follows every frame.
      const fw = Math.ceil(W / 2);
      if (P.fog.width !== fw) P.fog.width = fw;
      P.fog.style.left = `${P.trail.offsetLeft}px`;
      P.fog.style.width = `${W}px`;
      if (fogW !== W) fogX = null;
      fogW = W;
    }
    const inn = homeNameOf(g);
    const night = townNameOf(g);
    const left = N - k;
    const dist = distanceText(g);
    const meals = mealCount(z);
    const label = trip
      ? trip.leg === 'hearth' ? `Pierre de foyer : retour à ${inn}` : trip.leg === 'walk' ? `${walkText(g)} jusqu’à ${inn}` : trip.leg === 'train' ? `${inn === night ? 'Trajet' : 'Entraînement'} : ${night}` : trip.leg === 'stay' ? (z.shop ? `En ville, à ${night}` : `Une nuit à ${night}`) : 'Retour à la chasse'
      : dead ? `Ton fantôme revient de ${inn}`
        : mourn ? `${mourn}. Libère ton esprit pour partir en fantôme`
        : `${fallen ? `${rezzer(g) ? 'Résurrection en cours' : 'Le groupe attend un fantôme'}. ` : ''}Encore ${left} étape${left > 1 ? 's' : ''} avant ${inn}. Maintenant : ${z.track[k] ? nodeTitle(z.track[k], g.content, { worked: workedAt(z, k) }) : ''}` +
        (dist ? `. Éloignement : ${dist}` : '') + (meals ? `. Pauses : ${meals}` : '') + (z.hearth ? '. Pierre de foyer : retour après ce combat' : '') + `. ${holdsText(g)}`;
    const now = trip
      ? trip.leg === 'hearth' ? 'Pierre de foyer' : trip.leg === 'walk' ? walkText(g) : trip.leg === 'train' ? `${inn === night ? 'Trajet' : 'Entraînement'} : ${night}` : trip.leg === 'stay' ? (z.shop ? 'En ville' : `Une nuit à ${night}`) : 'Retour à la chasse'
      : dead ? 'Ton fantôme revient'
        : mourn ? mourn
        : fallen ? fallen
          : z.hearth ? 'étapes · retour après ce combat'
            : 'étapes';
    const timed = dead || !!fallen;
    if (timed) {
      P.caption.innerHTML = `<b class="tn">${k}/${N}</b><span class="tcw">· ${esc(now)}</span><span class="tct"></span>${dead && g.deathRecap ? '<button class="btn tcrecap" id="ghostRecap">Récapitulatif</button>' : ''}`;
      countEl = P.caption.querySelector<HTMLElement>('.tct');
      walkEl = null;
      const gr = P.caption.querySelector<HTMLButtonElement>('#ghostRecap');
      if (gr) gr.onclick = () => { recapState.open = true; };
    } else {
      // A route counts its stops (a fight met on the way is no stop), and says so when it fell back to a grind or is stuck.
      const stops = routed(g) ? z.track.filter((n) => !n.met).length : N;
      const done = routed(g) ? z.track.slice(0, k).filter((n) => !n.met).length : k;
      const why = trip || dead || fallen || mourn ? null : routeCaption(g);
      const ordered = !!why && !!p.mapOrder && why.startsWith('Prochain : ');
      P.caption.innerHTML = ordered
        ? `<b class="tn">${done}/${stops}</b><span class="tcw">${esc(why)}</span><span class="tcm"></span><button class="btn red tcno" data-order-cancel>Annuler</button>`
        : `<b class="tn">${done}/${stops}</b> ${trip ? '· ' : ''}${esc(why ?? now)}<span class="tcm"></span>`;
      P.caption.classList.toggle('ordered', ordered);
      countEl = null;
      walkEl = P.caption.querySelector<HTMLElement>('.tcm');
      const no = P.caption.querySelector<HTMLButtonElement>('[data-order-cancel]');
      if (no) no.onclick = () => app.send({ type: 'mapOrder', order: null });
      const lab = P.caption.querySelector<HTMLElement>('.tcw');
      if (lab && why) {
        lab.onpointerover = () => placeTip(esc(why), lab);
        lab.onpointerout = () => hideTip();
      }
    }
    shownSec = -1;
    shownWalk = '';
    P.caption.classList.toggle('timed', timed);
    if (timed) P.caption.classList.remove('ordered');
    const rb = routeBar(g);
    routeEdge = rb ? rb.edge : null;
    P.goal.textContent = `${GOAL_NAME[p.outingGoal.kind]} ▾`;
    const { dots, pins, stretches } = marks(app, k, !!trip, fighting, W, rb);
    const xs = spreadPins(pins.map((m) => m.x), pins.map((m) => m.w), W);
    const roads = stretches.map((s) => `<i class="tqr ${s.cls}" style="left:${Math.round(xs[s.from])}px;width:${Math.max(0, Math.round(xs[s.to] - xs[s.from]))}px"></i>`).join('');
    P.trail.innerHTML = dots + roads + pins.map((m, j) => m.html(xs[j])).join('');
    // A rebuild under the pointer fires no new pointerover: the tooltip is placed again, with the wording of the step now there.
    if (hoverStep !== null) {
      const el = P.trail.querySelector<HTMLElement>(`[data-i="${hoverStep}"]`);
      if (el) placeTip(stepTip(g, hoverStep), el);
      else {
        hoverStep = null;
        hideTip();
      }
    }
    T.classList.toggle('dead', dead);
    P.tok.classList.toggle('ghost', dead);
    P.inns[0].classList.toggle('lit', back);
    P.inns[1].classList.toggle('lit', !!trip && !back);
    // The gear alone opens the Aventure window (windows.ts); the body's tooltip (tipFor) says so.
    barLabel = label;
    T.setAttribute('aria-valuenow', String(k));
    T.setAttribute('aria-valuemax', String(N));
    T.setAttribute('aria-valuetext', label);
    const mid = (el: HTMLElement) => el.offsetLeft + el.offsetWidth / 2;
    const x0 = P.trail.offsetLeft;
    // Each step where its marker is drawn: a dot on its own spot, a pin where spreadPins put it (a giver's pin for its objective too).
    const steps = Array.from({ length: N }, (_, i) => x0 + Math.round(rb ? rb.x[i] * W : ((i + 0.5) * W) / N));
    pins.forEach((m, j) => {
      for (const s of m.steps) steps[s] = x0 + Math.round(xs[j]);
    });
    spots = { innL: mid(P.inns[0]), steps, innR: mid(P.inns[1]) };
    // The road runs from inn to inn, under them.
    P.line.style.left = P.fill.style.left = `${spots.innL}px`;
    P.line.style.width = `${spots.innR - spots.innL}px`;
  }
  const P = parts!;
  const walk = legLeft(g);
  if (countEl) {
    const sec = Math.ceil(waitLeftMs(g) / 1000);
    const run = walk?.kind === 'ghost';
    if (sec !== shownSec || run !== ghostRun) {
      shownSec = sec;
      ghostRun = run;
      countEl.textContent = `· ${clockText(sec * 1000)}${run ? ` · ${metresText(walk.yd)}` : ''}`;
    }
  }
  if (walkEl) {
    // The walk under way, in words, in metres and in time (sim/zone/walk.ts legLeft); the way home on foot has its words in the caption already.
    const sig = `${walk?.kind ?? ''}${walk?.then ?? ''}${walk?.ride ? `${walk.ride.dock}${walk.ride.boarding ? 'w' : 'r'}` : ''}|${walk ? Math.ceil(walk.ms / 1000) : -1}`;
    if (sig !== shownWalk) {
      shownWalk = sig;
      walkEl.textContent = !walk ? '' : trip?.leg === 'walk' ? ` ${walkLine(walk).split(' · ').slice(1).join(' · ').replace(/^/, '· ')}` : ` · ${walkLine(walk)}`;
    }
  }
  // -1 is the first inn, N the last one. A quest pair has two spots: its giver's tick (at(i)) and its pin (at(i+1)), the stretch between.
  const at = (i: number) => (i < 0 ? spots.innL : i >= N ? spots.innR : spots.steps[i]);
  // Where the group is on its road: on its way from the step before (halfway from the inn for the first one) to this one.
  // On a quest's objective with the quest in hand, the arrow walks the stretch by the count (never back); elsewhere, the walk between steps.
  const f = stretchFraction(g);
  const q = f !== null && !trip && !dead ? keepForward(stretchMem, z.track, k, f) : approach(g, app.view.walk);
  const from = k > 0 ? at(k - 1) : lerp(at(-1), at(0), 0.5);
  const road = k >= N ? at(N - 1) : lerp(from, at(k), q);
  let x = road;
  // The hearthstone is cast where the group stands; the morning's walk goes from the inn to halfway to the first step.
  // The stone on its cooldown: the group walks the road back to the inn, the marker with it.
  if (trip) x = trip.leg === 'hearth' ? (trip.p < HEARTH_JUMP ? road : at(N)) : trip.leg === 'walk' ? lerp(road, at(-1), trip.p) : trip.leg === 'stay' ? at(N) : lerp(at(-1), from, trip.p);
  else if (dead) x = lerp(at(-1), at(k), z.t / ghostRunMs(g));
  // The face follows the group frame by frame (it jumps to the inn).
  T.classList.toggle('live', !!trip || dead || (f === null && q < 1));
  // Gold as far as the group went; on the way back out, as far as it walked.
  const fill = Math.max(0, (back || trip?.leg === 'walk' ? x : k >= N ? at(N) : road) - spots.innL);
  P.tok.style.left = `${Math.round(x)}px`;
  P.fill.style.width = `${Math.round(fill)}px`;
  // The fog starts after the last known step (marks() fogs the same steps), eased when the horizon moves.
  if (fogW > 0) {
    const seen = Z.route.ahead;
    const tx = routeEdge !== null ? routeEdge * fogW : k + seen + 1 >= N ? fogW : ((k + seen + 1) * fogW) / N;
    if (fogX === null) fogX = tx;
    else fogX += (tx - fogX) * Math.min(1, Math.min(50, Math.max(0, time - fogAt)) / 150);
    fogAt = time;
    drawRoadFog(P.fogCtx, P.fog.width, P.fog.height, Math.round(fogX / 2), reduced() ? 0 : time);
  }
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  key = '';
  shownTrack = null;
  walkEl = null;
  shownWalk = '';
  ghostRun = false;
  parts = null;
  fogX = null;
  fogAt = 0;
  fogW = 0;
  hoverStep = null;
  routeEdge = null;
  barLabel = '';
  routeSig = '';
  spots = { innL: 0, steps: [], innR: 0 };
  stretchMem.track = null;
  stretchMem.k = -1;
  stretchMem.f = 0;
});
