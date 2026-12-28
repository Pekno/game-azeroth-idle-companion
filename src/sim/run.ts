import { decimal, tr } from '../i18n/index.ts';
import { creatureOf, fill } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import { isEliteRank, type BossDef, type DungeonDef, type PackDef, type PatrolDef } from '../content/types.ts';
import { pullRecords } from './combat-log.ts';
import { rezOptions, stoneGone } from './battle-rez.ts';
import { buildParty, clearPower, foeId, HERO_ID, mateCastPct, syncMates } from './combat-party.ts';
import { creatureUnit, fightCost, newFight, type Fight, type FightOptions, type Meter, type Unit } from './combat/index.ts';
import { newMeter } from './combat/stats.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { blowHook, deathWear } from './forge.ts';
import { addContact, changeRenown, disloyal, grayTop, guildSeats, renownEvent, joinGuild, joinK, knowMember, leaveChance, memberLeftRun, policyRecruits, quitGuild, recruitBlock, renownRefusal, runFailed, sharedXp, stays, xpSplit } from './guild.ts';
import { cannibalizeHp, ghostSpeedK, restK } from './racial-world.ts';
import { pointsAt } from './talents.ts';
import { isCosmetic, makeItem, type ItemSource } from './items.ts';
import { changePatience, spawnRoll } from './loot.ts';
import { expectedDrops, instantiate, rollLoot } from './loot-table.ts';
import { heroLooter, lootRound, noteDrop, type LootRound } from './loot-conditions.ts';
import { gatherSkillUp, profName, skinReq } from './professions.ts';
import { openLoot, settleLoot, type LootDrop } from './loot-window.ts';
import { drawnOut } from './draws.ts';
import { arrivedAtQuartermaster } from './emissary.ts';
import { layoutOf, type MapLayout, type RouteNode, type Spot } from './map.ts';
import { learnFromBoss, mateMastery } from './mastery.ts';
import { know, newMember, strangerLevel } from './members.ts';
import { mountK } from './mount.ts';
import { petGainXP } from './hunter-pet.ts';
import { ME, addBag, addLoot, bagPut, gainXP, mateGot, usable, dressCommission, wearWaiting } from './player.ts';
import { isHeroPet, matePostureCast, ofOwner, petHeal, petsOf, petsSet, revivePet } from './pet.ts';
import { castCostPct, heroMate, nextUtility, UTILITIES, type UtilityPick } from './uses.ts';
import { raidUtility } from './raid-roles.ts';
import { downSeats, namesRezzes, raiserSpell, stepMends } from './rest-heals.ts';
import { resistSchoolOf } from './resist-gear.ts';
import { encounterTanks, othersOf, raidBossDown, raidClear, raidGroups, raidItem, raidMates, raidStop, resumeAt, type RaidRun } from './raid.ts';
import { noteRaidNight } from './raid-night.ts';
import { checkAch } from './achievements.ts';
import { bossDown, stat } from './stats.ts';
import { doorProgress } from './attunement.ts';
import { incidentSlots, startPatience } from './rep.ts';
import { stonePockets } from './stones.ts';
import { eatSupplies, mateBite, mateEats, mealBite, noMeal, potionPocket, supplyKinds, usesMana, type Meal } from './road.ts';
import { killsRep } from './reputation.ts';
import { buffsFor, drinkAtStart } from './buffs.ts';
import { kitBuffs, preparedKit } from './prepared.ts';
import { Rng } from './rng.ts';
import { eliteCoins, mobXp } from './scale.ts';
import { clamp, commaSegs, listSegs, money, msg, ROLE_NOUN, thousands } from './text.ts';
import type { SpellDef } from '../content/types.ts';
import type { Item, MagicSchool, Mate, Quality, Role, Trait } from './types.ts';
import { zoneReset } from './zone.ts';
import { keepRecap } from './death-recap.ts';

const D = CONFIG.dungeon;

/** A raid's members' mana potion: the content's Major Mana Potion (CONFIG.potion.raid), its range and its cooldown. */
function raidMana(content: Content, healing: ReadonlySet<string>): NonNullable<FightOptions['memberMana']> {
  const R = CONFIG.potion.raid;
  const tier = content.supplies.mana.find((t) => t.item === `item:${R.item}`);
  if (!tier || !tier.heal || !tier.healMax || !tier.cooldownMs) throw new Error(`The raid's mana potion item:${R.item} is not a mana tier of the world`);
  const H = CONFIG.potion.healing;
  const heal = content.supplies.potion.find((t) => t.item === `item:${H.item}`);
  if (!heal || !heal.heal || !heal.healMax) throw new Error(`The raid's healing potion item:${H.item} is not a potion tier of the world`);
  return {
    id: R.item, min: tier.heal, max: tier.healMax, below: R.below, cooldownMs: tier.cooldownMs,
    ...(healing.size ? { heal: { id: H.item, min: heal.heal, max: heal.healMax, below: H.below, units: healing } } : {}),
  };
}

/**
 * A raid's members' preparation (sim/prepared.ts), and a ten-player dungeon's others': the buffs each brings to the pull, laid on its unit,
 * and the ids of those who carry a healing potion. The hero (their own bags and rules) and a five-man group's strangers are left out.
 */
function preparedMembers(g: Game, r: Run, party: readonly Unit[], units: ReadonlyMap<string, Mate>, school: MagicSchool | null): { buffs: Array<{ unit: string; spell: number; left: number }>; healing: Set<string> } {
  const buffs: Array<{ unit: string; spell: number; left: number }> = [];
  const healing = new Set<string>();
  if (!r.raid && !r.others.length) return { buffs, healing };
  for (const u of party) {
    const m = units.get(u.id);
    if (!m || m.me || u.kind !== 'mate' || (!r.raid && !r.others.includes(m))) continue;
    const kit = preparedKit(g.content, { name: m.name, cls: m.cls, role: m.role, level: u.level, mastery: mateMastery(g, m), traits: m.traits, school });
    buffs.push(...kitBuffs(g.content, u.id, kit));
    if (kit.healing && r.raid) healing.add(u.id);
  }
  return { buffs, healing };
}

export type RunMode = 'arrive' | 'move' | 'fight' | 'dead' | 'ghost' | 'rez' | 'rest' | 'wait' | 'loot' | 'done' | 'over';
export type Incident = 'leeroy' | 'gear' | 'afk' | 'dc' | 'patrol';

/** An incident slot of the run's budget: the route index of its fight, its kind, and whether it was played. */
export interface PlannedIncident {
  at: number;
  inc: Incident;
  played: boolean;
  /** A patrol's: its index in the instance's `patrols`. */
  patrol?: number;
}

/** The group's bonus at the end chest (« Prime du groupe »): its reputation, and its item (null when the roll gave none). */
export interface Prime {
  item: Item | null;
  rep: number;
}

/**
 * A fight of the run: the engine's (sim/combat), the group's units against the pack's or the boss's creatures, played up
 * to `t` (the fight's clock, game ms) each tick. A pack node holds more creatures than a group can pull: see
 * CONFIG.dungeon.pull.
 */
export interface RunFight {
  node: RouteNode;
  /** The fight's clock in game ms (the engine plays up to it each tick). */
  t: number;
  inc: Incident | null;
  who: Mate | null;
  combat: Fight;
  /** Unit id → the Mate it stands for (the group's, a raid's other seats and the pets'). */
  units: Map<string, Mate>;
  /** The foes' unit ids, in pull order (`foe0`…): the node's own first (`pulled` of them), then a leeroy's next pack, then a patrol's. */
  foeIds: string[];
  /** How many of the foes the node itself pulled (a leeroy's next pack follows them). */
  pulled: number;
  /** A pack's pull: how many of each of the node's kinds it took (a leeroy's: `takenNext`, of the next node), off their `left` on the win. Null: a boss. */
  taken: number[] | null;
  takenNext: number[] | null;
  /**
   * The same counts as `taken` / `takenNext` (kept for the tests and the XP): the creatures the pull brought. Null: a boss, which is one.
   */
  counts: number[] | null;
  countsNext: number[] | null;
  boss: boolean;
  /** The engine's records pulled onto the game's ring so far (combat-log.ts pullRecords). */
  seq: number;
  /** The fight ms at which a patrol joins (null: none planned, or it has joined). */
  patrolAt: number | null;
  /** The instance's patrol (an index into its `patrols`) this fight's incident is (null: none). */
  patrol: number | null;
  /** The unit ids the patrol joined with (empty until it joins). */
  patrolIn: string[];
  /** The fight's meters are in the run's (win or wipe has folded them). */
  folded: boolean;
  /** Game ms since the fight ended (0 while it is on): the screen plays the records still on their way for that long. */
  after: number;
  /** What the hero's death in this fight added to the Forge's bill (0: they have not fallen in it), for the wipe's share of the run's repairs. */
  heroDeath?: number;
  /**
   * A raid encounter fought together (CONFIG.raid.encounters, issue #158): its entry, the boss nodes the fight holds (route order, the ones not yet
   * down; `node` is the first) and each boss unit's node by unit id. `fell` the boss unit ids in the order they fell (its loot rule `last`).
   */
  encounter?: { def: Encounter; nodes: RouteNode[]; byUnit: Map<string, RouteNode>; fell: string[] };
}

/** A raid encounter of the config (CONFIG.raid.encounters). */
export type Encounter = (typeof CONFIG.raid.encounters)[number];

/**
 * The encounter a raid's boss node belongs to (CONFIG.raid.encounters), with its boss nodes not yet down in route order: the first one the
 * route reaches pulls them all. Null outside a raid, for a pack, or for a boss fought alone.
 */
export function encounterAt(r: Run, node: RouteNode): { def: Encounter; nodes: RouteNode[] } | null {
  if (!r.raid || node.t !== 'boss') return null;
  const id = (node.def as BossDef).id;
  const def = CONFIG.raid.encounters.find((e) => e.bosses.includes(id));
  if (!def) return null;
  const nodes = r.map.route.filter((x) => x.t === 'boss' && !x.cleared && def.bosses.includes((x.def as BossDef).id));
  return { def, nodes: nodes.includes(node) ? nodes : [node, ...nodes] };
}

/** A heal, or a rez (`rez`, amount 0), a member has under way at a break (rest-heals.ts): `ms` its cast, `amount` its expected points. */
export type Mend = { by: Mate; to: Mate; spell: SpellDef; t: number; ms: number; amount: number; rez?: true };

