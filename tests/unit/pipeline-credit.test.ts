import { describe, expect, it } from 'vitest';
import * as auto from '../../tools/pipeline/autopilot.ts';
import {
  creditComment,
  creditDue,
  creditMarkOf,
  creditMarker,
  creditNote,
  creditStopOf,
  FALLBACK_MAX_MS,
  FALLBACK_MS,
  GRACE_MS,
  limitIn,
  MAX_STOPS,
  MIN_WAIT_MS,
  onCreditStop,
  parseReset,
  restartComment,
  retryAt,
  utcClock,
} from '../../tools/pipeline/credit.ts';
import {
  boardLine,
  CREDITS,
  handoffComment,
  LABELS,
  MAX_QA_ROUNDS,
  MAX_REVIEW_ROUNDS,
  memberCell,
  nowLine,
  onCommand,
  onCreditReset,
  onDone,
  onStuck,
  statusBar,
  statusSteps,
  waitStep,
} from '../../tools/pipeline/lib.ts';

const MSG = "You've hit your 5-hour limit · resets 8:10pm (UTC)";
/** 2026-11-30 17:55 UTC: when the eight stages stopped. */
const NOW = Date.UTC(2026, 10, 30, 17, 55);
const at = (h: number, m = 0, day = 30) => Date.UTC(2026, 10, day, h, m);

describe('the limit message', () => {
  it('reads the kind and the reset of the message of 2026-11-30', () => {
    expect(limitIn(MSG)).toEqual({ kind: '5-hour', resets: '8:10pm (UTC)' });
    expect(limitIn("You've hit your weekly limit · resets Dec 4 at 9am (UTC)")).toEqual({ kind: 'weekly', resets: 'Dec 4 at 9am (UTC)' });
    expect(limitIn("You've hit your limit")).toEqual({ kind: 'usage', resets: null });
    expect(limitIn('the build failed')).toBeNull();
  });

  it('keeps no tag of the message', () => {
    expect(limitIn("You've hit your 5-hour limit · resets 8pm (UTC) --> <b>")?.resets).not.toMatch(/[<>]/);
  });

  it('is a stop by the run result alone when the result opens with it, in a result object or in the action\'s list', () => {
    const result = { type: 'result', subtype: 'success', is_error: true, result: MSG };
    expect(creditStopOf({ execution: result, blocked: false })?.resets).toBe('8:10pm (UTC)');
    expect(creditStopOf({ execution: [{ type: 'system' }, result], blocked: false })?.kind).toBe('5-hour');
    // A passing run that quotes the message in its report is not one.
    expect(creditStopOf({ execution: { type: 'result', result: `Done. The doc says "${MSG}".` }, blocked: false })).toBeNull();
    expect(creditStopOf({ execution: { type: 'result', result: 'ok' }, report: `**Stopped by the pipeline:** ${MSG}`, blocked: false })).toBeNull();
  });

  it('is read from the report of a stage that ended blocked and stopped on it (the build, QA, the release)', () => {
    const report = `Built part.\n\n**Stopped by the pipeline:** the Builder's run ended in an error (success): ${MSG}\n`;
    expect(creditStopOf({ report, blocked: true })?.resets).toBe('8:10pm (UTC)');
    expect(creditStopOf({ report, blocked: false })).toBeNull();
    expect(creditStopOf({ report: `A review that quotes ${MSG} in its text.`, blocked: true })).toBeNull();
  });
});

