import { test, expect } from '@playwright/test';
import { watchErrors, boot, inZone, setSpeed, SHOTS, screenBoxes } from './playthrough/fixture.ts';
import { dollOf } from '../unit/helpers/gear.ts';
import { CONTENT } from '../unit/helpers/content.ts';

/*
 * The « Familier » window (issue #225): a level-12 orc hunter in Durotar (seven families to tame) opens it from the pet frame, sees the list and the pane
 * at 1152 and 1512 wide, tames the first creature through the channel (the cast bar names it, the chat says it) and the zone plays on.
 */

const hunterSave = () => ({ v: 4, name: 'Chasseur', race: 'orc', gender: 'm', cls: 'Chasseur', level: 12, xp: 0.2, zone: 'zone:14', settings: { autoTravel: false }, equipment: dollOf(CONTENT, 'Chasseur', 12, 'green'), savedAt: Date.now() });

const VIEWS = [{ w: 1152, vp: { width: 1280, height: 720 } }, { w: 1512, vp: { width: 1680, height: 720 } }];

test('a hunter tames a creature of the zone from the Familier window, and the zone plays on', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': hunterSave() });
  await inZone(page);
  await expect(page.locator('#petf')).toBeVisible();
  // Durotar offers families the wolf is not: the dot is on the pet frame.
  await expect(page.locator('#petf .pdot')).toHaveCount(1);
  for (const v of VIEWS) {
    await page.setViewportSize(v.vp);
    await page.locator('#petf').click();
    await expect(page.locator('#wPet')).toBeVisible();
    await expect(page.locator('#wPet .ftitle')).toHaveText('Familier');
    await expect(page.locator('#wPet .pfam').first()).toBeVisible();
    await expect(page.locator('#wPet .ppm')).toContainText('Vie');
    // Nothing runs out of the window or its list.
    const [win] = await screenBoxes(page, '#wPet:not([hidden])');
    expect(win[1] + win[3]).toBeLessThanOrEqual(v.w + 0.5);
    await page.screenshot({ path: `${SHOTS}/pet-window-${v.w}.png` });
    await page.keyboard.press('Escape');
    await expect(page.locator('#wPet')).toBeHidden();
    if (await page.locator('#gamemenu').isVisible()) await page.keyboard.press('Escape');
  }
  await page.locator('#petf').click();
  const first = page.locator('#wPet [data-psel]:not([data-psel="@active"])').first();
  await first.click();
  await expect(page.locator('#wPet .ppname')).toBeVisible();
  const name = (await page.locator('#wPet .ppname').textContent())!;
  // Between two fights: the button works once the group is not fighting.
  await setSpeed(page, 1);
  // The check and the freeze are one task, so the phase cannot turn to a fight in between (« come » refuses the tame as a fight does).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const t = setInterval(() => {
          const ga = (window as any).__ga;
          if (ga.game.zone.phase !== 'wait') return;
          ga.setSpeed(0);
          clearInterval(t);
          resolve();
        }, 0);
      }),
  );
  const btn = page.locator('#wPet .qpb[data-act="petTame"]');
  await btn.click();
  await expect(page.locator('#wPet .ppwhy')).toContainText('Apprivoisement en cours');
  await setSpeed(page, 8);
  await expect(page.locator('#chatbox')).toContainText(`Vous apprivoisez ${name}`, { timeout: 120_000 });
  expect(await page.evaluate(() => (window as any).__ga.game.player.hunterPet?.creature)).toBeTruthy();
  const from = await page.evaluate(() => (window as any).__ga.game.zone.outing);
  await page.waitForFunction((at) => (window as any).__ga.game.zone.outing > at, from, { polling: 50, timeout: 120_000 });
  expect(errors).toEqual([]);
});

test('the Écuries tab sells the stable slots and swaps the pet, and its body stays in its box', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': { ...hunterSave(), gold: 600_000 } });
  await inZone(page);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const mob = g.content.zones.find((z: any) => z.id === g.player.zone).mobs.map((m: any) => g.content.creatures[m.id.replace(/@.*$/, '')]).find((c: any) => c?.tame && c.rank !== 'rare' && c.rank !== 'rareElite');
    g.player.hunterPet = { creature: mob.id, level: 11, xp: 0 };
    g.touch('party', 'save');
    g.dispatch({ type: 'goTown', tab: 'stables' });
  });
  for (const v of VIEWS) {
    await page.setViewportSize(v.vp);
    const win = page.locator('#wTown');
    await expect(win).toBeVisible();
    await win.locator('.tab[data-tab="stables"], [data-tab="stables"]').first().click();
    await expect(win.locator('.tsec', { hasText: 'Familiers' })).toBeVisible();
    // The body keeps inside its box: no sideways overflow, the window inside the screen.
    const fit = await page.evaluate(() => { const b = document.querySelector<HTMLElement>('#wTown .qscroll.tbody')!; return b.scrollWidth - b.clientWidth; });
    expect(fit).toBeLessThanOrEqual(1);
    const [box] = await screenBoxes(page, '#wTown:not([hidden])');
    expect(box[1] + box[3]).toBeLessThanOrEqual(v.w + 0.5);
    await page.screenshot({ path: `${SHOTS}/pet-stable-${v.w}.png` });
  }
  const win = page.locator('#wTown');
  // 5 s, then 5 g, then nothing left to buy.
  await win.locator('[data-act="buyStableSlot"]').first().click();
  await expect(win.locator('[data-act="stablePet"]')).toHaveCount(1);
  await win.locator('[data-act="buyStableSlot"]').first().click();
  await expect(win.locator('[data-act="stablePet"]')).toHaveCount(2);
  await expect(win.locator('[data-act="buyStableSlot"]')).toHaveCount(0);
  await win.locator('[data-act="stablePet"]').first().click();
  const st = await page.evaluate(() => { const p = (window as any).__ga.game.player; return { active: p.hunterPet, held: p.stable.pets.length }; });
  expect(st.active).toBeNull();
  expect(st.held).toBe(1);
  expect(errors).toEqual([]);
});
