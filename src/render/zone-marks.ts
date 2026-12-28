import { lang, tr } from '../i18n/index.ts';
import type { Landmark, QuestGoalKind, ZoneDef } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { sideNodes } from '../sim/flights.ts';
import { roadK } from '../sim/mount.ts';
import { ghostRoute, ghostRunMs, graveyardSpot, HEARTH_JUMP, heroAt, heroGhost, heroNow, legLeft, legOf, questMarks, routeNow, routeCut, routeMs, usableMark, type LegLeft, type Route, type RouteSeg } from '../sim/zone.ts';
import { quartermastersAmong, townPages, zoneTowns } from '../sim/towns.ts';
import { factionById, factionClosed, ofName } from '../sim/reputation.ts';
import { homeMs } from '../sim/zone/trip.ts';
import type { TownPage } from '../sim/zone/types.ts';
import { sideOf } from '../sim/zone/walk.ts';
import { tripWalk, type TripGoal } from './trip-walk.ts';

/*
 * Where things are on a zone's picture (issue #285, the views of the real walks): the world point of a place (`[x, y]` yards, x north, y west) on the zone's map
 * picture, the hero's place now (with the trips and the ghost's run that the sim does not walk as legs), and the marks the minimap and the world map show:
 * the zone's inns, flight masters, food vendors and graveyards, and the log's quests where they are (the givers' « ! », the enders' « ? », the objectives' areas).
 * Pure: no DOM, no picture (the callers draw the client's icons by id).
 */

export type Pt = [number, number];

/** The French client's unit for a distance: a yard is 0.9144 metres. */
const YARD_M = 0.9144;

/** A distance in yards, as the French client writes it: « 273 m », « 1 230 m » (a no-break space between the thousands). */
export function metresText(yd: number): string {
  const m = Math.max(0, Math.round(yd * YARD_M));
  return `${String(m).replace(/\B(?=(\d{3})+(?!\d))/g, lang() === 'fr' ? '\u00a0' : ',')} m`;
}

/** A point of the world on its zone's picture, as fractions of its width and height (0 to 1 inside the box: the extent's formula, docs/content/quest-places.md). */
export function placeOn(box: readonly number[], at: readonly number[]): Pt {
  return [(box[3] - at[1]) / (box[3] - box[1]), (box[2] - at[0]) / (box[2] - box[0])];
}

/** A step in the world (`dx` north, `dy` west) as a step on the zone's picture, in the picture's own pixels (`w` × `h`): north is up, west is left. */
export function pictureStep(box: readonly number[], dx: number, dy: number, w: number, h: number): Pt {
  return [(-dy * w) / (box[3] - box[1]), (-dx * h) / (box[2] - box[0])];
}

/** What a stretch of a path is: land, a swim, a lift's ride. */
export type SegKind = RouteSeg['kind'];

/** The path ahead of the hero: from where it stands to the walk's end, `kinds[i]` what the stretch from `pts[i]` to `pts[i + 1]` is. */
export interface WalkPath {
  pts: Pt[];
  kinds: SegKind[];
  /** The stretches that are a ferry's crossing, not a lift's (`kinds` says `ride` for both): read the words and the note from it. */
  boats?: boolean[];
}

/** Where the hero is shown now, and the way it heads (a world step), when it walks. */
export interface HeroPlace {
  at: Pt;
  /** The way of the stretch under way (along the path when the walk has one, else the line to its end). */
  heading: Pt | null;
  /** The hearthstone is being cast: the blue glow under the arrow. */
  casting: boolean;
  ghost: boolean;
  /** What the hero is on now when the walk has a path. */
  seg: SegKind | null;
  /** The path still to walk (null: no path, the maps draw the straight line to the destination). */
  ahead: WalkPath | null;
  /** The ferry the walk's path is on now (issue #24): where it lands, and whether the hero still waits at the pier. */
  boat?: { kind: 'ship' | 'zeppelin'; dock: string; boarding: boolean } | null;
}

const lerp = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const delta = (a: Pt, b: Pt): Pt => [b[0] - a[0], b[1] - a[1]];

/**
 * A walker `ms` ms into a route at the pace of `k` (sim/zone/path.ts routeCut): its place, the way of the stretch it is on (the next one when it stands on a
 * corner), what that stretch is, and the path still to go (the cut point, then the route's points after it).
 */
