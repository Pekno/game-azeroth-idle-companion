import { pl, tr } from '../i18n/index.ts';
import { art, artCanvas, type Art } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import { isEliteRank, type ZoneDef } from '../content/types.ts';
import { zoneById } from '../content/index.ts';
import { zoomFrom } from '../fx/anim.ts';
import { drawWorldMap, drawZoneMap, heroPin, zoneAt, zoneCenters } from '../render/world-map.ts';
import { bindMapMarks, renderMapLive, zoneFlights } from './map-marks.ts';
import { gearDamageVs } from '../sim/items.ts';
import { underGeared, zoneCon as gearCon, zoneGs, type Con } from '../sim/levels.ts';
import { collectionOf, rareKnown, rareLeft, zoneRares } from '../sim/rares.ts';
import { factionOfZone, factionPoints, ofName, reputationRank } from '../sim/reputation.ts';
import { durationText } from '../sim/text.ts';
import { territory, territoryLabel, type Territory } from '../sim/pvp.ts';
import { zoneProgress } from '../sim/zone.ts';
import { closeButton, columnTabs, rowGlow, scrollWell, type Columns } from './frame.ts';
import { $, at, cap, cbx, CON_COLOR, conLevel, esc, imPx, FACTION_COLOR, FRAME_K, gsColor, imWhole, repBar, standingText } from './kit.ts';
import type { App } from './types.ts';
import { onLifeEnd } from './life.ts';
import { hideTip, placeTip } from './tooltip.ts';
import { orderLabel } from '../sim/zone/order.ts';
import { panelAction, roadOf, tripLine } from './map-travel.ts';
import { clampView, DRAG_PX, panBy, VIEW_1, zoomAt, zoomLabel, type MapView } from './map-zoom.ts';

/*
 * The world map window (M), on the client's world map frame: the world map picture with every zone tinted in its
 * difficulty color, and beside it the zones with their level band and the quests done there. Pick one on the map or in
 * the list: the map zooms in on its own picture (right click or « ◂ Monde » zooms back out), and a click on a learned flight
 * master's icon of the zoomed map sends the travel command and closes the window (the flight leaves from the Town: sim zone.ts; ui/map-travel.ts).
 */

/** The box the map canvas is scaled into: the world map picture, its pixels doubled. */
const ART_BOX = { w: 600, h: 400 };

const DIFFICULTY: Record<Con, string> = {
  gray: tr('Trop facile pour toi : plus aucune XP ici.'),
  green: tr('Facile : l’XP y baisse déjà.'),
  yellow: tr('À ton niveau.'),
  orange: tr('Difficile : des monstres plus forts que toi.'),
  red: tr('Très dangereux à ton niveau.'),
};

/**
 * A zone's difficulty for the hero (levels.ts zoneCon): the con of the level it counts at for them (gray once its top
 * is gray), a step harder when their gear score is under 70 % of what the zone recommends.
 */
const zoneCon = (app: App, z: ZoneDef): Con => gearCon(app.game.player.level, z, app.game.gearScore());

const GEAR_TIP = tr('Un équipement vert complet du niveau moyen de la zone. Ton équipement réduit les coups que tu prends ; passé le niveau 20, loin en dessous, la zone compte comme plus difficile.');

/** How much harder than with the recommended gear the zone's monsters will hit the hero (gearK), « » when no different. */
function hitText(app: App, z: ZoneDef): string {
  const g = app.game;
  const d = Math.round(gearDamageVs(g.player, z, g.content) * 100);
  return d > 0 ? tr` : les monstres frapperont +${d} %` : d < 0 ? tr` : les monstres frapperont ${d} %` : '';
}

/** The hero's score against a zone's, in red only where it weighs (levels.ts underGeared: past level 20), gold once reached. */
const zoneGsColor = (app: App, z: ZoneDef): string => {
  const gs = app.game.gearScore();
  return gsColor(gs, zoneGs(z), underGeared(gs, z));
};

/**
 * The zone's « Équipement conseillé » (a full green doll of its middle level) beside the hero's score, and what it
 * means: how much harder the monsters hit than with it (gearK), in red when that makes the zone harder (zoneGsColor).
 */
