/*
 * The guild calendar (issue #7): raid nights planned on real dates. Pure: the instants and the local offset come in through
 * journaled commands, the sim never reads the wall clock or the machine's time zone.
 */

/** The ISO week of the local date `ms + tzMin × 60 000`, « 2026-W43 » (weeks start on Monday; the week of the year's first Thursday is W01). */
export function isoWeekAt(ms: number, tzMin: number): string {
  const d = new Date(ms + tzMin * 60_000);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
