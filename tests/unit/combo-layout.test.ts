import { describe, expect, it } from 'vitest';
import { pictureSize } from '../../src/assets/types.ts';
import { FIRST, GAP, LAST, comboSpots } from '../../src/ui/combo-layout.ts';
import { assertClient } from '../../src/assets/client.ts';
import { FRAME_K } from '../../src/ui/kit.ts';
import { CLIENT } from './helpers/content.ts';

describe('the combo points arc', () => {
  const [width, height] = pictureSize(assertClient(CLIENT).art.comboSocket);
  const ring = { cx: 300, cy: 200, r: 60 };
  const spots = comboSpots(ring, { width, height }, FRAME_K);

  it('puts five sockets at the texture rect size, 1:1', () => {
    expect(spots).toHaveLength(5);
    for (const s of spots) expect([s.w, s.h]).toEqual([12, 12]);
  });

  it('keeps every centre at the same distance from the ring', () => {
    const want = ring.r + GAP * FRAME_K + 6;
    for (const s of spots) expect(Math.abs(Math.hypot(s.x + 6 - ring.cx, s.y + 6 - ring.cy) - want)).toBeLessThanOrEqual(1);
  });

  it('runs from FIRST to LAST with increasing angles', () => {
    const angles = spots.map((s) => (Math.atan2(s.y + 6 - ring.cy, s.x + 6 - ring.cx) * 180) / Math.PI);
    for (let i = 1; i < 5; i++) expect(angles[i]).toBeGreaterThan(angles[i - 1]);
    expect(Math.abs(angles[0] - FIRST)).toBeLessThan(2);
    expect(Math.abs(angles[4] - LAST)).toBeLessThan(2);
  });
});
