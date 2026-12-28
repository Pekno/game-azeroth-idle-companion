import { CONFIG } from '../../sim/config.ts';
import type { PvpEnemy } from '../../sim/pvp.ts';
import type { Gender } from '../../sim/types.ts';
import { GENDERS } from '../../sim/types.ts';
import { NODE_KINDS, type NodeKind } from '../../sim/zone.ts';
import type { RouteLeg, TravelRoute } from '../../sim/zone/types.ts';
import type { OutingNodeSave, OutingSave, QuestLogSave, QuestPlanSave, SaveV4 } from '../schema.ts';
import { OUTING_STATES } from '../schema.ts';
import type { Ctx } from './context.ts';
import { lootV4 } from './loot.ts';
import { QUEST_ENTRY_MAX } from './quests.ts';
import { type Obj, isObj, list, num, oneOf } from './shared.ts';

/* The outing under way, and when the save was written. */

/** The most nodes a saved route keeps (a route grows with the fights met on the way). */
const TRACK_MAX = 64;

/**
 * The outing under way: its shape only (at most `TRACK_MAX` nodes, quests by index, life 0..100); its zone
 * and monsters are checked against the content on load (sim/resume.ts). A broken one is no outing: a new one from the inn.
 */
export function outingV4(raw: unknown): OutingSave | null {
  if (!isObj(raw) || typeof raw.zone !== 'string' || !raw.zone) return null;
  const max = TRACK_MAX;
  // A saved outing with no `route` is the rolled track of before: its track is dropped (the log, the life and the place are kept), and the resume starts a route from `pos`.
  const route = raw.route === true;
  const whole = (v: unknown, hi = 999) => Math.round(num(v, 0, 0, hi));
  const index = (v: unknown, n: number): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : null);
  const plans: QuestPlanSave[] = [];
  for (const q of list(raw.plans).slice(0, max)) {
    // (A plan of before v121 kept a rolled objective, `obj` and `target`: it is no outing now. The plan is its def's entry and name: the resume rebuilds the rest.)
    if (!isObj(q) || typeof q.name !== 'string' || typeof q.obj === 'string') return null;
    const quest = Number.isInteger(q.quest) && (q.quest as number) >= 1 && (q.quest as number) <= QUEST_ENTRY_MAX ? (q.quest as number) : -1;
    plans.push({ name: q.name, quest });
  }
  const pvpEnemies = (v: unknown): PvpEnemy[] | null => {
    const l = list(v);
    if (l.length < 1 || l.length > CONFIG.pvp.size.max) return null;
    const out: PvpEnemy[] = [];
    for (const e of l) {
      if (!isObj(e) || typeof e.name !== 'string' || !e.name || typeof e.race !== 'string' || typeof e.cls !== 'string' || !GENDERS.includes(e.gender as Gender)) return null;
      if (e.role !== 'dps' && e.role !== 'heal') return null;
      if (!Number.isInteger(e.level) || (e.level as number) < 1) return null;
      if (e.gs !== undefined && !(typeof e.gs === 'number' && Number.isFinite(e.gs))) return null;
      const foe: PvpEnemy = { name: e.name.slice(0, 40), race: e.race, cls: e.cls, gender: e.gender as Gender, role: e.role, level: Math.min(e.level as number, CONFIG.levels.max) };
      if (typeof e.gs === 'number') foe.gs = Math.max(0, Math.min(e.gs, 10));
      if (e.ganker === true) foe.ganker = true;
      out.push(foe);
    }
    return out;
  };
  const track: OutingNodeSave[] = [];
  for (const n of route ? list(raw.track).slice(0, max) : []) {
    if (!isObj(n) || !NODE_KINDS.includes(n.kind as NodeKind)) return null;
    const node: OutingNodeSave = { kind: n.kind as NodeKind };
    // (A giver's or an objective's plan is the one it was rolled with, or the last it offered or worked: a preview, the log is the truth; none is allowed.)
    if ((node.kind === 'quest' || node.kind === 'objective') && n.plan !== undefined) {
      const i = index(n.plan, plans.length);
      if (i === null) return null;
      node.plan = i;
    }
    if (typeof n.mob === 'string' && (node.kind === 'rare' || node.kind === 'fight')) node.mob = n.mob;
    // The route's own marks: the planned spot, a grind, a fight met on the way and its spawn point.
    const spot = pt(n.at);
    if (spot) node.at = spot;
    if (n.grind === true) node.grind = true;
    if (n.met === true) node.met = true;
    if (Number.isInteger(n.point) && (n.point as number) >= 0 && (n.point as number) < 1_000_000) node.point = n.point as number;
    // A node step is its node: without it there is nothing to gather, and no outing.
    if (node.kind === 'node') {
      if (typeof n.node !== 'string' || !n.node) return null;
      node.node = n.node;
    }
    // A chest step is its chest (#545): the real chests are the zone's own; one rolled (an old save's) leaves no outing to resume.
    if (node.kind === 'chest') {
      if (typeof n.chest !== 'string' || !n.chest) return null;
      node.chest = n.chest.slice(0, 80);
    }
    // A PvP step is its enemies: 1 to 3 of them, each whole, else there is nothing to fight and no outing.
    if (node.kind === 'pvp') {
      const foes = pvpEnemies(n.pvp);
      if (!foes) return null;
      node.pvp = foes;
    }
    for (const f of ['ready', 'done', 'failed', 'revealed'] as const) if (n[f] === true) node[f] = true;
    const meals = whole(n.meals, 99);
    if (meals > 0) node.meals = meals;
    track.push(node);
  }
  if (route && !track.length) return null;
  // The quest log: its entries (an older save's single `task` is a log of one, its quest read from the plan it pointed at).
  const log: QuestLogSave[] = [];
  const logEntry = (q: Obj, quest: unknown, name: unknown): void => {
    if (typeof name !== 'string' || !Number.isInteger(quest) || (quest as number) < 1 || (quest as number) > QUEST_ENTRY_MAX) return;
    if (log.length >= CONFIG.zone.quest.logMax || log.some((e) => e.quest === quest)) return;
    log.push({ quest: quest as number, name, got: list(q.got).slice(0, 8).map((n) => whole(n, 999)), tries: whole(q.tries), turns: whole(q.turns, 9999), ready: q.ready === true, ...(q.done === true ? { done: true as const } : {}) });
  };
  if (Array.isArray(raw.log)) {
    for (const e of raw.log) if (isObj(e)) logEntry(e, e.quest, e.name);
  } else if (isObj(raw.task)) {
    const p = index(raw.task.plan, plans.length);
    if (p !== null && plans[p].quest >= 1) logEntry(raw.task, plans[p].quest, plans[p].name);
  }
  // The quest being worked: the saved index, or an older save's task (the only quest it held).
  const active = Array.isArray(raw.log) ? (Number.isInteger(raw.active) && (raw.active as number) >= 0 && (raw.active as number) < log.length ? (raw.active as number) : -1) : log.length ? 0 : -1;
  // The meal under way: its pairs (an old save's booleans `fed` read as no meal).
  const meal: Obj = isObj(raw.meal) ? raw.meal : {};
  const part = (v: unknown) => (isObj(v) ? { left: num(v.left, 0, 0, 1000), rate: num(v.rate, 0, 0, 1000) } : { left: 0, rate: 0 });
  const trip = isObj(raw.travel) && typeof raw.travel.to === 'string' && raw.travel.to ? raw.travel : null;
  const life = list(raw.life).filter(isObj).filter((l) => typeof l.name === 'string' && l.name);
  return {
    zone: raw.zone,
    ...(route ? { route: true as const } : {}),
    plans,
    track,
    at: route ? whole(raw.at, track.length) : 0,
    log,
    ...(active >= 0 ? { active } : {}),
    state: oneOf(raw.state, OUTING_STATES, 'road'),
    t: num(raw.t, 0, 0, 3_600_000),
    meal: { food: part(meal.food), drink: part(meal.drink) },
    hearth: raw.hearth === true,
    // The posture in effect: a line's name (the resume checks it against the hero's class and spells) or none; missing, the wanted one at load.
    ...(raw.posture === null ? { posture: null } : typeof raw.posture === 'string' && raw.posture.length > 0 && raw.posture.length <= 60 ? { posture: raw.posture } : {}),
    ...(raw.demonGone === true ? { demonGone: true as const } : {}),
    ...(raw.released === true ? { released: true as const } : {}),
    ...(recapV4(raw.recap) ? { recap: recapV4(raw.recap)! } : {}),
    // (Ten hours at most: the way home walks back the road walked out, every walk between two pulls, #42.)
    ...(num(raw.walk, 0, 0, 36_000_000) > 0 ? { walk: Math.round(num(raw.walk, 0, 0, 36_000_000)) } : {}),
    ...(num(raw.walked, 0, 0, 36_000_000) > 0 ? { walked: Math.round(num(raw.walked, 0, 0, 36_000_000)) } : {}),
    // (Where the group stands in the zone, yards of the world, real walks #285: two finite numbers within the world's span, else none: the zone's inn or flight master.)
    ...(Array.isArray(raw.pos) && raw.pos.length === 2 && raw.pos.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 20_000) ? { pos: [Math.round(raw.pos[0] as number), Math.round(raw.pos[1] as number)] as [number, number] } : {}),
    ...(num(raw.train, 0, 0, 36_000_000) > 0 ? { train: Math.round(num(raw.train, 0, 0, 36_000_000)) } : {}),
    // (The night's town: an id of the towns, `town:…`, at most 64 characters; the resume drops one the world no longer holds.)
    ...(typeof raw.town === 'string' && raw.town.startsWith('town:') && raw.town.length <= 64 ? { town: raw.town } : {}),
    shopDone: raw.shopDone === true,
    travel: trip ? { to: trip.to as string, ...(trip.auto === true ? { auto: true } : {}), ...(routeV4(trip.route) ? { route: routeV4(trip.route)!, ...(typeof trip.lang === 'string' ? { lang: trip.lang.slice(0, 5) } : {}) } : {}) } : null,
    life: life.slice(0, 10).map((l) => ({ name: l.name as string, hp: num(l.hp, 100, 0, 100), mana: num(l.mana, 100, 0, 100) })),
    loot: lootV4(raw.loot),
  };
}

