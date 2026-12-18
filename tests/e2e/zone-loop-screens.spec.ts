import { test, expect, type Page } from '@playwright/test';
import { boot, H, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The zone loop's screens (issue #339, step 4): the quests filed by where each one's next step is worked (the tracker, the quest log, a step the dump gives no place), the outing bar and the
 * tracker during a trip with its stages (a flight through two lines, the wait at the pier, the crossing), the world map's flight masters known and not, and the offline summary's travel.
 * Looked at in `zone-loop-<screen>-<w>.png`.
 */

test.use({ deviceScaleFactor: 2 });

const save = (over: Record<string, unknown> = {}) => heroSave({ name: 'Voyageur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null, ...over });

/** The route a zone change plays: the walk to the master, a flight through two lines (one stop), the wait at the pier and the crossing. */
const LEGS = [
  { kind: 'walk', ms: 25_000, from: 'Sentinel Hill', to: 'Stormwind City' },
  { kind: 'fly', ms: 150_000, from: 'Stormwind City', to: 'Ironforge', fare: 1500, learn: [] },
  { kind: 'fly', ms: 120_000, from: 'Ironforge', to: 'Menethil Harbor', fare: 900 },
  { kind: 'wait', ms: 60_000, from: 'Menethil Harbor', to: 'Auberdine', by: 'ship', transport: 'transport:test', dockAt: 40_000 },
  { kind: 'ride', ms: 90_000, from: 'Menethil Harbor', to: 'Auberdine', by: 'ship', transport: 'transport:test' },
];

async function onTrip(page: Page, into: number): Promise<void> {
  await page.evaluate(([legs, into]) => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    z.travel = { to: g.content.zones.find((q: any) => q.name === 'Darkshore').id, route: { ms: legs.reduce((s: number, l: any) => s + l.ms, 0), fare: 2400, paid: true, legs } };
    z.walk = 0;
    z.phase = 'travel';
    z.t = 2500 + 3500 + into;
    g.touch('tracker');
  }, [LEGS, into] as const);
}

async function settle(page: Page, ms = 700): Promise<void> {
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.waitForTimeout(ms);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(150);
}

/**
 * The world map's panel and strip, as laid out (issue #356): the zone list's viewport holds at least six rows, the picked zone's detail holds
 * its checkbox and its button without scrolling, the caption strip stays inside the frame's width and under the picture (the map canvas is not covered).
 */
async function expectLaidOut(page: Page): Promise<void> {
  const m = await page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const list = box('#wMap .mside .qscroll');
    const row = document.querySelector('#wMap .mz')!.getBoundingClientRect().height;
    const b = document.querySelector('#wMap .mzb') as HTMLElement;
    const side = box('#wMap .mside');
    const auto = box('#wMap .mzauto');
    const strip = box('#wMap .wmstrip');
    const frame = box('#wMap .ufr');
    const cv = box('#wmapc');
    const el = document.querySelector('#wMap .wmstrip') as HTMLElement;
    return { rows: Math.floor((list.height + 0.5) / row), scrolls: b.scrollHeight > b.clientHeight + 1, autoIn: auto.top >= side.top && auto.bottom <= side.bottom, stripIn: strip.left >= frame.left - 1 && strip.right <= frame.right + 1, stripBelow: strip.top >= cv.bottom, stripEnd: strip.bottom <= side.bottom + 1, over: strip.bottom - side.bottom, wide: el.scrollWidth <= el.clientWidth + 1 };
  });
  expect(m.rows).toBeGreaterThanOrEqual(6);
  expect(m.scrolls).toBe(false);
  expect(m.autoIn).toBe(true);
  expect(m.stripIn).toBe(true);
  expect(m.stripBelow).toBe(true);
  expect(m.stripEnd, `over ${m.over}`).toBe(true);
  expect(m.wide).toBe(true);
}

