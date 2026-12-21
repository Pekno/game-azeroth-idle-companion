import { expect } from '@playwright/test';
import { CONFIG } from '../../../../src/sim/config.ts';
import { lit, SHOTS, setSpeed, onStage, closeOpen, type Ctx, need } from '../fixture.ts';

export async function travelAndFlight(ctx: Ctx): Promise<void> {
  const { page, map, chat, shop } = need(ctx, 'map', 'chat', 'shop');
  // Its rares: the count is known, a name once killed (« ? » before), and the collection complete once all have fallen.
  const rares = await page.evaluate(() => {
    const z = (window as any).__ga.game.content.zones.find((x: { id: string }) => x.id === 'zone:17');
    return z.mobs.filter((m: { rank: string }) => m.rank === 'rare' || m.rank === 'rareElite').length as number;
  });
  expect(rares).toBeGreaterThan(1);
  await expect(map.locator('.mzrare')).toContainText(`Rares : 0/${rares}`);
  await expect(map.locator('.mzrare')).toHaveAttribute('title', /\n\?\n/);
  const away = await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.content.zones.find((x: { id: string }) => x.id === 'zone:17');
    const all = z.mobs.filter((m: { rank: string }) => m.rank === 'rare' || m.rank === 'rareElite');
    for (const m of all) g.player.rares[m.id] = 1;
    g.player.rareBack[all[0].id] = g.time + 90 * 60_000;
    g.touch('tracker', 'inventory');
    return all[0].name as string;
  });
  await expect(map.locator('.mzrare')).toContainText(`Rares : ${rares}/${rares}, collection complète`);
  await expect(map.locator('.mzrare')).toHaveAttribute('title', new RegExp(`${lit(away)} \\(absent, de retour dans ≈ 1 h 30\\)`));
  // « Voyager automatiquement vers la meilleure zone »: off for a new hero (the owner, 2026-12-16; on by default from 2026-12-13 to then), a saved option.
  const autoTravel = map.locator('[data-act="autoTravel"]');
  await expect(autoTravel.locator('.cbx')).not.toHaveClass(/\bon\b/);
  expect(await page.evaluate(() => (window as any).__ga.game.settings.autoTravel)).toBe(false);
  // The window is not rebuilt by a flag that changes nothing it shows (a kill or a loot touch the tracker flag all the time): the box stays
  // the same node under the pointer, or a click landing between a mousedown and a mouseup would be lost (issue #48).
  // The sim is frozen from here to the second click: a quest done at ×8 really redraws the map (its count), and the
  // click must not land in that frame either.
  const speed = await page.evaluate(() => (window as any).__ga.UI.speed as number);
  await setSpeed(page, 0);
  // The map last drawn may be a few steps old (the « Trajet » line is priced from where the hero stands, and nothing redraws it while he walks):
  // one redraw on the frozen state first, then the node is taken.
  await page.evaluate(() => (window as any).__ga.game.touch('tracker'));
  await page.waitForTimeout(300);
  await page.evaluate(() => ((window as any).__mapBox = document.querySelector('#wMap [data-act="autoTravel"]')));
  await page.evaluate(() => { for (let i = 0; i < 20; i++) (window as any).__ga.game.touch('tracker', 'inventory', 'hud'); });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.querySelector('#wMap [data-act="autoTravel"]') === (window as any).__mapBox)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/02-world-map.png` });
  await autoTravel.click();
  await expect(map.locator('[data-act="autoTravel"] .cbx')).toHaveClass(/\bon\b/);
  expect(await page.evaluate(() => (window as any).__ga.game.settings.autoTravel)).toBe(true);
  // Unticked again: the story's hero stays where the steps put them from here on.
  await map.locator('[data-act="autoTravel"]').click();
  await expect(map.locator('[data-act="autoTravel"] .cbx')).not.toHaveClass(/\bon\b/);
  expect(await page.evaluate(() => (window as any).__ga.game.settings.autoTravel)).toBe(false);
  await setSpeed(page, speed);
  // A flight master's icon on the map starts a flight from the Town (sim zone.ts travelLeg): the map closes, the hearthstone takes the group
  // home, the hero walks to the flight master's perch, flies out on the zone's flyer for the side (a troll in Durotar: the wind rider, « coursiers du vent ») over the
  // destination's map, and lands at its Town, whose window opens every time (the errands there).
  // (The stone is ready: on its cooldown the group would walk home along the road instead of casting it, and the legs below start at the Town.)
  // He has seen every master of the Horde and can pay the fare: the zone change flies (a hero who knows none at the destination walks, and the route says so).
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.hearthCd = 0;
    g.player.gold = Math.max(g.player.gold, 1_000_000);
    g.player.taxi = g.content.flights.nodes.filter((n: { sides: string[] }) => n.sides.includes('horde')).map((n: { id: string }) => n.id);
  });
  // The trip starts from a flight master's icon on the zoomed map (the sim frozen: the layer is not redrawn under the click).
  await setSpeed(page, 0);
  await page.evaluate(() => (window as any).__ga.game.touch('tracker'));
  await page.waitForTimeout(300);
  if (!(await page.locator('#wmmk').isVisible())) await map.locator('[data-zone="zone:17"]').click();
  await expect(page.locator('#wmmk')).toBeVisible();
  await expect(map.locator('.mza [data-travel]')).toHaveCount(0);
  await expect(map.locator('.mza')).toContainText('Clique un maître de vol sur la carte pour y aller.');
  const master = page.locator('#wmmk .wmk.flight.go').first();
  await master.hover({ force: true });
  await expect(page.locator('#tip')).toContainText('Clic : y aller');
  await expect(page.locator('#tip')).toContainText('Trajet');
  await page.screenshot({ path: `${SHOTS}/02-world-map-taxi.png` });
  await expect(async () => {
    await master.click({ force: true });
    await expect(map).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  // The cancel: the trip is asked and has not set off; a master of the hero's own zone (Durotar) takes it back.
  expect(await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return [g.zone.travel?.to, g.zone.phase === 'travel'];
  })).toEqual(['zone:17', false]);
  await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
  await expect(map).toBeVisible();
  await map.locator('[data-zone="zone:14"]').click();
  await expect(map.locator('.mza')).toContainText('Clique un maître de vol d’ici pour annuler.');
  const own = page.locator('#wmmk .wmk.flight.go').first();
  // The marks' layer is redrawn for Durotar a frame after the panel: under load the first hover can land on the Barrens' marks still there, so it is made again.
  // (The click is inside the retry: a forced click skips the stability check, and one whose press and release straddle a redraw of the layer lands on no mark, the map staying open.)
  await expect(async () => {
    await page.mouse.move(4, 4);
    await own.hover({ force: true });
    await expect(page.locator('#tip')).toContainText('Annuler le départ', { timeout: 500 });
    await own.click({ force: true });
    await expect(map).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(chat).toContainText('Tu restes où tu es.');
  expect(await page.evaluate(() => (window as any).__ga.game.zone.travel ?? null)).toBeNull();
  // Once more, from zone:17's master, and the flight goes on.
  await page.evaluate(() => (window as any).__ga.toggleWin('wMap'));
  await expect(map).toBeVisible();
  await map.locator('[data-zone="zone:17"]').click();
  await expect(page.locator('#wmmk')).toBeVisible();
  await expect(async () => {
    await page.locator('#wmmk .wmk.flight.go').first().click({ force: true });
    await expect(map).toBeHidden({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await setSpeed(page, speed);
  // The flight sets off after the current fight (or meal, or night): the sim frozen the frame it does (the loop still
  // draws, the wings beat on real time), its clock put on each leg by hand for the screenshots, from the sim's marks.
  await page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (ga.game.zone.phase !== 'travel') return false;
    ga.setSpeed(0);
    return true;
  }, undefined, { timeout: 60_000 });
  expect(await page.evaluate(() => {
    const g = (window as any).__ga.game;
    return [g.zone.travel?.to, g.player.zone];
  })).toEqual(['zone:17', 'zone:14']);
  await expect(chat).toContainText(/maître de vol[ ,:]+direction The Barrens/);
  const FLIGHT = CONFIG.zone.flight;
  // The first flight of the route: where it starts in the leg's own time, and how long it lasts (the route is planned at take-off).
  const hop = await page.evaluate(() => {
    const legs = (window as any).__ga.game.zone.travel.route.legs as Array<{ kind: string; ms: number }>;
    const i = legs.findIndex((l) => l.kind === 'fly');
    return { at: legs.slice(0, i).reduce((a, l) => a + l.ms, 0), ms: legs[i].ms, all: legs.reduce((a, l) => a + l.ms, 0), home: !!(legs[0] as { home?: boolean }).home, homeMs: legs[0].ms };
  });
  const flightAt = (t: number) => page.evaluate((v) => ((window as any).__ga.game.zone.t = v), t);
  // The departure. When the stone lands away from the master (#470) the route's first leg is the walk from the bind to the master (it replaces the Town's street beat);
  // else the street's east end, the hero before the flight master (their title in gold), the wyvern perched.
  if (hop.home) {
    await flightAt(CONFIG.zone.inn.hearthMs + 0.5 * hop.homeMs);
    await page.waitForTimeout(150);
    await expect(page.locator('#tracker')).toContainText('Voyage vers The Barrens');
    await expect(page.locator('#tracker')).toContainText('À pied');
  } else {
    await flightAt(CONFIG.zone.inn.hearthMs + 0.55 * FLIGHT.townMs);
    await page.waitForTimeout(150);
    await expect(page.locator('#plates')).toContainText(/Maîtr(e|esse) des coursiers du vent/);
    await expect(page.locator('#plates')).toContainText('Zéphyrin');
    // (The tracker lists the route's legs since #339: the title, then the leg under way, « Au maître de vol ».)
    await expect(page.locator('#tracker')).toContainText('Voyage vers The Barrens');
    await expect(page.locator('#tracker')).toContainText('Au maître de vol');
  }
  await page.screenshot({ path: `${SHOTS}/02-flight-town.png` });
  // Halfway through the flight (travelMs on foot): the wyvern over the destination's map, on the trail.
  await flightAt(CONFIG.zone.inn.hearthMs + (hop.home ? 0 : FLIGHT.townMs) + hop.at + hop.ms / 2);
  await page.waitForTimeout(150);
  await expect(page.locator('#tracker')).toContainText('Voyage vers The Barrens');
  await expect(page.locator('#tracker')).toContainText('Vol : Orgrimmar, Durotar');
  await page.screenshot({ path: `${SHOTS}/02-flight-map.png` });
  // The group over the map: the hero alone, then with one and four mates, at the screens of 1152 and 1512 wide.
  const viewport = page.viewportSize();
  await page.evaluate(() => ((window as any).__ga.__keepGroup = (window as any).__ga.game.group.slice()));
  for (const size of [1, 2, 5]) {
    await page.evaluate((n) => {
      const g = (window as any).__ga.game;
      const mate = (name: string, cls: string, race: string, gender: string, role: string) => ({ name, cls, race, gender, role, traits: [], known: [], hp: 100, mana: 100, level: 20 });
      const mates = [mate('Grosbras', 'Guerrier', 'orc', 'm', 'tank'), mate('Sabot', 'Druide', 'tauren', 'f', 'dps'), mate('Cendre', 'Prêtre', 'mort-vivant', 'm', 'heal'), mate('Lame', 'Voleur', 'troll', 'f', 'dps')];
      g.group.length = 1;
      g.group.push(...mates.slice(0, n - 1));
      g.touch('party');
    }, size);
    for (const [vw, name] of [[1280, 1152], [1680, 1512]] as const) {
      await page.setViewportSize({ width: vw, height: 720 });
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${SHOTS}/02-flight-map-g${size}-${name}.png` });
    }
  }
  // The five near the end of the trail, where the formation is tightest against the picture's edge.
  await flightAt(CONFIG.zone.inn.hearthMs + (hop.home ? 0 : FLIGHT.townMs) + hop.at + 0.95 * hop.ms);
  for (const [vw, name] of [[1280, 1152], [1680, 1512]] as const) {
    await page.setViewportSize({ width: vw, height: 720 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/02-flight-map-g5-end-${name}.png` });
  }
  expect(await page.evaluate(() => (window as any).__ga.game.group.length)).toBe(5);
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.group.splice(0, ga.game.group.length, ...ga.__keepGroup);
    ga.game.touch('party');
  });
  if (viewport) await page.setViewportSize(viewport);
  // The landing: the hero's zone switches; the arrival's Town window opens a moment later. Frozen again as it opens:
  // at ×8 its 8 s would be one, and the hero walks up to the picked one on real time.
  const opened = page.waitForFunction(() => {
    const ga = (window as any).__ga;
    if (!ga.game.zone.shop) return false;
    ga.setSpeed(0);
    return true;
  }, undefined, { timeout: 30_000 });
  await setSpeed(page, 8);
  await expect(page.locator('#loc')).toHaveText('The Barrens', { timeout: 20_000 });
  await expect(page.locator('#tracker')).toContainText('The Barrens');
  await expect(chat).toContainText('Tu arrives : The Barrens.');
  await opened;
  await expect(shop).toBeVisible({ timeout: 10_000 });
  await expect(shop.locator('.ftitle')).toHaveText('The Crossroads'); // the town's name: the subzone the innkeeper stands in (issues #502, #515), no longer « L’auberge »
  expect(await page.evaluate(() => (window as any).__ga.game.zone.phase)).toBe('travel');
  await onStage(page);
  await page.screenshot({ path: `${SHOTS}/02-flight-arrival.png` });
  // Escape leaves the Town: the walk into the zone, and the road.
  await closeOpen(page);
  await expect(shop).toBeHidden();
  await setSpeed(page, 8);
  await expect.poll(() => page.evaluate(() => {
    const z = (window as any).__ga.game.zone;
    return z.phase !== 'travel' && !z.travel;
  }), { timeout: 15_000 }).toBe(true);
  ctx.rares = rares;
}
