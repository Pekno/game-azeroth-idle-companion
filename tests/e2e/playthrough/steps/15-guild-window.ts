import { expect } from '@playwright/test';
import { setSpeed, SHOTS, closeOpen, townId, modelStacks, savedHero, type Ctx, need } from '../fixture.ts';

export async function guildWindow(ctx: Ctx): Promise<void> {
  const { page, shop, tab, tabPage, chat } = need(ctx, 'shop', 'tab', 'tabPage', 'chat');
  // Before the charter, the guild window is the guild-to-be and its recruits, and says what founding a guild takes.
  await setSpeed(page, 1);
  await page.keyboard.press('o');
  const guildWin = page.locator('#wGuild');
  await expect(guildWin.locator('.ftitle')).toHaveText('Guilde');
  await expect(guildWin.locator('.ghead')).toContainText('Guilde en projet');
  await expect(guildWin.locator('.ghead .gcount')).toContainText('recrues');
  await expect(guildWin.locator('.gcount')).toContainText('recrues');
  await expect(guildWin).toContainText('Fonder une guilde');
  await expect(guildWin).toContainText('/5)');
  await page.screenshot({ path: `${SHOTS}/02-window-recruits.png` });
  await closeOpen(page);
  // Five recruits and the gold: the registrar sells the charter; the guild window then asks for its name. Only the capitals have one (issue #502:
  // a town offers only what Classic has there), so the night's town is Orgrimmar, where the Horde's registrar stands.
  await page.evaluate((town) => {
    const g = (window as any).__ga.game;
    const five = [['Bouclidur', 'Guerrier', 'tank'], ['Lumifoi', 'Prêtre', 'heal'], ['Gromak', 'Chasseur', 'dps'], ['Zul', 'Voleur', 'dps'], ['Sombrevent', 'Démoniste', 'dps']];
    for (const [name, cls, role] of five) {
      if (g.members.length >= 5 || g.member(name)) continue;
      g.player.guild.members.push({ name, cls, role, race: 'troll', gender: 'm', level: 14, loyalty: 60, gs: 120, xp: 0, traits: role === 'heal' ? ['generous'] : [], dkp: 0, online: true, nextToggle: 1e9 });
    }
    g.player.gold += 2000;
    g.zone.town = town;
    g.zone.shop = { t: 0 };
    g.touch('shop', 'guild');
  }, townId('Orgrimmar'));
  await expect(shop).toBeVisible();
  await tab('guild').click();
  await expect(tab('guild')).toHaveAttribute('title', 'Charte : 5/5 signatures');
  await expect(tabPage.locator('[data-act="charter"]')).toBeEnabled();
  await page.screenshot({ path: `${SHOTS}/10-registrar.png` });
  await tabPage.locator('[data-act="charter"]').click();
  await expect(chat).toContainText('Tu achètes une charte de guilde');
  await expect(guildWin).toBeVisible();
  await expect(guildWin.locator('.ftitle')).toHaveText('Guilde');
  await expect(page.locator('#gname')).toBeFocused();
  await page.locator('#gname').fill('Les Trolls');
  await page.locator('#gname').press('Enter');
  await expect(chat).toContainText('Ta guilde s’appelle désormais « Les Trolls »');
  // The registrar now sells the roster's tiers and the places in a group; the guild window shows them.
  await expect(tabPage).toContainText('Places de groupe');
  await expect(tabPage).toContainText('Agrandir à 20');
  await expect(guildWin).toContainText('Places de groupe : 1/4');
  await expect(guildWin.locator('.grow')).not.toHaveCount(0);
  // The window starts right of the party frames, which stay readable, and Inspect opens beside it.
  const clear = await page.evaluate(() => {
    const K = document.getElementById('screen')!.getBoundingClientRect().width / document.getElementById('screen')!.offsetWidth;
    const party = Math.max(...[...document.querySelectorAll('#party .pf, #party .cmd')].map((e) => e.getBoundingClientRect().right / K));
    return { party, guild: document.getElementById('wGuild')!.getBoundingClientRect().left / K };
  });
  expect(clear.guild).toBeGreaterThanOrEqual(clear.party);
  // Nobody picked: the guild's card (the renown and how it moves, the roster in figures). Picking a member fills the pane with their profile.
  await expect(guildWin.locator('.gpane')).toContainText('Orientation');
  await expect(guildWin.locator('.gpane')).toContainText('Comment elle bouge');
  await expect(guildWin.locator('.gpane')).toContainText('Choisis un membre pour le voir en détail.');
  await expect(guildWin.locator('.ghead')).toContainText('Renommée :');
  await expect(guildWin.locator('.fcol')).toHaveText([/Nom/, /Classe/, /Niv/, /Équip\./, /Maîtr\./, /Loyauté/]);
  const pickedRow = guildWin.locator('.grow').first();
  const pickedName = (await pickedRow.locator('.gn b').textContent())!;
  await pickedRow.click();
  await expect(guildWin.locator('.gpane')).toContainText(pickedName);
  // The note: one line in the pane, kept on Enter. A redraw of the window while it is typed in neither takes the focus nor the text.
  const note = guildWin.locator('.gnote');
  await expect(note).toHaveAttribute('maxlength', '31');
  await expect(note).toHaveAttribute('placeholder', 'Une note sur ce membre…');
  await note.click();
  await note.fill('Bon tank, vient le soir');
  await page.evaluate(() => (window as any).__ga.game.touch('guild'));
  await expect(note).toBeFocused();
  await expect(note).toHaveValue('Bon tank, vient le soir');
  await note.press('Enter');
  await expect.poll(() => page.evaluate((n) => (window as any).__ga.game.member(n).note, pickedName)).toBe('Bon tank, vient le soir');
  // Another row and back: the note is read again from the sim; the save holds it too (what a reload reads).
  await guildWin.locator('.grow').nth(1).click();
  await expect(guildWin.locator('.gnote')).toHaveValue('');
  await guildWin.locator(`.grow[data-gsel="${pickedName}"]`).click();
  await expect(guildWin.locator('.gnote')).toHaveValue('Bon tank, vient le soir');
  await expect.poll(async () => (await savedHero(page)).guild.members.find((m: { name: string }) => m.name === pickedName)?.note).toBe('Bon tank, vient le soir');
  // « Masquer hors ligne » (Classic's « Show Offline Members »): the offline leave the list, the info box counts them, the picked one stays in the pane; remembered in the settings.
  await page.evaluate((n) => {
    const g = (window as any).__ga.game;
    const m = g.member(n);
    delete m.busy;
    delete m.train;
    m.online = false;
    m.nextToggle = 1e12;
    g.touch('guild');
  }, pickedName);
  const total = await guildWin.locator('.grow').count();
  await expect(guildWin.locator(`.grow.off[data-gsel="${pickedName}"]`)).toHaveCount(1);
  await guildWin.locator('[data-act="hideOffline"]').click();
  await expect(guildWin.locator('.grow')).toHaveCount(total - 1);
  await expect(guildWin.locator('.ghide')).toContainText('(1 masqué)');
  await expect(guildWin.locator('.gpane')).toContainText(pickedName);
  expect(await page.evaluate(() => (window as any).__ga.game.settings.hideOffline)).toBe(true);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-hide-offline.png` });
  await guildWin.locator('[data-act="hideOffline"]').click();
  await expect(guildWin.locator('.grow')).toHaveCount(total);
  await expect(guildWin.locator('.ghide')).not.toContainText('masqué');
  await page.evaluate((n) => { const m = (window as any).__ga.game.member(n); m.online = true; (window as any).__ga.game.touch('guild'); }, pickedName);
  await expect(guildWin.locator('.gpane')).toContainText('Avec toi');
  await expect(guildWin.locator('.gpane')).toContainText('Étiquettes');
  // The « Avec toi » block starts inside the pane's visible box, without a scroll.
  const inPane = await guildWin.locator('.gpane').evaluate((pane) => {
    const p = pane.getBoundingClientRect();
    const h = [...pane.querySelectorAll('.ph')].find((e) => e.textContent === 'Avec toi')!.getBoundingClientRect();
    return { top: h.top >= p.top, bottom: h.bottom <= p.bottom + 0.5 };
  });
  expect(inPane).toEqual({ top: true, bottom: true });
  // « Équipement », « Évaluation » (the mastery is hidden until evaluated: « ? » and the claim) and « Loyauté » read on one line, the word after the bar, inside the pane.
  await expect(guildWin.locator('.gpane .pafter')).toHaveCount(3);
  await expect(guildWin.locator('.gpane')).toContainText('Évaluation');
  await expect(guildWin.locator('.gpane .pstat', { hasText: 'Maîtrise JcE' })).toHaveText(/Maîtrise JcE\s*\?/);
  await expect(guildWin.locator('.gpane .pstat', { hasText: 'Maîtrise JcJ' })).toHaveText(/Maîtrise JcJ\s*\?/);
  await expect(guildWin.locator('.gpane')).toContainText(/Dit d(e lui|’elle)-même : «/);
  const inside = await guildWin.locator('.gpane .pafter').first().evaluate((e) => e.getBoundingClientRect().right <= e.closest('.gpane')!.getBoundingClientRect().right);
  expect(inside).toBe(true);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild.png` });
  // A click on a header sorts by it: the numbers best first, a second click reverses (the level is the fourth child of a row, after the glow image, the name and the class).
  const levels = async () => (await guildWin.locator('.grow > span:nth-child(4)').allTextContents()).map(Number);
  await guildWin.locator('[data-gsort="level"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText(/Niv ▾/);
  const desc = await levels();
  expect(desc).toEqual([...desc].sort((a, b) => b - a));
  await guildWin.locator('[data-gsort="level"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText(/Niv ▴/);
  const asc = await levels();
  expect(asc).toEqual([...asc].sort((a, b) => a - b));
  await guildWin.locator('[data-gsort="name"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText(/Nom ▴/);
  // « Inspecter » opens the picked member's Inspect beside the window, which stays open; a right click on a row does the same
  // (their gear score's tooltip adds the average item level).
  await expect(guildWin.locator('.grow.on')).toHaveCount(1);
  const memberName = (await guildWin.locator('.grow.on .gn b').textContent())!;
  const firstRow = guildWin.locator(`.grow[data-gsel="${memberName}"]`);
  await firstRow.locator('.gl').nth(1).hover();
  // The gear score's tooltip gives the recommended one (and the average item level for a member with gear).
  await expect(guildWin.locator('.gl span[title*="Conseillé à son niveau"]').first()).toBeAttached();
  await guildWin.locator('[data-inspect]').click();
  const inspectGuild = page.locator('#wInspect');
  await expect(inspectGuild).toBeVisible();
  await expect(guildWin).toBeVisible();
  await expect(inspectGuild.locator('.ftitle')).toHaveText(memberName);
  await expect(inspectGuild.locator('.cmodel')).toContainText('Membre de ta guilde');
  for (const [what, bottom, top] of await modelStacks(page, '#wInspect')) expect(bottom, what).toBeLessThanOrEqual(top + 0.5);
  expect(await inspectGuild.locator('.dslot:not(.empty):not(.off)').count()).toBeGreaterThan(2);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-inspect.png` });
  await inspectGuild.locator('[data-itab="talents"]').click();
  await expect(inspectGuild.locator('.ttree')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-inspect-talents.png` });
  // The « Profil » tab: who they are on the frame's band, every block in its one scrolling list, read-only.
  await inspectGuild.locator('[data-itab="profile"]').click();
  await expect(inspectGuild.locator('[data-itab="profile"]')).toHaveClass(/\bon\b/);
  await expect(inspectGuild.locator('.iprohead')).toContainText(memberName);
  await expect(inspectGuild.locator('.iprohead')).toContainText('ils s’en vont');
  await expect(inspectGuild.locator('.iprolist .pstat', { hasText: 'Évaluation' }).first()).toBeVisible();
  await expect(inspectGuild.locator('.iprolist button, .iprolist input')).toHaveCount(0);
  // The head holds on its band: nothing of it under the list.
  expect(await inspectGuild.locator('.iprohead').evaluate((h) => h.scrollHeight - h.clientHeight)).toBeLessThanOrEqual(0);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/inspect-profile.png` });
  await inspectGuild.locator('[data-itab="doll"]').click();
  await inspectGuild.locator('[data-inspect-close]').click();
  await expect(inspectGuild).toBeHidden();
  await firstRow.click({ button: 'right' });
  // From the guild window the menu has only Inspecter and Annuler.
  await expect(page.locator('#unitMenu .umi')).toHaveText(['Inspecter', 'Annuler']);
  await page.locator('#unitMenu .umi', { hasText: 'Inspecter' }).click();
  await expect(inspectGuild).toBeVisible();
  await expect(inspectGuild.locator('.ftitle')).toHaveText(memberName);
  await inspectGuild.locator('[data-inspect-close]').click();
  await expect(inspectGuild).toBeHidden();
  // Nobody logs on for the hero: « Emmener » is greyed on one offline, with the reason, and comes back with them.
  const notWalking = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return g.members.find((m: { name: string }) => m.name !== g.player.companion).name as string;
  });
  const presence = (name: string, online: boolean) =>
    page.evaluate(([n, on]) => {
      const g = (window as any).__ga.game;
      const m = g.member(n);
      delete m.busy;
      m.online = on;
      m.nextToggle = 1e12;
      g.touch('guild');
    }, [name, online] as const);
  // A click on the picked row unpicks it.
  const pickMember = async (name: string) => {
    const row = guildWin.locator(`.grow[data-gsel="${name}"]`);
    if (!(await row.evaluate((e) => e.classList.contains('on')))) await row.click();
    await expect(row).toHaveClass(/(^|\s)on(\s|$)/);
  };
  await pickMember(notWalking);
  const take = guildWin.locator('.qpb', { hasText: 'Emmener' });
  await presence(notWalking, false);
  await expect(take).toHaveAttribute('aria-disabled', 'true');
  await expect(take).toHaveAttribute('title', `${notWalking} est hors ligne : tu ne peux pas l’emmener.`);
  await presence(notWalking, true);
  await expect(take).toHaveAttribute('data-comp', notWalking);
  await pickMember(memberName);
  ctx.guildWin = guildWin;
}
