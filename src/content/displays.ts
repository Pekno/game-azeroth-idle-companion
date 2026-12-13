import type { Content, DungeonDef, RaidDef, ZoneDef } from './types.ts';

/*
 * The client's creature displays (CreatureDisplayInfo ids) that a place draws: the baked sheet of each one is what a
 * scene has to load (assets/sheets.ts). Pure, shared by the renderer and the tests.
 */

/** Every monster of a zone, and the quest monsters it holds (the creatures its quests ask for that are no monster of its pulls). */
export const zoneDisplays = (z: Pick<ZoneDef, 'mobs'> & Partial<Pick<ZoneDef, 'questMobs'>>): number[] => [...new Set([...z.mobs, ...(z.questMobs ?? []).filter((m) => !m.hidden)].map((m) => m.display))];

/** Every boss and pack of a dungeon or a raid: the bosses' and packs' looks, each creature a pack's pull puts on the field and each add that fights beside a boss (its own display). */
export const instanceDisplays = (d: Pick<DungeonDef | RaidDef, 'bosses' | 'packs'>, creatures: Content['creatures']): number[] => [
  ...new Set([
    ...d.bosses.map((b) => b.look.display),
    ...d.bosses.flatMap((b) => (b.adds ?? []).flatMap((m) => (creatures[m.id] ? [creatures[m.id].display] : []))),
    ...d.packs.flatMap((p) => [p.look.display, ...p.mobs.flatMap((m) => (creatures[m.id] ? [creatures[m.id].display] : []))]),
  ]),
];

/** The displays of the druids' bear, cat, travel and Moonkin forms, one set per race that can play the Druide. */
export const formDisplays = (content: Pick<Content, 'races'>): number[] => [
  ...new Set(content.races.flatMap((r) => (r.forms ? [r.forms.bear, r.forms.cat, ...(r.forms.travel ? [r.forms.travel] : []), ...(r.forms.moonkin ? [r.forms.moonkin] : [])] : []))),
].sort((a, b) => a - b);

/** The displays of the creatures the class lines summon as `what` (a pet: the warlock's demons; a totem: the shaman's), sorted. */
const summonDisplays = (content: Pick<Content, 'classSpells' | 'spells' | 'creatures'>, what: 'pet' | 'totem'): number[] => {
  const out = new Set<number>();
  for (const c of Object.values(content.classSpells)) {
    for (const l of c.lines) {
      for (const r of l.ranks) {
        for (const e of content.spells[r.id]?.effects ?? []) {
          if (e.kind === 'summon' && e.what === what) {
            const creature = content.creatures[e.creature];
            if (creature) out.add(creature.display);
          }
        }
      }
    }
  }
  return [...out].sort((a, b) => a - b);
};

/** The displays of the creatures a class line summons as a pet (the warlock's demons), from the world's creatures, sorted. */
export const minionDisplays = (content: Pick<Content, 'classSpells' | 'spells' | 'creatures'>): number[] => summonDisplays(content, 'pet');

/** The displays of the shaman's totems (the creatures the totem lines summon: one model per element), sorted. */
export const totemDisplays = (content: Pick<Content, 'classSpells' | 'spells' | 'creatures'>): number[] => summonDisplays(content, 'totem');

/**
 * The displays of what a transform makes of its victim (a spell's `morph`: Polymorph's sheep, a Hex's frog…), over every spell of the world
 * (a mage's and a creature's alike: a monster can sheep a party member), from the world's creatures, sorted.
 */
export const morphDisplays = (content: Pick<Content, 'spells' | 'creatures'>): number[] => {
  const out = new Set<number>();
  for (const s of Object.values(content.spells)) {
    const creature = s.morph ? content.creatures[s.morph] : undefined;
    if (creature) out.add(creature.display);
  }
  return [...out].sort((a, b) => a - b);
};

/**
 * The displays of the creatures a creature's spell puts on its side of the fight (a `summon` of `what: 'add'`: Ouro's Mounds, the Frost Spectres,
 * the Theradrim Shardlings), over every spell of the world, from the world's creatures, sorted.
 */
export const addDisplays = (content: Pick<Content, 'spells' | 'creatures'>): number[] => {
  const out = new Set<number>();
  for (const s of Object.values(content.spells)) {
    for (const e of s.effects) {
      const creature = e.kind === 'summon' && e.what === 'add' ? content.creatures[e.creature] : undefined;
      if (creature) out.add(creature.display);
    }
  }
  return [...out].sort((a, b) => a - b);
};

