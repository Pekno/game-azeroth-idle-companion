import { tr } from '../i18n/index.ts';
import { art, spellIcon } from '../assets/index.ts';
import { talentArrowId, talentBgId, talentBranchId, TALENT_RANK_ID, type TalentArrow, type TalentBranch } from '../assets/talents.ts';
import type { Rect } from '../assets/types.ts';
import type { Content, TalentDef, TalentTab } from '../content/types.ts';
import { spellPreview } from '../sim/combat/index.ts';
import { canLearn, tabTalents } from '../sim/talents.ts';
import type { ClassId } from '../sim/types.ts';
import { at, esc } from './kit.ts';
import { describe } from './spell-text.ts';
import { noMechanicLine, talentText } from './talent-text.ts';

/*
 * A talent tree drawn and its talents' tooltip, shared by the talent window (ui/talents.ts, `learn`: the hero's own points, green where one can
 * go in) and the inspect window's Talents tab (ui/inspect.ts, `view`: someone else's build, read-only, gold where it holds points). Pure markup:
 * nothing here reads the game's state, the callers pass the points held.
 */

/** `learn`: the hero's window, a point can go in a talent; `view`: someone's build, shown and nothing more. */
export type TreeMode = 'learn' | 'view';

/** The icon's side, the columns' and the tiers' pitch, and where the grid starts in the tree's well (screen pixels). */
const ICON = 36;
const PITCH_X = 72;
const PITCH_Y = 50;
const GRID_X = 34;
const GRID_Y = 4;
const nodeX = (col: number): number => GRID_X + col * PITCH_X;
const nodeY = (tier: number): number => GRID_Y + tier * PITCH_Y;

/** A picture at its own size times `k`, on its screen position (an arrow, a branch piece, the rank plate). */
const pic = (id: string, x: number, y: number, k: number, w?: number, h?: number, cls = 'tpic'): string => {
  const a = art(id);
  return `<img class="${cls}" src="${a.url}" alt="" style="left:${Math.round(x)}px;top:${Math.round(y)}px;width:${Math.round(w ?? a.width * k)}px;height:${Math.round(h ?? a.height * k)}px">`;
};

export type NodeState = 'locked' | 'go' | 'hold' | 'max';

/**
 * What a talent looks like: `locked` (no point in it and none to put), `go` (learn mode: a point can go in, green), `hold` (holds points, no
 * more can go: gold), `max` (all ranks: gold). In view mode nothing can go in: gold when it holds points, else locked.
 */
export function nodeState(content: Content, cls: ClassId, level: number, def: TalentDef, have: Readonly<Record<number, number>>, mode: TreeMode): NodeState {
  const r = have[def.id] ?? 0;
  if (r >= def.ranks.length) return 'max';
  if (mode === 'view') return r > 0 ? 'hold' : 'locked';
  if (!canLearn(content, cls, level, have, def.id)) return 'go';
  return r > 0 ? 'hold' : 'locked';
}

/** The lines between a talent and the one it needs (`req`): a branch down, or across, with its arrow into the talent; lit once the prerequisite holds all its ranks. */
function connectors(content: Content, tab: TalentTab, defs: readonly TalentDef[], have: Readonly<Record<number, number>>): string {
  let out = '';
  for (const d of defs) {
    if (!d.req) continue;
    const req = content.talents[d.req.talent];
    if (!req || req.tab !== tab.id) continue;
    const lit = (have[req.id] ?? 0) >= d.req.rank;
    const br = (name: TalentBranch): string => talentBranchId(name, lit);
    const arrow = (dir: TalentArrow): string => talentArrowId(dir, lit);
    const cx = nodeX(d.col) + ICON / 2;
    if (req.col === d.col) {
      // Straight down: the line from under the prerequisite to the talent's top, the arrow's head on it.
      const y0 = nodeY(req.tier) + ICON - 2;
      const y1 = nodeY(d.tier) + 2;
      out += pic(br('down'), cx - 16, y0, 3, 33, y1 - y0);
      out += pic(arrow('down'), cx - 16, nodeY(d.tier) - 19, 2);
    } else if (req.tier === d.tier) {
      // Across: from the prerequisite's side to the talent's, the arrow's head on the talent's side that faces it.
      const toRight = d.col > req.col;
      const x0 = Math.min(nodeX(d.col), nodeX(req.col)) + ICON - 2;
      const x1 = Math.max(nodeX(d.col), nodeX(req.col)) + 2;
      const cy = nodeY(d.tier) + ICON / 2;
      out += pic(br('left'), x0, cy - 16, 3, x1 - x0, 33);
      out += toRight ? pic(arrow('right'), nodeX(d.col) - 19, cy - 16, 2) : pic(arrow('left'), nodeX(d.col) + ICON - 13, cy - 16, 2);
    } else {
      // One tier down and one column across (Classic's two): along the prerequisite's row to the talent's column, then down, a corner between.
      const cyReq = nodeY(req.tier) + ICON / 2;
      const xFrom = nodeX(req.col) + ICON - 2;
      const xCorner = cx - 16;
      out += pic(br('left'), xFrom, cyReq - 16, 3, Math.max(0, xCorner - xFrom + 4), 33);
      out += pic(br('topright'), xCorner, cyReq - 16, 3);
      const y0 = cyReq + 16;
      const y1 = nodeY(d.tier) + 2;
      out += pic(br('down'), cx - 16, y0, 3, 33, y1 - y0);
      out += pic(arrow('down'), cx - 16, nodeY(d.tier) - 19, 2);
    }
  }
  return out;
}

