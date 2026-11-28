/*
 * Shared bits of the page: an element builder, the API calls, formatting, and the job panel (progress bar, rendered
 * blocks, streamed log, cancel) that every tab with a Run button uses.
 */
import type { JobInfo, JobKind, JobParams, JobProgress, JobState, MetaResponse, RunSummary, StreamEvent } from './api-types.ts';

type Child = Node | string | null | undefined | false;
type Props = Partial<Record<string, unknown>> & { class?: string; style?: string; title?: string; onclick?: (e: MouseEvent) => void };

/** `h('div', { class: 'x' }, 'text', child)`. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') (e as unknown as Record<string, unknown>)[k] = v;
    else if (k in e && k !== 'style' && k !== 'list') (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  for (const c of children) if (c != null && c !== false) e.append(c);
  return e;
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const fmtDur = (ms: number): string => {
  if (!ms) return '—';
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(Math.round(s - m * 60)).padStart(2, '0')} s`;
};
export const fmtDate = (iso: string | number): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const sha7 = (sha: string): string => sha.slice(0, 7) || '—';

/** localStorage that never throws. */
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`dashboard.${key}`);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(`dashboard.${key}`, value);
    } catch {
      // Storage blocked: the page works without it.
    }
  },
};

/** What the tabs share. */
export interface Ctx {
  meta: MetaResponse | null;
  metaError: string | null;
  reloadMeta(): Promise<void>;
  /** Shows a balance snapshot (`run:<id>` or `ref:<file>`) in the Balance tab. */
  openInBalance(src: string): void;
  /** Called when a job of this kind ends with a stored run. */
  onRunStored(kind: JobKind): void;
}

export const runLabel = (r: RunSummary): string => `${fmtDate(r.date)} · ${r.version} · ${sha7(r.sha)}${r.dirty ? '*' : ''}${r.label ? ` · ${r.label}` : ''}`;

/* ---------- the job panel ---------- */

export interface JobPanelOpts {
  kind: JobKind;
  /** Called when the job ends (any state). */
  onEnd?: (state: JobState, runId?: string) => void;
  /** Shows the units bar (balance and sandbox). */
  units?: boolean;
}

export class JobPanel {
  readonly el: HTMLElement;
  private opts: JobPanelOpts;
  private bar = h('div', { class: 'bar-fill' });
  private status = h('span', { class: 'status' }, 'Idle');
  private blocks = h('div', { class: 'blocks-done' });
  private log = h('pre', { class: 'log' });
  private cancelBtn = h('button', { class: 'danger', hidden: true }, 'Cancel');
  private source?: EventSource;
  private jobId?: string;
  private pending: string[] = [];
  private flushTimer = 0;

  constructor(opts: JobPanelOpts) {
    this.opts = opts;
    const details = h('details', { class: 'log-box' }, h('summary', {}, 'Log'), this.log);
    this.el = h('div', { class: 'job-panel', hidden: true }, h('div', { class: 'job-head' }, this.status, this.cancelBtn), opts.units ? h('div', { class: 'bar' }, this.bar) : null, this.blocks, details);
    this.cancelBtn.onclick = () => {
      if (this.jobId) void api(`/jobs/${this.jobId}/cancel`, { method: 'POST', body: {} }).catch(() => {});
    };
  }

  get running(): boolean {
    return !!this.source;
  }

  /** Starts a job and follows it. */
  async start(params: JobParams): Promise<void> {
    const { id } = await api<{ id: string }>('/jobs', { method: 'POST', body: { kind: this.opts.kind, params } });
    this.attach(id);
  }

  /** Follows a job (also after a page reload). */
  attach(id: string): void {
    this.detach();
    this.jobId = id;
    this.el.hidden = false;
    this.log.textContent = '';
    this.blocks.replaceChildren();
    this.bar.style.width = '0%';
    this.status.textContent = 'Running…';
    this.cancelBtn.hidden = false;
    const src = new EventSource(`/api/jobs/${id}/stream`);
    this.source = src;
    src.onmessage = (m) => {
      const ev = JSON.parse(m.data as string) as StreamEvent;
      if (ev.type === 'log') this.append(ev.line);
      else if (ev.type === 'progress') this.progress(ev.progress);
      else {
        this.flush();
        this.detach();
        this.cancelBtn.hidden = true;
        this.status.textContent = ev.state === 'done' ? 'Done' : ev.state === 'cancelled' ? 'Cancelled' : 'Failed';
        this.status.className = `status ${ev.state}`;
        this.opts.onEnd?.(ev.state, ev.runId);
      }
    };
    // The server went away mid-job (a restart): stop following; the page recovers on the next reload.
    src.onerror = () => {
      if (src.readyState === EventSource.CLOSED && this.source === src) {
        this.detach();
        this.cancelBtn.hidden = true;
        this.status.textContent = 'Connection lost';
      }
    };
  }

  /** Reattaches to the newest running job of this kind, if any. */
  async reattach(): Promise<void> {
    const jobs = await api<JobInfo[]>('/jobs').catch(() => [] as JobInfo[]);
    const j = jobs.find((x) => x.kind === this.opts.kind && x.state === 'running');
    if (j) this.attach(j.id);
  }

  private detach(): void {
    this.source?.close();
    this.source = undefined;
  }

  private append(line: string): void {
    this.pending.push(line);
    if (!this.flushTimer) this.flushTimer = window.setTimeout(() => this.flush(), 120);
  }

  private flush(): void {
    this.flushTimer = 0;
    if (!this.pending.length) return;
    const stick = this.log.scrollTop + this.log.clientHeight >= this.log.scrollHeight - 20;
    this.log.append(this.pending.join('\n') + '\n');
    this.pending = [];
    if (stick) this.log.scrollTop = this.log.scrollHeight;
  }

  private progress(p: JobProgress): void {
    if (p.units) {
      this.bar.style.width = `${Math.min(100, (p.done / p.units) * 100)}%`;
      this.status.textContent = `Running… ${p.done} / ${p.units} units`;
    }
    this.blocks.replaceChildren(...p.blocks.map((b) => h('span', { class: 'chip' }, b)));
  }
}
