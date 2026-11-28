import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';

/*
 * Reads MySQL dumps (.sql or .sql.gz) without a database: a streaming tokenizer splits
 * top-level statements (skipping comments, respecting quotes), CREATE TABLE gives column
 * order, and INSERT/REPLACE tuples become rows. Only the tables asked for are kept.
 */

export type Value = string | number | null;

export interface Table {
  columns: string[];
  rows: Value[][];
}

export interface Dump {
  /** Kept tables, by lower-case name. */
  tables: Map<string, Table>;
  /** Rows seen per table (every table when counting). */
  counts: Map<string, number>;
  /** Columns of every CREATE TABLE seen, by lower-case name. */
  creates: Map<string, string[]>;
  /** Tuples whose length didn't match the columns, and other oddities. */
  problems: string[];
}

const N = 0;
const SQ = 1;
const DQ = 2;
const BQ = 3;
const LINE = 4;
const BLOCK = 5;

/** Calls `on` with each top-level statement of a file, comments removed. */
export async function eachStatement(file: string, on: (sql: string) => void): Promise<void> {
  const raw = createReadStream(file);
  const input = file.toLowerCase().endsWith('.gz') ? raw.pipe(createGunzip()) : raw;
  input.setEncoding('utf8');
  let parts: string[] = [];
  let st = N;
  let esc = false;
  let carry = '';
  const emit = () => {
    const s = parts.join('').trim();
    parts = [];
    if (s) on(s);
  };
  /** Scans text[0, end), looking one char ahead; returns where it stopped (end + 1 if it used the lookahead). */
  const scan = (text: string, end: number): number => {
    let seg = 0;
    let i = 0;
    for (; i < end; i++) {
      const c = text[i];
      const n = i + 1 < text.length ? text[i + 1] : '';
      switch (st) {
        case N:
          if (c === "'") st = SQ;
          else if (c === '"') st = DQ;
          else if (c === '`') st = BQ;
          else if ((c === '-' && n === '-') || c === '#') {
            parts.push(text.slice(seg, i));
            st = LINE;
          } else if (c === '/' && n === '*') {
            parts.push(text.slice(seg, i));
            st = BLOCK;
            i++;
          } else if (c === ';') {
            parts.push(text.slice(seg, i));
            emit();
            seg = i + 1;
          }
          break;
        case SQ:
        case DQ: {
          const q = st === SQ ? "'" : '"';
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === q) {
            if (n === q) i++;
            else st = N;
          }
          break;
        }
        case BQ:
          if (c === '`') st = N;
          break;
        case LINE:
          if (c === '\n') {
            st = N;
            seg = i;
          }
          break;
        case BLOCK:
          if (c === '*' && n === '/') {
            st = N;
            i++;
            seg = i + 1;
          }
          break;
      }
    }
    if (st !== LINE && st !== BLOCK && seg < i) parts.push(text.slice(seg, i));
    return i;
  };
  for await (const chunk of input as AsyncIterable<string>) {
    // One char of lookahead: the last char waits for the next chunk, unless a pair (*/, '') used it.
    const text = carry + chunk;
    carry = text.slice(scan(text, Math.max(0, text.length - 1)));
  }
  scan(carry, carry.length);
  emit();
}

const ESC: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', Z: '\x1a', b: '\b' };
const isSpace = (c: string | undefined) => c === ' ' || c === '\n' || c === '\r' || c === '\t';

