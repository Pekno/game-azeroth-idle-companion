import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { FEET, STOP, strangerX, trackVisit } from '../../src/render/events.ts';
import { trackNodes } from '../../src/render/road-nodes.ts';
import { CAST_MS, FLASH_MS, goodbye, newMoves, resetMoves, SLOT_SPEED, stepMoves, WAVE_MS, type PartyMoves } from '../../src/render/party-moves.ts';
import { GZ } from '../../src/render/scene.ts';
import { MAX_DT, newWalk, stepWalk, type WalkView } from '../../src/render/walk.ts';
import { Game } from '../../src/sim/game.ts';

import type { Mate } from '../../src/sim/types.ts';

/*
 * The group's comings and goings in the zone scene (render/party-moves.ts): one who joins walks to their slot from where
 * the stranger stood, one who leaves casts their hearthstone where they stood, keeping their slot until they are gone.
 */

const MIN = 60_000;
const HOME = [193, 171, 150];
const slot = (k: number): readonly [number, number] => [HOME[k] ?? 128, GZ + 18];

const heroGame = (seed: number) => {
  const g = new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });
  g.settings.invitePolicy = 'all';
  return g;
};

/** The scene's order: a partner tank first, then the hero, then the others (render/zone-scene.ts partyOrder). */
const order = (g: Game): Mate[] => {
  const tank = (m: Mate) => Number(m.role === 'tank' && !m.me);
  return [...g.group].sort((a, b) => tank(b) - tank(a) || Number(!!b.me) - Number(!!a.me));
};

/** As the scene: the stranger from where they stand, else from an edge. */
const from = (g: Game, w: WalkView) => (m: Mate, k: number): readonly [number, number] => {
  const x = strangerX(g, w, m);
  return x !== null ? [x, FEET] : [m.temp ? 330 : -10, slot(k)[1]];
};

/** A frame per tick: the sim steps, then the view walks and the group's moves follow. */
function frame(g: Game, w: WalkView, mv: PartyMoves, ticks = 1): void {
  for (let i = 0; i < ticks; i++) g.step();
  stepWalk(w, g);
  // As the scene does: the nodes first (they clear the stop a visitor of an earlier step set), then the visitor.
  trackNodes(g, w);
  trackVisit(g, w);
  stepMoves(mv, g, w, order(g), slot, from(g, w));
}

const partner = (g: Game, name: string, extra: Partial<Mate> = {}): Mate => ({ ...g.group[0], me: undefined, temp: true, name, known: [], ...extra });

