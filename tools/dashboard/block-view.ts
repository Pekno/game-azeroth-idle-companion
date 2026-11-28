/*
 * A block of the report as a card: its headline numbers as tiles, then its metrics in nested collapsible categories
 * (`Metric.group`), the ones with a row (`Metric.row`) as tables or bar charts, one column per `col`; then its curves
 * and its text. Against a baseline each number carries its change, colored when significant. A block whose metrics
 * carry no structure (an older snapshot) falls back to the flat table.
 */
import { significant, type BlockResult, type EntityRef, type GroupPart, type Metric } from '../balance/report.ts';
import { distanceClass, fmtDelta, fmtSd, fmtValue, metricTitle } from './format.ts';
import { entityBadge, entityColor, FACTION_BY_RACE } from './icons.ts';
import { metricsTable, seriesChart } from './results.ts';
import { h, store } from './ui.ts';

export interface CardOpts {
  /** The baseline's metrics by key (undefined: no comparison). */
  base?: Map<string, Metric>;
  /** The baseline's block, for its curves. */
  baseBlock?: BlockResult;
  baseName?: string;
  /** Hide what did not change significantly, and the categories left empty. */
  sigOnly?: boolean;
  /** Whether the card starts open when nothing was remembered. */
  open?: boolean;
  /** Compare mode: metrics only the baseline has are listed too. */
  compare?: boolean;
  /** Leave the curves out (the compare view draws A and B on one chart). */
  noSeries?: boolean;
}

/* ---------- remembered state (per block and path) ---------- */

let remembered: Record<string, string> | null = null;
function recall(key: string): string | undefined {
  if (!remembered) {
    try {
      remembered = JSON.parse(store.get('blockview') ?? '{}') as Record<string, string>;
    } catch {
      remembered = {};
    }
  }
  return remembered[key];
}
function remember(key: string, value: string): void {
  recall(key);
  remembered![key] = value;
  store.set('blockview', JSON.stringify(remembered));
}

/** A `<details>` that remembers whether the person opened or closed it (not the programmatic changes). */
function fold(key: string, dflt: boolean, summary: HTMLElement, cls: string): HTMLDetailsElement {
  const saved = recall(`open:${key}`);
  const d = h('details', { class: cls, open: saved ? saved === '1' : dflt }, summary);
  summary.addEventListener('click', () => setTimeout(() => remember(`open:${key}`, d.open ? '1' : '0')));
  return d;
}

/** Expand or collapse every card and category under `root`. */
export function setAllFolds(root: HTMLElement, open: boolean): void {
  for (const d of root.querySelectorAll<HTMLDetailsElement>('details.block, details.cat')) {
    d.open = open;
    const key = d.dataset.key;
    if (key) remember(`open:${key}`, open ? '1' : '0');
  }
}

/** The two buttons that fold everything. */
export function foldControls(root: HTMLElement): HTMLElement {
  return h('span', { class: 'fold-btns' }, h('button', { onclick: () => setAllFolds(root, true) }, 'Expand all'), h('button', { onclick: () => setAllFolds(root, false) }, 'Collapse all'));
}

/* ---------- the tree of categories ---------- */

interface Node {
  key: string;
  part?: GroupPart;
  children: Map<string, Node>;
  metrics: Metric[];
}

const partKey = (p: GroupPart): string => (typeof p === 'string' ? `s:${p}` : `${p.kind}:${p.id}`);
const refKey = (r: EntityRef): string => `${r.kind}:${r.id}`;

function buildTree(metrics: Metric[]): Node {
  const root: Node = { key: '', children: new Map(), metrics: [] };
  for (const m of metrics) {
    let n = root;
    for (const p of m.group ?? []) {
      const k = partKey(p);
      let c = n.children.get(k);
      if (!c) n.children.set(k, (c = { key: k, part: p, children: new Map(), metrics: [] }));
      n = c;
    }
    n.metrics.push(m);
  }
  return root;
}

const isStructured = (b: BlockResult): boolean => b.metrics.some((m) => m.group?.length || m.row || m.col || m.headline);

/* ---------- tallies ---------- */

interface Tally {
  up: number;
  down: number;
}

function tally(metrics: Iterable<Metric>, base: Map<string, Metric> | undefined): Tally {
  const t = { up: 0, down: 0 };
  if (!base) return t;
  for (const m of metrics) {
    const b = base.get(m.key);
    if (b && significant(b, m)) m.value > b.value ? t.up++ : t.down++;
  }
  return t;
}

function tallyChips(t: Tally): HTMLElement | null {
  if (!t.up && !t.down) return null;
  return h('span', { class: 'tally' }, t.up ? h('span', { class: 'up' }, `▲ ${t.up}`) : null, t.down ? h('span', { class: 'down' }, `▼ ${t.down}`) : null);
}

