import { lang, piecesOf, tr } from '../i18n/index.ts';
import type { Item, Role } from './types.ts';

/*
 * Narrative output of the simulation. Chat lines are segments, not HTML:
 * items stay references so the UI can render them as colored links with tooltips.
 */

export type Tone = 'gold' | 'red' | 'dim' | 'party' | 'guild' | 'green' | 'orange' | 'faint' | 'roll';
export type ChatCat = 'sys' | 'party' | 'guild' | 'loot';
export type Seg = string | { item: Item };

/** Tagged template, in the game's language as `tr` is: msg`Tu reçois ${item}.` keeps the item as a segment. */
export function msg(strings: TemplateStringsArray, ...vals: Array<string | number | Item>): Seg[] {
  const out: Seg[] = [];
  const push = (s: string) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (typeof last === 'string') out[out.length - 1] = last + s;
    else out.push(s);
  };
  for (const p of piecesOf(strings)) {
    const v = typeof p === 'number' ? vals[p] : p;
    if (typeof v === 'object') out.push({ item: v });
    else push(String(v));
  }
  return out;
}

export const plainText = (segs: readonly Seg[]): string =>
  segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('');

/** « A, B et C »: parts joined as French lists them. */
export function joinSegs(parts: readonly Seg[][]): Seg[] {
  const out: Seg[] = [];
  parts.forEach((p, i) => out.push(...(i === 0 ? [] : [i === parts.length - 1 ? tr(' et ') : ', ']), ...p));
  return out;
}

/** « A, B, C »: parts joined by commas alone. */
export function commaSegs(parts: readonly Seg[][]): Seg[] {
  return parts.flatMap((p, i) => (i ? [', ', ...p] : p));
}

/**
 * A filled template's `{item}` as a link to the item: the rest stays text. `line` went through `fill`, which leaves the
 * key it isn't given.
 */
export function itemInLine(line: string, it: Item): Seg[] {
  return line.split('{item}').flatMap((s, i): Seg[] => [...(i ? [{ item: it }] : []), ...(s ? [s] : [])]);
}

/** « A ×2, B et 3 pc »: items with their counts, then the coins. */
export function listSegs(items: ReadonlyArray<{ it: Item; n: number }>, copper = 0): Seg[] {
  const parts: Seg[][] = items.map(({ it, n }) => [{ item: it }, ...(n > 1 ? [` ×${n}`] : [])]);
  if (copper > 0) parts.push([money(copper)]);
  return joinSegs(parts);
}

/** 12345 copper → [1, 23, 45]: gold, silver and copper coins. */
export function coinParts(copper: number): [number, number, number] {
  const c = Math.max(0, Math.round(copper));
  return [(c / 10000) | 0, ((c % 10000) / 100) | 0, c % 100];
}

/** 12345 copper → "1 po 23 pa 45 pc". */
export function money(copper: number): string {
  const [po, pa, pc] = coinParts(copper);
  const out: string[] = [];
  if (po) out.push(tr`${po} po`);
  if (pa) out.push(tr`${pa} pa`);
  if (pc || !out.length) out.push(tr`${pc} pc`);
  return out.join(' ');
}

/**
 * A whole number with its thousands apart, as French writes them: 23200 → « 23 200 ». A no-break space:
 * the game's fonts have no narrow one (it shows as nothing).
 */
export const thousands = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lang() === 'fr' ? '\u00a0' : ',');

/** Milliseconds → "m:ss". */
export function fmtT(ms: number): string {
  const s = (Math.max(0, ms) / 1000) | 0;
  return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;
}

/** In-game clock, the minute of the day (0-1439): 09:00 at the session's start, one clock minute per game minute (60 s of ticks, the same time as the hearthstone's cooldown and the spells). */
const clockMinute = (gameMs: number): number => (540 + Math.floor(gameMs / 60_000)) % 1440;

export function clockStr(gameMs: number): string {
  const m = clockMinute(gameMs);
  return `${String((m / 60) | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Night on the in-game clock, as the client's minimap shows it: the moon from dusk (21:00) to dawn (05:30), else the sun. */
export function isNight(gameMs: number): boolean {
  const m = clockMinute(gameMs);
  return m >= 21 * 60 || m < 5 * 60 + 30;
}

export const ROLE_LABEL: Record<Role, string> = { tank: tr('Tank'), heal: tr('Soins'), dps: 'DPS' };
export const ROLE_NOUN: Record<Role, string> = { tank: 'tank', heal: tr('soigneur'), dps: 'DPS' };

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/**
 * A length of game time as the chat says it: « 45 min », « 2 h », « 2 h 30 » (the minutes past an hour to the nearest 5),
 * « 3 j 4 h » past a day.
 */
export function durationText(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return tr`${min} min`;
  const step = Math.round(min / 5) * 5;
  const h = Math.floor(step / 60);
  const m = step % 60;
  if (h >= 24) return tr`${Math.floor(h / 24)} j${h % 24 ? ` ${h % 24} h` : ''}`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « de X », or « d’X » before a vowel (Classic's elision, the typographic apostrophe like the barks'). */
export const ofOwner = (owner: string): string => (/^[aeiouyàâäéèêëîïôöùûüÿœæ]/i.test(owner) ? tr`d’${owner}` : tr`de ${owner}`);