export interface Run {
  seed: number;
  /** Everything random in the run (fights, loot, rolls, votes) draws from here. */
  rng: Rng;
  dungeon: DungeonDef;
  map: MapLayout;
  /** Index of the last route node reached. */
  i: number;
  x: number;
  y: number;
  /** The floor the party is on (an index into `map.floors`); a node on another floor is a stair, taken at once. */
  f: number;
  dir: [number, number];
  mode: RunMode;
  /** Time in the current mode. */
  t: number;
  /** Elapsed run time, excluding arrival and summary. */
  el: number;
  /** Attempts on the current fight: the wipes in a row on this node (CONFIG.dungeon.tries, then the group gives up). */
  att: number;
  wipes: number;
  /** The fallen who stood again in a fight (battle-rez.ts): Rebirths that landed and Soulstones used. */
  rezzes: number;
  wipeMarks: Spot[];
  /** What the hero eats and drinks at the rest after a wipe (startRest): the points still to come and their rate. */
  meal: Meal;
  fight: RunFight | null;
  mates: Mate[];
  arrived: number;
  nextArrival: number;
  patience: number;
  won: Item[];
  /** Every item template that fell in this run, to anyone (the group's bonus never repeats one). Not saved: runs aren't. */
  dropped: Set<string>;
  gold: number;
  xp: number;
  /** What the run's wear adds to the Forge's bill (fights and wipes), in copper; `wipeRepairs` the wipes' share. */
  repairs: number;
  wipeRepairs: number;
  /** The end chest's coins (0 until it is opened). */
  chest: number;
  rep0: number;
  replacements: Array<{ k: number; at: number; role: Role }>;
  random: boolean;
  /** Items the hero won in this run (the "you asked too much" rule). */
  lastWon: number;
  summary: 'done' | 'kick' | 'gaveUp' | null;
  /** The group gave up after CONFIG.dungeon.tries wipes on one node. */
  gaveUp: boolean;
  /** The run's meters by member name (their pets' folded in), summed over the fights played; the fight under way is not in yet (runMeters). */
  meters: Map<string, Meter>;
  /** Fights played (a retried one counts again) and their game ms, for the balance report. */
  fights: number;
  fightMs: number;
  ghost: { pts: Spot[]; k: number } | null;
  waitDur: number;
  /** The rest under way fills everyone to this percent: full after a wipe (startRest), `dungeon.restTo` between two pulls. */
  restTo: number;
  /** The rest under way is a break between two pulls (the run goes on when it ends), not the rest after a wipe. */
  restBetween: boolean;
  /**
   * The hero's utility under way at a break between two pulls (uses.ts: a conjuring, Life Tap, Evocation): a real cast, its time and its mana,
   * the rest going on beside it and not ending before it does. `chain` the casts already made at this break (CONFIG.combat.utility.maxPerRest).
   */
  cast: { pick: UtilityPick; t: number; ms: number; chain: number } | null;
  /** The heals the break's healers have under way (rest-heals.ts); each lands when its `t` reaches `ms`. */
  mends: Mend[];
  /** The rezzers who have sat down to drink at this break, and the bodies raised at it (a ten's and a raid's one line). */
  rezDrank: Set<Mate>;
  risen: number;
  /** `game.combat.seq` when the break began: the arena reads the break's records from it. */
  restSeq: number;
  /** The hero found their bag empty at a break this run and lost the reputation for it (once a run: CONFIG.dungeon.unprepared). */
  unprepared: boolean;
  kickOffer: { mate: Mate; item: Item } | null;
  voting: boolean;
  /** Why the group put the hero to the vote (loot.ts startVote: the patience's last cause, in French), for the summary of a kick; unset until a vote starts. */
  voteReason?: string;
  /** The person the hero put to a vote (« Exclure du groupe »: sim/group-kick.ts), until it is settled; null otherwise. */
  kickVote: string | null;
  /** When a vote of the hero's failed on someone, by name: the run's `el` until which another is refused (CONFIG.loot.vote.againMs). */
  kickAgain: Record<string, number>;
  recruits: Record<string, 'joined' | 'declined' | 'renown'>;
  /** The seats the guild held as the run started (the hero's included; guild.ts changeRenown's gaveUp counts only from CONFIG.guild.renown.dungeonSeats). */
  guildStart: number;
  /** The bosses killed with each teammate still there, by name (the contacts' `bosses`). */
  bossesWith: Record<string, number>;
  /** The run's incident budget, drawn when it starts (planIncidents). */
  incidents: PlannedIncident[];
  /** The instance's patrols (indexes into its `patrols`) that have joined a fight this run: gone for the rest of it, a retry or a raid's next boss included. */
  patrolsGone: Set<number>;
  /** Needs of the hero that cost the group's patience (loot.ts choose): any, and no « Prime du groupe ». */
  abuses: number;
  /** The group's bonus, once the end chest is opened (null without one). */
  prime: Prime | null;
  /**
   * A raid (sim/raid.ts): its other seats, its readiness, its lockout and its loot; null for a dungeon. `mates` is then
   * the hero's group of five, the one drawn.
   */
  raid: RaidRun | null;
  /**
   * The seats of a dungeon made for more than five (Upper Blackrock Spire's ten, CONFIG.dungeon.seats), outside the hero's group of
   * five: they fight, roll and are paid beside it like a raid's others (raid.ts othersOf), but the run keeps a dungeon's rules (its
   * pulls, its tries, its patience and votes among the five, no lockout). One who leaves is not replaced. Empty for a five and a raid.
   */
  others: Mate[];
  /**
   * The hero sits in a seat that is not their spec (dungeons only: a raid always seats them in it): they play the seat's
   * default rotation on CONFIG.offSpec.statK of their gear's power (all of it at 1; combat-party.ts heroUnitOf). Set when the run starts.
   */
  offSpec: boolean;
  /** An off-spec run's own random stream (inspections and blame), so an on-spec run's `rng` draws are the same as ever; null on-spec. */
  blame: Rng | null;
  /** A stranger inspected the hero this run (once). */
  inspected: boolean;
  /**
   * The off-spec inspection, rolled once a run at its first pull: the route index of the pack or boss where it plays and
   * the stranger who will (-1: nobody this run; null: not rolled yet).
   */
  inspectAt: number | null;
  inspector: string;
}

/**
 * A run on a dungeon's map (or a raid's: `raid`, its seats and lockout, the run resumed after the last boss down this
 * week), with the group as it enters.
 */
export function createRun(g: Game, dungeon: DungeonDef, seed: number, mates: Mate[], random: boolean, raid: RaidRun | null = null, others: Mate[] = []): Run {
  g.player.trips++;
  // The dungeon's own map, from the real spawns.
  const map = layoutOf(dungeon, seed);
  // The bosses of a group this run doesn't draw leave its map (sim/draws.ts): the drawn one stands where they all do. A raid draws by its week.
  const out = drawnOut(dungeon, raid ? raid.weekId : seed);
  if (out.size) map.route = map.route.filter((n) => !(n.t === 'boss' && n.ref != null && out.has(n.ref)));
  const start = map.route[0];
  const r: Run = {
    seed, rng: new Rng(seed ^ 0x2545f491), dungeon, map,
    i: 0, x: start.x, y: start.y, f: start.f, dir: [1, 0],
    mode: 'arrive', t: 0, el: 0, att: 0, wipes: 0, rezzes: 0, wipeMarks: [], meal: noMeal(), fight: null,
    mates, arrived: 0, nextArrival: D.timing.firstArrival,
    // A bad rank starts with a warier group.
    patience: startPatience(g), won: [], dropped: new Set(), gold: 0, xp: 0, repairs: 0, wipeRepairs: 0, chest: 0, rep0: g.player.rep,
    replacements: [], random, lastWon: 0, summary: null, ghost: null, waitDur: 0, restTo: 99.5, restBetween: false, unprepared: false,
    kickOffer: null, voting: false, kickVote: null, kickAgain: {}, recruits: {}, guildStart: guildSeats(g, mates), bossesWith: {},
    gaveUp: false, meters: new Map(), fights: 0, fightMs: 0, cast: null, mends: [], rezDrank: new Set(), risen: 0, restSeq: 0,
    incidents: [], patrolsGone: new Set(), abuses: 0, prime: null, raid, others,
    offSpec: false, blame: null, inspected: false, inspectAt: null, inspector: '',
  };
  // Each member who was not already walking with the hero in their posture takes it as they arrive (arriveMember): the finder's strangers, a
  // guild member seated from the roster, a companion still on the way to theirs. The companion who had it keeps it (and brings it back to the zone).
  for (const m of mates) if (!m.me && !(g.group.some((x) => !x.me && x.name === m.name) && !g.unposed.has(m.name))) g.unposed.add(m.name);
  if (!raid && mates.some((m) => m.me && m.role !== g.hero.role)) {
    r.offSpec = true;
    r.blame = new Rng(seed ^ 0x5bd1e995);
  }
  if (raid) {
    const at = resumeAt(map, raid.down);
    if (at > 0) {
      r.i = at;
      r.x = map.route[at].x;
      r.y = map.route[at].y;
      r.f = map.route[at].f;
    }
  }
  r.incidents = planIncidents(g, r);
  // The elixirs, flasks and food the hero carries that suit their class and role are used as the run starts (buffs.ts), unless the setting is off.
  drinkAtStart(g, mates.find((m) => m.me)?.role ?? g.hero.role, !!raid);
  // The members seated here leave a dungeon of their own (the hero's comes first: the raid night seats them anyway).
  for (const name of [...mates.filter((m) => !m.me).map((m) => m.name), ...(raid?.members ?? [])]) delete g.member(name)?.busy;
  if (!raid) splitNote(g, mates, dungeon);
  return r;
}

/**
 * Said once as the run starts, when the group's levels cut the hero's XP by 5 % or more (WoW's split, guild.ts xpSplit),
 * or a member over the hero sees its lowest monsters gray (grayTop: the hero's XP halved on those; gray at its top level,
 * on every fight, counted in the percent):
 * « Bouclidur est niveau 60 : l’XP du donjon est partagée par niveau, puis divisée par deux : ses monstres sont gris
 * pour Bouclidur (−66 %). ».
 */
function splitNote(g: Game, mates: readonly Mate[], dungeon: DungeonDef): void {
  const L = g.player.level;
  if (L >= CONFIG.levels.max) return;
  const k = xpSplit(L, mates);
  const top = (lv: number) => {
    const t = grayTop(L, mates, lv);
    return t && !t.me ? t : null;
  };
  // Gray to them at its top: every fight; at its bottom only: some.
  const all = top(dungeon.maxLevel);
  const some = all ?? top(dungeon.minLevel);
  const cutK = all ? k * CONFIG.levels.grayGroup : k;
  if (cutK >= 0.95 && !some) return;
  const over = mates.filter((m) => !m.me && (m.level ?? L) > L).sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
  if (!over.length) return;
  const gray = all ? tr`, puis divisée par deux : ses monstres sont gris pour ${all.name}` : some ? tr`, et divisée par deux sur les monstres gris pour ${some.name}` : '';
  const cut = tr`l’XP du donjon est partagée par niveau${gray} (−${Math.round((1 - cutK) * 100)} %)`;
  const who = over.length === 1 ? tr`${over[0].name} est niveau ${over[0].level}` : tr`${over.map((m) => `${m.name} (${m.level})`).join(', ')} sont au-dessus de ton niveau`;
  g.say(tr`${who} : ${cut}.`, 'orange');
}

const isFight = (n: RouteNode | undefined): boolean => n?.t === 'pack' || n?.t === 'boss';

/** A member with that trait still in the group. */
const withTrait = (ms: readonly Mate[], t: Trait): Mate | null => ms.find((m) => !m.gone && m.traits.includes(t)) ?? null;

/**
 * The instance's patrols whose path passes within `reach` yards of route node `i` (the node's `t` and `ref` against each patrol's `near`),
 * that have not joined a fight this run and are not in `taken`.
 */
export function patrolsNear(r: Run, i: number, taken: ReadonlySet<number> = new Set()): number[] {
  const n = r.map.route[i];
  const patrols = r.dungeon.patrols;
  if (!patrols || !n || n.ref == null || (n.t !== 'pack' && n.t !== 'boss')) return [];
  const reach = D.incidents.patrol.reach;
  const out: number[] = [];
  patrols.forEach((p, k) => {
    if (r.patrolsGone.has(k) || taken.has(k)) return;
    if (p.near.some((x) => x.t === n.t && x.ref === n.ref && x.yd <= reach)) out.push(k);
  });
  return out;
}

/** The patrol a fight's incident is: its definition in the instance's `patrols`. */
export const patrolOf = (r: Run, f: RunFight): PatrolDef | undefined => (f.patrol == null ? undefined : r.dungeon.patrols?.[f.patrol]);

/**
 * The incidents a fight can have: a patrol (weight 1) when one of the instance's walks within reach of the fight, a leeroy (×3) on a pack right
 * before an uncleared pack, the under-geared tank and the AFK healer (×2 each) when the group has them, a
 * disconnection on a boss. A fight with none of them can have no incident.
 */
function incidentOptions(r: Run, i: number, ms: readonly Mate[], taken?: ReadonlySet<number>): Incident[] {
  const node = r.map.route[i];
  const next = r.map.route[i + 1];
  const options: Incident[] = [];
  if (patrolsNear(r, i, taken).length) options.push('patrol');
  if (node.t === 'pack' && next?.t === 'pack' && !next.cleared && withTrait(ms, 'leeroy')) options.push('leeroy', 'leeroy', 'leeroy');
  if (withTrait(ms, 'gear')) options.push('gear', 'gear');
  if (withTrait(ms, 'afk')) options.push('afk', 'afk');
  if (node.t === 'boss') options.push('dc');
  return options;
}

/**
 * The run's incident budget (CONFIG.dungeon.incidentPerRun), drawn once as it starts, from its own stream: one slot,
 * two for a hero of a bad rank (rep.ts incidentSlots), one more per CONFIG.raid.incidentsPer strangers in a raid, each
 * filled at that chance, on a fight of the route not taken yet (nor cleared, in a resumed raid) that has a kind to play, its kind by
 * incidentOptions with the group as it enters. A patrol draws its patroller among those near the fight, never one twice.
 */
function planIncidents(g: Game, r: Run): PlannedIncident[] {
  const out: PlannedIncident[] = [];
  const fights = r.map.route.flatMap((n, i) => (isFight(n) && !n.cleared ? [i] : []));
  const extra = r.raid ? Math.floor(r.raid.strangers / CONFIG.raid.incidentsPer) : 0;
  const taken = new Set<number>();
  for (let k = incidentSlots(g) + extra; k > 0; k--) {
    if (!r.rng.chance(D.incidentPerRun)) continue;
    const free = fights.filter((i) => !out.some((x) => x.at === i) && incidentOptions(r, i, r.mates, taken).length > 0);
    if (!free.length) break;
    const at = r.rng.pick(free);
    const inc = r.rng.pick(incidentOptions(r, at, r.mates, taken));
    const slot: PlannedIncident = { at, inc, played: false };
    if (inc === 'patrol') {
      slot.patrol = r.rng.pick(patrolsNear(r, at, taken));
      taken.add(slot.patrol);
    }
    out.push(slot);
  }
  return out;
}


/** Members still in the group. */
export const active = (r: Run): Mate[] => r.mates.filter((m) => !m.gone);

/** The strangers the summary lists, to recruit if they can be (invitable; one in another guild says so). */
export const recruitable = (r: Run): Mate[] => r.mates.filter((m) => !m.me && !m.gone && !m.guild);

/**
 * Whether « Inviter » asks this teammate of the summary's (recruitable): not asked yet this run, not a ninja (who never
 * says yes, found out or not), not in another guild (sim/rivals.ts), not a member already.
 */
const invitable = (g: Game, r: Run, m: Mate): boolean => !r.recruits[m.name] && !m.traits.includes('ninja') && !m.rivalGuild && !g.member(m.name);

/**
 * A member arrives. One who has not taken their posture yet (a stranger, a seated guild member) casts it for real as they arrive, the hero's cast
 * (zone.ts finishCast): its mana from their own pool, its time and global cooldown, a warlock's first demon its summon (no demon stands before it).
 * Returns the ms the arrival lasts for it (0: none to cast), which the next arrival waits for.
 */
