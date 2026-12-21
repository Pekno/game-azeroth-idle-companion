import { expect } from '@playwright/test';
import { SHOTS, closeOpen, setSpeed, type Ctx } from '../fixture.ts';

export async function dungeonQueue(ctx: Ctx): Promise<void> {
  const { page } = ctx;
  // Queue from the finder (a mage can only be DPS); the eye's menu and tooltip.
  await page.keyboard.press('i');
  await expect(page.locator('#wLfg .ftitle')).toHaveText('Donjons et raids');
  await expect(page.locator('#roles [data-r="tank"]')).toHaveClass(/\bno\b/);
  await expect(page.locator('#roles [data-r="dps"]')).toHaveClass(/\bon\b/);
  await page.locator('#find').click();
  await expect(page.locator('#wLfg')).toBeHidden();
  await expect(page.locator('#qpill')).toBeVisible();
  // (The game frozen while the eye is read: at x8 a loaded machine saw the proposal come over it.)
  await setSpeed(page, 0);
  // The eye: hover for the tooltip, right click for the menu that leaves the queue, left click for the finder.
  await page.locator('#qbtn').hover();
  await expect(page.locator('#tip')).toContainText('Clic droit : quitter la file');
  await page.locator('#qbtn').click({ button: 'right' });
  await expect(page.locator('#unitMenu .umh')).toHaveText("File d'attente");
  await expect(page.locator('#unitMenu .umi')).toHaveText(['Quitter la file', 'Annuler']);
  await page.locator('#unitMenu .umi', { hasText: 'Annuler' }).click();
  await expect(page.locator('#unitMenu')).toBeHidden();
  await page.locator('#qbtn').click();
  await expect(page.locator('#wLfg')).toBeVisible();
  await expect(page.locator('#wLfg .cat[data-c="dj"]')).toHaveClass(/\bon\b/);
  await closeOpen(page);
  await setSpeed(page, 8);

  // Proposal (a stranger may refuse once: accept again until the map shows). It lasts 40 s of game, 5 s at x8: the game
  // is frozen in the page on the frame it shows, since a loaded runner can take longer than that to see it, shoot it and click
  // (the queue was lost unanswered, and the map never came).
  const pin = page.locator('#pin');
  const dmap = page.locator('#mapf');
  await expect(async () => {
    const asked = await page.evaluate(() => new Promise<boolean>((done) => {
      const ga = (window as any).__ga;
      const end = performance.now() + 5000;
      const look = (): void => {
        const q = ga.game.queue;
        if (q?.phase === 'prop' && !q.meReady) {
          ga.setSpeed(0);
          done(true);
        } else if (ga.game.run || performance.now() > end) done(false);
        else requestAnimationFrame(look);
      };
      look();
    }));
    if (asked) {
      await expect(pin).toHaveText('Entrer');
      await page.screenshot({ path: `${SHOTS}/03-proposal.png` });
      await pin.click();
      await setSpeed(page, 8);
    }
    await expect(dmap).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 180_000, intervals: [250] }); // sized for a loaded runner: the queue's wait and a refusal's re-queue run at game speed
  // One of the world's dungeons of the hero's level.
  const dungeon = await page.evaluate(() => (window as any).__ga.game.run.dungeon.id as string);
  expect(['dungeon:389', 'dungeon:36', 'dungeon:43']).toContain(dungeon);
  // Past the teleport's flash: the dungeon's map.
  await expect(page.locator('#tp')).toBeHidden({ timeout: 10_000 });
  await page.screenshot({ path: `${SHOTS}/04-dungeon.png` });
  // The items' tooltips show in a dungeon too (the outing bar, hidden there, took every tooltip away each frame).
  await page.keyboard.press('c');
  await page.locator('#wChar [data-slot="weapon"] img[data-tip]').hover();
  await expect(page.locator('#tip')).toBeVisible();
  await expect(page.locator('#tip')).toContainText('dégâts par seconde');
  await closeOpen(page);

  // Inspect (right click on a teammate's frame): the paper doll of a stranger, read-only, on their real items. The hero's own
  // window is untouched, and nothing is sent: the stranger's gear is read, not made.
  const inspect = page.locator('#wInspect');
  await expect(page.locator('#party .pf:not(.pet)').first()).toBeVisible({ timeout: 30_000 });
  const frame = page.locator('#party .pf:not(.pet)').first();
  const mateName = (await frame.locator('.pfn .nm').textContent())!;
  await frame.locator('.pfn').hover();
  await expect(page.locator('#tip')).toContainText('Clic droit : menu');
  // A stranger's mastery is hidden: « ? » and what they say of themselves.
  await expect(page.locator('#tip')).toContainText(/Maîtrise JcE : \? · «/);
  await frame.locator('.pfn').click({ button: 'right' });
  // The client's unit popup: the name, Inspecter, Profil, the exclusion (a vote in a dungeon), Annuler.
  await expect(page.locator('#unitMenu')).toBeVisible();
  await expect(page.locator('#unitMenu .umh')).toHaveText(mateName);
  await expect(page.locator('#unitMenu .umi')).toHaveText(['Inspecter', 'Profil', 'Exclure du groupe', 'Annuler']);
  await page.screenshot({ path: `${SHOTS}/04-dungeon-menu.png` });
  await page.locator('#unitMenu .umi', { hasText: 'Inspecter' }).click();
  await expect(inspect).toBeVisible();
  await expect(inspect).toHaveClass(/fwin/);
  await expect(inspect.locator('.ftitle')).toHaveText(mateName);
  await expect(inspect.locator('.clevel')).toContainText('de niveau');
  expect(await inspect.locator('.dslot:not(.empty):not(.off)').count()).toBeGreaterThan(4);
  await expect(inspect.locator('.cstats')).toContainText('Niv. d’objet');
  await expect(inspect.locator('.cstats')).toContainText('Score');
  // Nothing of the hero's window that changes state.
  await expect(inspect.locator('[data-act]')).toHaveCount(0);
  await inspect.locator('.dslot:not(.empty):not(.off) img[data-tip]').first().hover();
  await expect(page.locator('#tip')).toBeVisible();
  await expect(page.locator('#tip')).not.toContainText('Prix de vente');
  await page.screenshot({ path: `${SHOTS}/04-dungeon-inspect.png` });
  // The Talents tab under the frame: their build, read-only, with the talent tooltip on hover.
  await expect(inspect.locator('.cstats .cs')).toHaveCount(13);
  await inspect.locator('[data-itab="talents"]').click();
  await expect(inspect.locator('.ttree')).toBeVisible();
  await expect(inspect.locator('.tpts')).toContainText('Talents :');
  await expect(inspect.locator('.tnode.go')).toHaveCount(0);
  await expect(inspect.locator('[data-itree]')).toHaveCount(3);
  await inspect.locator('.tnode').first().hover();
  await expect(page.locator('#tip')).toContainText('Rang');
  await expect(page.locator('#tip')).not.toContainText('Clic');
  await page.screenshot({ path: `${SHOTS}/04-dungeon-inspect-talents.png` });
  await inspect.locator('[data-itab="doll"]').click();
  await expect(inspect.locator('.cstats')).toBeVisible();
  await page.mouse.move(5, 5);
  await inspect.locator('[data-inspect-close]').click();
  await expect(inspect).toBeHidden();

  // « Profil »: the member pane's blocks for a stranger, in a small window left of Inspect so both can be open together. No mastery, only « ? » and their words.
  const profile = page.locator('#wProfile');
  await frame.locator('.pfn').click({ button: 'right' });
  await page.locator('#unitMenu .umi', { hasText: 'Profil' }).click();
  await expect(profile).toBeVisible();
  await expect(profile.locator('.strh')).toContainText(mateName);
  await expect(profile.locator('.pstat', { hasText: 'Maîtrise JcE' })).toHaveText(/Maîtrise JcE\s*\?/);
  await expect(profile).toContainText(/Dit d(e lui|’elle)-même : «/);
  await expect(profile).toContainText('Avec toi');
  await expect(profile).toContainText('Recrutement');
  await expect(profile).toContainText('Étiquettes');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: `${SHOTS}/04-dungeon-profile.png` });
  await profile.locator('[data-profile-inspect]').click();
  await expect(inspect).toBeVisible();
  await expect(profile).toBeVisible();
  const boxes = await page.evaluate(() => {
    const K = document.getElementById('screen')!.getBoundingClientRect().width / document.getElementById('screen')!.offsetWidth;
    const r = (id: string) => { const b = document.getElementById(id)!.getBoundingClientRect(); return { l: b.left / K, r: b.right / K }; };
    return { profile: r('wProfile'), inspect: r('wInspect') };
  });
  expect(boxes.profile.r).toBeLessThanOrEqual(boxes.inspect.l + 0.5);
  await page.screenshot({ path: `${SHOTS}/04-dungeon-profile-inspect.png` });
  await inspect.locator('[data-inspect-close]').click();
  await profile.locator('.strf [data-profile-close]').click();
  await expect(profile).toBeHidden();

  // A fight turns the dungeon to side view (the map's frame steps aside), then back to the map.
  await expect.poll(() => page.evaluate(() => {
    const r = (window as any).__ga.game.run;
    return r?.mode === 'fight' && r.fight.t > 5000 && !r.fight.combat.over;
  }), { timeout: 240_000, intervals: [30] }).toBe(true);
  await expect(dmap).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/04-dungeon-fight.png` });
  // The tracker's lines explain themselves, as in a raid: the game's tooltip, which outlives the block's redraws.
  const patience = await page.evaluate(() => {
    const r = [...document.querySelectorAll('#tracker .ti')].find((el) => el.textContent!.includes('Patience'))!.getBoundingClientRect();
    return { x: r.x + 20, y: r.y + r.height / 2 };
  });
  await page.mouse.move(patience.x, patience.y);
  await expect(page.locator('#tip')).toContainText('vote pour t’exclure');
  await page.waitForTimeout(600);
  await expect(page.locator('#tip')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/04-dungeon-tracker-tip.png` });
  await page.mouse.move(5, 5);
  await expect(page.locator('#tip')).toBeHidden();
  // The DPS meter under the tracker: a row a member, the hero's highlighted, the damage and the rate; the « Soins » tab.
  const meter = page.locator('#meter');
  await expect(meter).toBeVisible();
  await expect(meter.locator('.mr')).toHaveCount(5);
  await expect(meter.locator('.mr.me .mn')).toHaveText('Toi');
  await expect(meter.locator('.mr .mv').first()).toContainText('/s');
  await page.screenshot({ path: `${SHOTS}/04-dungeon-meter.png` });
  await meter.locator('[data-mt="heal"]').click();
  await expect(meter.locator('[data-mt="heal"]')).toHaveClass(/\bon\b/);
  await meter.locator('[data-mt="dmg"]').click();
  ctx.dmap = dmap;
}
