import { type Page, type Locator, type test, expect } from '@playwright/test';
import { dollOf } from '../../unit/helpers/gear.ts';
import { CONTENT } from '../../unit/helpers/content.ts';
import { buildTowns } from '../../../src/sim/towns.ts';

/*
 * The stories (tests/e2e/story-*.spec.ts) at ×8 on the game's one world (the CMaNGOS import) and the client's frames: character creation
 * and reload, zone and quests, the Town, the windows, a dungeon, the guild. Each is one hero on its own page, built by a save factory
 * below where the earlier steps used to leave it. Screenshots land in test-results/screens/. Any page error or console error fails the test.
 */

export const SHOTS = 'test-results/screens';

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // The game requests nothing outside its own files (its fonts are the client's, in client.json): no error expected.
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

/** The first hero of the stored roster (save v5) joined with their side's guild and finder reputation, as the sim reads a save. */
export async function savedHero(page: Page): Promise<any> {
  return page.evaluate(() => {
    const roster = JSON.parse(localStorage.getItem('azeroth-idle-v5') ?? 'null');
    if (!roster?.chars?.length) return null;
    const side = Object.values(roster.sides)[0] as object | undefined;
    return { ...roster.chars[0], ...side, savedAt: roster.savedAt };
  });
}

/**
 * Skips the login (any key jumps its typing; the progress frame still waits for the loading) and waits for the screen that
 * follows: the character select, or the creation screen when the roster is empty.
 */
export async function skipLogin(page: Page): Promise<void> {
  await expect(async () => {
    if (await page.locator('#login').isVisible()) await page.keyboard.press('Shift');
    await expect(page.locator('#charselect, #create')).toBeVisible({ timeout: 400 });
  }).toPass({ timeout: 90_000, intervals: [100] });
}

/** Enters the world from the login: the login skipped, the hero called `name` picked on the select (else the one it opens on), Enter. */
export async function enterWorld(page: Page, name?: string): Promise<void> {
  await skipLogin(page);
  await expect(page.locator('#charselect')).toBeVisible();
  // A seeded save has read no notes: they open over the select (ui/notes.ts) and take the first key.
  if (await page.locator('#notesVeil').isVisible()) await page.keyboard.press('Escape');
  if (name) await page.locator('.csrow', { hasText: name }).click();
  await page.keyboard.press('Enter');
}

/**
 * Escape for a window that may be open: with nothing open it would open the Game Menu, which this closes again (the defensive
 * presses of the tests below stay harmless whether or not the window was still up).
 */
export async function closeOpen(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  if (await page.locator('#gamemenu').isVisible()) await page.keyboard.press('Escape');
}

/** Loads the game on a storage seeded before any app code runs (the app saves on pagehide); a seeded save is entered from the select. */
export async function boot(page: Page, storage: Record<string, unknown> = {}, query = '?seed=42'): Promise<void> {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    localStorage.clear();
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, JSON.stringify(v));
    sessionStorage.setItem('e2e-seeded', '1');
  }, storage);
  await page.goto(`/${query}`);
  if (Object.keys(storage).length) await enterWorld(page);
}

/**
 * The id of the town called `name` (a capital's name, a flight camp's or an inn's: « Orgrimmar », « Razor Hill »), resolved through the world's own towns
 * (issue #502: a town offers only what Classic has there, so a spec that opens a tab the zone's home town lacks sends the hero to a town that has it).
 */
export function townId(name: string): string {
  const t = buildTowns(CONTENT).find((x) => x.name === name);
  if (!t) throw new Error(`no town called ${name}`);
  return t.id;
}

/**
 * Sets the night's town to `name` as the night begins (the sim picks its own town when the group turns home, so the choice is made once the phase is
 * `inn`, before the legs reach the Town; no trip to a trainer is played): the Town window opens there, whatever the zone's home town offers.
 */
export async function nightAt(page: Page, name: string): Promise<void> {
  const id = townId(name);
  await page.waitForFunction((town) => {
    const g = (window as any).__ga.game;
    if (g.zone.phase !== 'inn') return false;
    g.zone.town = town;
    g.zone.trainMs = 0;
    return true;
  }, id, { polling: 'raf', timeout: 60_000 });
}

