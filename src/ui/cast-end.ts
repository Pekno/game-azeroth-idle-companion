/** How the hero's cast bar ended, from the last cast it showed (menubar.ts castFrame): kept pure so a test can play it. */
export type CastEnd = 'done' | 'broken';

/** The frame's slack, in ms of the fight's clock: a cast that goes away within it of its end is a cast that finished. */
export const CAST_END_SLACK_MS = 50;

/**
 * What became of a cast that is no longer there: `prev` is the last one the bar showed (its end on the clock it ran on), `now` the clock
 * now, null when there is none (the fight is over). At or within a frame of its end it ended (`done`); before it, something broke it
 * (an interrupt, a stun, a move: `broken`); with no clock to judge by, no verdict.
 */
export function castEndOf(prev: { until: number } | null, now: number | null): CastEnd | null {
  if (!prev || now === null) return null;
  return now >= prev.until - CAST_END_SLACK_MS ? 'done' : 'broken';
}