/** One talent: its icon (grey while nothing can go in it), the client's rank plate with « n/m » at its lower right, coloured as the client's counts. */
function nodeHTML(content: Content, cls: ClassId, level: number, def: TalentDef, have: Readonly<Record<number, number>>, mode: TreeMode, pending: readonly number[]): string {
  const r = have[def.id] ?? 0;
  const st = nodeState(content, cls, level, def, have, mode);
  const m = def.ranks.length;
  const plate = st === 'locked' ? '' : `<span class="trk">${pic(TALENT_RANK_ID, 0, 0, 3, undefined, undefined, 'tplate')}<b>${r}/${m}</b></span>`;
  const pend = pending.includes(def.id);
  return (
    `<button class="tnode ${st}${pend ? ' pend' : ''}" data-talent="${def.id}" style="left:${nodeX(def.col)}px;top:${nodeY(def.tier)}px" aria-label="${esc(tr`${def.name}, rang ${r} sur ${m}`)}">` +
    `<img class="ticon" src="${spellIcon(def)}" alt="">${plate}</button>`
  );
}

/**
 * One tree on its background: its talents and the lines between them, on `area` (the frame's tree well). `have`: the points held (talent id to
 * rank), with the pending ones on top in learn mode; `pending`: the talent ids waiting (learn mode's `pend` mark).
 */
export function treeHTML(content: Content, cls: ClassId, level: number, tab: TalentTab, have: Readonly<Record<number, number>>, mode: TreeMode, area: Rect, pending: readonly number[] = []): string {
  const defs = tabTalents(content, tab.id);
  return `<div class="ttree" style="${at(area)}"><img class="tbg" src="${art(talentBgId(tab.bg)).url}" alt="">${connectors(content, tab, defs, have)}${defs.map((d) => nodeHTML(content, cls, level, d, have, mode, pending)).join('')}</div>`;
}

/* ---------- the tooltip ---------- */

export const TIP_GOLD = '#ffd100';
export const TIP_GREEN = '#4cc75a';
export const TIP_RED = '#ff7a6e';

/** The unit an active talent's spell is described at (sim/combat spellPreview); null: the plain description. */
export type TipUnit = Parameters<typeof spellPreview>[0] | null;

/**
 * The tooltip of one talent: its name and rank, this rank's effect and the next one's, the line for what the game does not play.
 * `before` goes under the rank (learn mode: why it is locked) and `after` at the end (the click hints); view mode passes neither.
 */
export function talentTipHTML(content: Content, def: TalentDef, rank: number, unit: TipUnit, before = '', after = ''): string {
  const m = def.ranks.length;
  const detail = (s: Parameters<typeof describe>[0], scope?: Parameters<typeof describe>[2]): string[] => describe(s, unit ? spellPreview(unit, s) : { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] }, scope);
  // (A number keeps its unit on its line: « 30 s », « 15 % » never break between the two.)
  const gold = (lines: string[]): string => lines.map((t) => `<div style="color:${TIP_GOLD}">${esc(t).replace(/(\d) (%|s|min)(?![\p{L}])/gu, '$1&nbsp;$2')}</div>`).join('');
  let h = `<div style="color:#fff;font-weight:700;font-size:14px">${esc(def.name)}</div><div style="color:#a8b0c8">${tr`Rang ${rank}/${m}`}</div>${before}`;
  // (A talent with no point yet reads its first rank, labelled when it has more.)
  if (rank === 0 && m > 1) h += '<div style="color:#a8b0c8">' + tr('Rang 1 :') + '</div>';
  h += gold(talentText(content, def, Math.max(rank, 1), detail));
  if (rank >= 1 && rank < m) h += `<div style="color:#a8b0c8;margin-top:4px">${tr`Rang suivant :`}</div>${gold(talentText(content, def, rank + 1, detail))}`;
  const none = noMechanicLine(def);
  if (none) h += `<div style="color:#858ca3">${esc(none)}</div>`;
  return h + after;
}
