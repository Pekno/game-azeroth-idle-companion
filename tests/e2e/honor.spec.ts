import { test, expect, type Page } from '@playwright/test';
import { watchErrors, boot, heroSave, inZone, setSpeed, SHOTS } from './playthrough/fixture.ts';
import { CONFIG } from '../../src/sim/config.ts';

/*
 * The « Honneur » tab of the character window and the rank's title: a hero with his honor set through window.__ga (rank 4 mid-week, then
 * no rank at 9 kills, then rank 10), the rows' texts, no cell sticking out of its panel, the window's box the same on the three tabs
 * (the frame's own painted ones, the third the reputations), the rank's
 * badge beside its name (none without a rank), a later `week` command's settle
 * line in the chat and « Semaine dernière », and the title on the hero's plate. Screenshots at 1152 and 1512 wide.
 */

const R = CONFIG.honor.ranks;
const name = (n: number): string => R[n - 1]!.alliance;

/** Puts the honor on the hero (the week id the boot already settled on is kept) and redraws the window. */
const setHonor = (page: Page, h: { kills: number; points: number; rp: number; best?: number; last?: unknown }) =>
  page.evaluate((v) => {
    const g = (window as any).__ga.game;
    Object.assign(g.player.honor, { best: 0, last: null }, v);
    g.touch('honor', 'save', 'hud');
  }, h);

/** The tabs as charFrame's picture draws them, in its own 351 × 465 pixels: left, top, right, bottom. */
const PAINTED = [[18, 434, 126, 461], [129, 437, 237, 461], [239, 437, 347, 461]] as const;

/** The tab buttons sticking out of their painted rectangle (the frame's picture as drawn on screen; a pixel of rounding). */
const tabsOut = (page: Page) =>
  page.evaluate((painted) => {
    const f = document.querySelector<HTMLElement>('#wChar img.ufr')!.getBoundingClientRect();
    const k = f.width / 351;
    const tabs = [...document.querySelectorAll<HTMLElement>('#wChar .ptab')];
    const out = tabs.filter((e, i) => {
      const r = e.getBoundingClientRect();
      const [l, t, rt, b] = painted[i]!;
      return r.left < f.left + l * k - 1 || r.top < f.top + t * k - 1 || r.right > f.left + rt * k + 1 || r.bottom > f.top + b * k + 1;
    });
    return [tabs.length, out.map((e) => e.textContent)];
  }, PAINTED);

/** The panel's cells against its own box: none sticks out of it. */
const cellsFit = (page: Page) =>
  page.evaluate(() => {
    const p = document.querySelector<HTMLElement>('#wChar .chonor')!.getBoundingClientRect();
    const bad: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('#wChar .chonor .cs, #wChar .chonor .hrank, #wChar .chonor .hbar, #wChar .chonor .hreset')) {
      const r = e.getBoundingClientRect();
      if (r.left < p.left - 1 || r.right > p.right + 1 || r.top < p.top - 1 || r.bottom > p.bottom + 1) bad.push(`${e.className} ${Math.round(r.left - p.left)},${Math.round(r.top - p.top)},${Math.round(r.right - p.left)},${Math.round(r.bottom - p.top)}`);
      if (e.scrollWidth > e.clientWidth + 1) bad.push(`${e.className} overflows its width`);
    }
    return bad;
  });

const box = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector<HTMLElement>('#wChar')!.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  });

