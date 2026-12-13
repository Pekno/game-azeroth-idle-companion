import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { floraOf, initFloraInfo, initSheetTiming } from '../../src/assets/sheets.ts';
import { BG_SCENE, bgFightIn, bgNpcFoes } from '../../src/render/bg-scene.ts';
import { Choreo } from '../../src/render/combat.ts';
import { shownEnemy } from '../../src/render/zone-scene.ts';
import { Game } from '../../src/sim/game.ts';
import { bgHero } from '../../src/sim/bg/view.ts';
import { CONTENT, saveWith } from './helpers/content.ts';

/*
 * A battleground's scene (render/bg-scene.ts): its backdrop is a zone with a flora set, and the hero's fight, built from a real seeded match,
 * goes through the choreography over the seat changes that give it a new key, with one act for each enemy player seated.
 */

beforeAll(() => {
  initSheetTiming(JSON.parse(readFileSync('src/assets/sheets/timing.json', 'utf8')));
  initFloraInfo(JSON.parse(readFileSync('src/assets/sheets/flora.json', 'utf8')));
});

/** A level 60 game in a match (seed 21, the combat log on), the proposal accepted. */
const inMatch = (): Game => {
  const g = new Game({ seed: 21, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: true });
  g.dispatch({ type: 'bgQueue', bg: 'bg:3' });
  for (let i = 0; i < 6 * 60 && g.mode !== 'bg'; i++) {
    g.advance(1000);
    g.dispatch({ type: 'bgAccept' });
  }
  return g;
};

describe('the backdrop of a match', () => {
  it('names, for each battleground of the world with a scene, a zone of the content that has a flora set', () => {
    for (const [bg, zone] of Object.entries(BG_SCENE)) {
      expect(CONTENT.pvp!.battlegrounds.some((b) => b.id === bg), bg).toBe(true);
      expect(CONTENT.zones.some((z) => z.id === zone), zone).toBe(true);
      expect(() => floraOf(zone), zone).not.toThrow();
    }
    expect(Object.keys(BG_SCENE)).toContain('bg:3');
    expect(BG_SCENE['bg:2']).toBe('zone:331');
    expect(BG_SCENE['bg:1']).toBe('zone:36');
    expect(CONTENT.zones.find((z) => z.id === BG_SCENE['bg:1'])!.name).toBe('Alterac Mountains');
  });
});

describe('the hero’s fight in the choreography', () => {
  it('plays through the seat changes with an act for each enemy player seated', () => {
    const g = inMatch();
    expect(g.mode).toBe('bg');
    const c = new Choreo();
    const keys = new Set<object>();
    let steps = 0;
    let foes = 0;
    for (let i = 0; i < 6000 && g.match && keys.size < 4; i++) {
      g.advance(100);
      const h = bgHero(g);
      if (!h?.scene || !h.fight) continue;
      const { fin, party } = bgFightIn(g, h.fight, h.scene, c);
      // (The images are not loaded in a unit test, so the sprite-measured height of a body is given: the rest of the builder is the real one.)
      const frame = c.step({ ...fin, height: () => 28 });
      keys.add(h.scene.key);
      steps++;
      expect(party.map((p) => p.mate)).toEqual(expect.arrayContaining([...h.scene.units.values()].filter((m) => !m.pet)));
      expect(frame.foes).toHaveLength(h.scene.foeIds.length);
      if (frame.foes.length) foes++;
      expect(fin.foeUnits.size).toBe(h.scene.pvp.length);
      expect(frame.acts.size).toBeGreaterThan(0);
    }
    expect(steps).toBeGreaterThan(10);
    // (A scene may stand a moment with no enemy left: its last one just fell.)
    expect(foes).toBeGreaterThan(10);
    // (A seat that changes is a new key: the choreography starts over, no throw.)
    expect(keys.size).toBeGreaterThan(1);
  }, 300_000);
});

describe('the target frame of a match', () => {
  it('shows an enemy player of the hero’s fight, as a zone’s PvP fight does', () => {
    const g = inMatch();
    let h = bgHero(g);
    for (let i = 0; i < 6000 && !h?.scene?.pvp.length; i++) { g.advance(100); h = bgHero(g); }
    const scene = h?.scene;
    expect(scene).toBeTruthy();
    const F = { pvp: scene!.pvp, foeIds: scene!.foeIds, combat: h!.fight!.combat };
    const k = shownEnemy(F, 0, new Set(F.pvp.keys()));
    expect(k).not.toBeNull();
    expect(F.pvp[k!].name).toBeTruthy();
  });
});

describe('the enemy NPCs of the hero’s fight (Alterac Valley)', () => {
  it('are asked by their creature’s display id and take the places after the enemy players in the choreography', () => {
    const g = new Game({ seed: 21, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: true });
    g.dispatch({ type: 'bgQueue', bg: 'bg:1' });
    for (let i = 0; i < 6 * 60 && g.mode !== 'bg'; i++) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    expect(g.mode).toBe('bg');
    const c = new Choreo();
    let seen = 0;
    for (let i = 0; i < 20000 && g.match && !seen; i++) {
      g.advance(500);
      const h = bgHero(g);
      if (!h?.scene || !h.fight) continue;
      const npcs = bgNpcFoes(g, h.fight, h.scene);
      if (!npcs.length) continue;
      seen = npcs.length;
      const { fin } = bgFightIn(g, h.fight, h.scene, c);
      for (const n of npcs) {
        const creature = CONTENT.creatures[h.scene.npcs.get(n.id)!.npc];
        expect(n.spec.display).toBe(creature.display);
        expect(fin.foeUnits.get(n.id)).toBeGreaterThanOrEqual(h.scene.pvp.length);
      }
      expect(fin.foes.length).toBe(h.scene.pvp.length + npcs.length);
    }
    expect(seen).toBeGreaterThan(0);
  }, 300000);
});
