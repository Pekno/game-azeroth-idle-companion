import type { Content } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import type { SimEvent } from '../sim/events.ts';
import { HINT_TIPS, MODAL_TIPS, type TipFacts, type TipId, talentStart, talentsLocked } from '../save/sanitize/tips.ts';
import type { WinId } from './types.ts';

/*
 * The tutorial tips' scheduler: pure, no DOM, no Game. It takes facts (events, the hero's record, whether the game is calm
 * and the player present) and says which tips to print as a chat line and when a modal opens. It never touches the sim.
 * Its timings are the UI's, not balance: they stay here and never go in sim/config.
 */

/** Played ms between two modals: a modal due sooner is printed as its chat line instead (a safety net, the three come hours apart), except the KEPT_TIPS, which wait. */
export const TIP_MODAL_GAP_MS = 120_000;
/** Calm ms (no fight, loot, roll, frame or summary up) before a modal opens, so it fires within 3 s after a wait ends. */
export const TIP_SETTLE_MS = 1_500;
/** The player's last input must be this recent for a modal to open: a forgotten tab never freezes the hero. */
export const TIP_PRESENT_MS = 60_000;
/** No input this long while a modal is open closes it as « Compris ». */
export const TIP_IDLE_CLOSE_MS = 180_000;
/** The order of the modals after an absence and within a merged modal. */
export const MODAL_ORDER: readonly TipId[] = ['death', 'talents', 'combat'];

/** The modals never downgraded nor dropped: the lock leaves the player no other sign that the talent tree opened. */
export const KEPT_TIPS: readonly TipId[] = ['talents'];

export interface TipState {
  seen: Set<TipId>;
  off: boolean;
  /** Modal tips met and waiting for a calm moment. */
  due: TipId[];
  /** The ids of the modal on screen, null when none. */
  open: TipId[] | null;
  /** Calm ms in a row. */
  calmFor: number;
  /** Calm played ms since the last modal closed. */
  sinceModal: number;
}

export function newTipState(seen: readonly TipId[] = [], off = false): TipState {
  return { seen: new Set(seen), off, due: [], open: null, calmFor: 0, sinceModal: TIP_MODAL_GAP_MS };
}

const isModal = (id: TipId): boolean => (MODAL_TIPS as readonly string[]).includes(id);
const byOrder = (ids: readonly TipId[]): TipId[] => [...ids].sort((a, b) => MODAL_ORDER.indexOf(a) - MODAL_ORDER.indexOf(b));

/** The tips an event stands for; `talentLevel` is the first level that gives a talent point. */
export function tipsFromEvent(ev: SimEvent, talentLevel: number): TipId[] {
  switch (ev.type) {
    case 'fight': return ['combat'];
    case 'death': return ['death'];
    case 'levelUp': return ev.level >= talentLevel ? ['talents'] : [];
    case 'questOffer': return ['quests'];
    case 'errands': return ['town'];
    case 'enterDungeon': return ['dungeon'];
    default: return [];
  }
}

/** The tips the state itself shows: an invite in the air, a full bag, a profession, the level cap. */
export function tipsFromState(f: TipFacts, live: { bagFull: boolean; invited: boolean }, _c?: Content): TipId[] {
  const out: TipId[] = [];
  if (live.invited) out.push('group');
  if (live.bagFull) out.push('bagFull');
  if (Object.keys(f.professions).length > 0) out.push('profession');
  if (f.level >= CONFIG.levels.max) out.push('cap');
  return out;
}

/** A tip is met: a modal joins `due`, a line is returned to print (and marked seen). With the tips off, all are marked seen and nothing shows. */
export function meet(s: TipState, ids: readonly TipId[]): { lines: TipId[] } {
  const lines: TipId[] = [];
  for (const id of ids) {
    if (s.seen.has(id)) continue;
    if (s.off) { s.seen.add(id); continue; }
    if (isModal(id)) { if (!s.due.includes(id) && !s.open?.includes(id)) s.due.push(id); continue; }
    s.seen.add(id);
    lines.push(id);
  }
  return { lines };
}

/** One step of `ms` played ms: `calm` is false while any wait holds; `present` is a recent input with the tab visible. A modal due inside the gap after the last one is marked seen and downgraded to a chat line, except the `KEPT_TIPS`, which stay in `due`, unseen, until the gap has passed. */
export function stepModal(s: TipState, ms: number, w: { calm: boolean; present: boolean }): { openNow: TipId[] | null; downgraded: TipId[] } {
  const none = { openNow: null, downgraded: [] as TipId[] };
  if (!w.calm) { s.calmFor = 0; return none; }
  s.calmFor += ms;
  s.sinceModal += ms;
  if (s.open || !s.due.length || s.calmFor < TIP_SETTLE_MS || !w.present) return none;
  const ids = byOrder(s.due);
  if (s.sinceModal < TIP_MODAL_GAP_MS) {
    const down = ids.filter((id) => !KEPT_TIPS.includes(id));
    for (const id of down) s.seen.add(id);
    s.due = ids.filter((id) => KEPT_TIPS.includes(id));
    return { openNow: null, downgraded: down };
  }
  s.due = [];
  s.open = ids;
  return { openNow: ids, downgraded: [] };
}

/** The modal is closed: its ids are seen (returned, to save), and the gap starts again. */
export function closeModal(s: TipState): TipId[] {
  const ids = s.open ?? [];
  for (const id of ids) s.seen.add(id);
  s.open = null;
  s.sinceModal = 0;
  s.calmFor = 0;
  return ids;
}

/** After an absence's summary: keep the first of MODAL_ORDER that is due and every KEPT_TIPS id, mark the rest seen. Returns the modal ids to open now (they open as one merged dialog). */
export function afterAbsence(s: TipState, modalIds: readonly TipId[] = s.due): TipId[] {
  const ids = byOrder([...new Set([...modalIds, ...s.due])].filter((id) => !s.seen.has(id)));
  s.due = [];
  if (s.off || !ids.length) { for (const id of ids) s.seen.add(id); return []; }
  const [first, ...rest] = ids;
  const kept = rest.filter((id) => KEPT_TIPS.includes(id));
  for (const id of rest) if (!kept.includes(id)) s.seen.add(id);
  s.due = [first, ...kept];
  return [...s.due];
}

/** The hint of a window that is due, when the tips are on: its first unseen one, in HINT_TIPS order (`hint.<win>`, then `hint.<win>.<name>`). */
export function hintDue(s: TipState, win: WinId): TipId | null {
  if (s.off) return null;
  return HINT_TIPS.find((id) => (id === `hint.${win}` || id.startsWith(`hint.${win}.`)) && !s.seen.has(id)) ?? null;
}

export { talentStart, talentsLocked };
