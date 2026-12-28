import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { dumpFiles } from '../import-cmangos/inputs.ts';
import { readDump } from '../import-cmangos/sql.ts';
import { visitNames, type NameKind, type NamesFile, type QuestTexts } from '../../src/content/names.ts';
import { acRows, fetchSources, mzColumn, readTables, ROOT, type Product } from './sources.ts';

/*
 * npm run names -- fetch [--force]   the French sources into local/locales/ (sources.ts): the client's tables from the CDN, the SQL files.
 * npm run names -- build             src/content/names/fr.json, from those and world.json; run it after an import.
 *   What no source names stays English and is listed, with the kinds' counts, in local/import/names-fr.txt.
 *   tools/names/hand.json holds the few names no source has (the instances' wings, the objectives' own words…) and wins over them.
 */

/** World names that are several names: « Stormwind, Elwynn », « Ratchet and Booty Bay ». */
const COMPOUND: Partial<Record<NameKind, { split: string; join: string }>> = { graveyard: { split: ', ', join: ', ' }, route: { split: ' and ', join: ' – ' } };

const digits = (s: string): string => (s.replace(/\$[a-z]/gi, '').match(/\d+/g) ?? []).sort().join();

/** A text a source gives as French, when it is: some rows of AzerothCore's are the English one (with the web page's « &nbsp; » and « &lt;name&gt; » in it). */
const french = (s: string | undefined): string | undefined => {
  if (!s || /&[a-z]+;/.test(s)) return undefined;
  const words = (list: string): number => (s.match(new RegExp(`(?<!\\p{L})(${list})(?!\\p{L})`, 'giu')) ?? []).length;
  return words('the|you|your|and|with|have|this|that|will|from|are|is') > words('les?|la|vous|votre|et|avec|une?|des?|du|est|pour|que|qui|dans') ? undefined : s;
};
/** What a later patch's rows say of themselves: « [DEPRECATED 4.x] Zamek », « [PÉRIMÉ 4].xJorn », « <NYI> ». */
const MARKER = /\s*(?:\[(?:DEPRECATED|PÉRIMÉ|INUTILISÉ)[^\]]*\](?:\.x)?|<NYI>)\s*/g;

/** The achievements of our own, one a zone: their texts from the zone's name. */
const PATTERNS: Partial<Record<NameKind, [RegExp, (zone: string) => string]>> = {
  achTitle: [/^(.+) Rares$/, (z) => `Rares : ${z}`],
  achDesc: [/^Kill the extremely rare and hard to find (.+) creatures listed below\.$/, (z) => `Tuer les créatures extrêmement rares et difficiles à trouver énumérées ci-dessous (${z}).`],
};

