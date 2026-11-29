/*
 * A builder's balance measures (#54, 2026-11-29). A builder runs no heavy balance block itself: two `raid` runs, the branch and its
 * base, did not fit in its run's time limit, twice. It names what it wants measured in `.pipeline/measure.json` and ends its run; the
 * build stage then measures every side at once on GitHub's runners (`fanout.ts` `runSides`: the base, the branch, and up to
 * three candidate commits, each block on its own runner), compares each with the base by the dashboard's own rule
 * (`compare.ts`), writes the result to `.pipeline/measured.md` and hands it back to the builder for one more run.
 *
 *   { "blocks": ["raid"], "why": "the vulnerabilities move raid bosses" }
 *   { "blocks": ["combat", "bosses"], "base": "measure-base", "variants": [{ "label": "threat 4", "ref": "try-threat-4" }] }
 *
 * `base` and a variant's `ref` are commits of the builder's worktree (a branch it made there, a sha): the default base is where the
 * work left its feature branch. The branch's own head is always measured. Pure but for `runMeasure`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareToRefs, readSnapshot } from '../workflow/compare.ts';
import { balanceParts, resultsOf, runSides, takeSnapshot, type PartResult, type Side } from '../workflow/fanout.ts';

/** The request's file, in the worktree's `.pipeline/`. */
export const MEASURE_FILE = 'measure.json';
/** What the pipeline measured, in the same folder: the builder's next run reads it. */
export const MEASURED_FILE = 'measured.md';
/** How many times a build run hands a measure back to its builder: a tuning loop of two looks, then the step is finished or reported. */
export const MEASURE_ROUNDS = 2;
export const MAX_BLOCKS = 8;
export const MAX_VARIANTS = 3;

export interface MeasureRequest {
  blocks: string[];
  /** The commit to compare with; none: where the work left its feature branch. */
  base?: string;
  variants: { label: string; ref: string }[];
  why: string;
}

/** A ref a request may name: a branch or a sha of the worktree, never an option of git. */
const REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