function gearLine(app: App, z: ZoneDef): string {
  const gs = app.game.gearScore();
  return `<div class="mzi mzg" title="${esc(GEAR_TIP)}">${tr`Équipement conseillé : ${zoneGs(z)} · le tien :`} <b style="color:${zoneGsColor(app, z)}">${gs}</b>${esc(hitText(app, z))}</div>`;
}

/** The list's « Équip. » cell: the zone's recommended score in the hero's color for it (muted once the zone is gray). */
function gsCell(app: App, z: ZoneDef): string {
  const gs = app.game.gearScore();
  const rec = zoneGs(z);
  const col = zoneCon(app, z) === 'gray' ? 'var(--muted)' : zoneGsColor(app, z);
  return `<span class="mzgs" style="color:${col}" title="${esc(tr`Équipement conseillé : ${rec} · le tien : ${gs}${hitText(app, z)}`)}">${rec}</span>`;
}

const selected = (app: App): ZoneDef => zoneById(app.game.content, app.ui.mapSel ?? '') ?? app.game.zoneDef();

/** A zone's faction rank for the hero, in its color (« Honoré »), or « — » for a zone without a faction: the list's column. */
function repCell(app: App, z: ZoneDef): string {
  const f = factionOfZone(app.game, z);
  if (!f) return '<span class="mzr" title="' + tr('Pas de faction dans cette zone') + '">—</span>';
  const r = reputationRank(factionPoints(app.game, f.id));
  return `<span class="mzr" style="color:${FACTION_COLOR[r.id]}" title="${esc(cap(f.name))}">${r.name}</span>`;
}

/** The picked zone's faction and the hero's standing with it (« Honoré 12 340 / 21 000 »), or that it has none. */
function factionLine(app: App, z: ZoneDef): string {
  const f = factionOfZone(app.game, z);
  if (!f) return `<div class="mzi">${tr`Faction : aucune`}</div>`;
  const pts = factionPoints(app.game, f.id);
  const tip = tr`Ses quêtes et ses monstres font ta réputation auprès ${ofName(f.name)} ; son émissaire, en ville, vend selon ton rang.`;
  return `<div class="mzi mzf" title="${esc(tip)}">${tr`Faction : ${esc(cap(f.name))} ·`} <b style="color:${FACTION_COLOR[reputationRank(pts).id]}">${esc(standingText(pts))}</b>${repBar(pts, 'mzbar')}</div>`;
}

/**
 * The picked zone's rares, after its quests (« · Rares : 3/7 », gold once the collection is complete): the count is known,
 * a rare's name once the hero has killed it (« ? » for the others), in the tooltip with the ones away and when they are
 * back. Nothing for a zone without rares.
 */
function raresLine(app: App, z: ZoneDef): string {
  const g = app.game;
  const rares = zoneRares(z);
  if (!rares.length) return '';
  const c = collectionOf(g, z);
  const f = factionOfZone(g, z);
  const names = rares
    .map((m) => (rareKnown(g, m) ? m : null))
    .sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1))
    .map((m) => {
      if (!m) return '?';
      const left = rareLeft(g.player, m);
      return `${m.name}${left ? tr` (absent, de retour dans ≈ ${durationText(left)})` : ''}`;
    });
  const tip = [
    tr`Les rares ${ofName(z.name)} : un rare abattu ne revient qu’après un long moment ; son nom n’est connu qu’une fois abattu.`,
    ...names,
    c.done ? tr('Collection complète.') : tr`Abats-les tous : une bourse${f ? tr` et un présent ${ofName(f.name)}` : ''}.`,
  ].join('\n');
  return ` · <span class="mzrare" title="${esc(tip)}">${tr`Rares :`} <b style="color:${c.done ? 'var(--gold)' : 'inherit'}">${c.got}/${c.total}</b>${c.done ? tr(', collection complète') : ''}</span>`;
}

/** The picture under the world map grid (every world has one: the asset tests check it). */
const worldArt = (app: App): HTMLCanvasElement => artCanvas(app.game.content.worldMap.art!);

/** Where the next zoom-in grows from (fractions of the canvas), consumed by the next draw. */
let zoomOrigin: [number, number] | null = null;

