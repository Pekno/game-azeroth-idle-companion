/*
 * The balance report as data: what `node tools/balance.ts --json <file>` (and tools/balance/sandbox.ts) writes, and
 * what the local dashboard (tools/dashboard) lists, compares and charts. Pure: no Node and no DOM, so both the tools
 * and the dashboard's page import it.
 *
 * A snapshot is one run of the report: its blocks in the report's order, each with its text (the lines the CLI
 * prints), its numbers (metrics, keyed so that two runs line up) and its curves (series); and what the run was made
 * of (the commit, the args, CONFIG as it was, the content's hashes), so that a comparison says what changed as well as
 * what moved.
 */

/**
 * What a number is about, for the dashboard to put it in its row and draw its icon: a class (ClassId: `Guerrier`), a
 * race (`elfe-de-la-nuit`), a role (`tank`, `heal`, `dps`), a side (`alliance`, `horde`), a zone (`zone:12`), a dungeon
 * (`dungeon:36`), a raid (`raid:409`), an item quality (`green`), a reputation rank (its name), a roll policy (`fair`),
 * an item (`item:<id>`), a supply tier (food or drink, by its level), a level, an outing length (steps), a week or an hour
 * of a run; `other` for the rest (a hero of the outing-length rows, a variant). `label` is what to write (the id when
 * absent).
 */
export type EntityKind = 'class' | 'race' | 'role' | 'faction' | 'zone' | 'dungeon' | 'raid' | 'quality' | 'rank' | 'policy' | 'item' | 'food' | 'drink' | 'level' | 'steps' | 'week' | 'hour' | 'other';

export interface EntityRef {
  kind: EntityKind;
  id: string;
  label?: string;
}

/** A category of a block, outermost first: a plain title (« Level 18 », « By dungeon ») or a thing with its icon. */
export type GroupPart = string | EntityRef;

/** One number of the report. `value` is a mean over the seeds when `n` is there, with their spread (`sd`, `min`, `max`). */
export interface Metric {
  /** Stable and dotted, the same from run to run: `zone.solo.levelPerMin`, `zones.<zoneId>.minPerLevel`. */
  key: string;
  label: string;
  /** « XP/min », « %/min », « copper/h », « runs/h », « h »… */
  unit?: string;
  value: number;
  sd?: number;
  n?: number;
  min?: number;
  max?: number;
  /** What the game aims at (CONFIG.scale.climb's minutes per level, say). */
  target?: number;
  /** Timing-dependent (throughput, compute time): shown, never flagged as a change. */
  noisy?: boolean;
  /**
   * Its categories in the block, outermost first: the dashboard nests them as collapsible sections, so « Level 18 » is
   * written once over its numbers rather than in each label. None: the block's top level.
   */
  group?: GroupPart[];
  /**
   * The thing it is about: the numbers of a category that have rows make a table, one row per thing (with its icon) and
   * one column per `col`. None: a plain line of its category.
   */
  row?: EntityRef;
  /** Its short name in its row, its column (« level/min », « XP/min »): the label when absent. */
  col?: string;
  /**
   * One of the block's few key numbers (two to six): a tile at the top of the block. A string is the tile's caption, for
   * a row picked among others (« slowest class », « most gold/h »); `true` lets the tile name its category.
   */
  headline?: boolean | string;
}

/** A curve: minutes per level from 1 to 59, XP per minute by zone level, bosses down by week… */
export interface Series {
  key: string;
  label: string;
  /** The y unit; `xLabel` names the x axis (« level », « week », « hour »). */
  unit?: string;
  xLabel?: string;
  x: number[];
  /** NaN where there is no value (a level the climb never reached): the chart leaves a gap. */
  y: number[];
  target?: number[];
}

/** One block of the report: its text as the CLI prints it, its numbers and its curves, and its render time. */
export interface BlockResult {
  id: string;
  title: string;
  lines: string[];
  metrics: Metric[];
  series: Series[];
  /** The block's own compute: the sum of its units' ms (shared units counted in each block that needs them) plus its render. */
  ms: number;
}

export interface GitInfo {
  sha: string;
  branch: string;
  /** Uncommitted changes in the tree when the run started, and the files they touch (`git status --porcelain`). */
  dirty: boolean;
  changed: string[];
  subject: string;
}

export interface SnapshotMeta {
  /** ISO date of the run's start. */
  date: string;
  git: GitInfo;
  /** The game's version (the top entry of src/ui/changelog.ts, its vNN; package.json's before v118). */
  version: string;
  node: string;
  /** Worker threads the units ran on (1: in process). */
  jobs: number;
  wallMs: number;
  label?: string;
  /** Each unit's compute, `<measure> <key>` → ms: the next run schedules the longest first. */
  unitMs: Record<string, number>;
}

export type SnapshotKind = 'balance' | 'sandbox';

