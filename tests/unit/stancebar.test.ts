import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { Game } from '../../src/sim/game.ts';
import { NO_POSTURE, postureLines } from '../../src/sim/posture.ts';
import { hasStanceBar, stanceButtons, waitingWhy } from '../../src/ui/posture-model.ts';
import type { ClassId } from '../../src/sim/types.ts';

/*
 * The stance bar's buttons (ui/posture-model.ts stanceButtons), without a DOM: which classes get a bar (base.json
 * `hero.posture.bar`), which buttons at which level, and the active / waiting / casting states.
 */

function hero(cls: ClassId, level: number, over: object = {}): Game {
  const g = new Game({ content: CONTENT, seed: 31, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.takeEvents();
  return g;
}

const lines = (g: Game): string[] => stanceButtons(g).filter((b) => b.kind === 'line').map((b) => b.line!);

describe('which classes have a stance bar', () => {
  it('Classic’s four: the warrior, the druid, the paladin and the rogue; the others keep the spellbook’s tab', () => {
    const withBar = Object.keys(CONTENT.classes).filter((c) => CONTENT.classes[c].hero?.posture?.bar === true).sort();
    expect(withBar).toEqual(['Druide', 'Guerrier', 'Paladin', 'Voleur']);
    for (const cls of Object.keys(CONTENT.classes)) {
      const g = hero(cls as ClassId, 60);
      expect(hasStanceBar(g), cls).toBe(withBar.includes(cls));
      if (!withBar.includes(cls)) expect(stanceButtons(g), cls).toEqual([]);
    }
  });

  it('the druid’s bar never holds Travel Form, which is the road’s and not a posture', () => {
    expect(postureLines(CONTENT, 'Druide')).not.toContain('Travel Form');
  });
});

describe('the buttons by level', () => {
  it('the warrior: the stances as they are learned, and no « Aucune » (a stance is required)', () => {
    expect(lines(hero('Guerrier', 1))).toEqual(['Battle Stance']);
    expect(lines(hero('Guerrier', 10))).toEqual(['Battle Stance', 'Defensive Stance']);
    expect(lines(hero('Guerrier', 30))).toEqual(['Battle Stance', 'Defensive Stance', 'Berserker Stance']);
    const kinds = stanceButtons(hero('Guerrier', 30)).map((b) => b.kind);
    expect(kinds).toEqual(['auto', 'line', 'line', 'line']);
  });

  it('the druid: the forms as they are learned, « Par défaut » first and « Aucune » last', () => {
    expect(lines(hero('Druide', 1))).toEqual([]);
    expect(lines(hero('Druide', 10))).toEqual(['Bear Form']);
    expect(lines(hero('Druide', 20))).toEqual(['Bear Form', 'Cat Form', 'Prowl']);
    const kinds = stanceButtons(hero('Druide', 20)).map((b) => b.kind);
    expect(kinds[0]).toBe('auto');
    expect(kinds[kinds.length - 1]).toBe('none');
  });

  it('the paladin: the auras learned; the rogue: Stealth', () => {
    expect(lines(hero('Paladin', 60))).toEqual(['Devotion Aura', 'Retribution Aura']);
    expect(lines(hero('Voleur', 60))).toEqual(['Stealth']);
    expect(lines(hero('Voleur', 1))).toEqual(['Stealth']);
  });

  it('each button of a line carries its spell, the others a text tip', () => {
    for (const b of stanceButtons(hero('Druide', 20))) {
      if (b.kind === 'line') expect(b.spell, b.label).toBeTruthy();
      else expect(b.stip, b.label).not.toBe('');
    }
  });
});

describe('the states', () => {
  it('the posture in effect is on; « Par défaut » is the pick while none is pinned', () => {
    const g = hero('Guerrier', 30);
    const on = () => stanceButtons(g).filter((b) => b.on).map((b) => b.line ?? b.kind);
    const wanted = g.zone.posture!;
    expect(on()).toEqual(['auto', wanted]);
    g.dispatch({ type: 'setPosture', line: 'Defensive Stance' });
    // The pick is made, the cast waits for the walk: the old one is still in effect, the new one is not on.
    expect(stanceButtons(g).find((b) => b.line === 'Defensive Stance')!.on).toBe(false);
    expect(stanceButtons(g).find((b) => b.kind === 'auto')!.on).toBe(false);
  });

  it('a pick during a fight waits for it (waiting, not casting), then casts', () => {
    const g = hero('Druide', 20);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    for (let n = 0; g.zone.phase !== 'fight' && n < 200_000; n++) g.step();
    expect(g.zone.phase).toBe('fight');
    const other = lines(g).find((l) => l !== g.zone.posture)!;
    g.dispatch({ type: 'setPosture', line: other });
    let b = stanceButtons(g).find((x) => x.line === other)!;
    expect(b.pending).toBe(true);
    expect(b.casting).toBe(false);
    expect(b.stip).toContain('en attente : après ce combat');
    expect(waitingWhy(g)).toBe('après ce combat');
    // The walk is back and the cast begins (zone.ts beginCast): the button casts, the bar shows.
    g.zone.phase = 'cast';
    b = stanceButtons(g).find((x) => x.line === other)!;
    expect(b.casting).toBe(true);
    expect(b.pending).toBe(false);
    g.zone.cast = null;
    g.zone.posture = other;
    b = stanceButtons(g).find((x) => x.line === other)!;
    expect(b.on).toBe(true);
    expect(b.casting || b.pending).toBe(false);
  });

  it('« Aucune » is the pick when the class allows it, and the posture is dropped at once', () => {
    const g = hero('Voleur', 20);
    g.dispatch({ type: 'setPosture', line: NO_POSTURE });
    const none = stanceButtons(g).find((b) => b.kind === 'none')!;
    expect(none.on).toBe(true);
    expect(g.zone.posture === null || stanceButtons(g).find((b) => b.line === 'Stealth')!.pending).toBe(true);
  });

  it('in a dungeon a pick waits for the run to end', () => {
    const g = hero('Paladin', 30);
    g.mode = 'dungeon';
    g.dispatch({ type: 'setPosture', line: 'Devotion Aura' });
    expect(waitingWhy(g)).toBe('après le donjon');
  });
});
