import { tr } from '../i18n/index.ts';
import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { fnv1a } from './rng.ts';
import type { Game } from './game.ts';
import type { GuildMember } from './types.ts';
import { heroSide } from './loot-conditions.ts';
import { curve } from './scale.ts';
import { disloyal, available, leaveFloor, seatedNames, takeOff } from './guild.ts';
import { clamp, money } from './text.ts';

/*
 * The world's other guilds. Some of the players the hero meets already belong to one: « <Les Veilleurs> » over their head and on
 * their Inspect window, and no invitation can take them from it. Which guild is a function of the person's name, like their face
 * and their gear (hero.ts mateLook, mate-gear.ts generateGear): no draw of a stream and nothing in the save.
 */

const unit = (s: string): number => fnv1a(s) / 2 ** 32;

/**
 * The guild of someone of a faction (an id of the base's), or undefined: they are in one at CONFIG.guild.rivals.share of `level`.
 * The draw squared makes the top of the list the guilds met most, as a server has its few big ones.
 */
export function rivalGuild(content: Content, name: string, side: string, level: number): string | undefined {
  if (unit(`${name}:guilded`) >= curve(CONFIG.guild.rivals.share, level)) return undefined;
  const pool = content.rivalGuilds[side];
  if (!pool) throw new Error(`The faction ${side} has no guilds in the base`);
  return pool[Math.floor(unit(`${name}:guild`) ** 2 * pool.length)];
}

/** Days since 1970-01-01 of a civil date (proleptic Gregorian), in integer arithmetic: the sim never reads a `Date`. */
function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/**
 * A week id as a number of weeks, to subtract two. A digits-only id (the headless `gameWeek`) is its number; « YYYY-Www » (an ISO week,
 * `isoWeek` in ui/raid.ts) is its Monday in weeks since the epoch's first Monday (1970-01-05). Anything else is null.
 */
export function weekOrdinal(weekId: string): number | null {
  if (/^\d+$/.test(weekId)) return Number(weekId);
  const m = /^(\d{4})-W(\d{2})$/.exec(weekId);
  if (!m) return null;
  const y = Number(m[1]);
  const w = Number(m[2]);
  if (w < 1 || w > 53) return null;
  const jan4 = daysFromCivil(y, 1, 4);
  // 1970-01-01 was a Thursday: (days + 3) mod 7 counts from Monday.
  const monday = jan4 - (((jan4 + 3) % 7) + 7) % 7 + 7 * (w - 1);
  return (monday - 4) / 7;
}

/** The weeks from `from` to `now`, at least 0; 0 when either is unknown or the two ids are not of the same format. */
export function weeksSince(from: string | undefined, now: string): number {
  if (!from) return 0;
  if (/^\d+$/.test(from) !== /^\d+$/.test(now)) return 0;
  const a = weekOrdinal(from);
  const b = weekOrdinal(now);
  return a === null || b === null ? 0 : Math.max(0, b - a);
}

/** A boss slot of a raid's progression: the bosses a run fights, a draw group being one slot (named by its first boss). */
export interface BossSlot { raidId: string; refs: number[]; name: string }

const progressionCache = new WeakMap<Content, BossSlot[]>();

/** Every fought boss slot of every raid, in `content.raids` order and, in a raid, by the first boss of each slot. */
export function progression(content: Content): BossSlot[] {
  const hit = progressionCache.get(content);
  if (hit) return hit;
  const out: BossSlot[] = [];
  for (const raid of content.raids) {
    const seen = new Set<number>();
    raid.bosses.forEach((_, i) => {
      if (seen.has(i)) return;
      const group = raid.draws?.find((d) => d.includes(i));
      const refs = group ? [...group].sort((x, y) => x - y) : [i];
      refs.forEach((r) => seen.add(r));
      out.push({ raidId: raid.id, refs, name: raid.bosses[refs[0]].name });
    });
  }
  progressionCache.set(content, out);
  return out;
}

/** Bosses a week of a rival guild: top / (1 + i / mid) from its place `i` of the faction's `n`, with a jitter from its name, never above the top's. */
export function rivalRate(content: Content, side: string, guild: string): number {
  const pool = content.rivalGuilds[side] ?? [];
  const i = Math.max(0, pool.indexOf(guild));
  const P = CONFIG.rivals.pace;
  const mid = (pool.length - 1) / 2;
  const base = mid > 0 ? P.top / (1 + i / mid) : P.top;
  return Math.min(P.top, base * (1 + (unit(`${guild}:pace`) * 2 - 1) * P.jitter));
}

/** The bosses a rival guild has down `w` weeks after the hero's guild was founded. */
export function rivalBosses(content: Content, side: string, guild: string, w: number): number {
  return Math.min(progression(content).length, Math.floor(rivalRate(content, side, guild) * Math.max(0, w)));
}

