import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Table } from '../../src/i18n/index.ts';
import { allKeys } from './scan.ts';

/*
 * The English table (src/i18n/en.json) against the French the game writes (scan.ts):
 *   npm run i18n                          what is missing, what nothing writes any more, the broken placeholders; exits 1 on any
 *   npm run i18n -- missing [a.ts,ui/b]   the missing keys as JSON to fill in (of the files whose path starts so)
 *   npm run i18n -- merge <file.json>…    filled ones into the table (sorted; what nothing writes any more is dropped)
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = join(ROOT, 'src/i18n/en.json');
const table: Table = JSON.parse(readFileSync(FILE, 'utf8'));
const keys = allKeys(ROOT);

/** The values a translation uses that its French doesn't give. */
export const strangers = (key: string, to: string): string[] => (to.match(/\{\d+\}/g) ?? []).filter((p) => !key.includes(p));

const [cmd, ...rest] = process.argv.slice(2);
const missing = [...keys].filter(([k]) => !(k in table));
if (cmd === 'missing') {
  const from = rest[0]?.split(',');
  console.log(JSON.stringify(Object.fromEntries(missing.filter(([, at]) => !from || from.some((f) => at[0].startsWith(f))).map(([k]) => [k, ''])), null, 1));
} else if (cmd === 'merge') {
  for (const f of rest) for (const [k, to] of Object.entries(JSON.parse(readFileSync(f, 'utf8')) as Table)) {
    if (strangers(k, to).length) throw new Error(`${f}: « ${to} » uses a value « ${k} » does not give`);
    if (to) table[k] = to;
  }
  const kept = Object.keys(table).filter((k) => keys.has(k)).sort();
  writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(kept.map((k) => [k, table[k]])), null, 1)}\n`);
  console.log(`${kept.length} texts, ${keys.size - kept.length} missing`);
} else {
  const stale = Object.keys(table).filter((k) => !keys.has(k));
  const broken = Object.entries(table).filter(([k, to]) => strangers(k, to).length);
  for (const [k, at] of missing.slice(0, 40)) console.log(`missing  ${at[0]}  ${k}`);
  for (const k of stale.slice(0, 40)) console.log(`stale    ${k}`);
  for (const [k] of broken) console.log(`broken   ${k}`);
  console.log(`${keys.size} texts: ${missing.length} missing, ${stale.length} stale, ${broken.length} broken`);
  if (missing.length || stale.length || broken.length) process.exitCode = 1;
}
