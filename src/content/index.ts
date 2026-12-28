import { enOf } from './names.ts';
import { tr } from '../i18n/index.ts';
import base from './base.json' with { type: 'json' };
import { withCamps } from './camps.ts';
import type { Base, ClassSpellLine, Content, CreatureDef, DungeonDef, RacialDef, SpellDef, WalkGrids, ZoneDef } from './types.ts';

export type { Base, Content, DungeonDef, FlyerNames, World, WorldFlyer, ZoneDef } from './types.ts';
export { assertContent, validateContent } from './validate.ts';

/*
 * The content is the base (base.json, small, imported here) and the world (world.json, 9.5 MB, fetched at runtime by
 * main.ts and read from disk by tools/lib/content.ts: never imported by a module tsc checks), put together by
 * buildContent and validated once by assertContent. The walk grids (walk-grids.bin.gz, fetched beside the world: content/walk-grids.ts) join them the same way.
 */

/** The base: the classes, races, item bases, names and barks (checked with the world, by assertContent). */
export const BASE = base as unknown as Base;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The base and the world as one content, unchecked: the result still goes through assertContent. Pure. The world's own
 * `id` and `name`, if any, are left out.
 */
export function buildContent(b: Base, world: unknown, walkGrids?: WalkGrids): unknown {
  if (!isObj(world)) return world;
  const { id: _id, name: _name, hero, ...w } = world;
  // world.json carries Classic's talent trees; the defaults only let a world built by hand (a fixture, a test's) go without them: a world with no trees is valid.
  const out: Record<string, unknown> = { ...b, talentTabs: [], talentPoints: [], talents: {}, ...w, hero: { ...b.hero, ...(isObj(hero) ? hero : {}) } };
  // The racials: the import writes them; until it has run, every race has none. The actives' lines are derived here, once.
  const racials: Record<string, unknown> = isObj(w.racials) ? { ...w.racials } : {};
  for (const r of b.races ?? []) if (!(r.id in racials)) racials[r.id] = [];
  out.racials = racials;
  out.racialLines = racialLinesOf(b, out);
  if (walkGrids) out.walkGrids = walkGrids;
  // The monsters' and nodes' camps are the clusters of the zones' exact spawn points (never in world.json).
  if (Array.isArray(out.zones)) out.zones = withCamps(out.zones as ZoneDef[]);
  return out;
}

/** The actives of every race as one-rank spell lines of each class the race plays, by the spell whose power is the class's (the lookup `lineOf` falls back to). Unchecked input: skips what is malformed, the validator names it. */
function racialLinesOf(b: Base, c: Record<string, unknown>): Record<string, Record<string, ClassSpellLine>> {
  const lines: Record<string, Record<string, ClassSpellLine>> = {};
  const spells = isObj(c.spells) ? c.spells : {};
  const classes = isObj(c.classes) ? c.classes : {};
  const racials = c.racials as Record<string, unknown>;
  const playable = Object.keys(classes).filter((id) => isObj(classes[id]) && isObj((classes[id] as Record<string, unknown>).hero));
  for (const race of b.races ?? []) {
    const list = Array.isArray(racials[race.id]) ? (racials[race.id] as RacialDef[]) : [];
    for (const r of list) {
      if (!isObj(r) || r.kind !== 'active' || !Array.isArray(r.spells)) continue;
      for (const cls of race.classes ?? playable) {
        const hero = (classes[cls] as { hero?: { power?: string } } | undefined)?.hero;
        if (!hero) continue;
        const power = hero.power ?? 'mana';
        // (A racial with one spell for every class — Blood Fury — serves them all, whatever the power the dump gives it.)
        const id = r.spells.find((s) => (spells[s] as { power?: string } | undefined)?.power === power) ?? (r.spells.length === 1 ? r.spells[0] : undefined);
        if (id === undefined) continue;
        (lines[cls] ??= {})[enOf(r)] ??= { line: enOf(r), fr: r.en ? r.name : '', ranks: [{ id, rank: 1, level: 1, price: 0 }] };
      }
    }
  }
  return lines;
}

/** A race's racials (`[]` while the world has none). */
export const racialsOf = (content: Content, race: string): RacialDef[] => content.racials?.[race] ?? [];

export function dungeonById(content: Content, id: string): DungeonDef {
  const d = content.dungeons.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown dungeon "${id}"`);
  return d;
}

/** A spell of the world by id (the validation guarantees every id a rank, a creature or an effect names). */
export function spellById(content: Content, id: number): SpellDef {
  const s = content.spells[id];
  if (!s) throw new Error(`Unknown spell ${id}`);
  return s;
}

/** The combat sheet of a creature, by its `npc:<entry>` id or a monster's `npc:<entry>@<zone>` one. */
export function creatureOf(content: Content, mobId: string): CreatureDef {
  const id = mobId.replace(/@.*$/, '');
  const c = content.creatures[id];
  if (!c) throw new Error(`Unknown creature "${id}"`);
  return c;
}

/** A class's spell line by its English name (« Fireball »). */
export function lineOf(content: Content, cls: string, line: string): ClassSpellLine {
  const l = content.classSpells[cls]?.lines.find((x) => x.line === line) ?? content.racialLines?.[cls]?.[line];
  if (!l) throw new Error(`Unknown spell line "${line}" for the class "${cls}"`);
  return l;
}

/** A demon's ability lines (`npc:<entry>`), in rotation priority order; empty for a creature with none. */
export function petLines(content: Content, creature: string): ClassSpellLine[] {
  return content.petSpells[creature]?.lines ?? [];
}

/** A demon's ability line by its English name (« Firebolt »). */
export function petLineOf(content: Content, creature: string, line: string): ClassSpellLine {
  const l = petLines(content, creature).find((x) => x.line === line);
  if (!l) throw new Error(`Unknown spell line "${line}" for the creature "${creature}"`);
  return l;
}

export const zoneById = (content: Content, id: string): ZoneDef | undefined => content.zones.find((z) => z.id === id);

/** Where a new hero of that race starts (the validation gives every race one). */
export const startZoneFor = (content: Content, race: string): string => content.hero.startZone[race];

/** Where a new hero of this race and class stands: the dump's starting spot, or null in a world with no positions. */
export const startAtFor = (content: Content, race: string, cls: string): [number, number] | null => content.hero.startAtClass?.[race]?.[cls] ?? content.hero.startAt?.[race] ?? null;

/** The zone's inn, as it reads after « à » (« l’auberge du Moulin »). */
export const innOf = (zone: ZoneDef): string => zone.inn ?? tr('l’auberge');

/** The zone's Town, where its inn and its forge are (« Comté-de-l’Or »); without a name, its inn's (« l’auberge du Moulin »). */
export const townOf = (zone: ZoneDef): string => zone.town ?? innOf(zone);

export const classColor = (content: Content, cls: string): string => content.classes[cls]?.color ?? '#a8b0c8';

/** Fills `{key}` placeholders of a bark. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
