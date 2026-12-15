/*
 * `npm run pipeline -- <command>`: applies the pipeline's state machine (`lib.ts`) to GitHub with `gh` (docs/commands/pipeline.md).
 *   route                      the router workflow: reads the event (GITHUB_EVENT_PATH), a label set by a human or a command of the owner's
 *   done --issue n --stage s --outcome pass|changes|question|fail|blocked [--left n] [--round n] [--qa-round n]
 *                              a stage workflow, when it ends
 *   brief --issue n --stage s [--feedback id] [--round n] --brief <file> --out <file>
 *                              a stage that a model runs, before it: writes the agent's brief, and the agent, model and turns to GITHUB_OUTPUT
 *   finish --issue n --stage s --out <file> [--execution <file>] [--round n] [--qa-round n]
 *                              the same stage, after it: posts the hand-off the agent wrote, adds the ledger's row, then `done`
 *   panel --issue n --stage plan|decide [--feedback stop]
 *                              the advisors a plan or a decision hears (advisors.ts), as `advisors` (a JSON list) in GITHUB_OUTPUT
 *   brief … --advisor id [--rebut]   an advisor's brief instead of the chair's (its opinion, or its answer to the others)
 *   tally --stage plan|decide  whether the panel's opinions disagree: the advisors that answer the others, as `rebut`
 *   spiked --issue n --feedback <ask id> [--out <report>] [--branch b] [--shots a,b] [--execution f]
 *                              a spike's end (spike.ts, or its job that died): the report, the ledger's row, and who asked goes on
 *   unspike                    deletes every spike branch whose issue moved past its report (the poll, after each stage)
 *   poll                       reads the owner's thumbs up on each waiting hand-off as a `/go` (a reaction starts no workflow); run every
 *                              five minutes by `pipeline-poll.yml`, with `stuck`
 *   stuck                      blocks an issue whose stage's run ended without moving it, so a `/go` reruns the stage
 *   died --issue n --stage s   the last step of a stage job that failed: blocks the issue at once when its script did not move it
 *   promote                    the oldest queued issue takes a free slot
 *   board                      prints every issue in the pipeline with its state
 *   labels                     creates or updates the pipeline's labels, and deletes the retired ones (`RETIRED`, every `batch:<topic>`)
 * `--dry-run` prints every write instead of doing it. Self-contained (the router checks out `tools/pipeline` alone).
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  activeStage,
  BATCH_RETIRED,
  handoffSteps,
  isBatchCommand,
  BLOCKED,
  onDied,
  onStuck,
  type StageRun,
  stuckRun,
  workflowOf,
  adoptable,
  approvalKind,
  boardLine,
  type BoardIssue,
  composeBrief,
  DIFF_FILE,
  featureBranch,
  latestMarked,
  localLeft,
  unbuiltFault,
  type ListedCommit,
  reviewDiff,
  workBase,
  type Effect,
  footOf,
  handoffComment,
  inFlight,
  type IssueText,
  LABELS,
  LEDGER_MARK,
  mark,
  ledgerNow,
  ledgerRow,
  ledgerTotal,
  ledgerWith,
  nowLine,
  personaOf,
  planLevelFault,
  planOutcome,
  specLevelNote,
  specOutcome,
  statusBar,
  OUTCOMES,
  type Outcome,
  onCommand,
  onDone,
  onLabeled,
  flagLocal,
  localOfHandoff,
  NEEDS_LOCAL,
  commandText,
  onDoneCommand,
  parseCommand,
  parseDone,
  parseWip,
  promote,
  nextLanding,
  labelsAfter,
  touchesLanding,
  LAND_QUEUED,
  type Reaction,
  reactionOf,
  STAGES,
  type Stage,
  verdictOf,
  WAIT,
  workName,
  RUNNER,
  HOSTED,
  AUTOPILOT,
  DECIDING,
  SPIKING,
  STUCK_GRACE_MS,
  STOP_LABELS,
  parseAuto,
  retiredLabels,
  foreignIssue,
  trustedComments,
  trustedAuthor,
  CREDITS,
  onCreditReset,
} from './lib.ts';
import { creditDue, creditNote, creditStopOf, latestCredit, onCreditStop, restartComment } from './credit.ts';
import {
  autopilotOf,
  composeDecideBrief,
  DECIDE_TITLE,
  type Decision,
  decisionComment,
  decisionOf,
  deciderOf,
  guard,
  guardComment,
  onAuto,
  onDecided,
  onStuckDecide,
  type Stop,
  stopOf,
  stuckDecide,
} from './autopilot.ts';
import { at as stepAt, begin, settle as settleSteps } from './progress.ts';
import { editComment, postComment } from './comment.ts';
import { ADVICE_DIR, adviceSection, adviceTitle, advisorById, advisorsFor, ADVISORS, composeAdviceBrief, composeRebuttalBrief, disagrees, type Opinion, panelText } from './advisors.ts';
import { askComment, MAX_SPIKES, mockAsked, mockQuestion, mockWanted, nextSpike, parseAsk, parseSpikeCommand, reportComment, type SpikeBy, spikeAsked, spikeIssue, spikeSection, spikesAsked, spikeSettled } from './spikes.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    issue: { type: 'string' },
    stage: { type: 'string' },
    outcome: { type: 'string' },
    left: { type: 'string' },
    round: { type: 'string' },
    'qa-round': { type: 'string' },
    feedback: { type: 'string' },
    brief: { type: 'string' },
    out: { type: 'string' },
    execution: { type: 'string' },
    advisor: { type: 'string' },
    rebut: { type: 'boolean', default: false },
    branch: { type: 'string' },
    shots: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
const dry = values['dry-run'];
const wip = parseWip(process.env.PIPELINE_WIP);

function fail(msg: string): never {
  console.error(msg);
  process.exit(2);
}

function gh(args: readonly string[]): string {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) fail(`gh ${args.join(' ')} failed:\n${r.stderr || r.stdout}`);
  return r.stdout;
}

/** A comment through the one writer; a failed `gh` stops the run, as `gh()` does. Returns the comment's URL ('' on a dry run). */
function post(issue: number, body: string): string {
  const r = postComment(issue, body, { dry });
  if (!r.ok) fail(`gh issue comment ${issue} failed:\n${r.error}`);
  return r.url;
}

function edit(id: string, body: string): void {
  const r = editComment(id, body, { dry });
  if (!r.ok) fail(`gh api comment ${id} failed:\n${r.error}`);
}

function write(args: readonly string[]): void {
  console.log(`$ gh ${args.join(' ')}`);
  if (!dry) gh(args);
}

/** Every open issue that carries a `pipe:*` label. */
function board(): BoardIssue[] {
  const raw = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number,labels'])) as { number: number; labels: { name: string }[] }[];
  return raw.map((i) => ({ number: i.number, labels: i.labels.map((l) => l.name) })).filter((i) => i.labels.some((l) => l.startsWith('pipe:')));
}

function labelsOf(issue: number): string[] {
  return (JSON.parse(gh(['issue', 'view', String(issue), '--json', 'labels'])) as { labels: { name: string }[] }).labels.map((l) => l.name);
}