async function build(): Promise<void> {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8'));
  const hand = JSON.parse(readFileSync(join(ROOT, 'tools/names/hand.json'), 'utf8')) as Partial<Record<NameKind, Record<string, string>>> & { quests: Record<string, QuestTexts> };
  // Who a quest's giver is, by the name the world keeps: the dump's own creatures and objects.
  const dump = await readDump(dumpFiles(join(ROOT, 'local/cmangos')), new Set(['creature_template', 'gameobject_template']));
  const idsOf = (table: string): Map<string, number[]> => {
    const t = dump.tables.get(table)!;
    const [entry, name] = ['entry', 'name'].map((c) => t.columns.findIndex((x) => x.toLowerCase() === c));
    const out = new Map<string, number[]>();
    for (const r of t.rows) (out.get(String(r[name])) ?? out.set(String(r[name]), []).get(String(r[name]))!).push(Number(r[entry]));
    return out;
  };
  const [creatureIds, objectIds] = ['creature_template', 'gameobject_template'].map(idsOf);
  /** Any row of that name the sources translate. */
  const named = (ids: number[] | undefined, kind: 'creature' | 'object', en: string) => ids?.map((id) => find(kind, en, id)).find(Boolean);
  const era = readTables('era').tables;
  const retail = readTables('retail').tables;
  const src = (p: Product) => (p === 'era' ? era : retail);

  /** A table's column by id, and by its English text (the first row that is translated). */
  const cache = new Map<string, { byId: Map<number, [string, string]>; byText: Map<string, string> }>();
  const column = (p: Product, table: string, col: string) => {
    const key = `${p}.${table}.${col}`;
    let c = cache.get(key);
    if (!c) {
      const fr = new Map(src(p).frFR[table].map((r) => [r.ID, r[col]]));
      c = { byId: new Map(), byText: new Map() };
      for (const r of src(p).enUS[table]) {
        const to = fr.get(r.ID)?.trim();
        const en = r[col]?.trim();
        if (!to || !en) continue;
        c.byId.set(r.ID, [en, to]);
        if (!c.byText.has(en) || c.byText.get(en) === en) c.byText.set(en, to);
      }
      cache.set(key, c);
    }
    return c;
  };
  /** By id when the row still bears this English name, else by the name. */
  const from = (p: Product, table: string, col: string) => (en: string, id?: number): string | undefined => {
    const c = column(p, table, col);
    const row = id === undefined ? undefined : c.byId.get(id);
    return row?.[0] === en ? row[1] : c.byText.get(en);
  };
  /** By id whatever the English says (our name comes from elsewhere). */
  const byId = (p: Product, table: string, col: string) => (_: string, id?: number): string | undefined => (id === undefined ? undefined : column(p, table, col).byId.get(id)?.[1]);

  const creatures = acRows('ac-creature.sql');
  const mzCreature = mzColumn('mz-creature.sql', 'name');
  const mzTitle = mzColumn('mz-creature.sql', 'subname');
  const objects = acRows('ac-object.sql');
  const mzObject = mzColumn('mz-object.sql', 'name');
  const quests = acRows('ac-quest.sql');
  const rewards = acRows('ac-reward.sql');
  const mzQuest = { title: mzColumn('mz-quest.sql', 'title'), details: mzColumn('mz-quest.sql', 'details'), objectives: mzColumn('mz-quest.sql', 'objectives'), reward: mzColumn('mz-quest.sql', 'offerrewardtext') };
  const sql = (ac: Map<number, string[]>, k: number, mz?: Map<number, string>) => (_: string, id?: number) => (id === undefined ? undefined : ac.get(id)?.[k] || mz?.get(id));

  type Source = (en: string, id?: number) => string | undefined;
  const area: Source[] = [from('retail', 'AreaTable', 'AreaName_lang'), from('era', 'AreaTable', 'AreaName_lang')];
  const spell: Source[] = [from('era', 'SpellName', 'Name_lang')];
  const instance: Source[] = [from('retail', 'Map', 'MapName_lang'), ...area, from('era', 'Map', 'MapName_lang')];
  const SOURCES: Record<NameKind, Source[]> = {
    creature: [sql(creatures, 0, mzCreature), (en, id) => (id === undefined ? named(creatureIds.get(en), 'creature', en) : undefined)],
    title: [sql(creatures, 1, mzTitle)],
    item: [from('retail', 'ItemSparse', 'Display_lang'), from('era', 'ItemSparse', 'Display_lang'), byId('era', 'ItemSparse', 'Display_lang')],
    object: [sql(objects, 0, mzObject)],
    area, graveyard: area, route: area, instance,
    taxi: [from('retail', 'TaxiNodes', 'Name_lang'), from('era', 'TaxiNodes', 'Name_lang')],
    floor: [from('retail', 'UiMap', 'Name_lang'), from('retail', 'UiMapGroupMember', 'Name_lang'), ...instance],
    faction: [from('retail', 'Faction', 'Name_lang'), from('era', 'Faction', 'Name_lang')],
    spell,
    suffix: [from('era', 'ItemRandomProperties', 'Name_lang')],
    set: [byId('era', 'ItemSet', 'Name_lang')],
    talentTab: [byId('era', 'TalentTab', 'Name_lang')],
    family: [from('era', 'CreatureFamily', 'Name_lang')],
    enchant: [from('era', 'SpellItemEnchantment', 'Name_lang')],
    focus: [from('era', 'SpellFocusObject', 'Name_lang')],
    achTitle: [from('retail', 'Achievement', 'Title_lang')],
    achDesc: [from('retail', 'Achievement', 'Description_lang')],
    quest: [sql(quests, 0, mzQuest.title)],
    // A quest's giver is a creature, an object or an item, by name alone: filled from theirs below.
    giver: [],
    goal: [sql(quests, 3)],
    line: [],
  };

  const names: Partial<Record<NameKind, Record<string, string>>> = {};
  const votes = new Map<string, Map<string, number>>();
  const texts: Record<string, QuestTexts> = {};
  const missing = new Map<string, Set<string>>();
  const seen = new Map<string, Set<string>>();
  const note = (m: Map<string, Set<string>>, k: string, x: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(x);
  const byRow = new Map<string, string>();
  const vote = (kind: NameKind, en: string, to: string | undefined, id?: number): void => {
    note(seen, kind, en);
    if (!to) return note(missing, kind, id === undefined ? en : `${en} (${id})`), undefined;
    const key = `${kind}\u0000${en}`;
    const v = votes.get(key) ?? votes.set(key, new Map()).get(key)!;
    v.set(to, (v.get(to) ?? 0) + 1);
    if (id !== undefined) byRow.set(`${key}#${id}`, to);
  };
  const find = (kind: NameKind, en: string, id?: number): string | undefined => {
    const own = hand[kind]?.[en];
    if (own) return own;
    const p = PATTERNS[kind];
    const zone = p?.[0].exec(en)?.[1];
    if (p && zone) return p[1](find('area', zone) ?? zone);
    for (const s of SOURCES[kind]) {
      const to = s(en, id)?.replace(MARKER, '').replace(/\s+/g, ' ').trim();
      if (to) return to;
    }
    return undefined;
  };
  const givers: string[] = [];

  visitNames(world, {
    name(kind, en, id) {
      const c = COMPOUND[kind];
      if (kind === 'giver') givers.push(en);
      else if (kind === 'line') {
        // A « use » objective's own words: the quest's ObjectiveText1-4, in order.
        const own = (quests.get(id!) ?? []).slice(5, 9).filter(Boolean);
        const k = lineAt.get(id!) ?? 0;
        lineAt.set(id!, k + 1);
        vote(kind, en, hand.line?.[en] ?? own[k], id);
      } else if (c && !hand[kind]?.[en]) {
        const parts = en.split(c.split).map((p) => find(kind, p));
        vote(kind, en, parts.every(Boolean) ? parts.join(c.join) : undefined, id);
      } else vote(kind, en, find(kind, en, id), id);
      return en;
    },
    quest(id, text) {
      const out: QuestTexts = {};
      const pick = (k: keyof QuestTexts, acRow: string | undefined, mzRow: string | undefined) => {
        const [ac, mz] = [french(acRow), french(mzRow)];
        const en = text[k];
        if (!en) return;
        // The official client's row, unless its numbers are a later patch's and the 1.12 pack's are ours.
        const to = ac && mz && digits(ac) !== digits(en) && digits(mz) === digits(en) ? mz : ac || mz;
        note(seen, `quest ${k}`, String(id));
        const own = hand.quests[id]?.[k];
        if (own || to) out[k] = own ?? to;
        else note(missing, `quest ${k}`, String(id));
      };
      pick('details', quests.get(id)?.[1], mzQuest.details.get(id));
      pick('objectives', quests.get(id)?.[2], mzQuest.objectives.get(id));
      pick('reward', rewards.get(id)?.[0], mzQuest.reward.get(id));
      if (Object.keys(out).length) texts[id] = out;
    },
    effect: (l) => l,
  });

  // The most given translation of each English name.
  const settle = () => {
    for (const [key, v] of votes) {
      const [kind, en] = key.split('\u0000') as [NameKind, string];
      const to = [...v].sort((a, b) => b[1] - a[1])[0][0];
      (names[kind] ??= {})[en] = to;
    }
    // The rows named otherwise than most of their namesakes (« Marchande », « Marchand »).
    for (const [row, to] of byRow) {
      const [kind, key] = row.split('\u0000') as [NameKind, string];
      if (names[kind]![key.replace(/#\d+$/, '')] !== to) names[kind]![key] = to;
    }
    byRow.clear();
    votes.clear();
  };
  settle();
  for (const en of givers) vote('giver', en, names.creature?.[en] ?? named(creatureIds.get(en), 'creature', en) ?? named(objectIds.get(en), 'object', en) ?? column('era', 'ItemSparse', 'Display_lang').byText.get(en));
  settle();

  // A name the same in both languages needs no row, except where another kind may miss it.
  const file: NamesFile = { lang: 'fr', names: {}, quests: texts };
  for (const kind of Object.keys(names).sort() as NameKind[]) file.names[kind] = Object.fromEntries(Object.entries(names[kind]!).filter(([en, to]) => en !== to || kind === 'spell').sort(([a], [b]) => (a < b ? -1 : 1)));
  const out = join(ROOT, 'src/content/names/fr.json');
  mkdirSync(dirname(out), { recursive: true });
  // The client's hand set straight, as the game's own French is: « d’Elwynn » (« C'Thun » is a name, no elision), « Les Tarides » without its « (the Barrens) ».
  const own = new Set([...seen.values()].flatMap((names) => [...names].flatMap((en) => en.match(/(?<!\p{L})\p{L}'\p{L}+/gu) ?? [])));
  const set = (to: string): string => to.replaceAll(' (the Barrens)', '').replace(/(?<![\p{L}'’])((?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|aujourd)')(\p{L}+)/giu, (all, head: string, word: string) => (own.has(all) ? all : head.slice(0, -1) + '’' + word));
  const text = JSON.stringify(file, (_, x) => (typeof x === 'string' ? set(x) : x));
  writeFileSync(out, text);

  const lines = [...seen].map(([k, s]) => `${k}: ${s.size - (missing.get(k)?.size ?? 0)}/${s.size}`);
  const report = [...lines, '', ...[...missing].flatMap(([k, s]) => [`== ${k}: ${s.size} left in English`, ...s, ''])].join('\n');
  mkdirSync(join(ROOT, 'local/import'), { recursive: true });
  writeFileSync(join(ROOT, 'local/import/names-fr.txt'), report);
  console.log(`${lines.join('\n')}\n${out}: ${(text.length / 1e6).toFixed(1)} MB; the names left in English: local/import/names-fr.txt`);
}
const lineAt = new Map<number, number>();

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'fetch') await fetchSources(rest.includes('--force'));
else if (cmd === 'build') await build();
else {
  console.error('npm run names -- fetch [--force] | build');
  process.exit(2);
}