for (const w of [1152, 1512]) {
  test(`the quests by where they are worked next, then the trip with its stages, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await inZone(page);
    // Play until the log holds a few quests.
    await page.evaluate(() => (window as any).__ga.setSpeed(8));
    await page.waitForFunction(() => (window as any).__ga.game.zone.log.length >= 3, null, { timeout: 180_000, polling: 100 });
    await page.evaluate(() => (window as any).__ga.setSpeed(0));
    // One quest's steps stand in Darkshore, one has no place the dump knows: the tracker says where each is worked.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const [a, b] = g.zone.log.slice(-2);
      const away = g.content.zones.find((q: any) => q.name === 'Darkshore').id;
      const spot = [100, 100, 10, 1];
      a.plan.def = { ...a.plan.def, goals: (a.plan.def.goals ?? []).map((x: any) => ({ ...x, at: [{ zone: away, at: [spot] }] })), at: { ...a.plan.def.at, ender: [{ zone: away, at: [spot] }] } };
      b.plan.def = { ...b.plan.def, goals: (b.plan.def.goals ?? []).map((x: any) => ({ ...x, at: undefined })), at: undefined };
      g.touch('tracker');
    });
    await page.waitForTimeout(500);
    await expect(page.locator('#tracker')).toContainText('Darkshore');
    await page.screenshot({ path: `${SHOTS}/zone-loop-tracker-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wQuest'));
    await expect(page.locator('#wQuest')).toContainText('Darkshore');
    await expect(page.locator('#wQuest')).toContainText('Lieu inconnu');
    await page.screenshot({ path: `${SHOTS}/zone-loop-log-${w}.png` });
    await page.evaluate(() => (window as any).__ga.toggleWin('wQuest'));
    // The trip: the walk, the flight through two lines (the stop named), the wait at the pier, the crossing.
    await onTrip(page, 25_000 + 60_000);
    await settle(page, 400);
    await expect(page.locator('#tracker')).toContainText('Vol : Stormwind City → Ironforge → Menethil Harbor');
    await expect(page.locator('#tracker')).toContainText('Payé : ');
    await expect(page.locator('#trip .troute .trs')).toHaveCount(7);
    await expect(page.locator('#trip .trs.now')).toContainText('Vol');
    await page.screenshot({ path: `${SHOTS}/zone-loop-trip-fly-${w}.png` });
    await page.screenshot({ path: `${SHOTS}/zone-loop-trip-fly-zoom-${w}.png`, clip: { x: 0, y: 120, width: w, height: 528 } });
    await onTrip(page, 25_000 + 270_000 + 30_000);
    await settle(page, 400);
    await expect(page.locator('#trip .trs.now')).toContainText('Quai');
    await page.screenshot({ path: `${SHOTS}/zone-loop-trip-dock-${w}.png` });
    await onTrip(page, 25_000 + 270_000 + 60_000 + 30_000);
    await settle(page, 400);
    await expect(page.locator('#trip .trs.now')).toContainText('Bateau');
    await page.screenshot({ path: `${SHOTS}/zone-loop-trip-ride-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the world map marks the flight masters known and not, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:12"]').first().click();
    // Elwynn Forest: Stormwind's masters stand in its box, none learned yet by a hero of Westfall.
    await expect(page.locator('#wmmk .wmk.flight').first()).toBeVisible();
    // The flight masters and the trip stand in the map's caption strip under its picture, not in the zone's detail (issue #356).
    const strip = page.locator('#wMap .wmstrip');
    await expect(strip).toContainText('Maîtres de vol');
    await expect(strip.locator('.mztr')).toContainText('Trajet :');
    await expect(page.locator('#wMap .wmd')).not.toContainText('Maîtres de vol');
    await expect(page.locator('#wMap .wmd')).not.toContainText('Trajet :');
    await expectLaidOut(page);
    const unknown = await page.locator('#wmmk .wmk.flight.unknown').count();
    expect(unknown).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/zone-loop-map-other-${w}.png` });
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmmk .wmk.flight.known').first()).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/zone-loop-map-here-${w}.png` });
    // The hero's own zone: the detail does not scroll and « Voyager automatiquement vers la meilleure zone » is clicked as it stands.
    await expectLaidOut(page);
    await expect(page.locator('#wMap .wmstrip')).toContainText('Maîtres de vol');
    await expect(page.locator('#wMap .wmstrip .mztr')).toHaveCount(0);
    const was = await page.evaluate(() => (window as any).__ga.game.settings.autoTravel);
    await page.locator('#wMap .mzauto').click();
    expect(await page.evaluate(() => (window as any).__ga.game.settings.autoTravel)).toBe(!was);
    await page.locator('#wMap .mzauto').click();
    // A zone with several masters: the caption names them all, wraps inside the strip and never leaves the frame's width.
    const many = await page.evaluate(() => {
      const g = (window as any).__ga.game;
      return g.content.zones.find((q: any) => q.name === 'The Barrens')?.id as string;
    });
    await page.locator(`[data-zone="${many}"]`).first().click();
    await expectLaidOut(page);
    const names = (await page.locator('#wMap .wmstrip .mzfm').allTextContents()).length;
    expect(names).toBeGreaterThanOrEqual(2);
    await expect(page.locator('#wMap .wmstrip .mztr')).toContainText('Trajet :');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/zone-loop-map-many-${w}.png` });
    expect(errors).toEqual([]);
  });

  test(`the zone map zooms, pans and keeps its marks, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save() });
    await inZone(page);
    await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
    await page.locator('[data-zone="zone:40"]').first().click();
    await page.waitForTimeout(500);
    // ×1: the factor, « − » disabled.
    await expect(page.locator('#wmzk')).toHaveText('×1');
    await expect(page.locator('[data-mapstep="-1"]')).toBeDisabled();
    await expectLaidOut(page);
    await page.screenshot({ path: `${SHOTS}/map-zoom-1-${w}.png` });
    const mark = page.locator('#wmmk .wmk[data-mk]').first();
    const w1 = (await mark.boundingBox())!.width;
    // The wheel, five notches in on the middle of the frame.
    const clip = (await page.locator('#wmclip').boundingBox())!;
    await page.mouse.move(clip.x + clip.width / 2, clip.y + clip.height / 2);
    for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
    await expect(page.locator('#wmzk')).toHaveText('×3');
    await expect(page.locator('[data-mapstep="1"]')).toBeDisabled();
    const covers = () =>
      page.evaluate(() => {
        const c = document.querySelector('#wmapc')!.getBoundingClientRect();
        const f = document.querySelector('#wmclip')!.getBoundingClientRect();
        return c.left <= f.left + 1 && c.top <= f.top + 1 && c.right >= f.right - 1 && c.bottom >= f.bottom - 1;
      });
    expect(Math.abs((await mark.boundingBox())!.width - w1)).toBeLessThanOrEqual(1);
    expect(await covers()).toBe(true);
    // A drag to a corner: the picture still covers the frame.
    await page.mouse.move(clip.x + clip.width / 2, clip.y + clip.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(clip.x + clip.width / 2 - i * 200, clip.y + clip.height / 2 - i * 200);
    await page.mouse.up();
    expect(await covers()).toBe(true);
    // The marks outside the frame are clipped, hit areas included.
    const leaks = await page.evaluate(() => {
      const f = document.querySelector('#wmclip')!.getBoundingClientRect();
      let n = 0;
      for (const el of document.querySelectorAll<HTMLElement>('#wmmk .wmk[data-mk]')) {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x >= f.left && x <= f.right && y >= f.top && y <= f.bottom) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit && el.contains(hit)) n++;
      }
      return n;
    });
    expect(leaks).toBe(0);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/map-zoom-3-${w}.png` });
    await expectLaidOut(page);
    // A drag never travels: every master of the side learned, a drag that starts on one of them.
    await page.evaluate(() => {
      const g = (window as any).__ga.game;
      const side = g.player.side ?? 'alliance';
      g.player.taxi = (g.content.flights?.nodes ?? []).filter((n: any) => n.sides.includes(side)).map((n: any) => n.id);
      g.touch('save');
    });
    await page.locator('[data-zone="zone:12"]').first().click();
    await page.waitForTimeout(500);
    await expect(page.locator('#wmzk')).toHaveText('×1');
    await expect(page.locator('#wmmk .wmk.flight.go').first()).toBeVisible();
    await page.locator('[data-mapstep="1"]').click();
    await expect(page.locator('#wmzk')).not.toHaveText('×1');
    const spot = await page.evaluate(() => {
      const f = document.querySelector('#wmclip')!.getBoundingClientRect();
      for (const el of document.querySelectorAll<HTMLElement>('#wmmk .wmk.flight.go')) {
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (x > f.left + 5 && x < f.right - 5 && y > f.top + 5 && y < f.bottom - 5) return { x, y };
      }
      return null;
    });
    expect(spot).not.toBeNull();
    const before = await page.evaluate(() => (window as any).__ga.game.journal.length);
    await page.mouse.move(spot!.x, spot!.y);
    await page.mouse.down();
    await page.mouse.move(spot!.x + 20, spot!.y + 10, { steps: 4 });
    await page.mouse.move(spot!.x + 40, spot!.y + 20, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => (window as any).__ga.game.journal.length)).toBe(before);
    await expect(page.locator('#wMap')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__ga.UI.mapZoom)).toBe(true);
    // The resets: a right click goes back to the world, another zone starts at ×1.
    await page.locator('#wmclip').click({ button: 'right', position: { x: 20, y: 20 } });
    expect(await page.evaluate(() => (window as any).__ga.UI.mapZoom)).toBe(false);
    await page.locator('[data-zone="zone:40"]').first().click();
    await expect(page.locator('#wmzk')).toHaveText('×1');
    await page.locator('[data-mapstep="1"]').click();
    await expect(page.locator('#wmzk')).not.toHaveText('×1');
    await page.locator('[data-zone="zone:12"]').first().click();
    await expect(page.locator('#wmzk')).toHaveText('×1');
    expect(errors).toEqual([]);
  });

  test(`the offline summary says the travel made, at ${w} wide`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: w, height: 648 });
    await boot(page, { 'groupe-aleatoire-v4': save({ level: 30, settings: { autoTravel: true, awayDungeons: false }, savedAt: Date.now() - 8 * H }) });
    const sum = page.locator('#offsum');
    await expect(sum).toBeVisible({ timeout: 120_000 });
    await expect(sum).toContainText('Voyages :');
    await page.screenshot({ path: `${SHOTS}/zone-loop-offline-${w}.png` });
    await page.locator('#offgo').click();
    expect(errors).toEqual([]);
  });
}