for (const width of [1152, 1512]) {
  test(`the character window’s « Honneur » tab at ${width} wide: the ranks, the week, the settle, the title on the plate`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: width === 1152 ? 1280 : 1680, height: 720 });
    const errors = watchErrors(page);
    await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Pekno', race: 'humain', gender: 'm', cls: 'Guerrier', level: 20, zone: 'zone:12' }) });
    await inZone(page);
    await setSpeed(page, 0);
    // The boot's `week` took the game's own week id: the settle below goes to a later one.
    const week = await page.evaluate(() => (window as any).__ga.game.player.honor.week);
    expect(week).toMatch(/^\d{4}-W\d{2}$/);

    // Rank 4, mid-week.
    await setHonor(page, { kills: 20, points: 5000, rp: R[3]!.min + 500, best: 4 });
    await page.keyboard.press('c');
    const win = page.locator('#wChar');
    await expect(win.locator('.csprite')).toBeVisible();
    const dollBox = await box(page);
    await expect(win.locator('.ptabs [data-ctab="honor"]')).toBeVisible();
    expect(await tabsOut(page)).toEqual([3, []]);
    await win.locator('[data-ctab="honor"]').click();
    const panel = win.locator('.chonor');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.hname')).toContainText(`${name(4)} (Grade 4)`);
    await expect(panel).toContainText(`Prochain grade : ${name(5)}`);
    await expect(panel).toContainText('Cette semaine');
    await expect(panel).toContainText('Classement estimé');
    await expect(panel).toContainText('Remise à zéro : lundi');
    await expect(win.locator('.csprite')).toHaveCount(0);
    expect(await cellsFit(page)).toEqual([]);
    expect(await box(page)).toEqual(dollBox);
    // The rank's badge, the client's own, beside its name.
    await expect(panel.locator('.hbadge img')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/40-honor-rank4-${width}.png` });

    // No rank, 9 kills.
    await setHonor(page, { kills: 9, points: 800, rp: 0 });
    await expect(panel.locator('.hname')).toHaveText('Aucun grade');
    await expect(panel).toContainText('9/15');
    await expect(panel).toContainText('15 victoires requises');
    await expect(panel.locator('.hbadge')).toHaveCount(0);
    expect(await cellsFit(page)).toEqual([]);
    expect(await box(page)).toEqual(dollBox);
    await page.screenshot({ path: `${SHOTS}/41-honor-norank-${width}.png` });

    // A later week settles: the chat says it, « Semaine dernière » shows it.
    const lines = await page.evaluate(() => {
      const g = (window as any).__ga.game;
      g.dispatch({ type: 'week', weekId: '9999-W01' });
      return g.player.honor.last;
    });
    expect(lines?.kills).toBe(9);
    await expect(page.locator('#chat')).toContainText('Pas assez de victoires honorables (9/15) : aucun classement.');
    await expect(panel).toContainText('Semaine dernière');
    await expect(panel.locator('.hsec').nth(1)).toContainText('—');

    // Rank 10, the longest titles.
    await setHonor(page, { kills: 40, points: 90000, rp: R[9]!.min + 1000, best: 10 });
    await expect(panel.locator('.hname')).toContainText(`${name(10)} (Grade 10)`);
    expect(await cellsFit(page)).toEqual([]);
    expect(await box(page)).toEqual(dollBox);
    await page.screenshot({ path: `${SHOTS}/42-honor-rank10-${width}.png` });

    // The third painted tab: the reputations in the same place, nothing added to the window. Several factions, one tabard worn.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const ids = ['faction:72', 'faction:47', 'faction:69', 'faction:930', 'faction:529'].filter((id) => g.content.reputations[id]);
      ids.forEach((id, i) => (g.player.reputations[id] = 1500 + i * 4000));
      g.player.tabards.push(ids[0]);
      g.player.tabard = ids[0];
      g.touch('honor', 'save', 'hud');
    });
    await win.locator('[data-ctab="reputation"]').click();
    await expect(win.locator('.ptabs [data-ctab="reputation"]')).toHaveAttribute('aria-selected', 'true');
    await expect(win.locator('.crepp .creps')).toContainText('Réputations');
    await expect(win.locator('.csidep .creps')).toHaveCount(0);
    await expect(win.locator('.chonor')).toHaveCount(0);
    expect(await win.locator('.crepp .crep').count()).toBeGreaterThanOrEqual(3);
    await expect(win.locator('.crepp [data-act="wearTabard"]')).toHaveText('Ranger');
    // The open tab is lit; the first, painted as open whatever is picked, has its label dimmed.
    await expect(win.locator('.ptab[data-ctab="doll"]')).toHaveCSS('color', 'rgb(138, 122, 74)');
    await expect(win.locator('.ptab.on')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(win.locator('.ptab.on')).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.14)');
    expect(await tabsOut(page)).toEqual([3, []]);
    await expect(win.locator('.ptab')).toHaveText(['Personnage', 'Honneur', 'Réputation']);
    expect(await box(page)).toEqual(dollBox);
    await page.screenshot({ path: `${SHOTS}/44-char-reputation-${width}.png` });

    // The doll again, the title in the frame's own title.
    await win.locator('[data-ctab="doll"]').click();
    await expect(win.locator('.csprite')).toBeVisible();
    expect(await box(page)).toEqual(dollBox);
    await expect(win).toContainText(`${name(10)} Pekno`);
    await page.keyboard.press('c');

    // On the road, the hero's plate reads the title.
    await setSpeed(page, 2);
    await expect(page.locator('#plates')).toContainText(`${name(10)} Pekno`, { timeout: 60_000 });
    await page.screenshot({ path: `${SHOTS}/43-honor-plate-${width}.png` });
    expect(errors).toEqual([]);
  });
}
