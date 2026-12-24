import { test, expect } from '@playwright/test';
import { watchErrors, boot, bagSave, inZone, SHOTS, setSpeed } from './playthrough/fixture.ts';

test('the party frames: a partner’s auras under their bars, their tags in the tooltip of their portrait or name', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': bagSave() });
  await inZone(page);
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.settings.invitePolicy = 'none';
    const mate = (name: string, cls: string, role: string, extra: object) => ({ name, cls, race: 'humain', gender: 'f', role, traits: [], known: [], hp: 100, mana: 100, level: 20, ...extra });
    g.group.push(
      // (Nine quests left: a route hands quests in at its first stops, and with two the partner had left before the fight below on a slow runner.)
      mate('Soigne', 'Prêtre', 'heal', { traits: ['pro', 'ninja'], known: ['pro', 'ninja'], temp: true, questsLeft: 9 }),
      mate('Bouclidur', 'Guerrier', 'tank', { guild: true }),
      mate('Archere', 'Chasseur', 'dps', { race: 'nain' }),
    );
    g.touch('party');
  });
  const frame = page.locator('#party .pf:not(.ppet)').first();
  await expect(frame.locator('.pa .bf').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#party .tg')).toHaveCount(0);

  // The hero's name sits on a dark translucent plate, the partners' names are plain text with no bar.
  await expect(page.locator('#unit > .tnb')).toHaveCount(1);
  expect(await page.locator('#unit > .tnb').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0.55)');
  await expect(page.locator('#party .pf:not(.ppet) > .tnb')).toHaveCount(0);
  await expect(page.locator('#party .pf:not(.ppet) .pfn .nm')).toHaveCount(3);
  await expect(page.locator('#party .ppet > .tnb')).toHaveCount(0);

  // An aura's own tooltip, on the partner's row.
  await frame.locator('.pa .bf').first().hover();
  await expect(page.locator('#tip')).toContainText('Permanent');
  await page.mouse.move(5, 5);
  await expect(page.locator('#tip')).toBeHidden();

  // A hunter's row goes under their pet's bar, clear of it, and answers over the pet frame's box.
  const hunter = page.locator('#party .pf:not(.ppet)').nth(2);
  const row = hunter.locator('.pa .bf').first();
  await expect(row).toBeVisible();
  const petBar = await page.locator('#party .ppet .bar').boundingBox();
  const rowBox = await row.boundingBox();
  expect(rowBox!.y).toBeGreaterThanOrEqual(petBar!.y + petBar!.height);
  await row.hover();
  await expect(page.locator('#tip')).toContainText('Permanent');
  await page.mouse.move(5, 5);
  await expect(page.locator('#tip')).toBeHidden();

  // The portrait and the name say who they are, and what the tags used to.
  for (const spot of ['.por', '.pfn']) {
    await frame.locator(spot).hover({ force: true });
    await expect(page.locator('#tip')).toContainText('Soigne');
    await expect(page.locator('#tip')).toContainText('de niveau');
    await expect(page.locator('#tip')).toContainText('pro');
    await expect(page.locator('#tip')).toContainText('ninja');
    await expect(page.locator('#tip')).toContainText(/Encore \d quêtes? avec toi/);
    await page.mouse.move(5, 5);
    await expect(page.locator('#tip')).toBeHidden();
  }
  await page.locator('#party .pf:not(.ppet)').nth(1).locator('.pfn').hover();
  await expect(page.locator('#tip')).toContainText('Recrue de ta future guilde');
  await page.screenshot({ path: `${SHOTS}/party-auras-tip.png` });
  await page.mouse.move(5, 5);

  // The unit menu: « Exclure du groupe » puts a zone partner out at once (the hunter's frame goes).
  await expect(page.locator('#party .pf:not(.ppet)')).toHaveCount(3);
  // The hover line stays inside the menu's border (its edges on the border's inner edge: neither past the frame nor short of it), at both ends of the screen's width.
  for (const width of [1152, 1512]) {
    await page.setViewportSize({ width, height: Math.round(width * 9 / 16) });
    await page.locator('#party .pf:not(.ppet)').nth(2).locator('.pfn').click({ button: 'right' });
    await expect(page.locator('#unitMenu .umi')).toHaveText(['Inspecter', 'Profil', 'Exclure du groupe', 'Annuler']);
    for (const label of ['Exclure du groupe', 'Annuler']) {
      await page.locator('#unitMenu .umi', { hasText: label }).hover();
      const glow = await page.evaluate((label) => {
        const menu = document.querySelector('#unitMenu') as HTMLElement;
        const item = [...menu.querySelectorAll('.umi')].find(e => e.textContent === label) as HTMLElement;
        const m = menu.getBoundingClientRect(), i = item.getBoundingClientRect(), cs = getComputedStyle(menu), after = getComputedStyle(item, '::after');
        const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
        const k = i.width / item.offsetWidth; // the screen is scaled by a transform: the computed CSS px are not the rect's
        return { left: i.left + parseFloat(after.left) * k, right: i.left + (parseFloat(after.left) + parseFloat(after.width) + parseFloat(after.borderLeftWidth) + parseFloat(after.borderRightWidth)) * k, inL: m.left + bl * k, inR: m.right - br * k };
      }, label);
      expect(Math.abs(glow.left - glow.inL)).toBeLessThanOrEqual(1);
      expect(Math.abs(glow.right - glow.inR)).toBeLessThanOrEqual(1);
      await page.locator('#unitMenu').screenshot({ path: `${SHOTS}/unit-menu-hover-${width}-${label === 'Annuler' ? 'last' : 'line'}.png` });
    }
    // The disabled line (« Exclure du groupe » greyed, its reason under it) keeps its look: a partner flagged gone (no redraw) makes the sim answer « Personne à exclure. ».
    await page.keyboard.press('Escape'); await page.mouse.move(5, 5); await expect(page.locator('#unitMenu')).toBeHidden();
    await page.evaluate(() => { (window as any).__ga.game.group.find((m: any) => m.name === 'Archere').gone = true; });
    await page.locator('#party .pf:not(.ppet)').nth(2).locator('.pfn').click({ button: 'right' });
    await expect(page.locator('#unitMenu .umi.off')).toHaveText('Exclure du groupe');
    await expect(page.locator('#unitMenu .umw')).toHaveText('Personne à exclure.');
    await page.locator('#unitMenu .umi.off').hover();
    await page.locator('#unitMenu').screenshot({ path: `${SHOTS}/unit-menu-off-${width}.png` });
    await page.evaluate(() => { delete (window as any).__ga.game.group.find((m: any) => m.name === 'Archere').gone; });
    await page.keyboard.press('Escape'); await page.mouse.move(5, 5); await expect(page.locator('#unitMenu')).toBeHidden();
    await page.locator('#party .pf:not(.ppet)').nth(2).locator('.pfn').click({ button: 'right' });
    if (width === 1152) { await page.keyboard.press('Escape'); await page.mouse.move(5, 5); await expect(page.locator('#unitMenu')).toBeHidden(); }
    else await page.locator('#unitMenu .umi', { hasText: 'Exclure du groupe' }).hover();
  }
  await page.locator('#unitMenu .umi', { hasText: 'Exclure du groupe' }).click();
  await expect(page.locator('#unitMenu')).toBeHidden();
  await expect(page.locator('#party .pf:not(.ppet)')).toHaveCount(2, { timeout: 15_000 });

  // « Profil »: Inspect's « Profil » tab, for a partner who is nobody's member (« ? » for the mastery, the quests left, the verdict)
  // and for a member of the guild alike (no guild window).
  await page.locator('#party .pf:not(.ppet)').first().locator('.pfn').click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Profil' }).click();
  const inspect = page.locator('#wInspect');
  await expect(inspect).toBeVisible();
  await expect(inspect.locator('[data-itab="profile"]')).toHaveClass(/\bon\b/);
  await expect(inspect.locator('.ftitle')).toContainText('Soigne');
  await expect(inspect).toContainText(/Encore \d quêtes? avec toi/);
  await expect(inspect.locator('.pstat', { hasText: 'Maîtrise JcE' })).toHaveText(/Maîtrise JcE\s*\?/);
  await expect(inspect).toContainText('« ninja » vu');
  await expect(inspect).toContainText('✗');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/party-profile.png` });
  await inspect.locator('[data-inspect-close]').last().click();
  await expect(inspect).toBeHidden();
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.guild.members.push({ name: 'Bouclidur', cls: 'Guerrier', role: 'tank', race: 'humain', gender: 'f', level: 20, loyalty: 60, gs: 120, xp: 0, traits: [], dkp: 0, online: true, nextToggle: 1e12 });
    g.touch('guild', 'party');
  });
  await page.locator('#party .pf:not(.ppet)').nth(1).locator('.pfn').click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Profil' }).click();
  await expect(inspect.locator('[data-itab="profile"]')).toHaveClass(/\bon\b/);
  await expect(inspect.locator('.ftitle')).toContainText('Bouclidur');
  await expect(inspect.locator('.iprohead')).toContainText('Loyauté');
  await expect(page.locator('#wGuild')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(inspect).toBeHidden();
  await page.mouse.move(5, 5);

  // A debuff in a fight wears the client's border in its dispel's color.
  await setSpeed(page, 8);
  // (Awaited in the page, which freezes the fight it finds: at ×8 a fight seen by a poll can be over by the next call.)
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    const f = ga.game.zone.fight;
    const u = ga.game.zone.phase === 'fight' ? f?.combat?.units.get('m:Soigne') : null;
    if (!u) return false;
    ga.setSpeed(0);
    const foe = f.combat.units.get(f.foeIds[0]);
    const poison = ga.game.content.spells[744];
    for (let k = 0; k < 30 && !u.auras.some((a: any) => a.spell === poison); k++) f.combat.castNow(foe, poison, u);
    return true;
  }, undefined, { polling: 16, timeout: 90_000 });
  await expect(frame.locator('.pa .bf.bd')).toHaveCount(1, { timeout: 5_000 });
  await expect(frame.locator('.pa .bf.bd .bb')).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/party-auras-debuff.png` });
  await frame.locator('.pa .bf.bd').hover();
  await expect(page.locator('#tip')).toContainText('Reste');
  expect(errors).toEqual([]);
});
