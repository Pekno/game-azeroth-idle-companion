import type { Content, CreatureDef, HunterPetFamily } from '../content/types.ts';
import { raceById } from './hero.ts';
import { fnv1a } from './rng.ts';
import type { Game } from './game.ts';
import type { Mate } from './types.ts';

/*
 * The hunter's pets (issue #225): one builder for the hero, the partners and the enemy players. A hunter's pet is a creature with
 * `tame` (a family of the world's `hunterPets`): the hero's is the one they tamed (`Player.hunterPet`), or the race's beast at their
 * own level when they tamed none; a partner's or an enemy's is a tameable creature of the zone picked by their name's hash, at their level.
 */

const beasts = new WeakMap<Content, Map<string, string>>();

/** The creature a hunter's pet is by default: its race's beast, found by name in the world (every hunter race's beast has its stats there). */
export function raceBeast(content: Content, race: string): string | null {
  let by = beasts.get(content);
  if (!by) beasts.set(content, (by = new Map()));
  const name = raceById(content, race)?.pet?.name;
  if (!name) return null;
  let id = by.get(name);
  if (id === undefined) {
    id = Object.values(content.creatures).find((c) => c.name === name && content.petStats[c.id])?.id ?? Object.values(content.creatures).find((c) => c.name === name)?.id ?? '';
    by.set(name, id);
  }
  return id || null;
}

/** The family of a tameable creature (the world's `hunterPets`), or undefined for any other. */
export function familyOf(content: Content, creatureId: string): HunterPetFamily | undefined {
  const tame = content.creatures[creatureId]?.tame;
  return tame ? content.hunterPets?.families[String(tame.family)] : undefined;
}

/**
 * The creatures of a zone a hunter can tame at `maxLevel`: its mobs that carry `tame`, whose lowest level is at most `maxLevel`, never a
 * rare (the 7 tameable rares have no baked sheet). One per creature, by family then name.
 */
export function zoneTameables(content: Content, zoneId: string, maxLevel: number): CreatureDef[] {
  const zone = content.zones.find((z) => z.id === zoneId);
  if (!zone || !content.hunterPets) return [];
  const seen = new Set<string>();
  const out: CreatureDef[] = [];
  for (const m of zone.mobs) {
    const c = content.creatures[m.id.replace(/@.*$/, '')];
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    if (!c.tame || c.rank === 'rare' || c.rank === 'rareElite' || m.rank === 'rare' || m.rank === 'rareElite') continue;
    if (m.level[0] > maxLevel || !content.hunterPets.families[String(c.tame.family)]) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.tame!.family - b.tame!.family || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** A pet's creature and level. */
export interface Beast {
  creature: string;
  level: number;
}

/** The hero's beast: the one tamed, else the race's at the hero's level (an old save's, or a hunter who tamed none). Null for a race without one. */
export function heroBeast(g: Game): Beast | null {
  const t = g.player.hunterPet;
  if (t && g.content.creatures[t.creature]) return { creature: t.creature, level: Math.min(t.level, g.player.level) };
  const creature = raceBeast(g.content, g.player.race);
  return creature ? { creature, level: g.player.level } : null;
}

/**
 * A partner's or an enemy player's beast: a tameable creature of the zone at their level, chosen by the hash of their name (no stream is
 * drawn, so it holds across a reload in the same zone at the same level); the race's beast when the zone offers none (a city).
 */
export function strangerBeast(content: Content, name: string, race: string, zoneId: string, level: number): Beast | null {
  const list = zoneTameables(content, zoneId, level);
  if (list.length) return { creature: list[fnv1a(`pet:${name}`) % list.length].id, level };
  const creature = raceBeast(content, race);
  return creature ? { creature, level } : null;
}

/** A hunter's pet Mate's level: its beast's (the hero's tamed one keeps its own, a stranger's is their owner's). */
export function petLevelOf(g: Game, pet: Mate): number {
  const owner = pet.owner === g.group[0].name ? null : (g.run ? g.run.mates : g.group).find((m) => m.name === pet.owner);
  if (!owner) return heroBeast(g)?.level ?? g.player.level;
  return owner.level ?? g.player.level;
}
