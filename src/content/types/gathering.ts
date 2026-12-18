import type { Spot } from './places.ts';

/** The gathering professions (the Classic client's SkillLines Mining 186, Herbalism 182, Skinning 393). */
export const PROFESSIONS = ['mining', 'herbalism', 'skinning'] as const;
export type ProfessionId = (typeof PROFESSIONS)[number];

/** One rank of a profession (Apprentice, Journeyman, Expert, Artisan): the trainer's row for its learn spell. */
export interface ProfessionRankDef {
  /** The learn spell of the profession trainer's `npc_trainer` row. */
  spell: number;
  /** Its price in copper. */
  cost: number;
  /** The skill points the hero must already have (the trainer's reqskillvalue). */
  reqSkill: number;
  /** The hero level it asks. */
  level: number;
}

/** A gathering profession, from the dump's trainer rows and the client's cast times. */
export interface ProfessionDef {
  id: ProfessionId;
  /** English, as the client names it (« Mining »). */
  name: string;
  /** The SkillLine id (186 Mining, 182 Herbalism, 393 Skinning). */
  skill: number;
  /** The client icon's name (lower case). */
  icon: string;
  /** Its four ranks, lowest first. */
  ranks: ProfessionRankDef[];
  /** The gathering spell of each rank (ids of the world's `spells`, with no modeled effect). */
  castSpells: number[];
  /** The cast time of each rank's spell in ms (the client's SpellCastTimes). */
  castMs: number[];
}

/** A resource node of a zone: a mining vein or an herb bush (a `type 3` game object of the dump whose lock is a skill lock). */
export interface NodeDef {
  /** « node:<lowest entry>@<zone number> », unique in the world. */
  id: string;
  name: string;
  prof: 'mining' | 'herbalism';
  /** The client's GameObjectDisplayInfo id: the model it wears. */
  display: number;
  /** The dump's size (the model's scale). */
  size: number;
  /** The skill it asks (the client's Lock table). */
  skill: number;
  /** Its loot table (`gobject:<loot entry>`). */
  loot: string;
  /** How often it shows up in its zone, relative to the others (spawn points × pools, damped by respawn). */
  weight: number;
  /** How many times it can be gathered: [min, max]. */
  uses: [number, number];
  /** Where it grows in its zone: the clusters of its spawn points (every template merged into it; `types/places.ts`). Derived when the content is built from `ZoneDef.spawns` (content/camps.ts), never in world.json. Missing: it has no spawn point inside the zone's extent. */
  at?: Spot[];
}
