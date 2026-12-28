import { locale, tr } from '../i18n/index.ts';
import { achievementIcon, art } from '../assets/index.ts';
import type { AchCat, AchievementDef, AchSub } from '../content/types.ts';
import { achCounts, achPoints, earnedAt, isEarned, progress, recentAch, seriesShown, visibleAch } from '../sim/achievements.ts';
import type { Game } from '../sim/game.ts';
import { bossKills, STAT_CATS, statOf, statsOf, type StatDef, type StatId } from '../sim/stats.ts';
import { thousands } from '../sim/text.ts';
import { closeButton, scrollWell } from './frame.ts';
import { artImg, coins, esc } from './kit.ts';
import type { AchView, App } from './types.ts';
import { onLifeEnd } from './life.ts';

/*
 * The achievements window (Y, the micro menu's shield; the toast opens it on its achievement), on the client's own
 * pieces: the wood border, the header plaque with the points, the categories on their buttons, the rows on the
 * parchment, the statistics on the dragon. Everything at FRAME_K screen pixels per pixel, the shield and the summary's
 * rows at half that (×2), where ×3 does not fit. Two tabs under it: the achievements and the statistics (the guild's
 * are not in the game).
 */

/** The left panel's buttons: the view they open, their label; exploration's two continents hang under it. */
const VIEWS: ReadonlyArray<readonly [AchView, string]> = [
  ['sum', tr('Résumé')],
  ['general', tr('Général')],
  ['quests', tr('Quêtes')],
  ['ek', tr('Exploration')],
  ['dungeons', tr('Donjons & raids')],
  ['reputation', tr('Réputation')],
  ['pvp', tr('JcJ')],
];
const SUBS: ReadonlyArray<readonly [AchView, string]> = [
  ['ek', tr('Royaumes de l’Est')],
  ['kalimdor', tr('Kalimdor')],
];

const isExploration = (v: AchView): boolean => v === 'ek' || v === 'kalimdor';

/** The view that holds an achievement (exploration's by continent). */
export const viewOf = (a: AchievementDef): AchView => (a.cat === 'exploration' ? (a.sub === 'kalimdor' ? 'kalimdor' : 'ek') : a.cat === 'general' || a.cat === 'quests' || a.cat === 'dungeons' || a.cat === 'reputation' || a.cat === 'pvp' ? a.cat : 'general');

const catOf = (v: AchView): [AchCat | undefined, AchSub | undefined] =>
  v === 'sum' ? [undefined, undefined] : v === 'ek' || v === 'kalimdor' ? ['exploration', v] : [v, undefined];

/** « 28/10/26 », the stamp's day; « — » for an unknown one (0: earned in a headless or an old save). */
export const dateText = (ms: number | undefined): string =>
  ms ? new Date(ms).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—';

const img = (id: string, cls = '', style = ''): string => artImg(art(id), cls, style);
/** A piece at `k` screen pixels per pixel (the shield, the summary's rows). */
const imgK = (id: string, k: number, cls = ''): string => {
  const a = art(id);
  return `<img${cls ? ` class="${cls}"` : ''} src="${a.url}" alt="" width="${a.width * k}" height="${a.height * k}">`;
};

/** The achievement's icon in the client's frame, `k` screen pixels per pixel. */
const iconBox = (a: AchievementDef, k: number): string =>
  `<span class="achic k${k}"><img class="achi16" src="${achievementIcon(a.id)}" alt="">${imgK('achf:iconFrame', k, 'achif')}</span>`;

/** The points on the shield, grey while unearned. */
const shield = (a: AchievementDef, earned: boolean, k: number): string =>
  `<span class="achsh k${k}">${imgK(earned ? 'achf:shield' : 'achf:shieldOff', k)}<b>${a.points}</b></span>`;

