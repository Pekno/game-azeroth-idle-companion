import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { keyOf } from '../../src/i18n/index.ts';

/*
 * The game's text as the code writes it: every tr`…`, tr('…') and msg`…` of src/, by its key in the languages' tables
 * (src/i18n/<lang>.json), with where it is first written. A tr(variable) is not here: its words are listed in WORDS.
 */

type Node = { type: string; start: number; [k: string]: unknown };
const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && typeof (x as Node).type === 'string';

/** Every key of the code, each with the files that write it. */
export function scanKeys(root: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const src = join(root, 'src');
  for (const rel of (readdirSync(src, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.ts') && !/^i18n\/|^workshop|\/pixelfx\//.test(f)).sort()) {
    const text = readFileSync(join(src, rel), 'utf8');
    if (!/\b(tr|msg)[(`]/.test(text)) continue;
    const add = (key: string) => {
      const at = out.get(key) ?? [];
      if (!at.includes(rel)) at.push(rel);
      out.set(key, at);
    };
    const visit = (x: unknown): void => {
      if (Array.isArray(x)) return x.forEach(visit);
      if (!isNode(x)) return;
      const callee = (x.type === 'TaggedTemplateExpression' ? x.tag : x.type === 'CallExpression' ? x.callee : null) as { name?: string } | null;
      if (x.type === 'TaggedTemplateExpression' && (callee?.name === 'tr' || callee?.name === 'msg')) {
        const key = keyOf((x.quasi as { quasis: Array<{ value: { cooked: string } }> }).quasis.map((q) => q.value.cooked));
        if (/\p{L}/u.test(key.replace(/\{\d+\}/g, ''))) add(key);
      } else if (callee?.name === 'tr') {
        const arg = (x.arguments as Node[])[0];
        if (arg?.type === 'Literal' && typeof arg.value === 'string') add(arg.value);
      }
      for (const k in x) if (k !== 'type') visit(x[k]);
    };
    visit(parseSync(rel, text).program);
  }
  return out;
}
