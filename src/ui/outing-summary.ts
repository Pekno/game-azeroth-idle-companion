import { pl, tr } from '../i18n/index.ts';
import type { SimEvent } from '../sim/events.ts';
import type { Game } from '../sim/game.ts';
import { durationText, money, thousands } from '../sim/text.ts';
import type { OutingEnd, OutingGoal } from '../sim/zone/types.ts';
import { $, esc, link } from './kit.ts';

/*
 * The summary back home (#481, step 13): « Retour à <lieu> », the outing's facts against its goal, drawn from the sim's `outingEnd` event.
 * It is not a window of the shell: it is a small card that never takes the focus or the game's attention, closes by itself after 8 s
 * (real time), on « D'accord » or on Escape, and is never shown on the return from an offline catch-up (there the events went to the report,
 * whose lines say the same by cause: ui/offline.ts). The facts stay in the chat line and the loot tab.
 */

export type OutingEndEvent = Extract<SimEvent, { type: 'outingEnd' }>;

export const SUMMARY_MS = 8000;

const GOAL_NAME: Record<OutingGoal['kind'], string> = { quests: tr('Quêtes'), hunt: tr('Chasser'), gather: tr('Récolter'), track: tr('Traquer') };

/** The reason line: why the outing ended, in the player's words. */
export const REASON_LINE: Record<OutingEnd, string> = {
  goal: tr('Objectif atteint'),
  full: tr('Sacs pleins'),
  out: tr('Provisions épuisées'),
  worn: tr('Équipement usé'),
  hearth: tr('Pierre de foyer'),
  stuck: tr('Itinéraire bloqué'),
  dry: tr('Rien à faire au journal'),
};

const plural = (n: number, one: string, many: string): string => `${thousands(n)} ${pl(n) ? many : one}`;

/** What the outing did against its goal, as words (« 3 quêtes rendues · 1 en cours »). */
export function metText(e: OutingEndEvent): string {
  const m = e.met;
  const bits: string[] = [];
  if (e.goal.kind === 'quests') bits.push(tr`${thousands(m.handedIn)} ${m.handedIn > 1 ? tr('rendues') : tr('rendue')} · ${m.inLog} en cours`);
  if (m.gathers) bits.push(plural(m.gathers, tr('récolte'), tr('récoltes')));
  if (m.rares) bits.push(plural(m.rares, 'rare', 'rares'));
  if (m.fights && e.goal.kind !== 'quests') bits.push(plural(m.fights, tr('combat en chemin'), tr('combats en chemin')));
  return bits.join(' · ');
}

/** The road moments' line (« Choix sur la route : 4 (2 bons détours, +600 XP) »), null when none was made. */
export function roadsLine(r: OutingEndEvent['roads']): string | null {
  if (!r.n) return null;
  const good = r.good ? tr` (${r.good} ${r.good > 1 ? tr('bons détours') : tr('bon détour')}, +${thousands(r.xp)} XP)` : '';
  return tr`Choix sur la route : ${r.n}${good}`;
}

/** The card's lines, pure: the title's place, the goal, the reason, the time, XP and gold, and the loot ids grouped with their counts. */
export function outingSummaryModel(e: OutingEndEvent, place: string): { title: string; goal: string; reason: string; stats: string; roads: string | null; loot: Array<{ id: string; n: number }> } {
  const counts = new Map<string, number>();
  for (const id of e.loot) counts.set(id, (counts.get(id) ?? 0) + 1);
  const loot = [...counts].map(([id, n]) => ({ id, n }));
  const goal = tr`Objectif : ${GOAL_NAME[e.goal.kind]}${metText(e) ? ` · ${metText(e)}` : ''}`;
  return {
    title: tr`Retour à ${place}`,
    goal,
    reason: tr`Fin : ${REASON_LINE[e.why].toLowerCase()}${e.fell === 'dry' && e.why !== 'dry' ? tr(' (chasse faute de quête)') : ''}`,
    stats: tr`Temps : ${durationText(Math.max(60_000, Math.round(e.ms / 60_000) * 60_000))} · XP : ${thousands(e.xp)} · Or : ${money(e.gold)}`,
    roads: roadsLine(e.roads),
    loot,
  };
}

const LOOT_SHOWN = 6;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Is the card on screen? */
export const outingSummaryOpen = (): boolean => !!document.getElementById('osummary') && !document.getElementById('osummary')!.hidden;

/** Closes the card; false when it was not open (so Escape can go on to its other uses). */
export function closeOutingSummary(): boolean {
  const el = document.getElementById('osummary');
  if (timer) clearTimeout(timer);
  timer = null;
  if (!el || el.hidden) return false;
  el.hidden = true;
  el.innerHTML = '';
  return true;
}

/** Shows the card for an outing that ended. It takes no focus; a new one replaces the old. */
export function showOutingSummary(g: Game, e: OutingEndEvent): void {
  const screen = $('screen');
  let el = document.getElementById('osummary');
  if (!el) {
    el = document.createElement('div');
    el.id = 'osummary';
    el.className = 'osummary';
    el.setAttribute('role', 'status');
    screen.appendChild(el);
  }
  const m = outingSummaryModel(e, g.zoneDef().name);
  const items = m.loot.slice(0, LOOT_SHOWN).map((x) => {
    const it = g.content.items[x.id];
    return it ? `${link(it)}${x.n > 1 ? ` ×${x.n}` : ''}` : '';
  }).filter(Boolean);
  const more = m.loot.length > LOOT_SHOWN ? ` +${m.loot.length - LOOT_SHOWN}` : '';
  el.innerHTML = `<div class="ostitle">${esc(m.title)}</div><div class="osline">${esc(m.goal)}</div><div class="osline">${esc(m.reason)}</div><div class="osline">${esc(m.stats)}</div>` +
    `${m.roads ? `<div class="osline">${esc(m.roads)}</div>` : ''}` +
    `${items.length ? `<div class="osline osloot">${tr`Butin : ${items.join(' ')}${more}`}</div>` : ''}<div class="osbtn"><button class="btn" data-osok="1" tabindex="-1">${tr`D’accord`}</button></div>`;
  el.hidden = false;
  el.querySelector('[data-osok]')?.addEventListener('mousedown', (ev) => ev.preventDefault());
  el.querySelector('[data-osok]')?.addEventListener('click', () => closeOutingSummary());
  if (timer) clearTimeout(timer);
  timer = setTimeout(closeOutingSummary, SUMMARY_MS);
}
