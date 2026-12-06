/**
 * The guild calendar (sim/calendar.ts, issue #7): raid nights planned on real dates. Every number is invented (Classic Era has no calendar)
 * and recorded in docs/design/balance.md.
 */
export const calendar = {
  /** An event's window: 3 h, a Classic raid night. The signed-up members are online for it. */
  windowMs: 3 * 3_600_000,
  /** The members connect this long before the event's hour: the time the invites take. */
  leadMs: 10 * 60_000,
  /** How far ahead an event can be planned: 4 weeks. */
  aheadDays: 28,
  /** A past event stays on the grid this long, then is pruned. */
  keepMs: 14 * 86_400_000,
  /** The most events kept in the list. */
  maxEvents: 40,
  /**
   * A member's events a week: the `nolife` tag 4, `tryhard` 3, `casual` 1, else by the pace (CONFIG.guild.pace runs 0.6 to 1.4):
   * under `paceLow` 1, from `paceHigh` 3, else 2.
   */
  budget: { casual: 1, low: 1, base: 2, high: 3, tryhard: 3, nolife: 4, paceLow: 0.8, paceHigh: 1.2 },
  /** The chance a member with budget left signs: `base` + `perLoyalty` × loyalty, at most `max` (0.8 at loyalty 60, ≈ 31 of 40). */
  sign: { base: 0.4, perLoyalty: 1 / 150, max: 0.95 },
  /** The mind's factor on the sign chance (invented): a battleground night × min(1, base + s), a raid night × min(1, 1 + base − s), s = 0 PvE, 0.5 hybrid, 1 PvP. */
  mind: { base: 0.5 },
  /** The most nights past the 8 h cap an absence plays (invented). */
  awayNights: 3,
  /** The bar a night's catch-up is read against in the report, ms (invented; no code gates on it). */
  awayBarMs: 10_000,
  /** The most guildmates kept in a night's result (invented). */
  cameMax: 40,
} as const;
