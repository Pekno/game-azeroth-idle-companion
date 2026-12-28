import { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, boot, SHOTS, inZone, type Ctx } from '../fixture.ts';

export async function loginAndCreation(ctx: Ctx): Promise<void> {
  const { page } = ctx;
  const errors = watchErrors(page);
  await boot(page);
  const chat = page.locator('#chat');

  // Every load plays the login: the client's account frame, the name typed letter by letter, then the password, then the progress frame.
  await expect(page.locator('#login')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#loginUser')).toHaveText(/^a/);
  // The build's version in the client's corner: package.json's, the commit, the day.
  await expect(page.locator('#loginVersion')).toContainText(/^v\d+\.\d+\.\d+ \(\w+\)/);
  await expect(page.locator('#loginVersion')).toContainText('Azeroth Idle Companion');
  await page.screenshot({ path: `${SHOTS}/00-login-typing.png` });
  await expect(page.locator('#loginProgress')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#loginUser')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/00-login-progress.png` });

  // First visit: no hero yet, so the creation screen straight after the login, before any game, with no way back.
  const create = page.locator('#create');
  await expect(create).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#login')).toHaveCount(0);
  await expect(page.locator('#charselect')).toHaveCount(0);
  await expect(page.locator('#cback')).toHaveCount(0);
  // The character select's stage and glue pictures: the race's scene, the info panel, the big button, the edit box, the arrows.
  await expect(create).toHaveClass(/\bglue\b/);
  await expect(page.locator('#ccPanel.cspanel .qscroll #cinfo')).toHaveCount(1);
  await expect(page.locator('#cgo')).toHaveClass(/\bgbig\b/);
  await expect(page.locator('#cname')).toHaveClass(/\bgeb\b/);
  await expect(page.locator('#create .csrot')).toHaveCount(2);
  await expect(page.locator('#cinfo')).toContainText('Elfe de la nuit');
  await expect(page.locator('[data-cls="Druide"]')).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: `${SHOTS}/00-create.png` });
  await page.locator('#cgo').click();
  await expect(page.locator('#cerr')).toContainText('Donne un nom');
  await page.locator('#cname').fill('R2D2');
  await page.locator('#cgo').click();
  await expect(page.locator('#cerr')).toContainText('lettres');
  await page.locator('#cdice').click();
  await expect(page.locator('#cname')).toHaveValue(/^\p{Lu}\p{Ll}+$/u);
  // Two factions of four races, each column on its side's banner; a heroine's class and race names agree.
  await expect(page.locator('#craces .cfac')).toHaveCount(2);
  await expect(page.locator('#craces .crace')).toHaveCount(8);
  await expect(page.locator('#craces .cbanner')).toHaveCount(2);
  // The genre's pairs: a human can't be a druid (the class falls back to warrior), a tauren can't be a mage.
  await page.locator('[data-race="humain"]').click();
  await expect(page.locator('[data-cls="Druide"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-cls="Guerrier"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-cls="Chaman"]')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('[data-race="tauren"]').click();
  for (const cls of ['Mage', 'Paladin']) await expect(page.locator(`[data-cls="${cls}"]`)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-cls="Mage"]')).toHaveClass(/\bno\b/);
  await expect(page.locator('[data-cls="Mage"]')).toHaveAttribute('title', /Gnome, Mort-vivant, Troll seulement/);
  // Clicking it anyway changes nothing.
  await page.locator('[data-cls="Mage"]').click({ force: true });
  await expect(page.locator('[data-cls="Guerrier"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-cls="Chaman"]').click();
  await expect(page.locator('[data-cls="Chaman"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cinfo')).toContainText('Masse détériorée');
  // The hero on the race's glue scene, past the white flash of a change (140 ms).
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/00-create-horde.png` });
  // The role is a choice among the class's: every class starts on its damage role (DPS), whatever it can also play. A human paladin
  // starts Vindicte (DPS) with its solo line, picks Sacré (soins) and the line follows; the warrior starts DPS too (Fureur), its
  // impossible role (heal) greyed, not a button. The spec's name is read from base.json, never guessed.
  const base = JSON.parse(readFileSync('src/content/base.json', 'utf8'));
  const specName = (cls: string, role: string): string => base.classes[cls].hero.specs[role].name;
  const cinfo = page.locator('#cinfo');
  const roleBtn = (r: string) => cinfo.locator(`.crole[data-role="${r}"]`);
  await page.locator('[data-race="humain"]').click();
  await page.locator('[data-cls="Paladin"]').click();
  // Mid-move: the hammer of Judgement is down (the class showcase, glue-showcase.ts).
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/00-create-paladin-fx.png` });
  await expect(roleBtn('dps')).toHaveAttribute('aria-checked', 'true');
  await expect(cinfo).toContainText(`DPS (${specName('Paladin', 'dps')})`);
  await expect(cinfo).toContainText('abat les monstres plus vite');
  await roleBtn('heal').click();
  await expect(roleBtn('heal')).toHaveAttribute('aria-checked', 'true');
  await expect(roleBtn('dps')).toHaveAttribute('aria-checked', 'false');
  await expect(cinfo).toContainText(`Soins (${specName('Paladin', 'heal')})`);
  await expect(cinfo).toContainText('se soigne entre deux coups');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/00-create-paladin.png` });
  await page.locator('[data-cls="Guerrier"]').click();
  // Mid-move: Thunder Clap is under way.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/00-create-warrior-fx.png` });
  await expect(roleBtn('dps')).toHaveAttribute('aria-checked', 'true');
  await expect(cinfo).toContainText(specName('Guerrier', 'dps'));
  await expect(cinfo.locator('.crole.off')).toHaveCount(1);
  await expect(cinfo.locator('button.crole[data-role="heal"]')).toHaveCount(0);
  await page.locator('[data-race="troll"]').click();
  await page.locator('[data-cls="Mage"]').click();
  // Mid-move: the Troll mage's Arcane Explosion.
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SHOTS}/00-create-mage-fx.png` });
  await expect(page.locator('[data-cls="Mage"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cinfo')).toContainText('Sombrelance');
  await expect(page.locator('#cinfo')).toContainText('Horde');
  await page.locator('[data-gender="f"]').click();
  await expect(page.locator('[data-gender="f"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cinfo')).toContainText('Trollesse');
  await expect(page.locator('[data-cls="Guerrier"]')).toContainText('Guerrière');
  await expect(page.locator('[data-race="nain"]')).toContainText('Naine');
  await expect(page.locator('#cinfo')).toContainText('Bâton tordu');
  await page.locator('#cname').fill('zéphyrin');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/00-create-mage.png` });
  await page.locator('#cname').press('Enter');
  await expect(create).toHaveCount(0);
  await inZone(page);
  // A hero just made is welcomed (the other stories boot from a save, which says « en quête » instead).
  await expect(chat).toContainText('Bienvenue, Zéphyrin');
  await expect(chat).toContainText('Ton aventure commence ici : Durotar.');
  ctx.chat = chat;
  ctx.errors = errors;
  ctx.create = create;
}
