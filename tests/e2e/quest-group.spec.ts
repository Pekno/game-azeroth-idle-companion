import { expect, test, type Page } from '@playwright/test';

/*
 * A group quest (issue #41, sim/quest-group.ts): the quest log lists it under « En attente », tagged « (Groupe) », and its middle well
 * « Chercher un groupe » calls the guild members online in; on the giver's frame a group quest too strong alone offers the same in its
 * first well, and the quest is taken with them. Elwynn's first quest is made a group quest on its elite (Hogger) for a level 4 hero, as
 * the unit tests do. The screenshots (35-quest-group-*) land in test-results/screens/. Any page error fails a test.
 */

const SHOTS = 'test-results/screens';

async function enter(page: Page): Promise<void> {
  const save = { v: 4, name: 'Testeur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 4, xp: 0, zone: 'zone:12', settings: { autoTravel: false }, savedAt: Date.now() };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    localStorage.setItem('groupe-aleatoire-v4', JSON.stringify(s));
    sessionStorage.setItem('e2e-seeded', '1');
  }, save);
  await page.goto('/?seed=42');
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

/**
 * Elwynn's first quest of the hero's made a group quest on the zone's elite, two guild members online, the quest put off (the log's
 * « En attente »), the hero between two steps of fights. Returns its name.
 */
async function groupQuest(page: Page): Promise<string> {
  return page.evaluate(() => {
    const ga = (window as any).__ga;
    const g = ga.game;
    const zd = g.zoneDef();
    const elite = zd.mobs.find((m: any) => m.rank === 'elite');
    const def = zd.quests.find((q: any) => !q.minRep && !q.prev?.length && (q.level ?? 1) <= 4 && q.side !== 'horde');
    Object.assign(def, { group: true, goals: [{ kind: 'kill', target: elite.id, count: 1 }] });
    for (const k of ['give', 'cost', 'lines']) delete def[k];
    const entry = Number(def.id.slice(6));
    const member = (name: string, cls: string, role: string) => ({ name, cls, race: 'humain', gender: 'f', role, level: 5, loyalty: 60, gs: 50, xp: 0, traits: [], online: true, nextToggle: 1e15, dkp: 0, pace: 1 });
    g.player.guild.members.push(member('Brisebouclier', 'Guerrier', 'tank'), member('Doucelumière', 'Prêtre', 'heal'));
    const z = g.zone;
    const fights = Array.from({ length: 9 }, () => ({ kind: 'fight' }));
    g.player.questsLater.push(entry);
    Object.assign(z, { track: [{ kind: 'fight', done: true }, ...fights], outing: 1, task: null, phase: 'wait', t: 0, event: null });
    g.touch('tracker', 'party', 'guild');
    return def.name as string;
  });
}

test('the quest log: a group quest waiting, « Chercher un groupe » calls the guild in and brings its giver back', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  const name = await groupQuest(page);
  await page.keyboard.press('l');
  const log = page.locator('#wQuest');
  await expect(log).toBeVisible();
  await expect(log.locator('.qwaithead')).toContainText('En attente (1)');
  const row = log.locator('.qr', { hasText: name });
  await expect(row).toContainText('(Groupe)');
  await row.click();
  await expect(log.locator('.qgrp')).toHaveText('Quête de groupe');
  await expect(log.locator('.qseek')).toContainText('2 membres de ta guilde en ligne');
  const seek = log.locator('[data-qseek]');
  await expect(seek).toHaveText('Chercher un groupe');
  await expect(page.locator('#tracker')).toContainText('En attente : 1 quête (dont 1 de groupe)');
  await page.screenshot({ path: `${SHOTS}/35-quest-group-log.png` });
  await seek.click();
  // The two members join for that quest, and its giver is on the next step: no longer waiting.
  const joined = await page.evaluate(() => (window as any).__ga.game.group.filter((m: any) => m.forQuest != null).map((m: any) => m.name));
  expect(joined.sort()).toEqual(['Brisebouclier', 'Doucelumière']);
  await expect(log.locator('.qwaithead')).toHaveCount(0);
  await expect(log.locator('.qr', { hasText: name })).toContainText('(Groupe)');
  await expect(log.locator('.qseek')).toContainText('Ton groupe est là pour cette quête.');
  await page.screenshot({ path: `${SHOTS}/35-quest-group-called.png` });
  expect(errors).toEqual([]);
});

test('the giver’s frame: a group quest too strong alone offers « Chercher un groupe », and is taken with them', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await enter(page);
  const name = await groupQuest(page);
  // Called in from the log (its giver placed on the next steps), then the group sent away so that the giver's frame meets the hero alone.
  await page.keyboard.press('l');
  await page.locator('#wQuest .qr', { hasText: name }).click();
  await page.locator('#wQuest [data-qseek]').click();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.group = g.group.filter((m: any) => m.forQuest == null);
    // The quest is no longer one put off: its giver meets the hero alone and offers it for the first time (a quest put off and still too strong is not
    // offered again by a giver, `questsReady`).
    g.player.questsLater = [];
    g.touch('party');
    (window as any).__ga.setSpeed(4);
  });
  const frame = page.locator('#wGiver');
  await expect(frame).toBeVisible({ timeout: 90_000 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await expect(frame.locator('.qt')).toHaveText(`${name} (Groupe)`);
  const seek = frame.locator('[data-gseek]');
  await expect(seek).toHaveText('Chercher un groupe');
  await expect(frame.locator('.qwarn')).toContainText('il faudrait un groupe');
  await page.screenshot({ path: `${SHOTS}/35-quest-group-giver.png` });
  await seek.click();
  // The quest is taken (it is in the log), and the giver's hub goes on to its next frame: another quest's, not this one's again.
  // (With the real walks a giver hands out only what stands within a hub's reach of the hero, #285: the frame goes on to another quest of the hub, or the step is done and the frame closes.)
  await expect.poll(async () => ((await frame.isVisible()) ? await frame.locator('.gvtext .qt').textContent() : null)).not.toBe(`${name} (Groupe)`);
  const state = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return { inLog: g.zone.log.map((t: any) => t.plan.name), group: g.group.filter((m: any) => m.forQuest != null).length };
  });
  expect(state.inLog).toContain(name);
  expect(state.group).toBe(2);
  await expect(page.locator('#tracker')).toContainText(`${name} (Groupe)`);
  // They walk in from town (the left), as the companion does.
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.screenshot({ path: `${SHOTS}/35-quest-group-taken.png` });
  expect(errors).toEqual([]);
});
