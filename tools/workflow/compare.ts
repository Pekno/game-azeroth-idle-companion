/*
 * What `npm run integrate` prints after it runs a few balance blocks: each block's numbers against the newest committed
 * ref (balance/refs) that holds that block. The rule for « moved » is the dashboard's, not a second one: diffSnapshots,
 * significant (twice the standard error of the difference, else REL_THRESHOLD) and diffConfig of tools/balance/report.ts.
 * A difference is information for the session to read, never a failure.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { diffConfig, diffSnapshots, reviveSnapshot, type MetricDiff, type Snapshot } from '../balance/report.ts';
import { ancestorsFor, type BasePick, type BaseCommit, git, mainBeforePicks } from './lib.ts';

export interface RefFile {
  /** `122-aef4645-stacking` (the file's name without `.json`). */
  name: string;
  snap: Snapshot;
}

/**
 * A snapshot file read back: parsed and revived (JSON wrote a metric no seed reached as null, it is NaN again). The one
 * reader of the comparison, for the refs and the new run alike: a snapshot compared unrevived reads its nulls as 0.
 */
export function readSnapshot(path: string): Snapshot {
  return reviveSnapshot(JSON.parse(readFileSync(path, 'utf8')) as Snapshot);
}

/** The committed refs under `dir`, read by readSnapshot, newest run first. */
export function loadRefs(dir: string): RefFile[] {
  const out: RefFile[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) out.push({ name: f.replace(/\.json$/, ''), snap: readSnapshot(join(dir, f)) });
  return out.sort((a, b) => (a.snap.meta.date < b.snap.meta.date ? 1 : a.snap.meta.date > b.snap.meta.date ? -1 : 0));
}

/**
 * The first-parent commits of `ref` up to the merge-base of `cwd`'s HEAD with it (that one first), newest first, each with the
 * paths it changed: what mainBeforePick needs to say which base run is the branch's own. The git calls stay here, the choice is
 * pure (lib.ts). `base` is the merge-base's sha; both are empty when the ref is unknown (a base run is then found by a legacy name only).
 */
export function baseCommits(cwd: string, ref = 'origin/main', max = 80): { base: string; commits: BaseCommit[] } {
  try {
    const base = git(['merge-base', 'HEAD', ref], cwd);
    const log = git(['log', '--first-parent', '--diff-merges=first-parent', `-n${max}`, '--name-only', '--format=%x00%H', base], cwd);
    const commits = log.split('\0').filter(Boolean).map((chunk): BaseCommit => {
      const [sha, ...paths] = chunk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      return { sha, paths };
    });
    return { base, commits };
  } catch {
    return { base: '', commits: [] };
  }
}

/**
 * The base's « before » runs of `blocks` in `dir` (local/workflow/main-v<X.Y.Z>@<sha>-<blocks>.json, `npm run balance:main`,
 * issue #170): one file a block, picked by mainBeforePick (the branch's own base commit, else a stale or legacy one), read like the
 * refs and put in front of them, so each block is compared with its base before any committed ref. `picks` says how good each is.
 */
export function loadMainBefores(dir: string, version: string, commits: readonly BaseCommit[], blocks: readonly string[]): { befores: RefFile[]; picks: { block: string; pick: BasePick | null }[] } {
  if (!existsSync(dir)) return { befores: [], picks: blocks.map((block) => ({ block, pick: null })) };
  const picks = mainBeforePicks(readdirSync(dir), (b) => ancestorsFor(commits, b), version, blocks);
  const files = [...new Set(picks.flatMap((p) => (p.pick ? [p.pick.file] : [])))];
  return { befores: files.map((f) => ({ name: f.replace(/\.json$/, ''), snap: readSnapshot(join(dir, f)) })), picks };
}

/** The newest of `refs` (already newest first) that holds the block. */
export function refWith(block: string, refs: readonly RefFile[]): RefFile | undefined {
  return refs.find((r) => r.snap.blocks.some((b) => b.id === block));
}

