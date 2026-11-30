import type { Content } from '../content/types.ts';
import { classLabel, heroLabel, raceLabel, roleLabel } from './labels.ts';

/*
 * The Assets tab's index and matcher: one entry per asset the workshop can show, found by name or id. Pure (no DOM, no
 * sheets registry): it takes plain lists of keys, so a Node unit test builds it from the content alone.
 *
 * Matching, in this order: an exact id (`478`, `npc:46`, `item:5375`, `zone:12`, a sheet key), then a name that starts with
 * the query, then a word of a name that starts with it, then a name that contains it. Case and accents do not count.
 * Ties keep the index order (creatures first).
 */

export const KINDS = ['creature', 'node', 'flora', 'npc', 'steed', 'rider', 'hero', 'object', 'town', 'glue', 'item', 'spell', 'icon', 'frame'] as const;
export type Kind = (typeof KINDS)[number];

/** The chips' labels (the plural of each kind). */
export const KIND_LABELS: Readonly<Record<Kind, string>> = {
  creature: 'Creatures',
  node: 'Nodes',
  flora: 'Flora',
  npc: 'NPCs',
  steed: 'Mounts',
  rider: 'Riders',
  hero: 'Heroes',
  object: 'Objects',
  town: 'Town pieces',
  glue: 'Glue scenes',
  item: 'Items',
  spell: 'Spells',
  icon: 'UI icons',
  frame: 'Frames',
};

export interface AssetEntry {
  kind: Kind;
  /** The id of the hash `#assets/<kind>/<id>`: a display id, a sheet key, `item:5375`, a spell id… */
  id: string;
  /** The name shown (the creature's most common name, "Copper Vein", "Troll Mage"…). */
  name: string;
  /** The line under the name (`display 478`, `item:5375`, `elwynn.tree01`). */
  sub: string;
  /** The exact-match keys, as typed (compared normalized). */
  ids: string[];
  /** Every name searched by substring, as shown (compared normalized). */
  words: string[];
  /** `ids` normalized. */
  nids: string[];
  /** `words` normalized. */
  nwords: string[];
  /** The words of `nwords` cut at anything that is not a letter or a digit. */
  tokens: string[];
}

export interface AssetIndex {
  /** In index order: the kinds in `KINDS` order, each in the order its list gave. */
  entries: AssetEntry[];
  byKind: Record<Kind, AssetEntry[]>;
  /** An entry by `<kind>/<id>`. */
  byKey: Map<string, AssetEntry>;
}

/** Lower case, no accents, one space between words. */
export const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* ---------- who wears a creature display, and where ---------- */

export interface Wearer {
  /** `npc:<entry>`. */
  id: string;
  name: string;
  level: [number, number];
  rank?: string;
}
export interface Place {
  kind: 'zone' | 'dungeon' | 'raid';
  id: string;
  name: string;
}
export interface DisplayUse {
  /** The creatures wearing it, most levels first is not a rule: world order. */
  wearers: Wearer[];
  /** The zones, dungeons and raids that field it. */
  places: Place[];
  /** Names with the number of creatures that carry each, most common first. */
  names: string[];
}

type UseContent = Pick<Content, 'zones' | 'dungeons' | 'raids' | 'creatures' | 'races'>;

