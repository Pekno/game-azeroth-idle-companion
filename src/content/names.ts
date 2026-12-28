import type { Lang } from '../i18n/index.ts';

/*
 * The world's names in another language (issue #23). world.json is in Classic's English, with the tooltips' lines the import
 * writes in French; `localizeWorld` lays a names file (src/content/names/<lang>.json, `npm run names -- build`) over it before
 * the content is built. `visitNames` is the one walk over everything the world names: the tool collects the names with it, the
 * game replaces them. What the code tells apart by name (a talent, a racial, a spell, a creature, a quest, an item) keeps Classic's
 * English one as `en`: read it with `enOf`, so a save or a rule never depends on the language.
 */

export type NameKind = 'creature' | 'title' | 'item' | 'object' | 'area' | 'graveyard' | 'taxi' | 'route' | 'instance' | 'floor' | 'faction' | 'spell' | 'suffix' | 'set' | 'talentTab' | 'family' | 'enchant' | 'focus' | 'achTitle' | 'achDesc' | 'quest' | 'giver' | 'goal' | 'line';
export type QuestTexts = { details?: string; objectives?: string; reward?: string };

/** What src/content/names/<lang>.json holds: each kind's names by Classic's English one (`<name>#<id>` for a row named otherwise than its namesakes), the quests' texts by quest entry. */
export interface NamesFile {
  lang: Lang;
  names: Partial<Record<NameKind, Record<string, string>>>;
  quests: Record<string, QuestTexts>;
}

/** Classic's English name of what the code tells apart by it. */
export const enOf = (d: { name: string; en?: string }): string => d.en ?? d.name;

/** Gives a name its replacement; `id` is the dump's, when the world has it. */
export interface NameVisitor {
  name(kind: NameKind, en: string, id?: number): string;
  /** A quest's texts by entry. */
  quest(id: number, text: QuestTexts): void;
  /** A tooltip line the import wrote (French, with a spell's name after « : » in a proc's). */
  effect(line: string): string;
}

type Any = any; // The world is unchecked here: assertContent reads it after.
const num = (id: unknown): number | undefined => {
  const n = Number(/\d+/.exec(String(id))?.[0]);
  return Number.isFinite(n) ? n : undefined;
};
const each = (v: Any, f: (x: Any, key: string) => void): void => {
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (x && typeof x === 'object') f(x, k);
};