/** The zone map's zoom (issue #501): the factor and the picture's offset in the frame's pixels, and the picture's size at ×1. UI state only, never in the markup (renderWin's key). */
let view: MapView = VIEW_1;
let base = { w: 0, h: 0 };

/** Back to ×1: another zone, the world, the window opening, a logout. */
export function resetMapView(): void {
  view = VIEW_1;
}

/** Puts the zoom on the picture and its marks, the factor and the buttons, and re-lays out the arrow and the path. */
function applyView(app: App): void {
  const cv = document.getElementById('wmapc') as HTMLCanvasElement | null;
  const layer = document.getElementById('wmmk');
  if (!cv || !layer || !base.w) return;
  view = clampView(view, base.w, base.h);
  for (const el of [cv, layer]) {
    el.style.width = `${base.w * view.k}px`;
    el.style.height = `${base.h * view.k}px`;
    el.style.left = `${view.x}px`;
    el.style.top = `${view.y}px`;
  }
  const lab = document.getElementById('wmzk');
  if (lab) lab.textContent = zoomLabel(view.k);
  const out = document.querySelector<HTMLButtonElement>('[data-mapstep="-1"]');
  const inn = document.querySelector<HTMLButtonElement>('[data-mapstep="1"]');
  if (out) out.disabled = view.k <= 1;
  if (inn) inn.disabled = view.k >= 3;
  document.getElementById('wmclip')?.classList.toggle('zoomed', view.k > 1);
  renderMapLive(app);
}

/** Selects a zone (map or list) and zooms in on its own map. */
export function pickZone(app: App, id: string): void {
  if (id !== app.ui.mapSel || !app.ui.mapZoom) resetMapView();
  app.ui.mapSel = id;
  const m = app.game.content.worldMap;
  if (!app.ui.mapZoom) {
    const at = zoneCenters(m).get(id);
    zoomOrigin = at ? [(at[0] + 0.5) / m.rows[0].length, (at[1] + 0.5) / m.rows.length] : [0.5, 0.5];
  }
  app.ui.mapZoom = true;
}

/** Classic's PvP zone-text colours, read from the hero's side: own green, enemy red, contested orange. */
const TERRITORY_COLOR: Record<Territory, string> = { own: '#1aff1a', enemy: '#ff1a1a', contested: '#ffb300' };

const caption = (app: App, z: ZoneDef): string => {
  const [done, all] = zoneProgress(app.game, z);
  const L = app.game.player.level;
  return `<b>${esc(z.name)}</b> <span style="color:${TERRITORY_COLOR[territory(app.game, z)]}">${territoryLabel(z)}</span> ${tr`· niveau ${conLevel(L, z.minLevel)}–${conLevel(L, z.maxLevel)} · quêtes ${done}/${all}`}`;
};

/**
 * Every zone by level, its band in difficulty colors, its quests done; the hero's marked, the trip's target arrowed;
 * the picked row and the one under the mouse lit by the game's gold bar.
 */
function zoneList(app: App): string {
  const g = app.game;
  const L = g.player.level;
  const sel = selected(app);
  const road = roadOf(app);
  const bar = rowGlow();
  const zones = [...g.content.zones].sort((a, b) => a.minLevel - b.minLevel || a.maxLevel - b.maxLevel || a.name.localeCompare(b.name));
  return zones
    .map((z) => {
      const [done, all] = zoneProgress(g, z);
      const mark = z.id === g.player.zone ? imPx('mapPlayer') : z.id === road ? '→' : '';
      return `<button class="mz${z.id === sel.id ? ' on' : ''}" data-zone="${esc(z.id)}">${bar}<span class="mzm">${mark}</span><span class="mzn" title="${esc(`${z.name} ${territoryLabel(z)}`)}">${esc(z.name)}</span><span class="mzl">${conLevel(L, z.minLevel)}–${conLevel(L, z.maxLevel)}</span>${gsCell(app, z)}<span class="mzq" title="${tr`Quêtes faites`}">${done}/${all}</span>${repCell(app, z)}</button>`;
    })
    .join('');
}

