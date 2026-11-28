import { expect, type Page } from '@playwright/test';

/** The bar and what it must stay in: inside the page, centred on it, and the XP bar as wide as the three pieces under it. */
export async function barFits(page: Page): Promise<void> {
  const [bar, abar, micro, bags, xp, screen] = await Promise.all(['#bbar', '#abar', '#micro', '#bagbar', '#xpbar', '#screen'].map(async (s) => (await page.locator(s).boundingBox())!));
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(screen.x + screen.width + 0.5);
  expect(Math.abs(bar.x + bar.width / 2 - (screen.x + screen.width / 2))).toBeLessThan(1.5);
  // Side by side, in the client's order: the action bar, then the panel under the micro menu and the bag strip (the strip on the panel's right end, covered by it).
  expect(Math.abs(abar.x + abar.width - micro.x)).toBeLessThan(1);
  expect(Math.abs(micro.x + micro.width - (bags.x + bags.width))).toBeLessThan(1);
  expect(bags.x).toBeGreaterThan(micro.x);
  // The gryphons look inward from the bar's ends, in front of it: the chest against the bar's end, the head over it (27 px of the bar's 1,005).
  const caps = await page.locator('#bbar .endcap').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x, r: b.right, z: Number(getComputedStyle(e).zIndex), pe: getComputedStyle(e).pointerEvents }; }));
  expect(caps).toHaveLength(2);
  const [left, right] = caps;
  const over = (bar.width * 27) / 1005;
  expect(Math.abs(left.r - bar.x - over)).toBeLessThan(1);
  expect(Math.abs(bar.x + bar.width - right.x - over)).toBeLessThan(1);
  for (const c of caps) {
    expect(c.z).toBeGreaterThan(0);
    expect(c.pe).toBe('none');
  }
  // Nothing of the scene shows inside the bar's rectangle: the panel's picture covers the bag strip's whole width.
  const panel = (await page.locator('#micro > img.bpic').first().boundingBox())!;
  expect(panel.x).toBeLessThanOrEqual(micro.x + 1);
  expect(panel.x + panel.width).toBeGreaterThanOrEqual(bags.x + bags.width - 1);
  expect(Math.abs(xp.width - bar.width)).toBeLessThan(1.5);
  expect(xp.y + xp.height).toBeLessThanOrEqual(abar.y + 1);
}
