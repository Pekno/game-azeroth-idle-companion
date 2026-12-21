import { test, expect, type Page } from '@playwright/test';
import { watchErrors, boot, hearthTo, inZone, setSpeed, onStage, SHOTS } from './playthrough/fixture.ts';
import { CONFIG } from '../../src/sim/config.ts';

/*
 * The PvP quartermaster's tab (« Intendant », #243): a level-60 Knight (rank 6) with seven Arathi Basin Marks and gold opens the Town on it,
 * both sections at 1152 and 1512 wide, one rank piece bought, the Marks handed in with « Tout »; a second hero with no rank and no Mark sees
 * the empty state. (The Arathi Highlands' emissary is in emissaries.spec.ts.) Screenshots in test-results/screens/.
 */

test.use({ actionTimeout: 30_000 });
const AB_MARK = 'item:20559';
const KNIGHT_RP = CONFIG.honor.ranks[5]!.min;

const save = (over: Record<string, unknown> = {}) => ({
  v: 4, name: 'Intendante', race: 'humain', gender: 'f', cls: 'Guerrier', level: 60, xp: 0.2, zone: 'zone:28', savedAt: Date.now(), gold: 5_000_000,
  honor: { week: '', kills: 0, points: 0, rp: KNIGHT_RP, best: 0, last: null }, ...over,
});

/** The Marks go in the bag from the page (the world's own item), the hearthstone takes the hero to Stormwind's Town and the window opens. */
async function toTown(page: Page, marks: number): Promise<void> {
  await inZone(page);
  await page.evaluate(([id, n]) => {
    const g = (window as any).__ga.game;
    if (n) g.player.bag.push({ ...g.content.items[id], count: n });
  }, [AB_MARK, marks] as const);
  await setSpeed(page, 8);
  // Only the capitals have a PvP quartermaster (issue #502): the Alliance's is Stormwind's.
  await hearthTo(page, 'Stormwind City');
  await expect(page.locator('#wTown')).toBeVisible({ timeout: 120_000 });
  await setSpeed(page, 1);
}

/** A shot at both widths, back at 1152 after; the tabs of the merchant frame stay inside it. */
async function shots(page: Page, name: string): Promise<void> {
  for (const [w, label] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const win = document.querySelector('#wTown')!.getBoundingClientRect();
      const btns = [...document.querySelectorAll<HTMLElement>('#wTown .ftabs .ftab')];
      const tabs = btns.map((t) => t.getBoundingClientRect());
      // Each label's own box (the art's caps of two tabs may overlap, their words never): whole inside its own tab, and clear of every other label.
      const words = btns.map((t) => { const r = document.createRange(); r.selectNodeContents(t.firstChild!); return r.getBoundingClientRect(); });
      const touching = words.flatMap((a, i) => words.slice(i + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length;
      const outside = words.filter((a, i) => a.left < tabs[i].left || a.right > tabs[i].right).length;
      return { n: tabs.length, rows: new Set(tabs.map((t) => Math.round(t.top))).size, touching, outside, left: Math.min(...tabs.map((t) => t.left)) - win.left, right: win.right - Math.max(...tabs.map((t) => t.right)) };
    });
    expect(m.n).toBe(10);
    // Ten tabs go on two rows, every label whole and clear of the next (#521).
    expect(m.rows).toBe(2);
    expect(m).toMatchObject({ touching: 0, outside: 0 });
    expect(m.left).toBeGreaterThanOrEqual(-1);
    expect(m.right).toBeGreaterThanOrEqual(-1);
    await page.mouse.move(5, 5);
    await page.screenshot({ path: `${SHOTS}/45-${name}-${label}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);
}

test('the quartermaster: both sections for a Knight with Marks, a purchase, the Marks handed in with « Tout »', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': save() });
  await toTown(page, 7);
  const shop = page.locator('#wTown');
  const tab = shop.locator('.ftabs .ftab[data-tab="quartermaster"]');
  await expect(tab).toContainText('Intendant');
  await tab.click();
  await expect(tab).toHaveClass(/\bon\b/);
  const panel = shop.locator('.qscroll.tbody .mpanel');
  expect(await panel.locator('.tsec').allTextContents()).toEqual(['Équipement de grade', 'Marques d’honneur']);
  await expect(panel).toContainText('Ton grade : ');
  // A piece above the rank is greyed and says why on the row; one at the rank is buyable.
  await expect(panel.locator('.rrow .rwhy', { hasText: /^Grade \d+ requis/ }).first()).toBeVisible();
  const open = panel.locator('[data-act="buyRank"]:not([disabled])').first();
  await expect(open).toBeVisible();
  await onStage(page);
  // The quartermaster stands in the street (no building of his own, beside the emissary's tent): his plate shows while his tab is open.
  await expect(page.locator('#plates .plate b', { hasText: 'Intendante' }).or(page.locator('#plates .plate b', { hasText: 'Intendant' })).first()).toBeVisible();
  await shots(page, 'quartermaster');
  const item = (await open.getAttribute('data-item'))!;
  const gold = await page.evaluate(() => (window as any).__ga.game.player.gold);
  await open.click();
  await expect(page.locator('#chat')).toContainText('à l’intendant');
  const owned = await page.evaluate((id) => ((g) => [...g.player.bag, ...Object.values(g.player.equipment)].some((i: any) => i?.id === id))((window as any).__ga.game), item);
  expect(owned).toBe(true);
  expect(await page.evaluate(() => (window as any).__ga.game.player.gold)).toBeLessThan(gold);
  // « Tout » hands the Marks in: the bag empties of them and the reputation rises.
  const before = await page.evaluate(() => (window as any).__ga.game.player.reputations['faction:509'] ?? 0);
  const all = panel.locator('[data-act="markTurnIn"][data-n="all"]:not([disabled])').first();
  await all.scrollIntoViewIfNeeded();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/45-quartermaster-marks.png` });
  await all.click();
  await expect(page.locator('#chat')).toContainText('Tu remets');
  const held = await page.evaluate((id) => ((g) => g.player.bag.filter((i: any) => i.id === id).reduce((n: number, i: any) => n + (i.count ?? 1), 0))((window as any).__ga.game), AB_MARK);
  expect(held).toBeLessThan(7);
  expect(await page.evaluate(() => (window as any).__ga.game.player.reputations['faction:509'] ?? 0)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('the quartermaster says something to a hero with no rank and no Mark', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': save({ honor: { week: '', kills: 0, points: 0, rp: 0, best: 0, last: null } }) });
  await toTown(page, 0);
  const shop = page.locator('#wTown');
  await shop.locator('.ftabs .ftab[data-tab="quartermaster"]').click();
  const panel = shop.locator('.qscroll.tbody .mpanel');
  await expect(panel).toContainText('Aucun grade');
  await expect(panel.locator('.rrow .rwhy', { hasText: /^Il te manque/ }).first()).toBeVisible();
  expect(await panel.locator('[data-act="buyRank"]:not([disabled])').count()).toBe(0);
  await onStage(page);
  await shots(page, 'quartermaster-empty');
  expect(errors).toEqual([]);
});
