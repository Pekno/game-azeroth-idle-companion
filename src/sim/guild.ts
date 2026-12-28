import { decimal, tr } from '../i18n/index.ts';
import { artisanTick, initCrafts, ordersOfGone, ordersStep } from './artisans.ts';
import { drawnOut } from './draws.ts';
import { farmDungeon, fitsOwn, needWinner } from './guild-farm.ts';
import type { Content, DungeonDef } from '../content/types.ts';
import { CONFIG, type TagRule } from './config.ts';
import { stat } from './stats.ts';
import type { Game } from './game.ts';
import { grayLevel } from './levels.ts';
import { rollLoot } from './loot-table.ts';
import { heroSide, sideLooter } from './loot-conditions.ts';
import { mateLook, raceById, sideClasses } from './hero.ts';
import { gainInsight, masteryMind, hashTags, insightStage, masteryKnown, masteryOf, masteryRange, mateMastery, pvpMasteryOf, tagProduct, type MasteryKind } from './mastery.ts';
import { companionMate, pickName } from './members.ts';
import { ME } from './player.ts';
import { ensureGear, findGear, itemOf, memberGear, memberStanding, refreshGs, wearOn } from './mate-gear.ts';
import { heroRank, pricedFor } from './rep.ts';
import type { Rng } from './rng.ts';
import { poachStep, rivalGuild } from './rivals.ts';
import { minutesPerLevel, xpToLevel } from './scale.ts';
import { clamp, money, msg } from './text.ts';
import { itemRank } from './honor.ts';
import { isCosmetic } from './items.ts';
import type { ContactSave, FormerSave, GuildMember, Item, Mate, Quality, RecruitPolicy, Role } from './types.ts';
import type { Trait } from './types.ts';
import { isBadTrait, isGoodTrait, KEPT_TRAITS } from './types.ts';

/*
 * The guild (Phase E: a money sink and a roster). A new hero has no guild yet: the good teammates they recruit are its
 * future members (« recrues », one walks along, the companion), in `guild.members` like the founded guild's, until the
 * charter, bought at the Town's registrar with five of them to sign it, founds the guild (`guild.founded`, the one
 * difference: the recruits never were on trial, they stay full members). Then the registrar sells the roster's tiers
 * and the places members may take in a dungeon group.
 *
 * The guild lives without the hero (the owner, 2026-10-24; CONFIG.guild): its members play sessions (online or
 * off, at their pace), climb on their own while online and away from the hero on the game's target pace (up to the level
 * cap, so over the hero or under them), the members run dungeons of their own (busy meanwhile: not in the hero's queue),
 * and their loyalty drifts with the hero's reputation until a bad name makes them leave. The companion comes and goes
 * like the others, between two steps of the road. With the hero, they earn what the hero earns: the XP of the kills and
 * quests they share, at their own level (sharedXp). Everything here draws on the guild's stream (g.rng.guild) or is a
 * pure function of game time.
 */

export { gainInsight };

const G = CONFIG.guild;
const OWN = G.own;
const GG = G.gear;

/* ---------- presence: sessions, the seated, the companion ---------- */

/** How much a recruit or a member plays (MemberSave.pace): 1 for one without it (a hand-made fixture). */
export const paceOf = (m: { pace?: number }): number => m.pace ?? 1;

/**
 * The share of the time they are online: CONFIG.guild.onlineChance × their pace, within onlineShare's bounds; the
 * companion at least companionShare (they come back to the hero).
 */
export function onlineShare(g: Game, m: GuildMember): number {
  const S = G.onlineShare;
  // A casual one is online half as often, a no-life one 1.6 times (CONFIG.tags.rules[t].online).
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  const k = m.traits.reduce((p, t) => p * (rules[t].online ?? 1), 1);
  const share = clamp(G.onlineChance * paceOf(m) * k, S.min, S.max);
  return m.name === g.player.companion ? Math.max(share, G.companionShare) : share;
}

/**
 * Who is with the hero for now, so online until it ends: the guild members in the hero's queue, their run's mates still
 * there, the raid's seats, the battleground's match.
 */
export function seatedNames(g: Game): Set<string> {
  const out = new Set<string>();
  for (const s of g.queue?.slots ?? []) if (s.who && !s.who.me) out.add(s.who.name);
  for (const p of g.match?.players ?? []) if (p.guild) out.add(p.name);
  const r = g.run;
  if (r) {
    for (const m of r.mates) if (!m.me && !m.gone) out.add(m.name);
    for (const n of r.raid?.members ?? []) out.add(n);
  }
  return out;
}

/** One of them (seatedNames). */
export const seated = (g: Game, name: string): boolean => seatedNames(g).has(name);

/** Free to come along: online, not in a dungeon of their own, and not away at the trainer's. */
export const available = (m: GuildMember): boolean => m.online && !m.busy && !m.train;

/** Free to walk with the hero on the road: available, and not sulking after leaving the road group in anger. */
export const roadReady = (m: GuildMember): boolean => available(m) && !m.sulk;

/** In a queue's guild places: free, and of a level the queue takes (queue.ts guildFloor). */
export const queueable = (m: GuildMember, floor: number): boolean => available(m) && m.level >= floor;

/** Whether the charter is bought: before it, the members are the recruits of the guild-to-be (quiet, never queued, never running). */
const founded = (g: Game): boolean => g.player.guild.founded;

/** Walking with the hero in the zone group (the companion, between two dungeons). */
const walking = (g: Game, m: GuildMember): boolean => g.mode === 'zone' && g.group.some((x) => !x.me && x.name === m.name);

/**
 * Rolls who is online this session (the members, recruits included), each at their share (onlineShare). The companion is online at
 * the start of a session, without a draw (the draws of before, so a seed holds); then sessions like the others. Nobody
 * is in a dungeon of their own yet.
 */
export function initPresence(g: Game): void {
  const r = g.rng.guild;
  for (const m of g.members) {
    m.online = m.name === g.player.companion || r.chance(onlineShare(g, m));
    m.nextToggle = r.range(...G.toggleMs);
    delete m.busy;
    delete m.warned;
  }
}

/**
 * The guild's life, each tick: presence (sessions; the seated stay online, a member under leaveBelowLoyalty leaves at
 * their toggle), the companion's comings and goings, the loyalty's drift and its warning, the own climb (every
 * own.xpTickMs), the own runs, and the guild's chat.
 */
export function guildStep(g: Game, dt: number): void {
  const seats = seatedNames(g);
  trainingClock(g, dt);
  sulkClock(g, dt);
  applicantsClock(g, dt);
  poachStep(g, dt);
  presence(g, dt, seats);
  companionWalk(g);
  drift(g, dt);
  roadInsight(g, dt);
  kickHeatDecay(g, dt);
  ownXp(g, dt, seats);
  ordersStep(g, dt);
  ownRuns(g, dt, seats);
  const r = g.rng.guild;
  g.guildChatIn -= dt;
  if (g.guildChatIn <= 0) {
    g.guildChatIn = r.range(...G.chatMs);
    const on = g.members.filter((m) => available(m) && m.name !== g.player.companion);
    if (on.length) g.say(tr`[Guilde] ${r.pick(on).name} : ${r.pick(g.content.barks.guildChat)}`, 'guild', 'guild');
  }
}

/**
 * Sessions: a member's toggle comes every toggleMs; then they leave if their loyalty fell under
 * leaveBelowLoyalty, else they are online at their share. A member's comings and goings show in the guild's chat (the
 * recruits of the guild-to-be are quiet). The seated stay online, and so does a member in a dungeon of their own until it is over (a session is
 * shorter than a run: a toggle meanwhile cut most runs short, ≈ 3 % busy instead of ≈ 25 %); the companion walking with
 * the hero keeps their session's clock running, but its toggle waits for a moment between two steps (the road's `wait`
 * or `rest`), never in a fight (the clock stopped meanwhile until 2026-10-27: those moments are ≈ 2-6 % of the road, so
 * a 2-6 min session lasted hours and the companion never logged off).
 */
function presence(g: Game, dt: number, seats: ReadonlySet<string>): void {
  const r = g.rng.guild;
  const z = g.zone;
  for (const m of [...g.members]) {
    if (seats.has(m.name) || m.busy || g.night?.names.has(m.name)) {
      m.online = true;
      continue;
    }
    if (m.name === g.player.companion && walking(g, m) && z.phase !== 'wait' && z.phase !== 'rest') {
      m.nextToggle = Math.max(0, m.nextToggle - dt);
      continue;
    }
    m.nextToggle -= dt;
    if (m.nextToggle > 0) continue;
    m.nextToggle = r.range(...G.toggleMs);
    if (disloyal(m)) {
      quitGuild(g, m);
      continue;
    }
    const was = m.online;
    m.online = r.chance(onlineShare(g, m));
    if (m.online === was) continue;
    const e = m.gender === 'f' ? 'e' : '';
    if (founded(g)) g.say(tr`[Guilde] ${m.name} s’est ${m.online ? tr('connecté') : tr('déconnecté')}${e}.`, 'guild', 'guild');
    g.touch('guild');
  }
}

/**
 * The companion's comings and goings in the zone group, between two steps (the road's `wait` or `rest`): back with the
 * hero once online and free (and a place in the group), away once logged off or in a dungeon of their own.
 */
function companionWalk(g: Game): void {
  if (g.mode !== 'zone' || (g.zone.phase !== 'wait' && g.zone.phase !== 'rest')) return;
  const c = g.companion();
  if (!c) return;
  const k = g.group.findIndex((x) => !x.me && x.name === c.name);
  if (roadReady(c)) {
    if (k >= 0 || g.group.length >= CONFIG.zone.party.max) return;
    g.group.push(companionMate(c));
    // Back in the group, they take their posture again: a real cast (pet.ts queueMateCast).
    g.unposed.add(c.name);
    g.say(tr`${c.name} est de retour.`, 'guild', 'guild');
    g.touch('party');
  } else if (k >= 0) {
    g.group.splice(k, 1);
    // A sulker still in the group goes without a line (their leave said it).
    if (!available(c)) g.say(c.busy ? tr`[Groupe] ${c.name} : go ${c.busy.what}, je reviens !` : tr`[Groupe] ${c.name} : je dois y aller, à plus !`, 'party');
    g.touch('party');
  }
}

