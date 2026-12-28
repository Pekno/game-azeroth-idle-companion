import { pl, tr } from '../i18n/index.ts';
import { art } from '../assets/index.ts';
import { zoneById } from '../content/index.ts';
import type { ZoneDef } from '../content/types.ts';
import { sideNodes } from '../sim/flights.ts';
import { sideOf } from '../sim/zone/walk.ts';
import { crossingsOf, routeLine, routeMetNodes, routePath } from '../sim/zone/stops.ts';
import { momentsAhead } from '../sim/zone/moments.ts';
import { CONFIG } from '../sim/config.ts';
import { minimapHits } from '../render/minimap.ts';
import { destination, heroPlace, metresText, pathNote, pictureStep, placeOn, walkLine, zoneMapMarks, MARK_NAME, type MapMark, type MarkKind, type SegKind } from '../render/zone-marks.ts';
import type { App } from './types.ts';
import { esc, imTall, imWhole, TONE } from './kit.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { onLifeEnd } from './life.ts';
import { flightAction } from './map-travel.ts';
import { orderAction } from './map-order.ts';
import { sameOrder } from '../sim/zone/order.ts';
import { dockIcon, type DockKind } from './dock-icon.ts';

/*
 * The hero's zone on the world map window (issue #285): over the zone's picture, when the map is zoomed on it, the client's icons where things are (the zone's inns,
 * flight masters, food vendors; the log's quests: the « ! » to take, the « ? » to hand in, the objective's icon where it is worked), the hero's arrow at its
 * place turned the way it walks, and the walk's destination at the end of a dotted line. Hovering a mark names it in the game's tooltip; the same facts are
 * written in the window's legend (`legendHTML`), since a fact is never only a tooltip. The graveyard has no picture in the client's files we have: it is in the legend only.
 * `renderMapLive` moves the arrow and the line every frame the window is open; the marks are rebuilt when they change.
 */

/** A mark of the layer: the flight masters carry whether the hero knows them (the client's own taxi-node icons: the white dot when learned, the gray one when not). */
type LayerMark = MapMark & { known?: boolean };

/**
 * The zone the map window opens on (the client's minimap click and M): the hero's, when it walks a zone that has a picture; `null` for the whole world
 * (a dungeon, a raid, a battleground, a zone with no picture). Read live, so after a catch-up or a landing it is the zone the hero stands in now.
 */
export function heroMapZone(app: App): string | null {
  const g = app.game;
  if (g.mode !== 'zone' || !g.zoneDef().map) return null;
  return g.player.zone;
}

/** The client's taxi-node icons (issue #371): a flight master the hero has learned, and one he has not. The winged boot (`townFlight`) stays the mark of the flight master as a service. */
export const TAXI_KNOWN = 'taxiKnown';
export const TAXI_UNKNOWN = 'taxiUnknown';

/**
 * The flight masters of a zone's picture, the hero's side's (issue #339 step 4): each is `known` once the hero has learned it (`Player.taxi`: a zone's masters on landing there, the ones a walk passes),
 * and the way to learn the others is in its tooltip and in the zone's panel (`flightsLine`).
 */
export function zoneFlights(app: App, zd: ZoneDef): (MapMark & { known: boolean; id: string; ic: string })[] {
  const g = app.game;
  const ex = zd.extent;
  if (!ex || !g.content.flights) return [];
  return sideNodes(g.content, sideOf(g), ex.map)
    .filter((n) => {
      const [u, v] = placeOn(ex.box, n.at);
      return u >= 0 && u <= 1 && v >= 0 && v <= 1;
    })
    .map((n) => {
      const known = g.player.taxi.includes(n.id);
      return {
        kind: 'flight' as const,
        ic: known ? TAXI_KNOWN : TAXI_UNKNOWN,
        at: [n.at[0], n.at[1]] as [number, number],
        title: n.name,
        lines: [known ? tr('Maître de vol connu : le groupe peut y voler.') : tr`Maître de vol pas encore découvert : le groupe l’apprend en passant à moins de ${metresText(CONFIG.zone.flight.discoverYd)} de lui.`],
        known,
        id: n.id,
      };
    });
}

