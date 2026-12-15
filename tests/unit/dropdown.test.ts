import { describe, expect, it } from 'vitest';
import { ddKey, ddOptions, ddPlace, ddScrollTop, ddSig, dropdownHTML, type DdOption } from '../../src/ui/dropdown-model.ts';

const OPTS: DdOption[] = [
  { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta', disabled: true }, { value: 'c', label: 'Gamma' }, { value: 'd', label: 'Delta' },
];
const spec = { id: 'x', options: OPTS, value: 'c', ariaLabel: 'Pick' };

describe('dropdownHTML', () => {
  it('carries the aria attributes, the picked label and its title', () => {
    const h = dropdownHTML(spec);
    expect(h).toContain('aria-haspopup="listbox"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain('aria-label="Pick"');
    expect(h).toContain('data-value="c"');
    expect(h).toContain('title="Gamma"');
    expect(h).toContain('<span class="ddv">Gamma</span>');
  });
  it('escapes labels and quotes', () => {
    const h = dropdownHTML({ ...spec, options: [{ value: 'q"', label: '<b>"Ner\'zhul" & co</b>' }], value: 'q"', ariaLabel: 'a"b' });
    expect(h).not.toContain('<b>');
    expect(h).toContain('&lt;b&gt;&quot;Ner&#39;zhul&quot; &amp; co&lt;/b&gt;');
    expect(h).toContain('aria-label="a&quot;b"');
  });
  it('falls back to the first enabled option on a stale value', () => {
    const h = dropdownHTML({ ...spec, options: OPTS.slice(1), value: 'zzz' });
    expect(h).toContain('data-value="c"');
    expect(h).toContain('>Gamma<');
  });
  it('round-trips the options, and a title and data attributes are honoured', () => {
    const h = dropdownHTML({ ...spec, title: 'T', cls: ' advpick', data: { kind: 'food' } });
    expect(h).toContain('title="T"');
    expect(h).toContain('class="sel dd advpick"');
    expect(h).toContain('data-kind="food"');
    const m = /data-opts="([^"]*)"/.exec(h)!;
    expect(ddOptions(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'))).toEqual(OPTS);
  });
  it('reads bad JSON as no options', () => {
    expect(ddOptions('{nope')).toEqual([]);
    expect(ddOptions('{"a":1}')).toEqual([]);
    expect(ddOptions(null)).toEqual([]);
  });
  it('signs options and value', () => {
    expect(ddSig({ opts: 'o', value: 'v' })).toBe('o|v');
  });
});

describe('ddKey', () => {
  const closed = { open: false, lit: -1 };
  it('opens on the picked row with Down, Enter and Space', () => {
    for (const k of ['ArrowDown', 'Enter', ' ']) expect(ddKey(closed, k, OPTS, 2).state).toEqual({ open: true, lit: 2 });
    expect(ddKey(closed, 'x', OPTS, 2).state).toEqual(closed);
  });
  it('skips a disabled row and stops at the ends', () => {
    const o = (lit: number) => ({ open: true, lit });
    expect(ddKey(o(0), 'ArrowDown', OPTS, 0).state.lit).toBe(2);
    expect(ddKey(o(2), 'ArrowUp', OPTS, 0).state.lit).toBe(0);
    expect(ddKey(o(0), 'ArrowUp', OPTS, 0).state.lit).toBe(0);
    expect(ddKey(o(3), 'ArrowDown', OPTS, 0).state.lit).toBe(3);
  });
  it('picks the lit row with Enter, and does nothing on nothing lit', () => {
    const r = ddKey({ open: true, lit: 2 }, 'Enter', OPTS, 0);
    expect(r.act).toBe('pick');
    expect(r.state.open).toBe(false);
    expect(ddKey({ open: true, lit: -1 }, 'Enter', OPTS, 0).act).toBe('none');
    expect(ddKey({ open: true, lit: 1 }, 'Enter', OPTS, 0).act).toBe('none');
  });
  it('closes without a pick on Escape, and leaves on Tab', () => {
    expect(ddKey({ open: true, lit: 2 }, 'Escape', OPTS, 0)).toEqual({ state: { open: false, lit: 2 }, act: 'close' });
    expect(ddKey({ open: true, lit: 2 }, 'Tab', OPTS, 0).act).toBe('leave');
    expect(ddKey({ open: true, lit: 2 }, 'q', OPTS, 0).act).toBe('none');
  });
});

describe('ddPlace', () => {
  const base = { boxLeft: 100, boxWidth: 120, listWidth: 100, rows: 5, screenW: 1152, screenH: 648, pad: 8 };
  it('opens down when it fits, up near the bottom', () => {
    const d = ddPlace({ ...base, boxTop: 100, boxBottom: 128 });
    expect(d.up).toBe(false);
    expect(d.top).toBe(128);
    const u = ddPlace({ ...base, boxTop: 600, boxBottom: 628 });
    expect(u.up).toBe(true);
    expect(u.top).toBe(600 - u.height);
  });
  it('stays inside the screen at a right edge, and widens to its widest row', () => {
    const p = ddPlace({ ...base, boxLeft: 1100, boxTop: 100, boxBottom: 128, listWidth: 300 });
    expect(p.left + p.width).toBeLessThanOrEqual(1152);
    expect(p.width).toBe(300);
  });
  it('shows at most 10 rows of 20 px', () => {
    const p = ddPlace({ ...base, rows: 24, boxTop: 100, boxBottom: 128 });
    expect(p.shown).toBe(10);
    expect(p.height).toBe(10 * 20 + 8);
  });
});

describe('ddScrollTop', () => {
  it('keeps the lit row in the window', () => {
    expect(ddScrollTop(3, 0)).toBe(0);
    expect(ddScrollTop(12, 0)).toBe(13 * 20 - 200);
    expect(ddScrollTop(2, 100)).toBe(40);
    expect(ddScrollTop(-1, 40)).toBe(40);
  });
});
