import type { Content } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { fnv1a } from './rng.ts';
import { curve } from './scale.ts';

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
