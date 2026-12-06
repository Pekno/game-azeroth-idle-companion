import { test, expect } from '@playwright/test';
import { watchErrors, boot, awaySave, H, SHOTS, inZone, savedHero, setSpeed } from './playthrough/fixture.ts';
import { dollOf } from '../unit/helpers/gear.ts';
import { CONTENT } from '../unit/helpers/content.ts';
import { isoWeekAt } from '../../src/sim/calendar.ts';

test('catches up the time away: at boot, then when a hidden tab comes back', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': awaySave(2) });
  // Two hours since the save: played at boot (sim/offline.ts), then the summary in the dialog's skin.
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible();
  await expect(sum).toContainText('Pendant ton absence (2 h)');
  await expect(sum).toContainText('Ton aventure a continué : Elwynn Forest');
  await expect(sum).toContainText('Pas de donjon ni de raid en ton absence');
  await expect(sum).not.toContainText('plafonné');
  const report = await page.evaluate(() => (window as any).__ga.offline);
  expect(report.capped).toBe(false);
  expect(report.played).toBeGreaterThanOrEqual(2 * H);
  expect(report.played).toBeLessThan(2 * H + 60_000);
  const hero = () => page.evaluate(() => { const p = (window as any).__ga.game.player; return { level: p.level, xp: p.xp, gold: p.gold }; });
  const after = await hero();
  expect(after.level + after.xp).toBeGreaterThan(5.2);
  expect(report.level).toEqual({ from: 5, to: after.level });
  await expect(sum).toContainText(after.level > 5 ? `niveau 5 → ${after.level}` : 'niveau 5');
  // One gold line in the chat.
  await expect(page.locator('#chat')).toContainText('Pendant ton absence (2 h)');
  await page.screenshot({ path: `${SHOTS}/12-offline.png` });
  await page.locator('#offgo').click();
  await expect(sum).toHaveCount(0);
  await inZone(page);
  // Saved at once with its time: a reload doesn't catch the same two hours up again.
  const saved = await savedHero(page);
  expect(Date.now() - saved.savedAt).toBeLessThan(60_000);
  expect(saved.level).toBeGreaterThanOrEqual(after.level);

  // A hidden tab gets no frames: back in view three hours later (the clock moved on), the live game catches up.
  const before = await hero();
  await page.evaluate(() => {
    const show = (v: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    show('hidden');
    const real = Date.now.bind(Date);
    Date.now = () => real() + 3 * 3_600_000;
    show('visible');
  });
  await expect(sum).toBeVisible();
  await expect(sum).toContainText('Pendant ton absence (3 h)');
  const live = await page.evaluate(() => (window as any).__ga.offline);
  expect(live.played).toBeGreaterThanOrEqual(3 * H);
  expect(live.level.from).toBe(before.level);
  const later = await hero();
  expect(later.level + later.xp).toBeGreaterThan(before.level + before.xp);
  await page.locator('#offgo').click();
  await expect(sum).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('plays random dungeons in the absence: the summary says so, and the Aventure window holds the option', async ({ page }) => {
  const errors = watchErrors(page);
  // A level 25 warrior, the setting on (the default): a quarter of three hours goes to the finder's random dungeons.
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(3), level: 25, zone: 'zone:40', settings: { autoTravel: true } } });
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible({ timeout: 120_000 });
  await expect(sum).toContainText('Donjons :');
  await expect(sum).toContainText('Pas de raid en ton absence');
  await expect(sum).not.toContainText('Pas de donjon ni de raid');
  const report = await page.evaluate(() => (window as any).__ga.offline);
  expect(report.dungeons.runs).toBeGreaterThan(0);
  expect(report.dungeons.done + report.dungeons.gaveUp + report.dungeons.kicked).toBe(report.dungeons.runs);
  await page.screenshot({ path: `${SHOTS}/12-offline-dungeons.png` });
  await page.locator('#offgo').click();
  await expect(sum).toHaveCount(0);
  await inZone(page);
  expect(await page.evaluate(() => (window as any).__ga.game.run)).toBeNull();
  // The option sits in the Aventure window, with its text.
  await page.evaluate(() => (window as any).__ga.toggleWin('wAdv'));
  const adv = page.locator('#wAdv');
  await expect(adv).toContainText('Donjons en mon absence');
  await expect(adv).toContainText('jamais de raid');
  await page.screenshot({ path: `${SHOTS}/12-offline-option.png` });
  await adv.locator('[data-act="awayDungeons"]').click();
  expect(await page.evaluate(() => (window as any).__ga.game.settings.awayDungeons)).toBe(false);
  expect(errors).toEqual([]);
});

test('says when the zone was grey for the hero, and switches auto-travel on from that line (#97)', async ({ page }) => {
  const errors = watchErrors(page);
  // A level-30 warrior left in Elwynn Forest (1-10) with auto-travel off: the whole hour in a zone grey to her.
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(1), level: 30, settings: { autoTravel: false, awayDungeons: false } } });
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible();
  await setSpeed(page, 0);
  const report = await page.evaluate(() => (window as any).__ga.offline);
  expect(report.grey.zone).toBe('zone:12');
  expect(report.grey.ms).toBe(report.played);
  const line = sum.locator('.ogrey');
  await expect(line).toContainText('Elwynn Forest était grise pour toi pendant 1 h : presque pas d’expérience.');
  await expect(line).toContainText('Le voyage automatique t’aurait emmenée plus loin.');
  await page.screenshot({ path: `${SHOTS}/12-offline-grey.png` });
  await line.locator('button').click();
  await expect(line.locator('button')).toHaveText('Voyage automatique activé');
  await expect(line.locator('button')).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__ga.game.settings.autoTravel)).toBe(true);
  await expect(sum).toBeVisible();
  expect(errors).toEqual([]);
});