/** The icon ids of the docks' marks: not `client.json` ids (the Classic client has no ship icon for a map) but the game's transport sheets cut to 16 px (`ui/dock-icon.ts`, issue #460). */
export const DOCK_IC = { ship: 'dock:ship', zeppelin: 'dock:zeppelin' } as const;
/** Docks closer than this share of the picture's size are one mark. */
const DOCK_MERGE = 0.03;

/** A ride's time: « 1 min 32 s », or « 45 s » under a minute. */
export function rideText(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : tr`${Math.floor(s / 60)} min ${s % 60} s`;
}

/**
 * The boats' and zeppelins' docks of a zone's picture, the hero's side's (issue #416): docks of one name, or under `DOCK_MERGE` of the picture apart, are one mark whose lines
 * are each crossing and its ride time. Read-only: nothing travels from a dock.
 */
export function zoneDocks(app: App, zd: ZoneDef): (MapMark & { ic: string; dests: string[]; ship: boolean })[] {
  const g = app.game;
  const ex = zd.extent;
  if (!ex) return [];
  const side = sideOf(g);
  const docks: { name: string; at: [number, number]; uv: [number, number]; dest: string; kind: 'ship' | 'zeppelin'; ms: number }[] = [];
  for (const t of g.content.transports ?? []) {
    if (t.side && t.side !== side) continue;
    for (const i of [0, 1] as const) {
      const d = t.docks[i];
      if (d.map !== ex.map) continue;
      const [u, v] = placeOn(ex.box, d.at);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      docks.push({ name: d.name, at: [d.at[0], d.at[1]], uv: [u, v], dest: t.docks[1 - i].name, kind: t.kind, ms: t.rideMs[i] });
    }
  }
  const groups: (typeof docks)[] = [];
  for (const d of docks) {
    const into = groups.find((grp) => grp.some((o) => o.name === d.name || Math.hypot(o.uv[0] - d.uv[0], o.uv[1] - d.uv[1]) < DOCK_MERGE));
    if (into) into.push(d);
    else groups.push([d]);
  }
  return groups.map((grp) => {
    const ship = grp.some((d) => d.kind === 'ship');
    const sorted = [...grp].sort((a, b) => (a.dest < b.dest ? -1 : a.dest > b.dest ? 1 : 0));
    return {
      kind: 'dock' as const,
      ic: ship ? DOCK_IC.ship : DOCK_IC.zeppelin,
      at: grp[0].at,
      title: grp[0].name,
      lines: sorted.map((d) => tr`${d.kind === 'ship' ? tr('Bateau') : tr('Zeppelin')} vers ${d.dest} · ${rideText(d.ms)}`),
      dests: sorted.map((d) => d.dest),
      ship,
    };
  });
}

/** The marks the layer draws over a zone's picture: the hero's own zone, its landmarks and quests (the flight masters are the nodes', known or not); any other zone, its flight masters alone. */
function layerMarks(app: App, zd: ZoneDef): LayerMark[] {
  const g = app.game;
  const own = zd.id === g.player.zone && g.mode === 'zone';
  // The fights met on the route (#481, step 12): the sword where each is, never every spawn of the zone.
  const met = own ? routeMetNodes(g).map((n): MapMark => ({ kind: 'met', ic: 'objPack', at: n.at, title: MARK_NAME.met, lines: [tr('Un monstre te voit passer ici.')], mob: n.mob, point: n.point })) : [];
  // The moments ahead (#482): the client's star where a rare or a node of the route could stop the walk (the tooltip adds how far it is).
  const moments = own ? momentsAhead(g).map((m): MapMark => ({ kind: 'moment', ic: 'raidStar', at: m.at, title: MARK_NAME.moment, lines: [m.name] })) : [];
  // Another zone shows its quests too (the trip, then the order); its flight masters and docks are the nodes' and the transports'.
  const quests = zoneMapMarks(g, undefined, zd.id).filter((m) => m.ic && m.kind !== 'flight' && (own || (zd.id !== g.player.zone && (m.kind === 'giver' || m.kind === 'ender' || m.kind === 'objective'))));
  return [...quests, ...met, ...moments, ...zoneFlights(app, zd), ...zoneDocks(app, zd)];
}

