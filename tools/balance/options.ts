/*
 * The balance CLI's options: name, default and what it does. One table for the CLI's parseArgs, for `--list` (what the
 * dashboard builds its form from) and for the Ctx's defaults (lib.ts makeCtx), so the three agree.
 */

export interface OptionDef {
  name: string;
  /** Undefined: no default (the option is off until given). */
  default?: string;
  help: string;
  /** `report`: shapes the measures; `run`: how the CLI runs them and where the result goes. */
  group: 'report' | 'run';
}

export const OPTIONS: readonly OptionDef[] = [
  { name: 'seeds', default: '12', help: 'Seeds of every measure.', group: 'report' },
  { name: 'zone', default: '10', help: 'Minutes of game time a seed in the zone blocks.', group: 'report' },
  { name: 'dungeon', default: '60', help: 'Minutes of game time a seed in the dungeon blocks.', group: 'report' },
  { name: 'only', help: 'Zone ids for the per-zone table (all by default).', group: 'report' },
  { name: 'level', help: "The per-zone table's hero level (held to each zone's band), instead of each zone's middle level.", group: 'report' },
  { name: 'climb', default: '8', help: 'Seeds of the simulated climb from level 1 (0: none).', group: 'report' },
  { name: 'stuckH', default: '48', help: 'Hours of game time without a level after which a simulated climb seed stops, counted as stuck (climb.stuck); 48 by default (issue #176), 0: never, a seed runs to the 300 h cap.', group: 'report' },
  { name: 'walks', default: '1', help: "The hero's walks (issue #285): 1 the real straight-line distances between the quests' spots, 0 the flat 40 yards of #105 (the base's way, for a comparison).", group: 'report' },
  { name: 'walkHome', default: 'vendor+hearth', help: "Where the hero restocks when the provisions run out (`CONFIG.zone.walk.home`, #282): `inn` (the stone when ready, else on foot to the inn), `vendor` (on foot to the nearest vendor of food and drink) or `vendor+hearth` (the stone to the inn when ready, else on foot to the vendor).", group: 'report' },
  { name: 'combat', default: '1,10,20,29,45,58', help: "Hero levels of the « combat » block: every class in a full green doll against the zone's typical foe (0: none).", group: 'report' },
  { name: 'builds', default: '20,45,58', help: "Hero levels of the « builds » block: every build of every class and role (classes.<cls>.hero.builds), and the same hero with no talent, in a full green doll against the zone's typical foe (0: none).", group: 'report' },
  { name: 'combatSeeds', default: '16', help: "Fights a class plays per level in the combat block (the deaths per hour use --seeds zone runs, at most 3).", group: 'report' },
  { name: 'gear', default: '29,45', help: "Hero levels of the « by gear » block (0: none).", group: 'report' },
  { name: 'dungeonLevel', default: '60', help: "The second dungeon block's hero level, in a full green doll of it (0: none).", group: 'report' },
  { name: 'classLevel', default: '29', help: 'The classes compared at this level in a full green doll (0: none).', group: 'report' },
  { name: 'guildHours', default: '3', help: "Hours of the guild's economy at the dungeon level (the charter, the tiers, the places; 0: none).", group: 'report' },
  { name: 'set', default: '1', help: 'The Dungeon Set block at the level cap (1 / 0).', group: 'report' },
  { name: 'setHours', default: '3', help: 'Its picture over time (pieces owned after each hour, blues per hour), in hours of game time.', group: 'report' },
  { name: 'setCap', default: '120', help: 'How long each seed runs at most to complete the set, in hours of game time (the mean is extrapolated past it).', group: 'report' },
  { name: 'plateau', default: '1', help: 'The level-60 plateau block (1 / 0).', group: 'report' },
  { name: 'plateauHours', default: '60', help: 'Its hours of game time a seed (at least 11).', group: 'report' },
  { name: 'plateauSeeds', default: '6', help: 'Its seeds.', group: 'report' },
  { name: 'rep', default: '3', help: 'Hours of the zone reputation block at the level cap (0: none).', group: 'report' },
  { name: 'raid', default: '1', help: 'The weekly raid block (1 / 0).', group: 'report' },
  { name: 'raidWeeks', default: '6', help: 'Its weeks (one attempt each).', group: 'report' },
  { name: 'raidWeekH', default: '2', help: "A raid week's length in hours of game time (the raid night, then the zone).", group: 'report' },
  { name: 'raidId', help: "The raid it measures (an id; default: the world's 40-man of 8 to 10 bosses).", group: 'report' },
  { name: 'rares', default: '1', help: 'The rares block at the level cap (1 / 0).', group: 'report' },
  { name: 'raresHours', default: '6', help: 'Its hours of game time a seed.', group: 'report' },
  { name: 'meals', default: '15,45', help: "Hero levels of the « meals by food tier » block (0: none).", group: 'report' },
  { name: 'mealsMin', default: '30', help: "Its minutes of game time a seed (a tier's cost is small: longer than --zone).", group: 'report' },
  { name: 'offline', default: '1', help: 'The offline catch-up block (1 / 0): its throughput, an 8 h catch-up at level 29 in greens against live play, the guild meanwhile, the random dungeons of one absence (levels 29, 45, 58) and of six from level 41.', group: 'report' },
  { name: 'offSpec', default: '1', help: 'The off-spec block (1 / 0): a Priest queued as a healer in his spec and out of it, over --dungeon minutes a seed.', group: 'report' },
  { name: 'professions', default: '1', help: 'The gathering professions block (1 / 0): a new hero in the home zone with none, mining + herbalism, skinning + mining.', group: 'report' },
  { name: 'profMin', default: '30', help: "Its minutes of game time a seed (10 is too short to see a skill move).", group: 'report' },
  { name: 'bags', default: '1', help: 'The bags block (1 / 0): a level-29 hero in greens on 30-step outings, solo: no bag slots (the game before the bags), the bags looted only, four 10-cell bags worn.', group: 'report' },
  { name: 'bagsMin', default: '60', help: 'Its minutes of game time a seed (a 30-step outing fills the bag late: longer than --zone).', group: 'report' },
  { name: 'pvp', default: '1', help: 'The PvP block (1 / 0): the even fights of each class (1 against 1 and 2 enemy players, levels 20, 40 and 60), the ganker, and the PvP of the simulated climb.', group: 'report' },
  { name: 'pvpSeeds', default: '8', help: 'Its seeds (each plays every class against every enemy class).', group: 'report' },
  { name: 'honor', default: '1', help: 'The honor block (1 / 0): a level 60 in the green doll plays 5 game hours on the road of the highest contested zone and of the highest enemy-territory one, 6 seeds: the honor and the honorable kills an hour, and where 2 h and 10 h of play a week put the rank after 4, 8 and 12 weeks.', group: 'report' },
  { name: 'bg', default: '1', help: 'The battleground block (1 / 0): a hero of 25 and of 60 (the default class, a healer, a caster) plays an Arathi Basin match with the pilot, 4 seeds, against 20 game minutes of his road (CPU); and the side-swap check of `versus` (3 and 5 a side, 100 seeds). `bg-full` (heavy) plays the five brackets and every class.', group: 'report' },
  { name: 'bosses', default: '1', help: 'The bosses block (1 / 0): one fight of every dungeon and raid boss of the world, a full group (or raid) at the recommended gear and average skill, --bossSeeds times: casts a minute, the area casts avoided, the length, the outcome.', group: 'report' },
  { name: 'bossSeeds', default: '5', help: "Its seeds (each plays every boss once).", group: 'report' },
  { name: 'routes', default: '20', help: "The routes block: every dungeon's route played this many times (one run a seed) by the workshop's « Simulate » group (tools/dungeon-routes/simulate.ts): the runs cleared, the wipes, and the stops where the groups wipe or give up (0: none).", group: 'report' },
  { name: 'routeRaidRuns', default: '5', help: "Its runs of each raid's route, by the raid block's guild of 40 (0: no raid).", group: 'report' },
  { name: 'raidGear', default: 'tier', help: "The gear of the raid measures' guilds (tier / flat / blues): tier dresses each raid's guild in the epics of the raids before it (Blackwing Lair in Molten Core's, Ahn'Qiraj in what Blackwing Lair adds, Naxxramas in what Ahn'Qiraj adds: tools/balance/tier-gear.ts), flat is the measure before the share rose (70 % of the slots at every stage, no enchant), blues is every raid in dungeon blues (the report before 2026-11-25).", group: 'report' },
  { name: 'rank', default: '0', help: "The PvP rank (0 to 14) the level-60 hero of the set and raid blocks is dressed at: his honor is set to that rank and every rank-shop piece of that rank or below that is an upgrade is worn, free of charge (tools/balance/rank-gear.ts). 0: nothing is called, every number as before.", group: 'report' },
  { name: 'tagMin', default: '30', help: "Minutes of game time a seed in the traits block's new-tag rows (random dungeons whose strangers all carry the tag).", group: 'report' },
  { name: 'reputation', default: '1', help: 'The reputation block (1 / 0): hours to each rank at 60 for the Thorium Brotherhood, Argent Dawn, Cenarion Circle and Timbermaw Hold, what a crafted kit costs, and what crafted gear and consumables do for a hero alone and for the raids.', group: 'report' },
  { name: 'repFarmHours', default: '48', help: "Its farms' hours of game time a seed (the hours to a rank not reached are carried on at the seed's own rate over the span's second half).", group: 'report' },
  { name: 'craftSeeds', default: '6', help: 'Its seeds for the farms and the raid arms (slow: fewer than --seeds).', group: 'report' },
  { name: 'craftWeeks', default: '3', help: "Its raid arms' weeks (one attempt each, --raidWeekH hours a week).", group: 'report' },
  { name: 'build', default: '0', help: "The talents' build the report's hero follows (the variant of classes.<cls>.hero.builds for their role, 0 the first; a class with fewer wraps round): the pilot spends its points as the levels come, and a hero made at a level holds its first level − 9.", group: 'report' },
  { name: 'jobs', help: 'Worker threads the units run on (default: the cores less one; 1: in process, one unit after the other).', group: 'run' },
  { name: 'blocks', help: 'Block ids to run, comma separated (all by default; --list names them).', group: 'run' },
  { name: 'json', help: "A file to write the run's snapshot (blocks with their metrics and series, the args, CONFIG, the commit) to.", group: 'run' },
  { name: 'label', help: "A name for the run, kept in the snapshot's meta.", group: 'run' },
  { name: 'shard', help: 'i/n: play only every n-th unit, from the i-th, render nothing and write the raws to --raws (a run cut across machines).', group: 'run' },
  { name: 'raws', help: "The file a --shard run writes its units' raws to.", group: 'run' },
  { name: 'fromRaws', help: 'The n shards\' raws files, comma separated: plays nothing and renders their blocks (with --json for the snapshot).', group: 'run' },
];

/** The defaults of the report's options, as strings. */
export const DEFAULTS: Record<string, string> = Object.fromEntries(OPTIONS.filter((o) => o.default !== undefined).map((o) => [o.name, o.default!]));