/** The creatures wearing each display and the places that field it, from the content alone. */
export function displayUses(content: UseContent): Map<number, DisplayUse> {
  const uses = new Map<number, { wearers: Map<string, Wearer>; places: Map<string, Place>; count: Map<string, number> }>();
  const slot = (d: number) => {
    let u = uses.get(d);
    if (!u) uses.set(d, (u = { wearers: new Map(), places: new Map(), count: new Map() }));
    return u;
  };
  const wear = (d: number, id: string, name: string, level: [number, number], rank?: string): void => {
    const u = slot(d);
    if (u.wearers.has(id)) return;
    u.wearers.set(id, { id, name, level, rank });
    u.count.set(name, (u.count.get(name) ?? 0) + 1);
  };
  const place = (d: number, p: Place): void => {
    slot(d).places.set(p.id, p);
  };
  for (const c of Object.values(content.creatures)) wear(c.display, c.id, c.name, c.level, c.rank);
  for (const z of content.zones) {
    for (const m of z.mobs) {
      wear(m.display, m.id, m.name, m.level, m.rank);
      place(m.display, { kind: 'zone', id: z.id, name: z.name });
    }
  }
  const instances: Array<readonly [Place['kind'], Content['dungeons'][number] | Content['raids'][number]]> = [...content.dungeons.map((d) => ['dungeon', d] as const), ...content.raids.map((r) => ['raid', r] as const)];
  for (const [kind, inst] of instances) {
    const here: Place = { kind, id: inst.id, name: inst.name };
    for (const b of inst.bosses) {
      const c = content.creatures[b.id];
      wear(b.look.display, b.id, b.name, [b.level, b.level], c?.rank);
      place(b.look.display, here);
    }
    for (const p of inst.packs) {
      place(p.look.display, here);
      const u = slot(p.look.display);
      if (!u.count.has(p.name)) u.count.set(p.name, 0.5);
      for (const m of p.mobs) {
        const c = content.creatures[m.id];
        if (!c) continue;
        wear(c.display, c.id, c.name, c.level, c.rank);
        place(c.display, here);
      }
    }
  }
  // The druids' forms and the hunters' pets are creatures of no zone: named by their race.
  for (const r of content.races) {
    if (r.forms) {
      const f = r.forms;
      for (const [d, label] of [[f.bear, 'bear'], [f.cat, 'cat'], ...(f.moonkin ? [[f.moonkin, 'moonkin']] : []), ...(f.travel ? [[f.travel, 'travel']] : [])] as Array<[number, string]>) {
        const u = slot(d);
        const n = `${raceLabel(r.id)} druid ${label} form`;
        if (!u.count.has(n)) u.count.set(n, 0.25);
      }
    }
    if (r.pet) {
      const u = slot(r.pet.display);
      if (!u.count.has(r.pet.name)) u.count.set(r.pet.name, 0.75);
    }
  }
  const out = new Map<number, DisplayUse>();
  for (const [d, u] of uses) {
    const names = [...u.count].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    out.set(d, { wearers: [...u.wearers.values()], places: [...u.places.values()], names });
  }
  return out;
}

/* ---------- the index ---------- */

export interface FloraIndexInput {
  /** Each set and its piece keys (`<set>.<piece>`). */
  sets: Iterable<{ name: string; pieces: readonly string[] }>;
  /** A zone scene (`zone:12`) or an instance id and the set it wears. */
  zones: Iterable<readonly [string, string]>;
  instances: Iterable<readonly [string, string]>;
}

export interface IndexInput {
  content: Content;
  /** The baked sheets, by kind (every list optional). */
  /** The monster sheets: a display, or a look key `<display>.<mh>.<oh>`. */
  monsters?: readonly (number | string)[];
  nodes?: readonly number[];
  steeds?: readonly number[];
  riders?: readonly string[];
  heroes?: readonly string[];
  npcs?: readonly string[];
  objects?: readonly number[];
  town?: readonly string[];
  glues?: readonly string[];
  flora?: FloraIndexInput;
  /** UI icon ids and art ids (frames, backdrops). */
  icons?: readonly string[];
  frames?: readonly string[];
}

const GENDER = { m: 'Male', f: 'Female' } as const;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "ironforgeInn" -> "iron forge inn" style split on capitals. */
const spaced = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

/** A steed display's names: "Human mount", "Human epic mount", the flyer's name. */
export function steedNames(content: Pick<Content, 'races' | 'flyers'>): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const add = (d: number, n: string) => {
    const l = out.get(d) ?? [];
    if (!l.includes(n)) l.push(n);
    out.set(d, l);
  };
  for (const r of content.races) {
    add(r.mountDisplays[0], `${raceLabel(r.id)} mount`);
    add(r.mountDisplays[1], `${raceLabel(r.id)} epic mount`);
  }
  for (const f of content.flyers) add(f.display, f.name);
  return out;
}

/** "Innkeeper · Human · Female" for an NPC sheet key `<role>[.<n>].<race>.<g>`. */
export function npcLabel(key: string): string {
  const m = /^([A-Za-z]+)(?:\.(\d+))?\.([^.]+)\.([mf])$/.exec(key);
  if (!m) return key;
  return `${roleLabel(m[1])}${m[2] ? ` ${m[2]}` : ''} · ${raceLabel(m[3])} · ${GENDER[m[4] as 'm' | 'f']}`;
}