/** Each kind's height on the picture (screen pixels; an icon is drawn at a whole multiple of its own side, so the 10-px star is drawn at 20: at 14 it came out 10 and was lost on the green map, #531). */
const MARK_PX: Record<MarkKind, number> = { inn: 14, flight: 16, vendor: 12, graveyard: 0, giver: 18, ender: 18, incomplete: 18, objective: 14, dock: 16, met: 12, moment: 20, emissary: 16 };
/** The destination's icon, a little bigger than the marks it may sit on. */
const DEST_PX = 18;

/** The three strokes of the path ahead, in the order the layer holds them. */
const SEGS: SegKind[] = ['land', 'water', 'ride'];

let shown = '';
let lastHeading = 0;
let legendAt = 0;

/** A mark's own « ! » and « ? » stand taller than wide, the others are square: each at its own height, its width following. A dock's is its transport's thumbnail. */
const icon = (id: string, px: number): string =>
  id.startsWith('dock:') ? dockIcon(id.slice(5) as DockKind, px) : id === 'questAvailable' || id === 'questComplete' || id === 'questIncomplete' ? imTall(id, px) : imWhole(id, px);

/** The tooltip of a mark: its title, its lines, and how far it is from the hero. */
export function markTip(app: App, m: Pick<MapMark, 'title' | 'lines' | 'at'>, lines: readonly string[] = m.lines): string {
  const here = heroPlace(app.game)?.at;
  const d = here ? Math.hypot(here[0] - m.at[0], here[1] - m.at[1]) : null;
  return (
    `<div style="color:${TONE.gold};font-weight:700;font-size:14px">${esc(m.title)}</div>` +
    lines.map((l) => `<div>${esc(l)}</div>`).join('') +
    (d === null ? '' : `<div style="color:${TONE.dim}">${tr`À ${metresText(d)} de toi`}</div>`)
  );
}

/** What a click on a layer mark does: an order of the map (the hero's zone), else a learned master's taxi, else nothing. `lines` go under the mark's own in the tooltip. */
function markAction(app: App, zd: ZoneDef, m: LayerMark): { go: string | null; order: ReturnType<typeof orderAction>['ask']; lines: string[]; ordered: boolean } {
  const g = app.game;
  const asked = !!g.zone.travel && g.zone.travel.to !== g.player.zone;
  // The trip asked from this zone is cancelled by a click on a master (the sim's own toggle), as before.
  if (m.kind === 'flight' && (zd.id !== g.player.zone || asked)) {
    const a = flightAction(app, zd, !!m.known);
    return { go: a.go, order: null, lines: a.lines, ordered: false };
  }
  const o = orderAction(app, zd, m);
  if (o.ask) return { go: null, order: o.ask, lines: [...m.lines, ...o.lines], ordered: !!g.player.mapOrder && sameOrder(g.player.mapOrder, o.ask) };
  if (m.kind === 'flight') {
    const a = flightAction(app, zd, !!m.known);
    return { go: a.go, order: null, lines: a.lines, ordered: false };
  }
  // A mark that takes no order (a vendor, a graveyard, a dock, a star) says so, as it doesn't look clickable either.
  return { go: null, order: null, lines: [...m.lines, tr('Pas d’ordre sur cette icône.')], ordered: false };
}