/** A few names of a zone's monsters, an ellipsis when there are more. */
const mobNames = (mobs: readonly { name: string }[], n: number): string => esc(mobs.slice(0, n).map((m) => m.name).join(', ')) + (mobs.length > n ? '…' : '');

/** What « Voyager automatiquement vers la meilleure zone » does (here and in the Aventure window, ui/adventure.ts). */
export const AUTO_TRAVEL_TIP = tr('Tu pars de toi-même, entre deux étapes, pour la zone où tes quêtes et tes combats rapportent le plus');

/** « Voyager automatiquement vers la meilleure zone »: the sim's own trip, wherever the planner finds the work pays best (#356). */
const autoTravelBox = (app: App): string =>
  `<div class="dr mzauto" data-act="autoTravel" title="${AUTO_TRAVEL_TIP}">${cbx(app.game.settings.autoTravel)}<span>${tr`Voyager automatiquement vers la meilleure zone`}</span></div>`;

/** The picked zone: its level and difficulty, quests, monsters, the trip (a click on a learned flight master's icon on the map; « Y aller » or « Rester ici » as a button only where no master can do it), and the auto-travel option. */
function zoneDetail(app: App): string {
  const g = app.game;
  const L = g.player.level;
  const sel = selected(app);
  const [done, all] = zoneProgress(g, sel);
  const con = zoneCon(app, sel);
  const normal = sel.mobs.filter((m) => !isEliteRank(m.rank) && m.rank !== 'rare');
  // The rares are counted on their own line (raresLine): their names are learnt by killing them.
  const special = sel.mobs.filter((m) => m.rank === 'elite');
  const pa = panelAction(app, sel);
  const action =
    pa.kind === 'button'
      ? `<button class="btn" data-travel="${esc(pa.go ?? sel.id)}">${pa.text}</button>`
      : `<span class="mzhere${pa.kind === 'hint' ? ' mzhint' : ''}">${pa.text}</span>`;
  return (
    `<div class="wmd"><div class="mzb"><div class="h mzt">${esc(sel.name)}</div>` +
    `<div class="mzi">${tr`Niveau ${conLevel(L, sel.minLevel)} à ${conLevel(L, sel.maxLevel)} ·`} <span style="color:${CON_COLOR[con]}">${DIFFICULTY[con]}</span></div>` +
    gearLine(app, sel) +
    `<div class="mzi">${tr`Quêtes faites : ${done}/${all}${raresLine(app, sel)}`}</div>` +
    factionLine(app, sel) +
    // Where the hero is going and what stands round it, live (ui/map-marks.ts legendHTML): only on the hero's own zone.
    (sel.id === g.player.zone ? '<div class="mzleg" id="wmleg"></div>' : '') +
    `<div class="mzs">${tr`Monstres : ${mobNames(normal, 6)}${special.length ? tr` · Élites : ${mobNames(special, 4)}` : ''}`}</div>${autoTravelBox(app)}</div>` +
    `<div class="row mza">${action}</div></div>`
  );
}

/**
 * The map's own caption strip, under its picture (issue #356, option A): the picked zone's flight masters (issue #339 step 4): how many the hero has learned (« 1/2 découverts », each master's own taxi dot, white or gray as on the zoomed map) and, for a zone he is not in,
 * the trip as the sim prices it from where he stands (« Trajet : 9 min · foyer → vol → bateau · 18 pa »). A zone with no flight master of his side says so.
 */
function flightsLine(app: App, z: ZoneDef): string {
  const g = app.game;
  const nodes = zoneFlights(app, z);
  const known = nodes.filter((n) => n.known).length;
  const names = nodes.map((n) => `<span class="mzfm ${n.known ? 'known' : 'unknown'}">${imWhole(n.ic, 16)}${esc(n.title)}</span>`).join(' ');
  const fm = nodes.length
    ? `<div class="mzi mzfl">${tr`${imWhole('townFlight', 12)} Maîtres de vol :`} <b style="color:${known === nodes.length ? 'var(--gold)' : 'inherit'}">${known}/${nodes.length}</b> ${tr`découvert${pl(known)} · ${names}`}</div>`
    : '<div class="mzi mzfl">' + tr('Pas de maître de vol de ton camp dans cette zone.') + '</div>';
  if (z.id === g.player.zone || g.mode !== 'zone') return fm;
  const way = tripLine(g, z);
  return `${fm}<div class="mzi mztr">${esc(way)}</div>`;
}

