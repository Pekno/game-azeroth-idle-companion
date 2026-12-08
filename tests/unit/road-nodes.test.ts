import { afterEach, describe, expect, it } from 'vitest';
// These tests pin the step with no spot (40 yards where the hero stands, the way home as the road walked out) and the road's geometry: they play in a world with no positions.
import { NO_POSITIONS as CONTENT, flatGame as game } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import type { NodeDef } from '../../src/content/types.ts';
import { CHEST_X } from '../../src/render/events.ts';
import { W } from '../../src/render/pixel.ts';
import { setViewWidth, STAGE_W } from '../../src/render/stage.ts';
import { nodeAlpha, nodeX, trackNodes } from '../../src/render/road-nodes.ts';
import { newWalk, ROAD_SPEED, stepWalk, type RoadNode, type WalkView } from '../../src/render/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { defaultSave } from '../../src/sim/player.ts';
import type { OutingNode } from '../../src/sim/zone.ts';


/*
 * The resource nodes on the road (render/road-nodes.ts): they come into view with the road, stand on their spot on the
 * ground, the group stops by the one it gathers, and walks past one nobody can.
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
const COPPER: NodeDef = CONTENT.zones.find((z) => z.id === ELWYNN)!.nodes.find((n) => n.id === 'node:1731@12')!;

const heroAt = (seed: number, over: Record<string, unknown> = {}): Game => {
  const g = game(seed, { zone: ELWYNN, level: 10, equipment: dollOf(CONTENT, defaultSave(CONTENT).cls, 10, 'blue'), ...over });
  g.settings.invitePolicy = 'none';
  g.zone.track = [{ kind: 'fight' }, { kind: 'node', node: COPPER }, { kind: 'fight' }, { kind: 'fight' }] as OutingNode[];
  g.zone.outing = 0;
  g.zone.task = null;
  return g;
};

/** A frame per tick: the sim steps (the loot taken), then the view walks and the nodes follow. */
function tick(g: Game, w: WalkView): void {
  autopilot(g, { loot: 'take' });
  g.step();
  stepWalk(w, g);
  trackNodes(g, w);
}

describe('a resource node on the road', () => {
  it('comes into view with the road, stays on its spot, and the group stops by it to gather it', () => {
    const g = heroAt(1, { professions: { mining: { skill: 1, max: 75 } } });
    // A second fight before the node: at the first frame its spot is on the road beyond the right edge's look-ahead
    // (the stop sits 44 px further right on the 384-px stage, so a node one short step away would already be in sight).
    g.zone.track = [{ kind: 'fight' }, { kind: 'fight' }, { kind: 'node', node: COPPER }, { kind: 'fight' }, { kind: 'fight' }] as OutingNode[];
    const w = newWalk();
    stepWalk(w, g);
    trackNodes(g, w);
    const node = g.zone.track[2];
    let n: RoadNode | undefined;
    let gx = NaN;
    let first = NaN;
    for (let t = 0; !node.done || g.zone.phase === 'loot'; t += CONFIG.tickMs) {
      expect(t).toBeLessThan(5 * MIN);
      tick(g, w);
      n ??= w.nodes.find((e) => e.step === node);
      if (!n) continue;
      // First looked for past the right edge, then in sight once the road brings it: never popped in.
      if (Number.isNaN(first)) first = nodeX(w, n.gx);
      if (n.seen) {
        if (Number.isNaN(gx)) gx = n.gx;
        expect(n.gx).toBe(gx);
      }
    }
    expect(first).toBeGreaterThan(W);
    expect(n!.fade).toBe(false);
    expect(n!.gathered).toBe(true);
    // Gathered by the stop, and vanishing on its spot.
    expect(w.vanish?.gx).toBe(gx);
    expect(Math.abs(nodeX(w, gx) - CHEST_X)).toBeLessThanOrEqual(2);
    expect(w.nodes).toHaveLength(0);
  });

  it('nobody to gather it: the group walks past without stopping, and leaves it on the road', () => {
    const g = heroAt(2);
    const w = newWalk();
    stepWalk(w, g);
    trackNodes(g, w);
    const node = g.zone.track[1];
    for (let t = 0; !node.done; t += CONFIG.tickMs) {
      expect(t).toBeLessThan(5 * MIN);
      tick(g, w);
      if (g.zone.outing === 1 && g.zone.phase === 'wait') expect(w.stop).toBeNull();
    }
    expect(w.behind.some((b) => b.what.kind === 'node')).toBe(true);
    expect(w.nodes).toHaveLength(0);
    // Walking on at its pace into the next fight: a pull.
    while (g.zone.phase !== 'come') tick(g, w);
    expect(w.v).toBeGreaterThan(ROAD_SPEED / 2);
    expect(w.pull).toBe(true);
  });

  describe('never in plain sight', () => {
    afterEach(() => setViewWidth(STAGE_W));
    for (const width of [384, 432, 504]) {
      it(`at ${width} px a node is whole on its first frame in sight`, () => {
        setViewWidth(width);
        const g = heroAt(3, { professions: { mining: { skill: 1, max: 75 } } });
        g.zone.track = [{ kind: 'fight' }, { kind: 'node', node: COPPER }, { kind: 'fight' }, { kind: 'node', node: COPPER }, { kind: 'fight' }, { kind: 'fight' }] as OutingNode[];
        const w = newWalk();
        const shown = new Set<RoadNode>();
        let frame = 0;
        for (let t = 0; t < 8 * MIN && !g.zone.track.every((s) => s.kind !== 'node' || s.done); t += CONFIG.tickMs, frame++) {
          tick(g, w);
          for (const n of w.nodes) {
            if (shown.has(n) || nodeX(w, n.gx) - 24 >= W) continue;
            shown.add(n);
            // A node already there on the session's first frame may fade in once.
            if (frame > 0) expect(nodeAlpha(n, g.time)).toBe(1);
          }
        }
        expect(shown.size).toBeGreaterThan(0);
      });
    }
  });
});
