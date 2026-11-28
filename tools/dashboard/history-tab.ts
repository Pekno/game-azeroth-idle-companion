/*
 * The History tab: every balance run (local) and reference (committed) in one list; pick A and B to compare (meta,
 * CONFIG diff, metric changes, series overlays, text diffs); pin or delete; and the trend of one metric over time.
 */
import { diffConfig, diffSnapshots, type Snapshot } from '../balance/report.ts';
import { blockCard, foldControls } from './block-view.ts';
import { lineChart, PALETTE } from './chart.ts';
import { compareChart, diffView, forgetSnapshot, listEntries, loadSnapshot, metricMap, type Entry } from './results.ts';
import { api, fmtDate, fmtDur, h, sha7, type Ctx } from './ui.ts';

/** « 10-27 17:38 »: runs of the same day apart. */
const dateAxis = (ms: number): string => fmtDate(ms).slice(5);

export function mountHistory(root: HTMLElement, ctx: Ctx): { show(): void } {
  const list = h('div', { class: 'panel' });
  const compareBox = h('div', { class: 'results' });
  const trendBox = h('div', { class: 'panel' });
  let entries: Entry[] = [];
  let a = '';
  let b = '';
  let sigOnly = true;

  async function load(): Promise<void> {
    entries = await listEntries();
    renderList();
    renderTrend();
  }

  function renderList(): void {
    list.replaceChildren(h('h2', {}, 'Balance runs and references'));
    if (!entries.length) {
      list.append(h('p', { class: 'muted' }, 'Nothing yet.'));
      return;
    }
    const t = h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ...['A', 'B', 'Date', 'Version', 'Commit', 'Label', 'Blocks', 'Wall', ''].map((c) => h('th', {}, c)))));
    const body = h('tbody');
    for (const e of entries) {
      const s = e.summary;
      const radio = (name: string, on: boolean, set: () => void) => h('input', { type: 'radio', name, checked: on, onchange: set });
      body.append(
        h(
          'tr',
          {},
          h('td', {}, radio('hist-a', a === e.src, () => (a = e.src))),
          h('td', {}, radio('hist-b', b === e.src, () => (b = e.src))),
          h('td', {}, fmtDate(s.date)),
          h('td', {}, s.version),
          h('td', {}, sha7(s.sha), s.dirty ? h('span', { class: 'tag', title: 'uncommitted changes' }, 'dirty') : null),
          h('td', {}, e.isRef ? h('span', { class: 'tag ref' }, 'ref') : null, s.label ?? ''),
          h('td', { class: 'muted small', title: (s.blocks ?? []).join(', ') }, `${s.blocks?.length ?? 0} block(s)`),
          h('td', { class: 'num' }, fmtDur(s.duration)),
          h(
            'td',
            { class: 'actions' },
            h('button', { onclick: () => ctx.openInBalance(e.src) }, 'Open'),
            e.isRef ? null : h('button', { onclick: () => void pin(e) }, 'Pin'),
            e.isRef ? null : h('button', { class: 'danger', onclick: () => void del(e) }, 'Delete'),
          ),
        ),
      );
    }
    t.append(body);
    list.append(t, h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => void compare() }, 'Compare A → B'), h('span', { class: 'muted small' }, 'A is the older side: Δ = B − A.')));
  }

  async function pin(e: Entry): Promise<void> {
    const label = prompt('Label for the reference (optional):', e.summary.label ?? '');
    if (label === null) return;
    try {
      const r = await api<{ path: string }>(`/runs/balance/${encodeURIComponent(e.summary.id)}/pin`, { method: 'POST', body: { label } });
      alert(`Pinned: ${r.path}`);
      await load();
    } catch (err) {
      alert(String(err));
    }
  }

  async function del(e: Entry): Promise<void> {
    if (!confirm(`Delete the run ${e.summary.id}?`)) return;
    await api(`/runs/balance/${encodeURIComponent(e.summary.id)}`, { method: 'DELETE' });
    forgetSnapshot(e.src);
    if (a === e.src) a = '';
    if (b === e.src) b = '';
    await load();
  }

  /* ---------- compare ---------- */

  async function compare(): Promise<void> {
    compareBox.replaceChildren();
    if (!a || !b || a === b) {
      compareBox.append(h('p', { class: 'muted' }, 'Pick two different runs as A and B.'));
      return;
    }
    try {
      const [sa, sb] = await Promise.all([loadSnapshot(a), loadSnapshot(b)]);
      renderCompare(sa, sb);
    } catch (e) {
      compareBox.append(h('div', { class: 'error' }, String(e)));
    }
  }

  function renderCompare(sa: Snapshot, sb: Snapshot): void {
    const nameOf = (s: Snapshot) => `${s.meta.version} ${sha7(s.meta.git.sha)}${s.meta.git.dirty ? '*' : ''}${s.meta.label ? ` ${s.meta.label}` : ''}`;
    const side = (s: Snapshot) => [
      h('td', {}, nameOf(s)),
      h('td', {}, fmtDate(s.meta.date)),
      h('td', {}, s.meta.git.subject),
      h('td', { class: 'small' }, s.meta.git.dirty ? `${s.meta.git.changed.length} changed: ${s.meta.git.changed.slice(0, 12).join(', ')}${s.meta.git.changed.length > 12 ? '…' : ''}` : 'clean'),
      h('td', {}, `${s.meta.jobs} thread(s), ${fmtDur(s.meta.wallMs)}`),
      h('td', { class: 'small' }, Object.entries(s.args).map(([k, v]) => `${k}=${v}`).join(' ')),
    ];
    const rowsA = side(sa);
    const rowsB = side(sb);
    const labels = ['Run', 'Date', 'Commit', 'Working tree', 'Wall', 'Args'];
    const meta = h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'A'), h('th', {}, 'B'))));
    const mb = h('tbody');
    labels.forEach((l, i) => mb.append(h('tr', {}, h('th', {}, l), rowsA[i], rowsB[i])));
    meta.append(mb);

    // CONFIG diff.
    const cfg = diffConfig(sa.config, sb.config);
    const cfgBox = h('section', { class: 'card' }, h('h3', {}, `CONFIG changes (${cfg.length})`));
    if (cfg.length) {
      const t = h('table', { class: 'plain mono' }, h('thead', {}, h('tr', {}, h('th', {}, 'Path'), h('th', {}, 'A'), h('th', {}, 'B'))));
      const tb = h('tbody');
      for (const c of cfg.slice(0, 400)) tb.append(h('tr', {}, h('td', {}, c.path), h('td', {}, show(c.a)), h('td', {}, show(c.b))));
      t.append(tb);
      cfgBox.append(t);
      if (cfg.length > 400) cfgBox.append(h('p', { class: 'muted' }, `… and ${cfg.length - 400} more.`));
    } else cfgBox.append(h('p', { class: 'muted' }, 'CONFIG is identical.'));
    const same = (x: string, y: string) => (x === y ? 'unchanged' : 'CHANGED');
    cfgBox.append(h('p', { class: 'muted small' }, `Content: base.json ${same(sa.contentHash.base, sb.contentHash.base)}, world.json ${same(sa.contentHash.world, sb.contentHash.world)}.`));

    // Metrics: each block of B as a card with A as its baseline.
    const diffs = diffSnapshots(sa, sb);
    const metricsBox = h('section', { class: 'card' });
    const drawMetrics = () => {
      const cards = h('div', { class: 'cards' });
      const baseMap = metricMap(sa);
      const total = diffs.filter((d) => d.significant).length;
      metricsBox.replaceChildren(
        h('h3', {}, `Metric changes (${total} significant)`),
        h(
          'div',
          { class: 'row' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sigOnly, onchange: (e: Event) => ((sigOnly = (e.target as HTMLInputElement).checked), drawMetrics()) }), 'significant only'),
          foldControls(cards),
          h('span', { class: 'muted small' }, 'A → B: Δ = B − A.'),
        ),
      );
      for (const bb of sb.blocks) {
        const ba = sa.blocks.find((x) => x.id === bb.id);
        const card = blockCard(bb, { base: baseMap, baseBlock: ba, baseName: nameOf(sa), sigOnly, compare: true, noSeries: true, open: true });
        cards.append(card);
      }
      metricsBox.append(cards);
    };
    drawMetrics();

    // Series overlays.
    const chartsBox = h('section', { class: 'card' }, h('h3', {}, 'Series (B solid, A dashed)'));
    const charts = h('div', { class: 'charts' });
    for (const bb of sb.blocks) {
      const ba = sa.blocks.find((x) => x.id === bb.id);
      for (const s of bb.series) {
        const sa2 = ba?.series.find((x) => x.key === s.key);
        if (sa2) charts.append(compareChart(sa2, s, nameOf(sa), nameOf(sb)));
      }
    }
    chartsBox.append(charts.childElementCount ? charts : h('p', { class: 'muted' }, 'No series in common.'));

    // Text diffs.
    const textBox = h('section', { class: 'card' }, h('h3', {}, 'Report text changes'));
    let any = false;
    for (const bb of sb.blocks) {
      const ba = sa.blocks.find((x) => x.id === bb.id);
      if (!ba) continue;
      const dv = diffView(ba.lines, bb.lines);
      if (dv) {
        any = true;
        textBox.append(h('details', {}, h('summary', {}, bb.title), dv));
      }
    }
    if (!any) textBox.append(h('p', { class: 'muted' }, 'The texts are identical for the blocks in common.'));

    const onlyA = sa.blocks.filter((x) => !sb.blocks.some((y) => y.id === x.id)).map((x) => x.id);
    const onlyB = sb.blocks.filter((x) => !sa.blocks.some((y) => y.id === x.id)).map((x) => x.id);
    compareBox.replaceChildren(
      h('section', { class: 'card' }, h('h3', {}, 'Compare'), meta, onlyA.length || onlyB.length ? h('p', { class: 'muted small' }, `Blocks only in A: ${onlyA.join(', ') || '—'}. Only in B: ${onlyB.join(', ') || '—'}.`) : null),
      cfgBox,
      metricsBox,
      chartsBox,
      textBox,
    );
  }

  /* ---------- trend ---------- */

  function renderTrend(): void {
    trendBox.replaceChildren(h('h2', {}, 'Trend'));
    const input = h('input', { type: 'text', placeholder: 'metric key, e.g. zone.solo.levelPerMin', list: 'trend-keys', size: 44 });
    const keys = h('datalist', { id: 'trend-keys' });
    const out = h('div');
    trendBox.append(h('div', { class: 'row' }, input, h('button', { onclick: () => void draw() }, 'Plot')), keys, out);
    void (async () => {
      const snaps = await Promise.all(entries.map((e) => loadSnapshot(e.src).catch(() => null)));
      const set = new Set<string>();
      for (const s of snaps) for (const bl of s?.blocks ?? []) for (const m of bl.metrics) set.add(m.key);
      keys.replaceChildren(...[...set].sort().map((k) => h('option', { value: k })));
      if (!input.value && set.size) input.value = [...set][0];
      void draw(snaps);
    })();

    async function draw(known?: (Snapshot | null)[]): Promise<void> {
      const key = input.value.trim();
      out.replaceChildren();
      if (!key) return;
      const snaps = Array.isArray(known) ? known : await Promise.all(entries.map((e) => loadSnapshot(e.src).catch(() => null)));
      const pts: { t: number; y: number; sd?: number; label: string }[] = [];
      let unit = '';
      let label = key;
      snaps.forEach((s, i) => {
        if (!s) return;
        for (const bl of s.blocks) {
          const m = bl.metrics.find((x) => x.key === key);
          if (m) {
            unit = m.unit ?? unit;
            label = m.label;
            pts.push({ t: new Date(s.meta.date).getTime(), y: m.value, sd: m.sd, label: entries[i].label });
          }
        }
      });
      pts.sort((p, q) => p.t - q.t);
      if (!pts.length) return void out.append(h('p', { class: 'muted' }, 'No run has this metric.'));
      const withBand = pts.some((p) => p.sd != null);
      out.append(
        h('div', { class: 'charts' }, lineChart({
          title: `${label} (${key})`,
          yLabel: unit,
          xFormat: dateAxis,
          series: [{ label, x: pts.map((p) => p.t), y: pts.map((p) => p.y), color: PALETTE[0], dots: true, band: withBand ? { lo: pts.map((p) => p.y - (p.sd ?? 0)), hi: pts.map((p) => p.y + (p.sd ?? 0)) } : undefined }],
        })),
        h('p', { class: 'muted small' }, `${pts.length} point(s); the band is ± one standard deviation over the seeds.`),
      );
    }
  }

  root.append(list, compareBox, trendBox);
  return {
    show() {
      void load().catch((e: unknown) => list.replaceChildren(h('div', { class: 'error' }, String(e))));
    },
  };
}

function show(v: unknown): string {
  if (v === undefined) return '—';
  const s = JSON.stringify(v);
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
}