/** A bar at `share` (0..1): the status bar's texture tinted green under the client's border, the label inside at the left (gold) and the count at the right (white). */
const bar = (share: number, label: string, count: string): string =>
  `<div class="achbar" style="--p:${Math.min(1, Math.max(0, share))}"><i></i><div class="achbl"><span>${label}</span><b>${count}</b></div></div>`;

/** A count (HTML), the bag's coins for the lifetime gold. */
const amount = (a: AchievementDef, n: number): string => (a.crit.t === 'gold' ? coins(n) : thousands(n));

/** What an opened row shows: a list criterion in two columns (a check for the met ones), a count on a bar, else its state. */
function details(g: Game, a: AchievementDef): string {
  const p = progress(g, a);
  if (p.crit) {
    const items = p.crit.map((c) => `<div class="achcr${c.done ? ' ok' : ''}">${c.done ? img('achf:check', 'achck') : '<span class="achck"></span>'}<span>${esc(c.label)}</span></div>`).join('');
    return `<div class="achdt"><div class="achcrs">${items}</div></div>`;
  }
  if (p.of > 1) return `<div class="achdt">${bar(p.done / p.of, '', `${amount(a, Math.min(p.done, p.of))} / ${amount(a, p.of)}`)}</div>`;
  const ok = p.done >= p.of || isEarned(g, a);
  return `<div class="achdt"><div class="achcr${ok ? ' ok' : ''}">${ok ? img('achf:check', 'achck') : '<span class="achck"></span>'}<span>${ok ? tr('Accompli') : tr('Pas encore accompli')}</span></div></div>`;
}

/** The title bar across a card's top (the client's strip, red-brown earned, grey not): the title centred, the day at its right end. */
const titleBar = (a: AchievementDef, date: string): string => `<div class="achtb"><b>${esc(a.title)}</b>${date ? `<em>${date}</em>` : ''}</div>`;

/** An achievement's row (×3): the icon, the title and what it asks, the points and the day it was earned; opened, its criteria under it. */
function row(app: App, a: AchievementDef): string {
  const g = app.game;
  const earned = isEarned(g, a);
  const open = app.ui.achOpen === a.id;
  const p = progress(g, a);
  // Unearned and under way: the count at the title's end.
  const count = !earned && p.of > 1 && p.done > 0 ? `<small class="achn">${amount(a, p.done)} / ${amount(a, p.of)}</small>` : '';
  return (
    `<div class="achit${open ? ' open' : ''}" data-ach="${a.id}"><div class="achrow ${earned ? 'on' : 'off'}">` +
    `${iconBox(a, 3)}<div class="acht">${titleBar(a, earned ? dateText(earnedAt(g, a)) : '')}<span>${esc(a.desc)}</span>${count}</div>` +
    `<div class="achp">${shield(a, earned, 2)}</div></div>${open ? details(g, a) : ''}</div>`
  );
}

/** The summary's compact row (×2), « Hauts faits récents »: the title, what it asks, the day. */
function recentRow(app: App, a: AchievementDef): string {
  return (
    `<div class="achrow achsm on" data-ach="${a.id}">${iconBox(a, 2)}<div class="acht">${titleBar(a, dateText(earnedAt(app.game, a)))}<span>${esc(a.desc)}</span></div>` +
    `<div class="achp">${shield(a, true, 1)}</div></div>`
  );
}

