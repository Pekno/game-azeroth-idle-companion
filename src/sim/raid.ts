import { pl, tr } from '../i18n/index.ts';
import { foughtBosses } from './draws.ts';
import type { RaidDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import { doorBlock } from './attunement.ts';
import { bossDown, stat } from './stats.ts';
import type { Game } from './game.ts';
import { changeRenown, equipMember, guildSeats, renownEvent, runFailed } from './guild.ts';
import { bestSlot, fitSlots, isCosmetic, worth } from './items.ts';
import { dressed, gsOf, memberGear } from './mate-gear.ts';
import { fullGreenGs } from './levels.ts';
import { changePatience, wanted, type Roll } from './loot.ts';
import type { MapLayout, RouteNode } from './map.ts';
import { classRoles } from './hero.ts';
import { compOf, seatByClass, strangerClasses } from './raid-comp.ts';
import { guildMate, meMate, newMember } from './members.ts';
import { ME, addBag, addLoot, mateGot, mateOwned, mateWants, upGain, usable } from './player.ts';
import { newSeed, Rng } from './rng.ts';
import { active, createRun, pickUp, type Run } from './run.ts';
import { clamp, msg, thousands } from './text.ts';
import type { ClassId, GuildMember, Item, LootRule, Mate, RaidLock, Role } from './types.ts';
import { LOOT_RULES, ROLES } from './types.ts';
import { buildCount, buildVariant, mateTalents, talentIdByName, variantHolding } from './talents.ts';
import { townErrands } from './zone.ts';
import { repairBill } from './forge.ts';
import { noteRaidNight } from './raid-night.ts';
import { settleLoot } from './loot-window.ts';
import { recordRaidFirst } from './rivals.ts';

/*
 * The weekly raid (the endgame's third pillar): the guild's roster is the resource. The readiness seats the online
 * roster by role and gear, strangers in the empty seats; the raid is a run (run.ts) with `run.raid` set: the hero's
 * group of five is the party (run.mates: its frames, its map), the other seats fight beside them as units of the engine
 * (raid.others, drawn behind the group in the arena: render/arena.ts); its
 * bosses stop the raid for the week after CONFIG.raid.tries wipes, its loot goes by the guild's rule
 * (DKP or the hero as master looter), and a weekly lockout (Player.raidLocks) keeps the bosses down until the next
 * week. The week comes from a command (`startRaid { weekId }`): the UI's ISO week, the game time's headless.
 */

const R = CONFIG.raid;
const L = CONFIG.loot;

/** The raid's recommended gear score: CONFIG.raid.gearK × a full green doll at the level cap (a full blue doll). */
export const raidRec = (): number => Math.round(R.gearK * fullGreenGs(CONFIG.levels.max));

/** Seats by role for a raid of that size: CONFIG.raid.roles, else the forty's shares (the DPS take the rest). */
export function raidSeats(size: number): Record<Role, number> {
  const own = (R.roles as Record<number, Record<Role, number> | undefined>)[size];
  if (own) return { ...own };
  const base = R.roles[40];
  const tank = Math.max(1, Math.round((base.tank * size) / 40));
  const heal = Math.max(1, Math.round((base.heal * size) / 40));
  return { tank, heal, dps: Math.max(0, size - tank - heal) };
}

/**
 * The damage seats an encounter seats as tanks (CONFIG.raid.encounters `tanks`: the Four Horsemen's 8): the seats it lacks over the raid's own tanks, taken from the
 * raid's damage seats of a class that can tank (hero.ts classRoles: a warrior, a paladin, a druid), the hero's seat aside (the hero's spec is theirs to play), best
 * gear score first, then the name's order: the better equipped off-tank first, as a raid leader asked its best-geared warriors and paladins. Fewer of them than lacking:
 * the raid fights with the tanks it has.
 */
export function encounterTanks(g: Game, mates: readonly Mate[], want: number | undefined): Set<Mate> {
  const out = new Set<Mate>();
  if (!want) return out;
  const have = mates.filter((m) => m.role === 'tank' && !m.gone && !m.pet).length;
  const pool = mates
    .filter((m) => !m.me && !m.gone && !m.pet && m.role === 'dps' && classRoles(g.content, m.cls).includes('tank'))
    .sort((a, b) => (gsOf(g, b) ?? 0) - (gsOf(g, a) ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const m of pool) if (have + out.size < want) out.add(m);
  return out;
}

/** The headless week: the game time over CONFIG.raid.weekMs (the UI passes an ISO week instead). */
export const gameWeek = (time: number, weekMs: number = R.weekMs): string => String(Math.floor(time / Math.max(1, weekMs)));

/* ---------- readiness ---------- */

/** A seat the guild holds: the hero, or an online member of level 60. */
export interface RaidSeat {
  name: string;
  cls: ClassId;
  role: Role;
  gs: number;
  me?: boolean;
  member?: GuildMember;
}

export interface Readiness {
  size: number;
  /** Seats by role (CONFIG.raid.roles). */
  need: Record<Role, number>;
  /** Seats the guild holds by role (the hero included), and those left to strangers. */
  have: Record<Role, number>;
  missing: Record<Role, number>;
  guild: number;
  strangers: number;
  /** Guild seats it takes to open it (CONFIG.raid.minGuild of the size). */
  min: number;
  /** The guild seats' average gear score (the hero's included), and the raid's recommended one. */
  gs: number;
  rec: number;
  /** How far the raid's average gear (strangers at CONFIG.raid.strangerGs) is over the recommended, 0..CONFIG.raid.overMax. */
  over: number;
  /** 0..1: the share of the seats held by guild members at the recommended gear, each seat weighted by its role. */
  score: number;
  /** The role the hero takes: their spec's. */
  heroRole: Role;
  /** The guild's seats: the hero first, then by role, best gear first. */
  seats: RaidSeat[];
  /** The classes the strangers of the empty seats come in, by role (CONFIG.raid.comp); empty arrays when the size has no template. */
  fill: Record<Role, ClassId[]>;
}

/**
 * The guild's readiness for a raid, from its online roster: members of the raid's level, seated by role, best gear score
 * first (the companion first in theirs); a tank or a healer over the count takes a DPS seat; the hero takes their spec's
 * seat, each role's seats taken under the class template's caps (raid-comp.ts: a class over its max gives way to another guild member, and
 * the seats left go to the members passed over, any class: a guild member is never benched for a stranger). The strangers' classes (`fill`)
 * bring the roster to the template's mins. A member in a dungeon of their own counts: the raid night comes first (createRun takes the seated out of it).
 *
 * The hero always sits in their spec's seat: the choice is automatic here, so a raid is never played off-spec (no
 * CONFIG.offSpec penalty, no blame), and a raid's gear score is the spec's.
 */
export function raidReadiness(g: Game, raid: RaidDef): Readiness {
  const size = raid.size;
  const need = raidSeats(size);
  const rec = raidRec();
  const comp = g.player.companion;
  const pool = g.player.guild.founded ? g.members.filter((m) => m.online && !m.train && m.level >= raid.minLevel) : [];
  const heroRole: Role = g.hero.role;
  const left = { ...need };
  left[heroRole] = Math.max(0, left[heroRole] - 1);
  const seats: RaidSeat[] = [{ name: ME, cls: g.player.cls, role: heroRole, gs: g.gearScore(), me: true }];
  const order = (a: GuildMember, b: GuildMember) =>
    Number(b.name === comp) - Number(a.name === comp) || b.gs - a.gs || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const counts: Record<Role, Map<ClassId, number>> = { tank: new Map(), heal: new Map(), dps: new Map() };
  counts[heroRole].set(g.player.cls, 1);
  // One role's seats: the companion first whatever their class, then the sorted candidates under the class caps (seatByClass).
  const seatRole = (role: Role, cands: GuildMember[]): GuildMember[] => {
    const lines = compOf(g.content, g.player.race, size, role);
    const sorted = cands.sort(order);
    const c = sorted.find((m) => m.name === comp);
    const first: GuildMember[] = c && left[role] > 0 ? [c] : [];
    if (c && first.length) counts[role].set(c.cls, (counts[role].get(c.cls) ?? 0) + 1);
    const rest = seatByClass(sorted.filter((m) => m !== first[0]), left[role] - first.length, lines, counts[role]);
    const got = [...first, ...rest];
    for (const m of got) seats.push({ name: m.name, cls: m.cls, role, gs: m.gs, member: m });
    left[role] -= got.length;
    return sorted.filter((m) => !got.includes(m));
  };
  const spare: GuildMember[] = [];
  for (const role of ['tank', 'heal'] as const) spare.push(...seatRole(role, pool.filter((x) => x.role === role)));
  seatRole('dps', [...pool.filter((x) => x.role === 'dps'), ...spare]);
  const fill: Record<Role, ClassId[]> = {
    tank: strangerClasses(g.content, g.player.race, size, 'tank', counts.tank, left.tank) ?? [],
    heal: strangerClasses(g.content, g.player.race, size, 'heal', counts.heal, left.heal) ?? [],
    dps: strangerClasses(g.content, g.player.race, size, 'dps', counts.dps, left.dps) ?? [],
  };
  const W = R.roleWeight;
  const total = ROLES.reduce((s, r) => s + need[r] * W[r], 0);
  const score = seats.reduce((s, x) => s + W[x.role] * Math.min(1, x.gs / rec), 0) / Math.max(1, total);
  const strangers = ROLES.reduce((s, r) => s + left[r], 0);
  const sumGs = seats.reduce((s, x) => s + x.gs, 0);
  const all = (sumGs + strangers * R.strangerGs * rec) / Math.max(1, size);
  return {
    size, need, missing: left,
    have: { tank: need.tank - left.tank, heal: need.heal - left.heal, dps: need.dps - left.dps },
    guild: seats.length, strangers, min: Math.ceil(size * R.minGuild),
    gs: Math.round(sumGs / seats.length), rec,
    over: clamp(all / rec - 1, 0, R.overMax),
    score: clamp(score, 0, 1), heroRole, seats, fill,
  };
}

/* ---------- the weekly lockout ---------- */

/** The raid's lock for that week (null: none, or another week's, which is no lock). */
export function lockFor(g: Game, raid: RaidDef, weekId: string): RaidLock | null {
  const l = g.player.raidLocks[raid.id];
  return l && l.weekId === weekId ? l : null;
}

/** This week's attempt is over (its last boss's chest, or a stop on a boss): locked until the next week. */
export function lockedOut(g: Game, raid: RaidDef, weekId: string): boolean {
  const l = lockFor(g, raid, weekId);
  return !!l && (!!l.ended || l.down.length >= foughtBosses(raid));
}

/** This week's lock, made (or reset from another week's) when it is first needed. */
function lockOf(g: Game, raid: RaidDef, weekId: string): RaidLock {
  const p = g.player;
  const l = lockFor(g, raid, weekId);
  if (l) return l;
  return (p.raidLocks[raid.id] = { weekId, down: [] });
}

/**
 * A resumed raid (bosses down this week, the attempt not over: the page closed, the hero voted out): the route is
 * cleared up to the last boss down, packs before it included. Returns its route index (−1: nothing down).
 */
export function resumeAt(map: MapLayout, down: readonly number[]): number {
  let at = -1;
  map.route.forEach((n, i) => {
    if (n.t === 'boss' && n.ref != null && down.includes(n.ref)) at = i;
  });
  for (let i = 0; i <= at; i++) map.route[i].cleared = true;
  return at;
}

/** The raid the guild panel and the finder put first: the first one open (its door too) and not locked out this week, else the first not locked out, else the first. */
export function nextRaid(g: Game, weekId: string): RaidDef | null {
  const all = g.content.raids;
  return all.find((r) => !lockedOut(g, r, weekId) && !doorBlock(g, r.id)) ?? all.find((r) => !lockedOut(g, r, weekId)) ?? all[0] ?? null;
}

/** Why the raid can't be started now (null: it can), in the order the finder says them. */
export function raidBlock(g: Game, raid: RaidDef | undefined, weekId: string): string | null {
  if (!raid) return tr('Ce raid n’existe pas.');
  const p = g.player;
  if (p.level < raid.minLevel) return tr`Il faut être niveau ${raid.minLevel}.`;
  // The door (Naxxramas: the Argent Dawn's standing and the attunement bought at its emissary), said before the guild's own needs.
  const door = doorBlock(g, raid.id);
  if (door) return door;
  if (!p.guild.founded) return tr('Un raid se fait avec sa guilde : fonde-la d’abord, au registre de la ville.');
  const rd = raidReadiness(g, raid);
  if (rd.guild < rd.min) return tr`Il faut au moins ${rd.min} membres de ta guilde en ligne, toi compris (${rd.guild}/${rd.min}).`;
  if (lockedOut(g, raid, weekId)) return tr('Verrouillé jusqu’à la semaine prochaine.');
  if (g.mode === 'dungeon' || g.run) return tr('Tu es déjà dans un donjon.');
  if (g.queue) return tr('Quitte d’abord la file du donjon.');
  return null;
}

/** The kind of block `raidBlock` would say (null: none), the same tests in the same order, for code that needs a reason it can keep. */
export function raidBlockKind(g: Game, raid: RaidDef | undefined, weekId: string): 'level' | 'door' | 'guild' | 'roster' | 'locked' | 'busy' | null {
  if (!raid) return 'door';
  const p = g.player;
  if (p.level < raid.minLevel) return 'level';
  if (doorBlock(g, raid.id)) return 'door';
  if (!p.guild.founded) return 'guild';
  const rd = raidReadiness(g, raid);
  if (rd.guild < rd.min) return 'roster';
  if (lockedOut(g, raid, weekId)) return 'locked';
  if (g.mode === 'dungeon' || g.run || g.queue) return 'busy';
  return null;
}

/* ---------- the raid run ---------- */

/** What a run that is a raid holds (run.raid). */
export interface RaidRun {
  def: RaidDef;
  weekId: string;
  size: number;
  /** The seats outside the hero's group of five: no party frames, drawn behind the group in the arena, each on the meter. */
  others: Mate[];
  /** The guild members in the raid, by name (they stay online, they earn DKP). */
  members: string[];
  strangers: number;
  /** The readiness as the raid opened (the guild panel and the HUD show it). */
  readiness: Readiness;
  rule: LootRule;
  /** This week's bosses down (by index in the raid's bosses), as it opened and then; those it killed. */
  down: number[];
  resumed: number;
  killed: number[];
  /** The epics given out in the raid, and who took them (the hero is ME). */
  epics: Array<{ item: Item; who: string }>;
  /** The DKP the hero earned in it. */
  dkp: number;
  /** Why it ended: the last boss's chest, or CONFIG.raid.tries wipes on a boss (null while it runs, or voted out). */
  ended: 'clear' | 'tries' | null;
  /** The calendar event this raid is the night of (set by the `raidNight` command only). */
  night?: number;
  /** The pieces the roll timer let go. */
  lapsed: number;
  /** The repair bill as the raid opened, copper. */
  billFrom: number;
}

/**
 * The seats outside the hero's group of five: a raid's others, or the others of a dungeon made for ten (Upper Blackrock
 * Spire: Run.others, CONFIG.dungeon.seats); empty for a five. Gone ones included.
 */
export const othersOf = (r: Run): readonly Mate[] => r.raid?.others ?? r.others;

/** Everyone in the run still there: the hero's group, then the other seats (a raid's, or a ten-player dungeon's). */
export const raidMates = (r: Run): Mate[] => [...active(r), ...othersOf(r).filter((m) => !m.gone)];

/**
 * The raid's (or a ten-player dungeon's) groups of five, as its frames show them: the hero's first (run.mates), then the other seats, each group
 * dealt its share of the tanks, the healers and the DPS. Groups for the eye: the engine fights as one party.
 */
export function raidGroups(r: Run): Mate[][] {
  const others = othersOf(r);
  if (!others.length) return [r.mates];
  const size = r.raid?.size ?? 5 + others.length;
  const rows: Mate[][] = Array.from({ length: Math.max(1, Math.ceil(size / 5) - 1) }, () => []);
  const order = ROLES.flatMap((role) => others.filter((m) => m.role === role));
  order.forEach((m, k) => rows[k % rows.length].push(m));
  return [r.mates, ...rows];
}

/**
 * Whether the raid seats a Shadow priest stranger (CONFIG.raid.shadowPriest, issue #247): the raid's size is listed, a damage seat is left to
 * strangers, a build of the class holds the talent, and neither the hero nor a seated guild member in a damage seat already brings it.
 */
export function shadowSeatWanted(g: Game, raid: RaidDef, rd: Readiness): boolean {
  const S = R.shadowPriest;
  if (!S.sizes.includes(raid.size) || rd.missing.dps <= 0) return false;
  const id = talentIdByName(g.content, S.cls, S.talent);
  if (id === null || variantHolding(g.content, S.cls, 'dps', S.talent) === null) return false;
  return !rd.seats.some((s) => {
    if (s.role !== 'dps' || s.cls !== S.cls) return false;
    if (s.me) return (g.player.talents[id] ?? 0) > 0;
    return s.member ? (mateTalents(g, { ...s.member, role: 'dps' })[id] ?? 0) > 0 : false;
  });
}

/**
 * « Lancer le raid » (the `startRaid` command): the seats filled from the readiness (strangers for the rest, with the
 * ordinary trait odds, from the run's seed), the hero's group of five (the hero, the companion and the best-geared
 * members of the roles a group needs), the run on the raid's map, resumed after the last boss down this week.
 */
export function startRaid(g: Game, raidId: string, weekId: string): boolean {
  const raid = g.content.raids.find((r) => r.id === raidId);
  const wk = typeof weekId === 'string' ? weekId.trim().slice(0, 40) : '';
  const why = wk ? raidBlock(g, raid, wk) : tr('Semaine inconnue.');
  if (why || !raid) {
    g.say(why ?? tr('Ce raid n’existe pas.'), 'red');
    return false;
  }
  // A guild founded before the week clock existed: its first raid's week is its founding week.
  if (g.player.guild.founded && !g.player.guild.foundedWeek) g.player.guild.foundedWeek = wk;
  // Called in on the way to the Town: its business first (the restock, the Forge), as for a dungeon; a loot window open
  // on the road is settled by the player's rule.
  townErrands(g);
  settleLoot(g);
  const rd = raidReadiness(g, raid);
  const seed = newSeed(g.rng.queue);
  const rng = new Rng(seed ^ 0x51ed270b);
  const comp = g.player.companion;
  const taken = new Set(rd.seats.map((s) => s.name));
  const strangers: Mate[] = [];
  const shadow = shadowSeatWanted(g, raid, rd);
  const S = R.shadowPriest;
  const nBuilds = buildCount(g.content, S.cls, 'dps');
  const holds = variantHolding(g.content, S.cls, 'dps', S.talent);
  for (const role of ROLES) {
    for (let k = 0; k < rd.missing[role]; k++) {
      // The very last draw of the local stream: every other stranger's draws stay as they were.
      const as = shadow && role === 'dps' && k === rd.missing.dps - 1
        ? { cls: S.cls, fits: (name: string) => buildVariant(name, nBuilds) === holds }
        : rd.fill[role][k] ? { cls: rd.fill[role][k] } : undefined;
      const m = newMember(g, rng, role, false, false, taken, false, as);
      taken.add(m.name);
      strangers.push(m);
    }
  }
  const seated: Mate[] = rd.seats.filter((s) => !s.me).map((s) => ({ ...guildMate(s.member!, s.name === comp), role: s.role }));
  // The hero's group of five: a tank, a healer and three DPS if the raid has them, the companion first.
  const group: Mate[] = [meMate(g, rd.heroRole)];
  const slots: Role[] = ['tank', 'heal', 'dps', 'dps', 'dps'];
  const fill = (m: Mate) => {
    const k = slots.indexOf(m.role);
    slots.splice(k >= 0 ? k : slots.indexOf('dps') >= 0 ? slots.indexOf('dps') : 0, 1);
    if (m !== group[0]) group.push(m);
  };
  fill(group[0]);
  const c = seated.find((m) => m.name === comp);
  if (c) fill(c);
  for (const role of [...slots]) {
    const m = seated.find((x) => x.role === role && !group.includes(x)) ?? strangers.find((x) => x.role === role && !group.includes(x)) ?? seated.find((x) => !group.includes(x)) ?? strangers.find((x) => !group.includes(x));
    if (m) fill(m);
  }
  const lock = lockFor(g, raid, wk);
  const rr: RaidRun = {
    def: raid, weekId: wk, size: raid.size,
    others: [...seated, ...strangers].filter((m) => !group.includes(m)),
    members: seated.map((m) => m.name),
    strangers: strangers.length, readiness: rd, rule: g.player.guild.lootRule,
    down: [...(lock?.down ?? [])], resumed: lock?.down.length ?? 0, killed: [], epics: [], dkp: 0, ended: null, lapsed: 0, billFrom: repairBill(g),
  };
  // The zone's partners stay behind, as for a dungeon.
  const temps = g.group.filter((m) => m.temp);
  if (temps.length) g.say(tr`Tu quittes le groupe de ${temps.map((m) => m.name).join(tr(' et '))} pour le raid.`, 'faint');
  g.zone.invite = null;
  g.zone.offer = null;
  // The members seated leave their own dungeons for the raid night (createRun clears their `busy`), and stay online.
  g.run = createRun(g, raid, seed, group, false, rr);
  g.mode = 'dungeon';
  g.emit({ type: 'teleport', classes: group.map((m) => m.cls) });
  g.emit({ type: 'enterDungeon' });
  const pct = Math.round(rd.score * 100);
  g.say(tr`Raid : ${raid.name}. ${rd.guild} de ta guilde${rd.strangers ? tr`, ${rd.strangers} inconnu${pl(rd.strangers)}` : ''} : préparation ${pct} %. Butin : ${rr.rule === 'dkp' ? 'DKP' : tr('maître du butin')}.`, 'gold');
  if (rr.resumed) {
    const last = g.run.map.route[g.run.i];
    g.say(tr`Reprise après ${last?.name ?? tr('le dernier boss vaincu')} : ${rr.resumed}/${foughtBosses(raid)} boss déjà vaincus cette semaine.`, 'gold');
  }
  // A raid started in the night's window is that event's: done, never missed.
  if (g.night?.raidId === raid.id) {
    const ev = g.player.calendar.events.find((e) => e.id === g.night!.id);
    if (ev) { ev.done = true; g.touch('save'); }
  }
  g.touch('queue', 'party', 'tracker', 'guild', 'pops', 'hud');
  return true;
}

/**
 * A boss of the raid falls: this week's lock keeps it, and under DKP everyone there earns their points. `pay`: its renown and DKP (an
 * encounter of several bosses pays them once, on its first: the owner, 2026-11-16).
 */
export function raidBossDown(g: Game, node: RouteNode, pay = true): void {
  const r = g.run!;
  const rr = r.raid!;
  const ref = node.ref ?? r.map.route.filter((n) => n.t === 'boss').indexOf(node);
  const lock = lockOf(g, rr.def, rr.weekId);
  if (!lock.down.includes(ref)) lock.down.push(ref);
  if (!rr.down.includes(ref)) rr.down.push(ref);
  recordRaidFirst(g, rr.def.id, ref, rr.weekId);
  rr.killed.push(ref);
  if (pay) {
    const n = guildSeats(g, raidMates(r));
    if (n > 0) renownEvent(g, CONFIG.guild.renown.raidBossPer, n, tr('boss de raid'), 'pve');
  }
  bossDown(g, r.dungeon.id, ref, true);
  checkAch(g, 'boss');
  if (pay && rr.rule === 'dkp') {
    const P = R.dkp.perBoss;
    g.player.dkp += P;
    rr.dkp += P;
    for (const name of rr.members) {
      const gm = g.member(name);
      if (gm && seatTaken(g, name)) gm.dkp += P;
    }
    g.say(tr`[Raid] ${node.name ?? tr('Le boss')} : +${P} DKP pour tous les membres présents (tu en as ${g.player.dkp}).`, 'guild', 'guild');
    aimItems(g);
  }
  noteRaidNight(g);
  g.touch('save', 'guild');
}

/** The week's attempt is over: the lock says so (and keeps its bosses down). */
function endWeek(g: Game, why: 'clear' | 'tries'): void {
  const rr = g.run!.raid!;
  rr.ended = why;
  lockOf(g, rr.def, rr.weekId).ended = true;
  // A raid night together: loyalty, like a dungeon cleared.
  for (const name of rr.members) {
    const gm = g.member(name);
    if (gm && seatTaken(g, name)) {
      gm.loyalty = clamp(gm.loyalty + CONFIG.dungeon.clearLoyalty, 0, 100);
      gm.raids = (gm.raids ?? 0) + 1;
    }
  }
  g.touch('save', 'guild');
}

/** A member of the raid still in their seat (one who walked out, a tryharder, left it empty for the night). */
export function seatTaken(g: Game, name: string): boolean {
  const r = g.run!;
  return ![...r.mates, ...r.raid!.others].some((m) => m.name === name && m.gone);
}

/** CONFIG.raid.tries wipes on a boss (CONFIG.dungeon.tries on a pack): the raid stops for the week, its bosses down kept. */
export function raidStop(g: Game): void {
  const r = g.run!;
  endWeek(g, 'tries');
  // A hopper of the guild in a night that fails loses loyalty (guild.ts runFailed).
  runFailed(g, raidMates(r));
  changeRenown(g, CONFIG.guild.renown.raidLost, tr('raid perdu'));
  g.say(tr`Le raid s’arrête là pour cette semaine : ${r.att} wipes sur ${r.fight?.node.name ?? tr('ce boss')}. ${r.raid!.down.length}/${foughtBosses(r.raid!.def)} boss vaincus.`, 'red');
  r.mode = 'done';
  r.t = 0;
  noteRaidNight(g, 'wipes');
  g.touch('hud', 'tracker');
}

/** The last boss's chest: the week is cleared. */
export function raidClear(g: Game): void {
  const rr = g.run!.raid!;
  endWeek(g, 'clear');
  stat(g, 'raidsDone');
  const n = guildSeats(g, raidMates(g.run!));
  if (n > 0) renownEvent(g, CONFIG.guild.renown.raidClearPer, n, tr('raid terminé'), 'pve');
  g.say(tr`${rr.def.name} est nettoyé pour cette semaine (${rr.down.length}/${foughtBosses(rr.def)} boss) !`, 'gold');
  noteRaidNight(g, 'cleared');
}

/* ---------- loot: DKP or the master looter ---------- */

/** A raid item's distribution (Roll.raid): the guild's rule, who it goes to unless the hero takes it, the hero's call. */
export interface RaidLoot {
  rule: LootRule;
  /** The bidder who needs it with the most DKP (DKP), or the member it upgrades the most (master); null: nobody else. Live until the call (aimItems). */
  to: string | null;
  /** Their DKP now (DKP), and what the item would gain them (master). */
  toDkp: number;
  toGain: number;
  /** `to` is a guild member (a stranger otherwise). */
  toMember: boolean;
  /** The hero can wear it (their class, a slot, their level). */
  can: boolean;
  /** The hero's call: true takes it (bids, keeps it), false leaves it (no bid, gives it); null not yet. */
  take: boolean | null;
}

/**
 * What an item would add to a member's gear: its fit score less what they wear in the slot it gains the most in (the weaker of a
 * pair of rings or trinkets; a two-hander also pushes the off hand out). Negative when it is worse; -Infinity when they can't wear it.
 */
function memberGain(g: Game, m: GuildMember, it: Item): number {
  const person = dressed(g.content, m, memberGear(g.content, m));
  return bestSlot(person, it, g.content)?.gain ?? -Infinity;
}

/**
 * A seat needs it: it suits their class and role and they don't have it (player.ts mateWants), it beats what they already
 * won for that slot (the weaker of a pair, when both of a ring's or trinket's are filled), and, a member, it beats what
 * they wear in that slot (memberGain). A member's gear is known piece by piece, so what they won is no guide for them.
 */
function needs(g: Game, m: Mate, it: Item): boolean {
  if (!it.slot || isCosmetic(it) || !mateWants(g, m, it)) return false;
  const level = m.level ?? g.player.level;
  const slots = fitSlots(it, g.content, m.cls, level);
  const score = (x: Item): number => worth(x, m.cls, m.role, level);
  const won = mateOwned(g, m)
    .map((id) => g.content.items[id])
    .filter((x) => x && fitSlots(x, g.content, m.cls, level).some((s) => slots.includes(s)))
    .map(score)
    .sort((a, b) => b - a);
  const gm = m.guild ? g.member(m.name) : undefined;
  if (gm) return memberGain(g, gm, it) > 0;
  return !(won.length >= slots.length && score(it) <= won[slots.length - 1]);
}

/** What a DKP win costs: CONFIG.raid.dkp.share of the bidder's points, at least `min`, never more than they have. */
export const dkpCost = (dkp: number): number => Math.min(dkp, Math.max(R.dkp.min, Math.round(dkp * R.dkp.share)));

/**
 * Who a raid item goes to unless the hero takes it, from the seats' points and gear as they are now: under DKP the member
 * who needs it with the most points (a member at 0 still comes before a stranger; ties drawn, the one already named staying), under the master
 * looter the member it upgrades the most; else a stranger who needs it. A seat an earlier frame of the same item names
 * (a pack's two drops) isn't picked twice.
 */
function aimItem(g: Game, roll: Roll, earlier: readonly Roll[]): void {
  const r = g.run!;
  const rl = roll.raid!;
  const it = roll.item;
  const draw = (seats: Mate[]): Mate | null => seats.find((m) => m.name === rl.to) ?? (seats.length > 1 ? r.rng.pick(seats) : seats[0] ?? null);
  const promised = new Set(earlier.flatMap((x) => (x.item.id === it.id && x.raid!.to ? [x.raid!.to] : [])));
  const there = raidMates(r).filter((m) => !m.me && !promised.has(m.name) && needs(g, m, it));
  const members = there.filter((m) => m.guild && g.member(m.name));
  let to: Mate | null = null;
  let toDkp = 0;
  let toGain = 0;
  if (rl.rule === 'dkp') {
    const top = Math.max(0, ...members.map((m) => g.member(m.name)!.dkp));
    // A member who needs it comes before any stranger, at 0 DKP too (issue #79): the points only rank the members.
    to = members.length ? draw(members.filter((m) => g.member(m.name)!.dkp === top)) : null;
    toDkp = to ? top : 0;
  } else {
    let gain = -Infinity;
    for (const m of members) {
      const v = memberGain(g, g.member(m.name)!, it);
      if (v > gain) {
        gain = v;
        to = m;
      }
    }
    toGain = to ? Math.round(gain) : 0;
  }
  if (!to) to = draw(there.filter((m) => !members.includes(m)));
  Object.assign(rl, { to: to?.name ?? null, toDkp, toGain, toMember: !!to && members.includes(to) });
}

/** The open frames follow the points and the gear: whatever changes them (a win, a boss down) calls this, so a frame never shows, or settles on, an old bid. */
function aimItems(g: Game): void {
  const earlier: Roll[] = [];
  for (const roll of g.rolls) {
    if (!roll.raid || roll.done) continue;
    aimItem(g, roll, earlier);
    earlier.push(roll);
  }
  g.touch('guild');
}

/**
 * An item off a raid boss or pack, to the seat aimItem names. When the hero can wear it, a frame waits for their call
 * (the roll policy makes it after loot.autoRollMs; the timer leaves it under DKP and gives it under the master looter);
 * else it goes at once.
 */
export function raidItem(g: Game, it: Item): void {
  const rl: RaidLoot = { rule: g.run!.raid!.rule, to: null, toDkp: 0, toGain: 0, toMember: false, can: upGain(g, it) !== null, take: null };
  const roll: Roll = { id: g.nextId(), item: it, t: 0, dur: L.rollMs, choices: {}, plan: [], done: false, auto: null, winner: null, fade: 0, raid: rl };
  aimItem(g, roll, g.rolls.filter((x) => x.raid && !x.done));
  // An item the hero can't wear goes at once, with no frame.
  if (!rl.can) return settle(g, roll, false, null);
  g.rolls.push(roll);
}

/** What the hero's roll policy calls (fair: an item they want, and under the master looter one they need most; aggressive: anything they can wear). */
function policyTake(g: Game, it: Item, rl: RaidLoot): boolean {
  const pol = g.settings.rollPolicy;
  if (pol === 'aggressive') return usable(g, it) && !isCosmetic(it);
  if (!wanted(g, it)) return false;
  return rl.rule === 'dkp' || !rl.toMember || (upGain(g, it) ?? 0) >= rl.toGain;
}

/** The hero's « Enchérir » / « Laisser » (DKP), « Garder » / « Donner » (master looter): the `raidLoot` command. */
export function raidChoose(g: Game, rollId: number, take: boolean): void {
  const roll = g.rolls.find((x) => x.id === rollId);
  if (!roll?.raid || roll.done || !g.run?.raid) return;
  settle(g, roll, take && roll.raid.can, null);
}

/** A raid item's frame, each tick (loot.ts rollsStep): the roll policy's call, or the timer's. */
export function raidRollStep(g: Game, roll: Roll, dt: number): void {
  const rl = roll.raid!;
  roll.t += dt;
  if (roll.done) return;
  if (g.settings.rollPolicy !== 'manual' && roll.t > L.autoRollMs) settle(g, roll, policyTake(g, roll.item, rl), 'auto');
  else if (roll.t >= roll.dur) {
    if (rl.can) g.run!.raid!.lapsed++;
    settle(g, roll, rl.rule === 'master' && !rl.to, 'time');
  }
}

/** The hero takes it. */
function heroGets(g: Game, it: Item, how: string): void {
  const r = g.run!;
  addBag(g, it);
  r.won.push(it);
  r.lastWon++;
  addLoot(g, it, ME, how);
  if (it.quality === 'purple') r.raid!.epics.push({ item: it, who: ME });
}

/** A seat takes it: a member wears it when it is an upgrade (an epic of the raid is how they get past the blues), and nobody gives them another. */
function seatGets(g: Game, it: Item, name: string, how: string): void {
  const r = g.run!;
  const gm = g.member(name);
  if (gm) equipMember(g, gm, it);
  const seat = raidMates(r).find((m) => m.name === name);
  if (seat) mateGot(g, seat, it);
  addLoot(g, it, name, how);
  if (it.quality === 'purple') r.raid!.epics.push({ item: it, who: name });
  g.touch('guild', 'save');
}

/** The hero's call is made: the item goes, and the other open frames follow what that changed. */
function settle(g: Game, roll: Roll, take: boolean, how: 'auto' | 'time' | null): void {
  give(g, roll, take, how);
  aimItems(g);
}

function give(g: Game, roll: Roll, wants: boolean, how: 'auto' | 'time' | null): void {
  const r = g.run!;
  const rl = roll.raid!;
  const it = roll.item;
  const p = g.player;
  // No points, no bid: the hero's too.
  const take = wants && (rl.rule !== 'dkp' || p.dkp > 0);
  rl.take = take;
  roll.auto = how;
  roll.done = true;
  roll.fade = L.fadeMs;
  const auto = how === 'auto' ? tr(' (automatique)') : how === 'time' ? tr(' (temps écoulé)') : '';
  if (rl.rule === 'dkp') {
    if (take) {
      const mine = p.dkp;
      const win = !rl.to || mine > rl.toDkp || (mine === rl.toDkp && r.rng.chance(0.5));
      if (win) {
        const cost = dkpCost(mine);
        p.dkp -= cost;
        roll.winner = ME;
        g.say(msg`[Raid] Tu remportes ${it} : ${mine} DKP, tu en paies ${cost}${auto}.`, 'gold', 'loot');
        heroGets(g, it, tr`DKP ${cost}`);
        g.touch('hud', 'guild', 'save');
        return;
      }
      g.say(msg`[Raid] Tu enchéris ${mine} DKP sur ${it}${auto}, ${rl.to!} en a ${rl.toDkp} : l’objet lui revient.`, 'dim', 'loot');
    } else if (rl.can) g.say(msg`[Raid] Tu laisses ${it}${auto}.`, 'faint', 'loot');
    if (!rl.to) return nobody(g, roll);
    const gm = g.member(rl.to);
    const bid = gm?.dkp ?? 0;
    const cost = dkpCost(bid);
    if (gm) gm.dkp -= cost;
    roll.winner = rl.to;
    g.say(msg`[Raid] ${rl.to} remporte ${it}${gm ? tr` (${bid} DKP, il en paie ${cost})` : tr(' (personne de ta guilde n’enchérit)')}.`, gm ? 'guild' : 'dim', 'loot');
    seatGets(g, it, rl.to, gm ? tr`DKP ${cost}` : 'DKP');
    return;
  }
  // The master looter.
  if (take) {
    roll.winner = ME;
    g.say(msg`[Raid] Tu gardes ${it}${auto}.`, 'gold', 'loot');
    heroGets(g, it, tr('Maître du butin'));
    // Keeping what a member needed is noticed, as on a Need roll: their loyalty, and the raid's patience.
    if (rl.to) {
      const gm = rl.toMember ? g.member(rl.to) : undefined;
      if (gm) {
        gm.loyalty = clamp(gm.loyalty + L.loyalty.tookNeeded, 0, 100);
        g.say(tr`[Guilde] ${rl.to} : ${g.content.barks.guildNeeded}`, 'guild', 'guild');
      }
      changePatience(g, R.master.keepPatience, null, tr('butin gardé'));
    }
    g.touch('hud', 'guild', 'save');
    return;
  }
  if (!rl.to) return nobody(g, roll);
  roll.winner = rl.to;
  const gm = rl.toMember ? g.member(rl.to) : undefined;
  if (gm) gm.loyalty = clamp(gm.loyalty + R.master.giveLoyalty, 0, 100);
  g.say(msg`[Raid] Tu donnes ${it} à ${rl.to}${auto}.`, gm ? 'guild' : 'dim', 'loot');
  seatGets(g, it, rl.to, tr('Maître du butin'));
}

/** Nobody there needs it (or, under DKP, has the points for it): someone of the raid picks it up for the vendor. */
function nobody(g: Game, roll: Roll): void {
  g.say(msg`[Raid] Personne ne prend ${roll.item} : il part chez le marchand.`, 'faint', 'loot');
  pickUp(g, roll.item);
}

/** « Butin de raid » in the guild window (the `setLootRule` command): DKP or the master looter, not during a raid. */
export function setLootRule(g: Game, rule: LootRule): void {
  if (!LOOT_RULES.includes(rule)) return;
  if (g.run?.raid) {
    g.say(tr('La règle du butin ne change pas pendant un raid.'), 'red', 'guild');
    return;
  }
  g.player.guild.lootRule = rule;
  g.say(rule === 'dkp' ? tr('Butin de raid : DKP. Chaque boss vaincu rapporte des points aux présents ; le plus offrant l’emporte.') : tr('Butin de raid : maître du butin. Tu décides qui reçoit chaque objet.'), 'guild', 'guild');
  g.touch('guild', 'save');
}

/* ---------- the summary ---------- */

/** The raid's scoreboard numbers. */
export interface RaidTally {
  down: number;
  bosses: number;
  killed: number;
  wipes: number;
  epics: number;
  mine: number;
  dkp: number;
  /** Locked until the next week (the attempt is over), else it can be resumed this week. */
  locked: boolean;
}

export function raidTally(r: Run): RaidTally | null {
  const rr = r.raid;
  if (!rr) return null;
  return {
    down: rr.down.length, bosses: foughtBosses(rr.def), killed: rr.killed.length, wipes: r.wipes,
    epics: rr.epics.length, mine: rr.epics.filter((e) => e.who === ME).length, dkp: rr.dkp, locked: rr.ended !== null,
  };
}

/** « Tanks 3/4 · Soins 8/10 · DPS 20/26 ». */
export const seatsText = (rd: Readiness): string => tr`Tanks ${rd.have.tank}/${rd.need.tank} · Soins ${rd.have.heal}/${rd.need.heal} · DPS ${rd.have.dps}/${rd.need.dps}`;

/** « 1 080 / 1 166 »: the guild seats' gear against the recommended. */
export const gsText = (rd: Readiness): string => `${thousands(rd.gs)} / ${thousands(rd.rec)}`;
