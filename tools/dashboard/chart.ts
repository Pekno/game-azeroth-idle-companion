/*
 * A small SVG line chart: several series (solid, dashed or dotted, optionally stepped), a ± band, gaps at NaN, nice
 * ticks, vertical markers, a legend, a hover crosshair with the values at the hovered x, and a table view. Colors are
 * the data-viz palette's dark steps, assigned in order and never cycled past eight.
 */

/** The categorical palette's dark steps, in its fixed order (blue, orange, aqua, yellow, magenta, green, violet, red). */
export const PALETTE = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];

export interface ChartSeries {
  label: string;
  x: number[];
  y: number[];
  color?: string;
  dash?: 'solid' | 'dashed' | 'dotted';
  /** Draw as steps (a target held over a bracket). */
  step?: boolean;
  /** ± band around y (same length). */
  band?: { lo: number[]; hi: number[] };
  /** Draw a dot at each point (few points: a trend). */
  dots?: boolean;
  /** Left out of the legend (a baseline already named by the legend entry of its run). */
  noLegend?: boolean;
}

export interface ChartMark {
  x: number;
  label: string;
}

export interface ChartOpts {
  title?: string;
  xLabel?: string;
  yLabel?: string;
  series: ChartSeries[];
  marks?: ChartMark[];
  xFormat?: (x: number) => string;
  yFormat?: (y: number) => string;
  /** Include 0 in the y range. */
  zero?: boolean;
  height?: number;
}

const W = 760;
const NS = 'http://www.w3.org/2000/svg';
const M = { l: 58, r: 14, t: 10, b: 36 };