/** The strip's first line while an order is pending (issue #500): its words cut with « … » (the full ones in the game's tooltip) and the red « Annuler » that never shrinks. Empty with no order. */
export function orderStripHTML(app: App): string {
  const o = app.game.player.mapOrder;
  if (!o) return '';
  const label = tr`Ordre : ${orderLabel(app.game, o)}`;
  return `<div class="mzi mzord"><span class="mzol" data-tip="${esc(label)}">${esc(label)}</span><button class="btn red" data-maporder-cancel>${tr`Annuler`}</button></div>`;
}

const HOVER_HINT = tr('Survole une zone, clique pour voir sa carte.');

/** Under the map (on the frame's band): the hovered zone, or the zoomed zone and the way back to the world. */
function captionHTML(app: App): string {
  if (!app.ui.mapZoom) return `<div class="wmcap" id="wmcap">${HOVER_HINT}</div>`;
  const html = caption(app, selected(app));
  const z = selected(app);
  const [done, all] = zoneProgress(app.game, z);
  const L = app.game.player.level;
  const tip = tr`${z.name} ${territoryLabel(z)} · niveau ${conLevel(L, z.minLevel)}–${conLevel(L, z.maxLevel)} · quêtes ${done}/${all}`;
  return `<div class="wmcap wmzbar"><button class="btn" data-mapstep="-1" title="${tr`Zoom arrière`}">−</button><button class="btn" data-mapstep="1" title="${tr`Zoom avant`}">+</button><button class="btn" data-mapzoom="out" title="${tr`Clic droit sur la carte aussi`}">${tr`◂ Monde`}</button><span title="${esc(tip)}">${html}</span></div>`;
}

/* ---------- the game's world map frame ---------- */

/** Screen pixels per pixel of the world map's frame: the map pictures', which show 2 times bigger. */
export const MAP_K = 2;

/** The caption strip's height under the frame, which the zone panel beside it grows by (issue #356): the panel and the strip end on one line. */
const STRIP_H = 150;

/** The zone list's columns, as its rows share their width (main.css .mz): each header's word whole in its column tab. */
const ZONE_COLS: Columns = [
  [tr('Zone'), 0.41],
  [tr('Niv.'), 0.15, tr('Niveau des monstres de la zone')],
  [tr('Éq.'), 0.11, tr('Équipement conseillé : un équipement vert complet du niveau moyen de la zone')],
  ['Qu.', 0.14, tr('Quêtes faites')],
  [tr('Rép.'), 0.19, tr('Réputation : ton rang auprès de la faction de la zone')],
];

/**
 * The world map on the game's frame: its title bar and close button, the hovered or zoomed zone on its ornate band,
 * the map on its parchment. Beside it, a panel in the dialog's border: the zones under the game's column headers,
 * with its scroll bar and the gold bar on the picked one, the dialog's divider, then the picked zone.
 */
