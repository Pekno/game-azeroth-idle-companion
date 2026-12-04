import { hasArt, art } from '../assets/index.ts';
import { CONFIG } from '../sim/config.ts';
import { decayOf, heroRank, rankTitle, settleRp, weekResult } from '../sim/honor.ts';
import { heroSide } from '../sim/loot-conditions.ts';
import { statOf } from '../sim/stats.ts';
import { thousands } from '../sim/text.ts';
import type { Player } from '../sim/types.ts';
import type { Art } from '../assets/index.ts';
import { artImg, at, esc, FRAME_K } from './kit.ts';
import { thisWeek } from './raid.ts';
import type { App } from './types.ts';

/*
 * The « Honneur » tab of the character window: the rank and its bar, this week's honor and the standing it is heading for, last week's
 * settle, the lifetime counts and when the week turns. `honorRows` is the pure model (the player, his side, the game's week, the wall
 * clock), `honorPanel` draws it over the paper doll's area. The week's standing is an estimate until the week settles (sim/honor.ts).
 */

type Side = 'alliance' | 'horde';

export interface HonorRow {
  label: string;
  value: string;
  tip?: string;
}

export interface HonorModel {
  /** 0 (no rank) to 14. */
  rank: number;
  rankLine: string;
  /** The bar: its fill (0 to 1) and its label. */
  fill: number;
  barLabel: string;
  next: string;
  sections: Array<{ head: string; rows: HonorRow[] }>;
  reset: string;
}

const H = CONFIG.honor;
const DAY = 86_400_000;
const HOUR = 3_600_000;

/** « lundi (dans 3 j) », « lundi (dans 5 h) » under a day: the game's week is the ISO week, which turns on Monday 00:00 local. */
export function resetText(nowMs: number): string {
  const d = new Date(nowMs);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((8 - d.getDay()) % 7 || 7), 0, 0, 0, 0).getTime();
  const left = next - nowMs;
  return `lundi (${left < DAY ? `dans ${Math.max(1, Math.ceil(left / HOUR))} h` : `dans ${Math.floor(left / DAY)} j`})`;
}

const signed = (n: number): string => `${n < 0 ? '−' : '+'}${thousands(Math.abs(n))}`;

/** The rows of the tab. `hks` is the lifetime honorable kills (the statistic). */
export function honorRows(player: Pick<Player, 'honor'>, side: Side, weekId: string, nowMs: number, hks = 0): HonorModel {
  const h = player.honor;
  const rank = heroRank(player);
  const title = rankTitle(side, rank);
  const top = H.ranks.length;
  const nextMin = rank < top ? H.ranks[rank]!.min : 0;
  const base = rank > 0 ? H.ranks[rank - 1]!.min : 0;
  const fill = rank >= top ? 1 : nextMin > base ? Math.min(1, Math.max(0, (h.rp - base) / (nextMin - base))) : 0;
  const ranked = h.kills >= H.minKills;
  const est = weekResult(side, weekId, h.kills, h.points);
  const estRp = ranked ? settleRp(h.rp, est.earned) : settleRp(h.rp, 0);
  const week: HonorRow[] = [
    { label: 'Victoires honorables', value: ranked ? thousands(h.kills) : `${h.kills}/${H.minKills}` },
    { label: 'Honneur', value: thousands(h.points) },
    {
      label: 'Classement estimé',
      value: ranked ? `${thousands(est.standing)}e` : `${H.minKills} victoires requises`,
      tip: `Ta place parmi les ${thousands(H.realm.size)} joueurs classés du royaume si la semaine finissait maintenant. Estimation : le classement se règle à la fin de la semaine.`,
    },
    {
      label: 'Points de grade estimés',
      value: signed(Math.round(estRp - h.rp)),
      tip: `Ce que la semaine ferait à tes points de grade si elle finissait maintenant : ${thousands(Math.round(est.earned))} gagnés, ${thousands(decayOf(h.rp))} perdus par l’usure.`,
    },
  ];
  const sections: HonorModel['sections'] = [{ head: 'Cette semaine', rows: week }];
  const last = h.last;
  if (last) {
    const rows: HonorRow[] = [
      { label: 'Victoires honorables', value: thousands(last.kills) },
      { label: 'Honneur', value: thousands(last.points) },
      { label: 'Classement', value: last.standing > 0 ? `${thousands(last.standing)}e` : '—' },
      { label: 'Points de grade', value: `${signed(last.earned)} (${signed(-last.decay)})` },
    ];
    if (last.was > rank) rows.push({ label: 'Grade perdu', value: rankTitle(side, last.was) || '—' });
    sections.push({ head: 'Semaine dernière', rows });
  }
  sections.push({
    head: 'À vie',
    rows: [
      { label: 'Victoires honorables', value: thousands(hks) },
      { label: 'Plus haut grade', value: h.best > 0 ? rankTitle(side, h.best) : '—' },
    ],
  });
  return {
    rank,
    rankLine: rank > 0 ? `${title} (Grade ${rank})` : 'Aucun grade',
    fill,
    barLabel: rank >= top ? 'Grade maximum' : `${thousands(h.rp)}/${thousands(nextMin)}`,
    next: rank >= top ? 'Grade maximum atteint' : `Prochain grade : ${rankTitle(side, rank + 1)}`,
    sections,
    reset: `Remise à zéro : ${resetText(nowMs)}`,
  };
}

const cell = (r: HonorRow): string => `<div class="cs"${r.tip ? ` data-ctip="${esc(r.tip)}"` : ''}><span>${esc(r.label)}</span><b>${esc(r.value)}</b></div>`;

/** The honor panel over the paper doll's area of the frame `f`: from the slot columns' outer edges, under the level line down to the weapons' row. */
export function honorPanel(app: App, f: Art): string {
  const g = app.game;
  const p = g.player;
  const A = f.areas;
  const left = A.head![0]!;
  const right = A.hands![0]! + A.hands![2]!;
  const top = A.level![1]! + A.level![3]!;
  const bottom = A.weapon![1]! + A.weapon![3]!;
  const m = honorRows(p, heroSide(g), thisWeek(), Date.now(), statOf(g, 'honorKills'));
  const badgeId = `pvpRank:${m.rank}`;
  // The badge only when the client's picture is in the atlas: no stand-in, the slot collapses.
  const badge = m.rank > 0 && hasArt(badgeId) ? `<span class="hbadge">${artImg(art(badgeId), 'hbadgeimg')}</span>` : '';
  const sections = m.sections.map((s) => `<div class="hsec"><div class="csh">${esc(s.head)}</div>${s.rows.map(cell).join('')}</div>`).join('');
  return (
    `<div class="chonor" style="${at([left, top, right - left, bottom - top])}">` +
    `<div class="hrank">${badge}<span class="hname">${esc(m.rankLine)}</span></div>` +
    `<div class="bar hbar"><i style="width:${Math.round(m.fill * 100)}%"></i><span>${esc(m.barLabel)}</span></div>` +
    `<div class="hnext">${esc(m.next)}</div>${sections}<div class="hreset">${esc(m.reset)}</div></div>`
  );
}

/** The tabs under the frame (« Personnage », « Honneur »). */
export function charTabsBar(app: App, f: Art): string {
  const t = (id: 'doll' | 'honor', label: string): string => `<button class="cat ftab${app.ui.charTab === id ? ' on' : ''}" data-ctab="${id}" role="tab" aria-selected="${app.ui.charTab === id}">${label}</button>`;
  return `<div class="ftabs" role="tablist" style="top:${f.height * FRAME_K - 9}px">${t('doll', 'Personnage')}${t('honor', 'Honneur')}</div>`;
}