export function onRoute(route: Route, ms: number, k: number): { at: Pt; heading: Pt | null; seg: SegKind; ahead: WalkPath; boat: HeroPlace['boat'] } {
  const { seg, at, into } = routeCut(route, ms, k);
  const pts: Pt[] = [at, ...route.pts.slice(seg + 1)];
  const kinds = route.segs.slice(seg).map((x) => x.kind);
  const boats = route.segs.slice(seg).map((x) => !!x.boat);
  const b = route.segs[seg]?.boat;
  // The way of the whole stretch (the part left of it is short and rounded to yards at its end: its own direction would jitter).
  let heading: Pt | null = null;
  for (let i = seg; i + 1 < route.pts.length; i++) {
    if (route.pts[i][0] !== route.pts[i + 1][0] || route.pts[i][1] !== route.pts[i + 1][1]) {
      heading = delta(route.pts[i], route.pts[i + 1]);
      break;
    }
  }
  return { at, heading, seg: route.segs[seg]?.kind ?? 'land', ahead: { pts, kinds, boats }, boat: b ? { kind: b.kind, dock: b.dock, boarding: into < b.wait } : null };
}

/**
 * The hero's place on its zone: the path of the leg under way (or its line when it has no path), the ghost's run from the graveyard to the body, the way home on
 * foot, and the hearthstone's jump (the leg of that trip is kept by the sim: `goHome`). Null when the zone has no extent.
 */
export function heroPlace(g: Game): HeroPlace | null {
  if (!g.zoneDef().extent) return null;
  const z = g.zone;
  const leg = z.leg;
  const body = heroAt(g);
  if (heroGhost(g)) {
    const from = graveyardSpot(g, body);
    const p = Math.min(1, z.t / ghostRunMs(g));
    const route = ghostRoute(g)?.route;
    if (route) {
      const r = onRoute(route, p * routeMs(route, 1), 1);
      return { at: r.at, heading: r.heading, casting: false, ghost: true, seg: r.seg, ahead: r.ahead, boat: r.boat };
    }
    return { at: lerp(from, body, p), heading: delta(from, body), casting: false, ghost: true, seg: null, ahead: null };
  }
  const trip = legOf(g);
  if (trip && leg?.kind === 'home' && leg.done) {
    if (trip.leg === 'hearth') {
      const casting = trip.p < HEARTH_JUMP;
      return { at: casting ? leg.from : leg.to, heading: null, casting, ghost: false, seg: null, ahead: null };
    }
    if (trip.leg === 'walk') {
      if (leg.route) {
        const k = roadK(g);
        const r = onRoute(leg.route, trip.p * routeMs(leg.route, k), k);
        return { at: r.at, heading: r.heading, casting: false, ghost: false, seg: r.seg, ahead: r.ahead, boat: r.boat };
      }
      return { at: lerp(leg.from, leg.to, trip.p), heading: delta(leg.from, leg.to), casting: false, ghost: false, seg: null, ahead: null };
    }
  }
  const walking = !!leg && !leg.done && !leg.flat && leg.step === z.outing && z.phase === 'wait';
  if (walking && leg.route) {
    const r = onRoute(leg.route, z.t, roadK(g));
    return { at: r.at, heading: r.heading, casting: false, ghost: false, seg: r.seg, ahead: r.ahead, boat: r.boat };
  }
  if (trip?.leg === 'fly') {
    // The route's walk to a master, a dock or a Town (issue #415): held on the picture when the walk leaves the zone.
    const tw = tripWalk(g);
    const box = g.zoneDef().extent!.box;
    if (tw) {
      const at: Pt = [Math.min(box[2], Math.max(box[0], tw.at[0])), Math.min(box[3], Math.max(box[1], tw.at[1]))];
      // The path leaves from the arrow: its first point is the held one too.
      const ahead = tw.ahead && { ...tw.ahead, pts: [at, ...tw.ahead.pts.slice(1)] };
      return { at, heading: tw.heading, casting: false, ghost: false, seg: tw.seg, ahead };
    }
  }
  // A zone change's route only (a quest trip or the way home has no `routeNow`): a walk leg's hero goes along the route's own line, so the minimap scrolls with it.
  const rn = routeNow(g);
  if (rn?.leg.kind === 'walk' && rn.leg.fromAt && rn.leg.toAt) {
    return { at: lerp(rn.leg.fromAt, rn.leg.toAt, rn.p), heading: delta(rn.leg.fromAt, rn.leg.toAt), casting: false, ghost: false, seg: null, ahead: null };
  }
  const at = heroNow(g) ?? body;
  return { at, heading: walking ? delta(leg.from, leg.to) : null, casting: false, ghost: false, seg: null, ahead: null };
}

