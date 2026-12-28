import { expect } from '@playwright/test';
import { pickDropdown } from '../../dropdown.ts';
import { SHOTS, type Ctx, need } from '../fixture.ts';

export async function guildRaidAndTrial(ctx: Ctx): Promise<void> {
  const { page, guildWin, shop } = need(ctx, 'guildWin', 'shop');
  // The guild's « Calendrier » tab: today's real date, the month's 42 days, the day's pane (no event yet) and the loot rule
  // (DKP by default), always the pane's last line.
  await guildWin.locator('[data-gtab="calendar"]').click();
  await expect(guildWin.locator('.ftitle')).toHaveText('Calendrier');
  await expect(guildWin.locator('.caltoday')).toContainText('Aujourd’hui : ');
  await expect(guildWin.locator('.caltoday')).toContainText('(heure réelle)');
  await expect(guildWin.locator('.calc')).toHaveCount(42);
  await expect(guildWin.locator('.calc.today')).toHaveAttribute('aria-current', 'date');
  await expect(guildWin.locator('.calpane')).toContainText('Aucun événement ce jour.');
  await expect(guildWin.locator('#glootrule')).toHaveAttribute('data-value', 'dkp');
  // The DKP standings (the loot rule is dkp): the hero's own line; under the other rule, the master looter's text.
  await guildWin.locator('[data-caldkp]').click();
  await expect(guildWin.locator('.gpane')).toContainText('Points DKP');
  await expect(guildWin.locator('.gpane .pdkp.me')).toBeVisible();
  await guildWin.locator('[data-calback]').click();
  await pickDropdown(guildWin, '#glootrule', 'master');
  expect(await page.evaluate(() => (window as any).__ga.game.player.guild.lootRule)).toBe('master');
  await guildWin.locator('[data-caldkp]').click();
  await expect(guildWin.locator('.gpane')).toContainText('Maître du butin');
  await guildWin.locator('[data-calback]').click();
  await page.screenshot({ path: `${SHOTS}/02-window-guild-raid.png` });
  await pickDropdown(guildWin, '#glootrule', 'dkp');
  await guildWin.locator('[data-gtab="roster"]').click();
  await expect(guildWin).toContainText('Places de groupe : 1/4');
  // The « Recrutement » tab: the renown in the head band, an applicant and two contacts (one the renown turns away); the picked one's verdict.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const gd = g.player.guild;
    gd.renown = 240;
    g.clock = Date.now();
    gd.applicants = [{ name: 'Ysolde', cls: 'Druide', role: 'heal', level: 14, traits: [], known: [] }];
    gd.applicantsIn = 41 * 60000;
    gd.contacts = [
      { name: 'Mirka', cls: 'Prêtre', role: 'heal', level: 14, traits: [], known: [] },
      { name: 'Thalorik', cls: 'Mage', role: 'dps', level: 14, traits: ['pro', 'reroll'], known: ['pro', 'reroll'], bosses: 2, why: 'renown', met: { how: 'dungeon', where: 'Les Mortemines', at: Date.now() - 2 * 3600000 }, times: 3 },
    ];
    g.touch('guild');
  });
  await guildWin.locator('[data-gtab="recruit"]').click();
  await expect(guildWin.locator('.ftitle')).toHaveText('Recrutement');
  await expect(guildWin.locator('.ghead')).toContainText('Renommée : Connue');
  await expect(guildWin).toContainText('Candidats (1/3) · d’autres dans 41 min');
  await expect(guildWin).toContainText('Contacts (2/30)');
  await expect(guildWin.locator('.grow')).toHaveCount(3);
  await guildWin.locator('[data-rsel="Ysolde"]').click();
  await expect(guildWin.locator('.gpane')).toContainText('dit oui');
  await guildWin.locator('[data-rsel="Thalorik"]').click();
  await expect(guildWin.locator('.gpane')).toContainText('Thalorik');
  await expect(guildWin.locator('.gpane')).toContainText('Croisé en donjon : Les Mortemines, il y a 2 h');
  await expect(guildWin.locator('.gpane')).toContainText('3 fois');
  await expect(guildWin.locator('.gpane')).toContainText('Vise une guilde plus renommée.');
  await expect(guildWin.locator('.gpane')).not.toContainText('Attend une guilde');
  await expect(guildWin.locator('.ginfo')).toContainText('Prochain rang');
  // Nobody outside the guild is read: « ? » in the column and the pane, the claim in words.
  await expect(guildWin.locator('.grow .gl').filter({ hasText: /^\?$/ })).toHaveCount(3);
  await expect(guildWin.locator('.gpane [data-inspect-tab="profile"]')).toHaveText('Profil complet');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-recruit.png` });
  // The headers sort this tab (names A to Z, then reversed), the applicants staying first; the roster keeps its own order (step 15 left it by name, A to Z).
  const rsel = async (): Promise<string[]> => guildWin.locator('.grow').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.rsel ?? ''));
  await guildWin.locator('.fcol[data-gsort="name"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText('Nom ▴');
  const asc = await rsel();
  expect(asc[0]).toBe('Ysolde');
  expect(asc.slice(1)).toEqual([...asc.slice(1)].sort((a, b) => a.localeCompare(b, 'fr')));
  await guildWin.locator('.fcol[data-gsort="name"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText('Nom ▾');
  expect((await rsel()).slice(1)).toEqual([...asc.slice(1)].reverse());
  await guildWin.locator('[data-gtab="roster"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText('Nom ▴');
  await guildWin.locator('[data-gtab="recruit"]').click();
  await expect(guildWin.locator('.fcol.sort')).toHaveText('Nom ▾');
  // A former member: a trial rejected stays on this tab, « Anciens membres », with the hero's note and what they knew of them.
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.guild.applicants.push({ name: 'Bramur', cls: 'Guerrier', role: 'tank', level: 14, traits: ['pro'], known: ['pro'] });
    g.touch('guild');
  });
  await guildWin.locator('[data-rsel="Bramur"]').click();
  await guildWin.locator('[data-invite]').click();
  await guildWin.locator('[data-gtab="roster"]').click();
  await expect(guildWin.locator('.grow[data-gsel="Bramur"]')).toHaveClass(/trial/);
  await guildWin.locator('.grow[data-gsel="Bramur"]').click();
  await expect(guildWin.locator('[data-kick]')).toHaveText('Rejeter');
  await guildWin.locator('[data-kick]').click();
  await expect(guildWin.locator('.grow[data-gsel="Bramur"]')).toHaveCount(0);
  await guildWin.locator('[data-gtab="recruit"]').click();
  await expect(guildWin).toContainText('Anciens membres (1/10)');
  // The pick of the applicant stayed on his name: a click on a picked row unpicks it.
  if (!(await guildWin.locator('[data-rsel="Bramur"]').evaluate((e) => e.classList.contains('on')))) await guildWin.locator('[data-rsel="Bramur"]').click();
  const former = guildWin.locator('.gpane');
  await expect(former).toContainText('Ancien membre : rejeté à l’essai');
  await expect(former.locator('[data-inspect-tab="profile"]')).toHaveText('Profil complet');
  await expect(former).toContainText('Verdict');
  await expect(guildWin.locator('[data-invite]')).toHaveText('Réinviter à l’essai');
  await expect(guildWin.locator('[data-forget]')).toHaveText('Oublier');
  await former.locator('.gnote').fill('Lent mais sûr');
  await former.locator('.gnote').press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__ga.game.player.guild.former[0].note)).toBe('Lent mais sûr');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-former.png` });
  await guildWin.locator('[data-inspect]:not([data-inspect-tab])').click();
  await expect(page.locator('#wInspect .ftitle')).toHaveText('Bramur');
  await expect(page.locator('#wInspect .cmodel')).toContainText('Ancien membre');
  await page.locator('#wInspect [data-inspect-close]').click();
  await guildWin.locator('[data-forget]').click();
  await expect(guildWin).not.toContainText('Anciens membres');
  // A right click on a contact inspects them, with their mastery and tags.
  await guildWin.locator('[data-rsel="Ysolde"]').click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Inspecter' }).click();
  await expect(page.locator('#wInspect')).toBeVisible();
  await expect(page.locator('#wInspect .cstats')).toContainText('Maîtrise');
  await expect(page.locator('#wInspect .cstats .cs', { hasText: 'Maîtrise JcE' }).locator('b')).toHaveText('?');
  await page.locator('#wInspect [data-inspect-close]').click();

  // The trial: a candidate invited once the guild is founded joins « à l'essai » (a mark in the list, a pane with the claim and
  // « Titulariser »). « Évaluer » starts the evaluation (the bar, its rates); the knowledge shows in steps: « ? », the range, the number.
  await guildWin.locator('[data-rsel="Mirka"]').click();
  await expect(guildWin.locator('[data-invite]')).toHaveText('Inviter à l’essai');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-recruit-claim.png` });
  await guildWin.locator('[data-rsel="Ysolde"]').click();
  await guildWin.locator('[data-invite]').click();
  await guildWin.locator('[data-gtab="roster"]').click();
  const trialRow = guildWin.locator('.grow[data-gsel="Ysolde"]');
  await expect(trialRow).toHaveClass(/trial/);
  await expect(trialRow.locator('.gtri')).toHaveAttribute('title', 'À l’essai');
  await expect(trialRow.locator('.gl').nth(2)).toHaveText('?');
  await trialRow.click();
  const trialPane = guildWin.locator('.gpane');
  await expect(trialPane).toContainText('À l’essai');
  await expect(trialPane.locator('.pstat', { hasText: 'Maîtrise JcE' })).toHaveText(/Maîtrise JcE\s*\?/);
  await expect(guildWin.locator('[data-kick]')).toHaveText('Rejeter');
  await expect(trialRow.locator('.gev')).toHaveCount(0);
  await expect(trialRow.locator('.gevb')).toHaveCount(0);
  await guildWin.locator('[data-audit]').click();
  await expect(guildWin.locator('[data-audit]')).toHaveText('Arrêter l’évaluation');
  await expect(trialPane).toContainText('en cours');
  await expect(trialRow.locator('.gev')).toHaveCount(1);
  await expect(trialRow.locator('.gev')).toHaveAttribute('title', /^En évaluation : \d+ %$/);
  await expect(trialRow.locator('.gn .gtri + .gev')).toHaveCount(1);
  await expect(trialRow.locator('.gevb')).toHaveAttribute('title', /^Évaluation : \d+ %$/);
  await expect(trialPane.locator('.pname .gev')).toHaveCount(1);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-evaluating.png` });
  // The claim and the evaluation's rates are on the « Profil » tab.
  await trialPane.locator('[data-inspect-tab="profile"]').click();
  await expect(page.locator('#wInspect .iprolist')).toContainText('Dit d’elle-même : «');
  await expect(page.locator('#wInspect .iprolist')).toContainText('route 1,5 %/min · boss +10 % · raid +20 % · combat JcJ +10 %');
  await page.locator('#wInspect [data-inspect-close]').last().click();
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-trial.png` });
  // 70 % of knowledge: the word in the list, a range of 15 in the pane (the number only at 100).
  await page.evaluate(() => { const g = (window as any).__ga.game; g.member('Ysolde').insight = 70; g.touch('guild'); });
  await expect(trialPane.locator('.pstat', { hasText: 'Maîtrise JcE' })).toHaveText(/Maîtrise JcE\s*(débutant|moyen|correct|bon|excellent) · \d+–\d+/);
  await expect(trialRow.locator('.gl').nth(2)).toHaveText(/^(débutant|moyen|correct|bon|excellent)$/);
  await expect(trialRow.locator('.gevb')).toHaveAttribute('title', 'Évaluation : 70 %');
  await expect(guildWin.locator('[data-train]')).toHaveCount(0);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-trial-range.png` });
  await trialPane.locator('[data-titularise]').click();
  await expect(trialPane).not.toContainText('À l’essai');
  await expect(trialRow).not.toHaveClass(/trial/);
  await expect(guildWin.locator('[data-kick]')).toHaveText('Exclure');
  await expect(guildWin.locator('[data-kick]')).toHaveAttribute('title', /Renommée|Sans coût/);
  expect(await page.evaluate(() => (window as any).__ga.game.member('Ysolde').trial)).toBeUndefined();
  // « Entraîner » on a member with the gold: they go away, the row says so.
  await guildWin.locator('[data-gtab="roster"]').click();
  // Training waits for the evaluation: every member's mastery known, through the hook.
  await page.evaluate(() => { const g = (window as any).__ga.game; g.player.gold += 100000; for (const m of g.members) { m.insight = 100; m.audit = undefined; } g.touch('guild'); });
  await expect(guildWin.locator('.grow .gev')).toHaveCount(0);
  await expect(guildWin.locator('.grow .gevb')).toHaveCount(0);
  // The first member the sim lets go (not the one in the group, nor one in a dungeon): the others' well is greyed with its reason.
  const memberRows = guildWin.locator('.grow');
  if (await guildWin.locator('.grow.on').count()) await guildWin.locator('.grow.on').click();
  for (let i = 0; i < (await memberRows.count()); i++) {
    await memberRows.nth(i).click();
    if (await guildWin.locator('[data-train][data-kind="pve"]').count()) break;
    await expect(guildWin.locator('.qpb.off').first()).toHaveAttribute('title', /.+/);
  }
  await guildWin.locator('[data-train][data-kind="pve"]').click();
  await expect(guildWin.locator(`.grow.train`)).toHaveCount(1);
  await expect(guildWin.locator('.grow.train')).toHaveAttribute('title', /En entraînement : \d+ min/);
  await expect(guildWin).toContainText('Entraînement : 1/');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/02-window-guild-training.png` });
  await page.evaluate(() => (window as any).__ga.game.dispatch({ type: 'closeShop' }));
  await expect(shop).toBeHidden();
  await guildWin.locator('[data-close="wGuild"]').first().click();
  await expect(guildWin).toBeHidden();
}