/**
 * Walks the group by hand to the camp of the zone's lowest monsters, on a road of plain fights (off the outing's route, as the quest giver's step sets its own). With the
 * world's own monsters (#499) the road of a staged level-3 hero leads from the inn to the level-6 marines of the inn's quest, who kill them, and the valley's boars
 * attack nobody on the way: a story that looks at something else than that road starts from fights its hero's level can meet.
 */
export async function lowCamp(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    const z = g.zone;
    const low = [...g.zoneDef().mobs].filter((m: { at?: number[][] }) => m.at?.length).sort((a: { level: number[] }, b: { level: number[] }) => a.level[0] - b.level[0])[0];
    z.track.splice(0, z.track.length, ...Array.from({ length: 8 }, () => ({ kind: 'fight' })));
    Object.assign(z, { routeTrack: null, outing: 0, phase: 'wait', t: 0, fight: null, task: null, event: null, leg: null, at: [low.at[0][0], low.at[0][1]] });
  });
}

/** The Hearthstone, then the night at the town called `name` (`nightAt`). */
export async function hearthTo(page: Page, name: string): Promise<void> {
  await page.evaluate(() => {
    const g = (window as any).__ga.game;
    g.player.hearthCd = 0;
    g.dispatch({ type: 'hearth' });
  });
  await nightAt(page, name);
}

export const inZone = (page: Page) => expect(page.locator('#tracker')).toContainText('Quêtes', { timeout: 60_000 });

export const setSpeed = (page: Page, v: number) => page.evaluate((s) => (window as any).__ga.setSpeed(s), v);

/**
 * Plays the game, frozen at speed 0, in steps of `stepMs` until `until(game)` holds, and leaves it frozen on that tick. For a phase that lasts a few seconds of game
 * (an enemy player's approach, a fight, a walk between two): at ×4 or ×8 the loop plays each frame's real time in steps of 5 s with nothing looked at between, so a frame
 * a starved runner makes late steps over the whole phase. `until` is read in the page: it takes the game and `arg` (JSON) and closes over nothing.
 */
export const playUntil = (page: Page, until: (game: any, arg: any) => boolean, arg: unknown = null, maxMs = 600_000, stepMs = 50) =>
  page.evaluate(async ({ src, arg, maxMs, stepMs }) => {
    const ga = (window as any).__ga;
    const done = (0, eval)(`(${src})`) as (game: unknown, arg: unknown) => boolean;
    ga.setSpeed(0);
    let played = 0;
    while (!done(ga.game, arg)) {
      if (played >= maxMs) throw new Error(`playUntil: ${src} never held in ${maxMs} ms of game`);
      // A second of game, then a frame: the loop drains the sim's events and draws.
      for (let i = 0; i < 20 && !done(ga.game, arg); i++, played += stepMs) ga.game.advance(stepMs);
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, { src: until.toString(), arg, maxMs, stepMs });

/**
 * The queued battleground's wait ends and its proposal shows, the game frozen on its first tick: it lasts 12 s of game, 1.5 s at ×8, which a loaded runner spent between
 * seeing the veil and clicking « Entrer ». The caller clicks the pin (the answer is taken at once) and then sets the speed.
 */
export const bgProposal = async (page: Page) => {
  await page.evaluate(() => { (window as any).__ga.game.bgQueue.left = 0; });
  await playUntil(page, (g) => g.bgQueue?.phase === 'prop');
  await expect(page.locator('#veil .pready')).toBeVisible();
};

/** The Town's street at night (the walk takes the road's pace, 8 s at most, in real time at any speed; the timeout adds a margin): until the hero stands before whoever's tab is open (the street no longer scrolls), for the screenshots. */
export const onStage = (page: Page) =>
  expect.poll(() => page.evaluate(async () => {
    const t = (window as any).__ga.view.town;
    const at = t.ox + t.hero;
    await new Promise((r) => setTimeout(r, 150));
    return t.ox + t.hero === at;
  }), { timeout: 12_000 }).toBe(true);

/** The world's level-1 bread, the innkeeper's first food tier (world.json supplies). */
export const BREAD = 'Tough Hunk of Bread';

/** A string as a literal in a RegExp. */
export const lit = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A human warrior of level 5 in Elwynn with Mining and Skinning at their first rank, saved just now (a function: an older save would play a catch-up at boot): the road's gathering. */
export const gatherSave = () => ({
  v: 4, name: 'Cueilleur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 5, xp: 0.2, zone: 'zone:12', savedAt: Date.now(),
  professions: { mining: { skill: 1, max: 75 }, skinning: { skill: 1, max: 75 } },
});

/** A human warrior of level 3 in Elwynn with 5 po and no bag but the backpack: the goods vendor's tab and the bag window. */
export const bagSave = () => ({
  v: 4, name: 'Colporteur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 3, xp: 0.2, zone: 'zone:12', savedAt: Date.now(), gold: 50_000, autoBag: false, restock: { potion: 0, mana: 0 },
});

/** What `sel` matches in the page, as boxes on the screen (its logical size, whatever its scale on the page): [class, x, y, w, h]. */
export const screenBoxes = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const sc = document.getElementById('screen')!.getBoundingClientRect();
    const K = sc.width / (document.getElementById('screen') as HTMLElement).offsetWidth;
    return [...document.querySelectorAll(s)].map((e) => {
      const r = e.getBoundingClientRect();
      return [e.className, (r.left - sc.left) / K, (r.top - sc.top) / K, r.width / K, r.height / K] as [string, number, number, number, number];
    });
  }, sel);

