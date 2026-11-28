/*
 * The Sandbox tab: one custom simulation (a hero in a zone, or a dungeon group), its metrics and lines, and an A/B
 * of two sandbox runs. The hero is picked with the game's own icons (classes, races under their side, roles, gear).
 */
import type { ContentIndex, RunSummary } from './api-types.ts';
import type { Snapshot } from '../balance/report.ts';
import { blockCard } from './block-view.ts';
import { entityBadge, entityIcon, FACTION_BY_RACE, getIndex } from './icons.ts';
import { loadSnapshot, metricMap } from './results.ts';
import { api, fmtDur, h, JobPanel, runLabel, store, type Ctx } from './ui.ts';

const GEARS = ['none', 'white', 'green', 'blue', 'purple'];

/** A form field the Run button reads: a `<select>`, an `<input>` or an icon picker. */
interface Field {
  value: string;
}

interface Picker extends Field {
  el: HTMLElement;
  /** Greys out (and refuses) the options not in `ok`; null: all allowed. */
  allow(ok: ReadonlySet<string> | null): void;
  set(v: string): void;
  onchange?: () => void;
}

/** A row of icon buttons, one selected (framed in gold), each with a tooltip. */
function picker(options: { value: string; content: Node | string; title: string }[], initial: string, cls = ''): Picker {
  const buttons = new Map<string, HTMLButtonElement>();
  const p: Picker = {
    el: h('span', { class: `picker ${cls}` }),
    value: initial,
    allow(ok) {
      for (const [v, btn] of buttons) {
        const off = !!ok && !ok.has(v);
        btn.classList.toggle('off', off);
        btn.disabled = off;
      }
    },
    set(v) {
      if (!buttons.has(v)) return;
      p.value = v;
      for (const [k, btn] of buttons) btn.classList.toggle('sel', k === v);
    },
  };
  for (const o of options) {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'pick',
        title: o.title,
        onclick: () => {
          p.set(o.value);
          p.onchange?.();
        },
      },
      o.content,
    );
    buttons.set(o.value, btn);
    p.el.append(btn);
  }
  p.set(initial);
  return p;
}