/** The request read from its file: checked against the blocks the worktree's balance script knows, or why it cannot be run. */
export function parseMeasure(json: string, known: readonly string[]): { request: MeasureRequest; error: null } | { request: null; error: string } {
  const no = (error: string) => ({ request: null, error });
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    return no(`\`${MEASURE_FILE}\` is not JSON (${(e as Error).message}).`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return no(`\`${MEASURE_FILE}\` must hold an object: { "blocks": ["raid"] }.`);
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.blocks) || r.blocks.length === 0 || r.blocks.some((b) => typeof b !== 'string')) return no('`blocks` must list at least one balance block.');
  const blocks = [...new Set(r.blocks as string[])];
  if (blocks.length > MAX_BLOCKS) return no(`at most ${MAX_BLOCKS} blocks a measure (${blocks.length} asked).`);
  const unknown = blocks.filter((b) => !known.includes(b));
  if (unknown.length > 0) return no(`unknown block ${unknown.map((b) => `\`${b.slice(0, 40)}\``).join(', ')}: the blocks are ${known.join(', ')}.`);
  if (r.base !== undefined && (typeof r.base !== 'string' || !REF.test(r.base))) return no('`base` must be a branch or a commit of your worktree.');
  const listed = r.variants === undefined ? [] : r.variants;
  if (!Array.isArray(listed)) return no('`variants` must be a list of { "label", "ref" }.');
  if (listed.length > MAX_VARIANTS) return no(`at most ${MAX_VARIANTS} variants a measure (${listed.length} asked).`);
  const variants: MeasureRequest['variants'] = [];
  for (const v of listed as unknown[]) {
    const x = v as { label?: unknown; ref?: unknown } | null;
    if (!x || typeof x.label !== 'string' || x.label.trim() === '' || typeof x.ref !== 'string' || !REF.test(x.ref)) return no('each variant is { "label": "<a few words>", "ref": "<a branch or a commit of your worktree>" }.');
    variants.push({ label: x.label.replace(/\s+/g, ' ').trim().slice(0, 60), ref: x.ref });
  }
  return { request: { blocks, ...(typeof r.base === 'string' ? { base: r.base } : {}), variants, why: typeof r.why === 'string' ? r.why.replace(/\s+/g, ' ').trim().slice(0, 400) : '' }, error: null };
}

export interface MeasuredSide {
  /** `base`, `head`, `v1`… */
  name: string;
  /** « the base », « this branch », « variant « threat 4 » ». */
  label: string;
  sha: string;
}

/** The sides of a request, in the order they are reported: the base, the branch's head, then the variants. */
export function sidesOf(request: MeasureRequest, shas: { base: string; head: string; variants: readonly string[] }): MeasuredSide[] {
  return [
    { name: 'base', label: 'the base', sha: shas.base },
    { name: 'head', label: 'this branch', sha: shas.head },
    ...request.variants.map((v, i) => ({ name: `v${i + 1}`, label: `variant « ${v.label} »`, sha: shas.variants[i] })),
  ];
}

/** What one side gave: its comparison with the base, or why it has none. */
export interface SideOutcome {
  side: MeasuredSide;
  ok: boolean;
  /** The comparison's lines (a side that ran), or the end of the failed parts' output. */
  text: string;
}

/** The report the builder reads and the issue shows: each side against the base, a failed side with the end of its output. */
export function measuredReport(request: MeasureRequest, round: number, outcomes: readonly SideOutcome[], more: boolean): string {
  const base = outcomes.find((o) => o.side.name === 'base');
  const lines = [
    `# Measured by the pipeline (measure ${round}): ${request.blocks.join(', ')}`,
    '',
    ...(request.why ? [`Asked for: ${request.why}`, ''] : []),
    `Every side ran the same blocks with the same seeds on GitHub's runners. The base is \`${base?.side.sha.slice(0, 7) ?? '?'}\`${request.base ? ` (\`${request.base}\`, as asked)` : ' (where this work left its feature branch)'}. A line is a number that moved beyond the seeds' noise; a block with none did not move.`,
  ];
  if (base && !base.ok) lines.push('', '## The base did not run', '', 'Nothing can be compared with it:', '', '~~~~~', base.text, '~~~~~');
  for (const o of outcomes.filter((x) => x.side.name !== 'base')) {
    lines.push('', `## ${o.side.label[0].toUpperCase()}${o.side.label.slice(1)} (\`${o.side.sha.slice(0, 7)}\`) against the base`, '');
    if (!o.ok) lines.push('Its run failed:', '', '~~~~~', o.text, '~~~~~');
    else if (!base?.ok) lines.push('It ran, with no base to compare with. Its snapshot is kept beside this file.');
    else lines.push(o.text);
  }
  lines.push('', more ? `You may ask for one more measure (\`.pipeline/${MEASURE_FILE}\` again), or finish the step.` : 'This was the last measure of this run: finish the step with these numbers.');
  return `${lines.join('\n')}\n`;
}

const tail = (s: string, n: number): string => (s.length > n ? `…${s.slice(-n)}` : s);