/** A world point of a walk leg's end (#417): two finite numbers within the world's span, whole yards; else none. */
const pt = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 20_000) ? [Math.round(v[0] as number), Math.round(v[1] as number)] : null);
/** The legs of a zone change's route (issue #339, step 2): at most 24 legs of the four kinds, whole times and a fare; anything else drops the route (the flat flight plays). */
const ROUTE_KINDS = ['walk', 'fly', 'wait', 'ride'] as const;
function routeV4(raw: unknown): TravelRoute | null {
  if (!isObj(raw)) return null;
  const legs: RouteLeg[] = [];
  for (const l of list(raw.legs).slice(0, 24)) {
    if (!isObj(l) || !ROUTE_KINDS.includes(l.kind as (typeof ROUTE_KINDS)[number]) || typeof l.from !== 'string' || typeof l.to !== 'string') return null;
    const learn = list(l.learn).filter((v): v is string => typeof v === 'string' && v.length <= 40).slice(0, 20);
    legs.push({
      kind: l.kind as RouteLeg['kind'],
      ms: Math.round(num(l.ms, 0, 0, 36_000_000)),
      from: l.from.slice(0, 80),
      to: l.to.slice(0, 80),
      ...(num(l.yd, 0, 0, 100_000) > 0 ? { yd: Math.round(num(l.yd, 0, 0, 100_000)) } : {}),
      ...(pt(l.fromAt) && pt(l.toAt) ? { fromAt: pt(l.fromAt)!, toAt: pt(l.toAt)! } : {}),
      ...(l.home === true && l.kind === 'walk' ? { home: true as const } : {}),
      ...(num(l.fare, 0, 0, 10_000_000) > 0 ? { fare: Math.round(num(l.fare, 0, 0, 10_000_000)) } : {}),
      ...(l.by === 'ship' || l.by === 'zeppelin' ? { by: l.by } : {}),
      ...(typeof l.transport === 'string' && l.transport.length <= 40 ? { transport: l.transport } : {}),
      ...(num(l.dockAt, -1, 0, 36_000_000) >= 0 ? { dockAt: Math.round(num(l.dockAt, 0, 0, 36_000_000)) } : {}),
      ...(learn.length ? { learn } : {}),
    });
  }
  if (!legs.length) return null;
  return {
    ms: legs.reduce((s, l) => s + l.ms, 0),
    fare: Math.round(num(raw.fare, 0, 0, 100_000_000)),
    legs,
    ...(raw.paid === true ? { paid: true as const } : {}),
    ...(raw.walkedFor === 'money' ? { walkedFor: 'money' as const } : {}),
  };
}

/** The death recap: its rows (at most `recapMax`, names cut, numbers whole and finite); anything else drops it. */
function recapV4(raw: unknown): OutingSave['recap'] | null {
  if (!isObj(raw) || typeof raw.max !== 'number' || !Number.isFinite(raw.max) || raw.max <= 0 || !Array.isArray(raw.hits)) return null;
  const str = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '');
  const n = (v: unknown): number => Math.round(num(v, 0, 0, 1e9));
  const hits = raw.hits.filter(isObj).slice(-CONFIG.zone.death.recapMax).map((h) => ({ ago: n(h.ago), by: str(h.by), spell: str(h.spell), amount: n(h.amount), over: n(h.over), left: n(h.left) }));
  return { max: Math.round(Math.min(raw.max, 1e9)), hits };
}

export const sanitizeOuting = ({ o }: Ctx): Pick<SaveV4, 'outing' | 'savedAt'> => ({
  outing: outingV4(o.outing),
  savedAt: Math.round(num(o.savedAt, 0, 0)),
});