export function mapFramed(app: App, f: Art): string {
  const A = f.areas;
  const k = MAP_K;
  const x = art('closeButton');
  const [cx, cy, cw, ch] = A.close;
  // The × at the controls' own scale (FRAME_K), centred on the close area of a frame shown at MAP_K.
  const close = `left:${Math.round((cx + cw / 2) * k - (x.width * FRAME_K) / 2)}px;top:${Math.round((cy + ch / 2) * k - (x.height * FRAME_K) / 2)}px`;
  return (
    `<img class="ufr" src="${f.url}" alt="" style="width:${f.width * k}px;height:${f.height * k}px">` +
    `<div class="ftitle" style="${at(A.title, k)}">${tr`Carte du monde`}</div>` +
    closeButton('wMap', '', close) +
    `<div class="mband" style="${at(A.band, k)}">${captionHTML(app)}</div>` +
    // The clip (issue #501): the picture, its marks and the world pin, which the zone map's zoom moves and grows inside it.
    `<div id="wmclip" class="wmclip" style="${at(A.map, k)}">` +
    `<canvas id="wmapc" style="left:0;top:0"></canvas>` +
    // The hero's zone, when zoomed on: its marks, the hero and its walk over the picture (ui/map-marks.ts).
    `<div id="wmmk" class="wmmk" style="left:0;top:0" hidden></div>` +
    // The hero on the whole-world canvas: an image over it, pixelated (the canvas is smoothed by the screen; issue #411).
    `<img id="wmpin" class="wmhero wmpin" alt="" hidden></div>` +
    // Under the frame, the zone's flight masters and the trip to it: they were the zone detail's tallest lines, which left the list four rows at 1152.
    `<div class="wmstrip" style="left:0;top:${f.height * k + 2}px;width:${f.width * k}px;min-height:${STRIP_H - 2}px">${app.ui.mapZoom ? `${orderStripHTML(app)}<div class="mzi mzgest"><span>${tr`Molette : zoom · Glisser : déplacer`}</span><b id="wmzk">×1</b></div><div class="mzi mzgest"><span>${tr`Clic sur une icône : un ordre (quête, monstre, auberge, vol) · Clic droit : le monde`}</span></div>` : ''}${flightsLine(app, selected(app))}</div>` +
    `<div class="mside" style="left:${f.width * k + 6}px;top:0;height:${f.height * k + STRIP_H}px">` +
    scrollWell('mlist', zoneList(app), `<div class="fcols mcols">${columnTabs(ZONE_COLS)}</div>`) +
    `<div class="mdiv"></div>${zoneDetail(app)}</div>`
  );
}

/** Sizes the canvas and scales it up as pixels to fill the box. */
function fit(cv: HTMLCanvasElement, w: number, h: number, box: { w: number; h: number }): void {
  cv.width = w;
  cv.height = h;
  const k = Math.min(box.w / w, box.h / h);
  cv.style.width = `${Math.round(w * k)}px`;
  cv.style.height = `${Math.round(h * k)}px`;
}

/**
 * Draws the canvas and wires hover and click on it (the list and buttons use the delegated window clicks).
 * `onSelect` re-renders the window after a click picked a zone or zoomed out.
 */