/** Calls `on` with each `(…)` tuple of an INSERT's VALUES part, starting at `i`. */
export function eachTuple(s: string, i: number, on: (row: Value[]) => void): void {
  const n = s.length;
  for (;;) {
    while (i < n && s[i] !== '(') i++;
    if (i >= n) return;
    i++;
    const row: Value[] = [];
    for (;;) {
      while (isSpace(s[i])) i++;
      if (s[i] === "'" || s[i] === '"') {
        const q = s[i];
        let out = '';
        let j = i + 1;
        let seg = j;
        for (;;) {
          if (j >= n) throw new Error('unterminated string in a tuple');
          const d = s[j];
          if (d === '\\') {
            out += s.slice(seg, j) + (ESC[s[j + 1]] ?? s[j + 1]);
            j += 2;
            seg = j;
          } else if (d === q) {
            if (s[j + 1] === q) {
              out += s.slice(seg, j) + q;
              j += 2;
              seg = j;
            } else {
              out += s.slice(seg, j);
              j++;
              break;
            }
          } else j++;
        }
        row.push(out);
        i = j;
      } else {
        let j = i;
        while (j < n && s[j] !== ',' && s[j] !== ')') j++;
        const tok = s.slice(i, j).trim();
        const num = Number(tok);
        row.push(tok.toUpperCase() === 'NULL' ? null : tok !== '' && Number.isFinite(num) ? num : tok);
        i = j;
      }
      while (isSpace(s[i])) i++;
      if (s[i] === ',') {
        i++;
        continue;
      }
      if (s[i] === ')') {
        i++;
        break;
      }
      throw new Error(`malformed tuple near "${s.slice(Math.max(0, i - 20), i + 20)}"`);
    }
    on(row);
  }
}

/** Column names of a CREATE TABLE body (keys and constraints skipped). */
export function createColumns(sql: string): string[] {
  const open = sql.indexOf('(');
  const close = sql.lastIndexOf(')');
  const body = sql.slice(open + 1, close);
  const defs: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      if (c === quote && body[i - 1] !== '\\') quote = '';
    } else if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      defs.push(body.slice(start, i));
      start = i + 1;
    }
  }
  defs.push(body.slice(start));
  return defs.map((d) => /^\s*`([^`]+)`/.exec(d)?.[1]).filter((x): x is string => !!x);
}

const CREATE = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([\w$]+)`?\s*\(/i;
const INSERT = /^(?:INSERT(?:\s+IGNORE)?|REPLACE)\s+INTO\s+`?([\w$]+)`?\s*(?:\(([^)]*)\))?\s*VALUES\s*/i;

/**
 * Reads files in order (a schema file first, then dumps): CREATE TABLE statements set the
 * columns used by later INSERTs without a column list. `want` lists the tables to keep;
 * `count` counts rows of every table (inspect).
 */
export async function readDump(files: readonly string[], want: ReadonlySet<string>, count = false): Promise<Dump> {
  const dump: Dump = { tables: new Map(), counts: new Map(), creates: new Map(), problems: [] };
  const warned = new Set<string>();
  const problem = (table: string, what: string) => {
    if (warned.has(table)) return;
    warned.add(table);
    dump.problems.push(`${table}: ${what}`);
  };
  for (const file of files) {
    await eachStatement(file, (sql) => {
      const c = CREATE.exec(sql);
      if (c) {
        dump.creates.set(c[1].toLowerCase(), createColumns(sql));
        return;
      }
      const m = INSERT.exec(sql);
      if (!m) return;
      const name = m[1].toLowerCase();
      const keep = want.has(name);
      if (!keep && !count) return;
      const columns = m[2] ? m[2].split(',').map((x) => x.trim().replace(/`/g, '')) : dump.creates.get(name);
      if (!columns) {
        problem(name, 'no CREATE TABLE seen before its INSERTs (pass the schema file first)');
        return;
      }
      let table = dump.tables.get(name);
      if (keep && !table) dump.tables.set(name, (table = { columns, rows: [] }));
      let n = 0;
      try {
        eachTuple(sql, m[0].length, (row) => {
          n++;
          if (!table) return;
          if (row.length !== columns.length) {
            problem(name, `a row has ${row.length} values for ${columns.length} columns: the schema doesn’t match this dump`);
            return;
          }
          // Rows of an INSERT with its own column list are reordered to the table's first list.
          if (m[2] && table.columns !== columns) {
            const at = new Map(columns.map((col, i) => [col.toLowerCase(), i]));
            table.rows.push(table.columns.map((col) => row[at.get(col.toLowerCase()) ?? -1] ?? null));
          } else table.rows.push(row);
        });
      } catch (e) {
        problem(name, (e as Error).message);
      }
      dump.counts.set(name, (dump.counts.get(name) ?? 0) + n);
    });
  }
  return dump;
}
