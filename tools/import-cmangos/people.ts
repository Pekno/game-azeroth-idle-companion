import type { Table } from '../lib/item-icons.ts';
import { RACE_OF_CHR } from '../lib/races.ts';

/*
 * A zone's real people, by side and race. The Town and the road's quest givers are drawn as baked characters, so the
 * race of each comes from who stands in the zone in Classic. Three client tables (wow.export CSVs) say it:
 *  - FactionTemplate: `FactionGroup` (the sides the template belongs to: 2 the Alliance, 4 the Horde, 1 the player
 *    template, 8 monsters), `FriendGroup` (the sides it is friendly to) and `EnemyGroup` (the sides it fights). Stormwind's
 *    template has FactionGroup 2, Orgrimmar's 4; a few have FactionGroup 0 and only a FriendGroup (template 76); a neutral
 *    town's (Booty Bay) has neither bit and no enemy side, and serves both.
 *  - CreatureDisplayInfo: a display's `ExtendedDisplayInfoID`, set when the creature wears a character's model.
 *  - CreatureDisplayInfoExtra: that extra's `DisplayRaceID` (ChrRaces, tools/lib/races.ts) and `DisplaySexID` (0 male, 1 female).
 * A display without an extra row is a creature model (a furbolg vendor, an ogre): it has no look.
 */

export type Side = 'alliance' | 'horde';
export type Gender = 'm' | 'f';
export interface Look {
  race: string;
  gender: Gender;
}

/** creature_template.NpcFlags that make a creature a service NPC: quest giver, vendor, flight master, trainer, innkeeper, banker, petitioner, auctioneer, stable master, repair (gossip, 0x1, alone doesn't count). */
export const SERVICE_FLAGS = 0x2 | 0x4 | 0x8 | 0x10 | 0x80 | 0x100 | 0x200 | 0x1000 | 0x2000 | 0x4000;

const GROUP_ALLIANCE = 2;
const GROUP_HORDE = 4;

/**
 * Which side(s) a FactionTemplate row serves: the Alliance or the Horde when its groups (FactionGroup | FriendGroup)
 * hold that side's bit alone; 'both' when they hold neither and the template fights neither side (a neutral town's
 * people); null otherwise (hostile to a side, or on both sides).
 */
export function sideOfTemplate(row: Record<string, string>): Side | 'both' | null {
  const groups = Number(row.FactionGroup) | Number(row.FriendGroup);
  const a = (groups & GROUP_ALLIANCE) !== 0;
  const h = (groups & GROUP_HORDE) !== 0;
  if (a && !h) return 'alliance';
  if (h && !a) return 'horde';
  if (!a && !h && (Number(row.EnemyGroup) & (GROUP_ALLIANCE | GROUP_HORDE)) === 0) return 'both';
  return null;
}

function need(t: Table, name: string, columns: string[]): void {
  for (const c of columns) if (!t.columns.includes(c)) throw new Error(`${name}.csv has no ${c} column`);
}

/** How a monster meets a hero walking by, and whether it joins a neighbour's fight (the world's `MobDef.aggro` and `MobDef.assist`). */
export interface Stance {
  /** The sides it attacks on sight. */
  aggro: 'both' | Side | 'none';
  /** Whether it answers a neighbour's call for help. */
  assist: boolean;
}

const GROUP_PLAYER = 1;
/** The players' Faction ids by side (FactionTemplate rows 1, 3, 4, 115 and 2, 5, 6, 116: human, dwarf, night elf, gnome; orc, undead, tauren, troll), with their ChrRaces bit. */
const PLAYERS: Record<Side, { group: number; races: ReadonlyArray<readonly [faction: number, bit: number]> }> = {
  alliance: { group: GROUP_ALLIANCE, races: [[1, 1], [3, 4], [4, 8], [8, 64]] },
  horde: { group: GROUP_HORDE, races: [[2, 2], [5, 16], [6, 32], [9, 128]] },
};
/** A standing under this is Hostile or Hated (ReputationMgr's ranks): what `Unit::IsEnemy` asks of a creature's reaction. */
const UNFRIENDLY = -3000;
const FLAG_RESPOND_TO_CALL = 0x1;
const FLAG_FLEE_FROM_CALL = 0x400;
const ids = (s: string | undefined): number[] => String(s ?? '').split(',').map(Number).filter((n) => n > 0);