/** The displays of the hunters' pets, one per race that can play the Chasseur. */
export const petDisplays = (content: Pick<Content, 'races'>): number[] => [
  ...new Set(content.races.flatMap((r) => (r.pet ? [r.pet.display] : []))),
].sort((a, b) => a - b);

/** The Town's training dummy's display (base.json `dummy`: the client's woodendummy.m2). */
export const dummyDisplays = (content: Pick<Content, 'dummy'>): number[] => [content.dummy.display];

/** Every creature sheet the game can draw: the world's monsters, the druids' forms, the hunters' pets, the warlocks' demons, the shamans' totems, the transforms' looks and the Town's training dummy, sorted. */
export const creatureDisplays = (content: Pick<Content, 'zones' | 'dungeons' | 'raids' | 'races' | 'classSpells' | 'spells' | 'creatures' | 'dummy'>): number[] =>
  [...new Set([...worldDisplays(content), ...formDisplays(content), ...petDisplays(content), ...minionDisplays(content), ...totemDisplays(content), ...morphDisplays(content), ...addDisplays(content), ...dummyDisplays(content)])].sort((a, b) => a - b);

/** The displays of the steeds: each race's two mounts and the world's flyers, sorted. */
export const steedDisplays = (content: Pick<Content, 'races' | 'flyers'>): number[] =>
  [...new Set([...content.races.flatMap((r) => r.mountDisplays), ...content.flyers.map((f) => f.display)])].sort((a, b) => a - b);

/** The displays of the game objects drawn from a sheet (GameObjectDisplayInfo ids: the road chest), sorted. */
export const objectDisplays = (content: Pick<Content, 'objectDisplays'>): number[] => [...new Set(Object.values(content.objectDisplays))].sort((a, b) => a - b);

/** The displays of the zones' resource nodes (GameObjectDisplayInfo ids: mining veins and herb bushes), sorted. */
export const nodeDisplays = (content: Pick<Content, 'zones'>): number[] => [...new Set(content.zones.flatMap((z) => z.nodes.map((n) => n.display)))].sort((a, b) => a - b);

/**
 * The displays of the objects the zones' quests ask for and the goals use (GameObjectDisplayInfo ids, sorted): drawn from the nodes' sheets (`nodes/<display>.png`,
 * one `stand` row). (`objectDisplays` is the road chest's.)
 */
export const questObjectDisplays = (content: Pick<Content, 'zones' | 'objects'>): number[] => {
  const used = new Set<string>();
  for (const z of content.zones) {
    for (const q of z.quests) {
      for (const g of q.goals ?? []) {
        if (g.kind === 'gather') for (const f of g.from) used.add(f.object);
        else if (g.kind === 'use' && g.object) used.add(g.object);
      }
    }
  }
  return [...new Set([...used].flatMap((id) => (content.objects[id] ? [content.objects[id].display] : [])))].sort((a, b) => a - b);
};

/** The creatures Alterac Valley names (`BattlegroundDef.av`): its generals, captains, towers' guards and marshals, as keys of `creatures`, sorted. */
export function avCreatureKeys(pvp: Content['pvp']): string[] {
  const out = new Set<string>();
  for (const b of pvp?.battlegrounds ?? []) {
    if (!b.av) continue;
    for (const side of ['alliance', 'horde'] as const) {
      out.add(b.av.generals[side].npc);
      out.add(b.av.captains[side].npc);
    }
    for (const t of b.av.towers) {
      out.add(t.marshal);
      for (const g of t.guards) out.add(g.npc);
    }
  }
  return [...out].sort();
}

/** Every display the game can draw, sorted. */
export function worldDisplays(content: Pick<Content, 'zones' | 'dungeons' | 'raids' | 'creatures'> & Partial<Pick<Content, 'pvp'>>): number[] {
  const all = new Set<number>();
  for (const z of content.zones) for (const d of zoneDisplays(z)) all.add(d);
  for (const d of [...content.dungeons, ...content.raids]) for (const x of instanceDisplays(d, content.creatures)) all.add(x);
  for (const k of avCreatureKeys(content.pvp)) for (const d of content.creatures[k]?.displays ?? (content.creatures[k] ? [content.creatures[k].display] : [])) all.add(d);
  return [...all].sort((a, b) => a - b);
}