/* ---------- the pieces ---------- */

class ViewCtx {
  readonly o: CardOpts;
  readonly blockId: string;
  constructor(blockId: string, o: CardOpts) {
    this.blockId = blockId;
    this.o = o;
  }
  sig(m: Metric): boolean {
    const b = this.o.base?.get(m.key);
    return !!b && significant(b, m);
  }
  /** Whether a metric is shown under the « significant only » filter. */
  visible(m: Metric): boolean {
    if (!this.o.sigOnly || !this.o.base) return true;
    const b = this.o.base.get(m.key);
    return !b || significant(b, m);
  }
  delta(m: Metric): HTMLElement | null {
    const b = this.o.base?.get(m.key);
    if (this.o.base && !b) return h('span', { class: 'delta new' }, 'new');
    return fmtDelta(m, b, this.sig(m));
  }
}

/** A tile's caption: the block's own (« slowest class »), else the category it sits in (« Druide solo »). */
function tileCaption(m: Metric): string | null {
  if (typeof m.headline === 'string') return m.headline;
  const g = m.group?.[m.group.length - 1];
  return g === undefined ? null : typeof g === 'string' ? g : (g.label ?? g.id);
}

function tile(c: ViewCtx, m: Metric): HTMLElement {
  const caption = tileCaption(m);
  return h(
    'div',
    { class: `tile${c.sig(m) ? ' sig' : ''}`, title: metricTitle(m) },
    caption ? h('div', { class: 'tile-caption' }, caption) : null,
    h('div', { class: 'tile-label' }, m.row ? entityBadge(m.row, 14) : null, m.row ? ' ' : null, m.col ?? m.label),
    h('div', { class: 'tile-value' }, fmtValue(m, 16)),
    h('div', { class: 'tile-foot' }, fmtSd(m), c.delta(m)),
  );
}

function keyValues(c: ViewCtx, metrics: Metric[]): HTMLElement {
  const box = h('div', { class: 'kv' });
  for (const m of metrics) {
    box.append(
      h(
        'div',
        { class: `kv-item${c.sig(m) ? ' sig' : ''}`, title: metricTitle(m) },
        h('span', { class: 'kv-label' }, m.col ?? m.label, m.noisy ? h('span', { class: 'tag' }, 'noisy') : null),
        h('span', { class: `kv-value ${distanceClass(m)}` }, fmtValue(m)),
        fmtSd(m),
        c.delta(m),
      ),
    );
  }
  return box;
}

interface Tbl {
  rows: Map<string, { ref: EntityRef; cells: Map<string, Metric> }>;
  cols: Map<string, Metric[]>;
}

function tableOf(metrics: Metric[]): Tbl {
  const t: Tbl = { rows: new Map(), cols: new Map() };
  for (const m of metrics) {
    const ref = m.row!;
    const rk = refKey(ref);
    let row = t.rows.get(rk);
    if (!row) t.rows.set(rk, (row = { ref, cells: new Map() }));
    let col = m.col ?? m.label;
    for (let i = 2; row.cells.has(col); i++) col = `${m.col ?? m.label} (${i})`;
    row.cells.set(col, m);
    (t.cols.get(col) ?? t.cols.set(col, []).get(col)!).push(m);
  }
  return t;
}

const colMax = (ms: Metric[], base: Map<string, Metric> | undefined): number => {
  let mx = 0;
  for (const m of ms) {
    if (Number.isFinite(m.value)) mx = Math.max(mx, Math.abs(m.value));
    const b = base?.get(m.key);
    if (b && Number.isFinite(b.value)) mx = Math.max(mx, Math.abs(b.value));
  }
  return mx || 1;
};

/** The color of a row's bar: its class, quality or role color, its side for a race, else gold. */
function barColor(ref: EntityRef): string {
  if (ref.kind === 'race') return FACTION_BY_RACE[ref.id] === 'horde' ? '#c8483f' : '#4a7fd4';
  return entityColor(ref) ?? '#ffd36b';
}

/** The common target of a column, when all its cells that have one share it. */
function colTarget(ms: Metric[]): { value: number; unit?: string } | null {
  const ts = ms.filter((m) => m.target != null);
  if (!ts.length || ts.some((m) => m.target !== ts[0].target)) return null;
  return { value: ts[0].target!, unit: ts[0].unit };
}

