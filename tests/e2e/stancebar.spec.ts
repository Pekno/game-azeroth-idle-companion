import { expect, test, type Page } from '@playwright/test';

/*
 * The stance bar over the action bar (ui/stancebar.ts): Classic's four classes with a posture have it (the warrior, the druid, the
 * paladin, the rogue), the others not. Screenshots of each land in test-results/screens/; a click on a stance really starts the
 * cast (the button casts, the hero's posture changes after it). The druid's test also reads the bar at both ends of the screen's width
 * (`31-bar-stance-<w>.png`), the warrior's that the spellbook has no Poisons tab, the mage's (in polymorph.spec.ts) that it has no stance bar.
 * Any page error fails the test.
 */

import { barFits } from './bar-fits.ts';

const SHOTS = 'test-results/screens';

const CASES = [
  { cls: 'Guerrier', level: 30, buttons: 4, shot: '24-stancebar-warrior' },
  { cls: 'Druide', level: 20, buttons: 5, shot: '24-stancebar-druid' },
  { cls: 'Voleur', level: 12, buttons: 3, shot: '24-stancebar-rogue' },
  { cls: 'Paladin', level: 30, buttons: 4, shot: '24-stancebar-paladin' },
] as const;

async function enter(page: Page, cls: string, level: number): Promise<void> {
  // Auto-travel off: the hero is over Elwynn's level and would leave it, a trip that starts with the walk to the flight master and opens no Town (#470).
  const save = { v: 4, name: 'Testeur', race: cls === 'Druide' ? 'tauren' : 'humain', gender: 'm', cls, level, xp: 0, zone: 'zone:12', settings: { autoTravel: false }, savedAt: Date.now() };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
}

for (const c of CASES) {
  test(`the ${c.cls}'s stance bar sits over the action bar's left end`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await enter(page, c.cls, c.level);
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    await expect(page.locator('#stancebar')).toBeVisible();
    await expect(page.locator('#stancebar .stb')).toHaveCount(c.buttons);
    // Over the action bar, not over the chat: the chat stops above the bar.
    const bar = (await page.locator('#stancebar').boundingBox())!;
    const abar = (await page.locator('#abar').boundingBox())!;
    const chat = (await page.locator('#chatbox').boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(abar.y);
    expect(chat.y + chat.height).toBeLessThanOrEqual(bar.y + 1);
    await page.screenshot({ path: `${SHOTS}/${c.shot}.png` });
    await page.screenshot({ path: `${SHOTS}/${c.shot}-close.png`, clip: { x: Math.max(0, bar.x - 20), y: Math.max(0, bar.y - 60), width: 520, height: Math.min(bar.height + 150, page.viewportSize()!.height - Math.max(0, bar.y - 60)) } });
    if (c.cls === 'Guerrier') {
      // A warrior has no Poisons tab (the rogue's, in poisons.spec.ts).
      await page.evaluate(() => (window as any).__ga.toggleWin('wSpell'));
      await expect(page.locator('#wSpell')).toBeVisible();
      await expect(page.locator('#wSpell').getByRole('tab', { name: 'Poisons' })).toHaveCount(0);
    }
    if (c.cls === 'Druide') {
      // The stance bar over the action bar's left end, a cast bar over its middle: both above the bar, none over the micro menu, at both ends of the screen's width.
      for (const { w, tag } of [{ w: 1280, tag: '1280' }, { w: 1680, tag: '1680' }]) {
        await page.setViewportSize({ width: w, height: 720 });
        await expect(page.locator('#stancebar')).toBeVisible();
        await expect.poll(async () => {
          const [st, ab, micro] = await Promise.all(['#stancebar', '#abar', '#micro'].map(async (q) => (await page.locator(q).boundingBox())!));
          return st.y + st.height <= ab.y && st.x + st.width <= micro.x;
        }, { timeout: 5000, intervals: [50] }).toBe(true);
        await expect.poll(() => barFits(page).then(() => true, () => false), { timeout: 5000, intervals: [100] }).toBe(true);
        await barFits(page);
        await page.mouse.move(5, 5);
        await page.screenshot({ path: `${SHOTS}/31-bar-stance-${tag}.png` });
      }
    }
    expect(errors).toEqual([]);
  });
}

test('a click on a stance casts it for real, and the posture changes after it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page, 'Druide', 20);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  const posture = () => page.evaluate(() => (window as any).__ga.game.zone.posture as string | null);
  // Wait for the sim to be between fights (frozen at speed 0, the pick queues its cast).
  await page.evaluate(() => (window as any).__ga.setSpeed(4));
  await expect.poll(() => page.evaluate(() => ['wait', 'travel', 'rest'].includes((window as any).__ga.game.zone.phase)), { timeout: 120_000, intervals: [50] }).toBe(true);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  const before = await posture();
  const target = before === 'Cat Form' ? 'Bear Form' : 'Cat Form';
  await page.evaluate(() => {
    const w = window as any;
    w.__stSeen = { cast: false, wait: false };
    new MutationObserver(() => {
      const bar = document.getElementById('stancebar')!;
      if (bar.querySelector('.stb.cast')) w.__stSeen.cast = true;
      if (bar.querySelector('.stb.wait')) w.__stSeen.wait = true;
    }).observe(document.getElementById('stancebar')!, { subtree: true, childList: true, attributes: true });
  });
  await page.locator(`#stancebar .stb[data-val="${target}"]`).click();
  // The pick is journaled at once; the cast waits for the walk.
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.posture)).toBe(target);
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await expect.poll(posture, { timeout: 60_000, intervals: [50] }).toBe(target);
  const seen = await page.evaluate(() => (window as any).__stSeen);
  expect(seen.cast || seen.wait).toBe(true);
  await expect(page.locator(`#stancebar .stb[data-val="${target}"]`)).toHaveClass(/\bon\b/);
  await page.screenshot({ path: `${SHOTS}/24-stancebar-click.png` });
  expect(errors).toEqual([]);
});
