import { describe, expect, it } from 'vitest';
import { metText, outingSummaryModel, REASON_LINE, type OutingEndEvent } from '../../src/ui/outing-summary.ts';
import { outingLines } from '../../src/ui/offline.ts';
import type { OfflineReport } from '../../src/sim/offline.ts';

const ev = (o: Partial<OutingEndEvent> = {}): OutingEndEvent => ({
  type: 'outingEnd', goal: { kind: 'quests' }, why: 'full', fell: null,
  met: { handedIn: 3, inLog: 1, fights: 9, gathers: 0, rares: 0 }, ms: 21 * 60_000, xp: 4320, gold: 11200, loot: ['a', 'b', 'a'], roads: { n: 0, good: 0, xp: 0 }, ...o,
});

describe('the summary back home', () => {
  it('says the place, the goal against its facts, the reason, the time, the XP and the gold', () => {
    const m = outingSummaryModel(ev(), 'Goldshire');
    expect(m.title).toBe('Retour à Goldshire');
    expect(m.goal).toContain('Quêtes');
    expect(m.goal).toContain('3 rendues · 1 en cours');
    expect(m.reason).toBe('Fin : sacs pleins');
    expect(m.stats).toContain('21 min');
    expect(m.stats).toContain('4');
    expect(m.stats).toContain('1 po 12 pa');
  });

  it('counts the road choices, and says nothing when there were none', () => {
    expect(outingSummaryModel(ev(), 'x').roads).toBeNull();
    expect(outingSummaryModel(ev({ roads: { n: 2, good: 0, xp: 0 } }), 'x').roads).toBe('Choix sur la route : 2');
    expect(outingSummaryModel(ev({ roads: { n: 4, good: 2, xp: 600 } }), 'x').roads).toBe('Choix sur la route : 4 (2 bons détours, +600 XP)');
  });

  it('groups the loot with its counts', () => {
    expect(outingSummaryModel(ev(), 'x').loot).toEqual([{ id: 'a', n: 2 }, { id: 'b', n: 1 }]);
  });

  it('names every end reason, and a grind’s fall-back', () => {
    expect(Object.keys(REASON_LINE).sort()).toEqual(['dry', 'full', 'goal', 'hearth', 'out', 'stuck', 'worn']);
    expect(REASON_LINE.goal).toBe('Objectif atteint');
    expect(outingSummaryModel(ev({ why: 'goal', fell: 'dry' }), 'x').reason).toContain('chasse faute de quête');
  });

  it('counts what the goal asks: gatherings and rares, not the quests', () => {
    expect(metText(ev({ goal: { kind: 'gather' }, met: { handedIn: 0, inLog: 2, fights: 4, gathers: 7, rares: 0 } }))).toBe('7 récoltes · 4 combats en chemin');
  });
});

describe('the offline summary’s outing lines', () => {
  const r = (o: Partial<OfflineReport>): OfflineReport => ({ ends: { goal: 0, full: 0, out: 0, worn: 0, hearth: 0, stuck: 0, dry: 0 }, fell: { dry: 0, stuck: 0 }, handedIn: 0, ...o }) as OfflineReport;
  it('is empty when no outing ended', () => expect(outingLines(r({}))).toEqual([]));
  it('says the causes, the fall-backs and the quests handed in', () => {
    const l = outingLines(r({ ends: { goal: 1, full: 2, out: 0, worn: 0, hearth: 0, stuck: 1, dry: 0 }, fell: { dry: 0, stuck: 1 }, handedIn: 5 }));
    expect(l[0]).toBe('Sorties finies : 1 objectif atteint, 2 sacs pleins, 1 itinéraire bloqué.');
    expect(l[1]).toContain('1 itinéraire bloqué');
    expect(l[2]).toBe('5 quêtes rendues en chemin.');
  });
});
