import type { School, SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import { FAERLINA } from './faerlina.ts';
import { FIREMAW } from './firemaw.ts';
import { GARR } from './garr.ts';
import { GOTHIK } from './gothik.ts';
import { HORSEMEN } from './horsemen.ts';
import { KELTHUZAD } from './kelthuzad.ts';
import { LOATHEB } from './loatheb.ts';
import { MAJORDOMO } from './majordomo.ts';
import { NEFARIAN } from './nefarian.ts';
import { NOTH } from './noth.ts';
import { OSSIRIAN } from './ossirian.ts';
import { ONYXIA } from './onyxia.ts';
import { PATCHWERK } from './patchwerk.ts';
import { RAGNAROS } from './ragnaros.ts';
import { RAZUVIOUS } from './razuvious.ts';
import { SAPPHIRON } from './sapphiron.ts';
import { THADDIUS } from './thaddius.ts';
import { TRIO } from './trio.ts';
import { TWINS } from './twins.ts';
import { VISCIDUS } from './viscidus.ts';

/*
 * The raid encounters' scripts (issue #158): what CMaNGOS's ScriptDevAI plays for a whole encounter and no spell or cast list can say
 * (the Twin Emperors' shared life, the bug trio's Consume, the Horsemen's Marks, Ossirian's crystals). An encounter is named in
 * CONFIG.raid.encounters (its bosses, fought together, and its script's id); the run passes `FightOptions.encounter`, and the engine
 * calls the script's hooks. One file per encounter, so two lanes never edit the same one; `fight.ts` is never edited for an encounter.
 *
 * Hooks, all optional (the encounter's bosses are `fight.encounter.bosses`, its own state `fight.encounter.state`):
 * - `onPull(fight)`: once, when the fight is built, after the prebuffs and before anyone acts. Set timers here with `fight.encounterAt`.
 * - `onTimer(fight, key, unit)`: a timer set with `fight.encounterAt(at, key, unit)` came due (`key` the script's own number).
 * - `onDamaged(fight, to, by, taken, school, spellId)`: a boss of the encounter just lost `taken` life to a blow (after its absorbs; its life already
 *   lowered, possibly to 0 or under: it falls right after the hook). For a link between bosses (the Twins' shared life: `fight.setLife`).
 * - `onDeath(fight, u, by)`: a unit of the foes' side fell (a boss of the encounter or anything else: an add), before the fight checks whether it is
 *   won, so a death that summons (Yauj's Brood) keeps the fight going.
 *
 * - `canCast(fight, unit, spell)`: false keeps a creature from casting `spell` now (the cast stays ready and waits): the script's own condition on a
 *   cast (Vek'lor's Arcane Burst, only on a victim within its radius).
 * - `preferCast(fight, unit)`: a spell the script wants `unit` to try before its bar (the lowest frost rank at Viscidus); the bar is played when it
 *   returns null or the spell cannot be cast yet.
 *
 * - `onCast(fight, unit)`: a unit of the party began a cast (its cost paid, its cooldowns started): the script's reading of what the raid casts (Loatheb's Corrupted Mind
 *   locks a healer after the first heal).
 * - `onFoeCast(fight, unit, spell)`: a boss of the encounter cast `spell` from its list (its instant effects landed): the script's reading of what the boss does
 *   (Noth's Blink wipes his threat, then he cripples the raid).
 * - `watches(fight, unit)`: a foe that is no boss of the encounter whose blows `onDamaged` is told of as well (Stalagg and Feugen's death prevention).
 *
 * Rolls go on `fight.procRng` (the fight's derived stream), never `fight.rng`.
 */
export interface BossScript {
  /** The encounter's bosses are not what the party aims at while another foe lives (Majordomo: he cannot die, the adds are the win). */
  notTarget?: boolean;
  /** The party's order among the foes, lowest first (default 0; the fight's own order breaks ties). */
  focusRank?(fight: Fight, foe: Unit): number;
  /** Whom a party unit with no tank's foe aims at, `focus` being the party's: a script may send it elsewhere (the Horsemen's damage dealers go to the next corner at 3 stacks); null keeps the focus. */
  aim?(fight: Fight, unit: Unit, focus: Unit | null): Unit | null;
  /** Whether the party unit `unit` can act on `foe` now (false: Onyxia in the air, out of the melee's reach); `foeOf` then takes another foe it can reach, else none. Healing is untouched. Absent: always true. */
  reachable?(fight: Fight, unit: Unit, foe: Unit): boolean;
  onPull?(fight: Fight): void;
  onTimer?(fight: Fight, key: number, unit: Unit): void;
  onDamaged?(fight: Fight, to: Unit, by: Unit, taken: number, school: School, spellId: number): void;
  onDeath?(fight: Fight, u: Unit, by: Unit | null): void;
  canCast?(fight: Fight, unit: Unit, spell: SpellDef): boolean;
  onCast?(fight: Fight, unit: Unit, spell: SpellDef): void;
  onFoeCast?(fight: Fight, unit: Unit, spell: SpellDef): void;
  watches?(fight: Fight, unit: Unit): boolean;
  preferCast?(fight: Fight, unit: Unit): SpellDef | null;
}

const unshaped = new WeakMap<SpellDef, SpellDef>();

/**
 * The spell with no shape on its effects: an area aura a script lays on every player of the raid, whom nobody can step out of (Loatheb's Inevitable Doom and Sapphiron's
 * Frost Aura reach everyone within 100 yards: the engine's avoid roll, which lets a person move out of a creature's area spell by Maitrise, has nothing to move out of).
 * The same id and name, so the records and the meters read it as the spell; cached by spell. For `Fight.layAura` (a creature's own cast must have a shape).
 */
export function withoutArea(spell: SpellDef): SpellDef {
  let s = unshaped.get(spell);
  if (!s) {
    s = { ...spell, effects: spell.effects.map((e) => ('area' in e && e.area ? { ...e, area: undefined } : e)) as SpellDef['effects'] };
    unshaped.set(spell, s);
  }
  return s;
}

/** An encounter in a fight: its script's id, its bosses (the units, in the encounter's order) and the script's own state. */
export interface EncounterState {
  id: string;
  script: BossScript;
  bosses: Unit[];
  state: Record<string, unknown>;
}

function merge(...maps: Array<Record<string, BossScript>>): Record<string, BossScript> {
  const out: Record<string, BossScript> = {};
  for (const m of maps) {
    for (const [id, s] of Object.entries(m)) {
      if (out[id]) throw new Error(`The boss script "${id}" is registered twice`);
      out[id] = s;
    }
  }
  return out;
}

/** Every encounter script by its id (CONFIG.raid.encounters[].script). */
export const BOSS_SCRIPTS: Record<string, BossScript> = merge(TWINS, TRIO, HORSEMEN, GARR, MAJORDOMO, NEFARIAN, ONYXIA, OSSIRIAN, FAERLINA, VISCIDUS, PATCHWERK, RAZUVIOUS, THADDIUS, LOATHEB, SAPPHIRON, KELTHUZAD, GOTHIK, NOTH, RAGNAROS, FIREMAW);

/** The script of an id; throws for an unknown one (a config that names a script nobody wrote). */
export function bossScript(id: string): BossScript {
  const s = BOSS_SCRIPTS[id];
  if (!s) throw new Error(`No boss script "${id}" (src/sim/combat/boss-scripts)`);
  return s;
}
