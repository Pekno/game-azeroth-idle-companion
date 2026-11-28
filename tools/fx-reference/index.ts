import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWorld } from '../lib/content.ts';
import { exportModels, modelDir } from './export.ts';
import { readListfile, readM2Fx, type M2Fx } from './m2.ts';
import { buildReference } from './reference.ts';
import { ClientTables, modelsOf, type SpellVisuals } from './visuals.ts';

/*
 * The client's own spell effects, as a reference to recreate them in pixelfx (the `spell-fx` skill):
 *
 *   npm run fx:reference -- <class> [--only "Frostbolt,Cone of Cold"] [--no-export] [--force]
 *   npm run fx:reference -- pet <npc:416> [--only Firebolt]
 *   npm run fx:reference -- shoot <class> "<spell line>" [--dist 120] [--at 1800,1950,2100] [--port 5173]
 *
 * A class: its spell lines in the world (each line's first and last rank), what the client plays for them (visuals.ts: its
 * tables), the models exported from the client when missing (export.ts: the bake's wow.export), their particles, ribbons and
 * bones read (m2.ts), and the reference written to local/client/spells/_ref/<class>/ (reference.md, index.html, visuals.json).
 * `shoot`: the workshop's « Spell effects » of that line, paused and scrubbed, its canvas screenshotted at each moment (a dev
 * server must be running on --port), into local/client/spells/_ref/shots/; the workshop's reference line is printed.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = join(ROOT, 'local/client');
const SPELLS = join(CLIENT, 'spells');
const LISTFILE = join(ROOT, 'local/wow.export/profile/Default/casc/listfile');

/** The classes by their English names (the world keys them in French). */
const CLASSES: Record<string, string> = {
  warrior: 'Guerrier', paladin: 'Paladin', hunter: 'Chasseur', rogue: 'Voleur', priest: 'Prêtre', shaman: 'Chaman', mage: 'Mage', warlock: 'Démoniste', druid: 'Druide',
};
const slugOf = (cls: string) => Object.entries(CLASSES).find(([, fr]) => fr === cls)?.[0] ?? cls.normalize('NFD').replace(/[^\w]/g, '').toLowerCase();

interface Lines {
  lines: Array<{ line: string; fr?: string; ranks: Array<{ id: number; rank: number }> }>;
}
interface World {
  classSpells: Record<string, Lines>;
  petSpells: Record<string, Lines>;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function reference(kind: 'class' | 'pet', key: string): Promise<void> {
  if (!existsSync(join(CLIENT, 'SpellXSpellVisual.csv'))) throw new Error('local/client has no SpellXSpellVisual.csv: the client tables are exported by wow.export (docs/commands/import-and-pixelize.md)');
  if (!existsSync(LISTFILE)) throw new Error(`no listfile at ${LISTFILE}: start the bake's wow.export once (npm run bake:export)`);
  const world = loadWorld() as World;
  const cls = kind === 'class' ? (CLASSES[key.toLowerCase()] ?? key) : key;
  const book = kind === 'class' ? world.classSpells[cls] : world.petSpells[cls];
  if (!book) throw new Error(`no ${kind} ${key}: ${Object.keys(kind === 'class' ? world.classSpells : world.petSpells).join(', ')}`);
  const only = arg('only')?.split(',').map((s) => s.trim().toLowerCase());
  const names = readListfile(LISTFILE);
  const tables = new ClientTables(CLIENT, names);
  const spells: SpellVisuals[] = book.lines
    .filter((l) => !only || only.includes(l.line.toLowerCase()))
    .map((l) => {
      const ends = [l.ranks[0], l.ranks[l.ranks.length - 1]].filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i);
      return { line: l.line, fr: l.fr, ids: ends.map((r) => r.id), ranks: ends.map((r) => tables.rank(r.id, r.rank)) };
    });
  if (!spells.length) throw new Error(`no line of ${cls} matches --only ${arg('only')}`);
  const models = modelsOf(spells);
  if (!flag('no-export')) await exportModels(SPELLS, models, names, flag('force'));
  const fx = new Map<string, M2Fx | null>();
  for (const m of models) {
    const file = join(modelDir(SPELLS, m), m.split('/').pop()!);
    let read: M2Fx | null = null;
    if (existsSync(file)) {
      try {
        read = readM2Fx(file, names);
        writeFileSync(join(modelDir(SPELLS, m), 'particles.json'), JSON.stringify(read, null, 1));
      } catch (e) {
        console.warn(`${m}: ${String(e)}`);
      }
    }
    fx.set(m, read);
  }
  const out = join(SPELLS, '_ref', kind === 'class' ? slugOf(cls) : `pet-${cls.replace(/\W/g, '')}`);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'visuals.json'), JSON.stringify(spells, null, 1));
  buildReference(kind === 'class' ? cls : `pet ${cls}`, spells, fx, SPELLS, out);
  const read = [...fx.values()].filter(Boolean) as M2Fx[];
  const suspect = read.flatMap((f) => f.particles.filter((p) => p.suspect).map((p) => `${f.file}: ${p.suspect!.join(', ')}`));
  console.log(`${spells.length} spells, ${models.length} models (${read.length} read), ${read.reduce((a, f) => a + f.particles.length, 0)} emitters, ${read.reduce((a, f) => a + f.ribbons.length, 0)} ribbons`);
  for (const s of suspect) console.warn(`suspect: ${s}`);
  console.log(`→ ${join(out, 'reference.md')}\n→ ${join(out, 'index.html')}`);
}