describe('the reset time', () => {
  it('is today at the time given, tomorrow once it has passed', () => {
    expect(parseReset('8:10pm (UTC)', NOW)).toBe(at(20, 10));
    expect(parseReset('8pm (UTC)', NOW)).toBe(at(20));
    expect(parseReset('12am (UTC)', NOW)).toBe(at(0, 0, 31));
    expect(parseReset('12:30pm (UTC)', NOW)).toBe(at(12, 30, 31));
    expect(parseReset('20:10 UTC', NOW)).toBe(at(20, 10));
  });

  it('takes a reset that just passed as now, not as tomorrow (the clocks differ a little)', () => {
    expect(parseReset('8:10pm (UTC)', at(20, 25))).toBe(at(20, 10));
    expect(parseReset('8:10pm (UTC)', at(21, 0))).toBe(at(20, 10, 31));
  });

  it('reads a date', () => {
    expect(parseReset('Dec 4 at 9am (UTC)', NOW)).toBe(Date.UTC(2026, 11, 4, 9));
    expect(parseReset('4 Dec, 9:30am (UTC)', NOW)).toBe(Date.UTC(2026, 11, 4, 9, 30));
    // A date already past by days is next year's, then too far to be a limit.
    expect(parseReset('Nov 20 at 9am (UTC)', NOW)).toBeNull();
  });

  it('is null for what it cannot read: another zone, no time, an hour that does not exist, a far date', () => {
    expect(parseReset('8:10pm (America/New_York)', NOW)).toBeNull();
    expect(parseReset('8:10pm', NOW)).toBeNull();
    expect(parseReset('soon (UTC)', NOW)).toBeNull();
    expect(parseReset('13pm (UTC)', NOW)).toBeNull();
    expect(parseReset('Dec 30 at 9am (UTC)', NOW)).toBeNull();
    expect(parseReset(null, NOW)).toBeNull();
  });
});

describe('when the stage restarts', () => {
  it('is after the reset and its grace', () => {
    expect(retryAt(at(20, 10), NOW, 0)).toBe(at(20, 10) + GRACE_MS);
  });

  it('is never sooner than the minimum wait after the stop: no tight loop on a reset already past', () => {
    expect(retryAt(at(17, 40), NOW, 0)).toBe(NOW + MIN_WAIT_MS);
    expect(retryAt(NOW, NOW, 3)).toBe(NOW + MIN_WAIT_MS);
  });

  it('waits a fixed delay that doubles with no reset to read, up to six hours', () => {
    expect(retryAt(null, NOW, 0)).toBe(NOW + FALLBACK_MS);
    expect(retryAt(null, NOW, 1)).toBe(NOW + 2 * FALLBACK_MS);
    expect(retryAt(null, NOW, 3)).toBe(NOW + FALLBACK_MAX_MS);
  });
});

describe('the marker', () => {
  const mark = { at: NOW, retry: at(20, 12), reset: at(20, 10), stage: 'build' as const, round: 2, qaRound: 0, feedback: 'review' };

  it('round-trips, with a reset or none, and with no feedback', () => {
    expect(creditMarkOf(creditMarker(mark))).toEqual(mark);
    expect(creditMarkOf(creditMarker({ ...mark, reset: null, feedback: '' }))).toEqual({ ...mark, reset: null, feedback: '' });
    expect(creditMarkOf(creditMarker({ ...mark, feedback: '4321' }))?.feedback).toBe('4321');
  });

  it('is found in the middle of a comment, and refused when it does not read', () => {
    expect(creditMarkOf(`text\n${creditMarker(mark)}\nmore`)).toEqual(mark);
    expect(creditMarkOf('no marker')).toBeNull();
    expect(creditMarkOf(creditMarker(mark).replace('stage=build', 'stage=moon'))).toBeNull();
    expect(creditMarkOf(creditMarker(mark).replace('fb=review', 'fb=--rm'))).toBeNull();
    expect(creditMarkOf(creditMarker(mark).replace('round=2', 'round=-1'))).toBeNull();
    expect(creditMarkOf(creditMarker(mark).replace(/retry=\S+/, 'retry=later'))).toBeNull();
  });

  it('says what it waits for as the board does', () => {
    expect(creditNote(mark, NOW)).toBe('resets 20:10 UTC');
    expect(creditNote({ ...mark, reset: null, retry: at(18, 55) }, NOW)).toBe('retries about 18:55 UTC');
    expect(utcClock(Date.UTC(2026, 11, 2, 9), NOW)).toBe('2 Dec 09:00 UTC');
  });
});