/** The overlay's marks, as HTML (placed by fractions of the picture, centred on their point), and a signature of what they say. */
function marksHTML(app: App): { html: string; sig: string; marks: LayerMark[] } {
  const zd = shownZone(app);
  const box = zd.extent!.box;
  const marks = layerMarks(app, zd);
  const goOf: string[] = [];
  const html = marks
    .map((m, i) => {
      const [u, v] = placeOn(box, m.at);
      const outside = u < 0 || u > 1 || v < 0 || v > 1;
      const a = markAction(app, zd, m);
      const go = a.go;
      goOf[i] = (go ?? '') + (a.order ? `>${a.ordered ? '*' : ''}` : '');
      return outside ? '' : `<i class="wmk ${m.kind}${m.kind === 'flight' ? (m.known ? ' known' : ' unknown') : ''}${go || a.order ? ' go' : ''}${a.ordered ? ' ordered' : ''}"${go ? ` data-travel="${esc(go)}"` : ''}${a.order ? ` data-order="${i}"` : ''} data-mk="${i}" style="left:${(u * 100).toFixed(2)}%;top:${(v * 100).toFixed(2)}%">${icon(m.ic!, MARK_PX[m.kind])}</i>`;
    })
    .join('');
  return { html, sig: `${zd.id}|` + marks.map((m, i) => `${m.kind}${m.at}${m.known ?? ''}${goOf[i]}${m.lines.join('|')}`).join(';'), marks };
}

/** The zone whose picture the layer is over: the picked one. */
const shownZone = (app: App): ZoneDef => zoneById(app.game.content, app.ui.mapSel ?? '') ?? app.game.zoneDef();

/** The picture-sized layer over the zone's map: the marks, the line to the destination, the destination and the hero's arrow. */
function build(app: App, layer: HTMLElement): void {
  const arrow = art('mapArrow');
  const { html, sig } = marksHTML(app);
  shown = sig;
  layer.innerHTML =
    `<svg class="wmline" width="100%" height="100%"><path class="wml route" d=""></path><path class="wml crossing" d=""></path><path class="wml land" d=""></path><path class="wml water" d=""></path><path class="wml ride" d=""></path></svg>` +
    `<div class="wmmarks">${html}</div>` +
    `<i class="wmk wmdest" hidden></i>` +
    `<img class="wmhero" src="${arrow.url}" width="${arrow.width * 2}" height="${arrow.height * 2}" alt="">`;
  layer.onpointerover = (e) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.wmk[data-mk]') : null;
    if (!el) return;
    const m = layerMarks(app, shownZone(app))[Number(el.dataset.mk)];
    if (!m) return;
    const zd = shownZone(app);
    placeTip(markTip(app, m, markAction(app, zd, m as LayerMark).lines), el);
  };
  // A click on a mark that orders something sends the order (the sim cancels on a second click on the same mark).
  layer.onclick = (e) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.wmk[data-order]') : null;
    if (!el) return;
    const zd = shownZone(app);
    const m = layerMarks(app, zd)[Number(el.dataset.order)];
    const ask = m ? markAction(app, zd, m).order : null;
    if (ask) app.send({ type: 'mapOrder', order: ask });
  };
  layer.onpointerout = (e) => {
    if (e.target instanceof Element && e.target.closest('.wmk')) hideTip();
  };
}

/**
 * Fills the layer over the zoomed picture (`bindMap` calls it once the canvas is sized): the hero's zone with its marks and the flight masters, any other zone with its flight masters; empty for a zone with no extent or a
 * game in a dungeon. The layer takes the canvas's displayed box.
 */
export function bindMapMarks(app: App, cv: HTMLCanvasElement): HTMLElement | null {
  const layer = document.getElementById('wmmk');
  if (!layer) return null;
  const g = app.game;
  const on = g.mode === 'zone' && !!shownZone(app).extent && app.ui.mapZoom;
  layer.hidden = !on;
  layer.style.width = cv.style.width;
  layer.style.height = cv.style.height;
  if (!on) {
    layer.innerHTML = '';
    shown = '';
    renderMapLive(app);
    return layer;
  }
  build(app, layer);
  renderMapLive(app);
  return layer;
}