function arriveMember(g: Game, k: number): number {
  const r = g.run!;
  const m = r.mates[k];
  g.emit({ type: 'arrived', index: k });
  g.touch('party');
  g.say(
    m.me ? tr('Tu entres dans le donjon.') : tr`${m.name} (${tr(m.cls)}${m.guild ? tr(', de ta guilde') : ''}) a rejoint le groupe.`,
    m.me ? 'gold' : m.guild ? 'guild' : 'dim',
    m.guild ? 'guild' : 'sys',
  );
  if (m.me || !g.unposed.has(m.name)) return 0;
  const cast = matePostureCast(g, m);
  if (!cast) {
    g.unposed.delete(m.name);
    return 0;
  }
  m.mana = Math.max(0, m.mana - mateCastPct(g, m, cast.spell, r.raid ? CONFIG.raid.strangerGs : undefined));
  // The posture lands as the cast ends (the next arrival waits for it): a warlock's demon stands then, not before.
  g.after(cast.ms, () => {
    g.unposed.delete(m.name);
    g.touch('party');
  });
  return cast.ms;
}

/** Someone leaves the run; a clean replacement arrives after `delay`. */
export function leaveMember(g: Game, m: Mate, text: string, delay: number, search?: string): void {
  const r = g.run!;
  m.gone = true;
  g.say(`${m.name} ${text}`, 'red');
  if (search) g.say(search, 'faint');
  r.replacements.push({ k: r.mates.indexOf(m), at: r.el + delay, role: m.role });
  g.touch('party');
}

/**
 * The player learns a tag of a teammate (Mate.known) and, for a guild member, on their saved record too (guild.ts
 * knowMember). Says the tag's line (barks.tagFound, dim) unless `say` is false; returns whether it was new to the player.
 */
export function learnTag(g: Game, m: Mate, tag: Trait, say = true): boolean {
  if (!m.traits.includes(tag)) return false;
  const gm = !m.me && (m.guild || m.comp) ? g.member(m.name) : undefined;
  if (gm) knowMember(g, gm, tag, false);
  if (m.known.includes(tag)) return false;
  know(g, m, tag);
  const line = g.content.barks.tagFound[tag];
  if (say && line) g.say(fill(line, { who: m.name }), 'dim');
  return true;
}

/** The saved record of a guild member in the run (null for a stranger and the hero). */
const savedOf = (g: Game, m: Mate) => (!m.me && (m.guild || m.comp) ? g.member(m.name) : undefined);

/**
 * A tryharder or a ragequitter leaves the run on their own: the tag is learned, they say a bark, and they go. In a dungeon a
 * stranger takes the seat (leaveMember); in a raid nobody does, the seat stays empty for the night. A guild member
 * loses loyalty through guild.ts memberLeftRun.
 */
function leaveOwn(g: Game, r: Run, m: Mate, tag: 'tryhard' | 'ragequit', barks: readonly string[]): void {
  learnTag(g, m, tag);
  g.say(tr`[Groupe] ${m.name} : ${r.rng.pick(barks)}`, 'party');
  if (r.raid) {
    m.gone = true;
    g.say(tr`${m.name} a quitté le raid.`, 'red');
    g.touch('party');
  } else leaveMember(g, m, tr('a quitté le groupe.'), D.quitter.replaceMs, tr('Recherche d’un remplaçant…'));
  const gm = savedOf(g, m);
  if (gm) memberLeftRun(g, gm);
}

/** A ragequitter who lost the roll on an item they Needed and wanted leaves the dungeon, at CONFIG.tags.rules.ragequit.leaveOnLostNeed (never in a raid). */
export function ragequit(g: Game, m: Mate): void {
  const r = g.run;
  if (!r || r.raid || r.others.includes(m) || m.gone || m.me || !m.traits.includes('ragequit') || stays(m, false)) return;
  if (!r.rng.chance(leaveChance(g, m, CONFIG.tags.rules.ragequit.leaveOnLostNeed ?? 0))) return;
  leaveOwn(g, r, m, 'ragequit', g.content.barks.ragequitLeaves);
}

/** A step toward `p`; on another floor (a stair) the party is there at once. True once it has arrived. */
function moveTo(r: Run, p: Spot, v: number): boolean {
  if (p.f !== r.f) {
    r.x = p.x;
    r.y = p.y;
    r.f = p.f;
    return true;
  }
  const dx = p.x - r.x;
  const dy = p.y - r.y;
  const d = Math.hypot(dx, dy);
  if (d <= v) {
    r.x = p.x;
    r.y = p.y;
    return true;
  }
  r.x += (dx / d) * v;
  r.y += (dy / d) * v;
  r.dir = [dx / d, dy / d];
  return false;
}

