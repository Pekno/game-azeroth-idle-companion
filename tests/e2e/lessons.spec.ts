import { expect, test } from '@playwright/test';
import { TIP_IDS } from '../../src/save/sanitize/tips.ts';
import { STAGING } from './lessons/index.ts';
import { boot, inZone, watchErrors, SHOTS } from './playthrough/fixture.ts';

/*
 * The lessons (ui/lessons/, ui/tour.ts): each one is put on screen (tests/e2e/lessons/<theme>.ts), played as Aide replays it
 * and read step by step at the owner's two screen widths. A step must light what it names (a selector that matches nothing is
 * a broken lesson, and so is a control behind a window), show its hand on a control that is there, and keep its bubble on the
 * screen and off what it lights.
 * The screenshots (lesson-<id>-<step>-<width>) land in test-results/screens/. Any page error fails a test.
 * One lesson: `npx playwright test tests/e2e/lessons.spec.ts -g "« wGuild »"`.
 */

/** The two widths of the owner's screens: the window 1280 × 720 (a 1152 × 648 screen) and 1680 × 720 (1512 × 648). */
const WIDTHS = [
  [1280, '1152'],
  [1680, '1512'],
] as const;

interface Box { x: number; y: number; r: number; b: number }

// Each lesson boots its own game and shares nothing: the file's tests run side by side (they are a third of the suite's time in a row).
test.describe.configure({ mode: 'parallel' });

for (const id of TIP_IDS) {
  for (const [width, label] of WIDTHS) {
    test(`the lesson « ${id} » at ${label}`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width, height: 720 });
      const staging = STAGING[id];
      await boot(page, { 'groupe-aleatoire-v4': staging.save() }, '?seed=42');
      await inZone(page);
      await staging.stage?.(page);
      const before = await page.evaluate(() => ({ win: (window as any).__ga.UI.win as string | null, bag: (window as any).__ga.UI.bag as boolean }));
      expect(await page.evaluate((lesson) => (window as any).__ga.lesson(lesson), id), 'the lesson has nothing to show on this staging').toBe(true);
      const veil = page.locator('#tourVeil');
      for (let step = 1; step <= 8; step++) {
        await expect(veil).toBeVisible();
        // The bubble's fade, the holes' glide and the hand's first move.
        await page.waitForTimeout(1500);
        const s = await page.evaluate(() => {
          const box = (e: Element): { x: number; y: number; r: number; b: number } => {
            const r = e.getBoundingClientRect();
            return { x: r.left, y: r.top, r: r.right, b: r.bottom };
          };
          const v = document.getElementById('tourVeil')!;
          const bubble = document.getElementById('tourBubble')!;
          return {
            want: v.dataset.want, got: v.dataset.got, hid: v.dataset.hid, miss: v.dataset.miss ?? '', side: bubble.dataset.side,
            text: bubble.querySelector('.tourtxt')!.textContent ?? '', next: bubble.querySelector('#tourNext')!.textContent ?? '',
            bubble: box(bubble), screen: box(document.getElementById('screen')!),
            rings: [...v.querySelectorAll<HTMLElement>('.tourring')].filter((r) => r.style.opacity === '1').map(box),
          };
        });
        await page.screenshot({ path: `${SHOTS}/lesson-${id}-${step}-${label}.png` });
        const at = `step ${step} « ${s.text.slice(0, 50)} »`;
        expect(s.text.length, at).toBeGreaterThan(20);
        expect(s.got, `${at}: a control it lights is not on screen`).toBe(s.want);
        expect(s.hid, `${at}: a control it lights is behind a window`).toBe('0');
        expect(s.miss, `${at}: a control its hand points at is not on screen`).toBe('');
        const inside = (a: Box, o: Box): boolean => a.x >= o.x - 1 && a.y >= o.y - 1 && a.r <= o.r + 1 && a.b <= o.b + 1;
        expect(inside(s.bubble, s.screen), `${at}: the bubble leaves the screen`).toBe(true);
        const over = (a: Box, o: Box): boolean => a.x < o.r && o.x < a.r && a.y < o.b && o.y < a.b;
        // Inside a window that fills the screen's height (`in`) the bubble sits in a corner of it, away from the gesture.
        if (s.side !== 'in') for (const ring of s.rings) expect(over(s.bubble, ring), `${at}: the bubble covers what it lights`).toBe(false);
        await page.keyboard.press('ArrowRight');
        if (s.next === 'Compris') break;
        // The hand may click its way to the next step first (a window it opens): the step is there once the bubble says something else.
        await page.waitForFunction((was) => document.querySelector('#tourBubble .tourtxt')?.textContent !== was, s.text, { timeout: 10_000 });
      }
      await expect(veil).toHaveCount(0, { timeout: 10_000 });
      // What the lesson opened is closed again; what the player had open stays.
      expect(await page.evaluate(() => ({ win: (window as any).__ga.UI.win as string | null, bag: (window as any).__ga.UI.bag as boolean }))).toEqual(before);
      expect(errors).toEqual([]);
    });
  }
}
