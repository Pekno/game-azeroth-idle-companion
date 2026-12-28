import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localeTables, start, status, stop, type LocaleTables } from '../bake-models/wowexport.ts';

/*
 * Where Classic's names come from in another language (issue #23):
 *   - the client's own tables, from Blizzard's CDN: Classic Era's, and retail's for the places' later names (« Hurlevent »,
 *     which the quests' French texts use; the owner, 2026-12-28);
 *   - what the server sends and no table holds, the creatures and the quests: AzerothCore's *_locale tables (GPL v2 or
 *     later, rows sniffed from the official client), then MangosZero's French pack (GPL v2 or later).
 * All of it stays in the gitignored local/locales/; the build's output (src/content/names/) is what is committed.
 */

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const DIR = join(ROOT, 'local/locales');

const AC = '3d06f4f3a57ebf43073b61313aea2a8750855292';
const MZ = 'fb526cd60c5f4bd7ddc31504704572b8a6900158';
const ac = (f: string) => `https://raw.githubusercontent.com/azerothcore/azerothcore-wotlk/${AC}/data/sql/base/db_world/${f}`;
const mz = (f: string) => `https://raw.githubusercontent.com/mangoszero/database/${MZ}/Translations/Translations/French/${f}`;
const SQL: Record<string, string> = {
  'ac-creature.sql': ac('creature_template_locale.sql'), 'ac-object.sql': ac('gameobject_template_locale.sql'), 'ac-quest.sql': ac('quest_template_locale.sql'), 'ac-reward.sql': ac('quest_offer_reward_locale.sql'),
  'mz-creature.sql': mz('French_Creature.sql'), 'mz-object.sql': mz('French_Gameobject.sql'), 'mz-quest.sql': mz('French_Quest.sql'),
};
/** The products read from the CDN, each with the tables taken. */
const PRODUCTS = {
  era: { product: 'wow_classic_era', tables: ['AreaTable', 'ItemSparse', 'ItemSet', 'Faction', 'SpellName', 'TalentTab', 'TaxiNodes', 'SpellFocusObject', 'CreatureFamily', 'ItemRandomProperties', 'SpellItemEnchantment', 'Map', 'DungeonEncounter', 'SkillLine'] },
  retail: { product: 'wow', tables: ['AreaTable', 'ItemSparse', 'Faction', 'TaxiNodes', 'Map', 'UiMap', 'UiMapGroupMember', 'Achievement', 'DungeonEncounter'] },
} as const;
export type Product = keyof typeof PRODUCTS;

/** Fetches what is missing (everything with `force`). */
export async function fetchSources(force = false): Promise<void> {
  mkdirSync(DIR, { recursive: true });
  await Promise.all(Object.entries(SQL).map(async ([file, url]) => {
    if (!force && existsSync(join(DIR, file))) return;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(join(DIR, file), Buffer.from(await res.arrayBuffer()));
    console.log(`${file}: fetched`);
  }));
  for (const [name, p] of Object.entries(PRODUCTS)) {
    const file = join(DIR, `${name}.json`);
    if (!force && existsSync(file)) continue;
    // Another product needs an instance of its own: opening one from the CDN spends it.
    if (await status().catch(() => null)) throw new Error('wow.export already runs (a bake?): wait for it, or quit it');
    await start();
    try {
      const got = await localeTables(p.product, ['enUS', 'frFR'], [...p.tables]);
      writeFileSync(file, JSON.stringify(got));
      console.log(`${name}: ${got.build}`);
    } finally {
      await stop();
      while (await status().catch(() => null)) await new Promise((r) => setTimeout(r, 500));
    }
  }
}

const read = (file: string): string => {
  const path = join(DIR, file);
  if (!existsSync(path)) throw new Error(`${path} is missing: npm run names -- fetch`);
  return readFileSync(path, 'utf8');
};
export const readTables = (p: Product): LocaleTables => JSON.parse(read(`${p}.json`));

/** A SQL text's escapes, undone; its spaces trimmed. */
const unescape = (s: string): string => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c === 'r' ? '' : c)).trim();

/** The frFR rows of an AzerothCore *_locale table (one row a line): the texts after the locale, by id. */
export function acRows(file: string): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const line of read(file).split('\n')) {
    const m = /^\((\d+),'frFR',(.*)$/.exec(line);
    if (m) out.set(Number(m[1]), [...m[2].matchAll(/'((?:[^'\\]|\\.|'')*)'|\bNULL\b/g)].map((x) => unescape(x[1] ?? '')));
  }
  if (!out.size) throw new Error(`${file}: no frFR row`);
  return out;
}

/** One `<column>_loc2` of a MangosZero French file (an UPDATE a line), by entry. */
export function mzColumn(file: string, column: string): Map<number, string> {
  const out = new Map<number, string>();
  const value = new RegExp(`\\W${column}_loc2\\W\\s*=\\s*'((?:[^'\\\\]|\\\\.)*)'`, 'i');
  for (const line of read(file).split('\n')) {
    const id = /`entry`\s*=\s*(\d+)/i.exec(line);
    const text = value.exec(line);
    if (id && text && unescape(text[1])) out.set(Number(id[1]), unescape(text[1]));
  }
  if (!out.size) throw new Error(`${file}: no ${column} in French`);
  return out;
}