/** The screen's logical size (unscaled: what the HUD is placed in). */
export const screenSize = (page: Page) => page.evaluate(() => { const e = document.getElementById('screen')!; return { w: e.offsetWidth, h: e.offsetHeight }; });

/** A point of the page over the scene itself (its canvas, no window or HUD over it): where a bag item dropped is destroyed (#102). */
export const worldPoint = (page: Page) =>
  page.evaluate(() => {
    const sc = document.getElementById('sc')!.getBoundingClientRect();
    for (let y = sc.top + sc.height * 0.3; y < sc.bottom; y += 7)
      for (let x = sc.left + sc.width * 0.3; x < sc.right; x += 7) if (document.elementFromPoint(x, y)?.matches('canvas.world')) return { x, y };
    throw new Error('No point of the scene is uncovered');
  });

/**
 * Drags a bag cell's item onto the world and answers the client's « Détruire [objet] ? » with « Oui » (`shot`: a screenshot of the
 * question first, under that name).
 */
export async function destroyByDrop(page: Page, cell: Locator, shot?: string): Promise<void> {
  const a = (await cell.boundingBox())!;
  const to = await worldPoint(page);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 3, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const pop = page.locator('#confirmPop');
  await expect(pop).toContainText('Détruire [');
  if (shot) await page.screenshot({ path: `${SHOTS}/${shot}` });
  await pop.getByRole('button', { name: 'Oui' }).click();
  await expect(pop).toBeHidden();
}

/**
 * The bag window's frames and the picked stone's or supply's box all lie on the screen and none of them over another, nor over the Town
 * window while it is open (issue #67: the frames stay right of it); with the outing bar up (`trip`), all of them are above it. The window has no bag bar of its own: the bags worn are on the main menu bar's strip, under
 * it. Returns how many frames there are.
 */
export async function bagWindowFits(page: Page, trip: boolean): Promise<number> {
  const boxes = await screenBoxes(page, '#wBag .bframe, #wBag .bdet');
  const scr = await screenSize(page);
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  expect(await page.locator('#wBag .bstrip, #wBag .bsl').count()).toBe(0);
  for (const [cls, x, y, w, h] of boxes) {
    expect(x, `${cls} left`).toBeGreaterThanOrEqual(-0.5);
    expect(y, `${cls} top`).toBeGreaterThanOrEqual(-0.5);
    expect(x + w, `${cls} right`).toBeLessThanOrEqual(scr.w + 0.5);
    expect(y + h, `${cls} bottom`).toBeLessThanOrEqual(scr.h + 0.5);
  }
  boxes.forEach(([a, ax, ay, aw, ah], i) =>
    boxes.slice(i + 1).forEach(([b, bx, by, bw, bh]) => {
      const over = Math.min(ax + aw, bx + bw) - Math.max(ax, bx) > 1 && Math.min(ay + ah, by + bh) - Math.max(ay, by) > 1;
      expect(over, `${a} over ${b}`).toBe(false);
    }),
  );
  const town = (await screenBoxes(page, '#wTown:not([hidden])'))[0];
  if (town) for (const [cls, x] of boxes) expect(x, `${cls} left of the Town window's right edge`).toBeGreaterThanOrEqual(town[1] + town[3] - 0.5);
  if (trip) {
    const [, , ty] = (await screenBoxes(page, '#trip'))[0];
    for (const [cls, , y, , h] of boxes) expect(y + h, `${cls} over the outing bar`).toBeLessThanOrEqual(ty + 0.5);
  }
  return boxes.filter(([cls]) => /\bbframe\b/.test(cls)).length;
}

