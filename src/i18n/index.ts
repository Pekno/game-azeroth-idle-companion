/*
 * The game's languages. The code writes its text in French, the source, inside `tr`: in French it is returned as it is, in
 * another language it is looked up in that language's table by its French template, `{0}`, `{1}`… standing for the values
 * (« Tu reçois {0}. »). The language is set once, before any other module of the game runs (src/entry.ts): a constant built
 * when a module loads is translated too. No DOM and no storage here: the sim speaks through it as well.
 */

export type Lang = 'fr' | 'en';
/** The languages the game speaks, each by its own name. */
export const LANGS: Record<Lang, string> = { fr: 'Français', en: 'English' };
/** A language's table: the French template to its own. */
export type Table = Record<string, string>;

let current: Lang = 'fr';
let table: Table | null = null;

export const lang = (): Lang => current;

/** Sets the language and its table (none for French, the source). */
export function setLang(l: Lang, t: Table | null): void {
  current = l;
  table = l === 'fr' ? null : t;
  cut.clear();
}

/** A template's key in the tables: its text with `{0}`, `{1}`… for the values. */
export const keyOf = (strings: readonly string[]): string => strings.reduce((k, s, i) => k + (i ? `{${i - 1}}` : '') + s, '');

/** The templates already cut, by their place in the code: a template's strings are one same array at each call. */
const cut = new Map<readonly string[], Array<string | number>>();

/** What the table lacks has no word in it (« {0} : {1} »): only French's space before its marks goes. */
const marks = (s: string): string => (table ? s.replace(/\s+([:;?!])/g, '$1') : s);

/** The pieces of the template in the current language: a text, or the index of a value. */
export function piecesOf(strings: readonly string[]): Array<string | number> {
  let pieces = cut.get(strings);
  if (!pieces) {
    const to = table?.[keyOf(strings)];
    pieces = to === undefined ? strings.flatMap((s, i) => (i ? [i - 1, marks(s)] : [marks(s)])) : to.split(/\{(\d+)\}/).map((s, i) => (i % 2 ? Number(s) : s));
    cut.set(strings, pieces);
  }
  return pieces;
}

/** The text in the current language: tr`Tu as ${n} pièces`, tr('Fermer'), or a French word the game keeps as an id (tr(cls)). */
export function tr(text: string | TemplateStringsArray, ...vals: unknown[]): string {
  if (typeof text === 'string') return table ? (table[text] ?? marks(text)) : text;
  // French, the source: the template as it is (the sim speaks through here in its hot loops).
  if (!table) {
    let s = text[0];
    for (let i = 1; i < text.length; i++) s += String(vals[i - 1]) + text[i];
    return s;
  }
  return piecesOf(text).map((p) => (typeof p === 'number' ? String(vals[p]) : p)).join('');
}

/** The plural's « s »: from 2 in French, for anything but 1 in English. */
export const pl = (n: number): string => ((current === 'fr' ? n > 1 : n !== 1) ? 's' : '');

/** A line the world's import wrote in French with its numbers in it (« +7 à la résistance à l’Ombre »): looked up with `{0}`… for the numbers. */
export function trLine(text: string): string {
  if (!table) return text;
  const nums: string[] = [];
  const key = text.replace(NUMBER, (n) => `{${nums.push(n) - 1}}`);
  return table[key]?.replace(/\{(\d+)\}/g, (_, i: string) => nums[Number(i)].replace(',', '.')) ?? text;
}
export const NUMBER = /\d+(?:[.,]\d+)?/g;

/** « 1re », « 2e » (a feminine rank: a place, a step, a week); « 1st », « 2nd », « 3rd », « 11th » in English. */
export function nth(n: number): string {
  if (current === 'fr') return n === 1 ? '1re' : `${n}e`;
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10]) || 'th'}`;
}

/** The decimal mark, for a number written by hand: « 2,5 », « 2.5 ». */
export const decimal = (): string => (current === 'fr' ? ',' : '.');

/** The percent sign after a number: « 5 % », « 5% ». */
export const percent = (): string => (current === 'fr' ? ' %' : '%');

/** A name in the middle of a sentence: French writes a class, a race or a stance small, English keeps its capital. */
export const low = (s: string): string => (current === 'fr' ? s.toLowerCase() : s);

/** The locale the browser's own formats take (dates, numbers). */
export const locale = (): string => (current === 'fr' ? 'fr-FR' : 'en-GB');