/** The arrow, the dotted line and the destination follow the hero (called each frame; nothing while the window is shut or on another zone). */
export function renderMapLive(app: App): void {
  // The legend under the zone's facts: rewritten when its words change (the yards left change with each step: four times a second at most).
  const leg = document.getElementById('wmleg');
  // « Auberge … » and « Maître de vol … » in the legend are their nearest mark's own click: the order, without hunting for an
  // icon that a quest mark may cover (a tester gave up on the inn, 2026-12-21). On the press: the legend is rewritten as the hero walks.
  if (leg && !leg.onpointerdown)
    leg.onpointerdown = (e) => {
      const kind = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-near]')?.dataset.near : undefined;
      const here = heroPlace(app.game)?.at;
      if (!kind || !here) return;
      const zd = app.game.zoneDef();
      const far = (m: LayerMark): number => Math.hypot(m.at[0] - here[0], m.at[1] - here[1]);
      const m = layerMarks(app, zd).filter((x) => x.kind === kind).sort((a, b) => far(a) - far(b))[0];
      const ask = m ? markAction(app, zd, m).order : null;
      if (ask) app.send({ type: 'mapOrder', order: ask });
    };
  const now = performance.now();
  if (leg && (!leg.dataset.h || now - legendAt > 250)) {
    legendAt = now;
    const html = legendHTML(app);
    if (leg.dataset.h !== html) {
      leg.dataset.h = html;
      leg.innerHTML = html;
    }
  }
  const layer = document.getElementById('wmmk');
  if (!layer || layer.hidden || !layer.firstChild) return;
  const g = app.game;
  // Another zone's picture: its flight masters alone, the hero's arrow and his walk are not on it.
  if (shownZone(app).id !== g.player.zone) {
    if (marksHTML(app).sig !== shown) build(app, layer);
    layer.querySelector<HTMLElement>('.wmhero')!.hidden = true;
    return;
  }
  const ex = g.zoneDef().extent;
  const place = heroPlace(g);
  if (!ex || !place) return;
  const { sig } = marksHTML(app);
  if (sig !== shown) build(app, layer);
  layer.querySelector<HTMLElement>('.wmhero')!.hidden = false;

  const W = layer.clientWidth;
  const H = layer.clientHeight;
  const [u, v] = placeOn(ex.box, place.at);
  const hero = layer.querySelector<HTMLElement>('.wmhero')!;
  if (place.heading) {
    const [px, py] = pictureStep(ex.box, place.heading[0], place.heading[1], W, H);
    if (Math.hypot(px, py) > 0.01) lastHeading = Math.atan2(px, -py);
  }
  hero.style.left = `${(u * W).toFixed(1)}px`;
  hero.style.top = `${(v * H).toFixed(1)}px`;
  hero.style.transform = `translate(-50%,-50%) rotate(${lastHeading}rad)`;
  hero.classList.toggle('ghost', place.ghost);
  // The route of the outing, under the walk's own line and the marks (#481, step 12).
  // Its ferry crossings are dashed, as the walk's own: no solid stroke over water the hero does not swim.
  const line = routePath(g);
  const px = (p: readonly number[]): string => {
    const [pu, pv] = placeOn(ex.box, p);
    return `${(pu * W).toFixed(1)} ${(pv * H).toFixed(1)}`;
  };
  let rd = '';
  line.boats.forEach((boat, i) => {
    if (!boat) rd += `${!i || line.boats[i - 1] ? `M${px(line.pts[i])}` : ''}L${px(line.pts[i + 1])}`;
  });
  const cd = crossingsOf(line).map(([a, b]) => `M${px(a)}L${px(b)}`).join('');
  layer.querySelector<SVGPathElement>('.wml.route')?.setAttribute('d', rd);
  layer.querySelector<SVGPathElement>('.wml.crossing')?.setAttribute('d', cd);
  const dest = destination(g);
  const paths = SEGS.map((k) => layer.querySelector<SVGPathElement>(`.wml.${k}`)!);
  const mark = layer.querySelector<HTMLElement>('.wmdest')!;
  if (!dest) {
    for (const p of paths) p.setAttribute('d', '');
    mark.hidden = true;
    return;
  }
  // The destination is pinned inside the picture: one in the next zone sits on its edge.
  const [ru, rv] = placeOn(ex.box, dest.at);
  const du = Math.min(1, Math.max(0, ru));
  const dv = Math.min(1, Math.max(0, rv));
  // The path still to walk, a stretch of each kind in its own stroke; the walked part is not drawn (the arrow is where it is). No path: the line to the destination.
  const pts = place.ahead ? place.ahead.pts : [place.at, dest.at];
  const kinds: SegKind[] = place.ahead ? place.ahead.kinds : ['land'];
  const d: Record<SegKind, string> = { land: '', water: '', ride: '' };
  let pen: SegKind | null = null;
  pts.forEach((p, i) => {
    const [pu, pv] = placeOn(ex.box, p);
    const xy = `${(pu * W).toFixed(1)} ${(pv * H).toFixed(1)}`;
    if (i === 0) return;
    const kind = kinds[i - 1] ?? 'land';
    if (pen !== kind) {
      const [qu, qv] = placeOn(ex.box, pts[i - 1]);
      d[kind] += `M${(qu * W).toFixed(1)} ${(qv * H).toFixed(1)}`;
      pen = kind;
    }
    d[kind] += `L${xy}`;
  });
  SEGS.forEach((k, i) => paths[i].setAttribute('d', d[k]));
  mark.hidden = !dest.ic;
  if (dest.ic) {
    if (mark.dataset.ic !== dest.ic) {
      mark.dataset.ic = dest.ic;
      mark.innerHTML = icon(dest.ic, DEST_PX);
    }
    mark.style.left = `${(du * 100).toFixed(2)}%`;
    mark.style.top = `${(dv * 100).toFixed(2)}%`;
  }
}

