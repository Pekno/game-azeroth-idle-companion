import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../src/sim/events.ts';
import { toSave } from '../../src/save/migrate.ts';
import { HINT_TIPS, talentStart, talentsLocked } from '../../src/save/sanitize/tips.ts';
import {
  KEPT_TIPS, MODAL_ORDER, TIP_MODAL_GAP_MS, TIP_SETTLE_MS, afterAbsence, closeModal, hintDue, meet, newTipState, stepModal, tipsFromEvent, tipsFromState,
} from '../../src/ui/tips-model.ts';
import { HINTS, HINT_W, hintSide } from '../../src/ui/tip-hints.ts';
import { tipModalHTML } from '../../src/ui/tip-modal.ts';
import { tipTexts } from '../../src/ui/tip-text.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, flatGame as game, cloneFlat as cloneContent } from './helpers/no-positions.ts';


const calm = { calm: true, present: true };
const settle = (s: ReturnType<typeof newTipState>, w = calm) => stepModal(s, TIP_SETTLE_MS, w);

describe('tips-model', () => {
  it('merges the due modals into one, in MODAL_ORDER', () => {
    const s = newTipState();
    meet(s, ['combat', 'death', 'talents']);
    expect(settle(s).openNow).toEqual(['death', 'talents', 'combat']);
    expect(MODAL_ORDER).toEqual(['death', 'talents', 'combat']);
    expect(closeModal(s)).toEqual(['death', 'talents', 'combat']);
    expect(s.seen.has('death')).toBe(true);
  });
  it('downgrades a modal due inside the gap to a line, never dropping it', () => {
    const s = newTipState();
    meet(s, ['combat']); settle(s); closeModal(s);
    meet(s, ['death']);
    const r = settle(s);
    expect(r.openNow).toBeNull();
    expect(r.downgraded).toEqual(['death']);
    expect(s.seen.has('death')).toBe(true);
    meet(s, ['talents']);
    expect(stepModal(s, TIP_MODAL_GAP_MS, calm).openNow).toEqual(['talents']);
  });
  it('opens nothing while not calm or not present, and waits the settle delay', () => {
    const s = newTipState();
    meet(s, ['combat']);
    expect(settle(s, { calm: false, present: true }).openNow).toBeNull();
    expect(settle(s, { calm: true, present: false }).openNow).toBeNull();
    expect(stepModal(s, 0, calm).openNow).toEqual(['combat']);
    const t = newTipState();
    meet(t, ['combat']);
    expect(stepModal(t, TIP_SETTLE_MS - 1, calm).openNow).toBeNull();
    expect(stepModal(t, 1, calm).openNow).toEqual(['combat']);
  });
  it('a wait resets the settle', () => {
    const s = newTipState();
    meet(s, ['combat']);
    stepModal(s, TIP_SETTLE_MS - 10, calm);
    stepModal(s, 20, { calm: false, present: true });
    expect(stepModal(s, 100, calm).openNow).toBeNull();
  });
  it('prints a line tip once, and with the tips off marks all seen and shows nothing', () => {
    const s = newTipState();
    expect(meet(s, ['quests', 'quests']).lines).toEqual(['quests']);
    expect(meet(s, ['quests']).lines).toEqual([]);
    const o = newTipState([], true);
    expect(meet(o, ['quests', 'combat']).lines).toEqual([]);
    expect(o.due).toEqual([]);
    expect(o.seen.has('quests') && o.seen.has('combat')).toBe(true);
    expect(settle(o).openNow).toBeNull();
    expect(hintDue(o, 'wSpell')).toBeNull();
  });
  it('afterAbsence keeps one modal and the kept talents, and marks the rest seen', () => {
    const s = newTipState();
    meet(s, ['combat', 'talents', 'death']);
    expect(afterAbsence(s)).toEqual(['death', 'talents']);
    expect(s.due).toEqual(['death', 'talents']);
    expect(s.seen.has('talents')).toBe(false);
    expect(s.seen.has('combat')).toBe(true);
  });
  it('afterAbsence keeps the talents modal beside the first one', () => {
    const s = newTipState();
    meet(s, ['death', 'talents']);
    expect(afterAbsence(s)).toEqual(['death', 'talents']);
    expect(s.due).toEqual(['death', 'talents']);
    expect(s.seen.has('death') || s.seen.has('talents')).toBe(false);
    const t = newTipState();
    meet(t, ['death', 'combat']);
    expect(afterAbsence(t)).toEqual(['death']);
    expect(t.seen.has('combat')).toBe(true);
  });
  it('the talents modal is never downgraded by the gap: it waits, then opens', () => {
    expect(KEPT_TIPS).toEqual(['talents']);
    const s = newTipState();
    s.sinceModal = 0;
    meet(s, ['combat', 'talents']);
    const r = settle(s);
    expect(r.openNow).toBeNull();
    expect(r.downgraded).toEqual(['combat']);
    expect(s.due).toEqual(['talents']);
    expect(s.seen.has('talents')).toBe(false);
    expect(s.seen.has('combat')).toBe(true);
    expect(stepModal(s, TIP_MODAL_GAP_MS, calm).openNow).toEqual(['talents']);
  });
  it('talentsLocked is true below the first talent level only, never in a world with no point', () => {
    expect(talentsLocked(CONTENT, talentStart(CONTENT) - 1)).toBe(true);
    expect(talentsLocked(CONTENT, talentStart(CONTENT))).toBe(false);
    const c = cloneContent();
    c.talentPoints = c.talentPoints.map(() => 0);
    expect(talentsLocked(c, 1)).toBe(false);
  });
  it('hintDue gives the listed unseen windows only', () => {
    const s = newTipState();
    expect(hintDue(s, 'wSpell')).toBe('hint.wSpell');
    expect(hintDue(s, 'wChar')).toBeNull();
    s.seen.add('hint.wSpell');
    expect(hintDue(s, 'wSpell')).toBeNull();
    expect(HINT_TIPS.length).toBe(10);
  });
  it('hintDue gives a window its hints one at a time: the map’s trip, then its auto-travel box', () => {
    const s = newTipState();
    expect(hintDue(s, 'wMap')).toBe('hint.wMap');
    s.seen.add('hint.wMap');
    expect(hintDue(s, 'wMap')).toBe('hint.wMap.auto');
    s.seen.add('hint.wMap.auto');
    expect(hintDue(s, 'wMap')).toBeNull();
    // A roster that read the map's first hint before the second existed still gets the second.
    expect(hintDue(newTipState(['hint.wMap']), 'wMap')).toBe('hint.wMap.auto');
    expect(hintDue(newTipState([], true), 'wMap')).toBeNull();
  });
  it('tipsFromState reads the live flags and the record', () => {
    const f = { level: 1, stats: {}, professions: { mining: 1 }, questsDone: [], runs: 0 };
    expect(tipsFromState(f, { bagFull: true, invited: true }, CONTENT)).toEqual(['group', 'bagFull', 'profession']);
  });
  it('maps real events, and a level-up below the talent level gives nothing', () => {
    const g = game(11);
    const evs: SimEvent[] = [];
    for (let i = 0; i < 20; i++) { g.advance(60_000); evs.push(...g.takeEvents()); }
    const ids = new Set(evs.flatMap((e) => tipsFromEvent(e, talentStart(CONTENT))));
    expect(ids.has('combat')).toBe(true);
    expect(ids.has('quests')).toBe(true);
    expect(tipsFromEvent({ type: 'levelUp', level: 2, gains: {} as never }, talentStart(CONTENT))).toEqual([]);
    expect(tipsFromEvent({ type: 'levelUp', level: talentStart(CONTENT), gains: {} as never }, talentStart(CONTENT))).toEqual(['talents']);
  });
  it('never touches the game: a run fed to the scheduler equals one without', () => {
    const a = game(11), b = game(11);
    const s = newTipState();
    for (let i = 0; i < 10; i++) {
      a.advance(60_000);
      for (const e of a.takeEvents()) meet(s, tipsFromEvent(e, talentStart(CONTENT)));
      stepModal(s, 60_000, calm);
      b.advance(60_000);
      b.takeEvents();
    }
    expect(a.tick).toBe(b.tick);
    expect(toSave(a.player)).toEqual(toSave(b.player));
  });
});