/*
 * The looks: a creature's sheet is one per distinct look, its model (display) and the weapons it holds (main hand, off hand).
 * A look with no weapon is keyed by the bare display; one with weapons is `<display>.<mainhand>.<offhand>` (0 for an empty hand).
 */

/** What a look is read from: a creature's display, every model it wears and its weapons (a MobDef, a MobLook, a CreatureDef). */
export type Looked = { display: number; displays?: readonly number[]; equip?: readonly [number, number] };

/** The key of a look: `"<display>"`, or `"<display>.<mh>.<oh>"` when a hand holds something. */
export const lookKey = (display: number, equip?: readonly [number, number]): string => (equip && (equip[0] || equip[1]) ? `${display}.${equip[0]}.${equip[1]}` : String(display));

/** The display and weapons a key names; throws on a malformed key. */
export function parseLookKey(key: string): { display: number; equip?: [number, number] } {
  const m = /^(\d+)(?:\.(\d+)\.(\d+))?$/.exec(key);
  if (!m) throw new Error(`Malformed look key "${key}": expected <display>[.<mh>.<oh>]`);
  return m[2] === undefined ? { display: Number(m[1]) } : { display: Number(m[1]), equip: [Number(m[2]), Number(m[3])] };
}

/** Every look of a creature: one key per model, each with its weapons. */
export const looksOf = (def: Looked): string[] => (def.displays?.length ? def.displays : [def.display]).map((d) => lookKey(d, def.equip));

/** A small integer hash of two integers (no randomness: the same pair always gives the same value). */
const mix = (a: number, b: number): number => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** The look a creature wears in one encounter, picked by a hash of the encounter's seed and the foe's slot (render only: no Rng stream is drawn). */
export function pickLook(def: Looked, seed: number, slot: number): string {
  const all = looksOf(def);
  return all.length === 1 ? all[0] : all[mix(seed, slot) % all.length];
}

const byLook = (a: string, b: string): number => parseLookKey(a).display - parseLookKey(b).display || (a < b ? -1 : a > b ? 1 : 0);
const sorted = (s: Set<string>): string[] => [...s].sort(byLook);

/** The looks of a zone's monsters and quest monsters (the look twin of `zoneDisplays`). */
export const zoneLooks = (z: Pick<ZoneDef, 'mobs'> & Partial<Pick<ZoneDef, 'questMobs'>>): string[] =>
  sorted(new Set([...z.mobs, ...(z.questMobs ?? []).filter((m) => !m.hidden)].flatMap(looksOf)));

/** The looks of a dungeon's or raid's bosses, adds and packs (the look twin of `instanceDisplays`). */
export const instanceLooks = (d: Pick<DungeonDef | RaidDef, 'bosses' | 'packs'>, creatures: Content['creatures']): string[] => {
  const out = new Set<string>();
  const add = (def: Looked | undefined): void => {
    if (def) for (const k of looksOf(def)) out.add(k);
  };
  for (const b of d.bosses) {
    add(b.look);
    for (const m of b.adds ?? []) add(creatures[m.id]);
  }
  for (const p of d.packs) {
    add(p.look);
    for (const m of p.mobs) add(creatures[m.id]);
  }
  return sorted(out);
};

/** Every look of the world's places (the look twin of `worldDisplays`). */
export function worldLooks(content: Pick<Content, 'zones' | 'dungeons' | 'raids' | 'creatures'> & Partial<Pick<Content, 'pvp'>>): string[] {
  const all = new Set<string>();
  for (const z of content.zones) for (const k of zoneLooks(z)) all.add(k);
  for (const d of [...content.dungeons, ...content.raids]) for (const k of instanceLooks(d, content.creatures)) all.add(k);
  for (const key of avCreatureKeys(content.pvp)) if (content.creatures[key]) for (const k of looksOf(content.creatures[key])) all.add(k);
  return sorted(all);
}

/** Every monster sheet the game can draw (the look twin of `creatureDisplays`): the world's looks, the other creatures by their bare display. */
export const creatureLooks = (content: Pick<Content, 'zones' | 'dungeons' | 'raids' | 'races' | 'classSpells' | 'spells' | 'creatures' | 'dummy'>): string[] => {
  const all = new Set(worldLooks(content));
  for (const d of [...formDisplays(content), ...petDisplays(content), ...minionDisplays(content), ...totemDisplays(content), ...morphDisplays(content), ...addDisplays(content), ...dummyDisplays(content)]) all.add(String(d));
  return sorted(all);
};