function tableView(c: ViewCtx, t: Tbl): HTMLElement {
  const base = c.o.base;
  const cols = [...t.cols.keys()].filter((k) => t.cols.get(k)!.some((m) => c.visible(m)));
  const head = h('tr', {}, h('th', {}));
  for (const col of cols) {
    const ms = t.cols.get(col)!;
    const tg = colTarget(ms);
    const unit = ms[0].unit;
    head.append(
      h(
        'th',
        { class: 'num' },
        col,
        unit && unit !== col && !unit.startsWith('copper') ? h('div', { class: 'th-unit' }, unit) : null,
        tg ? h('div', { class: 'th-target', title: 'target' }, '◎ ', fmtValue({ value: tg.value, unit: tg.unit }, 10)) : null,
      ),
    );
  }
  const body = h('tbody');
  const maxes = new Map(cols.map((col) => [col, colMax(t.cols.get(col)!, base)]));
  for (const row of t.rows.values()) {
    const cells = [...row.cells.values()];
    if (!cells.some((m) => c.visible(m))) continue;
    const tr = h('tr', {}, h('th', { class: 'rowh' }, entityBadge(row.ref, 16)));
    for (const col of cols) {
      const m = row.cells.get(col);
      if (!m || !c.visible(m)) {
        tr.append(h('td', { class: 'num cellx empty' }));
        continue;
      }
      const w = Math.max(0, Math.min(100, (Math.abs(m.value) / maxes.get(col)!) * 100));
      tr.append(
        h(
          'td',
          { class: `num cellx${c.sig(m) ? ' sig' : ''}`, title: metricTitle(m) },
          h('div', { class: 'cell-bar', style: `width:${Number.isFinite(w) ? w : 0}%` }),
          h('span', { class: `cell-v ${distanceClass(m)}` }, fmtValue(m)),
          c.delta(m),
        ),
      );
    }
    body.append(tr);
  }
  return h('table', { class: 'grid' }, h('thead', {}, head), body);
}

function barsView(c: ViewCtx, t: Tbl, col: string): HTMLElement {
  const ms = t.cols.get(col) ?? [];
  const base = c.o.base;
  const mx = colMax(ms, base);
  const tg = colTarget(ms);
  const scale = Math.max(mx, tg ? Math.abs(tg.value) : 0);
  const box = h('div', { class: 'bars' });
  for (const row of t.rows.values()) {
    const m = row.cells.get(col);
    if (!m || !c.visible(m)) continue;
    const b = base?.get(m.key);
    const track = h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill2', style: `width:${(Math.abs(m.value) / scale) * 100}%;background:${barColor(row.ref)}` }));
    if (b && Number.isFinite(b.value)) track.append(h('div', { class: 'ghost', style: `left:${(Math.abs(b.value) / scale) * 100}%`, title: 'baseline' }));
    const target = m.target ?? tg?.value;
    if (target != null) track.append(h('div', { class: 'target-mark', style: `left:${(Math.abs(target) / scale) * 100}%`, title: 'target' }));
    box.append(h('div', { class: `bar-row${c.sig(m) ? ' sig' : ''}`, title: metricTitle(m) }, h('div', { class: 'bar-who' }, entityBadge(row.ref, 16)), track, h('div', { class: 'bar-val' }, fmtValue(m), c.delta(m))));
  }
  return box;
}

/** A category's rows as a table or as a bar chart of one column, with a switch (remembered). */
function rowsBlock(c: ViewCtx, key: string, metrics: Metric[]): HTMLElement {
  const t = tableOf(metrics);
  const cols = [...t.cols.keys()].filter((k) => t.cols.get(k)!.some((m) => c.visible(m)));
  const kinds = new Set([...t.rows.values()].map((r) => r.ref.kind));
  const barsByDefault = t.rows.size >= 3 && t.rows.size <= 12 && kinds.size === 1 && (kinds.has('class') || kinds.has('race'));
  const stored = recall(`view:${key}`);
  let view = stored ?? (barsByDefault ? `bars:${cols[0]}` : 'table');
  const box = h('div', { class: 'rows-block' });
  const draw = (): void => {
    const bars = view.startsWith('bars:');
    let col = bars ? view.slice(5) : cols[0];
    if (!cols.includes(col)) col = cols[0];
    const bTable = h('button', { class: bars ? '' : 'on', onclick: () => set('table') }, 'Table');
    const bBars = h('button', { class: bars ? 'on' : '', onclick: () => set(`bars:${col}`) }, 'Bars');
    const sel = h('select', { hidden: !bars, onchange: (e: Event) => set(`bars:${(e.target as HTMLSelectElement).value}`) }, ...cols.map((x) => h('option', { value: x, selected: x === col }, x)));
    box.replaceChildren(h('div', { class: 'view-switch' }, h('span', { class: 'seg' }, bTable, bBars), sel), bars ? barsView(c, t, col) : tableView(c, t));
  };
  const set = (v: string): void => {
    view = v;
    remember(`view:${key}`, v);
    draw();
  };
  draw();
  return box;
}

