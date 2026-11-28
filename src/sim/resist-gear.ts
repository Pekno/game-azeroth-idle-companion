import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { expectedDrops, instantiate } from './loot-table.ts';
import { wearOn, type Who } from './mate-gear.ts';
import { fnv1a } from './rng.ts';
import type { Gear, Item, MagicSchool, SlotKey } from './types.ts';

/*
 * The raid wears its resistance pieces for the boss that calls for it (the owner, 2026-11-25, « Resistances are played as Classic's », CONFIG.raid.resist). The school
 * is the boss's (`resistSchoolOf`: the table of the raid bosses whose damage is mostly of one school). What a member owns is drawn from their name and the piece, from the
 * loot tables of the raids a guild came through before this raid (`ownedResistPieces`); what they wear for the pull is their own gear with those pieces put on by the game's own
 * upgrade rule (mate-gear.ts wearOn: Pawn's sum, items.ts) once a point of the school's resistance is worth CONFIG.raid.resist.weight points of their main stat. Pure and deterministic,
 * from the person and the raid alone (no stream): a replay dresses the same raid. Their gear itself is left as it was (it is not stored: the next boss asks again).
 */

const RC = CONFIG.raid.resist;

/** The school a raid boss's damage is mostly of, or null (a boss that is not in CONFIG.raid.resist.bosses). The first of the fight's bosses that has one. */
export function resistSchoolOf(bossIds: readonly string[]): MagicSchool | null {
  if (!RC.on) return null;
  for (const id of bossIds) {
    const s = RC.bosses[id];
    if (s) return s;
  }
  return null;
}

const pools = new WeakMap<Content, Map<string, Item[]>>();

/** Every item of the owned raids' loot tables (bosses, their adds and the packs' monsters) that has a slot and a point of the school's resistance, the biggest first. */
function poolOf(content: Content, raidId: string, school: MagicSchool): Item[] {
  let cache = pools.get(content);
  if (!cache) pools.set(content, (cache = new Map()));
  const key = `${raidId}|${school}`;
  const known = cache.get(key);
  if (known) return known;
  const ids = new Set<string>();
  for (const id of RC.owns[raidId] ?? []) {
    const raid = content.raids.find((r) => r.id === id);
    if (!raid) throw new Error(`resist gear: no raid ${id} in the world`);
    const tables = [
      ...raid.bosses.flatMap((b) => [b.loot, ...(b.adds ?? []).map((a) => a.loot)]),
      ...raid.packs.flatMap((p) => p.mobs.map((m) => m.loot)),
    ];
    for (const t of tables) for (const item of expectedDrops(content, t).keys()) ids.add(item);
  }
  const out = [...ids]
    .sort()
    .map((id) => instantiate(content, id))
    .filter((it): it is Item => !!it && !!it.slot && (it.combat?.resist?.[school] ?? 0) > 0)
    .sort((a, b) => (b.combat!.resist![school] ?? 0) - (a.combat!.resist![school] ?? 0) || (a.id! < b.id! ? -1 : 1));
  cache.set(key, out);
  return out;
}

/** The resistance pieces of `school` this person owns for a pull in raid `raidId`: each piece of the pool with the chance CONFIG.raid.resist.share, from their name and the piece. */
export function ownedResistPieces(content: Content, who: Pick<Who, 'name'>, raidId: string, school: MagicSchool): Item[] {
  return poolOf(content, raidId, school).filter((it) => fnv1a(`resist:${who.name}:${raidId}:${it.id}`) / 2 ** 32 < RC.share);
}

/** What a point of resistance is worth on the upgrade rule for this fight: CONFIG.raid.resist.weight points of the main stat, of the boss's school. */
export const resistWeights = (school: MagicSchool): Partial<Record<MagicSchool, number>> => ({ [school]: RC.weight });

/** The person's gear for a pull against a boss of `school` in raid `raidId`: their own with their owned resistance pieces worn where the rule says they gain. A new object; `gear` is not changed. */
export function wearResist(content: Content, who: Who, gear: Gear, raidId: string, school: MagicSchool): Gear {
  const bag = ownedResistPieces(content, who, raidId, school);
  if (!bag.length) return gear;
  const out: Gear = { ...gear };
  const w = resistWeights(school);
  for (const it of bag) {
    const trial: Gear = { ...out };
    const slot: SlotKey | null = wearOn(content, who, trial, it, w);
    if (!slot) continue;
    Object.assign(out, trial);
    for (const s of Object.keys(out) as SlotKey[]) if (!trial[s]) delete out[s];
  }
  return out;
}