/** Walks every name of the world (raw world.json) and writes back what the visitor answers. */
export function visitNames(world: Any, v: NameVisitor): void {
  const set = (o: Any, kind: NameKind, id?: number, field = 'name'): void => {
    if (typeof o?.[field] === 'string' && o[field]) o[field] = v.name(kind, o[field], id);
  };
  const keep = (o: Any, kind: NameKind, id?: number): void => {
    const en = o.name;
    set(o, kind, id);
    if (o.name !== en) o.en = en;
  };
  /** A spell line's display name: its first rank's. */
  const line = (l: Any): void => {
    if (typeof l.line === 'string') l.fr = v.name('spell', l.line, l.ranks?.[0]?.id);
  };

  each(world.items, (it, id) => {
    keep(it, 'item', num(id));
    if (Array.isArray(it.effects)) it.effects = it.effects.map((e: string) => v.effect(e));
  });
  each(world.suffixes, (s, id) => {
    keep(s, 'suffix', num(id));
    if (Array.isArray(s.effects)) s.effects = s.effects.map((e: string) => v.effect(e));
  });
  each(world.creatures, (c, id) => keep(c, 'creature', num(id)));
  each(world.objects, (o, id) => set(o, 'object', num(id)));
  each(world.spells, (s) => {
    keep(s, 'spell', s.id);
    each(s.effects, (e) => e.tier && set(e.tier, 'item'));
  });
  each(world.sets, (s, id) => set(s, 'set', num(id)));
  each(world.reputations, (f, id) => set(f, 'faction', num(id)));

  each(world.zones, (z) => {
    set(z, 'area', num(z.id));
    each(z.areas, (a) => set(a, 'area', num(a.id)));
    for (const k of ['mobs', 'questMobs']) each(z[k], (m) => set(m, 'creature', num(m.id)));
    for (const k of ['nodes', 'chests']) each(z[k], (n) => set(n, 'object', num(n.id)));
    each(z.people, (p) => {
      set(p, 'creature', p.entry);
      set(p, 'title', p.entry, 'title');
      set(p, 'area', undefined, 'place');
    });
    each(z.places, (list, kind) => each(list, (p) => set(p, kind === 'graveyards' ? 'graveyard' : 'creature', p.entry)));
    each(z.quests, (q) => {
      const id = num(q.id);
      keep(q, 'quest', id);
      set(q, 'giver', undefined, 'giver');
      set(q, 'giver', undefined, 'ender');
      if (q.text && id !== undefined) v.quest(id, q.text);
      each(q.goals, (g) => set(g, 'goal', id));
      if (Array.isArray(q.lines)) q.lines = q.lines.map((l: string) => (l ? v.name('line', l, id) : l));
    });
  });

  for (const d of [...(world.dungeons ?? []), ...(world.raids ?? [])]) {
    set(d, 'instance');
    for (const k of ['bosses', 'packs', 'patrols']) each(d[k], (b) => set(b, 'creature', num(b.id)));
    each(d.layout?.floors, (f) => set(f, 'floor', f.map));
    each(d.people, (p) => {
      set(p, 'creature', p.entry);
      set(p, 'title', p.entry, 'title');
    });
  }
  each(world.supplies, (list) => each(list, (s) => set(s, 'item', num(s.item))));

  each(world.classSpells, (c) => each(c.lines, line));
  each(world.petSpells, (p) => each(p.lines, line));
  each(world.hunterPets?.general, line);
  each(world.hunterPets?.families, (f) => {
    if (typeof f.name === 'string') f.fr = v.name('family', f.name, f.id);
    each(f.lines, line);
  });
  each(world.talentTabs, (t) => set(t, 'talentTab', t.id));
  each(world.talents, (t) => keep(t, 'spell', t.ranks?.[0]));
  each(world.racials, (list) => each(list, (r) => keep(r, 'spell', r.id)));

  each(world.crafting?.recipes, (r) => {
    keep(r, 'spell', r.spell);
    set(r, 'focus', undefined, 'focus');
    if (r.source) set(r.source, 'creature', r.source.npc, 'npcName');
  });
  each(world.crafting?.professions, (p) => each(p.specs, (s) => set(s, 'spell', s.spell)));
  each(world.crafting?.enchants, (e, id) => {
    set(e, 'enchant', num(id));
    if (Array.isArray(e.lines)) e.lines = e.lines.map((l: string) => v.effect(l));
  });
  for (const list of [world.turnIns, world.exchanges, world.pvp?.turnIns]) each(list, (t) => set(t, 'quest', t.quest ?? num(t.id)));
  each(world.pvp?.battlegrounds, (b) => {
    set(b, 'instance');
    for (const list of [b.nodes, b.graveyards, b.av?.towers]) each(list, (p) => set(p, 'area'));
  });
  each(world.pvp?.vendors, (p) => {
    set(p, 'creature', p.id);
    set(p, 'title', p.id, 'title');
  });
  each(world.pvp?.factions, (f, id) => set(f, 'faction', num(id)));
  each(world.flyers, (f) => set(f, 'creature', num(f.id)));
  each(world.flights?.nodes, (n) => {
    set(n, 'taxi', num(n.id));
    if (n.master) set(n.master, 'creature', n.master.entry);
  });
  each(world.transports, (t) => {
    set(t, 'route');
    each(t.docks, (d) => keep(d, 'area'));
  });
  each(world.achievements, (a) => {
    set(a, 'achTitle', undefined, 'title');
    set(a, 'achDesc', undefined, 'desc');
  });
}

/** The first words of a tooltip line that names a spell after them (« Chances quand vous touchez : Shadow Bolt »). */
const NAMED = /^((?:Chances quand vous touchez|Utiliser|Équipé)\s: )(.+?)(\.?)$/;

/** The raw world with its names in the file's language, and its tooltips' lines through `say`; a name the file lacks stays English. Changes the world it is given. */
export function localizeWorld(world: unknown, file: NamesFile, say: (line: string) => string): unknown {
  visitNames(world, {
    name: (kind, en, id) => file.names[kind]?.[`${en}#${id}`] ?? file.names[kind]?.[en] ?? en,
    quest: (id, text) => Object.assign(text, file.quests[id]),
    effect: (l) => {
      const said = say(l);
      const named = said === l ? NAMED.exec(l) : null;
      return named ? say(named[1]) + (file.names.spell?.[named[2]] ?? named[2]) + named[3] : said;
    },
  });
  return world;
}