/** A human warrior of level 20 in Redridge Mountains (a contested zone), saved just now: the road's PvP steps. */
// In a doll of greens of its level: a hero in the starter's rags loses to two players of a lower level.
export const pvpSave = () => ({ v: 4, name: 'Belliqueux', race: 'humain', gender: 'm', cls: 'Guerrier', level: 20, xp: 0.2, zone: 'zone:44', equipment: dollOf(CONTENT, 'Guerrier', 20, 'green'), savedAt: Date.now() });

/** A human warrior of level 25 in Redridge Mountains, in a doll of blues: the battleground's finder tab (Arathi Basin from level 20), as `pvpSave`. */
export const bgSave = () => ({ v: 4, name: 'Belliqueux', race: 'humain', gender: 'm', cls: 'Guerrier', level: 25, xp: 0.2, zone: 'zone:44', equipment: dollOf(CONTENT, 'Guerrier', 25, 'blue'), savedAt: Date.now() });

/** A v4 save written `h` hours ago (sanitizeV4 fills in the rest): a human warrior of level 5 in Elwynn Forest, the humans' start zone. */
// Automatic travel on: a warrior outgrows Elwynn in two hours, and a hero left on gray monsters with no gold dies at step 0 forever (no XP to measure).
export const awaySave = (h: number) => ({ v: 4, name: 'Absente', race: 'humain', gender: 'f', cls: 'Guerrier', level: 5, xp: 0.2, zone: 'zone:12', settings: { autoTravel: true, awayDungeons: false }, savedAt: Date.now() - h * 3_600_000 });

/**
 * The hero two specs send from Elwynn Forest to Westfall on foot: `awaySave` saved just now, at level 12 in the greens of that level. The walk meets the world's own
 * monsters (#499: a dozen fights with the Defias and the wolves on the way, about ten minutes of game), which a level 12 in a new hero's outfit dies to twice.
 */
export const walkerSave = (name: string) => ({ ...awaySave(0), name, level: 12, equipment: dollOf(CONTENT, 'Guerrier', 12) });

export const H = 3_600_000;

/**
 * The window in the background, as the browser leaves it: `hidden` (a tab hidden: no frames at all, the loop's next one
 * held), `slow` (a frame every 250 ms) or `visible` again (the held frame let go).
 */
export const background = (page: Page, how: 'hidden' | 'slow' | 'visible') =>
  page.evaluate((how) => {
    const w = window as any;
    const raf: typeof requestAnimationFrame = (w.__raf ??= requestAnimationFrame.bind(window));
    window.requestAnimationFrame =
      how === 'visible' ? raf : how === 'slow' ? (cb) => (setTimeout(() => raf(cb), 250), 0) : (cb) => ((w.__held = cb), 0);
    const v = how === 'hidden' ? 'hidden' : 'visible';
    if (document.visibilityState !== v) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    if (how !== 'hidden' && w.__held) {
      raf(w.__held);
      w.__held = null;
    }
  }, how);

/** The hero's power as their frame shows it (render/power.ts): its kind and how full it is. */
export const heroPower = (page: Page) =>
  page.evaluate(() => {
    const { game, view } = (window as any).__ga;
    const z = game.zone;
    return { fight: z.phase === 'fight' && z.fight.t > z.fight.ttkMs * 0.3, ...view.power.of(game, game.group[0]) };
  });