/** « A, B et C ». */
const andList = (names: string[]): string => (names.length > 1 ? tr`${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0]);

/**
 * How many of each kind a pull takes out of a pack node (more creatures than a group fights at once, CONFIG.dungeon.pull):
 * the node's kinds in proportion, `max` in all, the larger kinds first on the remainder.
 */
export function pullCounts(mobs: ReadonlyArray<{ n: number }>, max: number): number[] {
  const total = mobs.reduce((s, m) => s + m.n, 0);
  if (total <= max) return mobs.map((m) => m.n);
  const out = mobs.map((m) => Math.floor((m.n * max) / total));
  let left = max - out.reduce((s, n) => s + n, 0);
  const order = mobs.map((_, i) => i).sort((a, b) => (mobs[b].n * max) / total - out[b] - ((mobs[a].n * max) / total - out[a]) || mobs[b].n - mobs[a].n);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length]]++;
  return out;
}

/** What a fight puts on the field, by name, in pull order: « 2 × Searing Blade Cultist, Earthborer », a boss alone. */
export function fieldName(foes: readonly Unit[]): string {
  const by = new Map<string, number>();
  for (const u of foes) by.set(u.name, (by.get(u.name) ?? 0) + 1);
  return [...by].map(([name, n]) => (n > 1 ? `${n} × ${name}` : name)).join(', ');
}

/** A raid's pack node's monsters still standing, by kind (RouteNode.left; the whole node until its first pull is won). */
const packLeft = (node: RouteNode): Array<{ id: string; n: number }> => (node.def as PackDef).mobs.map((m, k) => ({ id: m.id, n: node.left?.[k] ?? m.n }));

/** A raid's pack node's monsters still standing, in all: the tracker's « 6 restants ». */
export const packCount = (node: RouteNode): number => packLeft(node).reduce((s, m) => s + m.n, 0);

/**
 * The most a dungeon pulls from a pack node at once: `pull.max`, or all that is left of a pack of the game's real pulls
 * (`PackDef.whole`, issue #231), which the group pulls together, whatever it costs (the owner, 2026-11-24: « real packs pulled
 * whole »; a route too hard for its groups is trimmed in the route, not cut at the pull).
 */
export const pullMax = (node: RouteNode): number => (node.t === 'pack' && (node.def as PackDef).whole ? Math.max(1, packCount(node)) : D.pull.max);

/**
 * How many a raid pulls from a pack node at once (CONFIG.raid.pull): the most, up to `max` by its size (what its tanks can
 * share), whose life stays within `life` per seat, at least one: five Lava Annihilators, one Anubisath Defender. After a
 * wipe on it, fewer (`wipeK` of the pull's size and life, a try).
 */
export function raidPullMax(g: Game, node: RouteNode, seats: number, att: number): number {
  const P = CONFIG.raid.pull;
  const left = packLeft(node);
  const k = P.wipeK ** att;
  const budget = P.life * seats * k;
  const top = Math.ceil(((P.max as Record<number, number | undefined>)[seats] ?? P.max[40]) * k);
  for (let cap = top; cap > 1; cap--) {
    const life = pullCounts(left, cap).reduce((s, n, k) => s + n * creatureOf(g.content, left[k].id).hp[1], 0);
    if (life <= budget) return cap;
  }
  return 1;
}

/** The creatures a node's fight puts on the field, from unit `from` on: a boss alone, a pack's pull (a raid's among its monsters still standing). */
function pullFoes(g: Game, node: RouteNode, from: number, max: number, withAdds = true): Unit[] {
  const level = nodeLevel(node);
  if (node.t === 'boss') {
    const b = node.def as BossDef;
    const u = creatureUnit(g.content, creatureOf(g.content, b.id), level, { id: foeId(from), name: node.name ?? b.name });
    // A boss its script pulls at part of its life (Vaelastrasz at 30 %), and one that stays away the first part of the fight (Kel'Thuzad's first phase, Gothik).
    if (b.startHp !== undefined) u.hp = Math.max(1, Math.round((u.stats.hpMax * b.startHp) / 100));
    if (b.awayMs) u.awayMs = b.awayMs;
    u.boss = true;
    return withAdds ? [u, ...bossAddUnits(g, node, from + 1)] : [u];
  }
  const mobs = packLeft(node);
  const counts = pullCounts(mobs, max);
  const out: Unit[] = [];
  mobs.forEach((m, k) => {
    for (let i = 0; i < counts[k]; i++) out.push(creatureUnit(g.content, creatureOf(g.content, m.id), level, { id: foeId(from + out.length) }));
  });
  return out;
}

/** A boss's adds (BossDef.adds: the monsters that fight beside it), each kind n times, from unit `from` on. */
function bossAddUnits(g: Game, node: RouteNode, from: number): Unit[] {
  const out: Unit[] = [];
  for (const m of (node.def as BossDef).adds ?? []) {
    for (let i = 0; i < m.n; i++) out.push(creatureUnit(g.content, creatureOf(g.content, m.id), nodeLevel(node), { id: foeId(from + out.length) }));
  }
  return out;
}

export function startFight(g: Game, node: RouteNode): void {
  const r = g.run!;
  const rng = r.rng;
  const b = g.content.barks;
  const A = active(r);
  const has = (t: Trait) => withTrait(A, t);
  const I = D.incidents;
  const C = CONFIG.loot.cohesion;
  const M = CONFIG.combat.mods;
  const boss = node.t === 'boss';
  // A patient group plays together (« Cohésion »): it hits harder (not a raid's forty).
  const tight = !r.raid && r.patience >= C.at;
  // The pros in the group: better players (mastery.ts masteryOf), found out on their first fight.
  for (const m of A.filter((x) => x.traits.includes('pro'))) {
    if (m.known.includes('pro')) continue;
    know(g, m, 'pro');
    g.say(tr`${m.name} connaît ${r.dungeon.name} par cœur : un ${g.content.traits.pro}.`, 'dim');
  }
  // (The inspection plays at a node's first pull, not at every pull of it.)
  if (!node.left) inspect(g, r, A);
  let inc: Incident | null = null;
  let patrol: number | null = null;
  let who: Mate | null = null;
  const next = r.map.route[r.i + 1];
  // The run's incident budget: a slot on this fight plays on its first try, if what it needs is still there (else a patrol).
  const slot = r.att === 0 ? r.incidents.find((x) => x.at === r.i && !x.played) : undefined;
  if (slot) {
    slot.played = true;
    inc = slot.inc;
    patrol = slot.patrol ?? null;
    const fits = (k: Incident): boolean => {
      if (k === 'leeroy') return node.t === 'pack' && next?.t === 'pack' && !next.cleared && !!has('leeroy');
      if (k === 'gear' || k === 'afk') return !!has(k);
      if (k === 'dc') return A.some((m) => !m.me);
      return patrolsNear(r, r.i).length > 0;
    };
    if (!fits(inc)) {
      // What the slot needed is not there any more: another kind that fits is drawn, else none.
      const kinds = incidentOptions(r, r.i, A).filter(fits);
      inc = kinds.length ? rng.pick(kinds) : null;
    }
    if (inc === 'patrol' && (patrol == null || r.patrolsGone.has(patrol))) patrol = rng.pick(patrolsNear(r, r.i));
    // A slot that plays nothing is not an incident of the run (the balance report counts the slots left).
    if (inc) {
      slot.inc = inc;
      if (inc === 'patrol' && patrol != null) slot.patrol = patrol;
      else delete slot.patrol;
    } else r.incidents.splice(r.incidents.indexOf(slot), 1);
  }
  if (inc === 'leeroy') {
    who = has('leeroy')!;
    know(g, who, 'leeroy');
    g.say(tr`[Groupe] ${who.name} : ${b.leeroyPull}`, 'party');
    g.say(tr`${who.name} a attiré ${next.name} en plus.`, 'gold');
  } else if (inc === 'gear') {
    who = has('gear')!;
    know(g, who, 'gear');
    g.say(fill(b.gearShame, { who: who.name }), 'gold');
  } else if (inc === 'afk') {
    who = has('afk')!;
    know(g, who, 'afk');
    g.say(tr`[Groupe] ${who.name} : ${b.afk}`, 'party');
  } else if (inc === 'dc') {
    who = rng.pick(A.filter((m) => !m.me));
    // A laggy one is picked first (the draw above is made all the same, so the stream holds).
    const laggy = A.find((m) => !m.me && m.traits.includes('laggy'));
    if (laggy) {
      who = laggy;
      learnTag(g, laggy, 'laggy');
    }
    if (who.traits.includes('steady')) {
      // A steady one never drops: the incident doesn't happen, and the group learns who they can count on.
      know(g, who, 'steady');
      g.say(tr`La connexion de ${who.name} vacille… mais tient bon : ${g.content.traits.steady}.`, 'dim');
      inc = null;
      who = null;
    } else g.say(tr`${who.name} s’est déconnecté.`, 'gold');
  }
  // The group drinks and bandages between two pulls: life and mana come back to CONFIG.dungeon.restTo at least.
  const others = othersOf(r).filter((m) => !m.gone);
  for (const m of [...A, ...others, ...petsOf(g)]) {
    m.hp = Math.max(m.hp, D.restTo);
    m.mana = Math.max(m.mana, D.restTo);
  }
  const me = A.find((m) => m.me);
  // A raid boss whose damage is mostly of one school: the members wear the resistance pieces they own for it (sim/resist-gear.ts).
  const school = r.raid && node.t === 'boss' ? resistSchoolOf((encounterAt(r, node)?.nodes ?? [node]).map((n) => (n.def as BossDef).id)) : null;
  // An encounter that seats more tanks than the raid has (the Four Horsemen's 8) takes them from the damage seats (raid.ts encounterTanks).
  const asTank = r.raid && boss ? encounterTanks(g, [...A, ...others], encounterAt(r, node)?.def.tanks) : undefined;
  const { party, units } = buildParty(g, inc === 'afk' || inc === 'dc' ? who : null, {
    mates: A, extra: others, ...(asTank?.size ? { asTank } : {}), seat: r.offSpec ? me?.role : undefined, strangerGs: r.raid ? CONFIG.raid.strangerGs : undefined, run: true,
    ...(r.raid && school ? { resist: { raidId: r.raid.def.id, school } } : {}),
  });
  // A raid's (or a ten-player dungeon's) groups of five (raid.ts raidGroups): a party effect reaches the caster's group, a pet and a totem go with their owner (combat/group.ts).
  if (others.length) {
    const at = new Map<Mate, number>();
    raidGroups(r).forEach((list, k) => { for (const m of list) at.set(m, k); });
    for (const u of party) {
      const k = at.get(units.get(u.id) as Mate);
      if (k !== undefined) u.group = k;
    }
  }
  // The run's own mods: the cohesion.
  const all = tight ? M.cohesion.damageDone : 0;
  if (all) for (const u of party) u.base.damageDone.all = (u.base.damageDone.all ?? 0) + all;
  // The under-geared member: his armor and his life are short.
  if (inc === 'gear') {
    const u = party.find((x) => units.get(x.id) === who);
    if (u) {
      u.base.armor *= I.gear.armorK;
      u.base.hpMax = Math.max(1, Math.round(u.base.hpMax * I.gear.hpK));
      u.hp = Math.min(u.hp, u.base.hpMax);
    }
  }
  // A pack that is not one of the game's real pulls: the tank pulls what the group can hold (CONFIG.dungeon.pull.cost), fewer of its
  // monsters while the estimate prices the fight over it. A real pack (`whole`) comes whole. A raid pulls by its own measure, the
  // seats' (CONFIG.raid.pull): its tanks share the pull and its healers carry them.
  let cap = r.raid ? (node.t === 'pack' ? raidPullMax(g, node, r.raid.size, r.att) : 1) : pullMax(node);
  if (node.t === 'pack' && !r.raid && !(node.def as PackDef).whole) {
    const tankId = (party.find((u) => units.get(u.id)?.role === 'tank') ?? party[0]).id;
    while (cap > 1 && fightCost(party, pullFoes(g, node, 0, cap), tankId) > D.pull.cost) cap--;
  }
  // A raid encounter fought together: its bosses not yet down come with the first (CONFIG.raid.encounters).
  const enc = encounterAt(r, node);
  // (An encounter's bosses come first, then every boss's adds: the engine's script finds its bosses at the head of the list.)
  const encBosses = enc ? enc.nodes.map((nd, k) => pullFoes(g, nd, k, 1, false)[0]) : [];
  const encAdds: Unit[] = [];
  if (enc) for (const nd of enc.nodes) encAdds.push(...bossAddUnits(g, nd, encBosses.length + encAdds.length));
  const foes = enc ? [...encBosses, ...encAdds] : pullFoes(g, node, 0, cap);
  // A raid brings Classic's raid utility, assigned one per raid (sim/raid-roles.ts): its curses, blessings, Fear Ward and Tremor Totem.
  if (r.raid) raidUtility(g.content, party, units, foes);
  const pulled = foes.length;
  const taken = node.t === 'pack' ? pullCounts(packLeft(node), cap) : null;
  // A leeroy pulls the next pack with this one, at once.
  const nextCap = inc !== 'leeroy' ? 0 : r.raid ? raidPullMax(g, next, r.raid.size, 0) : pullMax(next);
  if (inc === 'leeroy') foes.push(...pullFoes(g, next, foes.length, nextCap));
  const takenNext = inc === 'leeroy' && next.t === 'pack' ? pullCounts(packLeft(next), nextCap) : null;
  const counts = taken;
  const countsNext = takenNext;
  const prepared = preparedMembers(g, r, party, units, school);
  const f: RunFight = {
    node, t: 0, inc, who, units, foeIds: foes.map((u) => u.id), pulled, taken, takenNext, counts, countsNext, boss, seq: 0, folded: false, after: 0,
    patrolAt: inc === 'patrol' ? I.patrol.afterMs : null,
    patrol: inc === 'patrol' ? patrol : null, patrolIn: [],
    ...(enc ? { encounter: { def: enc.def, nodes: enc.nodes, byUnit: new Map(enc.nodes.map((nd, k) => [foes[k].id, nd])), fell: [] } } : {}),
    combat: newFight({
      content: g.content,
      rng: rng.fork(),
      // A raid's week keys a boss's `pick` groups (Chromaggus's breaths): the same two all week, as Classic's lockout keeps them.
      ...(r.raid ? { pickKey: r.raid.weekId } : {}),
      ...(enc ? { encounter: { script: enc.def.script, bosses: foes.slice(0, enc.nodes.length).map((u) => u.id) } } : {}),
      party,
      foes,
      // A raid's tanks share the pull, a monster each and round again (Classic's main tanks), the first one the focus's; so do a ten-player dungeon's.
      // (A five-man group's tank holds nothing apart but opens just as well: the first blow's threat is on it, the foes it pulls turn on it.)
      tanks: { units: party.filter((u) => u.role === 'tank' && u.kind !== 'pet' && !u.idle), hold: others.length > 0 },
      log: g.combat.logOn,
      logMax: CONFIG.combat.logMax,
      potion: potionPocket(g),
      manaPotion: potionPocket(g, 'mana'),
      ...(r.raid ? { memberMana: raidMana(g.content, prepared.healing) } : {}),
      stones: stonePockets(g),
      buffs: [...(buffsFor(g, HERO_ID) ?? []), ...prepared.buffs],
      onBlow: blowHook(g, (c) => (r.repairs += c)),
      // A creature's summon joins the fight (a Frost Spectre, a Shardling): its id and name are registered like a patrol's.
      onAdd: (u) => {
        const rf = r.fight;
        if (!rf) return;
        rf.foeIds.push(u.id);
        g.combat.names.set(u.id, u.name);
      },
      // A fleer that got away comes back with n of its kind: they join like a patrol's (nothing is taken from the route's later packs).
      onReinforce: (fleer, n) => {
        const rf = r.fight;
        if (rf) joinReinforcements(g, rf, fleer, n);
      },
      // The order an encounter's bosses fall in (its loot rule `last`).
      onKill: (u) => {
        const e = r.fight?.encounter;
        if (e?.byUnit.has(u.id)) e.fell.push(u.id);
      },
      onFall: (u) => {
        stoneGone(g, u);
        const m = units.get(u.id);
        if (m) fall(g, m);
      },
      ...rezOptions(g, units),
    }),
  };
  // A raid doesn't pull a boss until everyone has drunk, buffs on (CONFIG.raid.bossRestTo; the buffs just raised the pools the rest above filled).
  // A try after a wipe comes from the rest (startRest): just as full, a dungeon's too.
  if ((r.raid && boss) || r.att > 0) {
    const to = r.raid && boss ? CONFIG.raid.bossRestTo / 100 : 1;
    for (const u of f.combat.party) {
      if (!u.alive) continue;
      u.hp = Math.max(u.hp, u.stats.hpMax * to);
      u.mana = Math.max(u.mana, u.stats.manaMax * to);
    }
  }
  r.fight = f;
  g.deathRecap = null;
  r.mends = [];
  // The names the combat log's ids stand for (the hero is « Toi »).
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, ...foes, ...f.combat.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  r.mode = 'fight';
  r.t = 0;
  g.say(tr`Combat : ${fieldName(foes)}${r.att ? tr(' (nouvel essai)') : ''}`, 'faint');
  g.emit({ type: 'fight' });
  g.touch('tracker', 'party');
}

/**
 * A member falls mid-fight (the engine's `onFall`): the line; the wipe is the engine's `over`. The hero's death costs the
 * gear its 10 % here (CONFIG.wear.death), once per death, whether the group goes on to win the fight or to wipe.
 */
function fall(g: Game, m: Mate): void {
  m.hp = 0;
  g.touch('party');
  if (m.pet) g.say(isHeroPet(g, m) ? tr('Ton familier est mort.') : tr`Le familier ${ofOwner(m.owner!)} est mort.`, 'red');
  else if (m.me) {
    g.say(tr('Tu es mort.'), 'red');
    const cost = deathWear(g);
    g.run!.repairs += cost;
    const f = g.run!.fight;
    // (Twice in a fight, with a battle rez between: each death has its price.)
    if (f) f.heroDeath = (f.heroDeath ?? 0) + cost;
  }
  else g.say(tr`${m.name} est ${m.gender === 'f' ? tr('morte') : tr('mort')}.`, 'red');
}

/** The patrol joins the fight: its own creatures (each kind n times, at its level), named in the chat; it is gone for the rest of the run. */
function joinPatrol(g: Game, f: RunFight): void {
  const r = g.run!;
  f.patrolAt = null;
  const def = patrolOf(r, f);
  if (!def || f.patrol == null) return;
  r.patrolsGone.add(f.patrol);
  const units: Unit[] = [];
  for (const m of def.mobs) {
    for (let k = 0; k < m.n; k++) {
      const u = creatureUnit(g.content, creatureOf(g.content, m.id), def.level, { id: foeId(f.foeIds.length) });
      f.combat.addFoe(u);
      f.foeIds.push(u.id);
      f.patrolIn.push(u.id);
      g.combat.names.set(u.id, u.name);
      units.push(u);
    }
  }
  g.say(tr`Une patrouille rejoint le combat : ${fieldName(units)} !`, 'gold');
}

/** A fleer's reinforcements join the fight: n creatures of its kind, at its level, counted in the fight's foeIds like a patrol's. */
function joinReinforcements(g: Game, f: RunFight, fleer: Unit, n: number): void {
  const c = fleer.creature;
  if (!c) return;
  for (let k = 0; k < n; k++) {
    const u = creatureUnit(g.content, creatureOf(g.content, c.id), fleer.level, { id: foeId(f.foeIds.length) });
    f.combat.addFoe(u);
    f.foeIds.push(u.id);
    g.combat.names.set(u.id, u.name);
  }
  g.say(tr`${fleer.name} revient avec du renfort (${n}).`, 'faint');
}

/** Adds a fight's meters to the run's, by member (a pet's goes to its owner's, whose active time is the only one counted). */
function foldMeters(r: Run, f: RunFight): void {
  if (f.folded) return;
  f.folded = true;
  r.fights++;
  r.fightMs += f.combat.now;
  for (const [id, u] of f.combat.units) {
    if (u.side !== 'party') continue;
    const m = f.units.get(u.owner ?? id);
    if (!m) continue;
    const to = r.meters.get(m.name) ?? newMeter();
    r.meters.set(m.name, to);
    addMeter(to, u.meter, !u.owner);
  }
}

function addMeter(to: Meter, m: Meter, active: boolean): void {
  to.dealt += m.dealt;
  to.healed += m.healed;
  to.overheal += m.overheal;
  to.taken += m.taken;
  to.absorbed += m.absorbed;
  if (active) to.activeMs += m.activeMs;
}

/** The run's meters now: what the fights played added up, and the one under way as far as it has gone (the DPS meter's rows). */
export function runMeters(r: Run): Map<string, Meter> {
  const out = new Map<string, Meter>();
  for (const [name, m] of r.meters) addMeter(out.set(name, newMeter()).get(name)!, m, true);
  const f = r.fight;
  if (f && !f.folded) {
    for (const [id, u] of f.combat.units) {
      if (u.side !== 'party') continue;
      const m = f.units.get(u.owner ?? id);
      if (!m) continue;
      const to = out.get(m.name) ?? newMeter();
      out.set(m.name, to);
      addMeter(to, u.meter, !u.owner);
    }
  }
  return out;
}

/** The fight is over (won or lost): its meters join the run's, they are the last fight's, and nobody keeps its rage. */
function closeFight(g: Game, f: RunFight): void {
  foldMeters(g.run!, f);
  g.combat.fightMeters = new Map([...f.combat.units].map(([id, u]) => [id, u.meter]));
  keepRecap(g, f.combat, HERO_ID);
  clearPower(f.units);
}

/** The strangers still in the group (a guild member never blames the hero). */
const strangersOf = (A: readonly Mate[]): Mate[] => A.filter((m) => !m.me && !m.guild);

/** The hero's spec name and the seat's noun, for the off-spec barks (« Ombre », « soigneur »). */
function offSpecVars(g: Game, r: Run): { spec: string; role: string } {
  const me = r.mates.find((m) => m.me);
  return { spec: g.hero.def.specs[g.hero.role]?.name ?? g.hero.role, role: ROLE_NOUN[me?.role ?? g.hero.role] };
}

/**
 * One stranger's chance to inspect an off-spec hero during a run: `offSpec.inspect.perRun` at level 60 and mastery 50,
 * × the hero's talent points over level 60's (0 before level 10) × `1 + (mastery - 50) * perPoint` clamped to
 * [min, max], at most 1.
 */
export function inspectChance(content: Content, level: number, mastery: number): number {
  const I = CONFIG.offSpec.inspect;
  const top = pointsAt(content, 60);
  const levelK = top > 0 ? pointsAt(content, level) / top : 0;
  const masteryK = Math.min(I.max, Math.max(I.min, 1 + (mastery - 50) * I.perPoint));
  return Math.min(1, I.perRun * levelK * masteryK);
}

/**
 * An off-spec run's inspection, once a run (the owner, 2026-11-23: a roll per pack made it depend on how a route is
 * drawn). At the run's first pull each stranger in turn rolls their own inspectChance (their mastery, the hero's level;
 * no draw when it is 0; the run's own `blame` stream); the first whose roll hits will inspect, at a pack or boss drawn
 * among the route's nodes left. There, at the node's first pull, they (or another stranger, if they left) inspect the
 * hero, say so and blame them: patience drops, and the vote and the kick follow under loot.patience.voteBelow.
 */
export function inspect(g: Game, r: Run, A: readonly Mate[]): void {
  if (!r.offSpec || !r.blame || r.inspected || r.att > 0) return;
  const S = strangersOf(A);
  if (r.inspectAt === null) {
    r.inspectAt = -1;
    const blame = r.blame;
    const who = S.find((m) => {
      const p = inspectChance(g.content, g.player.level, mateMastery(g, m));
      return p > 0 && blame.chance(p);
    });
    const left = r.map.route.flatMap((n, k) => (k >= r.i && (n.t === 'pack' || n.t === 'boss') ? [k] : []));
    if (who && left.length) {
      r.inspectAt = blame.pick(left);
      r.inspector = who.name;
    }
  }
  if (r.i !== r.inspectAt || !S.length) return;
  const who = S.find((m) => m.name === r.inspector) ?? r.blame.pick(S);
  r.inspected = true;
  const line = fill(r.blame.pick(g.content.barks.offSpec), offSpecVars(g, r));
  g.say(tr`${who.name} t’inspecte.`, 'dim');
  changePatience(g, CONFIG.offSpec.patience, tr`${who.name} : ${line}`, tr('mauvais rôle'));
}

/** A wipe off-spec: a stranger blames the hero for the seat they took, at CONFIG.offSpec.wipePatience. */
function blameWipe(g: Game, r: Run): void {
  const S = r.offSpec && r.blame ? strangersOf(active(r)) : [];
  if (!r.blame || !S.length) return;
  const who = r.blame.pick(S);
  const line = fill(r.blame.pick(g.content.barks.offSpecWipe), offSpecVars(g, r));
  changePatience(g, CONFIG.offSpec.wipePatience, tr`${who.name} : ${line}`, tr('mauvais rôle'));
}

/** Where the group's bonus's procedural item comes from (primeItem): the top of the dungeon's band, named after it. */
const primeSource = (dj: DungeonDef): ItemSource => ({ minLevel: dj.maxLevel, maxLevel: dj.maxLevel, itemSuffixes: [dj.name] });

/** A pack's or a boss's level: its def's (every fight node of a stored map has one). */
export const nodeLevel = (n: RouteNode): number => (n.def as PackDef | BossDef).level;

/**
 * What a monster or a boss drops from its own loot table, one roll, as items (the run's stream); the run remembers them. The rows'
 * conditions and a Unique item's count are the hero's (loot-conditions.ts heroLooter; the group's items go round robin, a copy the hero
 * can't hold goes to nobody: the partners model no inventory, docs/sim/zone-loot.md); `round` is the fight's, so its copies count together.
 */
function tableDrops(g: Game, table: string, round: LootRound): Array<{ it: Item; count: number }> {
  const out: Array<{ it: Item; count: number }> = [];
  for (const d of rollLoot(g.run!.rng, g.content, table, heroLooter(g, round))) {
    const it = instantiate(g.content, d.id, g.run!.rng);
    if (it) {
      out.push({ it, count: d.count });
      g.run!.dropped.add(d.id);
      if (g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
    }
  }
  return out;
}

/**
 * A drop nobody rolls for, round robin: a random member of the group (of the raid, in a raid) picks it up. The hero's
 * vendor trash (grays, and what has no slot) waits in the bag for the innkeeper; the rest is won. With `mine` (a fight's
 * win), the hero's share waits in the loot window instead (sim/loot-window.ts), the gear as `won`. With `others`, the
 * others' pick-ups are collected by member for the caller to say in one line each (a pack of 20 monsters would flood
 * the chat), not said one by one.
 */
export function pickUp(g: Game, it: Item, count = 1, mine?: LootDrop[], others?: Map<string, Array<{ it: Item; n: number }>>): void {
  const r = g.run!;
  const w = r.rng.pick(raidMates(r));
  const trash = it.quality === 'gray' || !it.slot;
  if (w.me && mine) mine.push(trash ? { it, count } : { it, count: 1, won: true });
  else if (w.me) {
    if (trash) {
      if (!bagPut(g, it, count)) g.say(msg`Tu ramasses ${it}${count > 1 ? ` ×${count}` : ''}.`, 'dim', 'loot');
    } else {
      addBag(g, it);
      r.won.push(it);
      addLoot(g, it, ME, tr('Ramassé'));
      g.say(msg`Tu reçois ${it}`, 'dim', 'loot');
    }
  } else {
    if (others) {
      const list = others.get(w.name) ?? [];
      others.set(w.name, list);
      const same = list.find((x) => x.it.id === it.id);
      if (same) same.n += count;
      else list.push({ it, n: count });
    } else g.say(msg`${w.name} reçoit ${it}${count > 1 ? ` ×${count}` : ''}`, 'faint', 'loot');
    if (!trash) {
      addLoot(g, it, w.name, tr('Ramassé'));
      mateGot(g, w, it);
    }
  }
}

/**
 * The fight is won with someone down, the pets revived. With a living member who knows a rez line, the bodies lie until the
 * break's casts raise them (rest-heals.ts); with none, they come back from the entrance at CONFIG.dungeon.rezAt percent.
 */
function standUp(g: Game, f: RunFight): void {
  const down = [...f.units.values()].filter((m) => !m.pet && m.hp <= 0);
  revivePet(g);
  if (!down.length) return;
  if (raidMates(g.run!).some((m) => raiserSpell(g, m))) return;
  const you = down.some((m) => m.me);
  const others = down.filter((m) => !m.me).map((m) => m.name);
  if (g.run!.raid || g.run!.others.length) g.say(tr`${down.length} du ${g.run!.raid ? tr('raid') : tr('groupe')} se relèvent.`, 'faint');
  else if (you) g.say(others.length ? tr`Tu reviens de l’entrée, avec ${andList(others)}.` : tr('Tu reviens de l’entrée.'), 'faint');
  else g.say(tr`${andList(others)} revien${others.length > 1 ? 'nent' : 't'} de l’entrée.`, 'faint');
  for (const m of down) m.hp = D.rezAt;
  g.touch('party');
}

/** A raid's pull won: its monsters are off the node's, which is cleared with the last of them. */
function takeOff(n: RouteNode, taken: readonly number[]): void {
  n.left = packLeft(n).map((m, k) => m.n - taken[k]);
  if (packCount(n) <= 0) n.cleared = true;
}

/**
 * Off a pack or a boss: the group takes a break if anyone is short of life or mana (the hero eats from their bag), then goes
 * on: the next pull of the node after a breath (CONFIG.dungeon.pull.gapMs, a raid's CONFIG.raid.pull.gapMs), else the way.
 */
function moveOn(g: Game): void {
  if (needsBreak(g)) startRest(g, true);
  else advance(g.run!);
}

/** The route goes on: another pull of a pack node still standing (after a breath), else the next node. */
function advance(r: Run): void {
  const n = r.map.route[r.i];
  if (n?.t === 'pack' && !n.cleared) {
    r.mode = 'wait';
    r.t = 0;
    r.waitDur = r.raid ? CONFIG.raid.pull.gapMs : D.pull.gapMs;
  } else r.mode = 'move';
}

/** Anyone of the group, or a pet, is under CONFIG.dungeon.restTo in life or mana: the group sits down before the next pull. */
function needsBreak(g: Game): boolean {
  const to = D.restTo;
  return raidMates(g.run!).some((m) => !m.gone && (m.hp < to || m.mana < to)) || petsOf(g).some((p) => p.hp > 0 && (p.hp < to || p.mana < to));
}

/** The creatures a node's fight brought down, by world id: a pack's kinds (a raid's pull: its `taken` counts), or a boss. */
function fallen(n: RouteNode, taken?: readonly number[] | null): Array<{ id: string; n: number }> {
  if (n.t !== 'pack') return [{ id: (n.def as BossDef).id, n: 1 }, ...((n.def as BossDef).adds ?? []).map((m) => ({ id: m.id, n: m.n }))];
  return (n.def as PackDef).mobs.map((m, k) => ({ id: m.id, n: taken ? taken[k] : m.n }));
}

/** The skinning tables of what fell at a node (a pack's kinds with their counts, a raid pull's `taken`; a boss), with how many corpses each has. */
function skinsOf(n: RouteNode, taken?: readonly number[] | null): Array<{ skin: string; n: number }> {
  if (n.t !== 'pack') {
    const skin = (n.def as BossDef).skin;
    return [...(skin ? [{ skin, n: 1 }] : []), ...((n.def as BossDef).adds ?? []).flatMap((m) => (m.skin ? [{ skin: m.skin, n: m.n }] : []))];
  }
  return (n.def as PackDef).mobs.flatMap((m, k) => (m.skin ? [{ skin: m.skin, n: taken ? taken[k] : m.n }] : []));
}

/**
 * A hero with Skinning skins the corpses of a fight won whose creatures have a skinning table (Core Leather, the Scale of Onyxia): the road's
 * rule, one roll of the table a corpse on `rng.gather`, a point of skill at the road's chances (gatherSkillUp), the pieces into the hero's loot window
 * (so a full bag leaves them behind, as for any pick-up), one chat line a fight. A skill under what the creatures' level asks (professions.ts
 * skinReq: level × 5 from 20) skins nothing and the hero is told; a hero without Skinning draws nothing at all.
 */
function skinCorpses(g: Game, list: readonly { skin: string; n: number }[], level: number, mine: LootDrop[], round: LootRound): void {
  const skill = g.player.professions.skinning;
  if (!skill || !list.length) return;
  const req = skinReq(level);
  if (skill.skill < req) {
    g.say(tr`Il te faudrait ${profName(g.content, 'skinning')} (${req}) pour dépecer ces créatures.`, 'faint');
    return;
  }
  const got = new Map<string, LootDrop>();
  let corpses = 0;
  for (const e of list) {
    for (let k = 0; k < e.n; k++) {
      corpses++;
      for (const d of rollLoot(g.rng.gather, g.content, e.skin, heroLooter(g, round))) {
        const it = instantiate(g.content, d.id, g.rng.gather);
        if (!it) continue;
        if (g.content.items[d.id]?.unique) noteDrop(round, d.id, d.count);
        const same = got.get(d.id);
        if (same) same.count += d.count;
        else got.set(d.id, { it, count: d.count });
      }
      gatherSkillUp(g, 'skinning', req);
    }
  }
  if (!corpses) return;
  g.say(tr`Tu dépèces ${corpses} corps.`, 'dim');
  mine.push(...got.values());
}

/** What a joined patrol brings down with the fight: its kinds (id, loot, skin, n) at its level; empty when it has not joined (a fight won before `afterMs`). */
export function patrolDowns(r: Run, f: RunFight): { level: number; mobs: Array<{ id: string; loot: string; skin?: string; n: number }> } {
  const def = f.patrolIn.length ? patrolOf(r, f) : undefined;
  return { level: def?.level ?? 0, mobs: def ? def.mobs.map((m) => ({ id: m.id, loot: m.loot, skin: m.skin, n: m.n })) : [] };
}

function win(g: Game): void {
  const r = g.run!;
  const f = r.fight!;
  const n = f.node;
  const p = g.player;
  if (f.taken) takeOff(n, f.taken);
  else n.cleared = true;
  // An encounter fought together: every one of its nodes is down with the fight.
  for (const nd of f.encounter?.nodes ?? []) nd.cleared = true;
  r.att = 0;
  closeFight(g, f);
  standUp(g, f);
  if (f.inc === 'leeroy') {
    if (f.takenNext) takeOff(r.map.route[r.i + 1], f.takenNext);
    else r.map.route[r.i + 1].cleared = true;
    g.say(tr`[Groupe] ${f.who!.name} : ${g.content.barks.leeroyWin}`, 'party');
  }
  // Each creature that fell gives its own XP, CMaNGOS's XP::Gain (its level's BaseGain × 2.5 for an elite in an instance × its
  // ExperienceMultiplier), the sum split as Classic splits a group's kill: × the group's rate (CONFIG.zone.xpGroupRate), each
  // member's share by level (guild.ts xpSplit / members), halved when the group's highest member sees the node gray (grayTop).
  // The members along earn theirs at their level too; a raid is played at the cap, where there is no XP.
  const level = nodeLevel(n);
  // (A ten-player dungeon's group is the ten, a raid group: Classic splits the kill by level over everyone in range, at CONFIG.zone.xpBigGroup's rate, 0.5 for ten.)
  const group = raidMates(r);
  const top = grayTop(p.level, group, level);
  const half = top ? CONFIG.levels.grayGroup : 1;
  const big = CONFIG.zone.xpBigGroup;
  const rate = group.length > 5 ? Math.max(1 - group.length * big.perMember, big.min) : CONFIG.zone.xpGroupRate[group.length] ?? CONFIG.zone.xpGroupRate[CONFIG.zone.xpGroupRate.length - 1];
  // The XP pays the creatures the group fought (f.counts: a pack's pull, `pull.max` of its creatures); the node is cleared pull after pull,
  // so its XP, loot, skins and reputation (below) all count the creatures fought.
  const downs = [{ node: n, taken: f.counts }, ...(f.inc === 'leeroy' ? [{ node: r.map.route[r.i + 1], taken: f.countsNext }] : [])];
  const patrol = patrolDowns(r, f);
  const killXp = (at: number) => {
    let sum = 0;
    for (const m of patrol.mobs) {
      const def = g.content.creatures[m.id];
      sum += mobXp(at, patrol.level, def ? isEliteRank(def.rank) : true, def?.xpK ?? 1, true) * m.n;
    }
    for (const d of downs) {
      for (const c of fallen(d.node, d.taken)) {
        const def = g.content.creatures[c.id];
        sum += mobXp(at, nodeLevel(d.node), def ? isEliteRank(def.rank) : true, def?.xpK ?? 1, true) * c.n;
      }
    }
    return Math.round(sum * rate * (xpSplit(p.level, group, at) / Math.max(1, group.length)) * half);
  };
  const xp = r.raid ? 0 : killXp(p.level);
  r.xp += xp;
  gainXP(g, xp, xp ? `+${thousands(xp)} XP${top ? tr` (moitié : gris pour ${top.name})` : ''}.` : undefined, 'faint');
  petGainXP(g, xp);
  if (!r.raid) sharedXp(g, group, killXp);
  // The dump's reputation for what fell (creature_onkill_reputation), the hero's alone: the node's creatures, and a leeroy's extra pack.
  killsRep(g, [...(f.encounter ? f.encounter.nodes.flatMap((nd) => fallen(nd)) : fallen(n, f.taken)), ...(f.inc === 'leeroy' ? fallen(r.map.route[r.i + 1], f.takenNext) : []), ...patrol.mobs]);
  g.touch('tracker');
  // A group roll in a dungeon; in a raid, the guild's rule (DKP or the master looter: raid.ts raidItem).
  const share = (it: Item) => (r.raid ? raidItem(g, it) : spawnRoll(g, it));
  // What the hero picks up here waits in the loot window (the run's `loot` mode waits for it).
  const mine: LootDrop[] = [];
  // What the fight has dropped of the Unique items (the hero's count) and the lines said about them.
  const round = lootRound();
  // The others' pick-ups of the fight, said at the end, one line per member.
  const others = new Map<string, Array<{ it: Item; n: number }>>();
  // The hero's skinning of the corpses (nothing at all for a hero without the profession).
  const patrolSkins = patrol.mobs.flatMap((m) => (m.skin ? [{ skin: m.skin, n: m.n }] : []));
  skinCorpses(g, [...skinsOf(n, f.taken), ...(f.inc === 'leeroy' ? skinsOf(r.map.route[r.i + 1], f.takenNext) : [])], level, mine, round);
  if (patrolSkins.length) skinCorpses(g, patrolSkins, patrol.level, mine, round);
  const sayOthers = () => {
    for (const [name, list] of others) g.say([tr`${name} reçoit `, ...listSegs(list), '.'], 'faint', 'loot');
  };
  // The joined patrol's creatures: kills, then one table roll each (the pack rule: a blue or better rolled for, the rest picked up), whichever node fell.
  const patrolRolled: Item[] = [];
  for (const m of patrol.mobs) {
    stat(g, 'kills', m.n);
    stat(g, 'elites', m.n);
    for (let k = 0; k < m.n; k++) {
      for (const d of tableDrops(g, m.loot, round)) {
        if (d.it.slot && qRank(d.it.quality) >= qRank(CONFIG.loot.pack.rollFrom)) patrolRolled.push(d.it);
        else pickUp(g, d.it, d.count, mine, others);
      }
    }
  }
  if (n.t === 'pack') {
    // (A pull counts and drops its own monsters, the node's others with their pulls.)
    const mobs = (n.def as PackDef).mobs.map((m, k) => ({ loot: m.loot, n: f.taken ? f.taken[k] : m.n }));
    for (const m of mobs) {
      stat(g, 'kills', m.n);
      stat(g, 'elites', m.n);
    }
    // One table roll per monster (each kind of the pack, n times): a blue or better is rolled for like a boss's
    // (CONFIG.loot.pack.rollFrom), the rest picked up.
    for (const m of mobs) {
      for (let k = 0; k < m.n; k++) {
        for (const d of tableDrops(g, m.loot, round)) {
          if (d.it.slot && qRank(d.it.quality) >= qRank(CONFIG.loot.pack.rollFrom)) share(d.it);
          else pickUp(g, d.it, d.count, mine, others);
        }
      }
    }
    patrolRolled.forEach(share);
    sayOthers();
    // A pick-up of the hero's: the group waits for the loot window (runStep's `loot` mode; a pack's rolls go on meanwhile).
    if (openLoot(g, n.name ?? tr('Butin'), 'run', 0, mine)) r.mode = 'loot';
    else moveOn(g);
    return;
  }
  const enc = f.encounter;
  const bossNodes = enc?.nodes ?? [n];
  g.say(enc && enc.nodes.length > 1 ? tr`${enc.def.name} : victoire !` : tr`${n.name} est vaincu !`, 'gold');
  r.mode = 'loot';
  stat(g, 'kills', bossNodes.length);
  stat(g, 'elites', bossNodes.length);
  // The boss's count, by instance and boss index (a raid's through raidBossDown, which keeps the lock too). Everyone in the fight
  // learns from it (mastery.ts learnFromBoss), the hero more on a first kill: read before the count moves.
  const bossAt = n.ref ?? r.map.route.filter((x) => x.t === 'boss').indexOf(n);
  learnFromBoss(g, raidMates(r), r.raid ? 'raid' : 'dungeon', { first: !(p.bossKills[r.dungeon.id]?.[bossAt] > 0) }, r.raid?.members);
  seeBossTags(g, r);
  for (const m of r.mates) if (!m.me && !m.gone) r.bossesWith[m.name] = (r.bossesWith[m.name] ?? 0) + 1;
  if (!r.raid) {
    bossDown(g, r.dungeon.id, bossAt, false);
    doorProgress(g, r.dungeon.id, bossAt);
    checkAch(g, 'boss');
  }
  // A raid's boss stays down for the week (and gives its DKP); an encounter's bosses each keep the lock, its DKP and renown are paid once (the owner, 2026-11-16).
  if (r.raid) bossNodes.forEach((nd, k) => raidBossDown(g, nd, k === 0));
  // A boss's table, rolled once (a CMaNGOS boss table holds the boss's whole drop): the group rolls for each item with a
  // slot (grays aside), the rest is picked up.
  // An encounter rolls each boss's table, or only the last to fall's (its `loot` rule: the bug trio's first two are consumed).
  const lastNode = enc && enc.def.loot === 'last' ? enc.byUnit.get(enc.fell[enc.fell.length - 1]) ?? bossNodes[bossNodes.length - 1] : null;
  const items: Item[] = [];
  for (const nd of lastNode ? [lastNode] : bossNodes) {
    for (const d of tableDrops(g, (nd.def as BossDef).loot, round)) {
      if (d.it.slot && d.it.quality !== 'gray') items.push(d.it);
      else pickUp(g, d.it, d.count, mine, others);
    }
  }
  // The boss's adds fell with it: a pack's kills, one table roll each (a blue or better rolled for like the pack's).
  for (const nd of bossNodes) {
    for (const m of (nd.def as BossDef).adds ?? []) {
      stat(g, 'kills', m.n);
      stat(g, 'elites', m.n);
      for (let k = 0; k < m.n; k++) {
        for (const d of tableDrops(g, m.loot, round)) {
          if (d.it.slot && qRank(d.it.quality) >= qRank(CONFIG.loot.pack.rollFrom)) items.push(d.it);
          else pickUp(g, d.it, d.count, mine, others);
        }
      }
    }
  }
  items.push(...patrolRolled);
  sayOthers();
  items.forEach(share);
  openLoot(g, n.name ?? tr('Butin'), 'run', 0, mine);
}

/** The tags of play a boss killed together shows (a `pro` is seen on the first fight, as before). */
const PLAY_TAGS: readonly Trait[] = ['noob', 'tunnel', 'careful', 'boosted', 'reroll', 'caller', 'mentor'];

/**
 * A boss down together: each teammate's play tags are learned, one dim line a teammate naming what was learned; and the guild
 * members who learned from it show how (a tryharder, a slacker, a no-life one: CONFIG.tags.rules growth).
 */
function seeBossTags(g: Game, r: Run): void {
  for (const m of active(r)) {
    if (m.me) continue;
    const lines: string[] = [];
    for (const t of PLAY_TAGS) {
      if (!learnTag(g, m, t, false)) continue;
      const line = g.content.barks.tagFound[t];
      if (line) lines.push(fill(line, { who: m.name }));
    }
    if (lines.length) g.say(lines.join(' '), 'dim');
  }
  seeGrowth(g, r);
}

/** A boss fight taught the guild members in it (mastery.ts learnFromBoss): a tryharder, a slacker, a no-life one show it. */
function seeGrowth(g: Game, r: Run): void {
  for (const m of raidMates(r)) {
    if (m.me || !savedOf(g, m)) continue;
    for (const t of ['tryhard', 'slacker', 'nolife'] as const) learnTag(g, m, t);
  }
}

/** The group's ghost run starts: the hero let go of their body (the button, or the countdown's end). False outside a run's 'dead' beat. */
export function runRelease(g: Game): boolean {
  const r = g.run;
  if (g.mode === 'zone' || !r || r.mode !== 'dead') return false;
  r.ghost = { pts: [r.map.graveyard, r.map.route[0], ...r.map.route.slice(1, r.i + 1)], k: 1 };
  r.x = r.map.graveyard.x;
  r.y = r.map.graveyard.y;
  r.f = r.map.graveyard.f;
  r.mode = 'ghost';
  g.say(tr('Course de fantôme depuis le cimetière…'), 'faint');
  g.touch('hud', 'tracker', 'save');
  return true;
}

function wipe(g: Game): void {
  const r = g.run!;
  const rng = r.rng;
  // A fight the engine did not end in time (maxFightMs) is over now: the hero is out of it (potion.ts inFight reads `over`).
  if (r.fight && !r.fight.combat.over) r.fight.combat.over = 'wipe';
  // The hero standing when the wipe is called (a fight the engine did not end in time) has not died yet: their death is counted here.
  let standing = true;
  if (r.fight) {
    closeFight(g, r.fight);
    for (const m of r.fight.units.values()) {
      if (m.me && m.hp <= 0) standing = false;
      // A fight the engine did not end in time leaves the group on its feet; the wipe is everyone down.
      m.hp = 0;
    }
  }
  petsSet(g, 0);
  r.wipes++;
  stat(g, 'wipes');
  r.att++;
  r.wipeMarks.push({ x: r.x, y: r.y, f: r.f });
  g.say(r.raid ? tr`Le raid a été anéanti${r.fight?.node.t === 'boss' ? tr` (essai ${r.att}/${CONFIG.raid.tries})` : ''}.` : tr('Le groupe a été anéanti.'), 'red');
  const others = active(r).filter((m) => !m.me);
  if (others.length) g.say(tr`[Groupe] ${rng.pick(others).name} : ${rng.pick(g.content.barks.wipe)}`, 'party');
  // The price of a wipe is the hero's death's (CONFIG.wear), paid at the Forge: charged when they fell (fall), or here when the clock
  // ran out on their feet.
  // A wipe on a boss still teaches, half as much.
  if (r.fight?.node.t === 'boss') {
    learnFromBoss(g, raidMates(r), r.raid ? 'raid' : 'dungeon', { wipe: true }, r.raid?.members);
    seeGrowth(g, r);
  }
  blameWipe(g, r);
  toxicWipe(g, r);
  const late = standing ? deathWear(g) : 0;
  r.repairs += late;
  r.wipeRepairs += late + (r.fight?.heroDeath ?? 0);
  r.mode = 'dead';
  r.t = 0;
  g.touch('hud', 'tracker');
  // CONFIG.raid.tries wipes on a raid's boss (CONFIG.dungeon.tries on a pack): the raid stops for the week; a dungeon's group gives up.
  if (r.raid) {
    const node = r.fight?.node;
    if (node?.t === 'boss' && CONFIG.raid.optional.includes((node.def as BossDef).id)) {
      // An optional boss: its wipes never fail the week; after `optionalTries` the raid walks past it, still up.
      if (r.att >= CONFIG.raid.optionalTries) {
        for (const nd of r.fight?.encounter?.nodes ?? [node]) nd.cleared = true;
        r.att = 0;
        g.say(tr`Le raid laisse ${node.name ?? tr('ce boss')} de côté et poursuit sa route.`, 'orange');
      }
    } else if (r.att >= (node?.t === 'boss' ? CONFIG.raid.tries : D.tries)) raidStop(g);
  } else {
    const node = r.fight?.node;
    if (node?.t === 'boss' && D.optional.includes((node.def as BossDef).id)) {
      // A dungeon's optional boss (a quest's summon): after `optionalTries` wipes the group walks past it, still up, and never gives up on it.
      if (r.att >= D.optionalTries) {
        node.cleared = true;
        r.att = 0;
        g.say(tr`Le groupe laisse ${node.name ?? tr('ce boss')} de côté et poursuit sa route.`, 'orange');
      }
    } else if (r.att >= D.tries) giveUp(g);
  }
}

/**
 * A toxic one in the run at a wipe looks for someone to blame (after the draws a wipe already makes): they say so, the group's
 * patience drops by CONFIG.tags.rules.toxic.wipePatience (a dungeon's group; a raid has none), and each guild member present
 * but them loses wipeLoyalty.
 */
function toxicWipe(g: Game, r: Run): void {
  const T = CONFIG.tags.rules.toxic;
  const seats = r.raid ? raidMates(r) : active(r);
  for (const t of seats.filter((m) => !m.me && m.traits.includes('toxic'))) {
    learnTag(g, t, 'toxic');
    const line = tr`${t.name} : ${r.rng.pick(g.content.barks.toxicWipe)}`;
    if (r.raid) g.say(tr`[Groupe] ${line}`, 'party');
    else changePatience(g, T.wipePatience ?? 0, line, 'ambiance toxique');
    for (const m of seats) {
      const gm = m !== t && m.guild ? g.member(m.name) : undefined;
      if (gm) gm.loyalty = clamp(gm.loyalty + (T.wipeLoyalty ?? 0), 0, 100);
    }
    g.touch('guild');
  }
}

/** Who the « nothing left to eat » line names at a break: a healer of the group, or the hero when they are the only one. */
const restNamed = (seats: readonly Mate[]): Mate | undefined => seats.find((m) => m.role === 'heal' && !m.me) ?? seats.find((m) => m.role === 'heal');

/**
 * The hero sits down: they eat and drink from their bag (road.ts eatSupplies), `lead` saying what (« Le groupe se repose »).
 * After a wipe from the rezAt they stand at; at a break between two pulls, from where they stand and only under
 * CONFIG.zone.rest.eatBelow, as on the road.
 */
function heroSits(g: Game, between: boolean, lead: string): void {
  const r = g.run!;
  const p = g.player;
  const seats = raidMates(r);
  const me = seats.find((m) => m.me);
  const drinks = supplyKinds(g).includes('drink');
  const at = { food: between ? me?.hp ?? 100 : D.rezAt, drink: between ? me?.mana ?? 100 : D.rezAt };
  const hungry = !between || at.food < CONFIG.zone.rest.eatBelow;
  const thirsty = drinks && (!between || at.drink < CONFIG.zone.rest.eatBelow);
  const { meal, eaten } = eatSupplies(g, { food: hungry && p.supplies.food > 0, drink: thirsty && p.supplies.drink > 0 }, at);
  r.meal = meal;
  g.say(eaten.length ? [tr`${lead} : `, ...commaSegs(eaten), '.'] : `${lead}.`, 'faint');
  const noFood = hungry && meal.food.left <= 0;
  if (noFood) {
    const healer = restNamed(seats);
    g.say(tr`Plus rien à manger : ${healer ? (healer.me ? tr('tu te soignes') : tr`${healer.name} te soigne`) : tr('tu récupères lentement')}.`, 'orange');
  }
  const noDrink = thirsty && meal.drink.left <= 0;
  if (noDrink) g.say(tr('Plus rien à boire : ta mana revient lentement.'), 'orange');
  // A hero who comes to a dungeon or a raid with nothing to eat or drink when the group needs a break is not prepared enough:
  // their reputation drops, once a run (the owner, issue #29).
  if (between && (noFood || noDrink) && !r.unprepared) {
    r.unprepared = true;
    const loss = D.unprepared.rep;
    p.rep = clamp(p.rep + loss, 0, 100);
    g.say(tr`[Groupe] Tu n’as pas de ${noFood ? tr('nourriture') : tr('boisson')} : le groupe n’aime pas qu’on vienne mal préparé (réputation ${String(loss).replace('-', '−')}).`, 'red');
  }
  if (eaten.length) g.touch('inventory', 'save');
}

/**
 * The break begins. After a wipe (the ghost run over, the group's rez cast) everyone stands at CONFIG.dungeon.rezAt, life and
 * mana. Then the group sits down: the hero from their bag (heroSits), the others from their own stock, the healers healing the
 * hurt before they drink (rest-heals.ts); with no drink only the natural rest gives their mana back. A body still lying after a
 * won fight eats nothing until it is raised (restStep). The hearthstone setting is the road's: a group does not leave its
 * dungeon for a meal.
 */
function startRest(g: Game, between = false): void {
  const r = g.run!;
  const seats = raidMates(r);
  if (!between) {
    for (const m of seats) {
      m.hp = D.rezAt;
      // (A hero without mana has none to wait for.)
      m.mana = m.me && !usesMana(g) ? 100 : D.rezAt;
    }
    for (const pet of petsOf(g)) {
      pet.hp = D.rezAt;
      pet.mana = D.rezAt;
    }
  }
  r.mode = 'rest';
  r.t = 0;
  r.restBetween = between;
  r.restTo = between ? D.restTo : 99.5;
  r.mends = [];
  r.rezDrank = new Set();
  r.risen = 0;
  r.restSeq = g.combat.seq;
  const lead = r.raid ? tr('Le raid se repose') : tr('Le groupe se repose');
  const down = seats.some((m) => m.me && m.hp <= 0);
  if (down) {
    r.meal = noMeal();
    g.say(`${lead}.`, 'faint');
  } else heroSits(g, between, lead);
  // The others sit down by the same rules, from their own stock (everyone after a wipe: they stand at rezAt).
  for (const m of seats) if (!m.me && !m.gone && m.hp > 0) mateEats(g, m, between ? CONFIG.zone.rest.eatBelow : 101);
  g.emit({ type: 'rest' });
  g.touch('party', 'tracker');
  // A break between two pulls is where the hero plays their utilities (#55 point 6), as on the road.
  r.cast = null;
  if (between && !down) queueUtility(g, 0);
}

/**
 * The hero's next utility at this break (uses.ts: Life Tap, Evocation, a conjuring), as a real cast beside the rest: its time (uses.ts holdMs) and
 * its mana, one at a time up to CONFIG.combat.utility.maxPerRest, judged against the break's floor (CONFIG.dungeon.restTo). Partners have none.
 */
function queueUtility(g: Game, chain: number): void {
  const r = g.run!;
  const pick = chain < CONFIG.combat.utility.maxPerRest ? nextUtility(g) : null;
  r.cast = pick ? { pick, t: 0, ms: UTILITIES[pick.kind].holdMs(g, pick.spell), chain } : null;
}

/** The utility's cast ends: its mana is paid (the hero's percent of their pool), it lands, and the next one is looked for. */
function finishUtility(g: Game): void {
  const r = g.run!;
  const c = r.cast!;
  const me = heroMate(g);
  me.mana = Math.max(0, me.mana - castCostPct(g, c.pick.spell));
  UTILITIES[c.pick.kind].apply(g, c.pick.spell);
  g.touch('party', 'hud');
  queueUtility(g, c.chain + 1);
}

/**
 * The rest after a wipe: the hero recovers what they ate at its rate and the natural rest always (the racial speeds
 * both, as on the road: zone.ts), the rez casts and the healers' own heals (rest-heals.ts) come first;
 * the others eat from their own stock (road.ts mateBite), the pets heal (rest.perSecond) as on the road. A body gets nothing until
 * it is raised, and sits down to eat then. Nobody pulls until all are full.
 */
function restStep(g: Game, dt: number): void {
  const r = g.run!;
  const R = CONFIG.zone.rest;
  const s = dt / 1000;
  const perk = restK(g);
  const fast = s * R.perSecond;
  const slow = s * R.natural * perk;
  const seats = raidMates(r);
  // The casts first (rest-heals.ts); a member under one neither eats nor drinks until it lands.
  for (const m of stepMends(g, dt)) {
    r.risen++;
    if (!m.me) mateEats(g, m, CONFIG.zone.rest.eatBelow);
    else {
      heroSits(g, true, tr('Tu t’assois'));
      if (r.restBetween && !r.cast) queueUtility(g, 0);
    }
  }
  if (r.risen && !namesRezzes(g) && !downSeats(g).length) {
    g.say(tr`${r.risen} du ${r.raid ? tr('raid') : tr('groupe')} se relèvent.`, 'faint');
    r.risen = 0;
  }
  const casting = (m: Mate): boolean => r.mends.some((x) => x.by === m);
  const heroCasts = r.mends.some((x) => x.by.me);
  const me = seats.find((m) => m.me);
  const lying = !!me && me.hp <= 0;
  const food = heroCasts || lying ? 0 : mealBite(r.meal, 'food', perk, s);
  const life = food + slow + (lying ? 0 : cannibalizeHp(g, dt, me?.hp ?? 100));
  const mana = (heroCasts || lying ? 0 : mealBite(r.meal, 'drink', perk, s)) + slow;
  for (const m of seats) {
    if (m.hp <= 0) continue;
    const bite = m.me ? { hp: life, mana } : casting(m) ? { hp: 0, mana: 0 } : mateBite(g, m, s);
    m.hp = Math.min(100, m.hp + bite.hp);
    m.mana = Math.min(100, m.mana + bite.mana);
  }
  petHeal(g, life, fast);
  // The hero's utility under way: the rest does not end before it does (the next one is looked for as it lands).
  if (r.cast) {
    r.cast.t += dt;
    if (r.cast.t >= r.cast.ms) finishUtility(g);
  }
  const to = r.restTo;
  if (r.cast || r.mends.length || !seats.every((m) => m.gone || (m.hp >= to && m.mana >= to)) || !petsOf(g).every((p) => p.hp <= 0 || (p.hp >= to && p.mana >= to))) return;
  r.meal = noMeal();
  r.mends = [];
  for (const m of seats) delete m.meal;
  g.touch('tracker');
  // A break between two pulls: the group goes on (the quitters and tryharders decide after a wipe, not here).
  if (r.restBetween) {
    r.restBetween = false;
    r.restTo = 99.5;
    advance(r);
    return;
  }
  // Rested, a quitter of a tank may still leave rather than try again (CONFIG.tags.rules.quitter.leaveOnWipe); else, at most one
  // tryharder of the group, the first whose roll succeeds (leaveOnWipe). A loyal or a casual one stays.
  const tank = active(r).find((m) => m.role === 'tank' && m.traits.includes('quitter') && !stays(m, true));
  if (tank && r.rng.chance(leaveChance(g, tank, CONFIG.tags.rules.quitter.leaveOnWipe ?? 0))) {
    leaveMember(g, tank, tr('a quitté le groupe.'), D.quitter.replaceMs, tr('Recherche d’un tank… (les tanks sont rares)'));
    const gm = savedOf(g, tank);
    if (gm) memberLeftRun(g, gm);
    r.mode = 'wait';
    r.t = 0;
    r.waitDur = D.quitter.waitMs;
    return;
  }
  for (const m of seats) {
    if (m.me || m.gone || !m.traits.includes('tryhard') || stays(m, true)) continue;
    if (!r.rng.chance(leaveChance(g, m, CONFIG.tags.rules.tryhard.leaveOnWipe ?? 0))) continue;
    leaveOwn(g, r, m, 'tryhard', g.content.barks.tryhardLeaves);
    // A dungeon waits for the stranger who takes the seat; a raid goes on without.
    if (!r.raid) {
      r.mode = 'wait';
      r.t = 0;
      r.waitDur = D.quitter.waitMs;
      return;
    }
    break;
  }
  // An optional boss walked past after its wipes is cleared: the group goes on to the next node instead of pulling it again.
  const here = r.map.route[r.i];
  if (here.t === 'boss' && here.cleared) advance(r);
  else startFight(g, here);
}

/**
 * CONFIG.dungeon.tries wipes on the same node: the group gives up (« Le groupe renonce »), the run ends with what it
 * won so far: no chest, no bonus, no deserter, the summary says so.
 */
export function giveUp(g: Game): void {
  const r = g.run!;
  r.gaveUp = true;
  // A hopper of the guild in a run that fails loses loyalty (guild.ts runFailed).
  runFailed(g, active(r));
  if (r.guildStart >= CONFIG.guild.renown.dungeonSeats) changeRenown(g, CONFIG.guild.renown.gaveUp, tr('donjon abandonné'));
  g.say(tr`Le groupe renonce : ${r.fight?.node.name ?? tr('ce combat')} est trop fort pour vous.`, 'red');
  r.mode = 'done';
  r.t = 0;
  g.touch('hud', 'tracker', 'save');
}

/** Where a run met its strangers, for a contact's last meeting (a raid's name, else the dungeon's). */
const meeting = (r: Run): { how: 'dungeon' | 'raid'; where: string } => ({ how: r.raid ? 'raid' : 'dungeon', where: r.raid?.def.name ?? r.dungeon.name });

export function finishRun(g: Game): void {
  const r = g.run!;
  const p = g.player;
  // A loot window still open: the rule takes what is left before the end chest.
  settleLoot(g);
  const gold = Math.round(eliteCoins(r.dungeon.maxLevel) * D.chest * (1 + r.rng.next()));
  p.gold += gold;
  stat(g, 'goldLooted', gold);
  checkAch(g, 'gold');
  r.gold += gold;
  r.chest = gold;
  g.say(tr`Coffre : ${money(gold)}`, 'gold', 'loot');
  if (r.raid) {
    // The raid's last boss's chest: the week is cleared (its lock, the members' loyalty), no bonus, no prime.
    raidClear(g);
    p.rep = clamp(p.rep + D.clearRep, 0, 100);
    r.mode = 'done';
    r.t = 0;
    g.touch('save', 'hud', 'guild', 'tracker');
    return;
  }
  for (const m of r.mates) {
    if (!m.guild || m.gone) continue;
    const gm = g.member(m.name);
    if (gm) {
      gm.loyalty = clamp(gm.loyalty + D.clearLoyalty, 0, 100);
      gm.runs = (gm.runs ?? 0) + 1;
    }
  }
  p.rep = clamp(p.rep + D.clearRep, 0, 100);
  // The group's bonus: a patient group, and no Need of the hero's that cost it patience.
  const P = CONFIG.loot.prime;
  if (r.patience >= P.patience && !r.abuses) grantPrime(g);
  // The guild's renown: a dungeon finished with enough of its own seats.
  const seated = guildSeats(g, raidMates(r));
  if (seated >= CONFIG.guild.renown.dungeonSeats) renownEvent(g, CONFIG.guild.renown.dungeonPer, seated, tr('donjon de guilde'), 'pve');
  // « Recrutement »: the run's patience is settled, the summary is to come.
  policyRecruit(g);
  // Those who stay strangers are kept as contacts (guild.ts addContact), with the bosses killed while they were there.
  for (const m of recruitable(r)) if (r.recruits[m.name] !== 'joined') addContact(g, m, { bosses: r.bossesWith[m.name], met: meeting(r) });
  p.runs++;
  stat(g, 'dungeonsDone');
  r.mode = 'done';
  r.t = 0;
  g.touch('save', 'hud', 'guild', 'tracker');
}

const QUALITY_RANK: readonly Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
const qRank = (q: Quality): number => QUALITY_RANK.indexOf(q);

/**
 * The « Prime du groupe »'s item, for the hero alone: drawn from the pool of every boss of the dungeon (the items with a
 * slot, green or better, their tables can drop, each weighted by its expected drops a kill, so a rare item stays rare),
 * never one the hero wears or carries or that fell in this run (the hero's win included). The items the class can use
 * come first, the rest when there are none. An empty pool gives a procedural item of the dungeon's top level, blue at
 * loot.prime.blue (up to loot.prime.tries draws for one the class can use).
 */
function primeItem(g: Game): Item {
  const r = g.run!;
  const P = CONFIG.loot.prime;
  const have = new Set<string>(r.dropped);
  for (const it of [...Object.values(g.player.equipment), ...g.player.bag]) if (it?.id) have.add(it.id);
  const pool = new Map<string, number>();
  // The bosses on the run's map (a group's drawn one only).
  const onMap = new Set(r.map.route.flatMap((n) => (n.t === 'boss' && n.ref != null ? [n.ref] : [])));
  for (const [i, b] of r.dungeon.bosses.entries()) {
    if (!onMap.has(i)) continue;
    for (const [id, w] of expectedDrops(g.content, b.loot, () => true)) {
      const t = g.content.items[id];
      if (t?.slot && !isCosmetic(t) && qRank(t.quality) >= qRank('green') && !have.has(id)) pool.set(id, (pool.get(id) ?? 0) + w);
    }
  }
  const items = [...pool].flatMap(([id, w]) => {
    const it = w > 0 ? instantiate(g.content, id) : null;
    return it ? [{ it, w }] : [];
  });
  const mine = items.filter((x) => usable(g, x.it));
  const from = mine.length ? mine : items;
  // The pick is among unrolled templates; only the chosen one rolls its suffix.
  if (from.length) {
    const pick = r.rng.weighted(from, (x) => x.w).it;
    return instantiate(g.content, pick.id!, r.rng) ?? pick;
  }
  const q = r.rng.chance(P.blue) ? 'blue' : 'green';
  const spec = g.hero.def.specs[g.player.role];
  let it = makeItem(r.rng, g.content, q, primeSource(r.dungeon), spec);
  for (let k = 1; k < P.tries && !usable(g, it); k++) it = makeItem(r.rng, g.content, q, primeSource(r.dungeon), spec);
  return it;
}

/** « 1 », « 1,25 »: a reputation gain as the chat says it. */
export const repText = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '').replace('.', decimal()));

/** The group's bonus at the end chest (CONFIG.loot.prime): its reputation, and maybe an item for the hero alone. */
function grantPrime(g: Game): void {
  const r = g.run!;
  const P = CONFIG.loot.prime;
  const rep = P.rep;
  const it = r.rng.chance(P.chance) ? primeItem(g) : null;
  g.player.rep = clamp(g.player.rep + rep, 0, 100);
  r.prime = { item: it, rep };
  if (it) {
    addBag(g, it);
    r.won.push(it);
    addLoot(g, it, ME, tr('Prime du groupe'));
    g.say(msg`Le groupe te remercie : ${it} (+${repText(rep)} de réputation).`, 'gold', 'loot');
  } else g.say(tr`Le groupe te remercie : +${repText(rep)} de réputation.`, 'gold');
}

export function runStep(g: Game, dt: number): void {
  const r = g.run!;
  // The armor upgrades that came in during a fight (a roll won while the group moved on) are worn once it is over (player.ts wearWaiting).
  wearWaiting(g);
  dressCommission(g);
  const T = D.timing;
  r.t += dt;
  if (r.fight?.folded) r.fight.after += dt;
  if (r.mode !== 'arrive' && r.mode !== 'done' && r.mode !== 'over') r.el += dt;
  for (const q of r.replacements.slice()) {
    if (r.el < q.at) continue;
    r.replacements.splice(r.replacements.indexOf(q), 1);
    const m = (r.mates[q.k] = newMember(g, r.rng, q.role, true));
    if (!r.raid) m.level = strangerLevel(g, r.rng, r.dungeon);
    g.say(tr`${m.name} (${tr(m.cls)}) a rejoint le groupe.`, 'dim');
    g.touch('party');
  }
  switch (r.mode) {
    case 'arrive':
      if (r.t > r.nextArrival) {
        if (r.arrived < r.mates.length) {
          const cast = arriveMember(g, r.arrived++);
          r.nextArrival = r.t + T.betweenArrivals + cast;
        } else if (r.t > r.nextArrival + T.afterArrivals) {
          r.mode = 'move';
          g.say(tr('Le groupe s’enfonce dans le donjon.'), 'faint');
        }
      }
      break;
    case 'move': {
      const n = r.map.route[r.i + 1];
      if (n && moveTo(r, n, (D.speed.move * dt) / 1000)) {
        r.i++;
        arrivedAtQuartermaster(g);
        // (A pack with no monster — some of the raids' — is walked through.)
        if (n.t === 'pack' && !n.cleared && !(n.def as PackDef).mobs.length) n.cleared = true;
        else if ((n.t === 'pack' || n.t === 'boss') && !n.cleared) startFight(g, n);
        else if (n.t === 'chest') finishRun(g);
      }
      break;
    }
    case 'fight': {
      const f = r.fight!;
      f.t += dt;
      if (f.patrolAt !== null && f.t >= f.patrolAt) joinPatrol(g, f);
      f.combat.advance(f.t);
      f.seq = pullRecords(g.combat, f.combat, f.seq, (t) => g.say(t, 'dim'));
      syncMates(f.units, f.combat);
      if (f.combat.over === 'win') win(g);
      else if (f.combat.over === 'wipe' || f.t >= (r.raid ? CONFIG.raid.maxFightMs : D.maxFightMs)) wipe(g);
      break;
    }
    case 'dead':
      if (r.t >= CONFIG.zone.death.lieMs + CONFIG.zone.death.releaseMs) runRelease(g);
      break;
    case 'ghost': {
      const G = r.ghost!;
      // The ghost runs faster for Wisp Spirit, and on a mount (mount.ts).
      if (moveTo(r, G.pts[G.k], ((D.speed.ghost * dt) / 1000 * ghostSpeedK(g)) * mountK(g))) {
        G.k++;
        if (G.k >= G.pts.length) {
          r.mode = 'rez';
          r.t = 0;
          g.say(tr('Le groupe ressuscite.'), 'faint');
        }
      }
      break;
    }
    case 'rez':
      if (r.t > T.rezMs) startRest(g);
      break;
    case 'rest':
      restStep(g, dt);
      break;
    case 'wait':
      if (r.t > r.waitDur) startFight(g, r.map.route[r.i]);
      break;
    case 'loot':
      // A boss's rolls and the hero's loot window; after a pack, only the window (its rolls go on as the group moves).
      if (!g.loot && (!g.rolls.length || r.fight?.node.t === 'pack')) moveOn(g);
      break;
    case 'done':
      if (r.t > T.summaryMs && !r.summary) {
        r.summary = r.gaveUp ? 'gaveUp' : 'done';
        g.emit({ type: 'summary', kind: r.summary, dungeon: r.dungeon.name, wipes: r.wipes, ...(r.raid ? { raid: true as const } : {}) });
      }
      break;
  }
}

/** "Inviter" in the summary. Returns whether they joined. */
export function recruitMate(g: Game, name: string): boolean | null {
  const r = g.run;
  if (!r || r.summary !== 'done' || r.recruits[name]) return null;
  const m = recruitable(r).find((x) => x.name === name);
  if (!m || !invitable(g, r, m)) return null;
  // A full roster (the first tier's size before the charter): refused, with the reason.
  const full = recruitBlock(g);
  if (full) {
    g.say(full, 'red', 'guild');
    return null;
  }
  return invite(g, r, m);
}

/**
 * The invitation (« Inviter », or the recruit policy): they say yes at the recruit chance (the hero's reputation, the
 * run's patience; CONFIG.guild.recruit) drawn on the run's stream, and join (guild.ts joinGuild), else decline; the
 * summary keeps the answer (`recruits`).
 */
function invite(g: Game, r: Run, m: Mate): boolean {
  const C = CONFIG.guild.recruit;
  // The guild's renown does not admit them: no draw, a refusal, and they stay a contact.
  const why = renownRefusal(g, m);
  if (why) {
    r.recruits[m.name] = 'renown';
    g.say(tr`${m.name} décline : ${why}.`, 'red');
    // No `met`: the run's end counts the meeting (finishRun), a refusal only says why.
    addContact(g, m, { why: 'renown' });
    return false;
  }
  // A hopper says yes more easily (CONFIG.tags.rules.hopper.joinK).
  const ch = clamp(joinK(m) * clamp((g.player.rep - C.repPivot) / C.repDiv + (r.patience - C.dungeon.pivot) / C.dungeon.div, C.min, C.max), C.min, C.max);
  if (r.rng.chance(ch)) {
    joinGuild(g, m, false);
    r.recruits[m.name] = 'joined';
    return true;
  }
  r.recruits[m.name] = 'declined';
  g.say(tr`${m.name} a décliné ta demande.`, 'red');
  addContact(g, m, { why: 'declined' });
  return false;
}

/**
 * « Recrutement » (settings.recruitPolicy) at a dungeon's end chest: the policy clicks « Inviter » for the player, in the
 * group's order, on each teammate it wants (guild.ts policyRecruits) among those the summary could ask (invitable),
 * until the roster is full (quietly: the summary says it). `manual` asks nobody; a raid recruits
 * nobody by policy. The summary then shows each one asked as joined or declined.
 */
function policyRecruit(g: Game): void {
  const r = g.run!;
  const pol = g.settings.recruitPolicy;
  if (pol === 'manual' || r.raid) return;
  for (const m of recruitable(r)) {
    if (!invitable(g, r, m) || !policyRecruits(pol, m)) continue;
    // Not admitted by the renown: skipped without a line, kept as a contact.
    if (renownRefusal(g, m)) {
      addContact(g, m, { why: 'renown' });
      continue;
    }
    if (recruitBlock(g)) break;
    invite(g, r, m);
  }
}

/** Leaves the summary: the disloyal (members under leaveBelowLoyalty) quit, the hero is back in the zone. */
export function backToZone(g: Game): void {
  const r = g.run;
  if (!r) return;
  noteRaidNight(g);
  // A loot window still open (a kick, a summary before it closed): the rule settles it while the run's won items count.
  settleLoot(g);
  // A natural moment to leave, like a presence toggle (guild.ts): after a run.
  for (const gm of [...g.members]) if (disloyal(gm)) quitGuild(g, gm);
  const inRun = new Set(r.mates.map((m) => m.name));
  g.run = null;
  g.rolls = [];
  g.mode = 'zone';
  zoneReset(g);
  // The members of the run who go back to the zone with the hero (the companion) keep the posture they took; the strangers' names are dropped,
  // and a companion who was not in the run (busy, seated elsewhere) joins the group anew: they cast theirs (pet.ts queueMateCast).
  for (const name of [...g.unposed]) if (!g.group.some((m) => m.name === name)) g.unposed.delete(name);
  for (const m of g.group) if (!m.me && !inRun.has(m.name)) g.unposed.add(m.name);
  g.emit({ type: 'backToZone' });
  const c = g.companion();
  const zone = g.zoneDef().name;
  g.say(c ? tr`De retour en zone (${zone}) avec ${c.name}.` : tr`De retour en zone (${zone}).`, 'faint');
  g.touch('hud', 'tracker', 'guild', 'save', 'pops', 'queue');
}