/** One legend line: the client's icon (or none) and its words. */
const row = (ic: string | null, text: string, color?: string): string =>
  `<div class="mzl2"${color ? ` style="color:${color}"` : ''}><span class="mzic">${ic ? icon(ic, ic.startsWith('taxi') ? 16 : 12) : ''}</span><span>${esc(text)}</span></div>`;

/** A wrapping line never parts a number from its unit, nor the minutes from their seconds. */
const unbroken = (text: string): string => text.replace(/(\d|\bmin) (?=\d|(?:m|min|s)(?![\p{L}]))/gu, '$1\u00a0');

/** The nearest mark of a kind to the hero, with its distance: « Auberge 141 m ». */
function nearest(marks: readonly MapMark[], kind: MarkKind, from: readonly number[]): string | null {
  let bd = Infinity;
  for (const m of marks) if (m.kind === kind) bd = Math.min(bd, Math.hypot(m.at[0] - from[0], m.at[1] - from[1]));
  return bd < Infinity ? `${SHORT[kind]} ${metresText(bd)}` : null;
}

/** The legend's flight master row: the zone's own masters as the map draws them (the taxi icon, white or gray as the nearest one is learned or not), null when the zone has none of his side's to draw (the legend then falls back on the winged boot and the nearest landmark). */
function nearestFlight(app: App, from: readonly number[]): { ic: string; text: string } | null {
  const masters = zoneFlights(app, app.game.zoneDef());
  let best: (typeof masters)[number] | null = null;
  let bd = Infinity;
  for (const m of masters) {
    const d = Math.hypot(m.at[0] - from[0], m.at[1] - from[1]);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best ? { ic: best.ic, text: `${SHORT.flight} ${metresText(bd)}` } : null;
}

/** The legend's dock row: the nearest dock of the hero's zone, the kind of boat and where it goes (« Bateau vers Teldrassil, Menethil Harbor · 312 m »); null when the zone has no dock of his side. */
export function dockLegend(app: App, from: readonly number[]): { ic: string; text: string } | null {
  let best: ReturnType<typeof zoneDocks>[number] | null = null;
  let bd = Infinity;
  for (const m of zoneDocks(app, app.game.zoneDef())) {
    const d = Math.hypot(m.at[0] - from[0], m.at[1] - from[1]);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best ? { ic: best.ic, text: tr`${best.ship ? tr('Bateau') : tr('Zeppelin')} vers ${best.dests.join(', ')} · ${metresText(bd)}` } : null;
}

/** The legend's short words for the places round the hero. */
const SHORT: Partial<Record<MarkKind, string>> = { inn: tr('Auberge'), flight: tr('Maître de vol'), vendor: tr('Marchand'), graveyard: tr('Cimetière') };
const KIND_IC: Partial<Record<MarkKind, string>> = { inn: 'townInn', flight: 'townFlight', vendor: 'roadMeal' };

/**
 * The window's legend for the hero's zone, readable with no hover: where the hero is going and how far, how many quests are to take, to hand in and to work
 * (each with its own icon), the nearest inn, flight master, food vendor and graveyard from where the hero stands. '' for another zone, a dungeon or a world with no positions.
 */
export function legendHTML(app: App): string {
  const g = app.game;
  const ex = g.zoneDef().extent;
  const place = ex && g.mode === 'zone' ? heroPlace(g) : null;
  if (!place) return '';
  const marks = zoneMapMarks(g);
  const count = (k: MarkKind): number => new Set(marks.filter((m) => m.kind === k).flatMap((m) => m.lines)).size;
  const dest = destination(g);
  const lines: string[] = [];
  // (The walk's line without the stretch under way: it would be cut at the panel's edge; the next line says it.)
  const first = row(dest?.ic ?? null, dest ? unbroken(walkLine({ ...dest.walk, seg: undefined })) : tr('Tu ne marches pas : combat, repos ou pause.'), dest ? TONE.gold : TONE.dim);
  // The walk's line wraps rather than ending in « … ».
  lines.push(first.replace('class="mzl2"', 'class="mzl2 mzwrap"'));
  // What the path is made of when it is not plain land, and what the hero is on now: a swim, a lift (the line's blue dots and long dashes on the map). It may take two lines.
  // (A walk on a boat or at its dock says so in the line above already: not twice.)
  const note = dest ? [place.seg === 'water' ? tr('À la nage') : place.seg === 'ride' && !dest.walk.ride ? (place.boat ? (place.boat.boarding ? tr`En attente du bateau pour ${place.boat.dock}` : tr`En bateau vers ${place.boat.dock}`) : tr('Dans l’ascenseur')) : '', pathNote(place.ahead)].filter(Boolean).join(' · ') : '';
  if (note) lines.push(row(null, note, TONE.gold).replace('class="mzl2"', 'class="mzl2 mzwrap"'));
  const quests: string[] = [];
  const part = (ic: string, text: string): number => quests.push(`<span class="mzn2">${icon(ic, 12)}${esc(text)}</span>`);
  if (count('giver')) part('questAvailable', tr`${count('giver')} à prendre`);
  if (count('ender')) part('questComplete', tr`${count('ender')} à rendre`);
  if (count('incomplete')) part('questIncomplete', tr`${count('incomplete')} en cours`);
  if (count('objective')) part('objPack', tr`${count('objective')} objectif${pl(count('objective'))}`);
  // The route of the outing: its line, the fights on the way, the objectives and the hand-ins it goes through.
  if (routeLine(g).length > 1) lines.push(`<div class="mzl2 mzwrap mzroute"><span class="mzn2"><i class="mzrt"></i>${tr`itinéraire`}</span><span class="mzn2">${tr`${icon('objPack', 12)}combat sur le chemin`}</span><span class="mzn2">${tr`${icon('objPack', 12)}objectif`}</span><span class="mzn2">${tr`${icon('questComplete', 12)}à rendre`}</span>${momentsAhead(g).length ? `<span class="mzn2">${tr`${icon('raidStar', 12)}moment`}</span>` : ''}</div>`);
  lines.push(`<div class="mzl2">${quests.length ? quests.join('') : esc(tr('Aucune quête à placer ici.'))}</div>`);
  // The nearest of each, two to a line (the panel has room for four lines in all; the names are on the marks' tooltips).
  const near: [string | undefined, string, string][] = [];
  for (const k of ['inn', 'flight', 'vendor', 'graveyard'] as const) {
    // The flight master is drawn on the map by its taxi icon, so the legend shows that one (the nearest master's state).
    const f = k === 'flight' ? nearestFlight(app, place.at) : null;
    const t = f ? f.text : nearest(marks, k, place.at);
    // (An inn and a flight master take an order: their words are a button.)
    if (t) near.push([f ? f.ic : KIND_IC[k], t, k === 'inn' || k === 'flight' ? k : '']);
  }
  for (let i = 0; i < near.length; i += 2) lines.push(`<div class="mzl2 mzpair">${near.slice(i, i + 2).map(([ic, t, go]) => `<span class="mzn2"${go ? tr` data-near="${go}" title="Clic : y envoyer ton héros"` : ''}>${ic ? icon(ic, ic.startsWith('taxi') ? 16 : 12) : '<span class="mzic"></span>'}${esc(t)}</span>`).join('')}</div>`);
  const dk = dockLegend(app, place.at);
  if (dk) lines.push(row(dk.ic, dk.text).replace('class="mzl2"', 'class="mzl2 mzwrap"'));
  return lines.join('');
}

/** The smallest hover area of a minimap mark, in screen pixels (the nodes' icons are 10 px tall). */
const MINIMAP_HIT_PX = 12;

/**
 * Hovering a mark of the minimap names it in the zone map's tooltip (#539): the marks the last frame drew are the hover areas (`minimapHits`, tested on the pointer's
 * place, so nothing is rebuilt as the hero moves and a click goes to the canvas as before: the minimap gives no order, #494).
 */
export function initMinimapTips(app: App): void {
  const mm = document.getElementById('mm');
  if (!mm) return;
  let on = '';
  mm.addEventListener('pointermove', (e) => {
    const { hits, px } = minimapHits();
    const r = mm.getBoundingClientRect();
    // The canvas sits inside the 3-px border, shown 112 px wide under the screen's scale.
    const s = r.width / mm.offsetWidth;
    const k = px / mm.clientWidth;
    const x = ((e.clientX - r.left) / s - mm.clientLeft) * k;
    const y = ((e.clientY - r.top) / s - mm.clientTop) * k;
    const reach = (MINIMAP_HIT_PX / 2) * k;
    let hit = null;
    for (let i = hits.length - 1; i >= 0 && !hit; i--) {
      const h = hits[i];
      if (Math.abs(x - h.x) <= Math.max(h.w / 2, reach) && Math.abs(y - h.y) <= Math.max(h.h / 2, reach)) hit = h;
    }
    const key = hit ? `${hit.tip.title}|${hit.tip.at}` : '';
    if (key === on) return;
    on = key;
    if (hit) placeTip(markTip(app, hit.tip), mm);
    else hideTip();
  });
  mm.addEventListener('pointerleave', () => {
    if (on) hideTip();
    on = '';
  });
}

/** A logout tears the screen down (ui/life.ts). */
onLifeEnd(() => {
  shown = '';
  lastHeading = 0;
  legendAt = 0;
});

