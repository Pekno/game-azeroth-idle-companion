import { describe, expect, it } from 'vitest';
import { questOfEntry } from '../../../src/sim/quests.ts';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { planQuest, questsFor } from '../../../src/sim/zone.ts';
import { createPlayer, newSave } from '../../../src/sim/player.ts';
import { outingSave } from '../../../src/sim/resume.ts';
import { DEFAULT_SETTINGS } from '../../../src/sim/types.ts';
import { DEFAULTS } from './shared.ts';

describe('sanitizeV4', () => {
  it('falls back to defaults on garbage', () => {
    expect(sanitizeV4('nope', DEFAULTS)).toEqual(DEFAULTS);
    expect(sanitizeV4({ level: 'x', xp: 7, gold: -5, rep: 300, bag: 'x' }, DEFAULTS)).toMatchObject({ level: 1, xp: 0.999999, gold: 0, rep: 100, bag: [] });
  });

  it('the loot history and the trips count (no version bump): missing or bad, an empty log and 0', () => {
    expect(DEFAULTS).toMatchObject({ lootLog: [], trips: 0 });
    expect(sanitizeV4({ lootLog: 'x', trips: 'y' }, DEFAULTS)).toMatchObject({ lootLog: [], trips: 0 });
    const e = { item: { name: 'Épée', quality: 'blue', kind: 'mace', slot: 'weapon' }, who: 'Toi', how: 'Ramassé', trip: 5, kind: 'zone', place: DEFAULTS.zone };
    const s = sanitizeV4({ lootLog: [e, { ...e, kind: 'x' }], trips: 2.6 }, DEFAULTS, CONTENT);
    expect(s.lootLog).toHaveLength(1);
    expect(s.lootLog[0]).toMatchObject({ who: 'Toi', how: 'Ramassé', trip: 5, kind: 'zone', place: DEFAULTS.zone });
    expect(s.lootLog[0].item.name).toBe('Épée');
    // The count is a whole number, at least the highest trip kept.
    expect(s.trips).toBe(5);
    expect(sanitizeV4({ trips: 2.6 }, DEFAULTS).trips).toBe(3);
  });

  it('the achievements, statistics, discoveries and boss kills (no version bump): missing or bad, none; whole numbers and known ids kept', () => {
    expect(DEFAULTS).toMatchObject({ achievements: {}, stats: {}, explored: {}, bossKills: {} });
    expect(sanitizeV4({ achievements: 'x', stats: 3, explored: [], bossKills: null }, DEFAULTS)).toMatchObject({ achievements: {}, stats: {}, explored: {}, bossKills: {} });
    const zone = CONTENT.zones[0];
    const s = sanitizeV4({ achievements: { 'ach:6': 9.6, 'ach:nope': 1 }, stats: { kills: 3.2, nope: 1, deaths: -1 }, explored: { [zone.id]: [zone.areas[0].id, zone.areas[0].id, 'area:nope'] }, bossKills: { 'dungeon:36': [2, -1, 'x'] } }, DEFAULTS, CONTENT);
    expect(s).toMatchObject({ achievements: { 'ach:6': 10 }, stats: { kills: 3 }, explored: { [zone.id]: [zone.areas[0].id] }, bossKills: { 'dungeon:36': [2, 0, 0] } });
  });

  it('keeps a valid hero, tidies the name, replaces a bad one', () => {
    expect(sanitizeV4({ name: '  brUDIN ', race: 'nain', cls: 'Mage' }, DEFAULTS)).toMatchObject({ name: 'Brudin', race: 'nain', cls: 'Mage' });
    expect(sanitizeV4({ name: 'Éloïse', race: 'troll', cls: 'Prêtre' }, DEFAULTS).name).toBe('Éloïse');
    for (const bad of ['A', 'Jean Pierre', 'R2D2', 'x'.repeat(13), 42, '']) {
      expect(sanitizeV4({ name: bad }, DEFAULTS).name, String(bad)).toBe('Aventurier');
    }
    expect(sanitizeV4({ race: 7, cls: null }, DEFAULTS)).toMatchObject({ race: 'elfe-de-la-nuit', cls: 'Druide' });
  });

  // Added to v4 without a bump: a save from before has no gender and gets the default.
  it('keeps the gender, and an older v4 save without one is a hero', () => {
    expect(DEFAULTS.gender).toBe('m');
    expect(sanitizeV4({ gender: 'f' }, DEFAULTS).gender).toBe('f');
    for (const bad of [undefined, 'x', 1, null]) expect(sanitizeV4({ gender: bad }, DEFAULTS).gender, String(bad)).toBe('m');
  });

  // Added to v4 without a bump too: the supplies, the restock and the return when out.
  it('fills in the road fields, clamped, and an older v4 save gets the defaults', () => {
    expect(DEFAULTS).toMatchObject({ supplies: { food: 5, drink: 5 }, restock: { food: 5, drink: 5 }, hearthWhenOut: true });
    const s = sanitizeV4({ supplies: { food: 3.4, drink: -2 }, restock: { food: 999, drink: 'x' }, hearthWhenOut: false }, DEFAULTS);
    expect(s).toMatchObject({ supplies: { food: 3, drink: 0 }, restock: { food: 40, drink: 5 }, hearthWhenOut: false });
    // (The outing's length is gone with the rolled track, #481: a saved `outingSteps` is ignored.)
    expect('outingSteps' in sanitizeV4({ outingSteps: 22 }, DEFAULTS)).toBe(false);
    const old = sanitizeV4({ level: 5 }, DEFAULTS);
    expect(old).toMatchObject({ supplies: { food: 5, drink: 5 }, hearthWhenOut: true });
    // The runtime player keeps its own copies.
    const p = createPlayer(CONTENT, old);
    p.supplies.food--;
    expect(toSave(p)).toMatchObject({ supplies: { food: 4, drink: 5 }, restock: { food: 5, drink: 5 } });
    expect(old.supplies.food).toBe(5);
  });

  // The supplies' tiers too (2026-10-24): one tier carried of each, and the night's pick, without a bump.
  it('fills in the supplies’ tiers: levels of the content’s tiers, else 0 (the hero’s tier, the best); the meal under way', () => {
    expect(DEFAULTS).toMatchObject({ supplyLevel: { food: 0, drink: 0 }, supplyPick: { food: 0, drink: 0 } });
    const s = sanitizeV4({ level: 22, supplyLevel: { food: 15, drink: 7 }, supplyPick: { food: 'x', drink: 5.5 } }, DEFAULTS, CONTENT);
    expect(s).toMatchObject({ supplyLevel: { food: 15, drink: 0 }, supplyPick: { food: 0, drink: 0 } });
    // Without the pack, any whole level stays: createPlayer checks it against the pack (a tier, not above the hero's level).
    const loose = sanitizeV4({ level: 22, supplyLevel: { food: 7, drink: 25 }, supplyPick: { food: 5, drink: 9 } }, DEFAULTS);
    expect(loose).toMatchObject({ supplyLevel: { food: 7, drink: 25 }, supplyPick: { food: 5, drink: 9 } });
    const p = createPlayer(CONTENT, loose);
    expect(p).toMatchObject({ supplyLevel: { food: 15, drink: 15 }, supplyPick: { food: 5, drink: 0 } });
    expect(toSave(p)).toMatchObject({ supplyLevel: { food: 15, drink: 15 }, supplyPick: { food: 5, drink: 0 } });
    expect(createPlayer(CONTENT, { ...DEFAULTS, level: 22, supplyLevel: { food: 5, drink: 1, potion: 0, mana: 0 } }).supplyLevel).toEqual({ food: 5, drink: 1, potion: 3, mana: 14 });
    // The outing's meal: its pairs; an older save's booleans (`fed`) are no meal.
    const meal = (m: unknown) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [], track: [{ kind: 'fight' }], at: 0, state: 'rest', meal: m, fed: { food: true } } }, DEFAULTS).outing!.meal;
    expect(meal({ food: { left: 12.5, rate: 9 }, drink: 'x' })).toEqual({ food: { left: 12.5, rate: 9 }, drink: { left: 0, rate: 0 } });
    expect(meal(undefined)).toEqual({ food: { left: 0, rate: 0 }, drink: { left: 0, rate: 0 } });
    // The meals on the way to a step (the outing bar's marks, 2026-10-28, without a bump): a whole count, none for garbage.
    const meals = (v: unknown) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [], track: [{ kind: 'fight', meals: v }], at: 0, state: 'road' } }, DEFAULTS).outing!.track[0].meals;
    expect(meals(2)).toBe(2);
    expect(meals(2.6)).toBe(3);
    expect(meals(500)).toBe(99);
    for (const no of [0, -1, 'x', undefined]) expect(meals(no), String(no)).toBeUndefined();
  });

  // The healing potions (2026-11-02, without a bump): the third supply, and the potion cooldown.
  it('fills in the healing potions: a save from before has none of them, the default restock and the best tier; the cooldown is whole ms', () => {
    expect(DEFAULTS).toMatchObject({ supplies: { potion: 3 }, restock: { potion: 3 }, supplyLevel: { potion: 0 }, supplyPick: { potion: 0 }, potionCd: 0 });
    // Food and drink saved, no potion key: no potions carried (not a free stack), the default restock, the best tier of the level.
    const old = sanitizeV4({ level: 22, supplies: { food: 3, drink: 2 }, restock: { food: 4, drink: 4 }, supplyLevel: { food: 15, drink: 15 } }, DEFAULTS, CONTENT);
    expect(old).toMatchObject({ supplies: { food: 3, drink: 2, potion: 0, mana: 0 }, restock: { food: 4, drink: 4, potion: 3, mana: 3 }, supplyLevel: { potion: 0 }, potionCd: 0 });
    const p = createPlayer(CONTENT, old);
    expect(p).toMatchObject({ supplies: { potion: 0 }, restock: { potion: 3 }, supplyLevel: { potion: 3, mana: 14 }, supplyPick: { potion: 0 }, potionCd: 0 });
    // (The tiers the merchant sells: the Lesser Healing Potion from level 3 and the Lesser Mana Potion from 14, the best of a level-22 hero's.)
    // Garbage: counts whole and capped, a tier that isn't the content's becomes 0, a cooldown whole and capped at a day, none for a negative.
    const s = sanitizeV4({ level: 22, supplies: { potion: 7.4 }, restock: { potion: 999 }, supplyLevel: { potion: 12 }, supplyPick: { potion: 7 }, potionCd: 90_000.4 }, DEFAULTS, CONTENT);
    expect(s).toMatchObject({ supplies: { potion: 7 }, restock: { potion: 40 }, supplyLevel: { potion: 12 }, supplyPick: { potion: 0 }, potionCd: 90_000 });
    expect(sanitizeV4({ potionCd: -5 }, DEFAULTS).potionCd).toBe(0);
    expect(sanitizeV4({ potionCd: 'x' }, DEFAULTS).potionCd).toBe(0);
    expect(sanitizeV4({ potionCd: 1e12 }, DEFAULTS).potionCd).toBe(24 * 3_600_000);
    // The runtime player round-trips them: the count, the tier carried and the cooldown left.
    const q = createPlayer(CONTENT, { ...s, supplyPick: { food: 0, drink: 0, potion: 12, mana: 0 } });
    q.supplies.potion--;
    expect(toSave(q)).toMatchObject({ supplies: { potion: 6 }, supplyLevel: { potion: 12 }, supplyPick: { potion: 12 }, potionCd: 90_000 });
  });

  // The Hearthstone's cooldown (v121, without a bump): game ms left like the potion's, and the way home on foot in the outing.
  it('keeps the Hearthstone’s cooldown (whole ms, capped at a day, 0 when ready) and the way home on foot in the outing', () => {
    expect(DEFAULTS).toMatchObject({ hearthCd: 0 });
    expect(sanitizeV4({ hearthCd: 3_599_999.6 }, DEFAULTS, CONTENT).hearthCd).toBe(3_600_000);
    expect(sanitizeV4({ hearthCd: -5 }, DEFAULTS).hearthCd).toBe(0);
    expect(sanitizeV4({ hearthCd: 'x' }, DEFAULTS).hearthCd).toBe(0);
    expect(sanitizeV4({}, DEFAULTS).hearthCd).toBe(0);
    expect(sanitizeV4({ hearthCd: 1e12 }, DEFAULTS).hearthCd).toBe(24 * 3_600_000);
    const p = createPlayer(CONTENT, { ...DEFAULTS, hearthCd: 1_800_000 });
    expect(p.hearthCd).toBe(1_800_000);
    expect(toSave(p).hearthCd).toBe(1_800_000);
    expect(toSave(createPlayer(CONTENT, DEFAULTS)).hearthCd).toBe(0);
    // The outing's `walk` (the ms of the walk home) and `walked` (the road walked out, #42): whole, 1..10 h, else absent.
    const out = (walk: unknown, walked?: unknown) => sanitizeV4({ outing: { zone: DEFAULTS.zone, route: true, plans: [], track: [{ kind: 'fight' }], at: 1, state: 'inn', t: 100, walk, walked, life: [] } }, DEFAULTS, CONTENT).outing;
    expect(out(3500.4)).toMatchObject({ state: 'inn', walk: 3500 });
    for (const bad of [0, -1, 'x', undefined, null]) expect(out(bad)?.walk, String(bad)).toBeUndefined();
    expect(out(1e12)).toMatchObject({ walk: 36_000_000 });
    expect(out(3500, 28_570.4)).toMatchObject({ walk: 3500, walked: 28_570 });
    for (const bad of [0, -1, 'x', undefined, null]) expect(out(3500, bad)?.walked, String(bad)).toBeUndefined();
    expect(out(3500, 1e12)).toMatchObject({ walked: 36_000_000 });
    // The night's town (#502): a `town:…` id of at most 64 characters, else absent.
    const town = (v: unknown) => sanitizeV4({ outing: { zone: DEFAULTS.zone, plans: [], track: [{ kind: 'fight' }], at: 1, state: 'inn', t: 100, town: v, life: [] } }, DEFAULTS, CONTENT).outing?.town;
    expect(town('town:inn:3296')).toBe('town:inn:3296');
    for (const bad of ['inn:3296', `town:${'x'.repeat(60)}`, 7, null, undefined]) expect(town(bad), String(bad)).toBeUndefined();
    // The trip to a class trainer's town (#502): ms from 0 to ten hours, omitted at 0.
    const train = (v: unknown) => sanitizeV4({ outing: { zone: DEFAULTS.zone, plans: [], track: [{ kind: 'fight' }], at: 1, state: 'inn', t: 100, town: 'town:inn:1', train: v, life: [] } }, DEFAULTS, CONTENT).outing?.train;
    expect(train(45_000.4)).toBe(45_000);
    for (const bad of [0, -5, 'x', null, undefined]) expect(train(bad), String(bad)).toBeUndefined();
    expect(train(99_000_000)).toBe(36_000_000);
  });

  // The quests' entry on the outing's plans, and an objective met waiting for its turn-in (2026-10-24, without a bump).
  it('keeps the outing\'s quests by their index in the zone (−1 for none or garbage) and an objective met', () => {
    const g = new Game({ content: CONTENT, seed: 4, save: DEFAULTS });
    const zd = g.zoneDef();
    // (A route holds a giver and its objective when the hero has a quest to take.)
    const plan = planQuest(g, questsFor(g, zd)[0]);
    g.zone.track = g.zone.routeTrack = [{ kind: 'quest', plan }, { kind: 'objective', plan }];
    const out = outingSave(g);
    expect(out.route).toBe(true);
    expect(out.plans.length).toBeGreaterThan(0);
    for (const p of out.plans) expect(questOfEntry(zd, p.quest)?.name, p.name).toBe(p.name);
    // Written, read back: the same entries.
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, out))), DEFAULTS, CONTENT).outing!;
    expect(back.plans.map((p) => p.quest)).toEqual(out.plans.map((p) => p.quest));
    // A whole number from −1, else −1 (an older save's plans have none).
    const quests = [3, -1, 1.5, -4, 'x', undefined].map((quest) => ({ name: 'Q', quest }));
    const task = (done: unknown) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: quests, track: [{ kind: 'fight' }], at: 0, task: { plan: 0, got: [1, 2, 'x', -3, 1e6], tries: 0, ready: true, done } } }, DEFAULTS).outing!;
    expect(task(true).plans.map((p) => p.quest)).toEqual([3, -1, -1, -1, -1, -1]);
    // (An older save's single `task` loads as a log of one, its quest read from the plan it points at: 2026-12-06.)
    expect(task(true).log).toEqual([{ quest: 3, name: 'Q', got: [1, 2, 0, 0, 999], tries: 0, turns: 0, ready: true, done: true }]);
    for (const no of [false, 'yes', 1, undefined]) expect(task(no).log, String(no)).toEqual([{ quest: 3, name: 'Q', got: [1, 2, 0, 0, 999], tries: 0, turns: 0, ready: true }]);
    // A plan of before v121 (a rolled objective, `obj`) is no outing: a new one from the inn.
    expect(sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [{ name: 'Q', obj: 'pack', target: 'loup', need: 1, item: '', npc: 'x', quest: 3 }], track: [{ kind: 'fight' }], at: 0, task: null } }, DEFAULTS).outing).toBeNull();
  });

  // #481: an outing saved without `route` is the rolled track of before. Its track is dropped, the rest is kept, and the resume starts a route from the saved spot.
  it('an old outing with no `route` drops its track, and resuming it starts a route from the saved spot', () => {
    const g0 = new Game({ content: CONTENT, seed: 4, save: DEFAULTS });
    const spot = g0.zone.at ?? [0, 0];
    const old = { zone: DEFAULTS.zone, plans: [], track: [{ kind: 'fight' }, { kind: 'fight' }, { kind: 'fight' }], at: 2, state: 'road', pos: [Math.round(spot[0]) + 40, Math.round(spot[1]) + 40], hearth: true };
    const s = sanitizeV4(JSON.parse(JSON.stringify({ ...DEFAULTS, outing: old })), DEFAULTS, CONTENT);
    expect(s.outing).toMatchObject({ track: [], at: 0, hearth: true });
    expect(s.outing!.route).toBeUndefined();
    const g = new Game({ seed: 4, content: CONTENT, save: s });
    expect(g.zone.routeTrack).toBe(g.zone.track);
    expect(g.zone.outing).toBe(0);
    expect(g.zone.at).toEqual(old.pos);
  });

  // The options too (2026-10-23): session-only before, saved with the hero now, without a bump.
  it('fills in the options, each on its own; an older v4 save gets the defaults', () => {
    expect(DEFAULTS.settings).toEqual({ autoAccept: false, rollPolicy: 'manual', invitePolicy: 'manual', recruitPolicy: 'manual', innShop: false, autoTravel: false, wishFirst: false, lootPolicy: 'all', autoTrain: true, awayDungeons: true, hideOffline: false });
    expect(DEFAULTS.settings).toEqual(DEFAULT_SETTINGS);
    const mine = { autoAccept: true, rollPolicy: 'aggressive', invitePolicy: 'support', recruitPolicy: 'good', innShop: true, autoTravel: true, wishFirst: true, lootPolicy: 'keep', autoTrain: false, awayDungeons: false, hideOffline: true };
    expect(sanitizeV4({ settings: mine }, DEFAULTS).settings).toEqual(mine);
    // Automatic travel is off for a new hero (the owner, 2026-12-16; on by default from #339 to then): a save that stored a value keeps it, one with none takes the default.
    expect(sanitizeV4({ settings: { autoTravel: true } }, DEFAULTS).settings.autoTravel).toBe(true);
    expect(sanitizeV4({ settings: { autoTravel: false } }, DEFAULTS).settings.autoTravel).toBe(false);
    expect(sanitizeV4({ settings: { autoAccept: true } }, DEFAULTS).settings.autoTravel).toBe(false);
    // A bad value takes its default, the others stay.
    const bad = sanitizeV4({ settings: { autoAccept: 'yes', rollPolicy: 'greedy', autoRoll: 1, invitePolicy: 'everyone', recruitPolicy: 'everyone', innShop: null, autoTravel: true, lootPolicy: 'grab' } }, DEFAULTS);
    expect(bad.settings).toEqual({ ...DEFAULT_SETTINGS, autoTravel: true });
    for (const junk of [undefined, null, 3, 'x', []]) expect(sanitizeV4({ settings: junk }, DEFAULTS).settings, String(junk)).toEqual(DEFAULT_SETTINGS);
    // An older v4 save, without them.
    const { settings: _, ...old } = DEFAULTS;
    expect(sanitizeV4(old, DEFAULTS).settings).toEqual(DEFAULT_SETTINGS);
  });

  // « Recrutement » (2026-10-25, without a bump: nothing is live).
  it('keeps the recruit policy; a missing or bad one reads « Je décide »', () => {
    const policy = (settings: unknown) => sanitizeV4({ settings }, DEFAULTS).settings.recruitPolicy;
    for (const p of ['manual', 'good', 'all'] as const) expect(policy({ recruitPolicy: p }), p).toBe(p);
    for (const junk of [undefined, null, 'everyone', 'Good', 1, true, []]) expect(policy({ recruitPolicy: junk }), String(junk)).toBe('manual');
    // A save of before it, its other options kept.
    expect(sanitizeV4({ settings: { invitePolicy: 'all', rollPolicy: 'fair' } }, DEFAULTS).settings).toEqual({ ...DEFAULT_SETTINGS, invitePolicy: 'all', rollPolicy: 'fair' });
    // Defaults written before the field existed still give « Je décide ».
    const { recruitPolicy: _, ...older } = DEFAULT_SETTINGS;
    expect(sanitizeV4({ settings: {} }, { ...DEFAULTS, settings: older as typeof DEFAULTS.settings }).settings.recruitPolicy).toBe('manual');
  });

  // The roll policy replaced the `autoRoll` flag (2026-10-23, without a bump).
  it('maps the old automatic rolls to a roll policy: on is the fair one, off is manual; a policy wins over the flag', () => {
    const old = (settings: Record<string, unknown>) => sanitizeV4({ settings: { autoAccept: true, invitePolicy: 'none', innShop: false, autoTravel: false, ...settings } }, DEFAULTS).settings;
    expect(old({ autoRoll: true })).toEqual({ autoAccept: true, rollPolicy: 'fair', invitePolicy: 'none', recruitPolicy: 'manual', innShop: false, autoTravel: false, wishFirst: false, lootPolicy: 'all', autoTrain: true, awayDungeons: true, hideOffline: false });
    expect(old({ autoRoll: false }).rollPolicy).toBe('manual');
    expect(old({}).rollPolicy).toBe('manual');
    expect(old({ autoRoll: true, rollPolicy: 'aggressive' }).rollPolicy).toBe('aggressive');
    expect(old({ autoRoll: true, rollPolicy: 'nope' }).rollPolicy).toBe('fair');
    expect(old({ autoRoll: true })).not.toHaveProperty('autoRoll');
  });

  it('drops a companion who is not a member and items in the wrong slot', () => {
    const s = sanitizeV4({ companion: 'Ghost', equipment: { head: { name: 'Bottes', quality: 'green', kind: 'boots', slot: 'feet', use: [], level: 1, price: 1, stats: [] } } }, DEFAULTS);
    expect(s.companion).toBeNull();
    expect(s.equipment).toEqual({});
  });

  it('keeps an item’s class lock (`only`) and drops an empty one', () => {
    const it = { name: 'Robe', quality: 'green', kind: 'chest', slot: 'chest', use: ['Prêtre'], only: ['Prêtre', 'Mage'], level: 1, price: 1, stats: [] };
    const s = sanitizeV4({ bag: [it, { ...it, name: 'Nue', only: [] }] }, DEFAULTS);
    expect(s.bag[0].only).toEqual(['Prêtre', 'Mage']);
    expect(s.bag[1].only).toBeUndefined();
    expect(sanitizeV4(JSON.parse(JSON.stringify(s)), DEFAULTS).bag[0].only).toEqual(['Prêtre', 'Mage']);
  });

  // The spells, the rotation bar and « Apprendre automatiquement » (2026-10-31, without a bump).
  it('keeps the spells as whole ids and the bar as up to ten line names; anything else is none', () => {
    expect(sanitizeV4({ spells: [686, 687, 686, 'x', 1.5, -3, 0, null, 688] }, DEFAULTS).spells).toEqual([686, 687, 688]);
    for (const junk of [undefined, null, 'x', 4, {}, [], ['a']]) expect(sanitizeV4({ spells: junk }, DEFAULTS).spells, String(junk)).toBeNull();
    const bar = ['Fireball', null, 'Frostbolt', 4, '', 'x'.repeat(61), ...Array(8).fill('Blizzard')];
    expect(sanitizeV4({ bar }, DEFAULTS).bar).toEqual(['Fireball', null, 'Frostbolt', null, null, null, 'Blizzard', 'Blizzard', 'Blizzard', 'Blizzard']);
    for (const junk of [undefined, null, 'Fireball', 3, {}]) expect(sanitizeV4({ bar: junk }, DEFAULTS).bar, String(junk)).toBeNull();
    expect(sanitizeV4({ bar: [] }, DEFAULTS).bar).toEqual([]);
    // The beasts' forms' bars: each read the same way, anything else dropped.
    expect(sanitizeV4({ formBars: { bear: ['Maul', 3, null], cat: 'Claw', moonkin: ['Wrath'], stealth: ['Garrote'], defensive: ['Taunt'] } }, DEFAULTS).formBars).toEqual({ bear: ['Maul', null, null], stealth: ['Garrote'], defensive: ['Taunt'] });
    for (const junk of [undefined, null, 'Maul', 3, []]) expect(sanitizeV4({ formBars: junk }, DEFAULTS).formBars, String(junk)).toEqual({});
    // « Apprendre automatiquement » is on when missing or not a flag.
    expect(sanitizeV4({ settings: { autoTrain: false } }, DEFAULTS).settings.autoTrain).toBe(false);
    for (const junk of [undefined, null, 'no', 0]) expect(sanitizeV4({ settings: { autoTrain: junk } }, DEFAULTS).settings.autoTrain, String(junk)).toBe(true);
    // « Donjons en mon absence » (R4) is on when missing or not a flag.
    expect(sanitizeV4({ settings: { awayDungeons: false } }, DEFAULTS).settings.awayDungeons).toBe(false);
    for (const junk of [undefined, null, 'no', 0]) expect(sanitizeV4({ settings: { awayDungeons: junk } }, DEFAULTS).settings.awayDungeons, String(junk)).toBe(true);
    // « Masquer hors ligne » (2026-11-15) is on only when it is `true`.
    expect(sanitizeV4({ settings: { hideOffline: true } }, DEFAULTS).settings.hideOffline).toBe(true);
    for (const junk of [undefined, null, 'yes', 1, {}]) expect(sanitizeV4({ settings: { hideOffline: junk } }, DEFAULTS).settings.hideOffline, String(junk)).toBe(false);
  });

  it('createPlayer keeps the ids and the lines of the class, and teaches an older save the ranks of its level', () => {
    const mage = (over: object) => createPlayer(CONTENT, { ...newSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), ...over });
    const lines = CONTENT.classSpells.Mage.lines;
    const start = CONTENT.classSpells.Mage.start;
    const rank = (line: string, n: number) => lines.find((l) => l.line === line)!.ranks[n].id;
    // A new hero knows the class's start, and nothing else.
    expect(mage({}).spells).toEqual(start);
    expect(mage({}).bar).toBeNull();
    // Another class's ids and unknown ones are dropped; the bar's unknown lines become empty slots.
    const warrior = CONTENT.classSpells.Guerrier.start[0];
    expect(mage({ spells: [...start, warrior, 99999999, rank('Frostbolt', 0)], bar: ['Frostbolt', 'Heroic Strike', null, 'Fireball'] })).toMatchObject({ spells: [...start, rank('Frostbolt', 0)], bar: ['Frostbolt', null, null, 'Fireball'] });
    // No spell of the class listed (an older save, another class's list): the start and every rank up to the level.
    for (const spells of [null, [warrior]]) {
      const old = mage({ spells, level: 12 });
      const upTo = lines.filter((l) => l.talent === undefined).flatMap((l) => l.ranks.filter((r) => r.level <= 12).map((r) => r.id));
      expect([...old.spells].sort((a, b) => a - b)).toEqual([...new Set([...start, ...upTo])].sort((a, b) => a - b));
      expect(old.spells).toContain(rank('Frostbolt', 1));
      expect(old.spells).not.toContain(rank('Frostbolt', 2));
    }
    // Written, read back.
    const p = mage({ level: 12, spells: [...start, rank('Fireball', 1)], bar: ['Fireball', null, 'Frostbolt'] });
    expect(toSave(p)).toMatchObject({ spells: [...start, rank('Fireball', 1)], bar: ['Fireball', null, 'Frostbolt'] });
    expect(createPlayer(CONTENT, sanitizeV4(JSON.parse(JSON.stringify(toSave(p))), DEFAULTS, CONTENT))).toMatchObject({ spells: p.spells, bar: p.bar });
  });

  it('caps the bag and the guild name', () => {
    const it = { name: 'X', quality: 'green', kind: 'ring', slot: 'ring', use: [], level: 1, price: 1, stats: [] };
    const s = sanitizeV4({ bag: Array(30).fill(it), guild: { name: 'x'.repeat(40) } }, DEFAULTS);
    expect(s.bag).toHaveLength(16);
    expect(s.guild.name).toHaveLength(24);
  });
});