describe('a stage that stops at the limit', () => {
  const limit = { kind: '5-hour', resets: '8:10pm (UTC)' };
  const o = { now: NOW, message: limit, round: 2, qaRound: 0, feedback: 'review', bodies: [] as string[] };

  it('stays blocked with the credit label and the restart in its comment', () => {
    const e = onCreditStop('build', ['task', 'pipe:build'], o);
    expect(e?.add).toEqual(['pipe:blocked', CREDITS]);
    expect(e?.dispatch).toBeUndefined();
    expect(e?.comment).toContain('Waiting for credits');
    expect(e?.comment).toContain('20:10 UTC');
    const mark = creditMarkOf(e?.comment ?? '');
    expect(mark).toMatchObject({ stage: 'build', round: 2, qaRound: 0, feedback: 'review', retry: at(20, 10) + GRACE_MS });
  });

  it('says so when the reset time cannot be read, and waits a fixed delay', () => {
    const e = onCreditStop('plan', ['pipe:plan'], { ...o, message: { kind: '5-hour', resets: null }, round: 0, feedback: '' });
    expect(e?.comment).toContain('could not be read');
    expect(creditMarkOf(e?.comment ?? '')).toMatchObject({ reset: null, retry: NOW + FALLBACK_MS });
  });

  it('counts for no round: the marker keeps the rounds, and the stop itself advances none', () => {
    // The same stop reported as an ordinary blocked one never moves a round either, but a restart as a `/go` used to start at 0.
    const e = onCreditStop('review', ['pipe:review'], { ...o, round: MAX_REVIEW_ROUNDS, qaRound: MAX_QA_ROUNDS });
    const mark = creditMarkOf(e?.comment ?? '');
    expect(mark?.round).toBe(MAX_REVIEW_ROUNDS);
    expect(mark?.qaRound).toBe(MAX_QA_ROUNDS);
    const back = onCreditReset(7, ['pipe:review', 'pipe:blocked', CREDITS], { round: mark?.round ?? 0, qaRound: mark?.qaRound ?? 0, feedback: '' }, 'again');
    expect(back?.dispatch).toMatchObject({ stage: 'review', round: MAX_REVIEW_ROUNDS, qaRound: MAX_QA_ROUNDS });
  });

  it('is dropped when the issue left the stage meanwhile', () => {
    expect(onCreditStop('build', ['pipe:review'], o)).toBeNull();
    expect(onCreditStop('build', ['pipe:build', 'pipe:blocked'], o)).toBeNull();
    expect(onCreditStop('build', [], o)).toBeNull();
  });

  it('is a plain stop for the owner after too many stops in half a day', () => {
    const stop = (n: number) => creditMarker({ at: NOW - n * 3_600_000, retry: NOW, reset: null, stage: 'build', round: 0, qaRound: 0, feedback: '' });
    const few = Array.from({ length: MAX_STOPS - 1 }, (_, i) => stop(i + 1));
    expect(onCreditStop('build', ['pipe:build'], { ...o, bodies: few })?.add).toContain(CREDITS);
    const e = onCreditStop('build', ['pipe:build'], { ...o, bodies: [...few, stop(2)] });
    expect(e?.add).toEqual(['pipe:blocked']);
    expect(e?.comment).toContain('times in 12 hours');
    // Stops older than the window are forgotten.
    const old = Array.from({ length: MAX_STOPS }, () => creditMarker({ at: NOW - 13 * 3_600_000, retry: NOW, reset: null, stage: 'build', round: 0, qaRound: 0, feedback: '' }));
    expect(onCreditStop('build', ['pipe:build'], { ...o, bodies: old })?.add).toContain(CREDITS);
  });

  it('shows as a hand-off badged waiting for credits, not blocked', () => {
    const p = { agent: 'builder', title: 'Builder', model: 'sonnet', turns: 5, kind: 'build' } as const;
    const body = handoffComment(p, 'report', { stage: 'build', outcome: 'blocked', credit: true });
    expect(body).toContain('⏳ waiting for credits');
    expect(body).not.toContain('⛔');
  });
});