/** « Résumé »: the latest achievements, then the progress overview: the total and a bar per category. */
function summary(app: App): string {
  const g = app.game;
  const recent = recentAch(g, 4);
  const bars: Array<[string, { earned: number; total: number }]> = [
    [tr('Général'), achCounts(g, 'general')],
    [tr('Quêtes'), achCounts(g, 'quests')],
    [tr('Exploration'), achCounts(g, 'exploration')],
    [tr('Donjons & raids'), achCounts(g, 'dungeons')],
    [tr('Réputation'), achCounts(g, 'reputation')],
    [tr('JcJ'), achCounts(g, 'pvp')],
  ];
  const pb = (name: string, c: { earned: number; total: number }) =>
    `<div class="achpb">${bar(c.total ? c.earned / c.total : 0, name, `${c.earned} / ${c.total}`)}</div>`;
  const total = achCounts(g);
  return (
    `<div class="achh">${tr`Hauts faits récents`}</div>` +
    (recent.length ? recent.map((a) => recentRow(app, a)).join('') : '<div class="achnone">' + tr('Aucun haut fait pour l’instant : ton héros n’a encore rien accompli.') + '</div>') +
    `<div class="achh">${tr`Vue d’ensemble de la progression`}</div>` +
    `<div class="achpb tot">${bar(total.total ? total.earned / total.total : 0, tr('Hauts faits obtenus'), `${total.earned} / ${total.total}`)}</div>` +
    `<div class="achgrid">${bars.map(([n, c]) => pb(n, c)).join('')}</div>`
  );
}

/** A category's rows: series shown by their earned ones and the next. */
function category(app: App, v: AchView): string {
  const [cat, sub] = catOf(v);
  const list = seriesShown(app.game, visibleAch(app.game, cat, sub));
  return list.length ? list.map((a) => row(app, a)).join('') : '<div class="achnone">' + tr('Rien ici.') + '</div>';
}

/** « Statistiques »: the category's rows, label and value on the client's stripes; the bosses killed in « Donjons & raids ». */
function statistics(app: App): string {
  const g = app.game;
  const rows: Array<[string, string]> = statsOf(app.ui.achStat as StatDef['cat']).map((s) => [s.label, s.money ? coins(statOf(g, s.id as StatId)) : thousands(statOf(g, s.id as StatId))]);
  if (app.ui.achStat === 'instances') for (const b of bossKills(g)) rows.push([`${b.name} (${instanceName(g, b.inst)})`, thousands(b.kills)]);
  const name = STAT_CATS.find((c) => c.id === app.ui.achStat)?.label ?? '';
  return `<div class="achh">${esc(name)}</div>` + rows.map(([l, v], i) => `<div class="achst${i % 2 ? ' alt' : ''}"><span>${esc(l)}</span><b>${v}</b></div>`).join('');
}

const instanceName = (g: Game, id: string): string => [...g.content.dungeons, ...g.content.raids].find((d) => d.id === id)?.name ?? id;

/** The left panel's buttons. */
function categories(app: App): string {
  const ui = app.ui;
  if (ui.achTab === 'stats') return STAT_CATS.map((c) => `<button class="achcat${ui.achStat === c.id ? ' on' : ''}" data-achstat="${c.id}">${c.label}</button>`).join('');
  const btn = (v: AchView, label: string, on: boolean, sub = false) => `<button class="achcat${on ? ' on' : ''}${sub ? ' sub' : ''}" data-achview="${v}">${label}</button>`;
  return VIEWS.map(([v, label]) => (v === 'ek' ? btn(v, label, isExploration(ui.achView)) + (isExploration(ui.achView) ? SUBS.map(([s, l]) => btn(s, l, ui.achView === s, true)).join('') : '') : btn(v, label, ui.achView === v))).join('');
}

/** The window's tabs, under it. The guild's achievements are not in the game: its tab is greyed. */
function tabs(app: App): string {
  const t = (id: string, label: string) => `<button class="cat ftab${app.ui.achTab === id ? ' on' : ''}" data-achtab="${id}">${label}</button>`;
  return `<div class="ftabs achtabs">${t('ach', tr('Hauts faits'))}<button class="cat ftab off" aria-disabled="true" title="${tr`Hauts faits de guilde (bientôt)`}">${tr`Guilde`}</button>${t('stats', tr('Statistiques'))}</div>`;
}