/**
 * A FactionTemplate id's stance, by CMaNGOS's rules (Relations.cpp `GetFactionReaction`, `Unit::IsNeutralToAll`, UnitAI::MoveInLineOfSight,
 * CreatureAI::OnCallForHelp), from two client tables:
 *  - It attacks a hero on sight when its reaction to them is under Unfriendly. A faction with a reputation (Faction's `ReputationIndex` 0 or more: the
 *    Syndicate, Timbermaw Hold) reads the hero's standing, here the one their race starts with (`ReputationBase` of the first `ReputationRaceMasks`
 *    holding the race); any other reads the templates: hostile when its `EnemyGroup` holds a group of the player's (1 any player, 2 the Alliance,
 *    4 the Horde) or its `Enemies` the player's faction. A template of no faction, or with no enemy and no friend group at all (a boar, a stag), is
 *    neutral to all.
 *  - It answers a call for help when its `Flags` hold 0x1 (respond to a call for help) and not 0x400 (flee from it).
 * `reputations`: Faction.csv (absent: no faction has a reputation). A template the table lacks is null; the races of a side that disagree throw.
 */
export function stanceLookup(templates: Table, reputations?: Table): (template: number) => Stance | null {
  need(templates, 'FactionTemplate', ['ID', 'Faction', 'Flags', 'EnemyGroup', 'FriendGroup', 'Enemies']);
  if (reputations) need(reputations, 'Faction', ['ID', 'ReputationIndex', 'ReputationBase', 'ReputationRaceMasks0', 'ReputationRaceMasks1', 'ReputationRaceMasks2', 'ReputationRaceMasks3']);
  // A faction with a reputation: each race's starting standing (the masks are 64-bit, written « low,high »).
  const bases = new Map<number, (bit: number) => number>();
  for (const r of reputations?.rows ?? []) {
    if (Number(r.ReputationIndex) < 0) continue;
    const base = String(r.ReputationBase).split(',').map(Number);
    const masks = [0, 1, 2, 3].map((i) => Number(String(r[`ReputationRaceMasks${i}`]).split(',')[0]));
    bases.set(Number(r.ID), (bit) => base[masks.findIndex((m) => m & bit)] ?? 0);
  }
  const out = new Map<number, Stance>();
  for (const r of templates.rows) {
    const faction = Number(r.Faction);
    const enemyGroup = Number(r.EnemyGroup);
    const enemies = ids(r.Enemies);
    const standing = bases.get(faction);
    const neutralToAll = !faction || (!standing && !enemies.length && enemyGroup === 0 && Number(r.FriendGroup) === 0);
    const attacks = (side: Side): boolean => {
      if (neutralToAll) return false;
      const p = PLAYERS[side];
      const each = p.races.map(([id, bit]) => (standing ? standing(bit) < UNFRIENDLY : (enemyGroup & (GROUP_PLAYER | p.group)) !== 0 || enemies.includes(id)));
      if (each.some((h) => h !== each[0])) throw new Error(`FactionTemplate ${r.ID}: the ${side}'s races are not all met the same way`);
      return each[0];
    };
    const [a, h] = [attacks('alliance'), attacks('horde')];
    const flags = Number(r.Flags);
    out.set(Number(r.ID), { aggro: a && h ? 'both' : a ? 'alliance' : h ? 'horde' : 'none', assist: (flags & FLAG_RESPOND_TO_CALL) !== 0 && (flags & FLAG_FLEE_FROM_CALL) === 0 });
  }
  return (id) => out.get(id) ?? null;
}

export interface PeopleLookups {
  /** A FactionTemplate id's side(s); null: hostile or not in the table. */
  sideOfFaction: (id: number) => Side | 'both' | null;
  /** A CreatureDisplayInfo id's race and sex when it wears a character's model; null: a creature model, or an unknown display. */
  lookOfDisplay: (id: number) => Look | null;
}