describe('the restart', () => {
  const labels = ['task', 'pipe:build', 'pipe:blocked', CREDITS];
  const stop = (stage: 'build' | 'qa', n: number, retry: number, reset: number | null = at(20, 10)) => creditMarker({ at: NOW - n * 60_000, retry, reset, stage, round: 1, qaRound: 0, feedback: 'review' });

  it('lists the stages whose retry time has come, the earliest stopped first', () => {
    const issues = [
      { number: 30, labels, bodies: [stop('build', 1, at(20, 12))] },
      { number: 10, labels: ['pipe:qa', 'pipe:blocked', CREDITS], bodies: [stop('qa', 5, at(20, 12))] },
      { number: 20, labels, bodies: [stop('build', 5, at(20, 12))] },
      { number: 40, labels, bodies: [stop('build', 9, at(23, 0))] },
    ];
    expect(creditDue(issues, at(20, 30)).map((d) => d.issue)).toEqual([10, 20, 30]);
    expect(creditDue(issues, at(20, 11))).toEqual([]);
    expect(creditDue(issues, at(23, 0)).map((d) => d.issue)).toEqual([40, 10, 20, 30]);
  });

  it('leaves alone the blocked that need the owner, a stage that moved, and a marker for another stage', () => {
    const due = (l: string[], bodies: string[]) => creditDue([{ number: 1, labels: l, bodies }], at(21));
    expect(due(['pipe:build', 'pipe:blocked'], [stop('build', 1, at(20, 12))])).toEqual([]);
    expect(due(['pipe:build', CREDITS], [stop('build', 1, at(20, 12))])).toEqual([]);
    expect(due(labels, [])).toEqual([]);
    expect(due(labels, [stop('qa', 1, at(20, 12))])).toEqual([]);
  });

  it('uses the latest marker of the issue', () => {
    const bodies = [stop('build', 300, at(14, 0)), stop('build', 1, at(23, 0))];
    expect(creditDue([{ number: 1, labels, bodies }], at(21))).toEqual([]);
  });

  it('runs the stage as a `/go` would, with the rounds and feedback it had, and says why it ran', () => {
    const e = onCreditReset(5, labels, { round: 1, qaRound: 0, feedback: 'review' }, restartComment({ at: NOW, retry: at(20, 12), reset: at(20, 10), stage: 'build', round: 1, qaRound: 0, feedback: 'review' }, at(20, 30)));
    const go = onCommand({ verb: '/go', commentId: '' }, 5, labels, [], 99);
    expect(e?.dispatch).toMatchObject({ stage: 'build', issue: 5, round: 1, qaRound: 0, feedback: 'review', workflow: go?.dispatch?.workflow });
    expect(e?.remove).toEqual(expect.arrayContaining(['pipe:blocked', CREDITS]));
    expect(e?.add).toEqual(['pipe:build'].filter((l) => !labels.includes(l)));
    expect(e?.comment).toContain('Restarted after the credit limit');
    expect(e?.comment).toContain('17:55 UTC');
  });

  it('keeps a batch settled and does nothing for an issue no longer waiting', () => {
    expect(onCreditReset(5, [...labels, 'batch:raids'], { round: 0, qaRound: 0, feedback: '' }, 'x')?.batch).toBe('raids');
    expect(onCreditReset(5, ['pipe:build', 'pipe:blocked'], { round: 0, qaRound: 0, feedback: '' }, 'x')).toBeNull();
    expect(onCreditReset(5, ['pipe:build', CREDITS], { round: 0, qaRound: 0, feedback: '' }, 'x')).toBeNull();
  });

  it('is cancelled by the owner: a `/go` runs the stage at once, a `/stop` takes the issue out', () => {
    const go = onCommand({ verb: '/go', commentId: '' }, 5, labels, [], 99);
    expect(go?.dispatch?.stage).toBe('build');
    expect(go?.remove).toContain(CREDITS);
    const stop = onCommand({ verb: '/stop', commentId: '' }, 5, labels, [], 99);
    expect(stop?.remove).toEqual(expect.arrayContaining(['pipe:build', 'pipe:blocked', CREDITS]));
    expect(stop?.dispatch).toBeUndefined();
  });
});