/** The window: wood, header plaque, the two panels between the metal strips, the corners' ornaments. */
export function achWin(app: App): string {
  const ui = app.ui;
  const pts = achPoints(app.game);
  const body = ui.achTab === 'stats' ? statistics(app) : ui.achView === 'sum' ? summary(app) : category(app, ui.achView);
  const corners = (['tl', 'tr', 'bl', 'br'] as const).map((c) => img('achf:corner', `achco ${c}`)).join('');
  return (
    `<div class="ach">${corners}` +
    `<div class="achhd">${img('achf:plaque', 'achpq')}${img('achf:plaqueRight', 'achpr')}<div class="achpt">${tr`Points de hauts faits`}</div><span class="achbox">${img('achf:pointsBox')}<b>${thousands(pts.earned)}</b></span></div>` +
    closeButton('wAch', 'achx') +
    `<div class="achmt h"></div><div class="achmt v"></div>` +
    `<div class="achl">${categories(app)}<div class="achwm">${imgK('achf:watermark', 2)}</div></div>` +
    `<div class="achr${ui.achTab === 'stats' ? ' st' : ''}">${scrollWell('achs', body)}</div>` +
    `</div>${tabs(app)}`
  );
}

/** What the next render does with the list's scroll: keeps it (a row opened), starts over (another category), or brings the opened row into view. */
let scroll: 'keep' | 'top' | 'open' = 'keep';
export function takeScroll(): 'keep' | 'top' | 'open' {
  const s = scroll;
  scroll = 'keep';
  return s;
}

/** The window's clicks: its categories, its tabs, a row opened or shut. True when the click was one of them. */
export function achClick(app: App, target: Element, rerender: () => void): boolean {
  const ui = app.ui;
  const v = target.closest<HTMLElement>('[data-achview]');
  if (v) {
    ui.achView = v.dataset.achview as AchView;
    ui.achOpen = null;
    scroll = 'top';
    rerender();
    return true;
  }
  const s = target.closest<HTMLElement>('[data-achstat]');
  if (s) {
    ui.achStat = s.dataset.achstat!;
    scroll = 'top';
    rerender();
    return true;
  }
  const t = target.closest<HTMLElement>('[data-achtab]');
  if (t) {
    ui.achTab = t.dataset.achtab === 'stats' ? 'stats' : 'ach';
    scroll = 'top';
    rerender();
    return true;
  }
  const r = target.closest<HTMLElement>('.achit[data-ach]');
  if (r) {
    ui.achOpen = ui.achOpen === r.dataset.ach ? null : r.dataset.ach!;
    rerender();
    return true;
  }
  // A recent achievement in the summary: its category, opened.
  const rc = target.closest<HTMLElement>('.achrow.achsm[data-ach]');
  if (rc) {
    showAch(app, rc.dataset.ach!);
    rerender();
    return true;
  }
  return false;
}

/** Points the window at an achievement: its category, the row opened (the toast's click, a recent row's). */
export function showAch(app: App, id: string): void {
  const a = app.game.content.achievements.find((x) => x.id === id);
  if (!a) return;
  app.ui.achTab = 'ach';
  app.ui.achView = viewOf(a);
  app.ui.achOpen = id;
  scroll = 'open';
}

/** The opened row scrolled to the top of the list. */
export function scrollList(app: App, el: HTMLElement, how: 'keep' | 'top' | 'open'): void {
  const box = el.querySelector<HTMLElement>('.qscroll.achs');
  if (box && how === 'top') box.scrollTop = 0;
  if (how === 'open') scrollToOpen(app, el);
}

function scrollToOpen(app: App, el: HTMLElement): void {
  if (!app.ui.achOpen) return;
  const row = el.querySelector<HTMLElement>(`.achit[data-ach="${app.ui.achOpen}"]`);
  const box = el.querySelector<HTMLElement>('.qscroll.achs');
  if (!row || !box) return;
  box.scrollTop = Math.max(0, row.offsetTop - 6);
}

/** A logout tears the screen down (ui/life.ts): the next game starts from a fresh page's state. */
onLifeEnd(() => {
  scroll = 'keep';
});
