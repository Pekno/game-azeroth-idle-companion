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
}

/** A template's key in the tables: its text with `{0}`, `{1}`… for the values. */
export const keyOf = (strings: readonly string[]): string => strings.reduce((k, s, i) => k + (i ? `{${i - 1}}` : '') + s, '');

/** The pieces of the template in the current language: a text, or the index of a value. */
export function piecesOf(strings: readonly string[]): Array<string | number> {
  const to = table?.[keyOf(strings)];
  if (to === undefined) return strings.flatMap((s, i) => (i ? [i - 1, s] : [s]));
  return to.split(/\{(\d+)\}/).map((s, i) => (i % 2 ? Number(s) : s));
}

/** The text in the current language: tr`Tu as ${n} pièces`, tr('Fermer'), or a French word the game keeps as an id (tr(cls)). */
export function tr(text: string | TemplateStringsArray, ...vals: unknown[]): string {
  if (typeof text === 'string') return table?.[text] ?? text;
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

/** The locale the browser's own formats take (dates, numbers). */
export const locale = (): string => (current === 'fr' ? 'fr-FR' : 'en-GB');