/** "Troll Mage · Female" for a hero sheet key. */
export function heroKeyLabel(key: string): string {
  const [race, cls, g] = key.split('.');
  return `${heroLabel(race, cls)} · ${GENDER[g as 'm' | 'f'] ?? g}`;
}

/** "Main menu", "Orc character select". */
export function glueLabel(scene: string): string {
  return scene === 'mainmenu' ? 'Main menu' : `${raceLabel(scene.replace(/^ui_/, ''))} character select`;
}

export function buildIndex(input: IndexInput): AssetIndex {
  const { content } = input;
  const byKind = Object.fromEntries(KINDS.map((k) => [k, [] as AssetEntry[]])) as unknown as Record<Kind, AssetEntry[]>;
  const byKey = new Map<string, AssetEntry>();
  const add = (kind: Kind, id: string, name: string, sub: string, ids: string[], words: string[] = [name]): void => {
    const key = `${kind}/${id}`;
    if (byKey.has(key)) return;
    const allWords = [...new Set(words)];
    const nwords = allWords.map(norm);
    const e: AssetEntry = { kind, id, name, sub, ids, words: allWords, nids: ids.map(norm), nwords, tokens: [...new Set(nwords.flatMap((w) => w.split(/[^a-z0-9]+/).filter(Boolean)))] };
    byKind[kind].push(e);
    byKey.set(key, e);
  };

  // Creatures, one per baked display.
  const uses = displayUses(content);
  for (const m of input.monsters ?? []) {
    const key = String(m);
    const d = Number(key.split('.')[0]);
    const u = uses.get(d);
    const ids = [...new Set([key, String(d), ...(u?.wearers.flatMap((w) => [w.id, w.id.replace(/^npc:/, '')]) ?? [])])];
    const names = u?.names.length ? u.names : [`Display ${d}`];
    add('creature', key, names[0], key === String(d) ? `display ${d}` : `look ${key}`, ids, names);
  }

  // Nodes: veins and bushes, named by the zone nodes wearing the display.
  const nodeNames = new Map<number, { names: string[]; ids: string[] }>();
  for (const z of content.zones) {
    for (const n of z.nodes) {
      const slot = nodeNames.get(n.display) ?? { names: [], ids: [] };
      if (!slot.names.includes(n.name)) slot.names.push(n.name);
      slot.ids.push(n.id, n.id.replace(/^node:/, '').replace(/@.*$/, ''));
      nodeNames.set(n.display, slot);
    }
  }
  for (const d of input.nodes ?? []) {
    const n = nodeNames.get(d);
    add('node', String(d), n?.names[0] ?? `Node ${d}`, `display ${d}`, [String(d), ...(n?.ids ?? [])], n?.names.length ? n.names : [`Node ${d}`]);
  }

  // Flora pieces, also found by their set and by the zones and instances that wear the set.
  if (input.flora) {
    const places = new Map<string, Array<{ id: string; name: string }>>();
    const nameOf = new Map<string, string>([...content.zones.map((z) => [z.id, z.name] as const), ...content.dungeons.map((d) => [d.id, d.name] as const), ...content.raids.map((r) => [r.id, r.name] as const)]);
    for (const [scene, set] of [...input.flora.zones, ...input.flora.instances]) {
      const l = places.get(set) ?? [];
      l.push({ id: scene, name: nameOf.get(scene) ?? scene });
      places.set(set, l);
    }
    for (const s of input.flora.sets) {
      const where = places.get(s.name) ?? [];
      for (const key of s.pieces) {
        add('flora', key, key, `${s.name} set`, [key, s.name, ...where.map((p) => p.id)], [key, s.name, ...where.map((p) => p.name)]);
      }
    }
  }

  // Game people.
  for (const key of input.npcs ?? []) {
    const m = /^([A-Za-z]+)(?:\.(\d+))?\.([^.]+)\.([mf])$/.exec(key);
    const name = npcLabel(key);
    add('npc', key, name, key, [key], m ? [name, roleLabel(m[1]), raceLabel(m[3]), GENDER[m[4] as 'm' | 'f'], key] : [name]);
  }

  // Mounts.
  const steeds = steedNames(content);
  for (const d of input.steeds ?? []) {
    const names = steeds.get(d) ?? [`Steed ${d}`];
    add('steed', String(d), names[0], `display ${d}`, [String(d)], names);
  }

  // Riders: a hero on a steed.
  for (const key of input.riders ?? []) {
    const at = key.lastIndexOf('.');
    const hero = key.slice(0, at);
    const d = Number(key.slice(at + 1));
    const [race, cls, g] = hero.split('.');
    const mounts = steeds.get(d) ?? [`steed ${d}`];
    const name = `${heroLabel(race, cls)} riding ${mounts[0]}`;
    add('rider', key, name, key, [key], [name, ...mounts.map((m) => `${heroLabel(race, cls)} ${m}`), GENDER[g as 'm' | 'f'] ?? g]);
  }

  // Heroes.
  for (const key of input.heroes ?? []) {
    const [race, cls, g] = key.split('.');
    const name = `${heroLabel(race, cls)} · ${GENDER[g as 'm' | 'f'] ?? g}`;
    add('hero', key, name, key, [key], [name, heroLabel(race, cls), `${raceLabel(race)} ${classLabel(cls)}`, key]);
  }

  // Objects (the road chest).
  const objectNames = new Map<number, string>();
  for (const [role, d] of Object.entries(content.objectDisplays)) objectNames.set(d, `${cap(role)} (game object)`);
  for (const d of input.objects ?? []) {
    const n = objectNames.get(d) ?? `Object ${d}`;
    add('object', String(d), n, `display ${d}`, [String(d)], [n]);
  }

  // Town pieces.
  for (const key of input.town ?? []) {
    const [style, piece] = key.split('.');
    const name = `${cap(style)} ${spaced(piece)}`;
    add('town', key, name, key, [key], [name, key]);
  }

  // Glue scenes.
  for (const scene of input.glues ?? []) {
    const name = glueLabel(scene);
    add('glue', scene, name, scene, [scene], [name, scene]);
  }

  // Items and spells.
  for (const [key, it] of Object.entries(content.items)) {
    const bare = key.replace(/^item:/, '');
    add('item', key, it.name, key, [key, bare], [it.name]);
  }
  for (const s of Object.values(content.spells)) {
    const name = s.rank > 1 ? `${s.name} (Rank ${s.rank})` : s.name;
    add('spell', String(s.id), name, `spell ${s.id}`, [String(s.id), `spell:${s.id}`], [name, s.name]);
  }

  for (const id of input.icons ?? []) add('icon', id, id, 'UI icon', [id]);
  for (const id of input.frames ?? []) add('frame', id, id, 'art', [id]);

  return { entries: KINDS.flatMap((k) => byKind[k]), byKind, byKey };
}

