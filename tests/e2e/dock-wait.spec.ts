import { test, expect, type Page } from '@playwright/test';
import { boot, heroSave, inZone, SHOTS, watchErrors } from './playthrough/fixture.ts';

/*
 * The wait at the dock and the crossing on the road scene (issue #307). A zone change whose route is a wait at the pier then the ride of a ship or a zeppelin is put on the hero through `window.__ga` (the route's
 * own times: the sim's `heroDock` reads them): out along a ship's pier (#489) to its end, the transport away (nothing in sight), the ship on the horizon, turning about, docked with
 * the group aboard, and under way with the scenery sliding by (over water for the ship, in the sky for the zeppelin). The outing bar says the wait with its countdown, then the
 * crossing with its time left. A zeppelin is waited for on its tower (render/dock-tower.ts): the group walks up to Orgrimmar's tower, goes in at its door, the camera rises and it
 * waits on the platform; the crossing keeps the platform's height, and at its end the group comes down Undercity's tower and out of its door. A ship's crossing ends at the far
 * pier gliding in alongside. Looked at in
 * `dock-<kind>-<state>-<w>.png` (the whole scene and a crop of the group).
 */

test.use({ deviceScaleFactor: 2 });

type Kind = 'ship' | 'zeppelin';
const DOCK = { ship: 'Auberdine', zeppelin: 'Fossoyeuse' } as const;
/** The dock the group waits at: a zeppelin's has its tower (transports.json `tower:<dock>`), a ship's dock none. */
const FROM = { ship: 'Test dock', zeppelin: 'Orgrimmar' } as const;
/** When, into the wait, the group stands waiting: past the walk out along the ship's pier (render/dock-pier.ts, 11.9 s), past the zeppelin tower's walk, door, climb and upper doorway (render/dock-tower.ts, 15.1 s). */
const STANDS = { ship: 13_000, zeppelin: 16_000 } as const;
/** The route's own times, ms from the flight's start: 60 s of wait (the transport docks 20 s before it leaves), a 90 s crossing. */
const RIDE = { wait: 60_000, stop: 20_000, ms: 90_000, from: 0 };

async function toWalk(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).__ga.setSpeed(8));
  await page.waitForFunction(() => {
    const g = (window as any).__ga.game;
    const l = g.zone.leg;
    return g.zone.phase === 'wait' && l && !l.done && !l.flat && l.yd > 60;
  }, null, { timeout: 180_000, polling: 50 });
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
}

/** Puts the hero on a trip leg with a ride of this kind, `t` ms into the leg. */
async function onTrip(page: Page, kind: Kind, t: number): Promise<void> {
  await page.evaluate(([kind, dock, from, r, t]) => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    // A zone change on the sea (#339 step 2): the saved route's legs, the wait at the pier then the crossing, at the flight's own mark (the hearthstone's cast, then the Town's street).
    const mark = 2500 + 3500;
    z.travel = {
      to: g.content.zones.find((q: any) => q.id !== g.player.zone).id,
      route: {
        ms: r.wait + r.ms, fare: 0, paid: true,
        legs: [
          { kind: 'wait', ms: r.wait, from, to: dock, by: kind, transport: 'transport:test', dockAt: r.wait - r.stop },
          { kind: 'ride', ms: r.ms, from, to: dock, by: kind, transport: 'transport:test' },
        ],
      },
    };
    z.walk = 0;
    z.phase = 'travel';
    z.t = mark + t;
    g.touch('tracker');
  }, [kind, DOCK[kind], FROM[kind], RIDE, t] as const);
}

/** Lets a little game time pass (the pieces ease in and out over a few hundred ms of it), then freezes. */
async function settle(page: Page, ms = 700): Promise<void> {
  await page.evaluate(() => (window as any).__ga.setSpeed(1));
  await page.waitForTimeout(ms);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(150);
}

const dock = (page: Page) => page.evaluate(() => { const w = (window as any).__ga.view.walk; return { phase: w.dock.view?.phase ?? null, pier: w.dock.pier, deck: w.dock.deck, v: w.v, kind: w.dock.kind, top: w.dock.steps?.top ?? null, gate: w.dock.steps?.gate ?? null, tower: w.dock.towerAt !== null ? w.dock.tower : null }; });