export function bindMap(app: App, onSelect: () => void): void {
  const g = app.game;
  const m = g.content.worldMap;
  const cv = document.getElementById('wmapc') as HTMLCanvasElement | null;
  if (!cv) return;
  const ctx = cv.getContext('2d')!;
  const under = worldArt(app);
  if (app.ui.mapZoom) {
    // The zone's map at the client's resolution, shown as big as the pixel picture doubled; it loads on demand (it is drawn once in).
    const id = selected(app).map!;
    const zoomed = art(id);
    fit(cv, zoomed.width * 2, zoomed.height * 2, ART_BOX);
    cv.classList.add('wnat');
    const paint = (img: HTMLImageElement) => {
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      drawZoneMap(ctx, img, cv.width, cv.height);
    };
    const img = zoneMapNative(id, () => {
      const loaded = zoneMapNative(id);
      if (loaded && cv.isConnected && app.ui.mapZoom) paint(loaded);
    });
    if (img) paint(img);
    base = { w: parseFloat(cv.style.width), h: parseFloat(cv.style.height) };
    $('wmclip').addEventListener('contextmenu', (e) => {
      e.preventDefault();
      resetMapView();
      app.ui.mapZoom = false;
      onSelect();
    });
    const step = (n: number) => {
      view = zoomAt(view, n, base.w / 2, base.h / 2, base.w, base.h);
      hideTip();
      applyView(app);
    };
    document.querySelectorAll<HTMLElement>('[data-mapstep]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.mapstep))));
    document.querySelector('[data-maporder-cancel]')?.addEventListener('click', () => app.send({ type: 'mapOrder', order: null }));
    const ol = document.querySelector<HTMLElement>('.mzol');
    if (ol) {
      ol.addEventListener('pointerover', () => placeTip(esc(ol.dataset.tip ?? ''), ol));
      ol.addEventListener('pointerout', hideTip);
    }
    const clip = $('wmclip');
    // The pointer in the frame's own CSS pixels: the screen's scale is read live from the layout.
    const local = (e: MouseEvent) => {
      const r = clip.getBoundingClientRect();
      const s = r.width / clip.offsetWidth || 1;
      return { px: (e.clientX - r.left) / s, py: (e.clientY - r.top) / s, s };
    };
    clip.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (e.deltaY === 0) return;
        const { px, py } = local(e);
        view = zoomAt(view, e.deltaY < 0 ? 1 : -1, px, py, base.w, base.h);
        hideTip();
        applyView(app);
      },
      { passive: false },
    );
    let drag: { id: number; x: number; y: number; v: MapView; on: boolean } | null = null;
    let swallow = false;
    clip.addEventListener('pointerdown', (e) => {
      swallow = false;
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, v: view, on: false };
    });
    clip.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { s } = local(e);
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.on) {
        if (Math.hypot(dx, dy) / s < DRAG_PX) return;
        drag.on = true;
        clip.classList.add('dragging');
        clip.setPointerCapture(e.pointerId);
        hideTip();
      }
      view = panBy(drag.v, dx / s, dy / s, base.w, base.h);
      applyView(app);
    });
    const drop = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.on) {
        swallow = true;
        clip.classList.remove('dragging');
      }
      drag = null;
    };
    clip.addEventListener('pointerup', drop);
    clip.addEventListener('pointercancel', drop);
    clip.addEventListener(
      'click',
      (e) => {
        if (!swallow) return;
        swallow = false;
        e.stopPropagation();
        e.preventDefault();
      },
      true,
    );
    const layer = bindMapMarks(app, cv);
    if (zoomOrigin) {
      zoomFrom(cv, ...zoomOrigin);
      if (layer && !layer.hidden) zoomFrom(layer, ...zoomOrigin);
    }
    zoomOrigin = null;
    applyView(app);
    return;
  }
  zoomOrigin = null;
  const cols = m.rows[0].length;
  const rows = m.rows.length;
  // One cell per twin pixel of a picture pixel: the picture is drawn at the client's resolution, then scaled into the box.
  const cell = art(m.art!).scale;
  fit(cv, cols * cell, rows * cell, ART_BOX);
  cv.classList.add('wnat');
  // The difficulty colors, translucent over the picture, with the map arrow (render/world-map.ts).
  const fills = new Map(g.content.zones.map((z) => [z.id, CON_COLOR[zoneCon(app, z)]]));
  // The hero's arrow: the client's picture over the canvas (the bitmap's smoothed upscale was the blur of issue #411).
  const arrowArt = art('mapArrow');
  const pinEl = $<HTMLImageElement>('wmpin');
  const place = heroPin(m, g.player.zone, { w: parseFloat(cv.style.width), h: parseFloat(cv.style.height) }, { w: arrowArt.width, h: arrowArt.height });
  pinEl.hidden = !place;
  if (place) {
    pinEl.src = arrowArt.url;
    pinEl.style.cssText = `left:${cv.offsetLeft + place.left}px;top:${cv.offsetTop + place.top}px;width:${place.w}px;height:${place.h}px`;
  }
  let hover: string | null = null;
  const draw = () =>
    drawWorldMap(ctx, m, cell, { fill: (id) => fills.get(id) ?? '#2a3224', current: g.player.zone, selected: selected(app).id, hover, under });
  const cellOf = (e: PointerEvent | MouseEvent): string | null => {
    const r = cv.getBoundingClientRect();
    return zoneAt(m, Math.floor(((e.clientX - r.left) / r.width) * cols), Math.floor(((e.clientY - r.top) / r.height) * rows));
  };
  draw();
  cv.addEventListener('pointermove', (e) => {
    const id = cellOf(e);
    if (id === hover) return;
    hover = id;
    const z = id ? zoneById(g.content, id) : undefined;
    $('wmcap').innerHTML = z ? caption(app, z) : HOVER_HINT;
    cv.style.cursor = z ? 'zoom-in' : 'default';
    draw();
  });
  cv.addEventListener('pointerleave', () => {
    hover = null;
    draw();
  });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('click', (e) => {
    const id = cellOf(e);
    if (!id) return;
    pickZone(app, id);
    onSelect();
  });
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  zoomOrigin = null;
  resetMapView();
});
