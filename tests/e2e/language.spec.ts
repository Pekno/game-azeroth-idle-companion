import { expect, test, type Page } from '@playwright/test';
import { boot, enterWorld, heroSave, setSpeed, SHOTS, watchErrors } from './playthrough/fixture.ts';

/* The game in English (issue #23): chosen on the character select, kept by the browser, given back from the Game Menu; the windows read in it hold no French left. */

/** The page's visible texts and labels with a letter or a mark only French has (the button that offers French aside). */
const frenchLeft = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const p = walk.currentNode.parentElement!;
      if (!/^(SCRIPT|STYLE)$/.test(p.tagName) && p.checkVisibility()) out.push(walk.currentNode.nodeValue!);
    }
    for (const a of ['title', 'aria-label', 'placeholder']) for (const e of document.querySelectorAll(`[${a}]`)) if (e.checkVisibility()) out.push(e.getAttribute(a)!);
    return out.filter((t) => /[éèêàùçîôœÉÈÀÇ«»]|[ \u00a0][:;?!](\s|$)/.test(t.replace('Français', '')));
  });

test('the game in English: the select’s button, the world’s own names, every window, and French again from the Game Menu', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  // (A name with no accent: what is left with one is French.)
  await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Zoltan', level: 14, zone: 'zone:12', race: 'humain' }) });
  await expect(page.locator('#loc')).toHaveText('Forêt d’Elwynn', { timeout: 60_000 });
  await page.reload();
  await expect(page.locator('#login .glang')).toHaveText('English');
  await page.locator('#login .glang').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await enterWorld(page);
  await expect(page.locator('#loc')).toHaveText('Elwynn Forest', { timeout: 60_000 });
  await setSpeed(page, 0);
  await page.screenshot({ path: `${SHOTS}/language-en.png` });
  expect(await frenchLeft(page)).toEqual([]);
  for (const id of ['wChar', 'wSpell', 'wTalent', 'wAch', 'wQuest', 'wGuild', 'wLfg', 'wMap', 'wHelp', 'wBag', 'wAdv']) {
    await page.evaluate((w) => (window as any).__ga.toggleWin(w), id);
    await expect(page.locator(`#${id}`)).toBeVisible();
    expect(await frenchLeft(page), id).toEqual([]);
    await page.evaluate((w) => (window as any).__ga.toggleWin(w), id);
  }
  await page.keyboard.press('Escape');
  await page.locator('#gamemenu').getByRole('button', { name: 'Français' }).click();
  await enterWorld(page);
  await expect(page.locator('#loc')).toHaveText('Forêt d’Elwynn', { timeout: 60_000 });
  expect(errors).toEqual([]);
});