/** Nothing in a paper doll's model area runs into the next thing down, or past the area into the stats. */
export async function modelStacks(page: Page, win: string): Promise<Array<[string, number, number]>> {
  return page.evaluate((id) => {
    const root = document.querySelector(id)!;
    const box = (sel: string) => root.querySelector(sel)?.getBoundingClientRect();
    const stack = [box('.csprite'), box('.cracials'), box('.cmodel .dr'), box('.cstats')].filter((b) => !!b) as DOMRect[];
    const names = ['.csprite', '.cracials', '.cmodel .dr', '.cstats'].filter((s) => !!box(s));
    return stack.slice(1).map((b, i) => [`${names[i]} over ${names[i + 1]}`, stack[i].bottom, b.top] as [string, number, number]);
  }, win);
}

/** A level-8 human warrior in Elwynn: Blacksmithing 20 and Mining 1, a few of the trainer's recipes, 5 po. Its bars and hammer are put in the bag by the test. */
export const craftSave = () => ({
  v: 4, name: 'Forgeron', race: 'humain', gender: 'm', cls: 'Guerrier', level: 8, xp: 0.2, zone: 'zone:12', savedAt: Date.now(), gold: 50_000,
  professions: { mining: { skill: 1, max: 75 } },
  crafts: { blacksmithing: { skill: 20, max: 75, spec: null } },
  recipes: CONTENT.crafting.recipes.filter((r) => r.craft === 'blacksmithing' && r.source.kind === 'trainer' && r.source.reqSkill <= 20).map((r) => r.id),
});

/** A level-57 human in Western Plaguelands, Revered with the Argent Dawn, a tailor of 150 and a miner (so the emissary has recipes to buy, and the smith's to grey). */
export const dawnSave = () => ({
  v: 4, name: 'Aube', race: 'humain', gender: 'm', cls: 'Guerrier', level: 57, xp: 0.2, zone: 'zone:28', settings: { autoTravel: false }, savedAt: Date.now(), gold: 5_000_000,
  professions: { mining: { skill: 100, max: 150 } },
  crafts: { tailoring: { skill: 150, max: 225, spec: null } },
  reputations: { 'faction:529': 21_500 },
});

/** A level-48 human in Searing Gorge, Exalted with the Thorium Brotherhood and a smith: 25 goods to scroll through. */
export const thoriumSave = () => ({
  v: 4, name: 'Thorium', race: 'humain', gender: 'm', cls: 'Guerrier', level: 48, xp: 0.2, zone: 'zone:51', settings: { autoTravel: false }, savedAt: Date.now(), gold: 90_000_000,
  crafts: { blacksmithing: { skill: 300, max: 300, spec: 9788 }, leatherworking: { skill: 280, max: 300, spec: null } },
  reputations: { 'faction:59': 42_500 },
});

/** A level-55 human warrior in Western Plaguelands, an alchemist of 150, Revered with the Argent Dawn and rich (Argent Dawn's food, Alchemy's tab, a dungeon under elixirs). */
export const brewSave = () => ({
  v: 4, name: 'Alchimiste', race: 'humain', gender: 'm', cls: 'Guerrier', level: 55, xp: 0.2, zone: 'zone:28', savedAt: Date.now(), gold: 5_000_000,
  crafts: { alchemy: { skill: 150, max: 225, spec: null } },
  reputations: { 'faction:529': 21_500 },
});

/** A level-57 human in Western Plaguelands, Exalted with the Argent Dawn and an enchanter of 100 (the pieces, the recipe and the materials are put on in the page). */
export const enchantSave = () => ({
  v: 4, name: 'Enchanteur', race: 'humain', gender: 'm', cls: 'Guerrier', level: 57, xp: 0.2, zone: 'zone:28', savedAt: Date.now(), gold: 90_000_000,
  crafts: { enchanting: { skill: 100, max: 150, spec: null } },
  reputations: { 'faction:529': 42_500 },
});

