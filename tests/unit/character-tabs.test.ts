import { describe, expect, it, vi } from 'vitest';
import { paintedTabs } from '../../src/ui/character.ts';
import { FRAME_K } from '../../src/ui/kit.ts';

// The pictures are drawn on canvases the node run has none of: the tabs' layout is what is checked.
vi.mock('../../src/assets/index.ts', () => {
  const pic = (...a: unknown[]) => `pic:${String(a[0])}`;
  return new Proxy({}, { has: (_, k) => k !== 'then', get: (_, k) => (k === 'then' ? undefined : pic) });
});

/* The character frame's three painted tabs (ui/character.ts paintedTabs): a button over each, the inspect window's on them from the left. */

/** The tabs as charFrame's picture draws them, in its own pixels (FRAME_K to a frame unit): left, top, right, bottom. */
const PAINTED = [[18, 434, 126, 461], [129, 437, 237, 461], [239, 437, 347, 461]] as const;

const px = (style: string): number[] => ['left', 'top', 'width', 'height'].map((k) => Number(new RegExp(`(?:^|;)${k}:([\\d.]+)px`).exec(style)![1]));

/** Each button's box in the picture's pixels (its own offset added to the strip's), with its id and state. */
function buttons(html: string) {
  const [bx, by] = px(/class="ptabs"[^>]*style="([^"]*)"/.exec(html)![1]!) as [number, number];
  return [...html.matchAll(/<button class="ptab( on)?" data-(ctab|itab)="(\w+)" role="tab" aria-selected="(true|false)" style="([^"]*)">/g)].map((m) => {
    const [x, y, w, h] = px(m[5]!) as [number, number, number, number];
    const k = 3 / FRAME_K;
    return { id: m[3]!, attr: m[2]!, on: !!m[1], selected: m[4] === 'true', box: [(bx + x) * k, (by + y) * k, (bx + x + w) * k, (by + y + h) * k] };
  });
}

const CHAR = [['doll', 'Personnage'], ['honor', 'Honneur'], ['reputation', 'Réputation']] as const;

const inside = (box: number[], i: number) => {
  const [l, t, r, b] = PAINTED[i]!;
  expect(box[0]).toBeGreaterThanOrEqual(l - 0.01);
  expect(box[1]).toBeGreaterThanOrEqual(t - 0.01);
  expect(box[2]).toBeLessThanOrEqual(r + 0.01);
  expect(box[3]).toBeLessThanOrEqual(b + 0.01);
};

describe('the frame’s painted tabs', () => {
  it('puts each button inside its painted rectangle and marks the selected id alone', () => {
    for (const [on] of CHAR) {
      const got = buttons(paintedTabs('ctab', CHAR, on));
      expect(got.map((b) => b.id)).toEqual(['doll', 'honor', 'reputation']);
      expect(got.filter((b) => b.on).map((b) => b.id)).toEqual([on]);
      expect(got.filter((b) => b.selected).map((b) => b.id)).toEqual([on]);
      got.forEach((b, i) => inside(b.box, i));
    }
  });

  it('gives the inspect window’s tabs the painted ones from the left, « Profil » on the third', () => {
    const got = buttons(paintedTabs('itab', [['doll', 'Personnage'], ['talents', 'Talents'], ['profile', 'Profil']], 'talents'));
    expect(got.map((b) => [b.attr, b.id, b.on])).toEqual([['itab', 'doll', false], ['itab', 'talents', true], ['itab', 'profile', false]]);
    got.forEach((b, i) => inside(b.box, i));
  });
});