function apply(issue: number, e: Effect | null): void {
  if (!e) {
    console.log(`#${issue}: nothing to do.`);
    return;
  }
  // A label that does not exist yet is an error of `gh issue edit`: the credit stop's is made on the fly, as the spike's is.
  for (const made of [CREDITS, LAND_QUEUED]) {
    const label = e.add.includes(made) ? LABELS.find((x) => x.name === made) : undefined;
    if (label) write(['label', 'create', label.name, '--color', label.color, '--description', label.description, '--force']);
  }
  const edit = [...e.add.flatMap((l) => ['--add-label', l]), ...e.remove.flatMap((l) => ['--remove-label', l])];
  if (edit.length > 0) write(['issue', 'edit', String(issue), ...edit]);
  if (e.comment) post(issue, e.comment);
  if (e.close) write(['issue', 'close', String(issue), '--reason', 'completed']);
  if (e.dispatch) {
    const d = e.dispatch;
    // A stage run from a branch under test chains on that branch (PIPELINE_REF, the workflow's own ref); on main it is main.
    const ref = process.env.PIPELINE_REF ? ['--ref', process.env.PIPELINE_REF] : [];
    write(['workflow', 'run', d.workflow, ...ref, '-f', `stage=${d.stage}`, '-f', `issue=${d.issue}`, '-f', `round=${d.round}`, '-f', `qa_round=${d.qaRound}`, '-f', `feedback=${d.feedback}`]);
  }
  status(issue);
  if (e.promote) promoteNext();
  // The landing freed, or its queue grew: the oldest queued issue lands when nobody is (#458).
  if (touchesLanding(e)) landNext(issue, e);
  // A stop on autopilot: the Game Designer decides it before the owner has to (`autopilot.ts`).
  // A credit stop is not one: no decision is to be taken, the stage restarts by itself when the limit resets (#155).
  if (e.add.some((l) => STOP_LABELS.includes(l)) && !e.add.includes(CREDITS)) autopilot(issue);
}

/* ---------- the autopilot (autopilot.ts): the Game Designer decides an issue's stops for the owner ---------- */

/** The issue just stopped: when it runs on autopilot, its stop is handed to the Game Designer. A failure is said, never fatal. */
function autopilot(issue: number): void {
  if (dry) return console.log(`$ (the autopilot looks at #${issue}'s stop)`);
  try {
    const labels = labelsOf(issue);
    if (autopilotOf(labels)) decide(issue, labels);
  } catch (e) {
    console.log(`The autopilot did not look at #${issue}: ${String(e)}`);
  }
}

/** Hands one stop to the Game Designer (`pipe:deciding` and a `decide` run), or back to the owner when the guard says it loops. */
function decide(issue: number, labels: readonly string[]): void {
  const stop = stopOf(labels);
  if (!stop) return;
  const why = guard(issueText(issue).comments, stop, owner());
  if (why) {
    console.log(`#${issue}: the autopilot hands ${stop} back to the owner (${why})`);
    post(issue, guardComment(stop, why));
    return;
  }
  console.log(`#${issue}: the Game Designer decides ${stop}.`);
  write(['issue', 'edit', String(issue), '--add-label', DECIDING]);
  // The light hosted workflow: it reads the issue and the docs, and runs no script. The stop rides in `feedback`, for the brief.
  const ref = process.env.PIPELINE_REF ? ['--ref', process.env.PIPELINE_REF] : [];
  write(['workflow', 'run', HOSTED, ...ref, '-f', 'stage=decide', '-f', `issue=${issue}`, '-f', 'round=0', '-f', 'qa_round=0', '-f', `feedback=${stop}`]);
  status(issue);
}

/* ---------- spikes (spikes.ts): asked, run on a runner (spike.ts), reported, settled ---------- */

/**
 * Asks a spike on the issue: the ask comment (its id is the spike's `feedback`), `pipe:spiking`, and the runner's `spike` job. False,
 * with nothing done, when the issue already had its MAX_SPIKES.
 */
function requestSpike(issue: number, by: SpikeBy, question: string): boolean {
  const text = issueText(issue);
  // A mock (`refine`) is the pipeline's own, one an issue, outside the spikes' budget; every ask numbers the next branch.
  if (by === 'refine' ? mockAsked(text.comments) : spikesAsked(text.comments) >= MAX_SPIKES) return false;
  const k = nextSpike(text.comments);
  const l = LABELS.find((x) => x.name === SPIKING);
  if (l) write(['label', 'create', l.name, '--color', l.color, '--description', l.description, '--force']);
  console.log(`$ gh issue comment ${issue} (spike ${k} asked by ${by})`);
  const link = post(issue, askComment(issue, by, k, question));
  const id = /issuecomment-(\d+)/.exec(link)?.[1] ?? '0';
  write(['issue', 'edit', String(issue), '--add-label', SPIKING, ...(text.labels.includes(DECIDING) ? ['--remove-label', DECIDING] : [])]);
  const ref = process.env.PIPELINE_REF ? ['--ref', process.env.PIPELINE_REF] : [];
  write(['workflow', 'run', RUNNER, ...ref, '-f', 'stage=spike', '-f', `issue=${issue}`, '-f', 'round=0', '-f', 'qa_round=0', '-f', `feedback=${id}`]);
  status(issue);
  return true;
}

/**
 * `spiked --issue n --feedback <ask id> --out <report> [--branch b] [--shots a,b] [--execution f]`: the spike's report on the issue,
 * its ledger row, `pipe:spiking` off, and the one who asked goes on (the planner run again, the Game Designer deciding again).
 * Nothing goes on when the issue left the spike meanwhile (the owner's own command took the label off): the report still lands.
 */
function spiked(): void {
  const issue = issueArg('spiked');
  const text = issueText(issue);
  const ask = parseAsk(text.comments.find((c) => c.id === values.feedback)?.body ?? '');
  const out = values.out;
  const content = out && existsSync(out) ? readFileSync(out, 'utf8') : 'ANSWER: inconclusive\nCONFIDENCE: low\nSUMMARY: The spike\'s job ended before its report (its run says why).\n';
  if (!ask) return console.log(`#${issue}: the comment ${values.feedback ?? '?'} is no spike's question: nothing to report.`);
  const repo = process.env.GITHUB_REPOSITORY ?? gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
  const shots = (values.shots ?? '').split(',').filter(Boolean);
  const body = reportComment(content, ask, { issue, repo, shots });
  console.log(`$ gh issue comment ${issue} (spike ${ask.k}'s report)`);
  const link = post(issue, body);
  ledger(issue, activeStage(text.labels) ?? 'plan', text, link, 'pass', `🔬 Spike ${ask.k}`);
  if (!text.labels.includes(SPIKING)) {
    console.log(`#${issue} left the spike meanwhile: its report is posted, nothing goes on from it.`);
    return status(issue);
  }
  write(['issue', 'edit', String(issue), '--remove-label', SPIKING]);
  afterSpike(issue, ask.by, text.labels.filter((l) => l !== SPIKING));
}

/** Who asked goes on: the plan written again with the report, or the stop decided again; the owner's own spike ends with its report. */
function afterSpike(issue: number, by: SpikeBy, labels: readonly string[]): void {
  const ref = process.env.PIPELINE_REF ? ['--ref', process.env.PIPELINE_REF] : [];
  if ((by === 'plan' || by === 'refine') && labels.includes('pipe:plan')) {
    console.log(by === 'refine' ? `#${issue}: the plan starts, with the mock's pictures.` : `#${issue}: the planner again, with the spike's report.`);
    write(['workflow', 'run', HOSTED, ...ref, '-f', 'stage=plan', '-f', `issue=${issue}`, '-f', 'round=0', '-f', 'qa_round=0', '-f', 'feedback=spike']);
  } else if (by === 'decide') {
    if (autopilotOf(labels)) decide(issue, labels);
    else console.log(`#${issue} is no longer on autopilot: the stop is the owner's, with the spike's report.`);
  }
  status(issue);
}

