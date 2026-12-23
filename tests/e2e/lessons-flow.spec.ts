import { expect, test, type Page } from '@playwright/test';
import { TIP_IDS } from '../../src/save/sanitize/tips.ts';
import { STAGING } from './lessons/index.ts';
import { TIP_STILL_MS } from '../../src/ui/tips-model.ts';
import { boot, heroSave, inZone, setSpeed, watchErrors, SHOTS } from './playthrough/fixture.ts';

/*
 * When the lessons play (ui/app.ts tipsFrame, ui/tips-model.ts): a new hero's first ones (the quest giver's at its window, the
 * fight's by itself after the first fight), a window's at its first opening, the level's new buttons one at a time, and Aide's
 * replay. What each lesson shows is tests/e2e/lessons.spec.ts.
 * Every other spec runs with the lessons off (`navigator.webdriver`), which holds nothing back; this one turns them on with `?tips=1`.
 * The screenshots (lessons-flow-*) land in test-results/screens/. Any page error fails a test.
 */

const Q = '?seed=42&tips=1';
const tick = (page: Page) => page.evaluate(() => (window as any).__ga.game.tick as number);
const open = (page: Page) => page.evaluate(() => (window as any).__ga.tips.open as string | null);
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('azeroth-idle-v5') ?? '{}').tipsSeen as string[]);

/** A real mouse move: the player is present (an input in the last minute), as ui/app.ts reads it. */
async function present(page: Page): Promise<void> {
  await page.mouse.move(40, 40);
  await page.mouse.move(60, 70);
}

/** Waits for a lesson to come up by itself, the player present all along. */
async function lessonUp(page: Page, timeout: number): Promise<void> {
  await expect(async () => {
    await present(page);
    // (The pointer rests between two moves: no lesson opens under one that moves.)
    await expect(page.locator('#tourVeil')).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout, intervals: [100] });
}

/** The lessons of the windows held back at level 1: one seen brings its button, with its spotlight. */
const HELD = /^(wTalent|wLfg|wGuild|wAch)/;

/**
 * Leaves only the lessons `keep` matches to play: the others count as seen, and one already on screen is closed.
 * The held-back windows' own stay unseen (they play at their window, which is not there).
 */
async function only(page: Page, keep: RegExp): Promise<void> {
  await page.evaluate((ids) => {
    for (const id of ids) (window as any).__ga.tips.seen.add(id);
  }, TIP_IDS.filter((id) => !keep.test(id) && !HELD.test(id)));
  if (await page.locator('#tourVeil').count()) await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
}

/** No lesson comes up for `s` seconds, the player present. */
async function quiet(page: Page, s: number): Promise<void> {
  for (let i = 0; i < Math.ceil(s / 1.5); i++) {
    await present(page);
    await page.waitForTimeout(1500);
    expect(await open(page)).toBeNull();
  }
}

test.describe.configure({ mode: 'serial' });

test('a new hero: the quest giver’s lesson at its window, then the fight’s by itself, the game held, Escape closes one', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave() }, Q);
  await inZone(page);
  // (A stranger of the road may invite the hero before the first quest giver, with that popup's own lesson: this seed's does. Left out here.)
  await only(page, /^(quests|combat)$/);
  await setSpeed(page, 8);
  // The first thing the game shows is a quest giver's window: its lesson plays on it, at once.
  await lessonUp(page, 60_000);
  expect(await open(page)).toBe('quests');
  await expect(page.locator('#wGiver')).toBeVisible();
  await expect(page.locator('#tipHold')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/lessons-flow-first.png` });
  const held = await tick(page);
  await page.waitForTimeout(2000);
  expect(await tick(page)).toBe(held);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await expect(page.locator('#gamemenu')).toBeHidden();
  await expect(page.locator('#tipHold')).toBeHidden();
  await expect.poll(() => tick(page), { timeout: 10_000 }).toBeGreaterThan(held);
  expect(await saved(page)).toEqual(['quests']);
  // The hero plays on, and the fight's lesson comes as the first monster is engaged, before a kill.
  await lessonUp(page, 200_000);
  expect(await open(page)).toBe('combat');
  expect(await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return [!!g.zone.fight, g.player.stats.kills ?? 0];
  })).toEqual([true, 0]);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/lessons-flow-first-fight.png` });
  // « Suivant » to the end reads it; it is seen like a skipped one.
  for (let i = 0; i < 6 && (await page.locator('#tourVeil').count()); i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(700);
  }
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  expect(await saved(page)).toEqual(['combat', 'quests']);
  expect(errors).toEqual([]);
});

