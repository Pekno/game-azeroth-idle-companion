import { describe, expect, it } from 'vitest';
import { frameForm } from '../../src/render/actor.ts';
import { Game } from '../../src/sim/game.ts';
import { NO_POSTURE } from '../../src/sim/posture.ts';
import type { Mate } from '../../src/sim/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/* The creature a unit frame's portrait is cut from (render/actor.ts frameForm): the form the zone scene draws, else the face. */

const forms = (race: string) => CONTENT.races.find((r) => r.id === race)!.forms!;
const druid = (cls = 'Druide', race = 'tauren') => new Game({ content: CONTENT, seed: 1, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), level: 30 } });
const hero = (g: Game) => g.group.find((m) => m.me)!;
const partner = (role: Mate['role'], level: number) => ({ name: 'Griffe', cls: 'Druide', race: 'tauren', gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level }) as unknown as Mate;

describe('the unit frames’ portrait form', () => {
  it('a druid hero in Bear or Cat Form gets that beast off the road, the face with no posture', () => {
    const g = druid();
    g.zone.posture = 'Bear Form';
    expect(frameForm(g, hero(g), false)).toEqual({ display: forms('tauren').bear });
    g.zone.posture = 'Cat Form';
    expect(frameForm(g, hero(g), false)).toEqual({ display: forms('tauren').cat });
    g.zone.posture = NO_POSTURE;
    expect(frameForm(g, hero(g), false)).toBeNull();
  });

  it('a class with no forms gets its face', () => {
    const g = druid('Guerrier', 'orc');
    expect(frameForm(g, hero(g), false)).toBeNull();
    expect(frameForm(g, hero(g), true)).toBeNull();
  });

  it('a partner druid: the bear of their role, the cheetah on the road, their face on a mount', () => {
    const g = druid();
    g.zone.posture = NO_POSTURE;
    expect(frameForm(g, partner('tank', 35), false)).toEqual({ display: forms('tauren').bear });
    expect(frameForm(g, partner('tank', 35), true)).toEqual({ display: forms('tauren').travel });
    expect(frameForm(g, partner('tank', 45), true)).toBeNull();
  });

  it('a partner drinking at a zone rest is out of their form', () => {
    const g = druid();
    g.zone.phase = 'rest';
    expect(frameForm(g, partner('tank', 35), false)).toBeNull();
  });
});
