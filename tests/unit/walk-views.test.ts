import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { destination, heroPlace, metresText, pictureStep, placeOn, walkLine, walkWords, zoneMapMarks } from '../../src/render/zone-marks.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { legLeft, questMarks } from '../../src/sim/zone.ts';

/*
 * What the views of the real walks read (issue #285): the placement of a world point on a zone's picture, the hero's place and walk, the marks of the maps, the words.
 */

const heroGame = (seed: number, zone = 'zone:40'): Game => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' });
  const g = new Game({ content: CONTENT, seed, save: { ...save, zone, level: 12, outingSteps: 8 } });
  g.settings.invitePolicy = 'none';
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

describe('placing a world point on the zone’s picture', () => {
  it('puts Goldshire’s innkeeper on Elwynn’s picture where the town stands, and the box’s corners on the corners', () => {
    const z = CONTENT.zones.find((q) => q.id === 'zone:12')!;
    const box = z.extent!.box;
    const inn = z.places!.inns!.find((l) => l.name === 'Innkeeper Farley')!;
    const [u, v] = placeOn(box, inn.at);
    expect(u).toBeCloseTo(0.438, 2);
    expect(v).toBeCloseTo(0.658, 2);
    expect(placeOn(box, [box[2], box[3]])).toEqual([0, 0]);
    expect(placeOn(box, [box[0], box[1]])).toEqual([1, 1]);
  });

  it('turns a step north into a step up and a step west into a step left', () => {
    const box = [-1000, -1000, 1000, 1000];
    expect(pictureStep(box, 100, 0, 300, 200)[1]).toBeLessThan(0);
    expect(pictureStep(box, 0, 100, 300, 200)[0]).toBeLessThan(0);
  });
});

describe('the words', () => {
  it('writes metres with a no-break space and the walk in French', () => {
    expect(metresText(1000)).toBe('914 m');
    expect(metresText(2000)).toBe('1 829 m');
    expect(walkWords({ kind: 'giver', yd: 1, ms: 1 })).toBe('En route vers le donneur de quête');
    expect(walkWords({ kind: 'ghost', yd: 1, ms: 1 })).toBe('Retour au corps');
    expect(walkWords({ kind: 'home', yd: 1, ms: 1 })).toBe('Retour à l’auberge');
    expect(walkLine({ kind: 'objective', yd: 100, ms: 65_000 })).toBe('En route vers l’objectif · 91 m · 1 min 05 s');
  });
});

describe('the hero on its walk', () => {
  it('reads the leg under way: yards and time left fall as the hero walks, and its place is on the line of the leg', () => {
    const g = heroGame(5);
    runUntil(g, () => !!legLeft(g) && legLeft(g)!.yd > 60);
    const a = legLeft(g)!;
    const pa = heroPlace(g)!;
    for (let i = 0; i < 100; i++) g.step();
    const b = legLeft(g);
    if (b) {
      expect(b.yd).toBeLessThan(a.yd);
      expect(b.ms).toBeLessThan(a.ms);
    }
    const leg = g.zone.leg!;
    expect(pa.heading).toEqual([leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]]);
    expect(Math.hypot(pa.at[0] - leg.from[0], pa.at[1] - leg.from[1])).toBeLessThanOrEqual(leg.yd + 1);
    expect(destination(g)?.at).toEqual(leg.to);
  });

  it('is nowhere while it fights, and the marks keep to the hero’s zone', () => {
    const g = heroGame(6);
    const box = g.zoneDef().extent!.box;
    runUntil(g, () => g.zone.phase === 'fight');
    expect(legLeft(g)).toBeNull();
    for (const m of zoneMapMarks(g)) {
      expect(m.at[0]).toBeGreaterThan(Math.min(box[0], box[2]) - 800);
      expect(m.at[0]).toBeLessThan(Math.max(box[0], box[2]) + 800);
    }
    expect(zoneMapMarks(g).some((m) => m.kind === 'inn')).toBe(true);
  });
});

describe('the quests on the map', () => {
  it('marks the quests a giver would offer, and each log quest at its objective or its ender', () => {
    const g = heroGame(7);
    expect(questMarks(g).some((q) => q.kind === 'giver')).toBe(true);
    runUntil(g, () => g.zone.log.length > 0, 20 * 60_000);
    const t = g.zone.log.find((x) => x.zone === g.player.zone);
    if (t) {
      const marks = questMarks(g).filter((q) => q.name === t.plan.name);
      for (const q of marks) expect(['objective', 'ender']).toContain(q.kind);
    }
  });
});
