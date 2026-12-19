import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { goalDraft, goalModel } from '../../src/ui/goal-model.ts';
import { goalLines } from '../../src/sim/zone/goal.ts';

/* The goal window's model: its rows and their reasons, the buttons by context, the wear box's off and back. */

describe('goal window model', () => {
  it('has four rows, Quêtes picked by default, never greyed', () => {
    const g = game(1);
    const m = goalModel(g, goalDraft(g), 'town');
    expect(m.rows.map((r) => r.kind)).toEqual(['quests', 'hunt', 'gather', 'track']);
    expect(m.rows[0].off).toBe(false);
    expect(m.send).toEqual({ kind: 'quests' });
  });

  it('greys Traquer with its reason when no rare was seen, and sends nothing for it', () => {
    const g = game(1);
    const d = { ...goalDraft(g), kind: 'track' as const };
    const m = goalModel(g, d, 'town');
    const t = m.rows[3];
    expect(t.off).toBe(true);
    expect(t.line).toContain('aucun rare vu dans la zone');
    expect(m.send).toBeNull();
  });

  it('lists the camps with « le meilleur » first and sends the picked camp', () => {
    const g = game(1);
    const l = goalLines(g);
    expect(l.hunt.length).toBeGreaterThan(1);
    const d = { ...goalDraft(g, l), kind: 'hunt' as const, hunt: 1 };
    const m = goalModel(g, d, 'town', l);
    expect(m.rows[1].options[0].label).toBe('le meilleur');
    expect(m.rows[1].options[1].label).toMatch(/ ×\d+ · .* · ≈ [\d\s  ]+ XP\/h$/);
    expect(m.send?.kind).toBe('hunt');
    expect(m.send?.target).toBe(l.hunt[1].target);
    expect(goalModel(g, { ...d, hunt: 0 }, 'town', l).send).toEqual({ kind: 'hunt' });
  });

  it('has Partir / Annuler at the Town and D’accord / Annuler with its note on the bar', () => {
    const g = game(1);
    const t = goalModel(g, goalDraft(g), 'town');
    expect(t.buttons).toEqual({ ok: 'Partir', cancel: 'Annuler' });
    expect(t.note).toBeNull();
    const b = goalModel(g, goalDraft(g), 'bar');
    expect(b.buttons).toEqual({ ok: 'D’accord', cancel: 'Annuler' });
    expect(b.note).toBe('Effet à la prochaine étape');
  });

  it('shows the wear box off at 0, on at the default, and greyed with a reason without auto repair', () => {
    const g = game(1);
    const box = () => goalModel(g, goalDraft(g), 'town').boxes.find((b) => b.act === 'wornOff')!;
    expect(box().on).toBe(true);
    expect(box().options?.map((o) => o.label)).toEqual(['10 %', '25 %', '40 %']);
    expect(box().value).toBe('0.25');
    g.dispatch({ type: 'setWornBelow', v: 0 });
    expect(box().on).toBe(false);
    expect(box().value).toBe('0.25');
    g.player.autoRepair = false;
    expect(box().off).toContain('Réparer automatiquement');
    g.player.autoRepair = true;
    expect(box().off).toBeUndefined();
  });

  it('starts the draft from the hero’s goal', () => {
    const g = game(1);
    g.dispatch({ type: 'setOutingGoal', goal: { kind: 'hunt' } });
    expect(goalDraft(g).kind).toBe('hunt');
  });
});