test('a new hero’s screen: six micro buttons, the tracker without its foot, a locked window’s key says when it comes', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave() }, Q);
  await inZone(page);
  await setSpeed(page, 0);
  // (Every lesson but the held-back windows' and the tracker's behind them: a seen one would bring its window.)
  await only(page, /^(wTalent|wLfg|wGuild|wAch|tracker)/);
  await expect(page.locator('#micro .mbtn')).toHaveCount(6);
  await expect(page.locator('#tracker')).not.toContainText('Provisions');
  await page.keyboard.press('i');
  await expect(page.locator('#wLfg')).toBeHidden();
  await expect(page.locator('#chat')).toContainText('Recherche de groupe : au niveau 10');
  await page.screenshot({ path: `${SHOTS}/lessons-flow-level-1.png` });
  // The tracker's foot comes with its lesson, at its level and once a quest is followed: never unexplained.
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.player.level = 3;
    ga.game.touch('hud', 'tracker');
  });
  await page.waitForTimeout(1000);
  await expect(page.locator('#tracker')).not.toContainText('Provisions');
  await setSpeed(page, 8);
  await lessonUp(page, 100_000);
  expect(await open(page)).toBe('tracker');
  await expect(page.locator('#tracker')).toContainText('Provisions');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await expect(page.locator('#tracker')).toContainText('Provisions');
  expect(errors).toEqual([]);
});

test('a window’s lesson plays the first time the window opens, on the window, and only once', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave() }, Q);
  await inZone(page);
  await setSpeed(page, 0);
  await only(page, /^wSpell$/);
  // No lesson opens under a pointer on its way somewhere (a click about to land would be taken): it waits for the pointer to rest.
  // Timed in the page, since a slow round trip is a rest: how long the pointer had been still when the lesson came up.
  await page.evaluate(() => {
    let moved = -Infinity;
    // (A layout that changes under a still pointer sends a move of nothing: the game does not count it either.)
    window.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) moved = performance.now(); }, true);
    new MutationObserver((_, o) => {
      if (!document.getElementById('tourVeil')) return;
      (window as any).__still = performance.now() - moved;
      o.disconnect();
    }).observe(document.getElementById('screen')!, { childList: true, subtree: true });
  });
  // (Several moves before the key: a page's first one has no movement, and the pointer would count as never moved.)
  await page.mouse.move(300, 300, { steps: 5 });
  await page.keyboard.press('k');
  await expect(page.locator('#wSpell')).toBeVisible();
  await page.mouse.move(700, 300, { steps: 60 });
  await lessonUp(page, 10_000);
  expect(await page.evaluate(() => (window as any).__still as number)).toBeGreaterThanOrEqual(TIP_STILL_MS);
  expect(await open(page)).toBe('wSpell');
  // Escape closes the lesson, not the window the player opened.
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await expect(page.locator('#wSpell')).toBeVisible();
  expect(await saved(page)).toContain('wSpell');
  await page.keyboard.press('Escape');
  await expect(page.locator('#wSpell')).toBeHidden();
  await page.keyboard.press('k');
  await expect(page.locator('#wSpell')).toBeVisible();
  await quiet(page, 2);
  expect(errors).toEqual([]);
});