/** The smallest week a rival guild has `n` bosses down. */
function weekReaching(rate: number, n: number): number {
  let w = Math.ceil(n / rate);
  while (Math.floor(rate * w) < n) w++;
  while (w > 0 && Math.floor(rate * (w - 1)) >= n) w--;
  return w;
}

/** The smallest week a rival reaches slot `k + 1` (slot `k` down), and which rival (the earlier of the list on a tie). */
export function rivalFirstWeek(content: Content, side: string, k: number): { week: number; guild: string } | null {
  let best: { week: number; guild: string } | null = null;
  for (const guild of content.rivalGuilds[side] ?? []) {
    const rate = rivalRate(content, side, guild);
    if (rate <= 0) continue;
    const week = weekReaching(rate, k + 1);
    if (!best || week < best.week) best = { week, guild };
  }
  return best;
}

const slotDown = (s: BossSlot, firsts: Record<string, string>): string | undefined => {
  for (const r of s.refs) if (firsts[`${s.raidId}:${r}`] !== undefined) return firsts[`${s.raidId}:${r}`];
  return undefined;
};

/** The slots the guild has down (any of whose refs is in `raidFirsts`). */
export function heroBosses(content: Content, firsts: Record<string, string>): number {
  return progression(content).filter((s) => slotDown(s, firsts) !== undefined).length;
}

/** The names of the slots the guild fell before any rival could have (its week since founding earlier than the rivals'). */
export function heroFirsts(content: Content, side: string, firsts: Record<string, string>, foundedWeek: string | undefined): string[] {
  const out: string[] = [];
  progression(content).forEach((s, k) => {
    const wk = slotDown(s, firsts);
    if (wk === undefined) return;
    const rival = rivalFirstWeek(content, side, k);
    if (!rival || weeksSince(foundedWeek, wk) < rival.week) out.push(s.name);
  });
  return out;
}

export interface RankRow { name: string; bosses: number; week: number; hero?: true; rank: number }

/**
 * The faction's ranking at `weekId`: the top `CONFIG.rivals.shown` rivals and the hero's guild (once founded), by bosses down, then the
 * earlier week the count was reached, then a rival before the hero's guild. The hero's guild below the top shows as an extra row with its rank.
 */
export function ranking(g: Game, weekId: string): RankRow[] {
  const gd = g.player.guild;
  const side = heroSide(g);
  const w = weeksSince(gd.foundedWeek, weekId);
  const rows: RankRow[] = (g.content.rivalGuilds[side] ?? []).map((name) => {
    const bosses = rivalBosses(g.content, side, name, w);
    return { name, bosses, week: bosses ? weekReaching(rivalRate(g.content, side, name), bosses) : 0, rank: 0 };
  });
  if (gd.founded) {
    const weeks = Object.values(gd.raidFirsts).map((x) => weeksSince(gd.foundedWeek, x));
    rows.push({ name: gd.name, bosses: heroBosses(g.content, gd.raidFirsts), week: weeks.length ? Math.max(...weeks) : 0, hero: true, rank: 0 });
  }
  rows.sort((a, b) => b.bosses - a.bosses || a.week - b.week || Number(!!a.hero) - Number(!!b.hero));
  rows.forEach((r, i) => (r.rank = i + 1));
  const hero = rows.find((r) => r.hero);
  // The `shown` best rivals and the hero's guild among them or, below them, as one more row, with its real rank.
  return rows.filter((r) => r === hero || rows.filter((x) => !x.hero).indexOf(r) < CONFIG.rivals.shown);
}

export interface GuildTier { raid: string; down: number; of: number }

/** A guild's progress by raid, and the names of the slots it was first on: what the Classement's pane shows. */
export function guildTiers(g: Game, name: string, weekId: string): { tiers: GuildTier[]; firsts: string[] } {
  const gd = g.player.guild;
  const side = heroSide(g);
  const prog = progression(g.content);
  const isHero = gd.founded && name === gd.name;
  const w = weeksSince(gd.foundedWeek, weekId);
  const count = (s: BossSlot, k: number): boolean =>
    isHero ? slotDown(s, gd.raidFirsts) !== undefined : k < rivalBosses(g.content, side, name, w);
  const tiers: GuildTier[] = g.content.raids.map((r) => {
    const slots = prog.map((s, k) => ({ s, k })).filter((x) => x.s.raidId === r.id);
    return { raid: r.name, down: slots.filter((x) => count(x.s, x.k)).length, of: slots.length };
  });
  return { tiers, firsts: isHero ? heroFirsts(g.content, side, gd.raidFirsts, gd.foundedWeek) : [] };
}

/**
 * A raid boss falls for the hero's guild: its first week is kept in `raidFirsts` (a later week's kill leaves it), and when the guild
 * is on that slot before any rival could have been (by the rivals' pace), the chat says so. No flag: the line is the whole reward.
 */