/** What a story's steps hand to the next ones: each step's locals that a later step reads (set by the step that declares them). */
export interface State {
  chat: Locator;
  cells: Locator;
  book: Locator;
  road: () => Promise<number>;
  quest: { name: string; giver: string; thanks: string; item: string };
  trip: Locator;
  giver: string;
  frameOpen: (kind: string) => Promise<void>;
  gv: Locator;
  tab: (t: string) => Locator;
  tabPage: Locator;
  shop: Locator;
  bag: Locator;
  stone: Locator;
  advWin: Locator;
  dura: Locator;
  map: Locator;
  dmap: Locator;
  errors: string[];
  guildWin: Locator;
  rares: number;
  create: Locator;
  selRows: Locator;
}

/** A story's shared context: the page, then the fields of `State` as the steps set them. */
export type Ctx = { page: Page } & Partial<State>;

/** `test` as a spec hands it to a theme module: it calls it as it would call the real one. */
export type SpecTest = typeof test;

/** The `ctx` fields a step reads: throws if an earlier step has not set one. */
export function need<K extends keyof State>(ctx: Ctx, ...keys: K[]): { page: Page } & Pick<State, K> {
  for (const k of keys) if (!(k in ctx)) throw new Error(`story: ctx.${k} is not set yet`);
  return ctx as { page: Page } & Pick<State, K>;
}

/**
 * The hero every story plays, as the creation story makes them (Zéphyrin, a troll mage in Durotar): a v4 save saved just now (a
 * function: an older save would play a catch-up at boot), with the starter's outfit (createPlayer gives it).
 */
// `spells` as the creation leaves a level-1 mage (Fireball, Frost Armor): a save with none teaches every rank of the level at once (Arcane Intellect first on the bar).
export const heroSave = (over: Record<string, unknown> = {}) => ({
  v: 4, name: 'Zéphyrin', race: 'troll', gender: 'f', cls: 'Mage', level: 1, xp: 0, zone: 'zone:14', spells: [133, 168], savedAt: Date.now(), ...over,
});

/** The zone story's hero is the level-1 one; the Town's is the third level, where the quest steps left them (they put it back to 3). */
// (The hearthstone is on its cooldown, as the outings before the night left it: the group walks home, as the Town steps expect.)
export const townSave = () => heroSave({ level: 3, hearthCd: 3_000_000 });

/**
 * The windows story's hero: the Town's, with what the Town steps left on them: the outing a step longer than the default, the innkeeper's
 * window every night on and the repairs left to the player (the story wears the robe and staff out itself, in the page).
 */
export const windowsSave = () => heroSave({ level: 3, hearthCd: 3_000_000, autoRepair: false, settings: { innShop: true } });

/** The dungeon and guild stories' hero: the windows story's, at the level 14 it sets, landed by the flight in The Barrens (the Horde's first dungeons are open). */
// (Fully trained, as a hero who has been to the trainers on the way to the level 14: `spells` null; still in the starter's outfit, so that the run has items to roll on: a doll of greens of the level rolls on nothing.)
export const barrensSave = () => heroSave({ level: 14, zone: 'zone:17', spells: null, autoRepair: false, settings: { innShop: true } });

/**
 * Loads a story's hero from its save and waits for the zone: the context its steps read (the page, the errors watched, the chat and
 * the outing bar). The steps set the other fields themselves, or `shopTabs` below does.
 */
export async function bootStory(page: Page, save: object, query?: string): Promise<Ctx> {
  const errors = watchErrors(page);
  await boot(page, { 'groupe-aleatoire-v4': save }, query);
  await inZone(page);
  return { page, errors, chat: page.locator('#chat'), trip: page.locator('#trip') };
}

/** The Town window's handles as the Town steps leave them in the context, for a story that opens it by itself. */
export function shopTabs(ctx: Ctx): void {
  const shop = ctx.page.locator('#wTown');
  ctx.shop = shop;
  ctx.tab = (t: string) => shop.locator(`.ftabs .ftab[data-tab="${t}"]`);
  ctx.tabPage = shop.locator('.qscroll.tbody .mpanel');
}

/** The end of every story: no page error and no console error (`watchErrors`) came up on the way. */
export function endStory(ctx: Ctx): void {
  expect(ctx.errors).toEqual([]);
}

/** A story's timeout: the longest wait of a step is its own, the rest is the steps' plain work (a CI runner with 2 cores takes about twice as long). */
export const STORY_TIMEOUT = 360_000;