describe('tip-modal HTML', () => {
  const texts = tipTexts(CONTENT);
  it('one section per tip, the gold term lit, no close ×', () => {
    const html = tipModalHTML(texts, ['combat', 'death']);
    expect(html.match(/class="tsec"/g)).toHaveLength(2);
    expect(html).toContain('<span class="tgold">barre d’action</span>');
    expect(html).toContain('Conseils</span>');
    expect(html).not.toMatch(/×|class="x"/);
    expect(tipModalHTML(texts, ['combat'])).toContain('Conseil</span>');
  });
  it('every hint tip has an anchor and a text', () => {
    const texts = tipTexts(CONTENT);
    for (const id of HINT_TIPS) {
      const win = id.slice('hint.'.length);
      expect(Object.keys(HINTS)).toContain(win);
      expect(texts[id].body.length).toBeGreaterThan(0);
      expect(texts[id].body.length).toBeLessThanOrEqual(140);
    }
    expect(Object.keys(HINTS).length).toBe(HINT_TIPS.length);
    for (const h of Object.values(HINTS)) expect(h.anchor.length).toBeGreaterThan(0);
  });
  it('hintSide takes the side with room, and goes under the foot when neither fits', () => {
    const a = { x: 0, y: 0, r: 0, b: 0 };
    expect(hintSide({ x: 100, y: 50, r: 500, b: 400 }, a, 1152)).toBe('right');
    expect(hintSide({ x: 500, y: 50, r: 1100, b: 400 }, a, 1152)).toBe('left');
    expect(hintSide({ x: 100, y: 50, r: 1100, b: 400 }, a, 1152)).toBe('below');
    expect(HINT_W).toBe(220);
  });
});