/* ---------- the matcher ---------- */

/** 0 = no match, else the tier: 4 an exact id, 3 a name that starts with the query, 2 a word that does, 1 a name that contains it. */
function tierOf(e: AssetEntry, q: string): number {
  if (e.nids.includes(q)) return 4;
  if (e.nwords.some((w) => w.startsWith(q))) return 3;
  if (e.tokens.some((t) => t.startsWith(q))) return 2;
  if (e.nwords.some((w) => w.includes(q))) return 1;
  return 0;
}

/** Every entry matching the query, best first (an empty query: all, in index order). */
export function rankAll(index: AssetIndex, query: string): AssetEntry[] {
  const q = norm(query);
  if (!q) return index.entries;
  const hits: Array<[AssetEntry, number, number]> = [];
  index.entries.forEach((e, i) => {
    const t = tierOf(e, q);
    if (t) hits.push([e, t, i]);
  });
  hits.sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  return hits.map((h) => h[0]);
}

/** The ranked entries of one kind (or of all). */
export function search(index: AssetIndex, query: string, kind?: Kind | null): AssetEntry[] {
  if (!norm(query)) return kind ? index.byKind[kind] : index.entries;
  const all = rankAll(index, query);
  return kind ? all.filter((e) => e.kind === kind) : all;
}

/** How many entries of each kind a result list holds. */
export function countKinds(results: readonly AssetEntry[]): Record<Kind, number> {
  const out = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
  for (const e of results) out[e.kind]++;
  return out;
}

/** The per-kind counts of a query. */
export const countByKind = (index: AssetIndex, query: string): Record<Kind, number> => countKinds(rankAll(index, query));

/** An entry by kind and hash id. */
export const findEntry = (index: AssetIndex, kind: string, id: string): AssetEntry | undefined =>
  index.byKey.get(`${kind}/${id}`) ?? (kind === 'creature' && /^\d+$/.test(id) ? index.byKind.creature.find((e) => e.id.startsWith(`${id}.`)) : undefined);
