import type { Page } from '@playwright/test';
import type { ROAD_TIPS } from '../../../src/save/sanitize/tips.ts';
import { isRareRank } from '../../../src/sim/rares.ts';
import { chestPoints } from '../../../src/sim/zone/spawns.ts';
import { CONTENT } from '../../unit/helpers/content.ts';
import { heroSave } from '../playthrough/fixture.ts';
import { ga, type Staging } from './kit.ts';

/* How each lesson of ui/lessons/road.ts is put on screen (tests/e2e/lessons.spec.ts). */

/** A new hero in their zone: enough for a lesson on the HUD. */
const fresh: Staging = { save: () => heroSave() };

/** Plays at speed until `what` holds in the page, then freezes the sim (what is up stays up for the lesson). */
async function until(page: Page, what: () => boolean): Promise<void> {
  await ga(page, (g) => g.setSpeed(8));
  await page.waitForFunction(what, null, { timeout: 120_000, polling: 100 });
  await ga(page, (g) => g.setSpeed(0));
}

/** A hero of the tenth level on the Elwynn road: the moments and a fight to lose. */
const tenth = (): Record<string, unknown> => heroSave({ name: 'Routier', race: 'humain', gender: 'm', cls: 'Guerrier', level: 10, zone: 'zone:12', spells: null });
/** The rare of Elwynn nearest the hero's level. */
const rare = (CONTENT.zones.find((z) => z.id === 'zone:12')?.mobs ?? []).filter((m) => isRareRank(m.rank) && m.at?.length).sort((a, b) => Math.abs(a.level[0] - 10) - Math.abs(b.level[0] - 10))[0];

export const ROAD_STAGING: Record<(typeof ROAD_TIPS)[number], Staging> = {
  combat: fresh,
  // The first kill's loot window, frozen up.
  loot: { save: () => heroSave(), stage: (page) => until(page, () => !document.getElementById('lootw')!.hidden) },
  // The first giver's frame, frozen up.
  quests: { save: () => heroSave(), stage: (page) => until(page, () => !document.getElementById('wGiver')!.hidden) },
  // A quest in the log and some road behind the hero: the bar's count, the tracker's lines.
  outing: { save: () => heroSave(), stage: (page) => until(page, () => !!document.querySelector('#trip .tcap .tn') && !!document.querySelector('#tracker .tkq')) },
  'outing.end': fresh,
  tracker: {
    save: () => heroSave(),
    stage: (page) => until(page, () => !!document.querySelector('#tracker .tkq') && [...document.querySelectorAll('#tracker .ob')].some((e) => (e.textContent ?? '').startsWith('Éloignement'))),
  },
  wGoal: fresh,
  // No « Sur la route » frame up either: it sits over the journal (its own countdown answers it while the game runs). The sim is
  // frozen by the check itself: at ×8 a frame could open between the check and a freeze asked from outside.
  wQuest: {
    save: () => heroSave(),
    stage: (page) =>
      until(page, () => {
        const ga = (window as any).__ga;
        // (The frame too: it is redrawn a few times a second, so it outlives its answered moment for a moment.)
        const framed = document.getElementById('roadMoment')?.hidden === false;
        const ok = ga.game.zone.log.length > 0 && !ga.game.zone.moment && !framed && document.getElementById('wGiver')!.hidden === true;
        if (ok) ga.setSpeed(0);
        return ok;
      }),
  },
  // A rare put on the road right under the walk, the outing's clock moved back and the budget fresh, until the frame is up.
  moment: {
    save: tenth,
    stage: async (page) => {
      await ga(page, (g) => g.setSpeed(8));
      await page.waitForFunction(() => document.querySelectorAll('#trip i.tk').length >= 1, null, { timeout: 120_000, polling: 100 });
      await page.evaluate(({ id, chests }) => {
        const g = (window as any).__ga.game;
        const z = g.zone;
        // The zone's real chests are all opened (#545): one on the way would be walked to first, and the moment never asked (as road-moments.spec.ts does).
        const back = (g.player.spawnBack[g.player.zone] ??= { m: {}, n: {}, c: {} });
        for (let i = 0; i < chests; i++) back.c[i] = [g.time + 1e9, 0];
        z.track.splice(z.outing, 0, { kind: 'rare', mob: g.zoneDef().mobs.find((m: any) => m.id === id) });
        z.leg = null;
        z.phase = 'wait';
        z.t = 0;
        z.sum.t = g.time - 120_000;
        z.roads.lastAt = -Infinity;
        z.roads.raised = 0;
      }, { id: rare.id, chests: chestPoints(CONTENT.zones.find((z) => z.id === 'zone:12')!).length });
      await page.waitForFunction(() => {
        const ga = (window as any).__ga;
        const m = ga.game.zone.moment;
        if (!m) return false;
        // Another moment first (a pack the hero would not pull): its cautious pick, and the budget given back.
        if (m.kind !== 'rare') {
          ga.game.dispatch({ type: 'roadChoice', id: m.id, pick: m.defaultPick });
          ga.game.zone.roads.lastAt = -Infinity;
          ga.game.zone.roads.raised = 0;
          return false;
        }
        ga.setSpeed(0);
        return true;
      }, null, { timeout: 120_000, polling: 100 });
    },
  },
  wAdv: fresh,
  // The hero falls in a fight with a hair of life, until the release popup is up.
  death: {
    save: tenth,
    stage: async (page) => {
      await ga(page, (g) => g.setSpeed(1));
      await page.waitForFunction(() => (window as any).__ga.game.zone.phase === 'fight', null, { timeout: 120_000, polling: 20 });
      await page.evaluate(() => {
        const g = (window as any).__ga.game;
        const me = g.group[0];
        const f = g.zone.fight;
        for (const [id, x] of f.units) {
          if (x !== me) continue;
          const u = f.combat.units.get(id);
          u.hp = 1e-6;
          u.base.damageTaken.all = u.stats.damageTaken.all = 1e6;
          u.base.dodge = u.base.parry = u.base.block = u.stats.dodge = u.stats.parry = u.stats.block = 0;
          for (const fid of f.foeIds) {
            const foe = f.combat.units.get(fid);
            if (!foe?.alive) continue;
            foe.threat.set(u.id, 1e9);
            foe.target = u.id;
          }
        }
      });
      await page.waitForFunction(() => !document.getElementById('releasePop')!.hidden, null, { timeout: 60_000, polling: 50 });
      await ga(page, (g) => g.setSpeed(0));
    },
  },
  bagFull: fresh,
  cap: fresh,
};