test('the level’s new buttons appear one at a time, each named, and the finder’s lesson plays when it is opened', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave() }, Q);
  await inZone(page);
  const micro = (id: string) => page.locator(`#micro [data-w="${id}"]`);
  // The hero reaches the level, every lesson but the group's and the guild's behind them.
  await only(page, /^(wTalent|wLfg|wGuild)/);
  for (const id of ['wTalent', 'wLfg', 'wGuild']) await expect(micro(id)).toHaveCount(0);
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.player.level = 10;
    ga.game.touch('hud', 'party');
  });
  // The screen dims round the new button and one bubble names it, the game held until « Compris »: no lesson is open.
  const bubble = page.locator('#tourBubble');
  await lessonUp(page, 90_000);
  await expect(bubble).toContainText('Nouveau');
  await expect(bubble).toContainText('Talents (N) : un point à placer à chaque niveau.');
  expect(await open(page)).toBeNull();
  await expect(micro('wTalent')).toHaveClass(/fresh/);
  const held = await tick(page);
  await page.waitForTimeout(600);
  expect(await tick(page)).toBe(held);
  await page.screenshot({ path: `${SHOTS}/lessons-flow-reveal.png` });
  await page.locator('#tourNext').click();
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  // One at a time: the finder's button is not there yet.
  await page.waitForTimeout(5000);
  await expect(micro('wLfg')).toHaveCount(0);
  await lessonUp(page, 120_000);
  await expect(bubble).toContainText('Recherche de groupe (I)');
  await expect(micro('wLfg')).toHaveCount(1);
  await expect(micro('wGuild')).toHaveCount(0);
  await page.locator('#tourNext').click();
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  // Opening the new window plays its lesson, and the button glows no more.
  await setSpeed(page, 0);
  await page.keyboard.press('i');
  await expect(page.locator('#wLfg')).toBeVisible();
  await lessonUp(page, 10_000);
  expect(await open(page)).toBe('wLfg');
  await expect(micro('wLfg')).not.toHaveClass(/fresh/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the profile’s lesson waits behind the member’s, one at a time', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': STAGING['wGuild.member'].save() }, Q);
  await inZone(page);
  await setSpeed(page, 0);
  // Only the two stay unseen (`only` keeps the guild's held-back ones, so they are marked here).
  await page.evaluate((ids) => {
    for (const id of ids) (window as any).__ga.tips.seen.add(id);
  }, TIP_IDS.filter((id) => id !== 'wGuild.member' && id !== 'wInspect.profile'));
  if (await page.locator('#tourVeil').count()) await page.keyboard.press('Escape');
  await page.keyboard.press('o');
  await page.locator('#wGuild .grow[data-gsel]').first().click();
  await expect(page.locator('#wGuild [data-inspect-tab="profile"]')).toBeAttached();
  await lessonUp(page, 20_000);
  expect(await open(page)).toBe('wGuild.member');
  await page.keyboard.press('Escape');
  await lessonUp(page, 20_000);
  expect(await open(page)).toBe('wInspect.profile');
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await expect(page.locator('#wInspect')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a popup that waits on the player stays live under its lesson: a click beside it flashes « Suivant », one on its button presses it', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': STAGING.group.save() }, Q);
  await inZone(page);
  // A stranger's invitation, the game frozen, and its lesson over it.
  await STAGING.group.stage!(page);
  if (!(await page.locator('#tourVeil').count())) expect(await page.evaluate(() => (window as any).__ga.lesson('group', false))).toBe(true);
  await expect(page.locator('#tourVeil')).toBeVisible();
  const middle = async (sel: string): Promise<{ x: number; y: number }> => {
    const b = (await page.locator(sel).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  // The dimmed scene takes no click: the lesson stays, the invitation too.
  await page.mouse.click(40, 300);
  await expect(page.locator('#tourVeil')).toBeVisible();
  expect(await page.evaluate(() => !!(window as any).__ga.game.zone.invite)).toBe(true);
  // « Accepter », under the veil: the lesson steps aside (seen) and the hero joins.
  const at = await middle('#zacc');
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await page.waitForFunction(() => !(window as any).__ga.game.zone.invite);
  expect(await page.evaluate(() => (window as any).__ga.tips.seen.has('group'))).toBe(true);
  expect(errors).toEqual([]);
});

test('Aide lists the lessons, replays one on the real controls and comes back; its box and « Tout revoir »', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': heroSave() }, Q);
  await inZone(page);
  await setSpeed(page, 0);
  // (Every lesson but the held-back windows' and the tracker's behind them: a seen one would bring its window.)
  await only(page, /^tracker$/);
  await page.locator('#micro [data-w="wHelp"]').click();
  const help = page.locator('#wHelp');
  await expect(help).toBeVisible();
  await expect(help.locator('[data-hsel]')).toHaveCount(TIP_IDS.length);
  await expect(help.locator('.hth')).toHaveCount(5);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/lessons-flow-aide.png` });
  // A lesson of a window this hero has not unlocked says so, and cannot be replayed.
  await help.locator(`[data-hsel="${TIP_IDS.indexOf('wLfg')}"]`).click();
  await expect(help.locator('.hst')).toContainText('Pas encore ouverte');
  await expect(help.locator('.qpb', { hasText: 'Rejouer' })).toHaveAttribute('aria-disabled', 'true');
  // « Rejouer »: Aide steps aside, the lesson plays, Aide comes back.
  await help.locator('[data-hsel="0"]').click();
  await expect(help.locator('.hst')).toContainText('Déjà vue');
  await help.locator('[data-hplay]').click();
  await expect(page.locator('#tourVeil')).toBeVisible();
  await expect(help).toBeHidden();
  expect(await open(page)).toBe(TIP_IDS[0]);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tourVeil')).toHaveCount(0);
  await expect(help).toBeVisible();
  // The box switches the lessons' own moments off, on the roster, and nothing is held back any more.
  await help.locator('#tipsOn').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('azeroth-idle-v5') ?? '{}').tipsOff)).toBe(true);
  await expect(page.locator('#micro .mbtn')).toHaveCount(9);
  // « Tout revoir » forgets what was seen.
  await help.locator('[data-tipreset]').click();
  await expect(help.locator('.hst')).toContainText('Pas encore vue');
  expect(await saved(page)).toEqual([]);
  expect(errors).toEqual([]);
});
