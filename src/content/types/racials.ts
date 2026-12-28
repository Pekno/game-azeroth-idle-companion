import type { TalentFx } from './talents.ts';

/*
 * Classic's racials (the importer: the dump's spell_template, the config's `racials`): up to 5 per playable race. A passive
 * rides the talents' path onto every unit of the race (`fx`, rank 1); an active is a rotation line the race's units fire
 * (`spells`); what neither can carry is a `world` effect the sim reads where it acts (reputation, the ghost run, rest, gathering).
 */

/** One racial of a race. */
export interface RacialDef {
  /** The spell's id in the dump. */
  id: number;
  /** The spell's English name (« Blood Fury »): what the base's texts name it by. */
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** A client icon name, as `SpellDef.icon`. */
  icon: string;
  kind: 'passive' | 'active';
  /** A passive's effects, one value per list (rank 1). */
  fx?: TalentFx[];
  /**
   * An effect outside the fight: `rep` (faction reputation gains, Diplomacy), `ghostSpeed` (the ghost run, Wisp Spirit), `rest`
   * (resting, Regeneration and Cannibalize) or `skill` (a profession's skill, Cultivation: `misc` the skill id); `v` its value.
   */
  world?: { what: 'rep' | 'ghostSpeed' | 'rest' | 'skill'; misc?: number; v: number };
  /** An active's spell per power it can be cast with (Berserking's mana, rage and energy spells; most have one). Ids of `World.spells`. */
  spells?: number[];
}

/** The racials of every base race, by race id. */
export type WorldRacials = Record<string, RacialDef[]>;