export interface Snapshot {
  schema: 1;
  kind: SnapshotKind;
  /** `<yyyymmdd-hhmmss>-<sha7>`: sorts by date, names its file. */
  id: string;
  meta: SnapshotMeta;
  /** The CLI's options as given (the defaults filled in). */
  args: Record<string, string>;
  /** CONFIG (src/sim/config.ts) as the run had it. */
  config: unknown;
  /** sha-256 of src/content/base.json and src/content/world.json, hex. */
  contentHash: { base: string; world: string };
  blocks: BlockResult[];
}

/**
 * A snapshot as read back from its JSON: JSON writes NaN (a seed that never got there, a raid never cleared) as null,
 * so the metrics' and series' numbers turn back into NaN. In place; returns it.
 */
export function reviveSnapshot(s: Snapshot): Snapshot {
  const num = (v: unknown): number => (typeof v === 'number' ? v : NaN);
  const opt = (v: unknown): number | undefined => (v === undefined ? undefined : num(v));
  for (const b of s.blocks) {
    for (const m of b.metrics) {
      m.value = num(m.value);
      for (const k of ['sd', 'min', 'max', 'target'] as const) if (k in m) m[k] = opt(m[k]);
    }
    for (const x of b.series) {
      x.y = x.y.map(num);
      if (x.target) x.target = x.target.map(num);
    }
  }
  return s;
}

/** `<yyyymmdd-hhmmss>-<sha7>` for a run started at `date` on commit `sha`. */
export function snapshotId(date: Date, sha: string): string {
  const p = (v: number) => String(v).padStart(2, '0');
  const d = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `${d}-${sha.slice(0, 7) || 'nogit'}`;
}

/** A mean over the seeds with its spread: what `Metric` keeps of a per-seed array (NaN entries left out). */
export function stats(xs: readonly number[]): Pick<Metric, 'value' | 'sd' | 'n' | 'min' | 'max'> {
  const v = xs.filter((x) => !Number.isNaN(x));
  const n = v.length;
  if (!n) return { value: NaN, n: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  return { value: mean, sd, n, min: Math.min(...v), max: Math.max(...v) };
}

/** Under this relative change, a metric without a spread on both sides is not flagged. */
export const REL_THRESHOLD = 0.05;

/**
 * Whether `b` moved from `a` beyond the noise: with a spread on both sides, by more than twice the standard error of
 * the difference of the means; otherwise, by more than REL_THRESHOLD of `a`. A noisy metric never is.
 */
export function significant(a: Metric, b: Metric): boolean {
  if (a.noisy || b.noisy) return false;
  if (Number.isNaN(a.value) || Number.isNaN(b.value)) return Number.isNaN(a.value) !== Number.isNaN(b.value);
  const d = b.value - a.value;
  if (d === 0) return false;
  if (a.sd != null && b.sd != null && (a.n ?? 0) > 1 && (b.n ?? 0) > 1) {
    const se = Math.sqrt(a.sd ** 2 / a.n! + b.sd ** 2 / b.n!);
    return Math.abs(d) > 2 * se;
  }
  if (a.value === 0) return true;
  return Math.abs(d / a.value) > REL_THRESHOLD;
}

export interface MetricDiff {
  block: string;
  key: string;
  label: string;
  unit?: string;
  /** Undefined when the metric is only on one side (a block run on one side only, a zone added). */
  a?: Metric;
  b?: Metric;
  delta?: number;
  /** delta / a.value (Infinity from 0). */
  rel?: number;
  significant: boolean;
}

/** Every metric of either snapshot, lined up by block and key, in `b`'s order (then `a`'s leftovers). */
export function diffSnapshots(a: Snapshot, b: Snapshot): MetricDiff[] {
  const index = (s: Snapshot) => {
    const m = new Map<string, { block: string; m: Metric }>();
    for (const bl of s.blocks) for (const x of bl.metrics) m.set(x.key, { block: bl.id, m: x });
    return m;
  };
  const A = index(a);
  const B = index(b);
  const out: MetricDiff[] = [];
  const row = (key: string): MetricDiff => {
    const x = A.get(key);
    const y = B.get(key);
    const ref = (y ?? x)!;
    const d: MetricDiff = { block: ref.block, key, label: ref.m.label, unit: ref.m.unit, a: x?.m, b: y?.m, significant: false };
    if (x && y) {
      d.delta = y.m.value - x.m.value;
      d.rel = x.m.value === 0 ? (d.delta === 0 ? 0 : Infinity) : d.delta / Math.abs(x.m.value);
      d.significant = significant(x.m, y.m);
    }
    return d;
  };
  for (const key of B.keys()) out.push(row(key));
  for (const key of A.keys()) if (!B.has(key)) out.push(row(key));
  return out;
}

export interface ConfigChange {
  /** Dotted, with indexes: `zone.fight.levelK.2.1`. */
  path: string;
  a: unknown;
  b: unknown;
}

/** The leaves that differ between two CONFIGs (or any two JSON values), a missing side undefined. */
export function diffConfig(a: unknown, b: unknown, path = ''): ConfigChange[] {
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (isObj(a) && isObj(b) && Array.isArray(a) === Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.flatMap((k) => diffConfig(a[k], b[k], path ? `${path}.${k}` : k));
  }
  return Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b) ? [] : [{ path, a, b }];
}