/** `unspike`: every spike branch whose issue moved past its report (or closed) is deleted (`spikeSettled`). Never fails the poll. */
function unspike(): void {
  const listed = spawnSync('gh', ['api', 'repos/{owner}/{repo}/git/matching-refs/heads/spike/', '--jq', '.[].ref'], { encoding: 'utf8' });
  if (listed.status !== 0) return console.log(`The spike branches could not be listed: ${listed.stderr.trim()}`);
  const branches = listed.stdout.split('\n').map((r) => r.trim().replace(/^refs\/heads\//, '')).filter(Boolean);
  let gone = 0;
  for (const branch of branches) {
    const n = spikeIssue(branch);
    if (!n) continue;
    // `gh()` ends the process on a failure: one issue that cannot be read must not keep the other branches.
    const viewed = spawnSync('gh', ['issue', 'view', String(n), '--json', 'state,labels,comments'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (viewed.status !== 0) {
      console.log(`${branch}: #${n} could not be read (${viewed.stderr.trim().slice(0, 200)}): kept.`);
      continue;
    }
    const raw = JSON.parse(viewed.stdout) as { state: string; labels: { name: string }[]; comments: GhComment[] };
    const comments = trustedComments(raw.comments.map((c) => ({ id: /(\d+)$/.exec(c.url)?.[1] ?? '', author: c.author.login, body: c.body })), owner());
    if (!spikeSettled(branch, comments, { closed: raw.state !== 'OPEN', spiking: raw.labels.some((l) => l.name === SPIKING), owner: owner() })) continue;
    console.log(`$ gh api -X DELETE repos/{owner}/{repo}/git/refs/heads/${branch}`);
    if (dry) continue;
    const deleted = spawnSync('gh', ['api', '-X', 'DELETE', `repos/{owner}/{repo}/git/refs/heads/${branch}`, '--silent'], { encoding: 'utf8' });
    if (deleted.status === 0) gone++;
    else console.log(`${branch}: not deleted (${deleted.stderr.trim().slice(0, 200)}).`);
  }
  console.log(`Spikes: ${branches.length} branch${branches.length === 1 ? '' : 'es'}, ${gone} settled and deleted.`);
}

/** `/auto` or `/auto off` on an issue: its label, then the stop it waits at, if any, handed to the Game Designer. */
function toggleAuto(issue: number, labels: readonly string[], on: boolean): void {
  for (const name of [AUTOPILOT, DECIDING]) {
    const l = LABELS.find((x) => x.name === name);
    if (l) write(['label', 'create', l.name, '--color', l.color, '--description', l.description, '--force']);
  }
  apply(issue, onAuto(on, labels));
  if (on && !dry && stopOf(labels)) decide(issue, labels);
}

/** The status comment's « Now » line, after every move: where the issue is and who has the hand, in one place. */
function status(issue: number): void {
  if (dry) return console.log(`$ (the status comment of #${issue} gets its « Now » line)`);
  try {
    const text = issueText(issue);
    const existing = text.comments.find((c) => c.body.trimStart().startsWith(LEDGER_MARK));
    const mark = text.labels.includes(CREDITS) ? latestCredit(text.comments.map((c) => c.body)) : null;
    const credit = mark ? creditNote(mark, Date.now()) : '';
    const now = `${nowLine(text.labels, credit)} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    // A blocked stage keeps the step it stopped at (« ⛔ stopped at step 5/7: … »).
    const written = ledgerNow(existing?.body ?? null, now, statusBar(text.labels), text.labels, credit);
    if (existing) edit(existing.id, written);
    else post(issue, written);
  } catch (e) {
    console.log(`The status comment was not updated: ${String(e)}`);
  }
}

/**
 * Starts the oldest issue queued to land when none is landing (#458). `moved` is the issue an effect was just applied to: GitHub's
 * listing may not show its new labels yet, so the board is read with them.
 */
function landNext(moved?: number, e?: Effect): void {
  const b = board().map((i) => (i.number === moved && e ? { ...i, labels: labelsAfter(i.labels, e) } : i));
  const n = nextLanding(b);
  if (n) apply(n.issue, n.effect);
  else console.log('Landing queue: an issue is landing, or none waits.');
}

function promoteNext(): void {
  const p = promote(board(), wip);
  if (p) apply(p.issue, { ...p.effect, comment: '▶️ A slot is free: started.' });
  else console.log('Nothing queued, or no free slot.');
}

interface RouterEvent {
  action?: string;
  label?: { name: string };
  issue?: { number: number; labels: { name: string }[]; body?: string | null; pull_request?: unknown; user?: { login: string } };
  comment?: { id: number; body: string; user: { login: string } };
  repository?: { owner: { login: string } };
  sender?: { type: string };
}

/** A reaction is an answer, not a state: one that fails (a deleted comment) is said and never stops the route. */
function react(endpoint: string, content: Reaction): void {
  console.log(`$ gh api -X POST ${endpoint} -f content=${content}`);
  if (dry) return;
  const r = spawnSync('gh', ['api', '-X', 'POST', endpoint, '-f', `content=${content}`, '--silent'], { encoding: 'utf8' });
  if (r.status !== 0) console.log(`The reaction was not set: ${r.stderr.trim()}`);
}

function route(): void {
  const path = process.env.GITHUB_EVENT_PATH ?? fail('route: GITHUB_EVENT_PATH is not set.');
  const ev = JSON.parse(readFileSync(path, 'utf8')) as RouterEvent;
  const issue = ev.issue ?? fail('route: the event has no issue.');
  const labels = issue.labels.map((l) => l.name);
  // Only the owner's own issues are worked: a label or a command on someone else's is answered, once, and moves nothing.
  const foreign = foreignIssue(issue.user?.login, ev.repository?.owner.login ?? '');
  if (foreign) {
    console.log(`Not the owner's issue: ${foreign}`);
    if (ev.comment && ev.comment.user.login !== ev.repository?.owner.login) return;
    return apply(issue.number, { add: [], remove: [], comment: `⛔ ${foreign[0].toUpperCase()}${foreign.slice(1)}` });
  }
  if (ev.comment) {
    // Only the repository's owner drives the pipeline, whatever the workflow's own filter says.
    if (ev.comment.user.login !== ev.repository?.owner.login) return console.log('Not the owner: ignored.');
    const on = `repos/{owner}/{repo}/issues/comments/${ev.comment.id}/reactions`;
    const body = commandText(ev.comment.body);
    // `/auto`, `/auto off`: the issue's autopilot (the Game Designer decides its stops for the owner).
    const auto = parseAuto(body);
    if (auto) {
      react(on, 'eyes');
      toggleAuto(issue.number, labels, auto.on);
      return react(on, !auto.on && !autopilotOf(labels) ? 'confused' : '+1');
    }
    // `/batch …`: batches are retired (the owner, 2026-12-01): answered once, nothing moves.
    if (isBatchCommand(body)) {
      react(on, 'eyes');
      post(issue.number, BATCH_RETIRED);
      return react(on, 'confused');
    }
    // `/spike <question>`: the owner's own spike, on an issue in the pipeline; its report lands here and the issue stays where it is.
    const asked = parseSpikeCommand(body);
    if (asked) {
      react(on, 'eyes');
      const refuse = (why: string): void => {
        apply(issue.number, { add: [], remove: [], comment: `🔬 ${why}` });
        react(on, 'confused');
      };
      if ('invalid' in asked) return refuse('`/spike <question>` takes the question after it: one question of fact, to be answered yes, no or with numbers.');
      if (!labels.some((l) => l.startsWith('pipe:'))) return refuse('A spike runs on an issue in the pipeline: this one is in none of its states.');
      if (labels.includes(SPIKING)) return refuse('A spike is already running on this issue: its report comes first.');
      if (!requestSpike(issue.number, 'owner', asked.question)) return refuse(`This issue already had its ${MAX_SPIKES} spikes.`);
      return react(on, 'rocket');
    }
    // `/done [words]`: at `pipe:local` it closes the issue; anywhere else it answers and moves nothing (never closes or reopens).
    const done = parseDone(body);
    if (done) {
      react(on, 'eyes');
      const e = onDoneCommand(labels, done.said);
      apply(issue.number, e);
      return react(on, e.add.length + e.remove.length > 0 ? '+1' : 'confused');
    }
    const cmd = parseCommand(body, ev.comment.id);
    if (!cmd) {
      // An answer with no command, at a stop on autopilot, goes to the Game Designer with the owner's words, who takes
      // the decision they ask for (#54, 2026-11-29: « Question 2: A, I accept Firemaw… » had no `/go`, and nothing moved for an
      // hour). Anywhere else a plain comment moves nothing.
      if (!stopOf(labels) || !autopilotOf(labels)) return console.log('Not a command: ignored.');
      react(on, 'eyes');
      decide(issue.number, labels);
      return react(on, '+1');
    }
    // Eyes at once (seen), then what came of it, on the command's own comment.
    const e = onCommand(cmd, issue.number, labels, board(), wip);
    if (e) react(on, 'eyes');
    apply(issue.number, e);
    if (e && reactionOf(e) !== 'eyes') react(on, reactionOf(e));
    return;
  }
  if (ev.action === 'labeled' && ev.label) {
    if (ev.sender?.type === 'Bot') return console.log('Labelled by a bot: ignored.');
    const e = onLabeled(ev.label.name, issue.number, labels, board(), wip, issue.body ?? '');
    apply(issue.number, e);
    if (e) react(`repos/{owner}/{repo}/issues/${issue.number}/reactions`, reactionOf(e));
    return;
  }
  console.log('Not an event the pipeline routes.');
}

function int(name: 'left' | 'round' | 'qa-round'): number | undefined {
  const raw = values[name];
  if (raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : fail(`--${name} takes a whole number, got « ${raw} ».`);
}

interface GhComment {
  url: string;
  author: { login: string };
  body: string;
}

/** The issue with its comments in order, each with the number its URL ends with, and its labels. */
function issueText(issue: number): IssueText & { labels: string[] } {
  const raw = JSON.parse(gh(['issue', 'view', String(issue), '--json', 'title,body,labels,comments,author'])) as { title: string; body: string; labels: { name: string }[]; author?: { login: string }; comments: GhComment[] };
  // The owner's text and the pipeline's own, nobody else's (lib.ts trustedAuthor).
  const foreign = foreignIssue(raw.author?.login, owner());
  if (foreign) fail(`#${issue}: ${foreign}`);
  return {
    number: issue,
    title: raw.title,
    body: raw.body,
    labels: raw.labels.map((l) => l.name),
    comments: trustedComments(raw.comments.map((c) => ({ id: /(\d+)$/.exec(c.url)?.[1] ?? '', author: c.author.login, body: c.body })), owner()),
  };
}

const owner = (): string => process.env.GITHUB_REPOSITORY_OWNER || (JSON.parse(gh(['repo', 'view', '--json', 'owner'])) as { owner: { login: string } }).owner.login;

function stageArgs(cmd: string): { issue: number; stage: Stage } {
  const issue = Number(values.issue);
  if (!Number.isInteger(issue) || issue <= 0) fail(`${cmd}: --issue <n> is required.`);
  const stage = values.stage as Stage;
  if (!STAGES.includes(stage)) fail(`${cmd}: --stage is one of ${STAGES.join(', ')}.`);
  return { issue, stage };
}

function output(pairs: Record<string, string | number>): void {
  const text = Object.entries(pairs)
    .map(([key, v]) => `${key}=${v}\n`)
    .join('');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, text);
  else process.stdout.write(text);
}

/** The issue's number from `--issue`, for the commands that take no stage. */
function issueArg(cmd: string): number {
  const issue = Number(values.issue);
  if (!Number.isInteger(issue) || issue <= 0) fail(`${cmd}: --issue <n> is required.`);
  return issue;
}

/** A decision's brief (`--stage decide`, the stop in `--feedback`): the Game Designer at the issue's stop. */
function decideBrief(): void {
  const issue = issueArg('brief');
  const file = values.brief ?? fail('brief: --brief <file> is required.');
  const out = values.out ?? fail('brief: --out <file> is required.');
  const text = issueText(issue);
  const stop = (values.feedback || stopOf(text.labels.filter((l) => l !== DECIDING))) as Stop | null;
  if (!stop || !text.labels.includes(DECIDING)) {
    console.log(`#${issue} is no longer at a stop the Game Designer decides: nothing to brief.`);
    return output({ agent: '' });
  }
  const p = deciderOf(text.labels);
  mkdirSync(dirname(file), { recursive: true });
  // The spikes run on the issue, and how to ask one (`DECISION: spike`), reach the advisors too: they weigh the same evidence.
  const content = `${composeDecideBrief(text, stop, { owner: owner(), outFile: out }).trimEnd()}\n${spikeSection(text, 'decide').join('\n')}\n`;
  if (values.advisor) return adviseBrief('decide', issue, content, p.title, file);
  writeFileSync(file, withAdvice(content, 'decide'));
  console.log(`${p.title} (${p.model}, ${p.turns} turns) decides ${stop}: brief in ${file}.`);
  output({ agent: p.agent, model: p.model, turns: p.turns });
}

/* ---------- the advisors (advisors.ts): the panel, their briefs, the tally, their opinions in the chair's brief ---------- */

/** The panel's opinions on disk (ADVICE_DIR), each with its answer to the others when there is one. */
function opinions(): Opinion[] {
  return ADVISORS.flatMap((a) => {
    const own = join(ADVICE_DIR, `${a.id}.md`);
    if (!existsSync(own)) return [];
    const content = readFileSync(own, 'utf8').trim();
    if (!content) return [];
    const back = join(ADVICE_DIR, `${a.id}.rebut.md`);
    const rebuttal = existsSync(back) ? readFileSync(back, 'utf8').trim() : '';
    return [{ id: a.id, content, ...(rebuttal ? { rebuttal } : {}) }];
  });
}

/** The chair's brief, with the panel's opinions and how to use them when there are any. */
function withAdvice(content: string, stage: 'plan' | 'decide'): string {
  const said = opinions();
  if (said.length) console.log(`The chair hears ${said.length} advisor${said.length === 1 ? '' : 's'}: ${said.map((o) => o.id).join(', ')}.`);
  const section = adviceSection(said, stage);
  return section.length ? `${content.trimEnd()}\n${section.join('\n')}\n` : content;
}

/** `brief --advisor <id> [--rebut]`: the advisor's brief (built on the chair's), its agent, model and turns to GITHUB_OUTPUT. */
function adviseBrief(stage: 'plan' | 'decide', issue: number, chairBrief: string, chair: string, file: string): void {
  const a = advisorById(values.advisor ?? '') ?? fail(`brief: --advisor is one of ${ADVISORS.map((x) => x.id).join(', ')}.`);
  mkdirSync(ADVICE_DIR, { recursive: true });
  if (values.rebut) {
    const all = opinions();
    const own = all.find((o) => o.id === a.id);
    if (!own) {
      console.log(`${a.title} gave no opinion: nothing to answer.`);
      return output({ agent: '' });
    }
    writeFileSync(file, composeRebuttalBrief(a, stage, issue, own.content, all.filter((o) => o.id !== a.id), join(ADVICE_DIR, `${a.id}.rebut.md`)));
  } else writeFileSync(file, composeAdviceBrief(a, stage, issue, chairBrief, chair, join(ADVICE_DIR, `${a.id}.md`)));
  console.log(`${a.title} (${a.model}, ${a.turns} turns)${values.rebut ? ' answers the panel' : ' advises'} on #${issue}: brief in ${file}.`);
  output({ agent: a.agent, model: a.model, turns: a.turns });
}

/** `panel`: who advises this plan or this decision (none for any other stage), as a JSON list in `advisors`. */
function panel(): void {
  const issue = issueArg('panel');
  const stage = values.stage;
  if (stage !== 'plan' && stage !== 'decide') return output({ advisors: '[]' });
  const text = issueText(issue);
  if (stage === 'plan' && !personaOf('plan', text.labels)) return output({ advisors: '[]' });
  const stop = stage === 'decide' ? ((values.feedback || stopOf(text.labels.filter((l) => l !== DECIDING))) as Stop | null) : null;
  if (stage === 'decide' && (!stop || !text.labels.includes(DECIDING))) return output({ advisors: '[]' });
  const chosen = advisorsFor({ stage, stop, labels: text.labels, text: panelText(text, stage, owner()) });
  console.log(chosen.length ? `#${issue}'s ${stage === 'plan' ? 'plan' : `decision (${stop})`} hears: ${chosen.map((a) => a.title).join(', ')}.` : `#${issue}: no advisor is called.`);
  output({ advisors: JSON.stringify(chosen.map((a) => a.id)) });
}

/** `tally`: when the panel's stances differ, every advisor that gave an opinion answers the others once (`rebut`, a JSON list). */
function tally(): void {
  const stage = values.stage === 'plan' ? 'plan' : 'decide';
  const said = opinions();
  const rebut = disagrees(said, stage) ? said.map((o) => o.id) : [];
  console.log(rebut.length ? `The panel disagrees: ${rebut.join(', ')} answer each other once.` : `The panel agrees, or gave fewer than two stances (${said.length} opinion${said.length === 1 ? '' : 's'}).`);
  output({ rebut: JSON.stringify(rebut) });
}

/** The panel's runs as ledger rows: each advisor, and its answer when the panel disagreed. */
function adviceRows(stage: Stage): string[] {
  const rows: string[] = [];
  for (const a of ADVISORS) {
    for (const rebuttal of [false, true]) {
      const f = join(ADVICE_DIR, `${a.id}${rebuttal ? '.rebut' : ''}.json`);
      if (!existsSync(f)) continue;
      try {
        const row = ledgerRow(stage, JSON.parse(readFileSync(f, 'utf8')), '', 'pass', adviceTitle(a, rebuttal));
        if (row) rows.push(row);
      } catch (e) {
        console.log(`Ledger: ${f} is unreadable (${String(e)}).`);
      }
    }
  }
  return rows;
}

/**
 * A decision's end: its comment on the issue, the ledger's row, then the command it stands for applied as the owner's. Dropped when
 * the issue left its stop meanwhile (his own command won).
 */
function decideFinish(): void {
  const issue = issueArg('finish');
  const out = values.out ?? fail('finish: --out <file> is required.');
  const text = issueText(issue);
  const p = deciderOf(text.labels);
  const content = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
  const stop = stopOf(text.labels.filter((l) => l !== DECIDING));
  if (!text.labels.includes(DECIDING) || !stop) {
    console.log(`#${issue} left its stop while the Game Designer decided: the decision is dropped.`);
    ledger(issue, 'refine', text, '', 'pass', DECIDE_TITLE);
    if (text.labels.includes(DECIDING)) apply(issue, { add: [], remove: [DECIDING] });
    return;
  }
  let d: Decision = decisionOf(content) ?? { verb: 'escalate' };
  let body = content || 'SUMMARY: The Game Designer wrote no decision: the stop is yours.';
  if (!decisionOf(content) && content) body = `${content}\n\n(The file opens with no \`DECISION:\` line: the pipeline hands the stop to the owner.)`;
  // A spike first: the decision is posted as such, the spike asked, and the stop decided again with its report (`afterSpike`).
  const question = d.verb === 'spike' ? spikeAsked(content) : null;
  if (d.verb === 'spike' && (!question || spikesAsked(text.comments) >= MAX_SPIKES)) {
    body += question ? `\n\n(This issue already had its ${MAX_SPIKES} spikes: the pipeline hands the stop to the owner.)` : '\n\n(The decision asks a spike with no `## Spike` question: the pipeline hands the stop to the owner.)';
    d = { verb: 'escalate' };
  }
  if (d.verb === 'spike' && question) {
    const asked = decisionComment(p, body, d, stop);
    console.log(`$ gh issue comment ${issue} (the decision: a spike first)`);
    const at = post(issue, asked);
    ledger(issue, 'refine', text, at, 'question', DECIDE_TITLE);
    requestSpike(issue, 'decide', question);
    return;
  }
  const comment = decisionComment(p, body, d, stop);
  console.log(`$ gh issue comment ${issue} (the decision: ${d.verb})`);
  const link = post(issue, comment);
  const id = /issuecomment-(\d+)/.exec(link)?.[1] ?? '';
  ledger(issue, 'refine', text, link, d.verb === 'go' ? 'pass' : d.verb === 'redo' ? 'changes' : 'question', DECIDE_TITLE);
  // The decision's own comment says it all: the move posts nothing more (a queued plan, a « running » refusal are said).
  apply(issue, onDecided(d, issue, text.labels, id, board(), wip));
}

/**
 * Where the review's diff of a work starts: the parent of the commit that opens it (`workBase`, among the branch's latest 300 commits),
 * else its feature when the feature is on GitHub, else `main` (where its draft pull request went then, `build.ts`).
 */
function reviewBase(issue: number, work: string, feature: string): string {
  for (let page = 1; page <= 3; page++) {
    const listed = spawnSync('gh', ['api', `repos/{owner}/{repo}/commits?sha=${encodeURIComponent(work)}&per_page=100&page=${page}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (listed.status !== 0) break;
    const commits = JSON.parse(listed.stdout) as ListedCommit[];
    const base = workBase(commits, issue);
    if (base) return base;
    if (commits.length < 100) break;
  }
  const on = spawnSync('gh', ['api', `repos/{owner}/{repo}/branches/${feature}`, '--silent'], { encoding: 'utf8' });
  return on.status === 0 ? feature : 'main';
}

function brief(): void {
  if (values.stage === 'decide') return decideBrief();
  const { issue, stage } = stageArgs('brief');
  const file = values.brief ?? fail('brief: --brief <file> is required.');
  const out = values.out ?? fail('brief: --out <file> is required.');
  const text = issueText(issue);
  const p = personaOf(stage, text.labels);
  if (!p) {
    console.log(`The \`${stage}\` stage has no persona yet: nothing to brief.`);
    return output({ agent: '' });
  }
  // An advisor's brief is built on the chair's, and touches nothing of the issue (its status comment is the chair's job's).
  if (values.advisor) {
    if (stage !== 'plan') fail('brief: --advisor is for the plan and for a decision (--stage decide).');
    mkdirSync(dirname(file), { recursive: true });
    return adviseBrief('plan', issue, withSpikes(composeBrief(stage, p, text, owner(), values.feedback ?? '', out, int('round') ?? 0), text), p.title, file);
  }
  // The status comment shows the hand-off's steps (#308); a hosted job has no history, so no ETA. A failure there stops nothing.
  if (!dry) begin(issue, stage, handoffSteps(p.title), { hosted: true });
  mkdirSync(dirname(file), { recursive: true });
  if (p.kind === 'review') {
    // The reviewer has no shell: the change's whole diff is fetched for it, its files listed, the generated ones left out, the rest cut
    // where it is too long, each saying so (`reviewDiff`). An import's diff is ≈ 34 MB (world.json twice): the buffer has room for more.
    // It is GitHub's compare of the work from where it started (`reviewBase`), never the draft pull request's diff, which QA's gates
    // empty (#305).
    const work = `work/${workName(issue)}`;
    const base = reviewBase(issue, work, featureBranch(null, latestMarked(text.comments.map((c) => c.body), 'plan'), issue));
    const r = spawnSync('gh', ['api', `repos/{owner}/{repo}/compare/${base}...${work}`, '-H', 'Accept: application/vnd.github.diff'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    const raw = r.status === 0 ? r.stdout : '';
    const diff = reviewDiff(raw);
    mkdirSync(dirname(DIFF_FILE), { recursive: true });
    writeFileSync(DIFF_FILE, diff);
    console.log(r.status === 0 ? `Diff of ${work} from ${base}: ${raw.length} characters from gh, ${diff.length} in ${DIFF_FILE}.` : `No diff: ${r.error?.message ?? r.stderr.trim()}`);
  }
  const content = composeBrief(stage, p, text, owner(), values.feedback ?? '', out, int('round') ?? 0);
  writeFileSync(file, stage === 'plan' ? withAdvice(withSpikes(content, text), 'plan') : content);
  if (!dry) stepAt(issue, 1);
  console.log(`${p.title} (${p.model}, ${p.turns} turns): brief in ${file}.`);
  output({ agent: p.agent, model: p.model, turns: p.turns });
}

/** The planner's brief with the spikes run on the issue and how to ask one (`## Spike` alone). */
const withSpikes = (content: string, text: IssueText): string => `${content.trimEnd()}\n${spikeSection(text, 'plan').join('\n')}\n`;

/**
 * Adds the stage's row to the issue's ledger comment, after the rows of the advisors it heard (one edit for all). Never fails the
 * stage: a missing or unreadable run file is said and skipped.
 */
function ledger(issue: number, stage: Stage, text: IssueText & { labels: string[] }, link: string, outcome: Outcome, title?: string): void {
  const rows = adviceRows(stage);
  const file = values.execution;
  if (!file || !existsSync(file)) console.log('Ledger: no execution file, no row of its own.');
  else {
    try {
      const row = ledgerRow(stage, JSON.parse(readFileSync(file, 'utf8')), link, outcome, title);
      if (row) rows.push(row);
      else console.log('Ledger: the execution file holds no result.');
    } catch (e) {
      console.log(`Ledger: unreadable execution file (${String(e)}).`);
    }
  }
  if (!rows.length) return;
  const existing = text.comments.find((c) => c.body.trimStart().startsWith(LEDGER_MARK));
  const body = rows.reduce<string | null>((b, r) => ledgerWith(b, r), existing?.body ?? null) ?? '';
  if (existing) edit(existing.id, body);
  else post(issue, body);
}

/**
 * The stages stopped at the credit limit whose reset has passed run again, as the owner's `/go` would run them (`onCreditReset`), the
 * earliest stopped first and no more than PIPELINE_WIP stages at once. They hold their slot while they wait (their stage label), so
 * a restart takes none more. A stage that hits the limit again stops again, with the next reset (#155).
 */
function restartCredits(issues: readonly { number: number; labels: readonly string[]; bodies: readonly string[] }[]): void {
  const now = Date.now();
  let free = wip - issues.filter((i) => activeStage(i.labels) && !i.labels.includes(BLOCKED)).length;
  for (const d of creditDue(issues, now)) {
    if (free <= 0) {
      console.log(`#${d.issue}: the credit limit is over, but no slot is free (${wip} running): next poll.`);
      continue;
    }
    const labels = issues.find((i) => i.number === d.issue)?.labels ?? [];
    const e = onCreditReset(d.issue, labels, { round: d.mark.round, qaRound: d.mark.qaRound, feedback: d.mark.feedback }, restartComment(d.mark, now));
    if (!e) continue;
    console.log(`#${d.issue}: the credit limit is over, ${d.mark.stage} runs again.`);
    apply(d.issue, e);
    free--;
  }
}

/** Blocks every issue stuck in a stage whose run is over (`stuckRun`), so a `/go` reruns that stage. */
function stuck(): void {
  const running = board().filter((i) => activeStage(i.labels) && !i.labels.includes(BLOCKED));
  type Run = StageRun & { displayTitle: string };
  const lists = new Map<string, Run[]>();
  const runsOf = (workflow: string): Run[] => {
    if (!lists.has(workflow)) lists.set(workflow, JSON.parse(gh(['run', 'list', '--workflow', workflow, '--limit', '200', '--json', 'displayTitle,status,conclusion,createdAt,updatedAt'])) as Run[]);
    return lists.get(workflow) ?? [];
  };
  for (const i of running) {
    const stage = activeStage(i.labels);
    if (!stage) continue;
    // The stage workflows name each run « <stage> #<issue> » (their run-name).
    const why = stuckRun(i.labels, runsOf(workflowOf(stage, i.labels)).filter((r) => r.displayTitle === `${stage} #${i.number}`), Date.now());
    if (!why) continue;
    console.log(`#${i.number}: stuck in ${stage}, now blocked.`);
    apply(i.number, onStuck(why));
  }
  // A decision run that died leaves « deciding » on its issue: the stop goes back to the owner (`/auto` hands it over again).
  for (const i of board().filter((x) => x.labels.includes(DECIDING))) {
    const why = stuckDecide(i.labels, runsOf(HOSTED).filter((r) => r.displayTitle === `decide #${i.number}`), Date.now());
    if (!why) continue;
    console.log(`#${i.number}: its decision run died, the stop is the owner's again.`);
    apply(i.number, onStuckDecide(why));
  }
  // A spike whose run died (a runner lost, before its job could say so): the one who asked goes on without it, as with an
  // inconclusive report, so the plan or the stop never waits on it.
  for (const i of board().filter((x) => x.labels.includes(SPIKING))) {
    const latest = runsOf(RUNNER).filter((r) => r.displayTitle === `spike #${i.number}`).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    if (!latest || latest.status !== 'completed' || Date.now() - Date.parse(latest.updatedAt) < STUCK_GRACE_MS) continue;
    const ask = [...issueText(i.number).comments].reverse().map((c) => parseAsk(c.body)).find((a) => a !== null);
    console.log(`#${i.number}: its spike's run died; ${ask ? `who asked (${ask.by}) goes on without it` : 'the label goes'}.`);
    post(i.number, `🔬 **The spike's run ended (${latest.conclusion || 'no result'}) without a report.** It is taken as inconclusive.`);
    write(['issue', 'edit', String(i.number), '--remove-label', SPIKING]);
    if (ask) afterSpike(i.number, ask.by, i.labels.filter((l) => l !== SPIKING));
  }
  console.log(`Checked ${running.length} running issue${running.length === 1 ? '' : 's'}.`);
}

/** The credit stop an issue's comments last record, as the board says it (« resets 20:10 UTC »); '' when none. */
function creditNoteOf(comments: readonly { body: string }[]): string {
  const m = latestCredit(comments.map((c) => c.body));
  return m ? creditNote(m, Date.now()) : '';
}

/** The hand-off step's label: « hand-off posted (Planner, 23 turns) » when the execution file holds the turns, else the bare one. */
function turnsLabel(who: string): string {
  try {
    const file = values.execution;
    const r = file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : null;
    const list: unknown[] = Array.isArray(r) ? r : [r];
    const res = list.filter((m): m is { type: string; num_turns?: number } => typeof m === 'object' && m !== null && (m as { type?: string }).type === 'result').at(-1);
    return res?.num_turns !== undefined ? `hand-off posted (${who}, ${res.num_turns} turns)` : 'hand-off posted';
  } catch {
    return 'hand-off posted';
  }
}

/** A stage run's result file (`--execution`), parsed; undefined when there is none or it does not read. */
function readExecution(file: string | undefined): unknown {
  try {
    return file && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function finish(): void {
  if (values.stage === 'decide') return decideFinish();
  const { issue, stage } = stageArgs('finish');
  const out = values.out ?? fail('finish: --out <file> is required.');
  const text = issueText(issue);
  const p = personaOf(stage, text.labels);
  const content = p && existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
  if (p && !dry) stepAt(issue, 2, turnsLabel(p.title));
  // The outcome: what the caller checked itself (the build), the review's own verdict line, or simply that a hand-off was written.
  const given = values.outcome as Outcome | undefined;
  if (given !== undefined && !OUTCOMES.includes(given)) fail(`finish: --outcome is one of ${OUTCOMES.join(', ')}.`);
  const reported: Outcome = given ?? (!content ? 'blocked' : p?.kind === 'review' ? verdictOf(content) : p?.kind === 'plan' ? planOutcome(content) : p?.kind === 'spec' ? specOutcome(content) : 'pass');
  // A new plan with steps must state its level (the owner's one approval covers it): the only place a missing level blocks.
  const unbuilt = stage === 'review' || stage === 'qa' || stage === 'land' ? unbuiltFault(latestMarked(text.comments.map((c) => c.body), 'plan')) : null;
  const fault = p?.kind === 'plan' && given === undefined && reported === 'pass' ? planLevelFault(content) : unbuilt;
  const outcome: Outcome = fault ? 'blocked' : reported;
  // A planner that asks a spike instead of guessing (its file is `## Spike` alone): the spike runs, and the planner again with its
  // report (`afterSpike`). The issue stays at `pipe:plan`. With no spike left, its file is read as its questions, as before.
  const question = p?.kind === 'plan' && outcome === 'question' && !given ? spikeAsked(content) : null;
  if (question && spikesAsked(text.comments) < MAX_SPIKES) {
    ledger(issue, stage, text, '', 'question');
    if (!dry) settleSteps(issue);
    requestSpike(issue, 'plan', question);
    return;
  }
  // The board: a feature's spec goes on to its plan, or the queue when no slot is free.
  // The landing: its plan's unticked `(local)` steps park the issue at `pipe:local`, the note naming the landing's pull request.
  const local = stage === 'land' ? localLeft(latestMarked(text.comments.map((c) => c.body), 'plan')) : [];
  const landing = /pull request (#\d+)/.exec(content.split('\n').find((l) => l.startsWith('SUMMARY:')) ?? '')?.[1];
  // The subscription's credit limit (#155): a stage that stopped at it waits for the reset and restarts by itself, whatever its report
  // says (a file cut short by the limit is no spec, plan or review). It counts for no round and is no stop for the autopilot.
  const limit = creditStopOf({ execution: readExecution(values.execution), report: content, blocked: outcome === 'blocked' });
  const credit = limit
    ? onCreditStop(stage, text.labels, {
        now: Date.now(),
        message: limit,
        round: int('round') ?? 0,
        qaRound: int('qa-round') ?? 0,
        feedback: values.feedback ?? process.env.PIPE_FEEDBACK ?? process.env.FEEDBACK ?? '',
        bodies: text.comments.map((c) => c.body),
      })
    : null;
  // A spec's or a plan's `needs-local: yes` (#184): the issue is labelled and the next stage stops at it; a `no` never touches the label.
  const loc = !limit && p ? localOfHandoff(p.kind, outcome, content) : null;
  if (loc?.logged) console.log(loc.logged);
  const flag = loc?.yes === true && !text.labels.includes(NEEDS_LOCAL);
  const seen = flag ? [...text.labels, NEEDS_LOCAL] : text.labels;
  const done = limit ? credit : onDone({ stage, outcome, left: int('left'), round: int('round'), qaRound: int('qa-round'), ...(local.length > 0 ? { local, landing } : {}), ...(fault ? { fault } : {}) }, issue, seen, stage === 'refine' || stage === 'qa' ? board() : [], wip);
  const moved = flag && p ? flagLocal(done, text.labels, `the ${p.title}'s hand-off: ${loc.reason}`) : done;
  // A spec that changes a window goes on to its plan with a mock first: the issue takes `pipe:plan` now, the window is drawn by the
  // game, and the planner starts with the pictures (`afterSpike`). A queued spec is mocked by no one: its plan starts as before.
  const mockFirst = moved?.dispatch?.stage === 'plan' && p?.kind === 'spec' && mockWanted(content, text.labels) && !mockAsked(text.comments);
  const e = mockFirst && moved ? { ...moved, dispatch: undefined } : moved;
  // One comment per stage run: the report, and at its foot what comes next (who has the hand, or why it is blocked) and the run.
  let link = '';
  if (p && content) {
    // A stop on autopilot says that the Game Designer takes it.
    const waiting = e !== null && e.add.includes(CREDITS);
    const auto = !dry && e !== null && !waiting && e.add.some((l) => STOP_LABELS.includes(l)) && autopilotOf(text.labels);
    link = post(issue, handoffComment(p, content, { stage, outcome, bug: text.labels.includes('bug'), credit: waiting, foot: [specLevelNote(p.kind, outcome, content), footOf(e, undefined, { auto })].filter(Boolean).join('\n\n') }));
  } else console.log(p ? `The ${p.title} wrote nothing to ${out}.` : `The \`${stage}\` stage has no persona yet.`);
  ledger(issue, stage, text, link, outcome);
  // With no report to carry it, what comes next is a comment of its own, and names the run.
  if (!dry) settleSteps(issue);
  apply(issue, e && (p && content ? { ...e, comment: undefined } : e));
  // The mock, once the issue is at `pipe:plan`; should it not start, the plan does, as it would have.
  if (mockFirst && !requestSpike(issue, 'refine', mockQuestion(content)) && moved?.dispatch) apply(issue, { add: [], remove: [], dispatch: moved.dispatch });
}

switch (positionals[0]) {
  case 'route':
    route();
    break;
  case 'brief':
    brief();
    break;
  case 'panel':
    panel();
    break;
  case 'tally':
    tally();
    break;
  case 'spiked':
    spiked();
    break;
  case 'unspike':
    unspike();
    break;
  case 'finish':
    finish();
    break;
  case 'done': {
    const issue = Number(values.issue);
    if (!Number.isInteger(issue) || issue <= 0) fail('done: --issue <n> is required.');
    const stage = values.stage as Stage;
    if (!STAGES.includes(stage)) fail(`done: --stage is one of ${STAGES.join(', ')}.`);
    const outcome = values.outcome as Outcome;
    if (!OUTCOMES.includes(outcome)) fail(`done: --outcome is one of ${OUTCOMES.join(', ')}.`);
    const now = labelsOf(issue);
    const e = onDone({ stage, outcome, left: int('left'), round: int('round'), qaRound: int('qa-round') }, issue, now, stage === 'refine' || stage === 'qa' ? board() : [], wip);
    apply(issue, e);
    break;
  }
  case 'promote':
    promoteNext();
    break;
  case 'poll': {
    // GitHub starts no workflow on a reaction, so the owner's thumbs up on a hand-off is read here, on a timer: it is a `/go`.
    // One listing for the whole board, with the reaction counts; who reacted is only asked where a thumbs up shows.
    const me = owner();
    type Groups = { content: string; users: { totalCount: number } }[];
    const thumbs = (g: Groups | undefined): boolean => (g ?? []).some((r) => r.content === 'THUMBS_UP' && r.users.totalCount > 0);
    const raw = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number,labels,reactionGroups,comments'])) as {
      number: number;
      labels: { name: string }[];
      reactionGroups: Groups;
      comments: { url: string; body: string; author?: { login: string }; reactionGroups?: Groups }[];
    }[];
    const all = raw.map((i) => ({ ...i, labels: i.labels.map((l) => l.name) })).filter((i) => i.labels.some((l) => l.startsWith('pipe:')));
    for (const i of all) {
      const kind = approvalKind(i.labels);
      if (!kind) continue;
      // The hand-off that waits; an adopted issue has none at its spec stop, and is approved on the issue itself.
      const at = i.comments.findLastIndex((c) => c.body.trimStart().startsWith(mark(kind)));
      if (at < 0 && kind !== 'spec') continue;
      // His thumb counts on the hand-off or on anything under it (the « waits for the owner » note is where the eye lands).
      const places =
        at < 0
          ? (thumbs(i.reactionGroups) ? [`repos/{owner}/{repo}/issues/${i.number}/reactions`] : [])
          : i.comments.slice(at).filter((c) => thumbs(c.reactionGroups)).map((c) => `repos/{owner}/{repo}/issues/comments/${/(\d+)$/.exec(c.url)?.[1]}/reactions`);
      const on = places.find((p) => {
        const reactions = JSON.parse(gh(['api', p])) as { content: string; user: { login: string; type: string } }[];
        const approved = reactions.some((r) => r.content === '+1' && r.user.login === me);
        const taken = reactions.some((r) => r.content === 'rocket' || r.content === 'eyes');
        return approved && !taken;
      });
      if (!on) continue;
      console.log(`#${i.number}: thumbs up on the ${kind}.`);
      const e = onCommand({ verb: '/go', commentId: '' }, i.number, i.labels, board(), wip);
      apply(i.number, e);
      if (e) react(on, reactionOf(e));
    }
    restartCredits(all.map((i) => ({ number: i.number, labels: i.labels, bodies: i.comments.filter((c) => trustedAuthor(c.author?.login, me)).map((c) => c.body) })));
    // The landing queue's safety net (#458): a queue left waiting (a run that wrote its labels and died before `landNext`) moves on.
    landNext();
    console.log(`Polled ${all.length} issue${all.length === 1 ? '' : 's'}.`);
    break;
  }
  case 'stuck':
    stuck();
    break;
  case 'died': {
    // The last step of a stage's job that failed: the issue is blocked now, by the job, rather than when a poll sees the dead run.
    const issue = Number(values.issue);
    if (!Number.isInteger(issue) || issue <= 0) fail('died: --issue <n> is required.');
    const stage = values.stage as Stage;
    if (!STAGES.includes(stage)) fail(`died: --stage is one of ${STAGES.join(', ')}.`);
    const now = labelsOf(issue);
    const e = onDied(stage, now);
    apply(issue, e);
    break;
  }
  case 'board': {
    // Who has the hand on each issue, the oldest wait first, and what each has cost so far (the ledger, at list price).
    const raw = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number,title,labels,comments'])) as {
      number: number;
      title: string;
      labels: { name: string }[];
      comments: { body: string }[];
    }[];
    const rows = raw.map((i) => ({ ...i, labels: i.labels.map((l) => l.name) })).filter((i) => i.labels.some((l) => l.startsWith('pipe:')));
    const rank = (l: readonly string[]): number => (l.includes(CREDITS) ? 2 : l.includes('pipe:blocked') ? 0 : approvalKind(l) && l.includes(WAIT.spec) ? 3 : approvalKind(l) ? 1 : l.includes('pipe:queued') ? 4 : l.includes('pipe:local') ? 5 : 2);
    let sum = 0;
    for (const i of rows.sort((a, b) => rank(a.labels) - rank(b.labels) || a.number - b.number)) {
      const total = ledgerTotal(i.comments.find((c) => c.body.trimStart().startsWith(LEDGER_MARK))?.body ?? null);
      sum += total.cost;
      console.log(`#${String(i.number).padEnd(4)} ${boardLine(i.labels, i.labels.includes(CREDITS) ? creditNoteOf(i.comments) : '').padEnd(52)} ${total.runs > 0 ? `$${total.cost.toFixed(2)} in ${total.runs} run${total.runs === 1 ? '' : 's'}` : ''.padEnd(1)}  ${i.title.slice(0, 70)}`);
    }
    if (rows.length === 0) console.log('No issue in the pipeline.');
    console.log(`Slots: ${wip} (PIPELINE_WIP), ${inFlight(rows)} held. Spent on the open issues: $${sum.toFixed(2)} at list price.`);
    break;
  }
  case 'adopt': {
    // The issues written before the pipeline: each waits at its spec stop, where a `/go` starts it. Nothing is dispatched.
    const raw = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '1000', '--json', 'number,title,labels'])) as { number: number; title: string; labels: { name: string }[] }[];
    let n = 0;
    for (const i of raw) {
      if (!adoptable(i.labels.map((l) => l.name))) continue;
      n++;
      console.log(`#${i.number} ${i.title}`);
      write(['issue', 'edit', String(i.number), '--add-label', WAIT.spec]);
    }
    console.log(`${n} issue${n === 1 ? '' : 's'} adopted at ${WAIT.spec}.`);
    break;
  }
  case 'labels': {
    for (const l of LABELS) write(['label', 'create', l.name, '--color', l.color, '--description', l.description, '--force']);
    // The retired batches' labels go (the owner, 2026-12-01): the open issues that carry one keep their other labels.
    const names = (JSON.parse(gh(['label', 'list', '--limit', '1000', '--json', 'name'])) as { name: string }[]).map((l) => l.name);
    for (const name of retiredLabels(names)) write(['label', 'delete', name, '--yes']);
    break;
  }
  default:
    fail('Usage: npm run pipeline -- route | brief … | finish … | done --issue n --stage s --outcome o | poll | stuck | promote | board | adopt | labels [--dry-run]');
}
