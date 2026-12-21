import { describe, expect, it } from 'vitest';
import { talentStart, talentsLocked } from '../../src/save/sanitize/tips.ts';
import { REVEAL_AFTER_TOUR_MS, REVEAL_GAP_MS, TOUR_GAP_MS, TOUR_SETTLE_MS, closeLesson, newTipState, revealDue, stepTips } from '../../src/ui/tips-model.ts';
import { CONTENT } from './helpers/content.ts';

/* The lessons' scheduler (ui/tips-model.ts): when a lesson that waits for a calm moment may open, and when a control may appear. */

const ok = { calm: true, present: true, due: true };

describe('a lesson that waits for a calm moment', () => {
  it('opens once the game has been calm for the settle time, for a present player with a lesson unseen', () => {
    const s = newTipState();
    expect(stepTips(s, TOUR_SETTLE_MS - 1, ok)).toBe(false);
    expect(stepTips(s, 1, ok)).toBe(true);
    expect(stepTips(newTipState(), TOUR_SETTLE_MS, { ...ok, present: false })).toBe(false);
    expect(stepTips(newTipState(), TOUR_SETTLE_MS, { ...ok, due: false })).toBe(false);
    expect(stepTips(newTipState([], true), TOUR_SETTLE_MS, ok)).toBe(false);
  });

  it('a wait starts the settle again', () => {
    const s = newTipState();
    stepTips(s, TOUR_SETTLE_MS - 10, ok);
    stepTips(s, 20, { ...ok, calm: false });
    expect(stepTips(s, 100, ok)).toBe(false);
    expect(stepTips(s, TOUR_SETTLE_MS, ok)).toBe(true);
  });

  it('never opens while one is up, and waits the gap after it closed, counted in played time, calm or not', () => {
    const s = newTipState();
    s.open = 'combat';
    expect(stepTips(s, TOUR_SETTLE_MS, ok)).toBe(false);
    expect(closeLesson(s)).toBe('combat');
    expect(s.seen.has('combat')).toBe(true);
    expect(stepTips(s, TOUR_SETTLE_MS, ok)).toBe(false);
    // The fights between two calm moments count toward the gap: a gap counted in calm time alone would never end.
    stepTips(s, TOUR_GAP_MS, { ...ok, calm: false });
    expect(stepTips(s, TOUR_SETTLE_MS, ok)).toBe(true);
  });
});

describe('a control that appears on the screen', () => {
  const here = { calm: true, present: true };

  it('waits for a calm moment and a present player', () => {
    const s = newTipState();
    stepTips(s, TOUR_SETTLE_MS, ok);
    expect(revealDue(s, here)).toBe(true);
    expect(revealDue(s, { calm: false, present: true })).toBe(false);
    expect(revealDue(s, { calm: true, present: false })).toBe(false);
  });

  it('comes one at a time, and not right behind a lesson', () => {
    const s = newTipState();
    stepTips(s, TOUR_SETTLE_MS, ok);
    s.sinceReveal = 0;
    expect(revealDue(s, here)).toBe(false);
    stepTips(s, REVEAL_GAP_MS, ok);
    expect(revealDue(s, here)).toBe(true);
    s.open = 'combat';
    expect(revealDue(s, here)).toBe(false);
    closeLesson(s);
    stepTips(s, TOUR_SETTLE_MS, ok);
    expect(revealDue(s, here)).toBe(false);
    stepTips(s, REVEAL_AFTER_TOUR_MS, ok);
    expect(revealDue(s, here)).toBe(true);
  });

  it('holds a lesson back a moment too', () => {
    const s = newTipState();
    s.sinceReveal = 0;
    expect(stepTips(s, TOUR_SETTLE_MS, ok)).toBe(false);
    expect(stepTips(s, REVEAL_AFTER_TOUR_MS, ok)).toBe(true);
  });
});

describe('the talents’ lock', () => {
  it('holds below the first level that gives a point', () => {
    const at = talentStart(CONTENT);
    expect(at).toBeGreaterThan(1);
    expect(talentsLocked(CONTENT, at - 1)).toBe(true);
    expect(talentsLocked(CONTENT, at)).toBe(false);
  });
});