describe('ids the content does not know', () => {
  it('an unknown class or race falls back to the pack defaults', () => {
    const p = createPlayer(CONTENT, { ...DEFAULTS, race: 'elfe-gris', cls: 'Barde' });
    expect(p).toMatchObject({ race: 'elfe-de-la-nuit', cls: 'Druide' });
    expect(p.equipment.weapon?.name).toBe('Handcrafted Staff');
  });

  it('an item whose id the world lacks keeps its name and stats without the id: in the bag, worn, in an open loot window', () => {
    const lost = { id: 'item:999999', name: 'Plastron perdu', quality: 'green', kind: 'chest', slot: 'chest', use: ['Druide'], level: 12, price: 300, armor: 61, stats: [{ stat: 'Endurance', v: 3 }] };
    const stick = CONTENT.items['item:5375'];
    const raw = {
      ...DEFAULTS,
      bag: [lost, stick],
      equipment: { chest: lost },
      outing: {
        zone: DEFAULTS.zone,
        route: true,
        plans: [],
        track: [{ kind: 'fight' }, { kind: 'fight' }],
        at: 1,
        state: 'loot',
        t: 500,
        loot: { name: 'Loup', src: 'kill', rows: [{ kind: 'item', it: lost, count: 1 }, { kind: 'item', it: stick, count: 2 }] },
      },
    };
    const s = sanitizeV4(JSON.parse(JSON.stringify(raw)), DEFAULTS, CONTENT);
    const kept = { name: 'Plastron perdu', quality: 'green', kind: 'chest', armor: 61, stats: [{ stat: 'Endurance', v: 3 }] };
    const p = createPlayer(CONTENT, s);
    for (const it of [p.bag[0], p.equipment.chest!]) {
      expect(it).toMatchObject(kept);
      expect(it.id).toBeUndefined();
    }
    // A world item keeps its id (its icon, its stack, its set are looked up by it).
    expect(p.bag[1]).toMatchObject({ id: 'item:5375', name: 'Scratching Stick' });
    const g = new Game({ seed: 1, content: CONTENT, save: s });
    expect(g.zone.phase).toBe('loot');
    const rows = g.loot!.rows.map((r) => (r.kind === 'item' ? r.it : null));
    expect(rows[0]).toMatchObject(kept);
    expect(rows[0]!.id).toBeUndefined();
    expect(rows[1]).toMatchObject({ id: 'item:5375', name: 'Scratching Stick' });
  });

  it('an old saved pile carrying a rare’s `prize` loads without it', () => {
    const stick = CONTENT.items['item:5375'];
    const raw = {
      ...DEFAULTS,
      outing: { zone: DEFAULTS.zone, route: true, plans: [], track: [{ kind: 'fight' }, { kind: 'fight' }], at: 1, state: 'loot', t: 500, loot: { name: 'Brashclaw', src: 'kill', rows: [{ kind: 'item', it: stick, count: 1, won: true, prize: 'Sergeant Brashclaw' }] } },
    };
    const s = sanitizeV4(JSON.parse(JSON.stringify(raw)), DEFAULTS, CONTENT);
    expect(s.outing!.loot!.rows[0]).toEqual({ kind: 'item', it: expect.objectContaining({ id: 'item:5375' }), count: 1, won: true });
    const g = new Game({ seed: 1, content: CONTENT, save: s });
    expect(g.loot!.rows[0]).not.toHaveProperty('prize');
  });
});