/** The blocks the worktree's balance script knows (`balance.ts --list`), or null when it cannot say. */
export function knownBlocks(worktree: string): string[] | null {
  const r = spawnSync(process.execPath, ['tools/balance.ts', '--list'], { cwd: worktree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  try {
    return (JSON.parse(r.stdout) as { blocks: { id: string }[] }).blocks.map((b) => b.id);
  } catch {
    return null;
  }
}

/** Whether a commit's balance script can run as shards (`--shard`, from 2026-11-29): a base from before it runs its blocks whole. */
export function shardable(worktree: string, sha: string): boolean {
  const r = spawnSync('git', ['show', `${sha}:tools/balance/options.ts`], { cwd: worktree, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return r.status === 0 && r.stdout.includes("name: 'shard'");
}

/** A ref of the worktree as a commit, or null. */
export function commitOf(worktree: string, ref: string): string | null {
  const r = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: worktree, encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() !== '' ? r.stdout.trim() : null;
}

/**
 * Measures a request: every side on GitHub's runners at once, each compared with the base. Returns the report (also written to
 * `.pipeline/measured.md`, the snapshots beside it in `.pipeline/measures/<round>/`). `error` is a request that could not be run at
 * all (a ref that is no commit, the run that could not start): the report then says so, and nothing was measured.
 */
export function runMeasure(worktree: string, request: MeasureRequest, defaultBase: string, round: number, more: boolean, log: (line: string) => void = console.log): { report: string; error: string | null } {
  const dir = join(worktree, '.pipeline');
  const out = join(dir, 'measures', String(round));
  mkdirSync(out, { recursive: true });
  const refused = (error: string): { report: string; error: string } => {
    const report = `# Not measured (measure ${round})\n\nThe pipeline could not run the measure you asked for: ${error}\n`;
    writeFileSync(join(dir, MEASURED_FILE), report);
    return { report, error };
  };
  const head = commitOf(worktree, 'HEAD');
  const base = commitOf(worktree, request.base ?? defaultBase);
  const variants = request.variants.map((v) => commitOf(worktree, v.ref));
  if (!head) return refused('the worktree has no HEAD commit.');
  if (!base) return refused(`the base \`${request.base ?? defaultBase}\` is not a commit of the worktree.`);
  const missing = request.variants.filter((_, i) => !variants[i]);
  if (missing.length > 0) return refused(`${missing.map((v) => `\`${v.ref}\``).join(', ')} ${missing.length === 1 ? 'is' : 'are'} not a commit of the worktree.`);
  const sides = sidesOf(request, { base, head, variants: variants as string[] });
  let results: PartResult[];
  try {
    results = runSides(sides.map((s): Side => ({ name: s.name, sha: s.sha, parts: balanceParts(request.blocks, `measure ${s.name}`, shardable(worktree, s.sha)) })), { cwd: worktree, keep: join(out, 'parts'), timeoutMin: 90, log });
  } catch (e) {
    return refused((e as Error).message);
  }
  const snapshot = (name: string): string => join(out, `${name}.json`);
  // A block cut across runners is rendered by the balance script of the commit it ran: the worktree for its head, a detached
  // checkout made for the time of the render for another side (no install: the script needs only the tree).
  const inTree = (s: MeasuredSide, fn: (tree: string) => boolean): boolean => {
    if (s.sha === head) return fn(worktree);
    const tree = join(out, `tree-${s.name}`);
    rmSync(tree, { recursive: true, force: true });
    if (spawnSync('git', ['worktree', 'add', '--detach', '--force', tree, s.sha], { cwd: worktree, encoding: 'utf8' }).status !== 0) return false;
    try {
      return fn(tree);
    } finally {
      spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: worktree, encoding: 'utf8' });
    }
  };
  const ran = new Map(sides.map((s) => {
    const mine = resultsOf(results, s.name);
    return [s.name, mine.length > 0 && mine.every((r) => r.ok) && inTree(s, (tree) => takeSnapshot(mine, request.blocks, snapshot(s.name), tree))] as const;
  }));
  const outcomes = sides.map((s): SideOutcome => {
    if (!ran.get(s.name)) {
      const red = resultsOf(results, s.name).filter((r) => !r.ok);
      return { side: s, ok: false, text: red.map((r) => `--- ${r.part.id} ---\n${tail(r.log, 1500)}`).join('\n\n') || '(its parts left no snapshot)' };
    }
    if (s.name === 'base' || !ran.get('base') || !existsSync(snapshot('base'))) return { side: s, ok: true, text: '' };
    try {
      return { side: s, ok: true, text: compareToRefs(readSnapshot(snapshot(s.name)), [{ name: `the base ${base.slice(0, 7)}`, snap: readSnapshot(snapshot('base')) }]).join('\n') };
    } catch (e) {
      return { side: s, ok: true, text: `(the comparison could not be made: ${(e as Error).message})` };
    }
  });
  const report = measuredReport(request, round, outcomes, more);
  writeFileSync(join(dir, MEASURED_FILE), report);
  return { report, error: null };
}
