import frUrl from '../content/names/fr.json?url';
import baseEn from '../content/names/base.en.json' with { type: 'json' };
import type { Base } from '../content/types.ts';
import type { NamesFile } from '../content/names.ts';
import { lang } from './index.ts';

/* The files of the language in play: Classic's names (src/content/names/) and the base's texts. */

/** Classic's names in the game's language. English is the world's own: an empty file, so the texts the import wrote in French alone change. */
export async function fetchNames(): Promise<NamesFile> {
  if (lang() !== 'fr') return { lang: lang(), names: {}, quests: {} };
  const r = await fetch(frUrl);
  if (!r.ok) throw new Error(`${frUrl}: HTTP ${r.status}`);
  return r.json();
}

/** The base (base.json, French) with the language's own texts over it (base.en.json holds those alone, at the same places). */
export const localizeBase = (base: Base): Base => (lang() === 'en' ? overlay(base, baseEn) : base) as Base;

/** `over` laid on `under`: objects and arrays key by key, a missing or null place left as it is. */
export function overlay(under: unknown, over: unknown): unknown {
  if (over === undefined || over === null) return under;
  if (Array.isArray(under) && Array.isArray(over)) return under.map((x, i) => overlay(x, over[i]));
  if (typeof under === 'object' && under && typeof over === 'object') return Object.fromEntries(Object.entries(under).map(([k, x]) => [k, overlay(x, (over as Record<string, unknown>)[k])]));
  return over;
}
