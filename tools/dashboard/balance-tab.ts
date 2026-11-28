/*
 * The Balance tab: the run form (blocks, options, jobs, label), the live job panel, and the results of a run with the
 * change against a baseline.
 */
import type { BalanceList, BalanceParams } from './api-types.ts';
import { blockCard, foldControls } from './block-view.ts';
import { listEntries, loadSnapshot, metricMap, type Entry } from './results.ts';
import { fmtDur, h, JobPanel, store, type Ctx } from './ui.ts';

const GLOBAL = ['seeds', 'zone', 'dungeon'];

export function mountBalance(root: HTMLElement, ctx: Ctx): { show(): void; open(src: string): void } {
  const form = h('div', { class: 'panel' });
  const resultBox = h('div', { class: 'results' });
  const panel = new JobPanel({ kind: 'balance', units: true, onEnd: (state, runId) => void ended(state, runId) });
  let entries: Entry[] = [];
  let shown = '';
  let baseSel = '';
  const pickRun = h('select');
  const pickBase = h('select');
  let flagInputs = new Map<string, HTMLInputElement>();
  let blockChecks = new Map<string, HTMLInputElement>();
  let jobsInput: HTMLInputElement;
  let labelInput: HTMLInputElement;
  let runBtn: HTMLButtonElement;
  let built = false;

  async function ended(state: string, runId?: string): Promise<void> {
    runBtn.disabled = false;
    await ctx.reloadMeta();
    buildForm();
    ctx.onRunStored('balance');
    if (state === 'done' && runId) await refresh(`run:${runId}`);
  }

  function buildForm(): void {
    form.replaceChildren();
    const list = ctx.meta?.balance;
    if (!list || 'error' in list) {
      form.append(
        h('h2', {}, 'Run the balance report'),
        h('div', { class: 'error' }, `The balance CLI's block list is not available: ${list && 'error' in list ? list.error : ctx.metaError ?? 'loading…'}`),
        h('button', { onclick: () => void ctx.reloadMeta().then(buildForm) }, 'Retry'),
      );
      return;
    }
    renderForm(list);
  }

  function renderForm(list: BalanceList): void {
    const saved = (() => {
      try {
        return JSON.parse(store.get('balance.form') ?? '{}') as { blocks?: string[]; flags?: Record<string, string>; jobs?: string };
      } catch {
        return {};
      }
    })();
    const opt = (name: string) => list.options.find((o) => o.name === name);
    blockChecks = new Map();
    flagInputs = new Map();
    const flagField = (name: string): HTMLElement | null => {
      const o = opt(name);
      if (!o) return null;
      if (flagInputs.has(name)) return null;
      const input = h('input', { type: 'text', value: saved.flags?.[name] ?? o.default, size: 6 });
      flagInputs.set(name, input);
      return h('label', { class: 'field', title: o.help }, h('span', {}, name), input);
    };
    const blocksBox = h('div', { class: 'block-list' });
    const flagsOf = new Map<string, HTMLElement>();
    for (const b of list.blocks) {
      const cb = h('input', { type: 'checkbox', checked: saved.blocks ? saved.blocks.includes(b.id) : true });
      blockChecks.set(b.id, cb);
      const ms = ctx.meta?.lastBlockMs[b.id];
      const own = h('span', { class: 'own-flags' });
      for (const f of b.flags) {
        const field = GLOBAL.includes(f) ? null : flagField(f);
        if (field) own.append(field);
      }
      flagsOf.set(b.id, own);
      blocksBox.append(h('div', { class: 'block-row' }, h('label', { class: 'check' }, cb, h('b', {}, b.title), h('span', { class: 'muted small' }, ` ${b.id}${ms ? ` · last ${fmtDur(ms)}` : ''}`)), own));
    }
    const all = h('button', { onclick: () => blockChecks.forEach((c) => (c.checked = true)) }, 'All');
    const none = h('button', { onclick: () => blockChecks.forEach((c) => (c.checked = false)) }, 'None');
    const globals = h('div', { class: 'row' });
    for (const g of GLOBAL) {
      const f = flagField(g);
      if (f) globals.append(f);
    }
    jobsInput = h('input', { type: 'number', min: 1, max: 64, value: saved.jobs ?? String(Math.max(1, (ctx.meta?.cores ?? 2) - 1)), size: 4, style: 'width:4em' });
    labelInput = h('input', { type: 'text', placeholder: 'label (optional)', size: 24 });
    runBtn = h('button', { class: 'primary', onclick: () => void run() }, 'Run');
    form.append(
      h('h2', {}, 'Run the balance report'),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Blocks'), all, none),
      blocksBox,
      globals,
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'jobs (threads)'), jobsInput), labelInput, runBtn),
    );
  }

  async function run(): Promise<void> {
    const blocks = [...blockChecks].filter(([, c]) => c.checked).map(([id]) => id);
    if (!blocks.length) return alert('Select at least one block.');
    const list = ctx.meta?.balance;
    const flags: Record<string, string> = {};
    const all: Record<string, string> = {};
    for (const [name, input] of flagInputs) {
      all[name] = input.value.trim();
      const def = list && !('error' in list) ? list.options.find((o) => o.name === name)?.default : undefined;
      if (all[name] !== '' && all[name] !== def) flags[name] = all[name];
    }
    store.set('balance.form', JSON.stringify({ blocks, flags: all, jobs: jobsInput.value }));
    const params: BalanceParams = { blocks, flags, jobs: Number(jobsInput.value) || 1, label: labelInput.value.trim() || undefined };
    runBtn.disabled = true;
    try {
      await panel.start(params);
    } catch (e) {
      runBtn.disabled = false;
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  function defaultBaseline(): string {
    const i = entries.findIndex((e) => e.src === shown);
    const ref = entries.find((e) => e.isRef && e.src !== shown);
    if (ref) return ref.src;
    const prev = entries.slice(i + 1).find((e) => !e.isRef);
    return prev ? prev.src : '';
  }

  async function refresh(select?: string): Promise<void> {
    entries = await listEntries();
    const prev = shown;
    if (select) shown = select;
    else if (!entries.some((e) => e.src === shown)) shown = entries[0]?.src ?? '';
    if (shown !== prev || !baseSel) baseSel = defaultBaseline();
    fillSelects();
    await showResult();
  }

  function fillSelects(): void {
    pickRun.replaceChildren(...entries.map((e) => h('option', { value: e.src, selected: e.src === shown }, e.label)));
    pickBase.replaceChildren(h('option', { value: '' }, '(none)'), ...entries.filter((e) => e.src !== shown).map((e) => h('option', { value: e.src, selected: e.src === baseSel }, e.label)));
  }

  async function showResult(): Promise<void> {
    resultBox.replaceChildren();
    if (!shown) {
      resultBox.append(h('p', { class: 'muted' }, 'No balance run yet. Run one above, or pin a reference.'));
      return;
    }
    try {
      const [snap, base] = await Promise.all([loadSnapshot(shown), baseSel ? loadSnapshot(baseSel) : Promise.resolve(undefined)]);
      const bm = base ? metricMap(base) : undefined;
      const baseName = base ? `vs ${base.meta.version} ${base.meta.git.sha.slice(0, 7)}` : '';
      resultBox.append(
        h(
          'div',
          { class: 'meta-line muted' },
          `${snap.meta.git.subject} · ${snap.meta.git.branch}${snap.meta.git.dirty ? ' (dirty)' : ''} · ${snap.meta.jobs} thread(s) · ${fmtDur(snap.meta.wallMs)} · ${snap.blocks.length} block(s)`,
        ),
      );
      const cards = h('div', { class: 'cards' });
      snap.blocks.forEach((b, i) => cards.append(blockCard(b, { base: bm, baseBlock: base?.blocks.find((x) => x.id === b.id), baseName, open: snap.blocks.length <= 3 || i === 0 })));
      resultBox.append(h('div', { class: 'row' }, foldControls(cards)), cards);
    } catch (e) {
      resultBox.append(h('div', { class: 'error' }, e instanceof Error ? e.message : String(e)));
    }
  }

  pickRun.onchange = () => {
    shown = pickRun.value;
    baseSel = defaultBaseline();
    fillSelects();
    void showResult();
  };
  pickBase.onchange = () => {
    baseSel = pickBase.value;
    void showResult();
  };

  root.append(
    form,
    panel.el,
    h('div', { class: 'panel row' }, h('label', { class: 'field' }, h('span', {}, 'Results of'), pickRun), h('label', { class: 'field' }, h('span', {}, 'Baseline'), pickBase)),
    resultBox,
  );

  return {
    show() {
      if (!built) {
        built = true;
        buildForm();
        void panel.reattach();
      }
      void refresh(shown || undefined).catch((e: unknown) => resultBox.replaceChildren(h('div', { class: 'error' }, String(e))));
    },
    open(src) {
      void refresh(src);
    },
  };
}