function catSummary(node: Node, t: Tally, count: number): HTMLElement {
  const p = node.part!;
  return h('summary', {}, typeof p === 'string' ? h('span', { class: 'cat-title' }, p) : h('span', { class: 'cat-title' }, entityBadge(p, 16)), h('span', { class: 'count' }, String(count)), tallyChips(t));
}

function subtreeMetrics(n: Node): Metric[] {
  return [...n.metrics, ...[...n.children.values()].flatMap(subtreeMetrics)];
}

/** One category: its plain numbers, its rows, then its sub-categories. Null when the filter leaves it empty. */
function renderNode(c: ViewCtx, n: Node, path: string, depth: number, siblings: number, index: number): HTMLElement | null {
  const shown = subtreeMetrics(n).filter((m) => c.visible(m));
  if (!shown.length) return null;
  const key = `${c.blockId}/${path}`;
  const dflt = siblings <= 4 || (depth === 0 && index === 0);
  const sum = catSummary(n, tally(shown, c.o.base), shown.length);
  const d = fold(key, dflt, sum, `cat depth${Math.min(depth, 3)}`);
  d.dataset.key = key;
  d.append(nodeBody(c, n, path, depth));
  return d;
}

function nodeBody(c: ViewCtx, n: Node, path: string, depth: number): HTMLElement {
  const body = h('div', { class: 'cat-body' });
  const plain = n.metrics.filter((m) => !m.row && c.visible(m));
  const rowed = n.metrics.filter((m) => m.row);
  if (plain.length) body.append(keyValues(c, plain));
  if (rowed.some((m) => c.visible(m))) body.append(rowsBlock(c, path || 'root', rowed));
  const kids = [...n.children.values()];
  let i = 0;
  for (const k of kids) {
    const el = renderNode(c, k, `${path}/${k.key}`, depth + 1, kids.length, i++);
    if (el) body.append(el);
  }
  return body;
}

/* ---------- the card ---------- */

export function blockCard(block: BlockResult, opts: CardOpts = {}): HTMLElement {
  const c = new ViewCtx(block.id, opts);
  const base = opts.base;
  const shown = block.metrics.filter((m) => c.visible(m));
  const t = tally(block.metrics, base);
  const summary = h(
    'summary',
    {},
    h('span', { class: 'block-title' }, block.title),
    h('span', { class: 'muted small' }, `  ${block.id} · ${(block.ms / 1000).toFixed(1)} s`),
    tallyChips(t),
    base && !t.up && !t.down ? h('span', { class: 'muted small' }, ' · no significant change') : null,
  );
  const card = fold(block.id, opts.open ?? true, summary, 'block card');
  card.dataset.key = block.id;
  const inner = h('div', { class: 'block-body' });
  card.append(inner);

  if (isStructured(block)) {
    const heads = block.metrics.filter((m) => m.headline && c.visible(m));
    if (heads.length) inner.append(h('div', { class: 'tiles' }, ...heads.map((m) => tile(c, m))));
    const tree = buildTree(block.metrics);
    const body = nodeBody(c, tree, '', -1);
    if (body.childElementCount) inner.append(body);
    else if (opts.sigOnly) inner.append(h('p', { class: 'muted' }, 'No significant change in this block.'));
  } else if (shown.length) inner.append(metricsTable(shown, base));
  else if (block.metrics.length) inner.append(h('p', { class: 'muted' }, 'No significant change in this block.'));

  if (opts.compare && base) {
    const keys = new Set(block.metrics.map((m) => m.key));
    const gone = [...base.values()].filter((m) => !keys.has(m.key) && opts.baseBlock?.metrics.includes(m));
    if (gone.length) {
      inner.append(h('details', { class: 'gone' }, h('summary', {}, `Only in the baseline (${gone.length})`), h('div', { class: 'kv' }, ...gone.map((m) => h('div', { class: 'kv-item', title: m.key }, h('span', { class: 'kv-label' }, m.label), h('span', { class: 'kv-value' }, fmtValue(m)))))));
    }
  }

  if (block.series.length && !opts.sigOnly && !opts.noSeries) {
    const charts = h('div', { class: 'charts' });
    for (const s of block.series) charts.append(seriesChart(s, opts.baseBlock?.series.find((x) => x.key === s.key), opts.baseName));
    inner.append(charts);
  }
  inner.append(h('details', {}, h('summary', {}, 'Report text'), h('pre', { class: 'report' }, block.lines.join('\n'))));
  return card;
}
