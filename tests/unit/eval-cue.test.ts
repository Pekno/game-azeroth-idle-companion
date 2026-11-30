import { describe, expect, it } from 'vitest';
import { evalBar, evalCue, evalMark } from '../../src/ui/kit.ts';

describe('evaluation cue', () => {
  it('floors the % of an audited member', () => {
    const m = { audit: true, insight: 28.7 };
    expect(evalCue(m)).toEqual({ pct: 28, tip: 'Évaluation : 28 %' });
    expect(evalMark(m)).toContain('class="gev"');
    expect(evalMark(m)).toContain('title="En évaluation : 28 %"');
    expect(evalBar(m)).toContain('class="gevb"');
    expect(evalBar(m)).toContain('width:28%');
  });
  it('is empty when not audited', () => {
    for (const m of [{ insight: 40 }, { audit: false, insight: 40 }]) {
      expect(evalCue(m)).toBeNull();
      expect(evalMark(m)).toBe('');
      expect(evalBar(m)).toBe('');
    }
  });
  it('is empty once known', () => {
    expect(evalCue({ audit: true, insight: 100 })).toBeNull();
  });
  it('reads a missing insight as 0', () => {
    expect(evalCue({ audit: true })?.pct).toBe(0);
    expect(evalMark({ audit: true })).toContain('gev');
  });
});
