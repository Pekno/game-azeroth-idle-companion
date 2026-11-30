import type { School, SpellDef } from '../../../content/types.ts';
import type { ProcEvent } from '../../../content/types.ts';
import type { EstimateCtx, Gain } from '../estimate-procs.ts';
import type { SpellMods } from '../mods.ts';
import type { Fight, Form, Unit, UnitStats } from '../types.ts';
import { SCRIPTS_DRUID } from './druid.ts';
import { SCRIPTS_EXAMPLE } from './example.ts';
import { SCRIPTS_HUNTER } from './hunter.ts';
import { SCRIPTS_MAGE } from './mage.ts';
import { SCRIPTS_PALADIN } from './paladin.ts';
import { SCRIPTS_PRIEST } from './priest.ts';
import { SCRIPTS_ROGUE } from './rogue.ts';
import { SCRIPTS_SHAMAN } from './shaman.ts';
import { SCRIPTS_WARLOCK } from './warlock.ts';
import { SCRIPTS_WARRIOR } from './warrior.ts';

/*
 * The talents' hand-written effects. A talent whose mechanic the importer cannot read as a stat, a spell modifier or a proc (a dummy aura, a
 * class script of the dump) carries `{ k: 'script', id, v, v2 }`; `compileTalents` (../mods.ts) looks `id` up here and THROWS for an unknown one.
 * `v` and `v2` are the values of the rank the hero holds.
 *
 * To add one: write a `TalentScript` in your class's file (`./<class>.ts`: one file a class lane, so two lanes never edit the same one) and put it in
 * that file's map under the id the importer's hand table uses. `index.ts` already merges the nine maps (and throws at load on a duplicate id: prefix
 * yours with the class, `warrior.flurry`). Every hook is optional; a script never touches `fight.ts`:
 *
 * - `stats(s, u, v, v2)`: at every `recompute` of the unit, after its passives and before its auras: change `s` (the stats being built).
 *   Read the unit's form, level or class from `u`; never `u.stats`, which is the previous result.
 * - `mods(u, spell, m, v, v2)`: add to `m`, a private copy of the unit's modifiers for this spell, what needs a condition of the moment (a form, a
 *   life level). Read at every call, so cheap; `u` is a full unit.
 * - `onEvent(fight, by, to, ev, spell, crit, v, v2, dealt?)`: after every `fire` of an event where `by` is the unit holding the script (the proc events of
 *   the fight: a hit, a crit, a dodge, a tick, a kill); `dealt` the damage of the blow that raised a `spellHit`, when it has one (Ignite). Cast spells with `fight.trigger(by, spell, target)` and roll with `fight.procRng`
 *   (the fight's dedicated stream: never `fight.rng`).
 * - `critVs(by, to, spell, v, v2)`: percentage points added to `by`'s crit chance with this spell against `to` (a direct spell that rolls its own
 *   crit: Shatter on a frozen foe); the estimate and the tooltip, with no target, do not call it.
 *   The same hook serves a melee or ranged blow, with no `spell` (a talent that crits more against a kind of creature): added to the table's crit
 *   before the level gap takes its share (table.ts `meleeTable`).
 * - `onDamage(by, to, spell, v, v2)`: a multiplier (1: none) on a blow of `by` against `to` (a direct spell, a weapon strike, a white blow), for what
 *   depends on the target (more damage to a bleeding foe). The estimate calls it with the foe at full life.
 * - `after(s, u, v, v2)`: at the end of the same `recompute`, after the auras and their percents: the stats as they finally stand (a share of the total Spirit, a percent of the total mana).
 * - `onCast(fight, u, spell, target, v, v2)`: when `u`'s spell is resolved (an instant cast, the end of a timed one), before its effects.
 * - `onRegen(fight, u, v, v2)`: at each regeneration tick of the unit (every `CONFIG.combat.regenMs`), for what a talent gives over time (Anger Management's rage).
 * - `onTaken(fight, u, by, amount, school, spellId, v, v2)`: a blow of `by` is about to hurt `u` (the holder) for `amount`, after its armor and resistance and
 *   before its absorbs; returns what `u` keeps of it. A script that hands a share to someone else deals it with `fight.splitTo(...)`.
 * - `afterCast(fight, u, spell, target, landed, v, v2)`: when `u`'s own spell (not a proc's) is done, its effects played and its combo points spent;
 *   `landed` says it hit (or had no foe to hit): a finisher that missed keeps its points.
 * - `onLand(fight, u, spell, target, v, v2)`: once for each foe `u`'s own spell (not a proc's, not a script's) landed on: its hit roll passed (a damage, a weapon
 *   blow, an aura laid on an enemy), after the effects played on that foe, once even when several effects hit it. `target` can already be dead.
 *   Called by the resolution only, never by `fight.layAura`, so a script that lays an aura here cannot loop. Lay an aura with its own value and no hit roll
 *   with `fight.layAura(u, spell, target, points, forMs?)`: it draws from no stream (Improved Scorpid Sting).
 * - `onShift(fight, u, form, v, v2)`: right after `u` took a form with a shapeshift spell (its power and stats are already the form's): a druid's Furor.
 * - `healPoints(by, to, spell, v, v2)`: points added to the points of a direct heal of `by` on `to`, before its healing power and its crit (Swiftmend).
 * - `estimate(u, vs, ctx, v, v2)`: what the script adds a second to the fight estimate (estimate.ts, through `procGain`), as a partial `Gain` (damage, power,
 *   combo points, haste), for a script that changes throughput through an `onEvent`, an `onRegen`... that the estimate does not play. `ctx` holds the unit's
 *   event lines, its mean blows, the foes besides the one fought and the world's spells; read the numbers from the world's spells and the talent's `v`/`v2`.
 */