/** What a mark is: a landmark of the zone or a place of the log's quests. */
export type MarkKind = 'inn' | 'flight' | 'vendor' | 'graveyard' | 'giver' | 'ender' | 'incomplete' | 'objective' | 'dock' | 'met' | 'moment' | 'emissary';

export interface MapMark {
  kind: MarkKind;
  /** The client's icon (a UI icon id), null for what the client's pictures lack (the graveyard). */
  ic: string | null;
  at: Pt;
  /** The mark's tooltip: a title, then its lines (French, plain text). */
  title: string;
  lines: string[];
  /** What a click on it orders (issue #500): the dump entries of the quests it holds, the town it stands for, the monster and spawn point of a fight on the route. */
  quests?: number[];
  town?: string;
  mob?: string;
  point?: number;
}

/** The word for each kind, in the legend and the tooltips. */
export const MARK_NAME: Record<MarkKind, string> = {
  inn: tr('Auberge'),
  flight: tr('Maître de vol'),
  vendor: tr('Marchand de vivres'),
  graveyard: tr('Cimetière'),
  giver: tr('Quête à prendre'),
  ender: tr('Quête à rendre'),
  incomplete: tr('Quête en cours'),
  objective: tr('Objectif'),
  dock: tr('Quai'),
  met: tr('Combat sur le chemin'),
  moment: tr('Moment sur la route'),
  emissary: tr('Émissaire'),
};

const KIND_IC: Record<MarkKind, string | null> = { inn: 'townInn', flight: 'townFlight', vendor: 'roadMeal', graveyard: null, giver: 'questAvailable', ender: 'questComplete', incomplete: 'questIncomplete', objective: null, dock: null, met: 'objPack', moment: 'raidStar', emissary: 'townEmissary' };

/** The icon of an objective's line, by the kind of goal (the same pictures as the tracker's and the log's). */
const GOAL_IC: Record<QuestGoalKind, string> = {
  kill: 'objPack', loot: 'objCollect', gather: 'objGather', use: 'objUse', bring: 'objBring', explore: 'objExplore', escort: 'objEscort', standing: 'townEmissary',
};

/** Marks closer than this (yards) are one: a town's three innkeepers, a hub's quests. */
const MERGE_YD = 45;
/** The spots an objective line marks: its biggest clusters. */
const SPOTS_PER_LINE = 2;
/** The most lines a tooltip lists of a merged mark. */
const MAX_LINES = 6;

/** The Town window's tab names (ui/town.ts: render cannot import from ui), for a town mark's line. */
const PAGE_NAME: Record<TownPage, string> = {
  inn: tr('Aubergiste'), forge: tr('Forgeron'), merchant: tr('Fournitures'), guild: tr('Registre'), emissary: tr('Émissaire'),
  quartermaster: tr('Intendant'), stables: tr('Écuries'), trainer: tr('Entraîneur'), professions: tr('Métiers'), dummy: tr('Mannequin'),
};

interface Raw {
  kind: MarkKind;
  ic: string | null;
  at: Pt;
  title: string;
  line: string;
  quest?: number;
  town?: string;
}

