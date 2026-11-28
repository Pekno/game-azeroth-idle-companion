/*
 * Showing a snapshot: the flat metrics table, the series charts with the baseline overlaid, loading and listing
 * snapshots, and a line diff of two texts (the block card itself is block-view.ts). Used by Balance, History and Sandbox.
 */
import type { RunSummary } from './api-types.ts';
import { lineChart, fmtNum, PALETTE, type ChartSeries } from './chart.ts';
import { fmtDelta, fmtValue } from './format.ts';
import { api, h, runLabel } from './ui.ts';
import { reviveSnapshot, significant, type Metric, type Series, type Snapshot } from '../balance/report.ts';

/** `run:<id>` (local balance run) or `ref:<file>` (committed). */
export type Source = string;

const cache = new Map<string, Promise<Snapshot>>();

export function loadSnapshot(src: Source, kind: 'balance' | 'sandbox' = 'balance'): Promise<Snapshot> {
  let p = cache.get(src);
  if (!p) {
    const [type, id] = [src.slice(0, src.indexOf(':')), src.slice(src.indexOf(':') + 1)];
    p = api<Snapshot>(type === 'ref' ? `/refs/${encodeURIComponent(id)}` : `/runs/${kind}/${encodeURIComponent(id)}`).then(reviveSnapshot);
    p.catch(() => cache.delete(src));
    cache.set(src, p);
  }
  return p;
}
export const forgetSnapshot = (src: Source): void => void cache.delete(src);

export interface Entry {
  src: Source;
  summary: RunSummary;
  isRef: boolean;
  label: string;
}

/** Every local balance run and committed ref, newest first. */
export async function listEntries(): Promise<Entry[]> {
  const [runs, refs] = await Promise.all([api<RunSummary[]>('/runs?kind=balance'), api<RunSummary[]>('/refs').catch(() => [] as RunSummary[])]);
  const all: Entry[] = [
    ...runs.map((s) => ({ src: `run:${s.id}`, summary: s, isRef: false, label: runLabel(s) })),
    ...refs.map((s) => ({ src: `ref:${s.file}`, summary: s, isRef: true, label: `ref · ${runLabel(s)}` })),
  ];
  return all.sort((a, b) => (a.summary.date < b.summary.date ? 1 : -1));
}

/* ---------- metrics ---------- */

/** The flat table, for snapshots whose metrics carry no structure (and the sandbox's A/B). */
export function metricsTable(metrics: Metric[], base?: Map<string, Metric>): HTMLElement {
  const cols = ['Metric', 'Value', '± sd', 'n', 'min – max', 'Target'];
  if (base) cols.push('Δ');
  const t = h('table', { class: 'metrics' }, h('thead', {}, h('tr', {}, ...cols.map((c, i) => h('th', { class: i ? 'num' : '' }, c)))));
  const body = h('tbody');
  for (const m of metrics) {
    const b = base?.get(m.key);
    const sig = !!b && significant(b, m);
    const tr = h('tr', { class: sig ? 'sig' : '' });
    tr.append(
      h('td', { title: m.key }, m.label, m.noisy ? h('span', { class: 'tag' }, 'noisy') : null),
      h('td', { class: 'num strong' }, fmtValue(m)),
      h('td', { class: 'num muted' }, m.sd != null ? fmtNum(m.sd) : ''),
      h('td', { class: 'num muted' }, m.n != null ? String(m.n) : ''),
      h('td', { class: 'num muted' }, m.min != null && m.max != null ? `${fmtNum(m.min)} – ${fmtNum(m.max)}` : ''),
      h('td', { class: 'num muted' }, m.target != null ? fmtValue({ value: m.target, unit: m.unit }) : ''),
    );
    if (base) tr.append(h('td', { class: 'num' }, b ? fmtDelta(m, b, sig) : h('span', { class: 'delta new' }, 'new')));
    body.append(tr);
  }
  t.append(body);
  return t;
}

export const metricMap = (s: Snapshot | undefined): Map<string, Metric> => {
  const m = new Map<string, Metric>();
  for (const b of s?.blocks ?? []) for (const x of b.metrics) m.set(x.key, x);
  return m;
};

/* ---------- series ---------- */

const lvl = (v: number): string => String(Math.round(v * 10) / 10);

/** A series chart; `base` (the baseline's series of the same key) is overlaid dashed in the same color. */
export function seriesChart(s: Series, base?: Series, baseName = 'baseline'): HTMLElement {
  const list: ChartSeries[] = [{ label: s.label, x: s.x, y: s.y, color: PALETTE[0] }];
  if (base) list.push({ label: `${s.label} (${baseName})`, x: base.x, y: base.y, color: PALETTE[0], dash: 'dashed' });
  if (s.target) list.push({ label: 'target', x: s.x, y: s.target, color: PALETTE[3], dash: 'dotted', step: true });
  return lineChart({ title: s.label, xLabel: s.xLabel, yLabel: s.unit, series: list, xFormat: lvl });
}

/** Two runs on one chart (compare): B solid, A dashed. */
export function compareChart(a: Series, b: Series, aName: string, bName: string): HTMLElement {
  const list: ChartSeries[] = [
    { label: bName, x: b.x, y: b.y, color: PALETTE[0] },
    { label: aName, x: a.x, y: a.y, color: PALETTE[0], dash: 'dashed' },
  ];
  if (b.target) list.push({ label: 'target', x: b.x, y: b.target, color: PALETTE[3], dash: 'dotted', step: true });
  return lineChart({ title: b.label, xLabel: b.xLabel, yLabel: b.unit, series: list, xFormat: lvl });
}

/* ---------- line diff ---------- */

export interface DiffLine {
  op: ' ' | '+' | '-';
  text: string;
}

/** A line diff by longest common subsequence (the blocks' texts are a few hundred lines at most). */
export function lineDiff(a: string[], b: string[]): DiffLine[] {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) out.push({ op: ' ', text: a[i++] }), j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: '-', text: a[i++] });
    else out.push({ op: '+', text: b[j++] });
  }
  while (i < n) out.push({ op: '-', text: a[i++] });
  while (j < m) out.push({ op: '+', text: b[j++] });
  return out;
}

/** The changed lines with 2 lines of context; null when the texts are the same. */
export function diffView(a: string[], b: string[]): HTMLElement | null {
  const d = lineDiff(a.slice(0, 1500), b.slice(0, 1500));
  if (!d.some((l) => l.op !== ' ')) return null;
  const keep = new Array<boolean>(d.length).fill(false);
  d.forEach((l, i) => {
    if (l.op !== ' ') for (let k = Math.max(0, i - 2); k <= Math.min(d.length - 1, i + 2); k++) keep[k] = true;
  });
  const pre = h('pre', { class: 'report diff' });
  let gap = false;
  d.forEach((l, i) => {
    if (!keep[i]) {
      gap = true;
      return;
    }
    if (gap) pre.append(h('span', { class: 'd-gap' }, '  …\n'));
    gap = false;
    pre.append(h('span', { class: l.op === '+' ? 'd-add' : l.op === '-' ? 'd-del' : '' }, `${l.op} ${l.text}\n`));
  });
  return pre;
}