describe('the group’s comings and goings', () => {
  // (Seed 13: on a route its first stranger joins 3 minutes in and leaves at 7; seed 3's came after 68 minutes, 9 s of frames.)
  it('a stranger who joins walks from where they stood to their slot, and stays there', () => {
    const g = heroGame(13);
    const w = newWalk();
    const mv = newMoves();
    frame(g, w, mv);
    let names = g.group.map((m) => m.name);
    let joiner: Mate | undefined;
    for (let t = 0; t < 15 * MIN && !joiner; t += 20) {
      frame(g, w, mv);
      joiner = g.group.find((m) => !names.includes(m.name));
      names = g.group.map((m) => m.name);
    }
    expect(joiner, 'a stranger joined').toBeDefined();
    const s = mv.spots.get(joiner!.name)!;
    // Auto-accepted halfway through the meeting: from the stranger's spot (a frame's walk on already), toward the slot
    // on the left.
    const [tx, tf] = slot(s.k);
    expect(s.x).toBeCloseTo(STOP - SLOT_SPEED * 20);
    expect(s.feet).toBeLessThan(FEET);
    expect(s.feet).toBeGreaterThan(tf);
    expect(s.dir).toBe(-1);
    let last = s.x;
    let ms = 0;
    while (s.dir !== 0 && ms < 5000) {
      frame(g, w, mv);
      ms += 20;
      expect(s.x).toBeLessThanOrEqual(last);
      last = s.x;
    }
    expect(s.x).toBe(tx);
    expect(s.feet).toBe(tf);
    expect(ms).toBeLessThanOrEqual(Math.ceil((STOP - tx) / SLOT_SPEED / 20) * 20 + 20);
  });

  it('a partner who leaves casts their hearthstone where they stood, then is gone; a jump plays none of it', () => {
    const g = heroGame(13);
    const w = newWalk();
    const mv = newMoves();
    frame(g, w, mv);
    let names = g.group.map((m) => m.name);
    let gone: string | undefined;
    for (let t = 0; t < 15 * MIN && !gone; t += 20) {
      const was = new Map([...mv.spots].map(([n, s]) => [n, { x: s.x, feet: s.feet, k: s.k }]));
      frame(g, w, mv);
      gone = names.find((n) => !g.group.some((m) => m.name === n));
      names = g.group.map((m) => m.name);
      if (!gone) continue;
      const l = mv.leaving.find((x) => x.mate.name === gone)!;
      expect(l, 'their goodbye').toBeDefined();
      expect([l.x, l.feet, l.k]).toEqual([was.get(gone)!.x, was.get(gone)!.feet, was.get(gone)!.k]);
    }
    expect(gone, 'a partner left').toBeDefined();
    const l = mv.leaving.find((x) => x.mate.name === gone)!;
    const kinds = new Set<string>();
    for (let ms = 0; ms < WAVE_MS + CAST_MS + FLASH_MS + 100; ms += 20) {
      kinds.add(goodbye(l, g.time).kind);
      // Their slot stays theirs while they are there.
      if (mv.leaving.includes(l)) for (const s of mv.spots.values()) expect(s.k).not.toBe(l.k);
      frame(g, w, mv);
    }
    expect([...kinds]).toEqual(expect.arrayContaining(['cast', 'flash']));
    expect(mv.leaving).not.toContain(l);
  });

  it('one who lies keeps the spot they fell on, and walks back to their slot once raised', () => {
    const g = heroGame(1);
    const w = newWalk();
    const mv = newMoves();
    const me = g.group.find((m) => m.me)!;
    const bob = partner(g, 'Bob');
    const lies = (m: Mate) => m.hp <= 0;
    const step = () => {
      g.step();
      stepMoves(mv, g, w, [me, bob], slot, from(g, w), false, lies);
    };
    step();
    // Where the fight left him, out of his slot.
    const s = mv.spots.get('Bob')!;
    s.x = 300;
    bob.hp = 0;
    step();
    const fell = g.time;
    for (let i = 0; i < 100; i++) step();
    expect(s).toMatchObject({ x: 300, dir: 0, fell });
    bob.hp = 50;
    step();
    expect(s.x).toBeCloseTo(300 - SLOT_SPEED * 20);
    expect(s.fell).toBeUndefined();
  });

  it('a jump in game time or a trip off the road plays nothing: everyone stands in their slot', () => {
    const g = heroGame(1);
    const w = newWalk();
    const mv = newMoves();
    const me = g.group.find((m) => m.me)!;
    const bob = partner(g, 'Bob');
    stepMoves(mv, g, w, [me, bob], slot, from(g, w));
    // The first frame: no one walks in.
    expect(mv.spots.get('Bob')).toMatchObject({ x: HOME[1], dir: 0 });
    g.advance(MAX_DT + 100);
    stepMoves(mv, g, w, [me], slot, from(g, w));
    expect(mv.leaving).toHaveLength(0);
    g.step();
    stepMoves(mv, g, w, [me, bob], slot, from(g, w));
    expect(mv.spots.get('Bob')).toMatchObject({ x: 330 - SLOT_SPEED * 20, dir: -1 });
    resetMoves(mv);
    g.step();
    stepMoves(mv, g, w, [me], slot, from(g, w));
    expect(mv.leaving).toHaveLength(0);
  });

  it('one who leaves waves first while the group stands, a quitter doesn’t; flying off, those who stay wave', () => {
    const g = heroGame(1);
    const w = newWalk();
    // A frame later, without the sim (a flight can't be stepped without its destination).
    const leave = (m: Mate) => {
      const mv = newMoves();
      const me = g.group.find((x) => x.me)!;
      stepMoves(mv, g, w, [me, m], slot, from(g, w));
      g.time += 20;
      stepMoves(mv, g, w, [me], slot, from(g, w));
      return mv.leaving[0];
    };
    const l = leave(partner(g, 'Bob'));
    expect(l.wave).toBe(true);
    expect(goodbye(l, l.t0 + WAVE_MS - 20).kind).toBe('wave');
    expect(goodbye(l, l.t0 + WAVE_MS + 20).kind).toBe('cast');
    expect(goodbye(l, l.t0 + WAVE_MS + CAST_MS + FLASH_MS).kind).toBe('gone');
    const q = leave(partner(g, 'Rage', { known: ['quitter'] }));
    expect(q.wave).toBe(false);
    expect(goodbye(q, q.t0 + 20).kind).toBe('cast');
    g.zone.phase = 'travel';
    const s = leave(partner(g, 'Stay'));
    expect(s.stay).toBe(true);
    expect(goodbye(s, s.t0 + 60_000).kind).toBe('wave');
  });
});