export interface TalentScript {
  stats?(s: UnitStats, u: Unit, v: number, v2: number): void;
  after?(s: UnitStats, u: Unit, v: number, v2: number): void;
  mods?(u: Unit, spell: SpellDef, m: SpellMods, v: number, v2: number): void;
  onEvent?(fight: Fight, by: Unit, to: Unit, ev: ProcEvent, spell: SpellDef | undefined, crit: boolean, v: number, v2: number, dealt?: number): void;
  critVs?(by: Unit, to: Unit, spell: SpellDef | undefined, v: number, v2: number): number;
  onDamage?(by: Unit, to: Unit, spell: SpellDef | undefined, v: number, v2: number): number;
  onCast?(fight: Fight, u: Unit, spell: SpellDef, target: Unit | null, v: number, v2: number): void;
  onRegen?(fight: Fight, u: Unit, v: number, v2: number): void;
  onTaken?(fight: Fight, u: Unit, by: Unit, amount: number, school: School, spellId: number, v: number, v2: number): number;
  afterCast?(fight: Fight, u: Unit, spell: SpellDef, target: Unit | null, landed: boolean, v: number, v2: number): void;
  onLand?(fight: Fight, u: Unit, spell: SpellDef, target: Unit, v: number, v2: number): void;
  onShift?(fight: Fight, u: Unit, form: Form, v: number, v2: number): void;
  healPoints?(by: Unit, to: Unit, spell: SpellDef, v: number, v2: number): number;
  estimate?(u: Unit, vs: Unit, ctx: EstimateCtx, v: number, v2: number): Partial<Gain>;
}

function merge(...maps: Array<Record<string, TalentScript>>): Record<string, TalentScript> {
  const out: Record<string, TalentScript> = {};
  for (const m of maps) {
    for (const [id, s] of Object.entries(m)) {
      if (out[id]) throw new Error(`The talent script "${id}" is registered twice`);
      out[id] = s;
    }
  }
  return out;
}

/** Every script by its id. */
export const SCRIPTS: Record<string, TalentScript> = merge(
  SCRIPTS_EXAMPLE, SCRIPTS_DRUID, SCRIPTS_HUNTER, SCRIPTS_MAGE, SCRIPTS_PALADIN, SCRIPTS_PRIEST, SCRIPTS_ROGUE, SCRIPTS_SHAMAN, SCRIPTS_WARLOCK, SCRIPTS_WARRIOR,
);
