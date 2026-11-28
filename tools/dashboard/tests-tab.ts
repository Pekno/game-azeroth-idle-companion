/*
 * The Tests tab: the unit tests (Vitest) and the type check (tsc), their streamed logs, the latest result and the
 * history of both.
 */
import type { CheckRun, RunSummary, TestRun } from './api-types.ts';
import { lineChart, PALETTE } from './chart.ts';
import { api, fmtDate, fmtDur, h, JobPanel, sha7, type Ctx } from './ui.ts';

type SortKey = 'name' | 'tests' | 'passed' | 'failed' | 'duration';

export function mountTests(root: HTMLElement, ctx: Ctx): { show(): void } {
  const filter = h('input', { type: 'text', placeholder: 'file filter (optional), e.g. rng', size: 28 });
  const testBtn = h('button', { class: 'primary' }, 'Unit tests');
  const checkBtn = h('button', { class: 'primary' }, 'Check (tsc)');
  const testPanel = new JobPanel({ kind: 'test', onEnd: () => end() });
  const checkPanel = new JobPanel({ kind: 'check', onEnd: () => end() });
  const latestBox = h('div', { class: 'results' });
  const historyBox = h('div', { class: 'panel' });
  let sort: SortKey = 'name';
  let desc = false;
  let built = false;

  const end = () => {
    testBtn.disabled = false;
    checkBtn.disabled = false;
    ctx.onRunStored('test');
    void load();
  };
  testBtn.onclick = async () => {
    testBtn.disabled = true;
    try {
      await testPanel.start({ filter: filter.value.trim() || undefined });
    } catch (e) {
      testBtn.disabled = false;
      alert(String(e));
    }
  };
  checkBtn.onclick = async () => {
    checkBtn.disabled = true;
    try {
      await checkPanel.start({});
    } catch (e) {
      checkBtn.disabled = false;
      alert(String(e));
    }
  };

  async function load(): Promise<void> {
    const [tests, checks] = await Promise.all([api<RunSummary[]>('/runs?kind=test'), api<RunSummary[]>('/runs?kind=check')]);
    latestBox.replaceChildren();
    if (tests[0]) latestBox.append(renderTest(await api<TestRun>(`/runs/test/${tests[0].id}`)));
    if (checks[0]) latestBox.append(renderCheck(await api<CheckRun>(`/runs/check/${checks[0].id}`)));
    if (!tests[0] && !checks[0]) latestBox.append(h('p', { class: 'muted' }, 'No test or check run yet.'));
    renderHistory(tests, checks);
  }

  function renderTest(run: TestRun): HTMLElement {
    const card = h('section', { class: 'card' }, h('h3', {}, `Latest unit tests · ${fmtDate(run.meta.date)} · ${sha7(run.meta.git.sha)}${run.filter ? ` · filter "${run.filter}"` : ''}`));
    card.append(h('p', {}, h('span', { class: run.failed ? 'bad' : 'good' }, run.failed ? `${run.failed} failed` : 'all passed'), ` · ${run.passed} passed, ${run.skipped} skipped, ${run.total} tests in ${run.files.length} files · ${fmtDur(run.meta.wallMs)}`));
    const t = h('table', { class: 'plain sortable' });
    const head = h('tr');
    (['name', 'tests', 'passed', 'failed', 'duration'] as SortKey[]).forEach((k) =>
      head.append(
        h(
          'th',
          {
            class: k === 'name' ? '' : 'num',
            onclick: () => {
              desc = sort === k ? !desc : k !== 'name';
              sort = k;
              card.replaceWith(renderTest(run));
            },
          },
          { name: 'File', tests: 'Tests', passed: 'Passed', failed: 'Failed', duration: 'Duration' }[k] + (sort === k ? (desc ? ' ▼' : ' ▲') : ''),
        ),
      ),
    );
    t.append(h('thead', {}, head));
    const body = h('tbody');
    const files = [...run.files].sort((x, y) => {
      const c = sort === 'name' ? x.name.localeCompare(y.name) : x[sort] - y[sort];
      return desc ? -c : c;
    });
    for (const f of files) {
      body.append(h('tr', { class: f.failed ? 'sig' : '' }, h('td', {}, f.name), h('td', { class: 'num' }, String(f.tests)), h('td', { class: 'num' }, String(f.passed)), h('td', { class: 'num' }, String(f.failed)), h('td', { class: 'num' }, `${f.duration} ms`)));
    }
    t.append(body);
    card.append(t);
    for (const f of run.failures) card.append(h('details', { open: true, class: 'failure' }, h('summary', {}, `${f.file} › ${f.name}`), h('pre', { class: 'report' }, f.message)));
    return card;
  }

  function renderCheck(run: CheckRun): HTMLElement {
    const card = h('section', { class: 'card' }, h('h3', {}, `Latest type check · ${fmtDate(run.meta.date)} · ${sha7(run.meta.git.sha)}`));
    for (const i of run.invocations) {
      card.append(h('p', {}, h('b', {}, i.project), ' ', h('span', { class: i.exitCode ? 'bad' : 'good' }, i.exitCode ? `exit ${i.exitCode}, ${i.errors.length} error line(s)` : 'ok')));
      if (i.errors.length) card.append(h('pre', { class: 'report' }, i.errors.join('\n')));
    }
    return card;
  }

  function renderHistory(tests: RunSummary[], checks: RunSummary[]): void {
    historyBox.replaceChildren(h('h2', {}, 'History'));
    const rows = [...tests, ...checks].sort((x, y) => (x.date < y.date ? 1 : -1));
    if (!rows.length) return;
    const t = h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ...['Date', 'Kind', 'Commit', 'Passed', 'Failed', 'Duration'].map((c) => h('th', {}, c)))));
    const body = h('tbody');
    for (const r of rows.slice(0, 40)) {
      body.append(h('tr', { class: r.failed ? 'sig' : '' }, h('td', {}, fmtDate(r.date)), h('td', {}, r.kind === 'test' ? 'unit tests' : 'check'), h('td', {}, sha7(r.sha), r.dirty ? h('span', { class: 'tag' }, 'dirty') : null), h('td', { class: 'num' }, String(r.passed ?? '')), h('td', { class: 'num' }, String(r.failed ?? '')), h('td', { class: 'num' }, fmtDur(r.duration))));
    }
    t.append(body);
    historyBox.append(t);
    const full = [...tests].reverse().filter((r) => (r.total ?? 0) > 0);
    if (full.length > 1) {
      const x = full.map((r) => new Date(r.date).getTime());
      const d = (ms: number) => fmtDate(ms).slice(5, 10);
      historyBox.append(
        h(
          'div',
          { class: 'charts' },
          lineChart({ title: 'Tests per run', xFormat: d, zero: true, series: [{ label: 'passed', x, y: full.map((r) => r.passed ?? 0), color: PALETTE[2], dots: true }, { label: 'failed', x, y: full.map((r) => r.failed ?? 0), color: PALETTE[7], dots: true }], height: 200 }),
          lineChart({ title: 'Duration (s)', xFormat: d, zero: true, series: [{ label: 'wall time', x, y: full.map((r) => r.duration / 1000), color: PALETTE[0], dots: true }], height: 200 }),
        ),
      );
    }
  }

  root.append(
    h('div', { class: 'panel' }, h('h2', {}, 'Unit tests and type check'), h('div', { class: 'row' }, filter, testBtn, checkBtn)),
    testPanel.el,
    checkPanel.el,
    latestBox,
    historyBox,
  );
  return {
    show() {
      if (!built) {
        built = true;
        void testPanel.reattach();
        void checkPanel.reattach();
      }
      void load().catch((e: unknown) => latestBox.replaceChildren(h('div', { class: 'error' }, String(e))));
    },
  };
}