export function mountSandbox(root: HTMLElement, ctx: Ctx): { show(): void } {
  const formBox = h('div', { class: 'panel' });
  const panel = new JobPanel({ kind: 'sandbox', units: true, onEnd: (state, id) => void ended(state, id) });
  const resultBox = h('div', { class: 'results' });
  const abBox = h('div', { class: 'panel' });
  let index: ContentIndex | null = null;
  let runs: RunSummary[] = [];
  let built = false;
  let runBtn: HTMLButtonElement | undefined;
  const fields: Record<string, Field> = {};

  async function ended(state: string, id?: string): Promise<void> {
    if (runBtn) runBtn.disabled = false;
    ctx.onRunStored('sandbox');
    await loadRuns();
    if (state === 'done' && id) await showRun(id);
  }

  const select = (name: string, options: [string, string][], value: string): HTMLSelectElement => {
    const s = h('select', {}, ...options.map(([v, l]) => h('option', { value: v }, l)));
    s.value = value;
    fields[name] = s;
    return s;
  };
  const input = (name: string, value: string, placeholder = '', width = 6): HTMLInputElement => {
    const i = h('input', { type: 'text', value, placeholder, size: width });
    fields[name] = i;
    return i;
  };
  const field = (label: string, el: HTMLElement, title?: string) => h('label', { class: 'field', title }, h('span', {}, label), el);
  const group = (label: string, el: HTMLElement) => h('div', { class: 'field pick-field' }, h('span', {}, label), el);

  function buildForm(): void {
    formBox.replaceChildren(h('h2', {}, 'Sandbox simulation'));
    if (!index) {
      formBox.append(h('p', { class: 'muted' }, 'Loading…'));
      return;
    }
    const idx = index;
    const saved = (() => {
      try {
        return JSON.parse(store.get('sandbox.form') ?? '{}') as Record<string, string>;
      } catch {
        return {};
      }
    })();
    const v = (k: string, d: string) => saved[k] ?? d;
    const pickerOf = (name: string, p: Picker): Picker => {
      fields[name] = p;
      return p;
    };

    const mode = pickerOf('mode', picker([{ value: 'zone', content: 'zone', title: 'A hero questing in a zone' }, { value: 'dungeon', content: 'dungeon', title: 'Queued for random dungeons' }], v('mode', 'zone'), 'text'));
    const cls = pickerOf('cls', picker(idx.classes.map((c) => ({ value: c.id, content: entityIcon({ kind: 'class', id: c.id }, 32) ?? c.id, title: c.id })), v('cls', idx.defaults.cls)));
    const clsName = h('span', { class: 'pick-name' });

    // Races under their side's medallion; the ones that can't play the class are greyed out.
    const sideOf = (r: ContentIndex['races'][number]): 'alliance' | 'horde' => (r.faction === 'horde' || r.faction === 'alliance' ? r.faction : (FACTION_BY_RACE[r.id] ?? 'alliance'));
    const race = pickerOf('race', picker(idx.races.map((r) => ({ value: r.id, content: entityIcon({ kind: 'race', id: r.id }, 32) ?? r.name, title: r.name })), v('race', idx.defaults.race)));
    const raceEl = h('span', { class: 'sides' });
    const raceButtons = [...race.el.children];
    for (const side of ['alliance', 'horde'] as const) {
      const part = h('span', { class: `side ${side}`, title: side }, entityIcon({ kind: 'faction', id: side }, 24));
      idx.races.forEach((r, i) => {
        if (sideOf(r) === side) part.append(raceButtons[i]);
      });
      raceEl.append(part);
    }
    const role = pickerOf(
      'role',
      picker(
        [{ value: '', content: 'auto', title: "The class's first role" }, ...(['tank', 'heal', 'dps'] as const).map((r) => ({ value: r, content: entityIcon({ kind: 'role', id: r }, 24) ?? r, title: r }))],
        v('role', ''),
        'roles',
      ),
    );
    const gear = pickerOf('gear', picker(GEARS.map((g) => ({ value: g, content: entityBadge({ kind: 'quality', id: g }, 16), title: g === 'none' ? 'No gear' : g })), v('gear', 'green'), 'text'));
    const rolls = pickerOf('rolls', picker((['fair', 'aggressive'] as const).map((p) => ({ value: p, content: entityBadge({ kind: 'policy', id: p }, 20), title: p })), v('rolls', 'fair'), 'text'));
    const zone = select('zone', [['auto', 'auto (suggested)'], ...idx.zones.map((z): [string, string] => [z.id, `${z.name} (${z.minLevel}-${z.maxLevel})`])], v('zone', 'auto'));
    const thumb = h('span', { class: 'zone-thumb' });
    const drawThumb = () => thumb.replaceChildren(...(zone.value === 'auto' ? [] : [entityIcon({ kind: 'zone', id: zone.value }, 40)].filter((x): x is HTMLElement => !!x)));
    zone.onchange = drawThumb;
    const invites = select('invites', [['none', 'none'], ['friends', 'friends'], ['all', 'all']], v('invites', 'none'));

    const syncClass = () => {
      const c = idx.classes.find((x) => x.id === cls.value);
      clsName.replaceChildren(entityBadge({ kind: 'class', id: cls.value }, 16));
      const races = new Set(c?.races ?? []);
      race.allow(races);
      if (!races.has(race.value)) race.set(races.has(idx.defaults.race) ? idx.defaults.race : (c?.races[0] ?? race.value));
      const roles = new Set(['', ...(c?.roles ?? [])]);
      role.allow(roles);
      if (!roles.has(role.value)) role.set('');
    };
    // A dungeon run queues for random dungeons (the report's way): the zone is where the hero waits between runs, and
    // the outing's options are the zone's only.
    const syncMode = () => {
      const dj = mode.value === 'dungeon';
      rollsField.hidden = !dj;
      for (const f of zoneOnly) f.hidden = dj;
    };
    const zoneField = h('label', { class: 'field', title: 'In dungeon mode: where the hero waits between runs (random queue)' }, h('span', {}, 'zone'), thumb, zone);
    const rollsField = group('rolls', rolls.el);
    const zoneOnly = [field('steps', input('steps', v('steps', ''), 'outing steps', 8)), field('restock', input('restock', v('restock', ''), '', 8)), field('invites', invites)];
    cls.onchange = syncClass;
    mode.onchange = syncMode;
    syncClass();
    if (idx.classes.find((x) => x.id === cls.value)?.races.includes(v('race', idx.defaults.race))) race.set(v('race', idx.defaults.race));
    drawThumb();
    const run = h('button', { class: 'primary', onclick: () => void go() }, 'Run');
    runBtn = run;
    formBox.append(
      h('div', { class: 'row' }, group('mode', mode.el), group('class', h('span', { class: 'picker-col' }, cls.el, clsName)), group('race', raceEl), group('role', role.el)),
      h('div', { class: 'row' }, field('level', input('level', v('level', '20'), '', 4)), zoneField, group('gear', gear.el), rollsField),
      h('div', { class: 'row' }, ...zoneOnly, field('minutes', input('minutes', v('minutes', ''), '', 6)), field('seeds', input('seeds', v('seeds', ''), '', 4)), input('label', v('label', ''), 'label (optional)', 22), run),
    );
    syncMode();
  }

  async function go(): Promise<void> {
    const saved: Record<string, string> = {};
    const flags: Record<string, string> = {};
    for (const [k, el] of Object.entries(fields)) {
      const val = el.value.trim();
      saved[k] = val;
      if (!val || k === 'label') continue;
      flags[k] = val;
    }
    if (flags.mode === 'dungeon') {
      delete flags.steps;
      delete flags.restock;
      delete flags.invites;
    } else delete flags.rolls;
    store.set('sandbox.form', JSON.stringify(saved));
    if (runBtn) runBtn.disabled = true;
    try {
      await panel.start({ flags, label: saved.label || undefined });
    } catch (e) {
      if (runBtn) runBtn.disabled = false;
      alert(String(e));
    }
  }

  async function showRun(id: string): Promise<void> {
    const snap = await loadSnapshot(`run:${id}`, 'sandbox');
    resultBox.replaceChildren();
    resultBox.append(h('div', { class: 'meta-line muted' }, `Sandbox · ${fmtDur(snap.meta.wallMs)} · ${Object.entries(snap.args).map(([k, val]) => `${k}=${val}`).join(' ')}`));
    for (const b of snap.blocks) resultBox.append(blockCard(b, { open: true }));
  }

  async function loadRuns(): Promise<void> {
    runs = await api<RunSummary[]>('/runs?kind=sandbox');
    abBox.replaceChildren(h('h2', {}, 'Sandbox runs'));
    if (!runs.length) {
      abBox.append(h('p', { class: 'muted' }, 'No sandbox run yet.'));
      return;
    }
    const mk = () => h('select', {}, ...runs.map((r) => h('option', { value: r.id }, runLabel(r))));
    const a = mk();
    const b = mk();
    if (runs[1]) a.value = runs[1].id;
    const out = h('div');
    const draw = async () => {
      const [sa, sb] = await Promise.all([loadSnapshot(`run:${a.value}`, 'sandbox'), loadSnapshot(`run:${b.value}`, 'sandbox')]);
      const args = (s: Snapshot) => h('p', { class: 'small muted' }, Object.entries(s.args).map(([k, val]) => `${k}=${val}`).join(' '));
      out.replaceChildren(
        h('div', { class: 'ab' }, h('div', {}, h('b', {}, 'A'), args(sa)), h('div', {}, h('b', {}, 'B'), args(sb))),
        ...sb.blocks.map((blk) => blockCard(blk, { base: metricMap(sa), baseBlock: sa.blocks.find((x) => x.id === blk.id), baseName: 'A', compare: true, open: true })),
      );
    };
    a.onchange = b.onchange = () => void draw();
    abBox.append(
      h('div', { class: 'row' }, h('button', { onclick: () => void showRun(b.value) }, 'Show B'), h('label', { class: 'field' }, h('span', {}, 'A'), a), h('label', { class: 'field' }, h('span', {}, 'B'), b)),
      h('p', { class: 'muted small' }, 'Δ = B − A.'),
      out,
    );
    void draw();
  }

  root.append(formBox, panel.el, resultBox, abBox);
  return {
    show() {
      if (!built) {
        built = true;
        void panel.reattach();
      }
      void (async () => {
        if (!index) {
          const r = await getIndex();
          if (!r) {
            const err = await api<{ error?: string }>('/content-index?refresh=1').catch((e: unknown) => ({ error: String(e) }));
            index = await getIndex();
            if (!index) {
              formBox.replaceChildren(h('h2', {}, 'Sandbox simulation'), h('div', { class: 'error' }, `The sandbox CLI's content index is not available: ${err.error ?? 'unknown error'}`), h('button', { onclick: () => this.show() }, 'Retry'));
              return;
            }
          } else index = r;
          buildForm();
        }
        await loadRuns();
      })().catch((e: unknown) => formBox.append(h('div', { class: 'error' }, String(e))));
    },
  };
}