/** Marks of one kind and one picture within `MERGE_YD` of each other become one, its lines in order (the first title names it, « et n autres » past the cap). */
function merge(raws: readonly Raw[]): MapMark[] {
  const out: { raw: Raw; lines: string[]; titles: string[]; quests: number[] }[] = [];
  for (const r of raws) {
    const into = out.find((m) => m.raw.kind === r.kind && m.raw.ic === r.ic && Math.hypot(m.raw.at[0] - r.at[0], m.raw.at[1] - r.at[1]) <= MERGE_YD);
    if (into) {
      if (!into.lines.includes(r.line)) into.lines.push(r.line);
      if (!into.titles.includes(r.title)) into.titles.push(r.title);
      if (r.quest !== undefined && !into.quests.includes(r.quest)) into.quests.push(r.quest);
    } else out.push({ raw: r, lines: [r.line], titles: [r.title], quests: r.quest === undefined ? [] : [r.quest] });
  }
  return out.map(({ raw, lines, titles, quests }) => ({
    kind: raw.kind,
    ic: raw.ic,
    at: raw.at,
    title: lines.length > 1 && raw.kind !== 'inn' && raw.kind !== 'flight' && raw.kind !== 'vendor' && raw.kind !== 'graveyard' && raw.kind !== 'emissary' ? `${MARK_NAME[raw.kind]} (${lines.length})` : raw.kind === 'inn' || raw.kind === 'flight' || raw.kind === 'emissary' ? titles.join(' · ') : raw.title,
    lines: lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), tr`… et ${lines.length - MAX_LINES} autres`] : lines,
    ...(quests.length ? { quests } : {}),
    ...(raw.town ? { town: raw.town } : {}),
  }));
}

/** The zone's marks, computed from the sim: its landmarks (the hero's side's), the log's quests where they happen, the quests a giver would offer. */
function build(g: Game, zoneId: string = g.player.zone): MapMark[] {
  const own = zoneId === g.player.zone;
  const zd = own ? g.zoneDef() : g.content.zones.find((z) => z.id === zoneId)!;
  if (!own) return buildOther(g, zd);
  const ok = usableMark(g);
  const raws: Raw[] = [];
  const landmark = (kind: MarkKind, list: readonly Landmark[] | undefined): void => {
    for (const l of list ?? []) if (ok(l)) raws.push({ kind, ic: KIND_IC[kind], at: [l.at[0], l.at[1]], title: l.name, line: MARK_NAME[kind] });
  };
  // One mark per town of the hero's side (an inn, a flight master's camp, a repairer's camp, a capital on its neighbour's map): its name, then its open pages.
  for (const t of zoneTowns(g.content, zd.id)) {
    if (t.side && t.side !== sideOf(g)) continue;
    // A quartermaster's outpost (#516): his own mark, whom he serves and what he does; a click orders the trip to him.
    if (t.kind === 'quartermaster') {
      for (const p of quartermastersAmong(g, t.people)) {
        const names = [...new Set([...(p.sells ?? []), ...(p.takes ?? [])])].flatMap((id) => (factionById(g, id) && !factionClosed(g, id) ? [factionById(g, id)!.name] : []));
        const does = [p.sells?.length ? tr('vend ses biens') : '', p.takes?.length ? tr('prend ses remises') : ''].filter(Boolean).join(', ');
        raws.push({ kind: 'emissary', ic: KIND_IC.emissary, at: [p.at[0], p.at[1]], title: p.name, line: tr`Émissaire ${names.length ? names.map(ofName).join(tr(' et ')) : ''} : ${does}`.replace('  ', ' '), town: t.id });
      }
      continue;
    }
    const pages = townPages(g, t).map((p) => PAGE_NAME[p]);
    const kind: MarkKind = t.kind === 'flight' ? 'flight' : 'inn';
    const lines = [...(t.kind === 'city' ? [tr('Capitale')] : []), pages.length ? pages.join(' · ') : tr('Rien ici')];
    for (const line of lines) raws.push({ kind, ic: KIND_IC[kind], at: [t.at[0], t.at[1]], title: t.name, line, town: t.id });
  }
  // A flight master's own mark stays, unless a flight town's mark already stands on it.
  const campAt = raws.filter((r) => r.kind === 'flight');
  landmark('flight', (zd.places?.flights ?? []).filter((l) => !campAt.some((r) => Math.hypot(r.at[0] - l.at[0], r.at[1] - l.at[1]) <= MERGE_YD)));
  landmark('vendor', zd.places?.vendors);
  landmark('graveyard', zd.places?.graveyards);
  for (const q of questMarks(g)) {
    if (q.kind === 'objective') {
      for (const s of q.spots.slice(0, SPOTS_PER_LINE)) raws.push({ kind: 'objective', ic: GOAL_IC[q.goal ?? 'kill'], at: [s[0], s[1]], title: MARK_NAME.objective, line: tr`« ${q.name} » : ${q.text}`, quest: q.quest });
    } else {
      for (const s of q.spots) raws.push({ kind: q.kind, ic: KIND_IC[q.kind], at: [s[0], s[1]], title: MARK_NAME[q.kind], line: tr`« ${q.name} » : ${q.text}`, quest: q.quest });
    }
  }
  // The grey « ? » first: drawn first, it stays under a yellow « ! » or « ? » at the same NPC (the world map layers its marks in this order).
  return merge(raws).sort((a, b) => Number(b.kind === 'incomplete') - Number(a.kind === 'incomplete'));
}