const ARG_IGNORED = new Set(['blocks', 'jobs', 'label']);

/** The report options set on both sides that differ (a block run with other seeds is not comparable to the ref; an option the ref predates is not a difference). */
export function argDiffs(a: Snapshot, b: Snapshot): string[] {
  return Object.keys({ ...a.args, ...b.args })
    .filter((k) => !ARG_IGNORED.has(k) && k in a.args && k in b.args && a.args[k] !== b.args[k])
    .map((k) => `${k} ${a.args[k]} → ${b.args[k]}`);
}

/** A metric's value; `n/a` for NaN and for anything that is not a number (a null a caller forgot to revive). */
const fmt = (n: unknown): string => (typeof n !== 'number' || Number.isNaN(n) ? 'n/a' : Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2));

function pct(rel: number | undefined): string {
  if (rel === undefined || Number.isNaN(rel)) return ''; // NaN: one side has no value, no percentage to give
  if (!Number.isFinite(rel)) return ' (from 0)';
  return ` (${rel >= 0 ? '+' : ''}${(rel * 100).toFixed(1)} %)`;
}

/** One moved metric as a line. */
export function diffLine(d: MetricDiff): string {
  const unit = d.unit ? ` ${d.unit}` : '';
  return `    ${d.key}: ${fmt(d.a!.value)} → ${fmt(d.b!.value)}${unit}${pct(d.rel)}`;
}

/** How big a move is, for the order of the list: a value that appeared or vanished (NaN) or rose from 0 comes first. */
const size = (d: MetricDiff): number => (d.rel === undefined ? 0 : Number.isNaN(d.rel) || !Number.isFinite(d.rel) ? Number.MAX_VALUE : Math.abs(d.rel));

/** How many moved metrics a block lists before saying « and n more ». */
export const SHOWN = 12;

/**
 * The comparison text: for each block of `snap`, the newest ref holding it, the metrics that moved beyond the noise
 * (the biggest relative moves first), and the CONFIG leaves that differ from that ref. Never throws on a missing ref.
 */
export function compareToRefs(snap: Snapshot, refs: readonly RefFile[]): string[] {
  const lines: string[] = [];
  const configSeen = new Set<string>();
  for (const block of snap.blocks) {
    const ref = refWith(block.id, refs);
    if (!ref) {
      lines.push(`${block.id}: no ref holds this block, nothing to compare with.`);
      continue;
    }
    const a: Snapshot = { ...ref.snap, blocks: ref.snap.blocks.filter((b) => b.id === block.id) };
    const b: Snapshot = { ...snap, blocks: [block] };
    const diffs = diffSnapshots(a, b);
    const both = diffs.filter((d) => d.a && d.b);
    const moved = both.filter((d) => d.significant).sort((x, y) => size(y) - size(x));
    const added = diffs.filter((d) => !d.a).length;
    const gone = diffs.filter((d) => !d.b).length;
    const args = argDiffs(ref.snap, snap);
    lines.push(`${block.id}: against ${ref.name} (${ref.snap.meta.date.slice(0, 10)}): ${both.length} metrics compared, ${moved.length} moved beyond the noise${added || gone ? `, ${added} new, ${gone} gone` : ''}.`);
    if (args.length) lines.push(`    (other options than the ref's: ${args.join(', ')}: the comparison may be noise)`);
    for (const d of moved.slice(0, SHOWN)) lines.push(diffLine(d));
    if (moved.length > SHOWN) lines.push(`    … and ${moved.length - SHOWN} more (the dashboard compares the snapshot with the ref in full)`);
    if (!configSeen.has(ref.name)) {
      configSeen.add(ref.name);
      const cfg = diffConfig(ref.snap.config, snap.config);
      if (cfg.length) lines.push(`    CONFIG differs from ${ref.name} in ${cfg.length} value${cfg.length === 1 ? '' : 's'}: ${cfg.slice(0, 5).map((c) => c.path).join(', ')}${cfg.length > 5 ? ', …' : ''}`);
    }
  }
  return lines;
}