async function shoot(cls: string, line: string): Promise<void> {
  const { chromium } = await import('@playwright/test');
  const fr = CLASSES[cls.toLowerCase()] ?? cls;
  const port = arg('port') ?? '5173';
  const dist = arg('dist');
  const at = (arg('at') ?? '400,800,1200,1600,2000').split(',').map(Number);
  const out = arg('out') ?? join(SPELLS, '_ref', 'shots');
  mkdirSync(out, { recursive: true });
  // A race the class can be (`--race` to choose): the workshop never shows the canvas for a pair Classic lacks (a human shaman).
  const races = (JSON.parse(readFileSync(join(ROOT, 'src/content/base.json'), 'utf8')) as { races: { id: string; classes: string[] }[] }).races;
  const race = arg('race') ?? races.find((r) => r.classes.includes(fr))?.id ?? 'humain';
  const url = `http://localhost:${port}/workshop.html#characters/${race}.${encodeURIComponent(fr)}.m/fx/${encodeURIComponent(line)}${dist ? `?dist=${dist}` : ''}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    page.on('pageerror', (e) => console.log(`pageerror ${e.message}`));
    await page.goto(url);
    await page.waitForSelector('.fxcv', { timeout: 120_000 });
    await page.waitForTimeout(1000);
    await page.locator('.t-play').click();
    const scrub = page.locator('.t-scrub');
    for (const ms of at) {
      await scrub.evaluate((el, v) => {
        (el as HTMLInputElement).value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, ms);
      await page.waitForTimeout(200);
      const file = join(out, `${slugOf(fr)}-${line.replace(/\W+/g, '-')}${dist ? `-d${dist}` : ''}-${ms}.png`);
      await page.locator('.fxcv').screenshot({ path: file });
      console.log(file);
    }
    console.log(await page.locator('.fxrefline').innerText());
  } finally {
    await browser.close();
  }
}

const [cmd, a, b] = process.argv.slice(2);
if (!cmd || cmd.startsWith('--')) {
  console.log(`usage: npm run fx:reference -- <class> [--only "A,B"] [--no-export] [--force]\n       npm run fx:reference -- pet <npc:id> [--only A]\n       npm run fx:reference -- shoot <class> "<spell line>" [--dist px] [--at ms,ms] [--port 5173]\nclasses: ${Object.keys(CLASSES).join(', ')}`);
  process.exit(1);
}
if (cmd === 'shoot') await shoot(a, b);
else if (cmd === 'pet') await reference('pet', a);
else await reference('class', cmd);
