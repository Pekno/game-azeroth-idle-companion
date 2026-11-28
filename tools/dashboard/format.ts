/*
 * Numbers by their unit: coins for copper, percents for shares, ×1.13 for ratios, compact numbers with their unit
 * for the rest; and a change against a baseline (an arrow and a percent).
 */
import type { Metric } from '../balance/report.ts';
import { fmtNum } from './chart.ts';
import { money } from './icons.ts';
import { h } from './ui.ts';

type Valued = Pick<Metric, 'value' | 'unit'>;

const COPPER = /^copper(\/.*)?$/;

export const pct = (v: number): string => {
  const p = v * 100;
  return `${Math.abs(p) < 10 ? p.toFixed(1) : p.toFixed(0)}%`;
};

/** A value in its unit, as an element: coins (copper, copper/h), %, ×, or a compact number and the unit after it. */
export function fmtValue(m: Valued, size = 12): HTMLElement {
  const v = m.value;
  const u = m.unit;
  const root = h('span', { class: 'val' });
  if (Number.isNaN(v)) {
    root.append('—');
    return root;
  }
  const cu = u ? COPPER.exec(u) : null;
  if (cu) {
    root.append(money(v, size));
    if (cu[1]) root.append(h('span', { class: 'unit' }, cu[1]));
  } else if (u === 'share') root.append(pct(v));
  else if (u === 'ratio') root.append(`×${v.toFixed(2)}`);
  else if (u === '×') root.append(`×${fmtNum(v)}`);
  else {
    root.append(fmtNum(v));
    if (u) root.append(h('span', { class: 'unit' }, ` ${u}`));
  }
  return root;
}

/** The spread, small and muted: `± 4.2` in the value's unit (coins for copper). */
export function fmtSd(m: Metric): HTMLElement | null {
  if (m.sd == null || Number.isNaN(m.sd) || !m.n || m.n < 2) return null;
  const cu = m.unit ? COPPER.exec(m.unit) : null;
  const inner = cu ? [fmtValue({ value: m.sd, unit: 'copper' })] : [m.unit === 'share' ? pct(m.sd) : m.unit === 'ratio' || m.unit === '×' ? m.sd.toFixed(2) : fmtNum(m.sd)];
  return h('span', { class: 'sd' }, '± ', ...inner);
}

/** A plain-text value (tooltips, selects). */
export function textValue(m: Valued): string {
  const v = m.value;
  if (Number.isNaN(v)) return '—';
  const u = m.unit;
  if (u && COPPER.test(u)) {
    const c = Math.round(Math.abs(v));
    return `${v < 0 ? '−' : ''}${Math.floor(c / 10000)}g ${Math.floor(c / 100) % 100}s ${c % 100}c${u.slice(6)}`;
  }
  if (u === 'share') return pct(v);
  if (u === 'ratio' || u === '×') return `×${fmtNum(v)}`;
  return `${fmtNum(v)}${u ? ` ${u}` : ''}`;
}

/** The tooltip of a metric: key, n, min–max, target. */
export function metricTitle(m: Metric): string {
  const bits = [m.key, textValue(m)];
  if (m.sd != null && m.n) bits.push(`± ${fmtNum(m.sd)} (n=${m.n})`);
  if (m.min != null && m.max != null) bits.push(`min–max ${fmtNum(m.min)} – ${fmtNum(m.max)}`);
  if (m.target != null) bits.push(`target ${textValue({ value: m.target, unit: m.unit })}`);
  return bits.join('\n');
}

/** How a change reads against a target: closer, farther or neither (no target: neutral). */
export function targetClass(m: Metric, base: Metric | undefined): string {
  if (m.target == null || !base || Number.isNaN(m.value) || Number.isNaN(base.value)) return '';
  const before = Math.abs(base.value - m.target);
  const after = Math.abs(m.value - m.target);
  if (Math.abs(after - before) < 1e-9) return '';
  return after < before ? 'closer' : 'farther';
}

/** How far a value is from its target: good (within 10 %), near (25 %), far. '' without a target. */
export function distanceClass(m: Metric): string {
  if (m.target == null || Number.isNaN(m.value)) return '';
  const ref = Math.abs(m.target) || 1;
  const d = Math.abs(m.value - m.target) / ref;
  return d <= 0.1 ? 'on-target' : d <= 0.25 ? 'near-target' : 'far-target';
}

export const relChange = (m: Metric, base: Metric): number => {
  const d = m.value - base.value;
  return base.value === 0 ? (d === 0 ? 0 : Infinity) : d / Math.abs(base.value);
};

export const pctText = (rel: number): string => (Number.isFinite(rel) ? `${rel >= 0 ? '+' : ''}${(rel * 100).toFixed(Math.abs(rel) < 0.1 ? 1 : 0)}%` : '∞');

/** The change against a baseline: an arrow and a percent, colored when significant (and by the target when there is one). */
export function fmtDelta(m: Metric, base: Metric | undefined, sig: boolean): HTMLElement | null {
  if (!base) return null;
  if (Number.isNaN(m.value) || Number.isNaN(base.value)) return Number.isNaN(m.value) === Number.isNaN(base.value) ? null : h('span', { class: 'delta sig' }, Number.isNaN(m.value) ? 'gone' : 'new');
  const d = m.value - base.value;
  if (d === 0) return null;
  const up = d > 0;
  const tc = targetClass(m, base);
  const cls = ['delta', up ? 'up' : 'down', sig ? 'sig' : 'quiet', tc].filter(Boolean).join(' ');
  return h('span', { class: cls, title: `was ${textValue(base)}` }, `${up ? '▲' : '▼'} ${pctText(relChange(m, base))}`);
}
