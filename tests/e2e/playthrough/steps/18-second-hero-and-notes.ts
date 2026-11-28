import { expect } from '@playwright/test';
import { SHOTS, inZone, skipLogin, type Ctx, need } from '../fixture.ts';

export async function secondHeroAndNotes(ctx: Ctx): Promise<void> {
  const { page, create, selRows, errors } = need(ctx, 'create', 'selRows', 'errors');
  await page.locator('#csCreate').click();
  await expect(create).toBeVisible();
  await expect(page.locator('#cback')).toBeVisible();
  await page.locator('[data-race="humain"]').click();
  await page.locator('[data-cls="Guerrier"]').click();
  await page.locator('#cname').fill('Zéphyrin');
  await page.locator('#cgo').click();
  await expect(page.locator('#cerr')).toContainText('porte déjà ce nom');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/16-create-back.png` });
  await page.locator('#cback').click();
  await expect(page.locator('#charselect')).toBeVisible();
  await page.locator('#csCreate').click();
  await page.locator('[data-race="humain"]').click();
  await page.locator('[data-cls="Guerrier"]').click();
  await page.locator('#cname').fill('Sigurd');
  await page.locator('#cname').press('Enter');
  await inZone(page);
  await expect(page.locator('#uname')).toHaveText('Sigurd');
  // The other faction: its own guild and finder reputation (the first hero's side is the Horde's).
  const sides = await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('azeroth-idle-v5') ?? 'null');
    return { keys: Object.keys(r.sides).sort(), chars: r.chars.map((c: any) => c.name) };
  });
  expect(sides.keys).toEqual(['alliance', 'horde']);
  expect(sides.chars).toEqual(['Zéphyrin', 'Sigurd']);
  expect(await page.evaluate(() => (window as any).__ga.game.player.guild.members.length)).toBe(0);

  // Out again: two heroes listed, the one just left picked; the other one, not the last, enters with no catch-up even after
  // two hours away (only the hero who was in the world gets the time away).
  await page.keyboard.press('Escape');
  await page.locator('#gmLogout').click();
  await expect(page.locator('#charselect')).toBeVisible({ timeout: 90_000 });
  await expect(selRows).toHaveCount(2);
  await expect(page.locator('.csrow.on')).toContainText('Sigurd');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/16-charselect-two.png` });
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('azeroth-idle-v5')!);
    r.savedAt = Date.now() - 2 * 3_600_000;
    localStorage.setItem('azeroth-idle-v5', JSON.stringify(r));
  });
  await page.reload();
  await skipLogin(page);
  await expect(page.locator('.csrow.on .rabs')).toContainText('Absence : 2 h');
  await page.locator('.csrow', { hasText: 'Zéphyrin' }).click();
  await expect(page.locator('.csrow.on')).toContainText('Zéphyrin');
  await page.keyboard.press('Enter');
  await inZone(page);
  await expect(page.locator('#uname')).toHaveText('Zéphyrin');
  expect(await page.evaluate(() => (window as any).__ga.offline)).toBeNull();
  await expect(page.locator('#offsum')).toHaveCount(0);

  // Delete: the dialog asks for SUPPRIMER, the hero is gone from the list, the other one stays.
  await page.keyboard.press('Escape');
  await page.locator('#gmLogout').click();
  await expect(page.locator('#charselect')).toBeVisible({ timeout: 90_000 });
  await page.locator('.csrow', { hasText: 'Sigurd' }).click();
  await page.locator('#csDelete').click();
  await expect(page.locator('#csDelDialog')).toBeVisible();
  await expect(page.locator('#csDelGo')).toBeDisabled();
  await page.locator('#csDelInput').fill('supprim');
  await expect(page.locator('#csDelGo')).toBeDisabled();
  await page.locator('#csDelInput').fill('SUPPRIMER');
  await expect(page.locator('#csDelGo')).toBeEnabled();
  await page.screenshot({ path: `${SHOTS}/16-delete-dialog.png` });
  await page.locator('#csDelGo').click();
  await expect(page.locator('#csDelDialog')).toHaveCount(0);
  await expect(selRows).toHaveCount(1);
  await expect(selRows.first()).toContainText('Zéphyrin');
  // The Alliance's guild outlives its last hero (the side stays).
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('azeroth-idle-v5')!).sides).sort())).toEqual(['alliance', 'horde']);

  // The notes: entering the world marked this version's read, so none opened above. A roster that last read an older version
  // gets them over the select on the next load; Enter only closes them; then they are read for good. « Nouveautés » reopens them.
  const version = await page.evaluate(() => JSON.parse(localStorage.getItem('azeroth-idle-v5')!).notesSeen as string);
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('azeroth-idle-v5')!);
    r.notesSeen = '0.1.0';
    localStorage.setItem('azeroth-idle-v5', JSON.stringify(r));
  });
  await page.reload();
  await skipLogin(page);
  const notes = page.locator('#notesDialog');
  await expect(notes).toBeVisible();
  // The newest version with lines for players (the game's own may have none).
  await expect(notes.locator('.nhead b').first()).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(notes.locator('.nrel li').first()).toBeVisible();
  await expect(notes.locator('.nver')).toContainText(`v${version}`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/16-notes.png` });
  await page.keyboard.press('Enter');
  await expect(page.locator('#notesVeil')).toHaveCount(0);
  await expect(page.locator('#charselect')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('azeroth-idle-v5')!).notesSeen)).toBe(version);
  await page.reload();
  await skipLogin(page);
  await expect(page.locator('#notesVeil')).toHaveCount(0);
  await page.locator('#csNotes').click();
  await expect(notes).toBeVisible();
  await page.locator('#notesOk').click();
  await expect(page.locator('#notesVeil')).toHaveCount(0);
  await expect(page.locator('#charselect')).toBeVisible();

  expect(errors).toEqual([]);
  // Closed here: left to the context's teardown, this page (after its long session and the reload) stalled it past the
  // test's timeout (2026-10-24, before the quest frames too; an explicit close takes a few ms).
  await page.close();
}
