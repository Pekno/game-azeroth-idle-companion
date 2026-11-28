/*
 * The dashboard's page: the header (branch, commit, version), the tabs, and what they share.
 */
import type { MetaResponse } from './api-types.ts';
import { mountBalance } from './balance-tab.ts';
import { mountE2e } from './e2e-tab.ts';
import { mountFormulas } from './formulas-tab.ts';
import { mountHistory } from './history-tab.ts';
import { mountSandbox } from './sandbox-tab.ts';
import { mountTests } from './tests-tab.ts';
import { bootIcons } from './icons.ts';
import { api, h, sha7, store, type Ctx } from './ui.ts';

const TABS = ['Balance', 'History', 'Tests', 'E2E', 'Formulas', 'Sandbox'] as const;
type Tab = (typeof TABS)[number];

const headerInfo = document.getElementById('git-info')!;
const nav = document.getElementById('tabs')!;
const main = document.getElementById('main')!;

const ctx: Ctx = {
  meta: null,
  metaError: null,
  async reloadMeta() {
    try {
      this.meta = await api<MetaResponse>('/meta?refresh=1');
      this.metaError = null;
    } catch (e) {
      this.metaError = e instanceof Error ? e.message : String(e);
    }
    drawHeader();
  },
  openInBalance(src) {
    select('Balance');
    views.Balance.open(src);
  },
  onRunStored() {},
};

function drawHeader(): void {
  const g = ctx.meta?.git;
  headerInfo.replaceChildren(
    ...(g
      ? [h('span', {}, g.branch), h('span', { class: 'mono' }, sha7(g.sha)), g.dirty ? h('span', { class: 'tag', title: g.changed.join('\n') }, `dirty · ${g.changed.length}`) : h('span', { class: 'tag clean' }, 'clean'), h('span', {}, `v${ctx.meta!.version}`), h('span', { class: 'muted' }, g.subject)]
      : [h('span', { class: 'error' }, ctx.metaError ?? 'loading…')]),
  );
}

const panes = {} as Record<Tab, HTMLElement>;
for (const t of TABS) {
  panes[t] = h('section', { class: 'pane', hidden: true });
  main.append(panes[t]);
}

const views = {
  Balance: mountBalance(panes.Balance, ctx),
  History: mountHistory(panes.History, ctx),
  Tests: mountTests(panes.Tests, ctx),
  E2E: mountE2e(panes.E2E, ctx),
  Formulas: mountFormulas(panes.Formulas),
  Sandbox: mountSandbox(panes.Sandbox, ctx),
};

const buttons = new Map<Tab, HTMLButtonElement>();
function select(tab: Tab): void {
  store.set('tab', tab);
  for (const t of TABS) {
    panes[t].hidden = t !== tab;
    buttons.get(t)!.classList.toggle('on', t === tab);
  }
  views[tab].show();
}

for (const t of TABS) {
  const b = h('button', { class: 'tab', onclick: () => select(t) }, t);
  buttons.set(t, b);
  nav.append(b);
}

void (async () => {
  const loading = h('p', { class: 'muted loading' }, "Loading the client's pictures…");
  main.prepend(loading);
  await Promise.all([ctx.reloadMeta(), bootIcons()]);
  loading.remove();
  const saved = store.get('tab');
  select(TABS.find((t) => t === saved) ?? 'Balance');
})();
