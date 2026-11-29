import { describe, expect, it } from 'vitest';
import { assertClient } from '../../src/assets/client.ts';
import type { Rect } from '../../src/assets/types.ts';
import { areasBox, PET_GAP, petTopPx, UNIT_BACKDROP_PAD } from '../../src/ui/unit-frame-layout.ts';
import { CLIENT } from './helpers/content.ts';

// FRAME_K (ui/kit.ts) is 3; kit imports the DOM helpers, so the literal stays here.
const K = 3;

describe('unit frame layout', () => {
  it('areasBox unions, pads and rounds', () => {
    const a: Rect = [1, 2, 10, 4];
    const b: Rect = [5, 3, 10.5, 8];
    expect(areasBox([a, b], K, 0)).toEqual({ left: 3, top: 6, width: 44, height: 27 });
    expect(areasBox([a, b], K, 4)).toEqual({ left: -1, top: 2, width: 52, height: 35 });
  });

  it('petTopPx puts the highest pet area PET_GAP under the backdrop', () => {
    const top = petTopPx(8, { top: 10, height: 40 }, [[0, 5, 1, 1], [0, 8, 1, 1]], K);
    expect(top + 5 * K).toBe(8 + 10 + 40 + PET_GAP);
  });

  it('works on the real frames', () => {
    const art = assertClient(CLIENT).art;
    const p = art.playerFrame.areas!;
    const q = art.petFrame.areas!;
    const box = areasBox([p.portrait, p.name, p.hp, p.mana], K, UNIT_BACKDROP_PAD);
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    const petAreas = [q.portrait, q.name, q.hp];
    const top = petTopPx(8, box, petAreas, K);
    const highest = top + Math.min(...petAreas.map((r) => r[1] * K));
    expect(highest).toBeGreaterThanOrEqual(8 + box.top + box.height);
  });
});