describe('what it is not', () => {
  it('is no stop for the autopilot', () => {
    expect(auto.stopOf(['pipe:build', 'pipe:blocked'])).toBe('blocked:build');
    expect(auto.stopOf(['pipe:build', 'pipe:blocked', CREDITS])).toBeNull();
    expect(auto.stopsOf([{ number: 1, labels: ['pipe:qa', 'pipe:blocked', CREDITS] }])).toEqual([]);
  });

  it('is no fix round: a build stage stopped at the limit moves no round, and a stage that ends blocked still stops as before', () => {
    expect(onDone({ stage: 'build', outcome: 'blocked', round: 3 }, 5, ['pipe:build'])?.add).toEqual(['pipe:blocked']);
    expect(onDone({ stage: 'build', outcome: 'blocked' }, 5, ['pipe:build', 'pipe:blocked', CREDITS])).toBeNull();
  });

  it('does not touch the stuck-run check: a credit stop is blocked, so a finished run does not move it', () => {
    expect(onStuck('x').add).toEqual(['pipe:blocked']);
  });
});

describe('what the owner sees', () => {
  const labels = ['pipe:build', 'pipe:blocked', CREDITS];

  it('says waiting for credits on the board, the status comment and a batch table, apart from a blocked stop', () => {
    expect(boardLine(labels, 'resets 20:10 UTC')).toBe('waiting for credits in build (resets 20:10 UTC): restarts by itself');
    expect(boardLine(labels)).toContain('waiting for credits in build');
    expect(boardLine(['pipe:build', 'pipe:blocked'])).toContain('BLOCKED in build');
    expect(nowLine(labels, 'resets 20:10 UTC')).toContain('Waiting for credits in');
    expect(nowLine(labels, 'resets 20:10 UTC')).toContain('resets 20:10 UTC');
    expect(waitStep(labels, 'resets 20:10 UTC')).toBe('waiting for credits (resets 20:10 UTC): it restarts by itself');
    expect(statusBar(labels)).toContain('⏳ Build');
    expect(statusBar(['pipe:build', 'pipe:blocked'])).toContain('⛔ Build');
    const m = memberCell(labels);
    expect(m.you).toBe(false);
    expect(m.stage).toContain('Waiting for credits');
    expect(memberCell(['pipe:build', 'pipe:blocked']).you).toBe(true);
  });

  it('puts the wait on the status comment\'s step list', () => {
    expect(statusSteps(['- ▶ 1 builder at work'], labels, 'resets 20:10 UTC').at(-1)).toContain('waiting for credits (resets 20:10 UTC)');
  });

  it('has its label, made with the others', () => {
    const l = LABELS.find((x) => x.name === CREDITS);
    expect(l?.description).toMatch(/credit limit/);
  });

  it('writes a comment a person reads: the reset, the retry and the two commands', () => {
    const m = { at: NOW, retry: at(20, 12), reset: at(20, 10), stage: 'release' as const, round: 0, qaRound: 0, feedback: '' };
    const c = creditComment('release', { kind: '5-hour', resets: '8:10pm (UTC)' }, m, NOW, true);
    expect(c).toContain("You've hit your 5-hour limit · resets 8:10pm (UTC)");
    expect(c).toContain('20:12 UTC');
    expect(c).toContain('`/go`');
    expect(c).toContain('`/stop`');
    expect(creditMarkOf(c)).toEqual(m);
  });
});