/**
 * The hero's name reaches the guild: every member's loyalty drifts by the hero's rank (rep.ranks[].loyalty,
 * per hour of game time), 0..100; under warnBelowLoyalty they say so once (again after they were back over it): a
 * member of the founded guild in the guild's chat, a recruit in a whisper.
 */
function drift(g: Game, dt: number): void {
  const d0 = (heroRank(g).loyalty * dt) / 3_600_000;
  for (const m of g.members) {
    // A loyal one is never moved DOWN by the hero's name; the first time it would have, the guild sees it.
    const loyal = d0 < 0 && m.traits.includes('loyal');
    if (loyal) knowMember(g, m, 'loyal');
    const d = loyal ? 0 : d0;
    if (d) m.loyalty = clamp(m.loyalty + d, 0, 100);
    if (m.loyalty >= G.warnBelowLoyalty) {
      if (m.warned) m.warned = false;
      continue;
    }
    if (m.warned) continue;
    m.warned = true;
    const line = g.rng.guild.pick(g.content.barks.loyaltyWarn);
    g.say(founded(g) ? tr`[Guilde] ${m.name} : ${line}` : tr`${m.name} te chuchote : ${line}`, 'guild', 'guild');
    g.touch('guild');
  }
}

/**
 * The own climb: every own.xpTickMs of game time (so the 4 decimals of MemberSave.xp hold), each member
 * online gains their pace over the target pace's minutes at their level (scale.ts minutesPerLevel) a minute, up to the
 * level cap; the founded guild's level-ups in one line of the guild's chat (the recruits' quietly). Not those with the hero
 * (walking with them, seated in their queue, run or raid): they earn the XP of what they share with the hero (sharedXp).
 */
function ownXp(g: Game, dt: number, seats: ReadonlySet<string>): void {
  g.guildXpIn -= dt;
  if (g.guildXpIn > 0) return;
  g.guildXpIn += OWN.xpTickMs;
  artisanTick(g, OWN.xpTickMs / 60_000);
  const all = g.members;
  if (!all.length) return;
  roadFinds(g, all);
  const mins = OWN.xpTickMs / 60_000;
  const up: GuildMember[] = [];
  let any = false;
  for (const m of all) {
    if (!m.online || m.level >= CONFIG.levels.max || seats.has(m.name) || walking(g, m)) continue;
    any = true;
    if (memberGain(m, (paceOf(m) * mins) / minutesPerLevel(m.level), g.content) && founded(g)) up.push(m);
  }
  if (!any) return;
  sayLevels(g, up);
  syncLevels(g);
  g.touch('guild');
  if (up.length) g.touch('save', 'party');
}

/* ---------- the members' gear: what they find, and what they wear ---------- */

/**
 * The chance a member finds an item this tick: CONFIG.guild.gear.find.rate × their pace × how far behind the curve they are
 * (the shortfall of their average level × quality against the target, over `full`, at most `boost` times); 0 once ahead.
 */
export function findChance(g: Game, m: GuildMember): number {
  const st = memberStanding(g.content, m);
  const F = GG.find;
  // Their skill and their tags (a reroll finds faster, a casual slower) move how fast they find.
  const k = (1 + (CONFIG.mastery.find.rate * ((m.mastery ?? masteryOf(m.name, m.traits)) - 50)) / 50) * tagProduct(m.traits, 'find');
  return st.target > 0 ? k * F.rate * paceOf(m) * clamp((st.target - st.avg) / st.target / F.full, 0, F.boost) : 0;
}

const RANK: Readonly<Record<Quality, number>> = { gray: 0, white: 1, green: 2, blue: 3, purple: 4 };

/**
 * A member puts an item of the world on when it is an upgrade (mate-gear.ts wearOn): their gear and score change, and the
 * copies of them in the hero's group, run or raid follow (syncLevels). Returns whether they did.
 */
export function equipMember(g: Game, m: GuildMember, it: Item): boolean {
  // Rank gear is bound to the hero's grade: a member never wears it (a member's gear is a stand-in score, they buy nothing at the quartermaster).
  if (itemRank(g.content, it.id) > 0) {
    g.say(tr('Cet objet est lié à ton grade.'), 'red');
    return false;
  }
  const who = { name: m.name, cls: m.cls, role: m.role, level: m.level };
  if (!wearOn(g.content, who, memberGear(g.content, m), it)) return false;
  refreshGs(g.content, m);
  syncLevels(g);
  g.touch('guild', 'save');
  return true;
}

/** « Thalorik a trouvé : [item] » in the guild's chat: a blue or better, a guild member's, at most one line per gap of game time. */
function sayFound(g: Game, m: GuildMember, it: Item, verb: string): void {
  if (!founded(g) || RANK[it.quality] < RANK[GG.say.minQuality] || g.time - g.guildFindAt < GG.say.gapMs) return;
  g.guildFindAt = g.time;
  g.say(msg`[Guilde] ${m.name} a ${verb} : ${it}`, 'guild', 'guild');
}

/** A member plays on their end: they may find an item, wearing it when it is an upgrade (the tick of the own climb). */
function roadFinds(g: Game, all: readonly GuildMember[]): void {
  const r = g.rng.guild;
  for (const m of all) {
    if (!m.online) continue;
    const p = findChance(g, m);
    if (!(p > 0) || !r.chance(p)) continue;
    const it = findGear(g.content, { name: m.name, cls: m.cls, role: m.role, level: m.level }, memberGear(g.content, m), r);
    if (it && equipMember(g, m, it)) sayFound(g, m, it, tr('trouvé'));
  }
}


/** How far a level is from a dungeon's band, as fitsOwn reads it (0 inside). */
const ownGap = (d: DungeonDef, level: number): number => Math.max(d.minLevel - CONFIG.queue.lockMargin - level, level - d.maxLevel - CONFIG.queue.randomMaxMargin, 0);

/** The dungeon a member of that level runs on their own: one that fits (fitsOwn), else one of the closest band; null when the world has none. */
export function ownDungeon(g: Game, r: Rng, level: number): DungeonDef | null {
  // (A dungeon made for more than five, Upper Blackrock Spire's ten, is never one of the guild's own runs of a few members.)
  const all = g.content.dungeons.filter((d) => (d.size ?? 5) <= 5);
  if (!all.length) return null;
  const ok = all.filter((d) => fitsOwn(d, level));
  if (ok.length) return r.pick(ok);
  const best = Math.min(...all.map((d) => ownGap(d, level)));
  return r.pick(all.filter((d) => ownGap(d, level) === best));
}