for (const kind of ['ship', 'zeppelin'] as const) {
  for (const w of [1152, 1512]) {
    test(`the group waits at the ${kind}'s dock, boards it and crosses, at ${w} wide`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: w, height: 648 });
      await boot(page, { 'groupe-aleatoire-v4': heroSave({ name: 'Voyageur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 12, zone: 'zone:40', spells: null }) });
      await inZone(page);
      await toWalk(page);
      const word = kind === 'ship' ? 'bateau' : 'zeppelin';
      const shot = async (state: string): Promise<void> => {
        await page.screenshot({ path: `${SHOTS}/dock-${kind}-${state}-${w}.png` });
        await page.screenshot({ path: `${SHOTS}/dock-${kind}-${state}-zoom-${w}.png`, clip: { x: 0, y: 120, width: w, height: 400 } });
      };
      const start = RIDE.from;
      if (kind === 'ship') {
        // Out along the pier (#489): the road goes by, the shore and the sea come into view, the group on the planks.
        await onTrip(page, kind, start + 4000);
        await settle(page, 600);
        const walk = await dock(page);
        expect(walk.phase).toBe('away');
        expect(walk.v).toBeGreaterThan(0);
        expect(walk.pier.walk).toBeGreaterThan(0);
        expect(walk.pier.walk).toBeLessThan(1);
        expect(walk.pier.ship).toBe(0);
        await shot('pier');
      }
      if (kind === 'zeppelin') {
        // The walk up to the tower: the road goes by, the group on the ground.
        await onTrip(page, kind, start + 2000);
        await settle(page, 600);
        const walk = await dock(page);
        expect(walk.phase).toBe('away');
        expect(walk.v).toBeGreaterThan(0);
        expect(walk.top).toBe(false);
        await shot('tower');
      }
      // Waiting, the transport still away: the road stands, the group at the pier's end (a zeppelin's on its tower's platform), no deck yet; the bar counts down to the departure.
      await onTrip(page, kind, start + STANDS[kind]);
      await settle(page, 900);
      const away = await dock(page);
      expect(away.phase).toBe('away');
      expect(away.v).toBeLessThan(1e-3);
      expect(away.deck).toBe(0);
      if (kind === 'ship') expect(away.pier).toMatchObject({ walk: 1, ship: 0, aboard: 0 });
      else expect(away.pier).toBeNull();
      expect(away.top).toBe(kind === 'ship' ? null : true);
      await expect(page.locator('body')).toContainText(new RegExp(`Au quai de .*${word} pour ${DOCK[kind]}(?: dans| ·)`));
      await expect(page.locator('body')).toContainText(/\d+[\s\u00A0]s|\d+[\s\u00A0]min[\s\u00A0]\d\d[\s\u00A0]s/);
      await shot('wait');
      if (kind === 'ship') {
        // The ship (#489): small on the horizon sailing by behind the group, then back near, bow to the sea, coming alongside.
        for (const [state, before] of [['horizon', 12_000], ['coming-back', 3000]] as const) {
          await onTrip(page, kind, start + RIDE.wait - RIDE.stop - before);
          await settle(page, 600);
          const s = await dock(page);
          expect(s.pier.ship).toBeGreaterThan(0);
          expect(s.pier.ship).toBeLessThan(1);
          expect(s.deck).toBe(0);
          await shot(state);
        }
      }
      // Coming in: the transport slides in from the right (the ship ends its turn).
      await onTrip(page, kind, start + RIDE.wait - RIDE.stop - 2500);
      await settle(page, 600);
      await shot('arriving');
      // Docked: the group is aboard, standing, the departure still counting down.
      await onTrip(page, kind, start + RIDE.wait - RIDE.stop + 4000);
      await settle(page, 2000);
      const docked = await dock(page);
      expect(docked.phase).toBe('docked');
      expect(docked.deck).toBe(1);
      expect(docked.v).toBeLessThan(1e-3);
      await expect(page.locator('body')).toContainText(new RegExp(`Au quai de .*${word} pour ${DOCK[kind]}(?: dans| ·)`));
      await shot('docked');
      // Under way: the scenery slides by under the standing group, the bar says the crossing with its time left.
      await onTrip(page, kind, start + RIDE.wait + 30_000);
      await settle(page, 3500);
      const sail = await dock(page);
      expect(sail.phase).toBe('sailing');
      expect(sail.deck).toBe(1);
      if (kind === 'ship') expect(sail.pier).toEqual({ walk: 1, ship: 1, aboard: 1, glide: null });
      else expect(sail.pier).toBeNull();
      expect(sail.v).toBeGreaterThan(0);
      await expect(page.locator('body')).toContainText(new RegExp(`En ${kind === 'ship' ? 'bateau' : 'zeppelin'} : .*→ ${DOCK[kind]}`));
      await expect(page.locator('body')).toContainText(/\d+[\s\u00A0]s|\d+[\s\u00A0]min[\s\u00A0]\d\d[\s\u00A0]s/);
      await shot('sailing');
      if (kind === 'ship') {
        // The far dock: its pier glides in alongside as the ship slows down, the group still aboard.
        await onTrip(page, kind, start + RIDE.wait + RIDE.ms - 6000);
        await settle(page, 600);
        const far = await dock(page);
        expect(far.pier.glide).toBeGreaterThan(0);
        expect(far.deck).toBe(1);
        await shot('far-pier');
      }
      if (kind === 'zeppelin') {
        // Landed: down the far tower, the group comes out of its door onto the road.
        await onTrip(page, kind, start + RIDE.wait + RIDE.ms - 1200);
        await settle(page, 600);
        const land = await dock(page);
        expect(land.phase).toBe('sailing');
        expect(land.tower).toBe(DOCK.zeppelin);
        expect(land.top).toBe(false);
        expect(land.gate).toMatchObject({ at: 'door', out: true });
        await shot('landed');
      }
      // Off it: the transport goes and the group is on the ground again.
      await onTrip(page, kind, start + RIDE.wait + RIDE.ms + 1000);
      await settle(page, 2500);
      const off = await dock(page);
      expect(off.phase).toBeNull();
      expect(off.deck).toBe(0);
      expect(off.pier).toBeNull();
      expect(errors).toEqual([]);
    });
  }
}