/** Another zone's marks: its quests alone (the givers' « ! », the enders' « ? », the objectives), the towns and landmarks being the layer's flight masters and docks. */
function buildOther(g: Game, zd: ZoneDef): MapMark[] {
  const raws: Raw[] = [];
  for (const q of questMarks(g, zd.id)) {
    if (q.kind === 'objective') {
      for (const s of q.spots.slice(0, SPOTS_PER_LINE)) raws.push({ kind: 'objective', ic: GOAL_IC[q.goal ?? 'kill'], at: [s[0], s[1]], title: MARK_NAME.objective, line: tr`« ${q.name} » : ${q.text}`, quest: q.quest });
    } else {
      for (const s of q.spots) raws.push({ kind: q.kind, ic: KIND_IC[q.kind], at: [s[0], s[1]], title: MARK_NAME[q.kind], line: tr`« ${q.name} » : ${q.text}`, quest: q.quest });
    }
  }
  return merge(raws);
}

const cache = new WeakMap<Game, Map<string, { at: number; key: string; marks: MapMark[] }>>();

/**
 * The marks of the hero's zone, kept for a second (the quest lists are not free and change by events): rebuilt at once when the zone, the log or a quest's
 * state differs from the last build.
 */
export function zoneMapMarks(g: Game, now: number = typeof performance === 'undefined' ? 0 : performance.now(), zoneId: string = g.player.zone): MapMark[] {
  const z = g.zone;
  const key = `${g.player.zone}|${g.player.level}|${z.log.map((t) => (t.done ? 'd' : t.got.join('.'))).join(',')}`;
  let by = cache.get(g);
  if (!by) cache.set(g, (by = new Map()));
  const c = by.get(zoneId);
  if (c && c.key === key && now - c.at < 1000) return c.marks;
  const marks = build(g, zoneId);
  by.set(zoneId, { at: now, key, marks });
  return marks;
}

/** A walk's yards and ms left, and, for a zone change's walk, where it goes (the words and the icon of a master, a dock or a Town). */
export type DestWalk = LegLeft & { goal?: TripGoal };

/** What the walk under way leads to, for the maps: the place, the client's icon where it has one, and the text of the legend. */
export interface Destination {
  at: Pt;
  ic: string | null;
  walk: DestWalk;
}

/** The client's taxi icons (the same ids as ui/map-marks.ts: render cannot import from ui). */
const TAXI_KNOWN = 'taxiKnown';
const TAXI_UNKNOWN = 'taxiUnknown';

/** A flight master of the hero's side standing within this many yards of a spot is the spot. */
const MASTER_YD = 5;

/** The icon of a walk home: the taxi's where a flight master stands (the way home before a flight), the inn's otherwise. */
function homeIcon(g: Game, at: Pt): string {
  const m = sideNodes(g.content, sideOf(g)).find((n) => n.map === g.zoneDef().extent?.map && Math.hypot(n.at[0] - at[0], n.at[1] - at[1]) <= MASTER_YD);
  if (!m) return 'townInn';
  return g.player.taxi.includes(m.id) ? TAXI_KNOWN : TAXI_UNKNOWN;
}

