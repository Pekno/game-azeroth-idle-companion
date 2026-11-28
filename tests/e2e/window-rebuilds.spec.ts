import { expect, test, type Page } from '@playwright/test';

/*
 * A window is rebuilt only when what it shows changed (ui/windows.ts `renderWin`): with a window open and the game running at
 * ×4, the window's box is not replaced while nothing of its own moves (a kill, a loot or a quest step elsewhere sets change
 * flags the window does not show). A rebuild replaces the element under the pointer and a click in between is lost (#48, #94).
 * Any page error fails.
 */

const WINDOWS: [id: string, key: string][] = [
  ['wChar', 'c'],
  ['wSpell', 'p'],
  ['wTalent', 'n'],
  ['wGuild', 'o'],
  ['wAdv', 'a'],
  ['wAch', 'y'],
  ['wHelp', 'h'],
];

async function enter(page: Page): Promise<void> {
  const save = { v: 4, name: 'Testeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 20, xp: 0, zone: 'zone:12', settings: { autoTravel: true }, savedAt: Date.now() };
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
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
}

test('an open window is not replaced while nothing it shows changes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  for (const [id] of WINDOWS) {
    // Opened through the game's own toggle (the keys differ by layout), then watched for 8 s of play at ×8.
    const replaced = await page.evaluate(async (w) => {
      const ga = (window as any).__ga;
      ga.toggleWin(w);
      const el = document.getElementById(w)!;
      let n = 0;
      const mo = new MutationObserver((recs) => {
        for (const r of recs) if (r.removedNodes.length > 0) n++;
      });
      mo.observe(el, { childList: true });
      await new Promise((r) => setTimeout(r, 8000));
      mo.disconnect();
      ga.toggleWin(w);
      return n;
    }, id);
    // A quest step or a gear change may legitimately redraw once or twice; a rebuild on every flag would be dozens.
    expect(replaced, `${id} replaced ${replaced} times in 8 s`).toBeLessThanOrEqual(2);
  }
  expect(errors).toEqual([]);
});