test('caps the catch-up at 8 h', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': awaySave(30) });
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible();
  await expect(sum).toContainText('Pendant ton absence (1 j 6 h)');
  await expect(sum).toContainText('Rattrapage plafonné à 8 h');
  const report = await page.evaluate(() => (window as any).__ga.offline);
  expect(report).toMatchObject({ capped: true, played: 8 * H });
  await expect(page.locator('#chat')).toContainText('plafonné à 8 h');
  await page.screenshot({ path: `${SHOTS}/12-offline-capped.png` });
  expect(errors).toEqual([]);
});

test('the summary says what to do now, and a Town goal takes the hero there', async ({ page }) => {
  const errors = watchErrors(page);
  // A level 40 hero rich enough for the first mount, no automatic travel: the goal is the stables.
  await boot(page, { 'groupe-aleatoire-v4': { ...awaySave(1), level: 40, gold: 3_000_000, settings: { autoTravel: false, awayDungeons: false } } });
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible();
  // The game frozen while the summary is read: it plays on behind it, and the night could open the Town by itself meanwhile.
  await setSpeed(page, 0);
  await expect(sum).toContainText('À faire maintenant');
  const goal = sum.locator('[data-gid="mount"]');
  await expect(goal).toContainText('Monture :');
  await expect(goal.locator('button')).toHaveText('Aller aux écuries');
  // Everything is in view: the footer doesn't scroll away with the report.
  await expect(goal.locator('button')).toBeInViewport();
  await expect(page.locator('#offgo')).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/12-offline-goals.png` });
  // Still frozen for the click (issue #141): the ask (`townAsk`, sent at once by the click) is spent when the night opens the
  // Town (`shop.asked`), which shuts by itself `shopMs` later, about 11 s at ×1, so a loaded page could play past both
  // before a check read either. Two right answers: the hero is sent home for the stables, or, the Town already open (the
  // game reached the inn between the boot and the freeze), its window turns to the stables tab.
  await goal.locator('button').click();
  await expect(sum).toHaveCount(0);
  const asked = await page.evaluate(() => {
    const ga = (window as any).__ga;
    return ga.game.zone.shop ? `open on ${ga.UI.townTab}` : ga.game.zone.townAsk;
  });
  expect(['stables', 'open on stables']).toContain(asked);
  // ×2: the Town window then stays 4 s in view without an action (1 s at ×8).
  await setSpeed(page, 2);
  const town = page.locator('#wTown');
  await expect(town).toBeVisible({ timeout: 60_000 });
  await expect(town).toHaveAttribute('data-tab', 'stables');
  await setSpeed(page, 0);
  await page.screenshot({ path: `${SHOTS}/12-offline-goal-town.png` });
  expect(errors).toEqual([]);
});

test('plays battleground nights in the absence: one inside the cap, two past it, the summary holds a block each with its footer in view', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  // A level 60 warrior with a guild of 20, away 52 h: a night an hour in, one at hour 26 and one at hour 50, all past the 8 h road but for the first.
  const savedAt = Date.now() - 52 * H;
  const members = Array.from({ length: 20 }, (_, i) => ({
    name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 4 ? 'tank' : 'dps', level: 60, loyalty: 100,
    gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12,
  }));
  const events = [1, 26, 50].map((h, i) => {
    const at = savedAt + h * H;
    return { id: i + 1, kind: 'bg', raidId: '', bg: 'bg:3', at, tz: 0, weekId: isoWeekAt(at, 0) };
  });
  const save = {
    ...awaySave(52), level: 60, zone: 'zone:12', equipment: dollOf(CONTENT, 'Guerrier', 60, 'blue'), savedAt,
    guild: { founded: true, tier: 3, members }, calendar: { nextId: 4, events },
  };
  await boot(page, { 'groupe-aleatoire-v4': save });
  const sum = page.locator('#offsum');
  await expect(sum).toBeVisible({ timeout: 360_000 });
  await setSpeed(page, 0);
  await expect(sum).toContainText('Pendant ton absence (2 j 4 h)');
  const report = await page.evaluate(() => (window as any).__ga.offline);
  expect(report.nights.length, JSON.stringify(report.nights.map((n: any) => n.at))).toBe(3);
  expect(report.played).toBe(8 * H);
  await expect(sum.locator('.onight')).toHaveCount(3);
  await expect(sum.locator('.onight').first()).toContainText('Soirée JcJ : Arathi Basin');
  await expect(sum.locator('.onight').first()).toContainText('matchs');
  await expect(page.locator('#chat')).toContainText('3 soirées JcJ');
  // The footer stays in view however many blocks the report holds.
  await expect(sum.locator('.ofoot')).toBeInViewport();
  await expect(page.locator('#offgo')).toBeInViewport();
  await sum.locator('.onight').last().scrollIntoViewIfNeeded();
  await expect(page.locator('#offgo')).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/12-offline-nights.png` });
  await page.locator('#offgo').click();
  await expect(sum).toHaveCount(0);
  expect(errors).toEqual([]);
});