export function recordRaidFirst(g: Game, raidId: string, ref: number, weekId: string): void {
  const gd = g.player.guild;
  const key = `${raidId}:${ref}`;
  if (gd.raidFirsts[key] !== undefined) return;
  gd.raidFirsts[key] = weekId;
  const prog = progression(g.content);
  const k = prog.findIndex((s) => s.raidId === raidId && s.refs.includes(ref));
  if (k >= 0 && gd.founded) {
    const first = prog[k].refs.every((r) => r === ref || gd.raidFirsts[`${raidId}:${r}`] === undefined);
    const rival = rivalFirstWeek(g.content, heroSide(g), k);
    if (first && (!rival || weeksSince(gd.foundedWeek, weekId) < rival.week)) {
      g.say(tr`[Guilde] « ${gd.name} » : première de la faction à tomber ${prog[k].name} !`, 'gold', 'guild');
    }
  }
  g.touch('guild', 'save');
}

/* ---------- poaching ---------- */

const P = CONFIG.rivals.poach;

/** The loyalty under which a courted member leaves when the timer ends: the poach bar, never under their own floor. */
export const courtBar = (m: Pick<GuildMember, 'traits'>): number => Math.max(P.leaveBelow, leaveFloor(m));

/** The member goes to the rival guild: off the roster and the zone group, with no entry among the former members. */
function poached(g: Game, m: GuildMember, by: string, outcome: 'left'): void {
  if (!takeOff(g, m)) return;
  g.say(tr`${m.name} a rejoint « ${by} ».`, 'red', 'guild');
  g.emit({ type: 'poach', name: m.name, guild: by, outcome });
  g.touch('guild', 'save', 'party', 'queue');
}

/**
 * A rival guild courts the hero's members: nothing runs before the charter or with no member. Every `everyMs` one free member under
 * `below` loyalty is whispered an offer (a hopper leaves at once; the others decide within `decideMs`, the countdown waiting while
 * they are seated or away). The draws are the `rivals` stream's alone.
 */
export function poachStep(g: Game, dt: number): void {
  const gd = g.player.guild;
  if (!gd.founded || !gd.members.length) return;
  const c = gd.courtship;
  if (c) {
    const m = g.member(c.name);
    if (!m) {
      gd.courtship = null;
      g.touch('guild', 'save');
      return;
    }
    if (seatedNames(g).has(m.name) || m.busy) return;
    const shown = Math.ceil(c.left / 60_000);
    c.left -= dt;
    if (c.left > 0) {
      if (Math.ceil(c.left / 60_000) !== shown) g.touch('guild');
      return;
    }
    gd.courtship = null;
    if (!m.traits.includes('loyal') && m.loyalty < courtBar(m)) {
      poached(g, m, c.by, 'left');
    } else {
      g.say(tr`[Guilde] ${m.name} : je reste avec vous.`, 'guild', 'guild');
      g.emit({ type: 'poach', name: m.name, guild: c.by, outcome: c.talked ? 'kept' : 'stayed' });
    }
    g.touch('guild', 'save');
    return;
  }
  gd.poachIn -= dt;
  if (gd.poachIn > 0) return;
  gd.poachIn = P.everyMs;
  if (g.poachLeft === 0) return;
  const seats = seatedNames(g);
  const pool = gd.members.filter((m) => available(m) && !seats.has(m.name) && !m.traits.includes('loyal') && m.loyalty < P.below);
  if (!pool.length) return;
  const r = g.rng.rivals;
  const m = pool[r.int(pool.length)];
  const guilds = g.content.rivalGuilds[heroSide(g)];
  if (!guilds?.length) return;
  const by = guilds[Math.floor(r.next() ** 2 * guilds.length)];
  g.say(tr`${m.name} te chuchote : la guilde « ${by} » m’a fait une offre…`, 'guild', 'guild');
  if (typeof g.poachLeft === 'number') g.poachLeft -= 1;
  if (disloyal(m)) poached(g, m, by, 'left');
  else gd.courtship = { name: m.name, by, left: P.decideMs };
  g.touch('guild', 'save');
}

/** Why « Lui parler » refuses, or null when it can be done. */
export function talkBlock(g: Game): string | null {
  const c = g.player.guild.courtship;
  if (!c || !g.member(c.name)) return tr('Personne ne te courtise.');
  if (c.talked) return tr('Tu lui as déjà parlé.');
  if (g.player.gold < P.talkCost) return tr`Il te faut ${money(P.talkCost)}.`;
  return null;
}

/** « Lui parler » (the `talkCourted` command): once per courtship, for `talkCost`, `talkLoyalty` more loyal. */
export function talkCourted(g: Game): boolean {
  if (talkBlock(g)) return false;
  const c = g.player.guild.courtship!;
  const m = g.member(c.name)!;
  g.player.gold -= P.talkCost;
  m.loyalty = clamp(m.loyalty + P.talkLoyalty, 0, 100);
  c.talked = true;
  g.say(tr`Tu parles à ${m.name} : +${P.talkLoyalty} loyauté (${money(P.talkCost)}).`, 'guild', 'guild');
  g.touch('guild', 'save', 'inventory');
  return true;
}