export const fmtNum = (v: number): string => {
  if (Number.isNaN(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(1)}k`;
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  if (a === 0) return '0';
  return v.toPrecision(2);
};

/** Round tick values covering [lo, hi]. */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text != null) e.textContent = text;
  return e;
}

function div(cls: string, text?: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}

export function lineChart(opts: ChartOpts): HTMLElement {
  const H = opts.height ?? 260;
  const series = opts.series.map((s, i) => ({ ...s, color: s.color ?? PALETTE[i % PALETTE.length] }));
  const xf = opts.xFormat ?? fmtNum;
  const yf = opts.yFormat ?? fmtNum;
  const root = div('chart');
  if (opts.title) root.append(div('chart-title', opts.title));

  // Ranges.
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const s of series) {
    s.x.forEach((x, i) => {
      if (Number.isNaN(x)) return;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      const ys = [s.y[i], s.band?.lo[i], s.band?.hi[i]];
      for (const y of ys) if (y != null && Number.isFinite(y)) (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    });
  }
  if (!Number.isFinite(x0) || !Number.isFinite(y0)) {
    root.append(div('chart-empty', 'No data'));
    return root;
  }
  if (opts.zero) y0 = Math.min(y0, 0);
  if (x1 === x0) (x0 -= 1), (x1 += 1);
  if (y1 === y0) (y0 -= 1), (y1 += 1);
  const pad = (y1 - y0) * 0.05;
  const yt = niceTicks(y0 - (opts.zero && y0 === 0 ? 0 : pad), y1 + pad);
  const yLo = Math.min(yt[0], y0 - (opts.zero && y0 === 0 ? 0 : pad));
  const yHi = Math.max(yt[yt.length - 1], y1 + pad);
  const xt = niceTicks(x0, x1, 7);
  const px = (x: number) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
  const py = (y: number) => H - M.b - ((y - yLo) / (yHi - yLo)) * (H - M.t - M.b);

  // Legend.
  const legend = div('legend');
  series.forEach((s) => {
    if (s.noLegend) return;
    const it = div('legend-item');
    const sw = svg('svg', { width: 22, height: 8, viewBox: '0 0 22 8' });
    sw.append(svg('line', { x1: 0, x2: 22, y1: 4, y2: 4, stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash === 'dashed' ? '6 3' : s.dash === 'dotted' ? '2 3' : '' }));
    it.append(sw, document.createTextNode(s.label));
    legend.append(it);
  });
  if (series.filter((s) => !s.noLegend).length > 1) root.append(legend);

  const box = div('chart-box');
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img' });
  box.append(el);

  // Grid and axes.
  for (const t of yt) {
    const y = py(t);
    if (y < M.t - 1 || y > H - M.b + 1) continue;
    el.append(svg('line', { x1: M.l, x2: W - M.r, y1: y, y2: y, class: 'grid' }));
    el.append(svg('text', { x: M.l - 6, y: y + 4, class: 'tick', 'text-anchor': 'end' }, yf(t)));
  }
  for (const t of xt) {
    const x = px(t);
    el.append(svg('line', { x1: x, x2: x, y1: H - M.b, y2: H - M.b + 4, class: 'axis' }));
    el.append(svg('text', { x, y: H - M.b + 17, class: 'tick', 'text-anchor': 'middle' }, xf(t)));
  }
  el.append(svg('line', { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, class: 'axis' }));
  if (opts.xLabel) el.append(svg('text', { x: (M.l + W - M.r) / 2, y: H - 4, class: 'axis-label', 'text-anchor': 'middle' }, opts.xLabel));
  if (opts.yLabel) el.append(svg('text', { x: 12, y: (M.t + H - M.b) / 2, class: 'axis-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${(M.t + H - M.b) / 2})` }, opts.yLabel));

  // Vertical markers.
  for (const m of opts.marks ?? []) {
    if (m.x < x0 || m.x > x1) continue;
    el.append(svg('line', { x1: px(m.x), x2: px(m.x), y1: M.t, y2: H - M.b, class: 'mark' }));
    el.append(svg('text', { x: px(m.x) + 3, y: M.t + 10, class: 'mark-label' }, m.label));
  }

  // Series: bands first, then lines.
  for (const s of series) {
    if (!s.band) continue;
    const up: string[] = [];
    const down: string[] = [];
    s.x.forEach((x, i) => {
      const lo = s.band!.lo[i];
      const hi = s.band!.hi[i];
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
      up.push(`${px(x)},${py(hi)}`);
      down.unshift(`${px(x)},${py(lo)}`);
    });
    if (up.length > 1) el.append(svg('polygon', { points: [...up, ...down].join(' '), fill: s.color, 'fill-opacity': 0.16 }));
  }
  for (const s of series) {
    let d = '';
    let pen = false;
    s.x.forEach((x, i) => {
      const y = s.y[i];
      if (!Number.isFinite(y) || Number.isNaN(x)) {
        pen = false;
        return;
      }
      if (!pen) d += `M${px(x).toFixed(1)},${py(y).toFixed(1)}`;
      else d += s.step ? `H${px(x).toFixed(1)}V${py(y).toFixed(1)}` : `L${px(x).toFixed(1)},${py(y).toFixed(1)}`;
      pen = true;
    });
    el.append(svg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-dasharray': s.dash === 'dashed' ? '7 4' : s.dash === 'dotted' ? '2 4' : '', 'stroke-linecap': s.dash === 'dotted' ? 'round' : 'butt' }));
    if (s.dots || s.x.length <= 2) {
      s.x.forEach((x, i) => {
        if (Number.isFinite(s.y[i])) el.append(svg('circle', { cx: px(x), cy: py(s.y[i]), r: 3.5, fill: s.color, stroke: 'var(--panel)', 'stroke-width': 2 }));
      });
    }
  }

  // Hover.
  const cross = svg('line', { y1: M.t, y2: H - M.b, class: 'cross', visibility: 'hidden' });
  const dotsG = svg('g', { visibility: 'hidden' });
  el.append(cross, dotsG);
  const tip = div('chart-tip');
  tip.hidden = true;
  box.append(tip);
  const xs = [...new Set(series.flatMap((s) => s.x.filter((x) => !Number.isNaN(x))))].sort((a, b) => a - b);

  const nearest = (s: (typeof series)[number], x: number): number => {
    let best = -1;
    let bd = Infinity;
    s.x.forEach((sx, i) => {
      const dd = Math.abs(sx - x);
      if (dd < bd) (bd = dd), (best = i);
    });
    return best;
  };
  el.addEventListener('pointermove', (ev) => {
    const r = el.getBoundingClientRect();
    const mx = ((ev.clientX - r.left) / r.width) * W;
    const xv = x0 + ((mx - M.l) / (W - M.l - M.r)) * (x1 - x0);
    if (mx < M.l || mx > W - M.r) return leave();
    let hx = xs[0];
    for (const x of xs) if (Math.abs(x - xv) < Math.abs(hx - xv)) hx = x;
    cross.setAttribute('x1', String(px(hx)));
    cross.setAttribute('x2', String(px(hx)));
    cross.setAttribute('visibility', 'visible');
    dotsG.replaceChildren();
    dotsG.setAttribute('visibility', 'visible');
    tip.replaceChildren(div('tip-x', `${opts.xLabel ? `${opts.xLabel} ` : ''}${xf(hx)}`));
    for (const s of series) {
      const i = nearest(s, hx);
      if (i < 0 || s.x[i] !== hx) continue;
      const y = s.y[i];
      const row = div('tip-row');
      const sw = div('tip-sw');
      sw.style.background = s.color;
      row.append(sw, document.createTextNode(`${s.label}  `));
      const b = document.createElement('b');
      b.textContent = yf(y);
      row.append(b);
      if (s.band && Number.isFinite(s.band.hi[i])) row.append(document.createTextNode(`  (${yf(s.band.lo[i])}–${yf(s.band.hi[i])})`));
      tip.append(row);
      if (Number.isFinite(y)) dotsG.append(svg('circle', { cx: px(hx), cy: py(y), r: 4, fill: s.color, stroke: 'var(--panel)', 'stroke-width': 2 }));
    }
    tip.hidden = false;
    const left = (px(hx) / W) * r.width;
    tip.style.left = `${left > r.width * 0.62 ? left - tip.offsetWidth - 12 : left + 12}px`;
    tip.style.top = '6px';
  });
  const leave = () => {
    cross.setAttribute('visibility', 'hidden');
    dotsG.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  };
  el.addEventListener('pointerleave', leave);
  root.append(box);

  // Table view.
  const tbtn = document.createElement('button');
  tbtn.className = 'link-btn';
  tbtn.textContent = 'table';
  const table = document.createElement('table');
  table.className = 'chart-table';
  table.hidden = true;
  tbtn.onclick = () => {
    table.hidden = !table.hidden;
    if (!table.hidden && !table.firstChild) {
      const head = table.createTHead().insertRow();
      for (const h of [opts.xLabel ?? 'x', ...series.map((s) => s.label)]) head.insertCell().textContent = h;
      const body = table.createTBody();
      for (const x of xs) {
        const r = body.insertRow();
        r.insertCell().textContent = xf(x);
        for (const s of series) {
          const i = s.x.indexOf(x);
          r.insertCell().textContent = i < 0 ? '' : yf(s.y[i]);
        }
      }
    }
  };
  root.append(tbtn, table);
  return root;
}
