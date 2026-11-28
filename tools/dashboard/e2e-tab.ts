/*
 * The E2E tab: run the Playwright e2e, then browse its screenshots grouped by step (the file name's numeric
 * prefix), one run or two side by side.
 */
import type { E2eRun, RunSummary, ScreensResponse } from './api-types.ts';
import { api, fmtDate, fmtDur, h, JobPanel, runLabel, sha7, type Ctx } from './ui.ts';

export function mountE2e(root: HTMLElement, ctx: Ctx): { show(): void } {
  const runBtn = h('button', { class: 'primary' }, 'Run e2e');
  const panel = new JobPanel({ kind: 'e2e', onEnd: () => end() });
  const pickA = h('select');
  const pickB = h('select');
  const summaryBox = h('div');
  const gallery = h('div', { class: 'panel' });
  let runs: RunSummary[] = [];
  let built = false;

  const end = () => {
    runBtn.disabled = false;
    ctx.onRunStored('e2e');
    void load(true);
  };
  runBtn.onclick = async () => {
    if (!confirm('The e2e builds the game, serves it on its e2e port (4173 by default; E2E_PORT or the worktree’s .worktree.json) and plays it: it takes minutes and rewrites test-results/. Run it?')) return;
    runBtn.disabled = true;
    try {
      await panel.start({});
    } catch (e) {
      runBtn.disabled = false;
      alert(String(e));
    }
  };

  async function load(newest = false): Promise<void> {
    runs = await api<RunSummary[]>('/runs?kind=e2e');
    const a = newest ? 'latest' : pickA.value || 'latest';
    const b = pickB.value;
    pickA.replaceChildren(h('option', { value: 'latest' }, 'latest (test-results/screens)'), ...runs.map((r) => h('option', { value: r.id, selected: a === r.id }, `${runLabel(r)} · ${r.passed}/${r.total}`)));
    pickB.replaceChildren(h('option', { value: '' }, '(none)'), h('option', { value: 'latest', selected: b === 'latest' }, 'latest (test-results/screens)'), ...runs.map((r) => h('option', { value: r.id, selected: b === r.id }, runLabel(r))));
    pickA.value = a;
    await draw();
  }

  async function files(run: string): Promise<string[]> {
    return run ? (await api<ScreensResponse>(`/screens?run=${encodeURIComponent(run)}`)).files : [];
  }

  async function draw(): Promise<void> {
    const A = pickA.value || 'latest';
    const B = pickB.value;
    summaryBox.replaceChildren();
    if (A !== 'latest') {
      const run = await api<E2eRun>(`/runs/e2e/${A}`);
      summaryBox.append(
        h('p', {}, h('span', { class: run.failed ? 'bad' : 'good' }, run.failed ? `${run.failed} failed` : 'passed'), ` · ${run.passed}/${run.tests.length} tests · ${fmtDate(run.meta.date)} · ${sha7(run.meta.git.sha)} · ${fmtDur(run.meta.wallMs)}`),
        ...run.tests.map((t) => h('div', { class: `small ${t.status === 'passed' ? 'good' : t.status === 'failed' ? 'bad' : 'muted'}` }, `${t.status === 'passed' ? '✓' : t.status === 'failed' ? '✗' : '-'} ${t.name}${t.ms ? ` (${fmtDur(t.ms)})` : ''}`)),
      );
    }
    const [fa, fb] = await Promise.all([files(A), files(B)]);
    const names = [...new Set([...fa, ...fb])].sort();
    gallery.replaceChildren(h('h2', {}, 'Screenshots'));
    if (!names.length) {
      gallery.append(h('p', { class: 'muted' }, 'No screenshots yet: run the e2e.'));
      return;
    }
    const groups = new Map<string, string[]>();
    for (const n of names) {
      const g = /^(\d+)/.exec(n)?.[1] ?? 'other';
      (groups.get(g) ?? groups.set(g, []).get(g)!).push(n);
    }
    for (const [g, list] of groups) {
      const row = h('div', { class: 'shots' });
      for (const n of list) {
        const cell = h('figure', { class: 'shot' }, h('figcaption', {}, n));
        const pair = h('div', { class: B ? 'pair' : '' });
        const add = (run: string, has: boolean, tag: string) => {
          const box = h('div', {}, B ? h('div', { class: 'muted small' }, tag) : null);
          if (has) {
            const src = `/api/screens/${encodeURIComponent(run)}/${encodeURIComponent(n)}`;
            box.append(h('img', { src: `${src}${run === 'latest' ? `?t=${Date.now()}` : ''}`, loading: 'lazy', onclick: () => lightbox(src) }));
          } else box.append(h('div', { class: 'missing' }, 'missing'));
          pair.append(box);
        };
        add(A, fa.includes(n), 'A');
        if (B) add(B, fb.includes(n), 'B');
        cell.append(pair);
        row.append(cell);
      }
      gallery.append(h('h3', {}, g === 'other' ? 'Other' : `Step ${g}`), row);
    }
  }

  function lightbox(src: string): void {
    const box = h('div', { class: 'lightbox', onclick: () => box.remove() }, h('img', { src }));
    document.body.append(box);
  }

  pickA.onchange = () => void draw();
  pickB.onchange = () => void draw();
  root.append(
    h('div', { class: 'panel' }, h('h2', {}, 'End-to-end playthrough'), h('p', { class: 'muted' }, 'Builds the game, serves it on its e2e port (4173 by default) and plays it with Playwright. Takes minutes; rewrites test-results/.'), h('div', { class: 'row' }, runBtn)),
    panel.el,
    h('div', { class: 'panel row' }, h('label', { class: 'field' }, h('span', {}, 'Run'), pickA), h('label', { class: 'field' }, h('span', {}, 'Compare with'), pickB)),
    summaryBox,
    gallery,
  );
  return {
    show() {
      if (!built) {
        built = true;
        void panel.reattach();
      }
      void load().catch((e: unknown) => gallery.replaceChildren(h('div', { class: 'error' }, String(e))));
    },
  };
}