/** « Bouclidur », « Bouclidur et Lumifoi », « Bouclidur, Lumifoi et Pyrofou ». */
const andList = (names: readonly string[]): string => (names.length > 1 ? tr`${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? ''));

/** The members free for a dungeon of their own: online, not in one, not seated with the hero, not walking with them. */
const idleMembers = (g: Game, seats: ReadonlySet<string>): GuildMember[] => g.members.filter((m) => available(m) && !seats.has(m.name) && !walking(g, m));

/**
 * The guild's own runs (founded guild only: the recruits never run). Those over roll the dungeon's real boss tables (ownLoot), with
 * a line from the first. A guild timer, own.everyMs over the idle count, starts the next one: a leader drawn among the
 * idle, and up to own.mates idle members whose level fits the same dungeon, busy for own.runMs. The countdown follows the
 * idle count (g.guildRunIdle): rescaled when it changes, so a roster that grows (or empties into the hero's seats) runs
 * at its own rate, not at the rate drawn when the timer was set (a guild founded with five waited an hour for its first).
 */
function ownRuns(g: Game, dt: number, seats: ReadonlySet<string>): void {
  if (!g.player.guild.founded || !g.members.length) return;
  const r = g.rng.guild;
  const over: Array<NonNullable<GuildMember['busy']>> = [];
  for (const m of g.members) {
    if (m.busy && g.time >= m.busy.until && !over.includes(m.busy)) over.push(m.busy);
  }
  for (const b of over) {
    const group = g.members.filter((m) => m.busy === b);
    for (const m of group) delete m.busy;
    if (b.farm) {
      // A farming run: the loot first, so the line can count the pieces worn.
      const worn = ownLoot(g, group, b.what, true);
      g.say(tr`[Guilde] ${group[0].name} : ${b.what} nettoyé, gg !${worn ? ` (${worn} ${worn > 1 ? tr('pièces équipées') : tr('pièce équipée')})` : ''}`, 'guild', 'guild');
    } else {
      g.say(tr`[Guilde] ${group[0].name} : ${b.what} nettoyé, gg !`, 'guild', 'guild');
      ownLoot(g, group, b.what);
    }
    g.touch('guild', 'save');
  }
  const idle = idleMembers(g, seats);
  const n = Math.max(1, idle.length);
  const next = () => r.range(...OWN.everyMs) / n;
  if (g.guildRunIn === null) {
    g.guildRunIn = next();
    g.guildRunIdle = n;
    return;
  }
  if (n !== g.guildRunIdle) {
    g.guildRunIn *= g.guildRunIdle / n;
    g.guildRunIdle = n;
  }
  g.guildRunIn -= dt;
  if (g.guildRunIn > 0) return;
  if (idle.length) startOwnRun(g, idle);
  g.guildRunIn = next();
}

/**
 * What a dungeon of their own dropped: each boss rolls its real table once (loot-table.ts rollLoot, the guild's stream), and a
 * piece of gear goes to one of the `own.seats` of the group, the members' seats being the first (the others are people the
 * guild doesn't know). The member wears it when it is an upgrade; a purple is skipped (the epics are the raid's).
 */
function ownLoot(g: Game, group: readonly GuildMember[], what: string, farm = false): number {
  const d = g.content.dungeons.find((x) => x.name === what);
  if (!d) return 0;
  let worn = 0;
  const r = g.rng.guild;
  // The members' faction is the hero's: the rows' side conditions are met with it, the rest (a skill, an item, a quest) by nobody.
  const looter = sideLooter(g.content, heroSide(g));
  // A group's bosses: the one this run draws (the draw takes the stream only where the dungeon has one).
  const out = d.draws?.length ? drawnOut(d, r.int(1e9)) : null;
  for (const [i, boss] of d.bosses.entries()) {
    if (out?.has(i)) continue;
    for (const drop of rollLoot(r, g.content, boss.loot, looter)) {
      const t = g.content.items[drop.id];
      if (!t?.slot || isCosmetic(t) || t.quality === 'purple') continue;
      // A farming run: a Need roll among the members the piece upgrades (a stranger's when none needs it).
      const m = farm ? needWinner(g.content, group, { ...t, id: drop.id }, r) : group[r.int(OWN.seats)];
      const it = m && itemOf(g.content, m.name, drop.id);
      if (it && equipMember(g, m, it)) {
        worn++;
        sayFound(g, m, it, tr('obtenu'));
      }
    }
  }
  return worn;
}

/** A member leads a dungeon of their own with up to own.mates idle members of a level for it (ownDungeon). */
function startOwnRun(g: Game, idle: readonly GuildMember[]): void {
  const r = g.rng.guild;
  const lead = r.pick(idle);
  // At the cap the run farms: up to farm.mates idle 60s, the dungeon with the most for them to gain (else a random one).
  const farm = lead.level >= CONFIG.levels.max;
  let d: DungeonDef | null;
  let mates: GuildMember[];
  if (farm) {
    mates = r.shuffle(idle.filter((m) => m !== lead && m.level >= CONFIG.levels.max)).slice(0, OWN.farm.mates);
    d = farmDungeon(g, r, [lead, ...mates]) ?? ownDungeon(g, r, lead.level);
    if (!d) return;
  } else {
    d = ownDungeon(g, r, lead.level);
    if (!d) return;
    const dj = d;
    mates = r.shuffle(idle.filter((m) => m !== lead && fitsOwn(dj, m.level))).slice(0, OWN.mates);
  }
  // One object for the group: its end is said once.
  const busy = { until: g.time + r.range(...OWN.runMs), what: d.name, ...(farm ? { farm: true } : {}) };
  for (const m of [lead, ...mates]) m.busy = busy;
  g.say(tr`[Guilde] ${lead.name} : go ${d.name}${mates.length ? tr` avec ${andList(mates.map((m) => m.name))}` : ''}, à toute !`, 'guild', 'guild');
  g.touch('guild');
}

/* ---------- levels in a group with the hero ---------- */

/**
 * A share of a dungeon's XP by the group's levels (WoW's rule): `of` × n / Σ levels, the hero's by default, a mate
 * without a level at the hero's (a 60 among four 18s: the hero's 90/132, −32 %; members under the hero raise it).
 */
export function xpSplit(hero: number, mates: ReadonlyArray<Pick<Mate, 'level' | 'me'>>, of: number = hero): number {
  if (!mates.length) return 1;
  const sum = mates.reduce((s, m) => s + (m.me ? hero : (m.level ?? hero)), 0);
  return (of * mates.length) / Math.max(1, sum);
}

/**
 * The group's highest member when a monster of that level is gray to them and not to everyone (Classic's rule: the
 * others then earn half, CONFIG.levels.grayGroup), else null. `mates` are those standing at the kill, a mate without
 * a level at the hero's (a 60 with a 39 hero on a 39's monster: the 60).
 */
export function grayTop<M extends Pick<Mate, 'level' | 'me'>>(hero: number, mates: readonly M[], mob: number): M | null {
  const lv = (m: M) => (m.me ? hero : (m.level ?? hero));
  const top = mates.reduce<M | null>((a, m) => (!a || lv(m) > lv(a) ? m : a), null);
  if (!top || mob > grayLevel(lv(top))) return null;
  return mates.some((m) => mob > grayLevel(lv(m))) ? top : null;
}

/** The members' copies in the zone group and the run take their current level and gear (Mate.level, Mate.gear: copies by value). */
export function syncLevels(g: Game): void {
  for (const x of [...g.group, ...(g.run?.mates ?? []), ...(g.run?.raid?.others ?? g.run?.others ?? [])]) {
    if (x.me || (!x.guild && !x.comp)) continue;
    const m = g.member(x.name);
    if (!m) continue;
    x.level = m.level;
    if (m.gear) x.gear = { ...m.gear };
  }
}

/* ---------- the roster: its size, its places, and the registrar's prices ---------- */

/** How many members the roster holds (its tier's size). */
export const rosterSize = (g: Game): number => G.tiers[clamp(g.player.guild.tier, 0, G.tiers.length - 1)].size;

/** The most places members may take in a dungeon group (the companion's and the three bought ones). */
export const MAX_PLACES = 1 + G.places.length;

/** The charter's price as the hero pays it (rep.ts pricedFor). */
export const charterPrice = (g: Game): number => pricedFor(g, G.charter.price);

/** The next roster tier and its price as the hero pays it, or null at the largest. */
export function nextTier(g: Game): { size: number; price: number } | null {
  const t = G.tiers[g.player.guild.tier + 1];
  return t ? { size: t.size, price: pricedFor(g, t.price) } : null;
}

/** The next place's price as the hero pays it, or null with all four. */
export const placePrice = (g: Game): number | null => {
  const n = g.player.guild.places;
  return n < MAX_PLACES ? pricedFor(g, G.places[n - 1]) : null;
};

/** The registrar is at the Town: its purchases only happen while the Town window is open, like the innkeeper's. */
const TOWN = tr('Le registre des guildes est en ville : passe la nuit à l’auberge.');

/** Why the charter can't be bought now (null: it can). */
export function charterBlock(g: Game): string | null {
  const p = g.player;
  if (p.guild.founded) return tr('Ta guilde est déjà fondée.');
  const n = g.members.length;
  const S = G.charter.signatures;
  if (n < S) return tr`Il faut ${S} signatures sur la charte : ${n}/${S} recrues.`;
  if (p.gold < charterPrice(g)) return tr`Il te faut ${money(charterPrice(g))} pour la charte.`;
  if (!g.zone.shop) return TOWN;
  return null;
}

/** Why the next tier can't be bought now (null: it can). */
export function tierBlock(g: Game): string | null {
  const p = g.player;
  if (!p.guild.founded) return tr('Fonde d’abord ta guilde.');
  const t = nextTier(g);
  if (!t) return tr`Ta guilde a déjà sa plus grande taille (${rosterSize(g)} membres).`;
  if (p.gold < t.price) return tr`Il te faut ${money(t.price)} pour agrandir la guilde.`;
  if (!g.zone.shop) return TOWN;
  return null;
}

/** Why the next place can't be bought now (null: it can). */
export function placeBlock(g: Game): string | null {
  const p = g.player;
  if (!p.guild.founded) return tr('Fonde d’abord ta guilde.');
  const price = placePrice(g);
  if (price === null) return tr`Ta guilde a déjà ses ${MAX_PLACES} places de groupe.`;
  if (p.gold < price) return tr`Il te faut ${money(price)} pour cette place.`;
  if (!g.zone.shop) return TOWN;
  return null;
}

/** The charter (the `charter` command, at the Town): five recruits sign it and the guild is founded: they are its members already, never on trial. */
export function foundGuild(g: Game, weekId: string): boolean {
  const p = g.player;
  const why = charterBlock(g);
  if (why) {
    g.say(why, 'red', 'guild');
    return false;
  }
  const price = charterPrice(g);
  p.gold -= price;
  p.guild.founded = true;
  p.guild.foundedWeek = weekId.trim().slice(0, 40) || undefined;
  p.guild.places = clamp(p.guild.places, 1, MAX_PLACES);
  // The recruits signed the charter: they were never on trial, they are full members of the founded guild.
  const names = g.members.map((m) => m.name);
  g.say(tr`Tu achètes une charte de guilde (${money(price)}) : ${names.join(', ')} la signent et fondent « ${p.guild.name} » avec toi.`, 'guild', 'guild');
  g.emit({ type: 'guildFounded' });
  g.touch('guild', 'save', 'shop', 'hud', 'party', 'queue');
  return true;
}

/** « Agrandir la guilde » (the `buyTier` command, at the Town): the roster's next size. */
export function buyTier(g: Game): boolean {
  const p = g.player;
  const why = tierBlock(g);
  if (why) {
    g.say(why, 'red', 'guild');
    return false;
  }
  const t = nextTier(g)!;
  p.gold -= t.price;
  p.guild.tier++;
  g.say(tr`« ${p.guild.name} » peut maintenant compter ${t.size} membres (${money(t.price)}).`, 'guild', 'guild');
  g.touch('guild', 'save', 'shop', 'hud');
  return true;
}

/** « Une place de groupe » (the `buyPlace` command, at the Town): one more member may come along to a dungeon. */
export function buyPlace(g: Game): boolean {
  const p = g.player;
  const why = placeBlock(g);
  if (why) {
    g.say(why, 'red', 'guild');
    return false;
  }
  const price = placePrice(g)!;
  p.gold -= price;
  p.guild.places++;
  g.say(tr`Places de guilde dans tes groupes : ${p.guild.places}/${MAX_PLACES} (${money(price)}).`, 'guild', 'guild');
  g.touch('guild', 'save', 'shop', 'hud', 'queue');
  return true;
}

/**
 * What the registrar has new for the hero tonight, once a session each (zone.ts openShop opens the Town window on its
 * tab for it): the charter once five recruits and the gold are there, the next place once it is affordable, the next
 * tier once the roster is full and the gold is there. Null: nothing.
 */
export function registrarNews(g: Game): string | null {
  const p = g.player;
  if (!p.guild.founded) return g.members.length >= G.charter.signatures && p.gold >= charterPrice(g) ? 'charter' : null;
  const place = placePrice(g);
  if (place !== null && p.gold >= place) return `place:${p.guild.places + 1}`;
  const t = nextTier(g);
  if (t && g.members.length >= rosterSize(g) && p.gold >= t.price) return `tier:${p.guild.tier + 1}`;
  return null;
}

/**
 * The guild someone in the group wears, as « <name> » shows it: the hero's for the hero and their members once it is founded, a
 * stranger's own (sim/rivals.ts); none for a recruit before the charter (the guild has no name yet), a stranger without one, or a pet.
 */
export function guildTagOf(g: Game, m: Mate): string | undefined {
  if (m.me || m.guild) return g.player.guild.founded ? g.player.guild.name : undefined;
  return m.pet ? undefined : m.rivalGuild;
}

/* ---------- recruiting: a recruit of the guild-to-be before the charter, a member after ---------- */

/** Why nobody can be recruited now (null: someone can): a full roster, the first tier's size before the charter. */
export function recruitBlock(g: Game): string | null {
  const p = g.player;
  const size = rosterSize(g);
  if (g.members.length < size) return null;
  return p.guild.founded
    ? tr`« ${p.guild.name} » est pleine (${g.members.length}/${size}) : agrandis-la au registre de la ville.`
    : tr`Ta future guilde est complète (${g.members.length}/${size}) : fonde-la au registre de la ville.`;
}

/**
 * Whether « Recrutement » (settings.recruitPolicy) asks this teammate by itself: `all` anyone, `good` one whose good
 * tag the hero has seen (Mate.known, among KEPT_TRAITS: a carry is never recruited) and who showed no bad one (a `mixed`
 * tag, in CONFIG.tags.rules, counts for neither),
 * `manual` nobody (the player clicks). The caller checks the rest (recruitBlock, a ninja, another guild's, a member already).
 */
export function policyRecruits(policy: RecruitPolicy, m: Pick<Mate, 'known'>): boolean {
  if (policy === 'all') return true;
  if (policy !== 'good') return false;
  return m.known.some((t) => KEPT_TRAITS.includes(t) && isGoodTrait(t)) && !m.known.some(isBadTrait);
}

/**
 * A teammate says yes: a recruit of the guild-to-be before the charter, a guild member after (the caller checked recruitBlock). They keep
 * their good traits (KEPT_TRAITS), the level they have (the hero's for a road partner) and the gear they wear, made now
 * if they never fought (a unique person comes as they are); their pace is drawn in CONFIG.guild.pace. The first one
 * becomes the companion. Returns whether they joined.
 */
export function joinGuild(g: Game, m: Mate, fromZone: boolean): boolean {
  const p = g.player;
  if (g.member(m.name) || recruitBlock(g)) return false;
  const J = G.joinLoyalty;
  const level = clamp(m.level ?? p.level, 1, CONFIG.levels.max);
  const gear = { ...ensureGear(g, m) };
  const pace = Math.round(g.rng.guild.range(G.pace.min, G.pace.max) * 100) / 100;
  const gm: GuildMember = {
    name: m.name,
    cls: m.cls,
    race: m.race,
    gender: m.gender,
    role: m.role,
    level,
    loyalty: clamp(m.affinity != null ? m.affinity + J.bonus : J.fallback, J.min, J.max),
    gs: 0,
    gear,
    xp: 0,
    traits: m.traits.filter((t) => KEPT_TRAITS.includes(t)),
    mastery: mateMastery(g, m),
    known: [],
    dkp: 0,
    pace,
    // What they won with the hero as a stranger, they still have.
    ...(m.got?.length ? { got: m.got.slice(-CONFIG.loot.gotMax) } : {}),
    since: g.clock,
    // Once the guild is founded a recruit joins on trial (titularise); the recruits before the charter have none.
    ...(p.guild.founded ? { trial: true as const } : {}),
    online: true,
    nextToggle: G.newMemberToggleMs,
  };
  // Joining reveals the good tags, on top of what the hero had seen of them.
  gm.known = gm.traits.filter((t) => m.known.includes(t) || isGoodTrait(t) || OPEN_AT_JOIN.includes(t));
  refreshGs(g.content, gm);
  initCrafts(gm);
  const founded = p.guild.founded;
  p.guild.members.push(gm);
  // Someone who joined is no contact or applicant any more.
  p.guild.contacts = p.guild.contacts.filter((c) => c.name !== gm.name);
  p.guild.applicants = p.guild.applicants.filter((c) => c.name !== gm.name);
  // A former member invited again comes back with the note and the evaluation the hero had left on them.
  const back = p.guild.former.find((f) => f.name === gm.name);
  if (back) {
    if (back.note) gm.note = back.note;
    if (back.insight) gm.insight = back.insight;
    if (back.insightPvp) gm.insightPvp = back.insightPvp;
    p.guild.former = p.guild.former.filter((f) => f !== back);
  }
  stat(g, 'recruits');
  let extra = '';
  if (!p.companion) {
    p.companion = gm.name;
    extra = tr(' et t’accompagnera');
    if (fromZone && g.mode === 'zone' && g.group.length < CONFIG.zone.party.max) {
      g.group.push(companionMate(gm));
      g.unposed.add(gm.name);
      g.touch('party');
    }
  }
  const goods = gm.traits.filter(isGoodTrait);
  const good = goods.length ? ` (${goods.map((t) => g.content.traits[t]).join(', ')})` : '';
  g.say(founded ? tr`${gm.name}${good} rejoint « ${p.guild.name} »${extra}.` : tr`${gm.name}${good} rejoint ta future guilde${extra}.`, 'guild', 'guild');
  g.touch('guild', 'save');
  return true;
}

/* ---------- the guild's renown (the finder's reputation is the hero's; this one is the guild's) ---------- */

const RN = G.renown;

/** A Renommée total kept to the hundredth: the sim and the save's sanitizer round the same way, so a reload changes nothing. */
export const renownStep = (x: number): number => Math.round(x * 100) / 100;

/** A rank of the renown (CONFIG.guild.renown.ranks): its name, the points it begins at, the mastery it admits up to. */
export interface RenownRank {
  readonly name: string;
  readonly at: number;
  readonly mastery: number;
}
const RANKS: readonly RenownRank[] = RN.ranks;

/** The rank of the guild's renown: the last of CONFIG.guild.renown.ranks whose `at` is reached. */
export function renownRank(g: Game): RenownRank {
  const pts = g.player.guild.renown;
  let out = RANKS[0];
  for (const r of RANKS) if (pts >= r.at) out = r;
  return out;
}

/** The rank after the current one (what it admits is its `mastery`), or null at the top. */
export function nextRank(g: Game): RenownRank | null {
  return RANKS[RANKS.indexOf(renownRank(g)) + 1] ?? null;
}

const rankIndex = (g: Game): number => RANKS.indexOf(renownRank(g));

/** What a renown gain is: a JcE one (dungeon, raid) or a JcJ one (a battleground). */
export type RenownKind = 'pve' | 'pvp';

const MIND_SHARE = { pve: 0, hybrid: 0.5, pvp: 1 } as const;

/** A member's mind as a share, 0 (JcE) to 1 (JcJ): their two Maîtrises read through masteryMind. */
export function memberMind(m: Pick<GuildMember, 'name' | 'traits' | 'mastery' | 'pvpMastery'>): number {
  return MIND_SHARE[masteryMind(masteryOfMember(m, 'pve'), masteryOfMember(m, 'pvp'))];
}

/**
 * The guild's lean, 0 (all JcE) to 1 (all JcJ): the mean of the minds (masteryMind) of the hero and of every member who is not on
 * trial (the recruits before the charter count). Derived, never saved.
 */
export function guildLean(g: Game): number {
  const p = g.player;
  let sum = MIND_SHARE[masteryMind(p.mastery, p.pvpMastery)];
  let n = 1;
  for (const m of p.guild.members) {
    if (m.trial) continue;
    sum += memberMind(m);
    n++;
  }
  return sum / n;
}

/** The word of a lean: JcE, hybrid or JcJ. */
export function guildKind(s: number): 'pve' | 'hybrid' | 'pvp' {
  const w = RN.kind.words;
  return s < w[0] ? 'pve' : s > w[1] ? 'pvp' : 'hybrid';
}

/** The share of a base gain the guild earns at its lean. */
export function renownFactor(g: Game, kind: RenownKind): number {
  const s = guildLean(g);
  return kind === 'pve' ? Math.min(1, 1 + RN.kind.floor - s) : Math.min(1, RN.kind.floor + s);
}

/** A base gain at the guild's lean: not rounded (changeRenown keeps the store to the hundredth). */
export const renownPay = (g: Game, base: number, kind: RenownKind): number => base * renownFactor(g, kind);

/** The guild's renown in whole points: the one value the player reads (the store keeps the hundredths). */
export const renownPoints = (g: Game): number => Math.floor(g.player.guild.renown);

/** A renown gain paid per member present: `rate` × `count`, times the kind's factor (renownPay), not rounded. */
export const renownEvent = (g: Game, rate: number, count: number, what: string, kind: RenownKind): number =>
  changeRenown(g, rate * count, tr`${count} guildés, ${what}`, kind);

/** The seats the guild holds in a group: its titularised members (not the trials; the recruits of the guild-to-be count), and the hero (CONFIG.guild.renown.dungeonSeats). */
export const guildSeats = (g: Game, mates: readonly Mate[]): number => mates.filter((m) => !m.gone && (m.me || (m.guild && !g.member(m.name)?.trial))).length;

/**
 * The guild's renown moves (CONFIG.guild.renown), 0..max: a line in the guild's chat (« Renommée de la guilde : +10 (donjon de
 * guilde). »), and one in gold when the rank rises (a line when it falls). The recruits are the future guild: it counts before the
 * charter (« ta future guilde »). The store keeps the hundredths; a gain that moves no whole point prints no line. Returns the
 * change in whole points (what the line says), 0 when none.
 */
export function changeRenown(g: Game, points: number, why: string, kind?: RenownKind): number {
  if (kind && points > 0) points = renownPay(g, points, kind);
  const gd = g.player.guild;
  const was = rankIndex(g);
  const before = gd.renown;
  gd.renown = renownStep(clamp(before + points, 0, RN.max));
  if (gd.renown === before) return 0;
  const d = Math.floor(gd.renown) - Math.floor(before);
  if (!d) {
    g.touch('guild', 'save');
    return 0;
  }
  g.say(tr`Renommée de ${gd.founded ? tr('la guilde') : tr('ta future guilde')} : ${d > 0 ? '+' : '−'}${Math.abs(d)} (${why}).`, 'guild', 'guild');
  const now = rankIndex(g);
  if (now !== was) {
    const name = RANKS[now].name;
    const who = gd.founded ? tr`« ${gd.name} »` : tr('Ta future guilde');
    g.say(now > was ? tr`${who} est maintenant ${name}.` : tr`${who} n’est plus que ${name}.`, now > was ? 'gold' : 'red', 'guild');
  }
  g.touch('guild', 'save');
  return d;
}

/** Whether the current rank admits someone of that mastery (up to the rank's ceiling). */
export const renownAdmits = (g: Game, mastery: number): boolean => mastery <= renownRank(g).mastery;

/**
 * The Maîtrise the rank's ceiling judges (#276): the one the guild leans to, by `guildKind(guildLean(g))`: JcE for a JcE guild,
 * JcJ for a JcJ guild, the better of the two for a hybrid one. A guild with no member past trial has the hero's own lean.
 * Derived when asked, nothing is stored; it draws nothing.
 */
export function admissionMastery(g: Game, pve: number, pvp: number): number {
  const kind = guildKind(guildLean(g));
  return kind === 'pve' ? pve : kind === 'pvp' ? pvp : Math.max(pve, pvp);
}

/** Why the guild's renown does not admit this person (null: it does), on the Maîtrise the guild leans to (admissionMastery). Recruits before the charter, contacts and applicants are gated the same. */
export function renownRefusal(g: Game, m: Mate | ContactSave): string | null {
  const mastery = 'mastery' in m && m.mastery !== undefined ? m.mastery : masteryOf(m.name, m.traits);
  const pvp = 'pvpMastery' in m && typeof m.pvpMastery === 'number' ? m.pvpMastery : pvpMasteryOf(m.name);
  return renownAdmits(g, admissionMastery(g, mastery, pvp)) ? null : tr('ta guilde n’est pas assez renommée');
}

/* ---------- contacts ---------- */

/**
 * A guildless stranger the hero played with is kept as a contact (never a ninja, a carry, someone of another guild, a member): their level, the tags seen, the bosses fought together (added up) and why they said no. An old contact is updated. At most
 * CONFIG.guild.contacts.max, in order of arrival: the oldest goes first, those who declined for renown last. Returns whether kept.
 * `met` is a meeting (a run's end, a partner leaving the road): it is kept as the last one and counts once in `times`; a call
 * without it (a refusal within a run the end will count) only updates the rest.
 */
export function addContact(g: Game, m: Mate, extra: { why?: ContactSave['why']; bosses?: number; met?: { how: 'dungeon' | 'raid' | 'road'; where: string } } = {}): boolean {
  if (m.me || m.pet || m.guild || m.comp || m.rivalGuild) return false;
  if (m.traits.includes('ninja') || m.traits.includes('carry') || g.member(m.name) || g.player.guild.former.some((f) => f.name === m.name)) return false;
  const list = g.player.guild.contacts;
  const level = clamp(m.level ?? g.player.level, 1, CONFIG.levels.max);
  const seen = m.known.filter((t) => m.traits.includes(t));
  const old = list.find((c) => c.name === m.name);
  if (old) {
    old.level = level;
    for (const t of seen) if (!old.known.includes(t)) old.known.push(t);
    if (m.affinity != null) old.aff = Math.round(m.affinity);
    if (extra.bosses) old.bosses = (old.bosses ?? 0) + extra.bosses;
    if (extra.why) old.why = extra.why;
    if (extra.met) {
      old.met = { ...extra.met, at: g.clock };
      old.times = (old.times ?? 0) + 1;
    }
  } else {
    list.push({
      name: m.name, cls: m.cls, role: m.role, level, traits: [...m.traits], known: seen,
      ...(m.affinity != null ? { aff: Math.round(m.affinity) } : {}),
      ...(extra.bosses ? { bosses: extra.bosses } : {}),
      ...(extra.why ? { why: extra.why } : {}),
      ...(extra.met ? { met: { ...extra.met, at: g.clock }, times: 1 } : {}),
    });
    while (list.length > G.contacts.max) {
      const k = list.findIndex((c) => c.why !== 'renown');
      list.splice(k < 0 ? 0 : k, 1);
    }
  }
  g.touch('guild', 'save');
  return true;
}

/** A contact or an applicant as a Mate, to join (race and gender from the name, mastery from the name and the tags, the affinity they left with). */
export function contactMate(g: Game, c: ContactSave): Mate {
  return {
    name: c.name, cls: c.cls, ...mateLook(g.content, g.player.race, c.name, c.cls), role: c.role, traits: [...c.traits], known: [...c.known],
    hp: 100, mana: 100, mastery: masteryOf(c.name, c.traits), level: c.level, ...(c.aff != null ? { affinity: c.aff } : {}),
  };
}

/**
 * The chance a contact says yes: the road's recruit formula (CONFIG.guild.recruit, the hero's reputation and the affinity they left
 * with), × joinK for a hopper.
 */
export function contactChance(g: Game, c: ContactSave): number {
  const C = G.recruit;
  const aff = c.aff ?? CONFIG.zone.affinity.start;
  return clamp(joinK(c) * clamp((g.player.rep - C.repPivot) / C.repDiv + (aff - C.zone.pivot) / C.zone.div, C.min, C.max), C.min, C.max);
}

/**
 * « Inviter » on a contact or an applicant (the `inviteContact` command). A full list or roster first (its reason in the chat). An
 * applicant joins at once; a contact is refused by the renown (the line, `why: 'renown'`) or answers at contactChance, drawn on the social
 * stream (`why: 'declined'` for a no). Returns whether they joined.
 */
export function inviteContact(g: Game, name: string): boolean {
  const gd = g.player.guild;
  const app = gd.applicants.find((c) => c.name === name);
  const con = gd.contacts.find((c) => c.name === name);
  const c: ContactSave | undefined = app ?? con ?? gd.former.find((f) => f.name === name);
  if (!c) return false;
  const full = recruitBlock(g);
  if (full) {
    g.say(full, 'red', 'guild');
    return false;
  }
  if (app) return joinGuild(g, contactMate(g, app), false);
  const why = renownRefusal(g, c);
  if (why) {
    c.why = 'renown';
    g.say(tr`${c.name} décline : ${why}.`, 'red', 'guild');
    g.touch('guild', 'save');
    return false;
  }
  if (g.rng.social.chance(contactChance(g, c))) return joinGuild(g, contactMate(g, c), false);
  c.why = 'declined';
  g.say(tr`${c.name} a décliné ta demande.`, 'red', 'guild');
  g.touch('guild', 'save');
  return false;
}

/**
 * The player's note on a member or a former member (the `setMemberNote` command): trimmed, cut to CONFIG.guild.noteMax characters,
 * an empty one deletes it. False for a name the guild has neither. No chat line.
 */
export function setMemberNote(g: Game, name: string, note: string): boolean {
  const target: { note?: string } | undefined = g.member(name) ?? g.player.guild.former.find((f) => f.name === name);
  if (!target) return false;
  const clean = String(note ?? '').trim().slice(0, G.noteMax).trim();
  if (clean) target.note = clean;
  else delete target.note;
  g.touch('guild', 'save');
  return true;
}

/** « Oublier » a contact, an applicant or a former member. */
export function forgetContact(g: Game, name: string): boolean {
  const gd = g.player.guild;
  const n = gd.contacts.length + gd.applicants.length + gd.former.length;
  gd.contacts = gd.contacts.filter((c) => c.name !== name);
  gd.applicants = gd.applicants.filter((c) => c.name !== name);
  gd.former = gd.former.filter((f) => f.name !== name);
  if (gd.contacts.length + gd.applicants.length + gd.former.length === n) return false;
  g.touch('guild', 'save');
  return true;
}

/* ---------- applicants ---------- */

const ROLE_LIST: readonly Role[] = ['tank', 'heal', 'dps'];

/** The roles the roster (the hero included) lacks against a raid's shares (CONFIG.raid.roles), the most lacking first. */
export function missingRoles(g: Game): Role[] {
  const shares = CONFIG.raid.roles[40];
  const total = ROLE_LIST.reduce((s, r) => s + shares[r], 0);
  const roster = g.members;
  const n = roster.length + 1;
  const have = (r: Role) => roster.filter((m) => m.role === r).length + (g.hero.role === r ? 1 : 0);
  return ROLE_LIST.map((r) => ({ r, d: shares[r] / total - have(r) / n }))
    .filter((x) => x.d > 0)
    .sort((a, b) => b.d - a.d)
    .map((x) => x.r);
}

/** How many names are drawn for each renewal; the best `applicants.max` of them stay. */
const APPLICANT_DRAWS = 12;

/**
 * New applicants (every CONFIG.guild.applicants.everyMs of game time, applicantsClock): people looking for a guild, built like strangers
 * of the hero's level, from the social stream only (the role and the class; the name is the faction's next, no draw), their old tags
 * not rolled, the name's own added (hashTags). Twelve are drawn, the roles the roster lacks first; those the renown rank does not admit
 * are dropped, and the `max` kept lean on the best skill, within `window` points under the rank's ceiling first. Never a ninja or
 * someone in another guild. They replace the old applicants.
 */
export function refreshApplicants(g: Game): void {
  const A = G.applicants;
  const p = g.player;
  const r = g.rng.social;
  const side = raceById(g.content, p.race)?.faction ?? 'alliance';
  const used = new Set<string>([ME, p.name]);
  for (const m of [...g.group, ...(g.run?.mates ?? []), ...(g.run?.raid?.others ?? g.run?.others ?? [])]) used.add(m.name);
  for (const s of g.queue?.slots ?? []) if (s.who) used.add(s.who.name);
  for (const m of [...g.members, ...p.guild.contacts, ...p.guild.former]) used.add(m.name);
  const missing = missingRoles(g);
  const cands: Array<ContactSave & { mastery: number; pvp: number }> = [];
  for (let i = 0; i < APPLICANT_DRAWS; i++) {
    const role = missing.length && i < APPLICANT_DRAWS / 2 ? missing[i % missing.length] : r.pick(ROLE_LIST);
    const cls = r.pick(sideClasses(g.content, p.race, g.content.roleClasses[role]));
    const name = pickName(g, used);
    used.add(name);
    if (rivalGuild(g.content, name, side, p.level)) continue;
    const traits = hashTags(name, []);
    if (traits.includes('ninja')) continue;
    cands.push({ name, cls, role, level: p.level, traits, known: [], mastery: masteryOf(name, traits), pvp: pvpMasteryOf(name) });
  }
  const ceiling = renownRank(g).mastery;
  const lean = guildLean(g);
  const score = (c: (typeof cands)[number]): number => (1 - lean) * c.mastery + lean * c.pvp;
  const near = (c: (typeof cands)[number]): number => Number(score(c) >= ceiling - A.window);
  // The best skill the rank admits (within the window first) stay; the roles the roster lacks lead the list (a stable sort).
  const kept = cands
    .filter((c) => renownAdmits(g, admissionMastery(g, c.mastery, c.pvp)))
    .sort((a, b) => near(b) - near(a) || score(b) - score(a))
    .slice(0, A.max)
    .sort((a, b) => Number(missing.includes(b.role)) - Number(missing.includes(a.role)));
  p.guild.applicants = kept.map(({ mastery: _m, pvp: _p, ...c }) => c);
  if (kept.length) g.say(tr`[Guilde] ${kept.length > 1 ? tr`${kept.length} joueurs cherchent` : tr('Un joueur cherche')} une guilde : ${andList(kept.map((c) => c.name))}.`, 'guild', 'guild');
  g.touch('guild', 'save');
}

/** Applicants renew every everyMs of game time, once the guild is founded (the first time at once: applicantsIn starts at 0). */
function applicantsClock(g: Game, dt: number): void {
  const gd = g.player.guild;
  if (!gd.founded) return;
  gd.applicantsIn -= dt;
  if (gd.applicantsIn > 0) return;
  refreshApplicants(g);
  gd.applicantsIn = G.applicants.everyMs;
}

/* ---------- training ---------- */

const TR = G.training;
const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const trainLever = (m: Pick<GuildMember, 'traits'>, lever: 'trainTime' | 'trainGain'): number => {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  return m.traits.reduce((p, t) => p * (rules[t][lever] ?? 1), 1);
};

/** A member's true mastery (the saved one, else the name's). */
const masteryOfMember = (m: Pick<GuildMember, 'name' | 'traits' | 'mastery' | 'pvpMastery'>, kind: MasteryKind = 'pve'): number =>
  kind === 'pvp' ? m.pvpMastery ?? pvpMasteryOf(m.name) : m.mastery ?? masteryOf(m.name, m.traits);

/** The French name of a Maîtrise, for the lines. */
const kindWord = (kind: MasteryKind): string => (kind === 'pvp' ? tr('JcJ') : tr('JcE'));

/**
 * The mastery the hero reckons a member at (training's price and gain): the true one once known, else the middle of the range they
 * are told (masteryRange, whole), so neither gives the hidden value away.
 */
export function reckonedMastery(m: GuildMember, kind: MasteryKind = 'pve'): number {
  const v = masteryOfMember(m, kind);
  if (masteryKnown(m, kind)) return v;
  const [lo, hi] = masteryRange(m.name, v, kind);
  return Math.round((lo + hi) / 2);
}

/** The training's price in copper: base × k^((mastery − at) / per), at the hero's rank's rate (rep.ts pricedFor, as the registrar's). */
export const trainPrice = (g: Game, m: GuildMember, kind: MasteryKind = 'pve'): number => pricedFor(g, Math.round(TR.price.base * TR.price.k ** ((reckonedMastery(m, kind) - TR.price.at) / TR.price.per)));

/** The game ms a training takes them (CONFIG.guild.training.ms × their tags' trainTime). */
export const trainMs = (m: GuildMember): number => Math.round(TR.ms * trainLever(m, 'trainTime'));

/** The points it will give them: gain × (100 − mastery) / 50 × their tags' trainGain, to one decimal. */
export const trainGain = (m: GuildMember, kind: MasteryKind = 'pve'): number => round1(((TR.gain * (100 - reckonedMastery(m, kind))) / 50) * trainLever(m, 'trainGain'));

/** The trainings at once the guild's tier allows (CONFIG.guild.training.slots). */
export const trainSlots = (g: Game): number => TR.slots[clamp(g.player.guild.tier, 0, TR.slots.length - 1)];

/** The members at the trainer's now. */
export const inTraining = (g: Game): GuildMember[] => g.members.filter((m) => m.train);

/** Why a member can't be sent to train now (null: they can). */
export function trainBlock(g: Game, name: string, kind: MasteryKind = 'pve'): string | null {
  const m = g.member(name);
  if (!m) return tr('Ce n’est pas un membre de ta guilde.');
  if (!g.player.guild.founded) return tr('Fonde d’abord ta guilde.');
  if (['unknown', 'word'].includes(insightStage((kind === 'pvp' ? m.insightPvp : m.insight) ?? 0))) return tr`Évalue d’abord ${m.name} : il faut au moins une fourchette de sa maîtrise ${kindWord(kind)} pour choisir son entraînement.`;
  if (m.train) return tr`${m.name} est déjà à l’entraînement.`;
  if (seated(g, m.name)) return tr`${m.name} est avec toi : il ne peut pas partir s’entraîner.`;
  if (m.busy) return tr`${m.name} est en donjon (${m.busy.what}) : il ne peut pas partir s’entraîner.`;
  if (walking(g, m)) return tr`${m.name} marche avec toi : laisse-le derrière toi d’abord.`;
  if (inTraining(g).length >= trainSlots(g)) return tr`Les ${trainSlots(g)} places d’entraînement de ta guilde sont prises.`;
  const price = trainPrice(g, m, kind);
  if (g.player.gold < price) return tr`Il te faut ${money(price)} pour entraîner ${m.name}.`;
  return null;
}

/** « Entraîner » (the `trainMember` command): pays, and the member is away for trainMs. Returns whether it began. */
export function trainMember(g: Game, name: string, kind: MasteryKind = 'pve'): boolean {
  const why = trainBlock(g, name, kind);
  if (why) {
    g.say(why, 'red', 'guild');
    return false;
  }
  const m = g.member(name)!;
  const price = trainPrice(g, m, kind);
  g.player.gold -= price;
  m.train = { left: trainMs(m), gain: trainGain(m, kind), ...(kind === 'pvp' ? { kind } : {}) };
  g.say(tr`[Guilde] ${m.name} part à l’entraînement (${money(price)}).`, 'guild', 'guild');
  g.touch('guild', 'save', 'hud', 'queue');
  return true;
}

/** A training is over: the gain, capped at 99; a tryharder's or a slacker's training time shows them. `say`: the guild's chat lines. */
function finishTraining(g: Game, m: GuildMember, say: boolean): void {
  const t = m.train;
  if (!t) return;
  const kind: MasteryKind = t.kind === 'pvp' ? 'pvp' : 'pve';
  const before = masteryOfMember(m, kind);
  // Said with its number only when the hero knows it (a member away walks with nobody: the insight cannot have grown since they left).
  const knew = masteryKnown(m, kind);
  const after = Math.min(99, round2(before + t.gain));
  if (kind === 'pvp') m.pvpMastery = after;
  else m.mastery = after;
  delete m.train;
  m.trained = (m.trained ?? 0) + 1;
  const got = round2(after - before);
  if (say) {
    g.say(knew
      ? tr`[Guilde] ${m.name} revient de l’entraînement : maîtrise ${kindWord(kind)} ${Math.floor(after)} (+${String(got).replace('.', decimal())}).`
      : tr`[Guilde] ${m.name} revient de l’entraînement : sa maîtrise ${kindWord(kind)} a progressé.`, 'guild', 'guild');
  }
  for (const tag of ['tryhard', 'slacker'] as const) knowMember(g, m, tag, say);
  g.touch('guild', 'save', 'queue');
}

/** The trainings' clock, each tick. */
function trainingClock(g: Game, dt: number): void {
  for (const m of g.members) {
    if (!m.train) continue;
    m.train.left -= dt;
    if (m.train.left <= 0) finishTraining(g, m, true);
  }
}

/** The road sulks' clock, each tick: the time left counts down (the catch-up too) and the field goes at 0. */
function sulkClock(g: Game, dt: number): void {
  for (const m of g.members) {
    if (!m.sulk) continue;
    m.sulk -= dt;
    if (m.sulk <= 0) delete m.sulk;
  }
}

/* ---------- the members' own progress ---------- */

/**
 * A share of a level for a member (their own climb, guild.own; the absence's, guild.offline), up to the level
 * cap (past the hero's: they climb on their own). Returns whether they reached a new one. Given the `content`, a new level
 * updates their gear score (the armor they can wear changes with it).
 */
export function memberGain(m: GuildMember, frac: number, content?: Content): boolean {
  const top = CONFIG.levels.max;
  if (m.level >= top) {
    m.xp = 0;
    return false;
  }
  const was = m.level;
  m.xp += frac;
  while (m.xp >= 1 - 1e-9 && m.level < top) {
    m.xp = Math.max(0, m.xp - 1);
    m.level++;
  }
  if (m.level >= top) m.xp = 0;
  m.xp = Math.round(m.xp * 1e4) / 1e4;
  if (content && m.level > was) refreshGs(content, m);
  return m.level > was;
}

/**
 * XP points for a member, carried across levels like the hero's (player.ts gainXP), up to the level cap.
 * Unrounded: a kill at 59 is ≈ 2e-4 of a level, MemberSave.xp's 4 decimals would bend it. Returns whether they reached
 * a new level (and, given the `content`, updates their gear score like memberGain).
 */
export function memberPoints(m: GuildMember, points: number, content?: Content): boolean {
  const top = CONFIG.levels.max;
  const was = m.level;
  let left = Math.max(0, points);
  while (left > 0 && m.level < top) {
    const need = xpToLevel(m.level);
    const room = (1 - m.xp) * need;
    if (left < room) {
      m.xp += left / need;
      break;
    }
    left -= room;
    m.xp = 0;
    m.level++;
  }
  if (m.level >= top) m.xp = 0;
  if (content && m.level > was) refreshGs(content, m);
  return m.level > was;
}

/**
 * What a kill or a quest gives the members in it with the hero (Classic's rule: each one earns it at their
 * own level, so a monster gray to them gives them nothing and a quest under their level less): `points(level)` each, the
 * level-ups in the guild's chat. `mates` are those it counts for (the living ones at a kill), the hero among them or not.
 */
export function sharedXp(g: Game, mates: readonly Mate[], points: (level: number) => number): void {
  const up: GuildMember[] = [];
  let any = false;
  for (const x of mates) {
    if (x.me || x.gone || (!x.guild && !x.comp)) continue;
    const m = g.member(x.name);
    if (!m || m.level >= CONFIG.levels.max) continue;
    const pts = points(m.level);
    if (!(pts > 0)) continue;
    any = true;
    if (memberPoints(m, pts, g.content)) up.push(m);
  }
  if (!any) return;
  sayLevels(g, up);
  if (up.length) {
    syncLevels(g);
    g.touch('party');
  }
  g.touch('guild', 'save');
}

/** « Niveau supérieur : Bouclidur (19), Lumifoi (20) » in the guild's chat, for those who got one. */
export function sayLevels(g: Game, who: GuildMember[]): void {
  if (who.length) g.say(tr`[Guilde] Niveau supérieur : ${who.map((m) => `${m.name} (${m.level})`).join(', ')}.`, 'guild', 'guild');
}

/**
 * The guild while the player is away (sim/offline.ts catchUp): `hours` of the absence played give each member
 * but the companion (who walked with the hero, sharing their kills and quests) CONFIG.guild.offline.levelPerHour of a
 * level, up to the level cap, then play the hours' road finds (roadFinds' draw once a minute at their share of the time
 * online, so they catch up with the curve at their new level and stop once on it); quietly (no chat line, the catch-up's
 * summary says it). It comes on top of the catch-up's own play, which runs guildStep (their sessions, their own climb, runs
 * and finds). Returns the levels they gained.
 */
export function offlineMembers(g: Game, hours: number): number {
  if (!(hours > 0)) return 0;
  const O = G.offline;
  const r = g.rng.guild;
  const ticks = Math.floor((hours * 3_600_000) / OWN.xpTickMs);
  let levels = 0;
  for (const m of g.members) {
    if (m.train) {
      m.train.left -= hours * 3_600_000;
      if (m.train.left <= 0) finishTraining(g, m, false);
    }
  }
  for (const m of g.members) {
    if (m.name === g.player.companion) continue;
    const was = m.level;
    memberGain(m, hours * O.levelPerHour, g.content);
    levels += m.level - was;
    const online = onlineShare(g, m);
    for (let k = 0; k < ticks; k++) {
      const p = findChance(g, m) * online;
      if (!(p > 0)) break;
      if (!r.chance(p)) continue;
      const it = findGear(g.content, { name: m.name, cls: m.cls, role: m.role, level: m.level }, memberGear(g.content, m), r);
      if (it) equipMember(g, m, it);
    }
  }
  g.touch('guild', 'save');
  return levels;
}

/* ---------- the companion, kicks, the name ---------- */

/**
 * Why « Emmener » is greyed, or null: nobody logs on for the hero, so one the window shows as offline can't be called in.
 * « Laisser » always works, and one at the trainer's or in a dungeon of their own can be called in: they walk in once it is over.
 */
export function companionBlock(g: Game, name: string): string | null {
  const m = g.member(name);
  if (!m) return tr('Ce n’est pas un membre de ta guilde.');
  if (g.player.companion === m.name || m.online || m.train) return null;
  return tr`${m.name} est hors ligne : tu ne peux pas l’emmener.`;
}

export function toggleCompanion(g: Game, name: string): void {
  const p = g.player;
  const m = g.member(name);
  if (!m) return;
  const why = companionBlock(g, name);
  if (why) {
    g.say(why, 'red', 'guild');
    return;
  }
  p.companion = p.companion === m.name ? null : m.name;
  const where = founded(g) ? tr('en zone et en donjon') : tr('en zone');
  g.say(p.companion ? tr`${m.name} t’accompagnera ${where}.` : tr`${m.name} ne t’accompagne plus.`, 'guild', 'guild');
  if (g.mode === 'zone') {
    g.group = g.group.filter((x) => x.me || x.temp);
    const c = g.companion();
    if (c && roadReady(c) && g.group.length < CONFIG.zone.party.max) {
      g.group.push(companionMate(c));
      g.unposed.add(c.name);
    }
    g.touch('party');
  }
  g.touch('guild', 'save');
}

/** Takes a member off the roster: the companion no more, out of the zone group. Returns the list they were in. */
export function takeOff(g: Game, m: GuildMember): GuildMember[] | null {
  const p = g.player;
  const list = p.guild.members;
  if (!list.includes(m)) return null;
  list.splice(list.indexOf(m), 1);
  if (p.companion === m.name) p.companion = null;
  ordersOfGone(g, m.name);
  if (g.group.some((x) => !x.me && x.name === m.name)) {
    g.group = g.group.filter((x) => x.me || x.name !== m.name);
    g.touch('party');
  }
  return list;
}

/* ---------- the tags in the guild's life ---------- */

/** How much a person plays is no secret: casual and no-life are seen at joining (joinGuild adds them to `known`). */
const OPEN_AT_JOIN: readonly Trait[] = ['casual', 'nolife'];

/** Whether a tag keeps the person in the group through a wipe: a loyal one never leaves (`neverLeaves`), a casual one stays on a wipe (`staysOnWipe`). Dungeons and the road. */
export function stays(m: Pick<Mate, 'traits'>, onWipe: boolean): boolean {
  const rules: Readonly<Record<Trait, TagRule>> = CONFIG.tags.rules;
  return m.traits.some((t) => rules[t].neverLeaves || (onWipe && rules[t].staysOnWipe));
}

/** The chance a person leaves at, from a tag's lever: a guild member's (a recruit's, the companion's) is CONFIG.tags.memberLeaveK of it. */
export const leaveChance = (g: Game, m: Mate, base: number): number => (!m.me && (m.guild || m.comp) && g.member(m.name) ? base * CONFIG.tags.memberLeaveK : base);

/** The loyalty under which they leave on their own: CONFIG.guild.leaveBelowLoyalty, a hopper's own (CONFIG.tags.rules.hopper.leaveBelow). */
export const leaveFloor = (m: Pick<GuildMember, 'traits'>): number => (m.traits.includes('hopper') ? (CONFIG.tags.rules.hopper.leaveBelow ?? G.leaveBelowLoyalty) : G.leaveBelowLoyalty);

/** Disloyal enough to leave the guild on their own (a loyal one never does). */
export const disloyal = (m: Pick<GuildMember, 'traits' | 'loyalty'>): boolean => !m.traits.includes('loyal') && m.loyalty < leaveFloor(m);

/** The factor on a recruit chance of a hopper (CONFIG.tags.rules.hopper.joinK): 1 for everyone else. */
export const joinK = (m: Pick<Mate, 'traits'>): number => (m.traits.includes('hopper') ? (CONFIG.tags.rules.hopper.joinK ?? 1) : 1);

/**
 * The player learns a tag of a guild member: written on their saved record (`known`, absent meaning all seen),
 * with its line in the guild's chat unless `say` is false (the caller says it). Returns whether it was new. A tag they don't have
 * is no discovery.
 */
export function knowMember(g: Game, m: GuildMember, tag: Trait, say = true): boolean {
  if (!m.traits.includes(tag) || !m.known || m.known.includes(tag)) return false;
  m.known.push(tag);
  const line = g.content.barks.tagFound[tag];
  if (say && line) g.say(tr`[Guilde] ${line.replace('{who}', m.name)}`, 'guild', 'guild');
  g.touch('guild', 'save', 'party');
  return true;
}

const leftLoyalty = (member: GuildMember): void => {
  member.loyalty = clamp(member.loyalty + G.leaveRunLoyalty, 0, 100);
};

/**
 * A guild member leaves a run on their own (a tryharder after a wipe, a ragequitter): they lose
 * CONFIG.guild.leaveRunLoyalty. The one place a run's leaving reaches the guild.
 */
export function memberLeftRun(g: Game, member: GuildMember): void {
  leftLoyalty(member);
  changeRenown(g, G.renown.memberLeft, tr('départ d’un membre'));
  g.touch('guild', 'save');
}

/**
 * The companion leaves the road group for a tag (zone.ts zoneLeave): the same loyalty as a run's leave, no renown (the
 * road is not a guild run), and a sulk of CONFIG.guild.roadSulkMs of game time before the road takes them back.
 */
export function memberLeftRoad(g: Game, member: GuildMember): void {
  leftLoyalty(member);
  member.sulk = G.roadSulkMs;
  g.say(tr`${member.name} boude et reviendra plus tard.`, 'guild', 'guild');
  g.touch('guild', 'save');
}

/**
 * A run failed (a dungeon the group gives up, a raid night stopped on its tries): each hopper of the guild in it
 * loses CONFIG.tags.rules.hopper.failLoyalty, and the first time it costs them is seen. `mates` are those who were in it.
 */
export function runFailed(g: Game, mates: readonly Mate[]): void {
  const cost = CONFIG.tags.rules.hopper.failLoyalty ?? 0;
  for (const m of mates) {
    if (m.me || !m.traits.includes('hopper') || !(m.guild || m.comp)) continue;
    const gm = g.member(m.name);
    if (!gm) continue;
    gm.loyalty = clamp(gm.loyalty + cost, 0, 100);
    knowMember(g, gm, 'hopper');
    g.touch('guild', 'save');
  }
}

/**
 * A member leaves the guild on their own (their loyalty under leaveBelowLoyalty: at a
 * presence toggle, or after a run, run.ts backToZone).
 */
export function quitGuild(g: Game, m: GuildMember): void {
  const list = takeOff(g, m);
  if (!list) return;
  g.say(founded(g) ? tr`${m.name} a quitté la guilde.` : tr`${m.name} ne signera pas ta charte.`, 'red', 'guild');
  g.touch('guild', 'save', 'party', 'queue');
}

/** The participle of « titularisé(e) » as it agrees. */
const titularisé = (m: { gender: string }): string => (m.gender === 'f' ? tr('titularisée') : tr('titularisé'));

/** « Titulariser » a trial (the `titularise` command): a full member, `trial.promoteLoyalty` more loyal, said in the guild's chat. */
export function titularise(g: Game, name: string): boolean {
  const m = g.member(name);
  if (!m?.trial) return false;
  delete m.trial;
  m.loyalty = clamp(m.loyalty + G.trial.promoteLoyalty, 0, 100);
  g.say(tr`[Guilde] ${m.name} est ${titularisé(m)} dans « ${g.player.guild.name} ».`, 'guild', 'guild');
  g.touch('guild', 'save');
  return true;
}

/**
 * A person who left without the guild's charter holding them, kept in `Guild.former` (newest first, CONFIG.guild.former.max: the oldest
 * goes when full) with what the hero knew of them, so the hero can invite them again. They are no contact or applicant any more.
 */
function remember(g: Game, m: GuildMember, was: FormerSave['was']): void {
  const gd = g.player.guild;
  gd.contacts = gd.contacts.filter((c) => c.name !== m.name);
  gd.applicants = gd.applicants.filter((c) => c.name !== m.name);
  gd.former = gd.former.filter((f) => f.name !== m.name);
  gd.former.unshift({
    name: m.name, cls: m.cls, role: m.role, level: m.level, traits: [...m.traits], known: [...(m.known ?? m.traits)],
    ...(m.note ? { note: m.note } : {}), ...(m.insight ? { insight: m.insight } : {}), ...(m.insightPvp ? { insightPvp: m.insightPvp } : {}),
    left: g.clock, was,
  });
  gd.former.length = Math.min(gd.former.length, G.former.max);
}

/** « Rejeter » a trial (the `rejectTrial` command): free, they leave and are kept among the former members (« Anciens membres »). Only a trial. */
export function rejectTrial(g: Game, name: string): boolean {
  const m = g.member(name);
  if (!m?.trial) return false;
  if (!takeOff(g, m)) return false;
  remember(g, m, 'trial');
  g.say(tr`Tu as mis fin à l’essai de ${m.name}.`, 'red', 'guild');
  g.touch('guild', 'save', 'party', 'queue');
  return true;
}

/**
 * What excluding this titularised member would cost the guild's renown (CONFIG.guild.kick): `free` is the tag of theirs the hero has
 * seen that makes it free (a ninja is thrown out without drama), else `base` x 2^ceil(heat) points, `max` at most. The heat is
 * ceiled, not floored: it falls by 1 per `decayMs`, so a kick just made must still count as one until it has fully decayed.
 */
export function kickCost(g: Game, m: Pick<GuildMember, 'traits' | 'known'>): { points: number; free: Trait | null } {
  const K = G.kick;
  const seen = m.known ?? m.traits;
  const free = K.freeTags.find((t) => seen.includes(t) && m.traits.includes(t)) ?? null;
  if (free) return { points: 0, free };
  const heat = Math.max(0, g.player.guild.kickHeat ?? 0);
  return { points: Math.min(K.max, K.base * 2 ** Math.ceil(heat - 1e-9)), free: null };
}

/** The exclusions' heat falls by 1 per CONFIG.guild.kick.decayMs of game time; gone (not saved) once it is spent. */
function kickHeatDecay(g: Game, dt: number): void {
  const gd = g.player.guild;
  if (!gd.kickHeat) return;
  gd.kickHeat -= dt / G.kick.decayMs;
  if (gd.kickHeat <= 1e-6) delete gd.kickHeat;
}

/**
 * « Exclure » a member, or « Retirer » a recruit of the guild-to-be (free). A trial is rejected instead (rejectTrial: free). A titularised member of the founded
 * guild costs renown (kickCost) and heats the exclusions up, unless a tag of theirs makes it free.
 */
export function kickMember(g: Game, name: string): void {
  const member = g.member(name);
  if (member?.trial) {
    rejectTrial(g, name);
    return;
  }
  const m = member;
  const cost = member && g.player.guild.founded ? kickCost(g, member) : { points: 0, free: null };
  const list = m ? takeOff(g, m) : null;
  if (!m || !list) return;
  // A recruit removed before the charter is kept among the former members; an excluded member is gone.
  if (!g.player.guild.founded) remember(g, m, 'recruit');
  g.say(g.player.guild.founded ? tr`Tu as exclu ${m.name} de la guilde.` : tr`Tu as retiré ${m.name} de ta future guilde.`, 'red', 'guild');
  if (cost.points > 0) {
    changeRenown(g, -cost.points, tr('exclusion d’un membre'));
    g.player.guild.kickHeat = (g.player.guild.kickHeat ?? 0) + 1;
  }
  g.touch('guild', 'save');
}

/* ---------- the evaluation: learning a member's mastery by playing with them ---------- */

const AU = G.audit;

/** The members under evaluation now. */
export const auditing = (g: Game): GuildMember[] => g.members.filter((m) => m.audit);

/** Why this person can't be evaluated now (null: they can, or they already are and « Arrêter l’évaluation » applies). */
export function auditBlock(g: Game, name: string): string | null {
  const m = g.member(name);
  if (!m) return tr('Ce n’est pas un membre de ta guilde.');
  if (m.audit) return null;
  if (masteryKnown(m)) return tr`Tu connais déjà sa maîtrise JcE : sa maîtrise JcJ se découvre en combattant des joueurs avec ${m.gender === 'f' ? tr('elle') : tr('lui')}.`;
  if (auditing(g).length >= AU.slots) return tr`Les ${AU.slots} évaluations sont prises.`;
  return null;
}

/** « Évaluer » / « Arrêter l’évaluation » (the `toggleAudit` command): starts it, or stops it keeping what was learnt. */
export function toggleAudit(g: Game, name: string): boolean {
  const m = g.member(name);
  const why = auditBlock(g, name);
  if (why || !m) {
    g.say(why ?? tr('Ce n’est pas un membre de ta guilde.'), 'red', 'guild');
    return false;
  }
  if (m.audit) {
    delete m.audit;
    g.say(tr`[Guilde] Tu arrêtes d’évaluer ${m.name}.`, 'guild', 'guild');
  } else {
    m.audit = true;
    g.say(tr`[Guilde] Tu évalues ${m.name} : joue avec ${m.gender === 'f' ? tr('elle') : tr('lui')} pour connaître sa maîtrise.`, 'guild', 'guild');
  }
  g.touch('guild', 'save', 'party');
  return true;
}

/** On the road: each person under evaluation walking in the hero's zone group learns audit.roadPerMin per minute of game time. */
function roadInsight(g: Game, dt: number): void {
  if (g.mode !== 'zone') return;
  for (const m of g.members) if (m.audit && walking(g, m)) gainInsight(g, m, (AU.roadPerMin * dt) / 60_000);
}

export function renameGuild(g: Game, raw: string): void {
  const name = raw.trim().slice(0, G.nameMax) || g.content.guildDefaultName;
  g.player.guild.name = name;
  g.say(tr`Ta guilde s’appelle désormais « ${name} ».`, 'guild', 'guild');
  g.touch('guild', 'save');
}
