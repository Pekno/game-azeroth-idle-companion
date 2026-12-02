import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { watchErrors, SHOTS } from './playthrough/fixture.ts';

test('sprite workshop', async ({ page }) => {
  const errors = watchErrors(page);
  test.setTimeout(120_000);
  const go = (hash: string) => page.evaluate((h) => (window as any).__ws.go(h), hash);
  await page.goto('/workshop.html');

  // Characters: a canvas per real race and class pair, every one in the same box.
  await expect(page.locator('#grid canvas')).toHaveCount(40);
  await expect(page.locator('#grid canvas').first()).toBeVisible();
  const boxes = await page.locator('#grid canvas').evaluateAll((cs) => [...new Set(cs.map((c) => `${(c as HTMLCanvasElement).width}x${(c as HTMLCanvasElement).height}`))]);
  expect(boxes).toHaveLength(1);
  await page.selectOption('.pose', 'strike');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/11-workshop-characters.png` });
  // A hero picked in the grid opens in its own view, with its pills; the grid is a click back.
  await page.locator('#grid .cell[data-pair="troll.Mage"]').click();
  await expect(page.locator('#grid')).toBeHidden();
  await expect(page.locator('.htitle')).toContainText('troll.Mage.m');
  for (const pill of ['mounts', 'fx', 'poses']) {
    await page.locator(`.pills a[data-pill="${pill}"]`).click();
    await expect(page.locator(`.hero .sub-${pill} canvas`).first()).toBeVisible();
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/11-workshop-hero.png` });
  // A mage has no companions pill; a hunter picked from the hero view has one (the pet), a druid its forms.
  await expect(page.locator('.pills a[data-pill="companions"]')).toHaveCount(0);
  await page.selectOption('.hcls', 'Chasseur');
  await expect(page.locator('.htitle')).toContainText('troll.Chasseur.m');
  await expect(page.locator('.pills a[data-pill="companions"]')).toHaveCount(1);
  await page.locator('.hhead .back').click();
  await expect(page.locator('#grid')).toBeVisible();
  await go('characters/tauren.Druide.m/companions');
  await expect(page.locator('.hero .sub-companions canvas').first()).toBeVisible();

  // Spell effects: a spell frozen in flight, its reference line naming the pixelfx files it started.
  await go('characters/troll.Mage.m/fx/Frostbolt');
  await expect(page.locator('.fxrow.on .fxname')).toHaveText('Frostbolt');
  await page.evaluate(() => (window as any).__ws.fx().seek(2000));
  await expect(page.locator('.fxrefline')).toContainText('spell 116');
  // Every frost cast gathers the client's own ice at the hand (ice_precast_med_hand).
  await expect(page.locator('.fxrefline')).toContainText('classic/ice-hand');
  await page.screenshot({ path: `${SHOTS}/11-workshop-fx.png` });

  // Assets: one search by name or id over every kind, a result opens in full.
  await go('assets');
  await page.fill('#tab-assets .as-q', 'murloc');
  await expect(page.locator('#tab-assets .as-grid .cell').first()).toContainText('Murloc');
  await expect(page.locator('#tab-assets .as-grid .cell').nth(10)).toBeVisible();
  await page.locator('#tab-assets .as-grid .cell').first().click();
  await expect(page.locator('#tab-assets .as-detail')).toContainText('Murloc');
  await expect(page.locator('#tab-assets .as-detail canvas').first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/11-workshop-assets.png` });
  await page.fill('#tab-assets .as-q', 'npc:46');
  // One creature, a cell for each of its looks (its models, in its weapons: issue #19).
  const looks = page.locator('#tab-assets .as-grid .cell');
  await expect.poll(() => looks.count()).toBeLessThan(10);
  await expect(looks.first()).toBeVisible();
  const names = await looks.allTextContents();
  expect(names.length).toBeLessThan(10);
  for (const t of names) expect(t).toContain('Murloc Forager');
  await page.fill('#tab-assets .as-q', 'copper vein');
  await expect(page.locator('#tab-assets .as-grid .cell').first()).toBeVisible();

  // Zones: a zone's road goes by under a walker, its Town street, a dungeon's room on a pull, its map.
  await go('zones/zone:12/road');
  await expect(page.locator('.zn-title')).toContainText('zone:12');
  const road = () => page.locator('.zn-canvas').evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const before = await road();
  await page.waitForTimeout(600);
  expect(await road()).not.toBe(before);
  await page.locator('.zn-group button', { hasText: /^Mount$/ }).click();
  await expect(page.locator('.zn-group button.on', { hasText: /^Mount$/ })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/11-workshop-zones.png` });
  await go('zones/zone:12/town');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/11-workshop-town.png` });
  await go('zones/dungeon:389/room?mode=pulls&pull=2');
  await expect(page.locator('.zn-caption')).toContainText('Pull 2 /');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/11-workshop-dungeon.png` });
  await go('zones/dungeon:389/map');
  await page.waitForTimeout(200);

  // Dungeons: every floor large with its numbered route, the stairs and the stops list; Play walks a marker along it.
  await go('dungeons/dungeon:36');
  await expect(page.locator('#tab-dungeons .dg-title')).toContainText('The Deadmines');
  await expect(page.locator('#tab-dungeons .dg-floor')).toHaveCount(2);
  // The monsters' spawns come from the dev server only: served from a build the tab says so and nothing breaks.
  await expect(page.locator('#tab-dungeons .dg-gv', { hasText: 'Monsters' }).locator('input')).toBeChecked();
  await expect(page.locator('#tab-dungeons .dg-mobs')).toContainText('Monsters unavailable');
  await expect(page.locator('#tab-dungeons .dg-stops li').first()).toContainText('Entrance');
  await page.locator('#tab-dungeons .dg-stops li').nth(2).hover();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/11-workshop-dungeons-deadmines.png`, fullPage: true });
  await page.locator('#tab-dungeons .dg-play').click();
  await page.locator('#tab-dungeons .dg-group button', { hasText: '×16' }).click();
  await page.waitForTimeout(1200);
  await expect(page.locator('#tab-dungeons .dg-floor.now')).toHaveCount(1);
  // Edit route (issue #231): the instance opens as its entrance, bosses and chest; a click on a line adds a step (dragged off the line the walk
  // grows, the step panel opens), undo, a boss moved down in the list, revert; nothing is saved (a build has no dev server: no monsters to pull).
  const route = (JSON.parse(readFileSync('src/content/world.json', 'utf8')) as { dungeons: Array<{ id: string; layout: { route: Array<{ x: number; y: number; f: number; t?: string }> } }> }).dungeons.find((d) => d.id === 'dungeon:36')!.layout.route;
  const [start, firstBoss] = route.filter((n) => n.t === 'start' || n.t === 'boss');
  expect(firstBoss.f).toBe(start.f);
  await page.locator('#tab-dungeons .dg-editbtn').click();
  await expect(page.locator('#tab-dungeons .dg-edit')).toBeVisible();
  await expect(page.locator('#tab-dungeons .dg-mark')).toContainText('not drawn yet');
  await expect(page.locator('#tab-dungeons .dg-stops li')).toHaveCount(route.filter((n) => n.t === 'start' || n.t === 'boss' || n.t === 'chest').length);
  const walk0 = await page.locator('#tab-dungeons .dg-walk').textContent();
  const cv = page.locator('#tab-dungeons .dg-cv').first();
  await cv.scrollIntoViewIfNeeded();
  const box = (await cv.boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + (x / 300) * box.width, y: box.y + (y / 200) * box.height });
  const from = at((start.x + firstBoss.x) / 2, (start.y + firstBoss.y) / 2);
  const to = { x: from.x, y: from.y + 60 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 30, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#tab-dungeons .dg-mark')).toContainText('unsaved');
  await expect(page.locator('#tab-dungeons .dg-walk')).not.toHaveText(walk0!);
  await expect(page.locator('#tab-dungeons .dg-step')).toBeVisible();
  await expect(page.locator('#tab-dungeons .dg-stops li .dg-mv button').first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/11-workshop-dungeons-edit.png`, fullPage: true });
  await page.keyboard.press('Control+z');
  await expect(page.locator('#tab-dungeons .dg-walk')).toHaveText(walk0!);
  await page.locator('#tab-dungeons .dg-stops li').nth(1).locator('.dg-mv button').nth(1).click();
  await expect(page.locator('#tab-dungeons .dg-mark')).toContainText('unsaved');
  await page.locator('#tab-dungeons .dg-edit button', { hasText: 'Revert' }).click();
  await expect(page.locator('#tab-dungeons .dg-mark')).toContainText('not drawn yet');
  await expect(page.locator('#tab-dungeons .dg-walk')).toHaveText(walk0!);
  await page.locator('#tab-dungeons .dg-editbtn').click();
  await go('dungeons/raid:409');
  await expect(page.locator('#tab-dungeons .dg-title')).toContainText('Molten Core');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/11-workshop-dungeons-moltencore.png`, fullPage: true });

  // Scenes: the login's, then a race's with its hero.
  await go('scenes');
  await expect(page.locator('.sc-cv')).toBeVisible();
  await page.locator('.sc-pick a').nth(1).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/11-workshop-scenes.png` });
  expect(errors).toEqual([]);
});