/** The lookups of the three client tables, built once. */
export function peopleLookups(factions: Table, displays: Table, extras: Table): PeopleLookups {
  need(factions, 'FactionTemplate', ['ID', 'FactionGroup', 'FriendGroup', 'EnemyGroup']);
  need(displays, 'CreatureDisplayInfo', ['ID', 'ExtendedDisplayInfoID']);
  need(extras, 'CreatureDisplayInfoExtra', ['ID', 'DisplayRaceID', 'DisplaySexID']);
  const sides = new Map<number, Side | 'both' | null>(factions.rows.map((r) => [Number(r.ID), sideOfTemplate(r)]));
  const extraOf = new Map<number, Look>();
  for (const r of extras.rows) {
    const race = RACE_OF_CHR[Number(r.DisplayRaceID)];
    const sex = Number(r.DisplaySexID);
    if (race && (sex === 0 || sex === 1)) extraOf.set(Number(r.ID), { race, gender: sex === 0 ? 'm' : 'f' });
  }
  const looks = new Map<number, Look>();
  for (const r of displays.rows) {
    const look = extraOf.get(Number(r.ExtendedDisplayInfoID));
    if (look) looks.set(Number(r.ID), look);
  }
  return { sideOfFaction: (id) => sides.get(id) ?? null, lookOfDisplay: (id) => looks.get(id) ?? null };
}

export interface PeopleSpawn {
  zone: number;
  entries: ReadonlyArray<readonly [number, number]>;
}

export interface PeopleTemplate {
  npcFlags: number;
  faction: number;
  /** The first model's CreatureDisplayInfo id (0: none). */
  display: number;
}

export type PeopleSkip = 'hostile' | 'otherSide' | 'noCharacterDisplay' | 'noDisplay';

export interface PeopleTally {
  /** By zone id (the dump's number), each side's service NPCs by race id, one per spawn entry. */
  byZone: Map<number, Record<Side, Record<string, number>>>;
  /** Service NPC entries (of the kept spawns) left out, by reason. */
  skipped: Record<PeopleSkip, number>;
  /** Service NPC entries counted, and how many of them were of a neutral template (counted for both sides). */
  counted: { total: number; both: number };
}

/**
 * Each zone's service NPCs by side and race. `races`: the game's race ids by side (the playable ones) and `neutral` the
 * npcRaces ids (the goblin), who are of any side. A person counts under a side when the race is that side's or a neutral
 * one: a side's template counts for its side only, a neutral template's (side 'both') for each side its race fits (a
 * goblin for both, a human innkeeper of a neutral faction for the Alliance).
 */
export function tallyPeople(
  spawns: Iterable<PeopleSpawn>,
  templateOf: (entry: number) => PeopleTemplate | undefined,
  lookups: PeopleLookups,
  races: Record<Side, ReadonlySet<string>>,
  neutral: ReadonlySet<string>,
): PeopleTally {
  const byZone: PeopleTally['byZone'] = new Map();
  const skipped: PeopleTally['skipped'] = { hostile: 0, otherSide: 0, noCharacterDisplay: 0, noDisplay: 0 };
  const counted = { total: 0, both: 0 };
  for (const s of spawns) {
    for (const [entry] of s.entries) {
      const t = templateOf(entry);
      if (!t || !(t.npcFlags & SERVICE_FLAGS)) continue;
      const side = lookups.sideOfFaction(t.faction);
      if (!side) {
        skipped.hostile++;
        continue;
      }
      if (!t.display) {
        skipped.noDisplay++;
        continue;
      }
      const look = lookups.lookOfDisplay(t.display);
      if (!look) {
        skipped.noCharacterDisplay++;
        continue;
      }
      const fits = (['alliance', 'horde'] as const).filter((k) => (side === 'both' || side === k) && (races[k].has(look.race) || neutral.has(look.race)));
      if (!fits.length) {
        skipped.otherSide++;
        continue;
      }
      const z = byZone.get(s.zone) ?? { alliance: {}, horde: {} };
      byZone.set(s.zone, z);
      for (const k of fits) z[k][look.race] = (z[k][look.race] ?? 0) + 1;
      counted.total++;
      if (side === 'both') counted.both++;
    }
  }
  return { byZone, skipped, counted };
}
