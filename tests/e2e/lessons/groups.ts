import type { Page } from '@playwright/test';
import type { GROUP_TIPS } from '../../../src/save/sanitize/tips.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { barrensSave, bgSave, heroSave } from '../playthrough/fixture.ts';
import type { Staging } from './kit.ts';

/* How each lesson of ui/lessons/groups.ts is put on screen (tests/e2e/lessons.spec.ts). */

/** The finder's lessons: the level-14 hero of the dungeon stories (the first dungeons and Warsong Gulch are open). */
const finder: Staging = { save: barrensSave };

/** Waits inside the page, frame by frame, until `test(ga)` is true (a game frozen on a frame cannot be polled from outside). */
const until = (page: Page, test: string, ms = 120_000): Promise<void> =>
  page.evaluate(
    ([code, limit]) =>
      new Promise<void>((ok, fail) => {
        const end = performance.now() + (limit as number);
        const look = (): void => {
          if (new Function('ga', `return (${code as string})(ga)`)((window as any).__ga)) ok();
          else if (performance.now() > end) fail(new Error(`never: ${code as string}`));
          else requestAnimationFrame(look);
        };
        look();
      }),
    [test, ms] as const,
  );

/** The hero queued for a random dungeon, the game frozen on the frame its proposal shows (a stranger's refusal queues again). */
async function proposal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.setSpeed(8);
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })) throw new Error('the queue did not start');
  });
  await until(page, `(ga) => { const q = ga.game.queue; if (q && q.phase === 'prop' && !q.meReady) { ga.setSpeed(0); return true; } return false; }`);
}

/** The hero inside a dungeon, the game frozen with its frames, panel and meter drawn. */
async function inDungeon(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.settings.autoAccept = true;
    ga.setSpeed(8);
    if (!ga.game.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })) throw new Error('the queue did not start');
  });
  await until(page, `(ga) => ga.game.mode === 'dungeon' && !!ga.game.run && !!document.querySelector('#meter:not([hidden])') && document.querySelectorAll('#party .pf').length > 1`);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(1500);
}

/** A match under way: the queue's wait cut short, the proposal accepted by itself, the game frozen with the map open. */
async function inMatch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const ga = (window as any).__ga;
    ga.game.settings.autoAccept = true;
    ga.setSpeed(8);
    if (!ga.game.dispatch({ type: 'bgQueue', bg: 'bg:2' })) throw new Error('the battleground queue did not start');
    ga.game.bgQueue.left = 0;
  });
  await until(page, `(ga) => ga.game.mode === 'bg' && !!ga.game.match && !!document.querySelector('#wBg:not([hidden])') && !!document.querySelector('#bgScore:not([hidden])')`, 240_000);
  await page.evaluate(() => (window as any).__ga.setSpeed(0));
  await page.waitForTimeout(1000);
}

export const GROUPS_STAGING: Record<(typeof GROUP_TIPS)[number], Staging> = {
  // A stranger's invitation up on the road, the game frozen under it.
  group: {
    save: () => heroSave(),
    stage: async (page) => {
      await page.evaluate((dur) => {
        const ga = (window as any).__ga;
        const g = ga.game;
        ga.setSpeed(0);
        const mate = { name: 'Rogokun', cls: 'Voleur', race: 'orc', gender: 'm', role: 'dps', level: 3, hp: 100, mana: 100, traits: [], known: [], temp: true };
        g.zone.invite = { mate, quest: g.zoneDef().quests[0].name, t: 0, dur };
        g.touch('pops');
      }, CONFIG.zone.encounter.answerMs);
      await page.waitForTimeout(500);
    },
  },
  wLfg: finder,
  // The dungeon's proposal on screen, the game frozen under it.
  ready: { save: barrensSave, stage: proposal },
  dungeon: { save: barrensSave, stage: inDungeon },
  // A dice roll on an item the hero cannot wear (its Need would cost), pushed by hand: the sim is frozen, nothing resolves it.
  rolls: {
    save: barrensSave,
    stage: async (page) => {
      await page.evaluate(() => {
        const ga = (window as any).__ga;
        const g = ga.game;
        ga.setSpeed(0);
        const item = (Object.values(g.content.items) as any[]).find((it) => it.id && it.slot && it.quality === 'blue' && it.use && !it.use.includes('Mage'));
        g.rolls.push({ id: g.nextId(), item, t: 0, dur: 15000, choices: {}, plan: [], done: false, auto: null, winner: null, fade: 0 });
      });
      await page.waitForTimeout(500);
    },
  },
  'wLfg.bg': finder,
  bg: { save: bgSave, stage: inMatch },
  'wLfg.raid': finder,
};
