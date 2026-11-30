/*
 * The credit limit (issue #155): when the subscription's 5-hour limit is hit, every stage running ends with the agent's result
 * « You've hit your 5-hour limit · resets 8:10pm (UTC) » (2026-11-30: eight issues blocked at once, each needing a hand-posted `/go`).
 * Pure, no I/O: `stage.ts` finds the message in a stage's run, records the stop (`pipe:blocked` + `pipe:credits`, the reset in a hidden
 * marker of the comment), and the poll runs the stage again once the limit has reset, as a `/go` would.
 */
import { activeStage, BLOCKED, CREDITS, type Effect, type Stage, stageName } from './lib.ts';

/** The limit's message as the agent's result carries it. `resets` is what follows « resets » (« 8:10pm (UTC) »), null when it says nothing. */
export interface LimitMessage {
  /** « 5-hour », « weekly », « Opus weekly »: what the message names before « limit ». */
  kind: string;
  resets: string | null;
}

const HEAD = /you['’]ve hit your\s+(.*?)\s*limit/i;
const TAIL = /\bresets?\s+(?:at\s+)?([^\n]{1,80})/i;

/** The limit message in a text, or null. Needs « You've hit your … limit »; the reset time is read from what follows it on its line. */
export function limitIn(text: string): LimitMessage | null {
  const head = HEAD.exec(text);
  if (!head) return null;
  const rest = text.slice(head.index + head[0].length);
  const tail = TAIL.exec(rest.split('\n')[0]);
  // Shown in a comment next to a hidden marker: nothing of the message may close or open a tag.
  return { kind: head[1].replace(/[<>]/g, '').trim() || 'usage', resets: tail ? tail[1].replace(/[<>]/g, '').trim() : null };
}

/** The final result text of a run's JSON (a `claude -p` result object, or the action's list of messages), or null. */
function resultText(execution: unknown): string | null {
  const list: unknown[] = Array.isArray(execution) ? execution : [execution];
  const r = list.filter((m): m is { type?: string; result?: unknown } => typeof m === 'object' && m !== null && (m as { type?: string }).type === 'result').at(-1);
  return typeof r?.result === 'string' ? r.result : null;
}

/**
 * Whether a stage's run stopped at the credit limit. The run's own result text decides (« ended in an error (success): You've hit your
 * 5-hour limit »: the job is green, only the agent's output says it), and only when it opens with the message, so a report that quotes it
 * is not one. `report` (the hand-off a stopped script wrote, « Stopped by the pipeline: … ») counts only for a stage that ended blocked.
 */
export function creditStopOf(o: { execution?: unknown; report?: string; blocked: boolean }): LimitMessage | null {
  const result = resultText(o.execution);
  if (result !== null && /^\s*you['’]ve hit your\s/i.test(result)) return limitIn(result);
  if (!o.blocked || !o.report) return null;
  const line = o.report.split('\n').find((l) => /stopped by the pipeline/i.test(l) && HEAD.test(l));
  return line ? limitIn(line) : null;
}

/* ---------- the reset time ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = MONTHS.join('|');
const DAY_MS = 86_400_000;
/** A reset that already passed by this much is taken as « now » (the clocks differ a little), not as tomorrow's. */
const PAST_TOLERANCE_MS = 30 * 60_000;
/** The furthest a reset may lie: beyond it the message is not read (the weekly limit is within a week). */
const FARTHEST_MS = 8 * DAY_MS;

/**
 * The reset's instant (ms), from « 8:10pm (UTC) », « 8pm (UTC) », « 20:10 UTC », « Dec 4 at 9am (UTC) », « 4 Dec, 9:00am (UTC) », read
 * against `now` (when the stop happened): a time alone is today's, or tomorrow's once it has passed; with a date, that day. Null when it
 * names another zone than UTC or GMT, has no time, or lies beyond a week: the caller waits a fixed delay instead.
 */
export function parseReset(resets: string | null, now: number): number | null {
  if (!resets || !/\b(?:UTC|GMT)\b/i.test(resets)) return null;
  let hour: number;
  let minute: number;
  const h12 = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\b/i.exec(resets);
  if (h12) {
    const h = Number(h12[1]);
    if (h < 1 || h > 12) return null;
    hour = (h % 12) + (h12[3].toLowerCase() === 'p' ? 12 : 0);
    minute = Number(h12[2] ?? 0);
  } else {
    const h24 = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(resets);
    if (!h24) return null;
    hour = Number(h24[1]);
    minute = Number(h24[2]);
  }
  if (minute > 59) return null;
  const monthFirst = new RegExp(`\\b(${MONTH})[a-z]*\\.?\\s+(\\d{1,2})\\b`, 'i').exec(resets);
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})[a-z]*\\b`, 'i').exec(resets);
  const day = monthFirst ? { m: monthFirst[1], d: monthFirst[2] } : dayFirst ? { m: dayFirst[2], d: dayFirst[1] } : null;
  const clock = new Date(now);
  let at: number;
  if (day) {
    const month = MONTHS.indexOf(day.m.toLowerCase().slice(0, 3));
    at = Date.UTC(clock.getUTCFullYear(), month, Number(day.d), hour, minute);
    if (at < now - DAY_MS / 2) at = Date.UTC(clock.getUTCFullYear() + 1, month, Number(day.d), hour, minute);
  } else {
    at = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate(), hour, minute);
    if (at < now - PAST_TOLERANCE_MS) at += DAY_MS;
  }
  return at - now > FARTHEST_MS ? null : at;
}

/* ---------- when the stage runs again ---------- */

/** The restart waits this long after the reset: the limit is certainly over, and the poll's clock is no clock. */
export const GRACE_MS = 2 * 60_000;
/** A stage never restarts sooner than this after it stopped, whatever the message says: no tight loop on a reset time that is already past. */
export const MIN_WAIT_MS = 10 * 60_000;
/** With no reset time to read, it waits an hour, then two, … up to six. */
export const FALLBACK_MS = 60 * 60_000;
export const FALLBACK_MAX_MS = 6 * 60 * 60_000;
/** More credit stops than this in this window are not a limit that resets but something else: the issue is the owner's. */
export const MAX_STOPS = 4;
export const STOP_WINDOW_MS = 12 * 60 * 60_000;

/** When the poll runs the stage again: after the reset and its grace, never before the minimum wait; with no reset, the growing fixed delay. */
export function retryAt(reset: number | null, now: number, earlier: number): number {
  if (reset !== null) return Math.max(reset + GRACE_MS, now + MIN_WAIT_MS);
  return now + Math.min(FALLBACK_MS * 2 ** earlier, FALLBACK_MAX_MS);
}

/* ---------- the marker a credit stop leaves in its comment ---------- */

const MARK = /<!-- pipe:credit-stop ([^>]*?) -->/;

/** What a credit stop records, so the restart runs the stage as it was: the rounds and the feedback the stage was started with. */
export interface CreditMark {
  /** When the stage stopped (ms). */
  at: number;
  /** When the poll runs it again (ms). */
  retry: number;
  /** The limit's reset (ms), null when its message gave none that could be read. */
  reset: number | null;
  stage: Stage;
  round: number;
  qaRound: number;
  feedback: string;
}

const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The hidden line of a credit stop's comment. */
export function creditMarker(m: CreditMark): string {
  return `<!-- pipe:credit-stop at=${iso(m.at)} retry=${iso(m.retry)} reset=${m.reset === null ? 'none' : iso(m.reset)} stage=${m.stage} round=${m.round} qa=${m.qaRound} fb=${m.feedback} -->`;
}

const STAGE_NAMES = ['refine', 'plan', 'build', 'review', 'qa', 'release'];

/** The credit stop a comment records, or null (no marker, or one that does not read). */
export function creditMarkOf(body: string): CreditMark | null {
  const m = MARK.exec(body);
  if (!m) return null;
  const f = Object.fromEntries(m[1].split(/\s+/).map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]));
  const at = Date.parse(f.at ?? '');
  const retry = Date.parse(f.retry ?? '');
  const reset = f.reset === 'none' ? null : Date.parse(f.reset ?? '');
  const round = Number(f.round);
  const qaRound = Number(f.qa);
  if (!Number.isFinite(at) || !Number.isFinite(retry) || (reset !== null && !Number.isFinite(reset))) return null;
  if (!STAGE_NAMES.includes(f.stage) || !Number.isInteger(round) || !Number.isInteger(qaRound) || round < 0 || qaRound < 0) return null;
  // The feedback is what the stage was started with: `review`, `qa`, the id of the owner's comment, or nothing.
  if (!/^(?:review|qa|\d*)$/.test(f.fb ?? '')) return null;
  return { at, retry, reset, stage: f.stage as Stage, round, qaRound, feedback: f.fb };
}

/** Every credit stop an issue's comments record, oldest first. */
export const creditMarks = (bodies: readonly string[]): CreditMark[] => bodies.map(creditMarkOf).filter((m): m is CreditMark => m !== null);

/** The issue's latest credit stop, or null. */
export const latestCredit = (bodies: readonly string[]): CreditMark | null => creditMarks(bodies).at(-1) ?? null;

/** « 20:10 UTC », with the day (« 2 Dec 09:00 UTC ») when it is not today's. */
export function utcClock(ms: number, now: number): string {
  const d = new Date(ms);
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  const today = new Date(now);
  const same = d.getUTCFullYear() === today.getUTCFullYear() && d.getUTCMonth() === today.getUTCMonth() && d.getUTCDate() === today.getUTCDate();
  return same ? hm : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()][0].toUpperCase()}${MONTHS[d.getUTCMonth()].slice(1)} ${hm}`;
}

/** What the board, the status comment and `/manager` say beside « waiting for credits »: « resets 20:10 UTC », or « retries about 21:05 UTC » with no reset to read. */
export function creditNote(m: CreditMark, now: number): string {
  return m.reset !== null ? `resets ${utcClock(m.reset, now)}` : `retries about ${utcClock(m.retry, now)}`;
}

/* ---------- the stop ---------- */

/** The comment of a credit stop: what happened, when the stage restarts, what the owner may do; its marker last. */
export function creditComment(stage: Stage, msg: LimitMessage, m: CreditMark, now: number, read: boolean): string {
  const said = `« You've hit your ${msg.kind} limit${msg.resets ? ` · resets ${msg.resets}` : ''} »`;
  return [
    `⏳ **Waiting for credits:** ${stageName(stage)} stopped at the subscription's limit ${said}. This is not a failure of the stage and nobody needs to act.`,
    read
      ? `- The limit resets ${utcClock(m.reset ?? m.retry, now)}: the poll runs the stage again by itself after it (about ${utcClock(m.retry, now)}), as a \`/go\` would, with the rounds it had. Nothing else is approved by it.`
      : `- The reset time could not be read from the message: the poll runs the stage again at about ${utcClock(m.retry, now)} (a fixed delay, longer each time it stops again).`,
    '- ▶️ `/go` runs it now (it stops again here if the limit has not reset)',
    '- 🛑 `/stop` takes the issue out of the pipeline',
    creditMarker(m),
  ].join('\n');
}

export interface CreditStopInput {
  now: number;
  message: LimitMessage;
  /** The stage's own rounds and feedback, as it was started: recorded, so the restart is the same run. */
  round: number;
  qaRound: number;
  feedback: string;
  /** The issue's comments (bodies): the credit stops it had, to tell a limit that resets from something else. */
  bodies: readonly string[];
}

/**
 * A stage ended at the credit limit. `pipe:blocked` stays the state, with `pipe:credits` beside it and the restart in the comment's
 * marker; the rounds are not advanced, so it counts for no fix round. Past MAX_STOPS in a half day it is a plain stop the owner reads.
 * Null when the issue left the stage meanwhile (`onDone`'s rule).
 */
export function onCreditStop(stage: Stage, labels: readonly string[], o: CreditStopInput): Effect | null {
  if (!labels.includes(`pipe:${stage}`) || labels.includes(BLOCKED)) return null;
  const earlier = creditMarks(o.bodies).filter((m) => m.at > o.now - STOP_WINDOW_MS).length;
  if (earlier >= MAX_STOPS) {
    return {
      add: [BLOCKED],
      remove: [],
      promote: false,
      comment: [
        `⛔ **Blocked:** ${stageName(stage)} stopped at the credit limit ${earlier + 1} times in 12 hours, so it is not waiting for a reset any more.`,
        '- ▶️ `/go` reruns the stage as it is',
        '- 🛑 `/stop` takes the issue out of the pipeline',
      ].join('\n'),
    };
  }
  const reset = parseReset(o.message.resets, o.now);
  const m: CreditMark = { at: o.now, retry: retryAt(reset, o.now, earlier), reset, stage, round: o.round, qaRound: o.qaRound, feedback: o.feedback };
  return { add: [BLOCKED, CREDITS], remove: [], promote: false, comment: creditComment(stage, o.message, m, o.now, reset !== null) };
}

/* ---------- the restart ---------- */

export interface CreditIssue {
  number: number;
  labels: readonly string[];
  /** Comments of the owner and the pipeline's own bots, oldest first. */
  bodies: readonly string[];
}

/** The issues whose credit stop is over (its retry time has come), the earliest stopped first. */
export function creditDue(issues: readonly CreditIssue[], now: number): { issue: number; mark: CreditMark }[] {
  return issues
    .flatMap((i) => {
      if (!i.labels.includes(BLOCKED) || !i.labels.includes(CREDITS)) return [];
      const mark = latestCredit(i.bodies);
      return mark && mark.stage === activeStage(i.labels) && mark.retry <= now ? [{ issue: i.number, mark }] : [];
    })
    .sort((a, b) => a.mark.at - b.mark.at || a.issue - b.issue);
}

/** The comment a restart leaves, so the issue's history says why the stage ran again. */
export function restartComment(m: CreditMark, now: number): string {
  return `▶️ **Restarted after the credit limit:** ${stageName(m.stage)} stopped at ${utcClock(m.at, now)}${m.reset !== null ? `, the limit reset at ${utcClock(m.reset, now)}` : ''}; it runs again as a \`/go\` would, with the rounds it had. If the limit is not over it stops here again and waits for the next reset.`;
}
