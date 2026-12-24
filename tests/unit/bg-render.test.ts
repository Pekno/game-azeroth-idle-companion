import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { floraOf, initFloraInfo, initSheetTiming } from '../../src/assets/sheets.ts';
import { BG_SCENE, allyPose, allySpots, bgFightIn, bgRoad, foesGone, foesLeave, foesStand, heroLies, heroStands, bgNpcAllies, bgNpcFoes } from '../../src/render/bg-scene.ts';
import { Choreo } from '../../src/render/combat.ts';
import { FxDirector } from '../../src/render/fx-director.ts';
import { ARENA_CROWD_FEET, ARENA_CROWD_X, ARENA_FLOOR, setViewWidth } from '../../src/render/stage.ts';
import { shownEnemy } from '../../src/render/zone-scene.ts';
import type { BgFight, BgNpc } from '../../src/sim/bg/types.ts';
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
const inMatch = (bg = 'bg:3', seed = 21): Game => {
  const g = new Game({ seed, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: true });
  g.dispatch({ type: 'bgQueue', bg });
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
    const g = new Game({ seed: 22, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: true });
    // (Seed 22, 21 before issue #604: the pushback's numbers moved the match and at 21 the hero's fights meet no enemy NPC.)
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

describe('the hero’s own NPCs in his fight (Alterac Valley)', () => {
  const start = (): Game => {
    const g = new Game({ seed: 21, content: CONTENT, save: structuredClone(saveWith({ level: 60 })), combatLog: true });
    g.dispatch({ type: 'bgQueue', bg: 'bg:1' });
    for (let i = 0; i < 6 * 60 && g.mode !== 'bg'; i++) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    return g;
  };

  it('poses an own NPC down, striking at a living target, or standing', () => {
    expect(allyPose(false, true)).toBe('dead');
    expect(allyPose(true, true)).toBe('attack');
    expect(allyPose(true, false)).toBe('idle');
  });

  it('are listed general, captain, marshals, guards, the enemy left out and the dead kept', () => {
    const g = start();
    expect(g.mode).toBe('bg');
    const hero = g.match!.hero;
    const other = hero === 'alliance' ? 'horde' : 'alliance';
    const key = Object.keys(CONTENT.creatures)[0];
    const mk = (id: string, kind: BgNpc['kind'], side: BgNpc['side'], dead = false): [string, BgNpc] => [id, { id, npc: key, name: id, side, place: 'x', kind, hp: 100, dead }];
    const npcs = new Map<string, BgNpc>([mk('g1', 'guard', hero), mk('m1', 'marshal', hero), mk('e1', 'general', other), mk('c1', 'captain', hero, true), mk('n1', 'general', hero)]);
    const list = bgNpcAllies(g, { npcs } as unknown as BgFight);
    expect(list.map((a) => a.id)).toEqual(['n1', 'c1', 'm1', 'g1']);
    expect(list.map((a) => a.ranged)).toEqual([false, false, false, true]);
  });

  it('stand on the back rows, the melee ones nearer the enemy than the bowmen, at both widths', () => {
    for (const w of [384, 504]) {
      setViewWidth(w);
      const spots = allySpots([...Array(4).fill({ ranged: false }), ...Array(4).fill({ ranged: true })]);
      const melee = spots.slice(0, 4);
      const far = spots.slice(4);
      expect(Math.min(...melee.map((s) => s[0]))).toBeGreaterThan(Math.max(...far.map((s) => s[0])));
      for (const [x, feet] of spots) {
        expect(ARENA_CROWD_FEET).toContain(feet);
        expect(feet).toBeLessThan(ARENA_FLOOR);
        expect(x).toBeGreaterThanOrEqual(ARENA_CROWD_X[0]);
        expect(x).toBeLessThanOrEqual(ARENA_CROWD_X[1]);
      }
    }
    setViewWidth(384);
  });

  it('never seat more at a place than the three rows hold', () => {
    const g = start();
    const by = new Map<string, number>();
    for (const n of g.match!.npcs) by.set(`${n.place}|${n.side}`, (by.get(`${n.place}|${n.side}`) ?? 0) + 1);
    const most = Math.max(...by.values());
    expect(most, `the most one place seats is ${most}`).toBeLessThanOrEqual(33);
    for (const w of [384, 504]) {
      setViewWidth(w);
      const spots = allySpots(Array.from({ length: most }, (_, i) => ({ ranged: i % 2 === 0 })));
      const seen = new Set(spots.map((s) => s.join(',')));
      expect(seen.size).toBe(most);
      for (const row of ARENA_CROWD_FEET) {
        const xs = spots.filter((s) => s[1] === row).map((s) => s[0]).sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(10);
      }
    }
    setViewWidth(384);
  }, 60000);
});

describe('a hero who falls in a match', () => {
  it('lies where they were last drawn standing, and plays the fall from the first frame down', () => {
    const me = {};
    expect(heroLies(me, 100)).toBeUndefined();
    heroStands(me, 210, 190);
    heroStands(me, 244, 186);
    expect(heroLies(me, 1000)).toEqual({ x: 244, feet: 186, since: 0 });
    expect(heroLies(me, 1600)).toEqual({ x: 244, feet: 186, since: 600 });
    // (Raised and fallen again: a new fall.)
    heroStands(me, 90, 190);
    expect(heroLies(me, 5000)).toEqual({ x: 90, feet: 190, since: 0 });
  });
});

describe('the enemies of a hero who falls in a match', () => {
  it('walk off to the right from where they stood, the dead left out, until they are off the canvas', () => {
    setViewWidth(384);
    const me = {};
    let dead = false;
    const stands = (x: number, alive: () => boolean) => ({ x, feet: 190, alive, leave: (from: number) => ({ kind: 'leaver' as const, spec: { display: 1 }, from, i: 0 }) });
    expect(foesLeave(me, 100)).toEqual([]);
    foesStand(me, [stands(200, () => true), stands(300, () => !dead), stands(250, () => false)]);
    expect(foesLeave(me, 1000).map((l) => [l.x, l.what])).toEqual([200, 300].map((x) => [x, { kind: 'leaver', spec: { display: 1 }, from: 1000, i: 0 }]));
    // (Who is left was settled on the first frame down.)
    dead = true;
    expect(foesLeave(me, 1100)).toHaveLength(2);
    expect(foesLeave(me, 60_000)).toEqual([]);
    foesGone(me);
    expect(foesLeave(me, 60_000)).toEqual([]);
  });
});

describe('the ground of a match', () => {
  it('grows on every 20 ms tick while the map step has not moved, and stands still when the hero does not walk', () => {
    const m = { time: 5000, acc: 0 };
    bgRoad(m, true);
    let last = bgRoad(m, true);
    for (let k = 1; k <= 10; k++) {
      m.acc = k * 20; // match.time stays on its step
      const r = bgRoad(m, true);
      expect(r).toBeGreaterThan(last);
      last = r;
    }
    m.acc = 300;
    expect(bgRoad(m, false)).toBe(last);
  });
});

describe('the spells’ effects after a fight in a match', () => {
  it.each([['bg:1', 'Alterac Valley'], ['bg:2', 'Arathi Basin'], ['bg:3', 'Warsong Gulch']])('are all gone once the fight is, whatever frame ended them (%s, %s)', (bg) => {
    const g = inMatch(bg);
    const c = new Choreo();
    const fx = new FxDirector();
    let live = false;
    let lone: ReturnType<typeof bgFightIn>['party'] = [];
    let ended = 0;
    for (let i = 0; i < 6000 && g.match && ended < 3; i++) {
      g.advance(100);
      const h = bgHero(g);
      if (h?.scene && h.fight) {
        const { fin, party } = bgFightIn(g, h.fight, h.scene, c);
        fx.step(c.step({ ...fin, height: () => 28 }), party, 100);
        lone = party.slice(0, 1);
        if (fx.size) live = true;
        continue;
      }
      if (!live) continue;
      // The fight is over: the scene draws its frames with none and the lone hero's party, as `drawBg` does; six seconds later nothing is left.
      for (let k = 0; k < 60; k++) fx.step(null, lone, 100);
      expect(fx.size, `the effects left ${i} ticks in`).toBe(0);
      live = false;
      ended++;
    }
    expect(ended).toBeGreaterThan(0);
  }, 300_000);
});
