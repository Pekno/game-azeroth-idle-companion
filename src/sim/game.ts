import { tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { SaveV4 } from '../save/schema.ts';
import { initAchievements } from './achievements.ts';
import { applyCommand, type Command } from './commands.ts';
import { newCombatState, type CombatState } from './combat-log.ts';
import { newBattleRez } from './battle-rez.ts';
import { CONFIG } from './config.ts';
import { stepCraftCds } from './crafting.ts';
import { newDummy, stopDummy, type DummyState } from './dummy.ts';
import { stepBuffs } from './buffs.ts';
import type { Change, ChatMark, SimEvent } from './events.ts';
import { guildStep, initPresence } from './guild.ts';
import { heroKit, type HeroKit } from './hero.ts';
import { gearK, gearKOf, gearScore } from './items.ts';
import type { LootEntry } from './player.ts';
import { createPlayer, fitBag, knownSpells } from './player.ts';
import { queueStep, type QueueState } from './queue.ts';
import { decayRep } from './rep.ts';
import { trackHabit } from './habit.ts';
import { bindRareClock, stepOthers } from './rares.ts';
import { stepSpellCds } from './uses.ts';
import { resumeOuting } from './resume.ts';
import { Rng } from './rng.ts';
import { rollsStep, type Roll } from './loot.ts';
import { lootStep, type LootPile } from './loot-window.ts';
import { bgStep } from './bg/hero.ts';
import { bgNightStep } from './bg/night.ts';
import { bgQueueStep, type BgQueueState } from './bg/queue.ts';
import type { Match } from './bg/types.ts';
import { runStep, type Run } from './run.ts';
import type { ChatCat, Seg, Tone } from './text.ts';
import type { GuildMember, Mate, MissedNight, Player, Role, Settings } from './types.ts';
import type { DeathRecap } from './death-recap.ts';
import { routeStops } from './zone/stops.ts';
import { beginSum } from './zone/summary.ts';
import { createZone, zoneGroupInit, zoneStep, type ZoneState } from './zone.ts';

export interface GameInit {
  seed: number;
  save?: SaveV4 | null;
  /** The base and the world, validated (content/index.ts assertContent). */
  content: Content;
  /** Keep the zone fights' combat records for the screen (main.ts); off for headless, offline and balance games. */
  combatLog?: boolean;
}

export interface JournalEntry {
  /** Number of ticks completed when the command was applied. */
  tick: number;
  cmd: Command;
}

interface Timer {
  at: number;
  seq: number;
  fn: () => void;
}

const MAX_EVENTS = 2000;
const MAX_TICKS_PER_ADVANCE = 500;

/**
 * The whole simulation. Pure TypeScript, no DOM, no wall clock, no Math.random:
 * state only changes through `step` (fixed ticks) and `dispatch` (player commands),
 * so a seed plus the command journal replays a session exactly.
 */
export class Game {
  readonly content: Content;
  readonly seed: number;
  /**
   * Independent streams, so e.g. guild chatter never shifts zone fights. `loot` rolls zone drops:
   * the loot tables draw a varying number of times per kill. `gather` rolls the gathering professions' uses and skill-ups; `craft` the crafts' skill-ups and ranged products; `dummy` (forked last) the Town's training dummy fights (dummy.ts); `world` (forked after it) the other players of the world (rares.ts stepOthers); `rivals` (forked last) the rival guilds' courtships (guild.ts).
   */
  readonly rng: { zone: Rng; queue: Rng; guild: Rng; loot: Rng; explore: Rng; gather: Rng; wear: Rng; pvp: Rng; rez: Rng; social: Rng; craft: Rng; dummy: Rng; world: Rng; rivals: Rng; bg: Rng; spawn: Rng };

  /** Game time in ms (scaled by speed, starts at 0 each session). */
  time = 0;
  /** The casters' battle rez cooldowns and the stones held, from a fight to the next (battle-rez.ts). */
  readonly battleRez = newBattleRez();
  /** The craft being cast at the Town (sim/crafting.ts): the recipe and the game ms cast so far. Not saved: a reload starts the cast again, and nothing is spent until it ends. */
  craftCast: { recipe: string; t: number } | null = null;
  /** The Town's training dummy: the fight under way, the meter of the try and the archived tries (sim/dummy.ts). Not saved; kept from a night to the next. */
  readonly dummy: DummyState = newDummy();
  /**
   * The wall clock in ms, as the UI last told it (the `clock` command): the achievements' dates. The sim never reads the
   * clock itself; 0 until told (headless runs), which the window shows as « — ».
   */
  clock = 0;
  /** The raid night under way (sim/calendar.ts `calendarClock`): its event, its raid and the members who signed up, who are online. Not saved. */
  night: { id: number; kind: 'raid' | 'bg'; raidId: string; bg?: string; names: ReadonlySet<string> } | null = null;
  /** True while an offline catch-up plays (sim/offline.ts). Not saved. */
  away = false;
  /** The nights that passed unplayed since the catch-up began (the return summary reads them). Not saved. */
  missed: MissedNight[] = [];
  /** The events whose « ce soir » reminder was said this session (sim/calendar.ts `calendarClock`). Not saved. */
  reminded = new Set<number>();
  tick = 0;
  mode: 'zone' | 'dungeon' | 'bg' = 'zone';
  /** The battleground match under way (sim/bg/), null on the road and in a dungeon. Not saved: a reload mid-match is a deserter. */
  match: Match | null = null;
  /** The battleground queued for (sim/bg/queue.ts): its id and the wait left; null when none. Not saved. */
  bgQueue: BgQueueState | null = null;

  readonly player: Player;
  /** The hero's race, class and spec (refreshHero rebuilds it when the spec changes). */
  hero: HeroKit;
  /** The player's options: the player's own object (createPlayer), so the save keeps them. */
  readonly settings: Settings;
  readonly zone: ZoneState;
  /** The hero's zone group; group[0] is always the hero. */
  group: Mate[] = [];
  /** The hunters' pets, by owner (their Mate's name; sim/pet.ts petsOf keeps them): outside the group, runtime (their life is in the outing's save). */
  pets = new Map<string, Mate>();
  /**
   * The partners who joined the group and have not taken their posture yet, by name (sim/pet.ts queueMateCast: the join cast, the group waiting;
   * a dungeon's arrival cast, run.ts). A partner in it fights out of posture and, a warlock, has no demon. Runtime, not saved: at load
   * the partners present count as in posture. Kept by name because a companion's Mate is rebuilt each time.
   */
  readonly unposed = new Set<string>();
  queue: QueueState | null = null;
  run: Run | null = null;
  /** The last blows the hero took before falling (death-recap.ts), read from the fight's records; null until a death, and after the next fight starts. */
  deathRecap: DeathRecap | null = null;
  rolls: Roll[] = [];
  /** The loot window open at a corpse, a chest, or a dungeon's pack or boss (sim/loot-window.ts), else null. */
  loot: LootPile | null = null;
  /** The loot history: the player's own array (createPlayer), so the save keeps it. */
  readonly lootLog: LootEntry[];
  /** [time, xp] pairs of the last two minutes, for the XP rate. */
  readonly xpLog: Array<[number, number]> = [];
  guildChatIn: number = CONFIG.guild.firstChatMs;
  /** Courtships a rival guild may still start (rivals.ts poachStep): null is no cap; the catch-up sets it (`poachCap`), never saved. */
  poachLeft: number | null = null;
  /** The next own run of the guild's members (guild.ts ownRuns): drawn once the guild has members, null until then. */
  guildRunIn: number | null = null;
  /** The idle count the own-run countdown was last scaled to (guild.ts ownRuns; 0: not set yet). */
  guildRunIdle = 0;
  /** The next tick of the members' own climb (guild.ts ownXp, every CONFIG.guild.own.xpTickMs). */
  guildXpIn: number = CONFIG.guild.own.xpTickMs;
  /** The game time of the last « a trouvé » line of the guild's chat (guild.ts sayFound: one per CONFIG.guild.gear.say.gapMs). */
  guildFindAt = -Infinity;
  readonly journal: JournalEntry[] = [];
  /** The combat log and the last fight's meters, for the screen (sim/combat-log.ts). */
  readonly combat: CombatState;

  private acc = 0;
  private ids = 0;
  private timers: Timer[] = [];
  private events: SimEvent[] = [];
  private changes = new Set<Change>();

  constructor(init: GameInit) {
    this.content = init.content;
    this.seed = init.seed | 0;
    const root = new Rng(this.seed);
    // Forked last, so the first three streams keep their seeds (`explore` after `loot`, `gather` after `explore`, `wear` after
    // `gather`: the durability rolls of forge.ts blowWear, never the fight's own draws).
    this.rng = { zone: root.fork(), queue: root.fork(), guild: root.fork(), loot: root.fork(), explore: root.fork(), gather: root.fork(), wear: root.fork(), pvp: root.fork(), rez: root.fork(), social: root.fork(), craft: root.fork(), dummy: root.fork(), world: root.fork(), rivals: root.fork(), bg: root.fork(), spawn: root.fork() };
    this.player = createPlayer(this.content, init.save ?? null);
    // The rares' return times are game times, read against this clock (rares.ts).
    bindRareClock(this.player, this);
    this.settings = this.player.settings;
    this.lootLog = this.player.lootLog;
    this.combat = newCombatState(!!init.combatLog);
    this.hero = this.buildHero();
    fitBag(this);
    initPresence(this);
    this.zone = createZone(this);
    zoneGroupInit(this);
    this.zone.track = this.zone.routeTrack = routeStops(this);
    // The outing under way when the game was saved: the same road, the same life (sim/resume.ts).
    resumeOuting(this, init.save?.outing);
    beginSum(this);
    // What a save already meets is earned, quietly (sim/achievements.ts).
    initAchievements(this);
    // A save that lists no spells (an old one) is taught the ranks of its level for free (player.ts knownSpells).
    if (init.save && this.player.level > 1 && knownSpells(this.content, this.player.cls, this.player.level, init.save.spells, this.player.talents).granted) {
      this.say(tr`Tes sorts jusqu’au niveau ${this.player.level} te sont acquis.`, 'gold');
    }
  }

  /* ---------- time ---------- */

  /** Advances by `ms` of game time in fixed ticks; the remainder carries over. */
  advance(ms: number): void {
    this.acc += ms;
    let n = 0;
    while (this.acc >= CONFIG.tickMs && n < MAX_TICKS_PER_ADVANCE) {
      this.step(CONFIG.tickMs);
      this.acc -= CONFIG.tickMs;
      n++;
    }
    if (n === MAX_TICKS_PER_ADVANCE) this.acc = 0;
  }

  step(dt: number = CONFIG.tickMs): void {
    this.time += dt;
    this.tick++;
    this.runTimers();
    if (this.player.deserterMs > 0) this.player.deserterMs = Math.max(0, this.player.deserterMs - dt);
    // Reputation drifts back toward its resting value with game time, wherever the hero is (rep.ts).
    decayRep(this.player, dt);
    // The statistics' high-water mark (sim/stats.ts).
    if (this.player.gold > (this.player.stats.fortune ?? 0)) this.player.stats.fortune = this.player.gold;
    // The share of the time spent in random dungeons, for the absence (habit.ts).
    trackHabit(this, dt);
    // Other players of the world kill rares meanwhile (rares.ts).
    stepOthers(this, dt);
    // The spells' cooldowns out of fights run down wherever the hero is (uses.ts).
    stepSpellCds(this.player, dt);
    // The healing potions' shared cooldown runs down the same way (a fight starts with what is left of it).
    if (this.player.potionCd > 0) this.player.potionCd = Math.max(0, this.player.potionCd - dt);
    // So does the Hearthstone's (Classic's hour): ready or not decides whether the way home is a cast or a walk (zone.ts startInn).
    // The deserter's wait runs down on the road, never during a match (sim/bg/).
    if (this.player.bg.deserterMs > 0 && !this.match) this.player.bg.deserterMs = Math.max(0, this.player.bg.deserterMs - dt);
    if (this.player.hearthCd > 0) this.player.hearthCd = Math.max(0, this.player.hearthCd - dt);
    // The timed buffs (elixirs, flasks, Argent Dawn's food) run down the same way, in a fight or not (buffs.ts).
    stepBuffs(this, dt);
    // The recipes' cooldowns (Mooncloth, the transmutes) run down the same way (crafting.ts).
    stepCraftCds(this.player, dt);
    // The loot window's time, before the zone and the run: the tick it runs out, they move on (sim/loot-window.ts).
    lootStep(this, dt);
    if (this.mode === 'zone') zoneStep(this, dt);
    // The road is suspended while a match runs, as a dungeon suspends it (sim/bg/hero.ts).
    else if (this.mode === 'bg') bgStep(this, dt);
    // The dummy is in the Town: a dungeon or a raid ends the training (its meters are kept).
    if (this.mode !== 'zone' && this.dummy.fight) stopDummy(this);
    queueStep(this, dt);
    bgNightStep(this);
    bgQueueStep(this, dt);
    guildStep(this, dt);
    if (this.mode === 'dungeon' && this.run) {
      if (this.run.mode !== 'over') runStep(this, dt);
      rollsStep(this, dt);
    }
    while (this.xpLog.length && this.time - this.xpLog[0][0] > 120000) this.xpLog.shift();
  }

  /** Schedules `fn` in game time (the prototype used setTimeout, which ignored speed). */
  after(ms: number, fn: () => void): void {
    this.timers.push({ at: this.time + ms, seq: this.ids++, fn });
  }

  private runTimers(): void {
    if (!this.timers.length) return;
    const due = this.timers.filter((t) => t.at <= this.time);
    if (!due.length) return;
    this.timers = this.timers.filter((t) => t.at > this.time);
    due.sort((a, b) => a.at - b.at || a.seq - b.seq).forEach((t) => t.fn());
  }

  /* ---------- commands ---------- */

  dispatch(cmd: Command): unknown {
    this.journal.push({ tick: this.tick, cmd });
    return applyCommand(this, cmd);
  }

  /* ---------- output ---------- */

  emit(e: SimEvent): void {
    this.events.push(e);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  /**
   * A chat line. Without a category, "[Groupe]" / "[Guilde]" prefixes pick it; `mark` makes it a highlight, `of` what
   * it is about (events.ts ChatMark).
   */
  say(text: string | Seg[], tone?: Tone, cat?: ChatCat, mark?: ChatMark, of?: string): void {
    const segs = typeof text === 'string' ? [text] : text;
    const first = typeof segs[0] === 'string' ? segs[0] : '';
    const c: ChatCat = cat ?? (first.startsWith(tr('[Groupe]')) ? 'party' : first.startsWith(tr('[Guilde]')) ? 'guild' : 'sys');
    if (!mark) return this.emit({ type: 'chat', segs, tone, cat: c });
    this.emit(of ? { type: 'chat', segs, tone, cat: c, mark, of } : { type: 'chat', segs, tone, cat: c, mark });
  }

  touch(...what: Change[]): void {
    for (const w of what) this.changes.add(w);
  }

  takeEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  takeChanges(): Set<Change> {
    const c = this.changes;
    this.changes = new Set();
    return c;
  }

  nextId(): number {
    return ++this.ids;
  }

  /* ---------- shortcuts ---------- */

  get members(): GuildMember[] {
    return this.player.guild.members;
  }

  member(name: string): GuildMember | undefined {
    return this.player.guild.members.find((m) => m.name === name);
  }

  /** The one who walks with the hero: a guild member (a recruit of the guild-to-be before the charter). */
  companion(): GuildMember | null {
    const c = this.player.companion;
    return (c && this.member(c)) || null;
  }

  private buildHero(): HeroKit {
    const p = this.player;
    return heroKit(this.content, p.cls, p.race, p.gender, p.role);
  }

  /** Rebuilds the hero's kit from the player: after the spec (`player.role`) changes, the solo style and the roles follow. */
  refreshHero(): void {
    this.hero = this.buildHero();
  }

  /** The hero's gear score for a role (default: their spec). */
  gearScore(role?: Role): number {
    return gearScore(this.player, this.content, role);
  }

  gearK(role?: Role): number {
    return gearK(this.player, this.content, role);
  }

  /**
   * The hero's gear score for a seat they play in a group: the score for that role, × CONFIG.offSpec.gearK when it is not
   * their spec (their stuff suits the spec). The finder's off-spec warning, the strangers' gear refusals and the run's
   * wipe term and fight length read it.
   */
  seatGearScore(role: Role): number {
    return role === this.hero.role ? this.gearScore() : Math.round(this.gearScore(role) * CONFIG.offSpec.gearK);
  }

  /** gearK of that seat's score (the spec's own gearK when the seat is the spec). */
  seatGearK(role: Role): number {
    return role === this.hero.role ? this.gearK() : gearKOf(this.seatGearScore(role), this.player.level);
  }

  /** The zone the hero quests in (createPlayer guarantees the id is in the world). */
  zoneDef(): ZoneDef {
    return zoneById(this.content, this.player.zone) ?? this.content.zones[0];
  }
}