/** The destination of the leg under way, null when the group does not walk to a place (a fight, a rest, a walk in place). */
export function destination(g: Game): Destination | null {
  const z = g.zone;
  if (z.phase === 'travel') {
    const trip = legOf(g);
    const leg = z.leg;
    if (trip?.leg === 'walk' && leg?.kind === 'home' && leg.done && z.walk > 0) {
      const left = Math.max(0, homeMs(z) - z.t);
      const m = sideNodes(g.content, sideOf(g)).find((n) => Math.hypot(n.at[0] - leg.to[0], n.at[1] - leg.to[1]) <= MASTER_YD);
      const goal: TripGoal = m ? { kind: 'master', id: m.id, known: g.player.taxi.includes(m.id), name: m.name } : { kind: 'home', name: tr('maître de vol') };
      return { at: [leg.to[0], leg.to[1]], ic: homeIcon(g, leg.to), walk: { kind: 'home', yd: leg.yd * (left / z.walk), ms: left, goal } };
    }
    const tw = tripWalk(g);
    if (!tw) return null;
    const ic = tw.goal.kind === 'master' ? (tw.goal.known ? TAXI_KNOWN : TAXI_UNKNOWN) : null;
    return { at: tw.to, ic, walk: { kind: 'home', yd: tw.yd, ms: tw.ms, goal: tw.goal } };
  }
  const walk = legLeft(g);
  if (!walk) return null;
  if (walk.kind === 'ghost') return { at: heroAt(g), ic: null, walk };
  const leg = z.leg;
  if (!leg || leg.flat) return null;
  const ic = walk.kind === 'giver' ? 'questAvailable' : walk.kind === 'handin' ? 'questComplete' : walk.kind === 'objective' ? 'objPack' : walk.kind === 'home' ? (walk.then === 'vendor' ? 'roadMeal' : homeIcon(g, [leg.to[0], leg.to[1]])) : null;
  return { at: [leg.to[0], leg.to[1]], ic, walk };
}

/** The walk's words (French), the way the outing bar and the tracker say it. */
export function walkWords(w: DestWalk): string {
  if (w.goal && !w.ride) {
    if (w.goal.kind === 'master' || w.goal.kind === 'home') return tr('En route vers le maître de vol');
    return tr`En route vers ${w.goal.name}`;
  }
  // On a boat or a zeppelin (a trip's crossing, or a same-zone ferry's, issue #24), whatever the walk is for.
  // The wait at the dock, then the crossing (#307).
  if (w.ride) return w.ride.boarding ? tr`En attente du ${w.ride.kind === 'ship' ? tr('bateau') : tr('zeppelin')} pour ${w.ride.dock}` : tr`${w.ride.kind === 'ship' ? tr('En bateau') : tr('En zeppelin')} vers ${w.ride.dock}`;
  switch (w.kind) {
    case 'giver': return tr('En route vers le donneur de quête');
    case 'objective': return tr('En route vers l’objectif');
    case 'handin': return tr('En route pour rendre une quête');
    case 'fight': return tr('En route vers le prochain combat');
    case 'home': return w.then === 'vendor' ? tr`Retour au marchand${w.vendor ? ` (${w.vendor})` : ''}` : tr('Retour à l’auberge');
    case 'ghost': return tr('Retour au corps');
  }
}

/** The whole line: the words, the yards left in metres and, when `withTime`, the time left (game time at the hero's pace now: « 24 s », « 1 min 05 s »). */
export function walkLine(w: DestWalk, withTime = true): string {
  // On a boat or at its dock the time left is the wait's or the crossing's, and there are no yards to walk.
  const s = Math.ceil((w.ride ? w.ride.leftMs : w.ms) / 1000);
  const t = s >= 60 ? tr`${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
  if (w.ride) return `${walkWords(w)}${withTime ? ` · ${t}` : ''}`;
  return `${walkWords(w)} · ${metresText(w.yd)}${withTime ? ` · ${t}` : ''}${w.seg === 'water' ? tr(' · à la nage') : w.seg === 'ride' ? tr(' · dans l’ascenseur') : ''}`;
}

/** The yards of a polyline. */
const pathYd = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What the path still to walk is made of when it is not plain land (« dont 120 m à la nage · un ascenseur »), '' for land alone or no path. */
export function pathNote(ahead: WalkPath | null): string {
  if (!ahead) return '';
  let water = 0;
  let rides = 0;
  let boats = 0;
  ahead.kinds.forEach((k, i) => {
    if (k === 'water') water += pathYd(ahead.pts[i], ahead.pts[i + 1]);
    else if (k === 'ride') {
      if (ahead.boats?.[i]) boats++;
      else rides++;
    }
  });
  const parts: string[] = [];
  if (water >= 1) parts.push(tr`dont ${metresText(water)} à la nage`);
  if (boats) parts.push(boats > 1 ? tr`${boats} traversées en bateau` : tr('une traversée en bateau'));
  if (rides) parts.push(rides > 1 ? `${rides} ascenseurs` : tr('un ascenseur'));
  return parts.join(' · ');
}
