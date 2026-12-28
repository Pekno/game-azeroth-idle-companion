import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { keyOf, NUMBER } from '../../src/i18n/index.ts';
import { visitNames } from '../../src/content/names.ts';

/*
 * The game's text as the code writes it: every tr`…`, tr('…') and msg`…` of src/, by its key in the languages' tables
 * (src/i18n/<lang>.json), with where it is first written; the page's own (index.html); the tooltip lines the import wrote in
 * the world; and the French words the game keeps as ids and shows through tr(variable), listed in WORDS.
 */

/** The ids that are French words, shown through tr(id): the classes, the stats, the item types and slots, the craft orders' states. */
export const WORDS: readonly string[] = [
  'Guerrier', 'Paladin', 'Chasseur', 'Voleur', 'Prêtre', 'Chaman', 'Mage', 'Démoniste', 'Druide',
  'Endurance', 'Agilité', 'Force', 'Esprit', 'Intelligence',
  'Épée', 'Masse', 'Cuir', 'Dague', 'Mailles', 'Hache', 'Bâton', 'Tissu', 'Bouclier', 'Baguette', 'Arme d’hast', 'Arbalète', 'Divers', 'Arme à feu', 'Plaques', 'Arc', 'Totem', 'Idole', 'Libram', 'Arme de pugilat', 'Arme de jet', 'Canne à pêche',
  'En cours', 'Prête', 'Livrée', 'Annulée', 'exclu', 'exclue', 'retiré', 'retirée',
  'Une main', 'Deux mains', 'Main gauche', 'Tenu en main gauche', 'À distance', 'Tête', 'Cou', 'Épaules', 'Dos', 'Torse', 'Poignets', 'Mains', 'Taille', 'Jambes', 'Pieds', 'Doigt', 'Bijou',
];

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

/** The lines the import wrote in French in the world, their numbers as `{0}`…; a line that names a spell is its first words' key (names.ts). */
export function worldKeys(root: string): string[] {
  const world = JSON.parse(readFileSync(join(root, 'src/content/world.json'), 'utf8'));
  const keys = new Set<string>();
  visitNames(world, {
    name: (_kind, en) => en,
    quest: () => undefined,
    effect: (l) => {
      let n = 0;
      const key = l.replace(NUMBER, () => `{${n++}}`);
      const head = /^(Chances quand vous touchez|Utiliser|Équipé)\s: /.exec(l);
      // What follows is the spell's own English name, or our French.
      keys.add(head && !/[éèàêç’]|\b(les|de|la|vos|une?|points?)\b/.test(l.slice(head[0].length)) ? head[0] : key);
      return l;
    },
  });
  return [...keys];
}

/** The page's own words: index.html's texts, and the attributes a player reads. */
export function pageKeys(root: string): string[] {
  const body = readFileSync(join(root, 'index.html'), 'utf8').replace(/^[\s\S]*<body>/, '');
  const found = [...body.matchAll(/>([^<>]+)</g), ...body.matchAll(/(?:title|aria-label)="([^"]+)"/g)].map((m) => m[1]);
  return [...new Set(found)].filter((s) => /\p{L}{2}/u.test(s));
}

/** Every key a language's table must hold, with where it is written. */
export function allKeys(root: string): Map<string, string[]> {
  const out = scanKeys(root);
  for (const [where, keys] of [['index.html', pageKeys(root)], ['world.json', worldKeys(root)], ['words', WORDS]] as const) for (const k of keys) if (!out.has(k)) out.set(k, [where]);
  return out;
}

/** The values a translation uses that its French doesn't give. */
export const strangers = (key: string, to: string): string[] => (to.match(/\{\d+\}/g) ?? []).filter((p) => !key.includes(p));
