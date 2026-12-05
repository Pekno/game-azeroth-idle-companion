import { test, expect } from '@playwright/test';
import { watchErrors, boot, heroSave, inZone, setSpeed } from './playthrough/fixture.ts';
import { playerName } from '../../src/sim/names.ts';
import { CONTENT } from '../unit/helpers/content.ts';
const PFX = process.env.MOCK_PFX ?? 'before';
const mem = (i: number) => ({ name: playerName(CONTENT, i, 'alliance'), cls: 'Guerrier', role: 'tank', race: 'humain', gender: 'm', level: 30, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
test('mock 244', async ({ page }) => {
  test.setTimeout(120_000);
  watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Commandeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 30, zone: 'zone:12', spells: null, gold: 5000,
    guild: { founded: true, name: 'Les Lames du Kraken', tier: 1, places: 1, renown: 240, members: [mem(1), mem(2), mem(3)], contacts: [], applicants: [] } }) });
  await inZone(page);
  await setSpeed(page, 0);
  await page.keyboard.press('o');
  const guild = page.locator('#wGuild');
  await expect(guild).toBeVisible();
  await page.mouse.move(5, 5);
  for (const [w, l] of [[1280, '1152'], [1680, '1512']] as const) {
    await page.setViewportSize({ width: w, height: 720 });
    await page.waitForTimeout(400);
    await guild.screenshot({ path: `.pipeline/spike/shots/${PFX}-${l}.png` });
  }
});
