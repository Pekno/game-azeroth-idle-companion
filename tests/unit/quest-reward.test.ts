import { questEntry } from '../../src/sim/quests.ts';
import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { assertContent } from '../../src/content/index.ts';
import type { Content, QuestReward } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { SaveV4 } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, type PilotOptions } from '../../src/sim/headless.ts';
import { defaultSave, isJunk } from '../../src/sim/player.ts';
import { questText } from '../../src/sim/quest-text.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { carriedTier } from '../../src/sim/road.ts';
import type { ClassId, Item } from '../../src/sim/types.ts';
import { planQuest, questDef, questPick, type OutingNode, type QuestPlan } from '../../src/sim/zone.ts';
import { asKill, onlyQuest } from './helpers/quests.ts';

/*
 * A quest's own reward (QuestDef.reward, Classic's: sim zone.ts questReward), on Elwynn Forest's quests: the gear given
 * and the pick of a choice, straight to the hero; food and drink to the supplies; nothing on a give-up or when the
 * hearthstone takes the quest home. The texts filled in for the hero (sim/quest-text.ts), and the plan's quest index
 * through the save.
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
/** A zone's quest's index in its list, by name. */
const questAt = (zone: string, name: string): number => CONTENT.zones.find((z) => z.id === zone)!.quests.findIndex((q) => q.name === name);
/** Elwynn's quest at an index of its list.
const zoneQuest = (i: number) => CONTENT.zones.find((z) => z.id === ELWYNN)!.quests[i];
/** Elwynn's quest at an index of its list. */
const zoneQuest = (i: number) => CONTENT.zones.find((z) => z.id === ELWYNN)!.quests[i];
/** Elwynn's quests: Goldtooth gives the Lion-stamped Gloves (leather). */
const GOLDTOOTH = questAt(ELWYNN, 'Goldtooth');
const GLOVES = 'item:1359';
/** Wolves Across the Border: a pick of cloth shoes or leather bracers. */
const WOLVES = questAt(ELWYNN, 'Wolves Across the Border');
/** Report to Goldshire: a shield no druid can use. */
const GOLDSHIRE = questAt(ELWYNN, 'Report to Goldshire');
/** A Threat Within: nothing. */
const THREAT = questAt(ELWYNN, 'A Threat Within');
/** Rest and Relaxation: 5 food. */
const REST = questAt(ELWYNN, 'Rest and Relaxation');
/** Tirisfal's The Scarlet Crusade: 5 drink and a pick. */
const SCARLET = questAt('zone:85', 'The Scarlet Crusade');
/** Each zone's target for a pack (a monster that carries coins) and for an elite. */
const TARGETS: Record<string, { pack: string; elite?: string }> = {
  [ELWYNN]: { pack: 'npc:38@12', elite: 'npc:448@12' },
  'zone:85': { pack: 'npc:1506@85' },
};
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** The world with Elwynn's quests' rewards replaced (by index). */
const withRewards = (rewards: Record<number, QuestReward | null>): Content => {
  const p = cloneContent();
  const qs = p.zones.find((z) => z.id === ELWYNN)!.quests;
  for (const [i, r] of Object.entries(rewards)) {
    if (r) qs[Number(i)].reward = r;
    else delete qs[Number(i)].reward;
  }
  return assertContent(p);
};

/** A level-10 hero in Elwynn Forest (1-10): the default night elf druid, or another class. */
function hero(seed: number, cls: ClassId = 'Druide', race = 'elfe-de-la-nuit', content: Content = CONTENT, over: Partial<SaveV4> = {}): Game {
  const g = new Game({ seed, content, save: { ...trainedSave(content, { name: 'Testeur', race, cls }), zone: ELWYNN, level: 10, ...over } });
  g.settings.invitePolicy = 'none';
  return g;
}

/** The zone's quest `i` on the track (a giver, then its objective: a pack of Defias Bandits, or Hogger, then the giver again, where it is handed in), the group at its giver. */
function questOn(g: Game, i: number, obj: 'pack' | 'elite' = 'pack'): QuestPlan {
  const zd = g.zoneDef();
  const t = TARGETS[zd.id];
  const def = asKill(zd.quests[i], (obj === 'elite' ? t.elite : t.pack)!);
  onlyQuest(g, def);
  const plan: QuestPlan = planQuest(g, def);
  const fights = (n: number): OutingNode[] => Array.from({ length: n }, () => ({ kind: 'fight' }));
  Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'quest', plan }, ...fights(7)], outing: 0, task: null, phase: 'wait', t: 0, event: null });
  return plan;
}

// 8 minutes since step 3 of #481: a kill walks to the grid's nearest camp, a longer walk than the importer's place.
/** Steps with the pilot (the frames answered at once, the loot taken) until `done`. */
function run(g: Game, done: () => boolean, pilot: PilotOptions = { quests: 'now', loot: 'take' }, max = 8 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing}, event ${g.zone.event?.kind})`);
    autopilot(g, pilot);
    g.step();
  }
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
/** What the hero holds, worn and in the bag. */
const held = (g: Game): Item[] => [...g.player.bag, ...Object.values(g.player.equipment)].filter((it): it is Item => !!it);
const holds = (g: Game, id: string) => held(g).some((it) => it.id === id);

describe('the reward of a quest done', () => {
  it('the gear given ends on the hero (worn as an upgrade), with a « Récompense : » line after « Quête terminée »', () => {
    const g = hero(1);
    expect(holds(g, GLOVES)).toBe(false);
    const plan = questOn(g, GOLDTOOTH);
    expect(plan).toMatchObject({ quest: questEntry(zoneQuest(GOLDTOOTH)), reward: { items: [GLOVES] } });
    run(g, () => g.zone.quests === 1);
    const lines = chat(g);
    const done = lines.findIndex((l) => l.startsWith('Quête terminée : Goldtooth.'));
    const reward = lines.indexOf('Récompense : Lion-stamped Gloves.');
    expect(done).toBeGreaterThanOrEqual(0);
    expect(reward).toBeGreaterThan(done);
    expect(holds(g, GLOVES)).toBe(true);
    // An upgrade for the druid's bare hands: worn at once.
    expect(g.player.equipment.hands?.id).toBe(GLOVES);
    expect(g.lootLog[0]).toMatchObject({ item: { id: GLOVES }, who: 'Toi', how: 'Quête' });
    expect(g.zone.rewards).toMatchObject({ items: { white: 1, green: 0, blue: 0 }, food: 0, drink: 0 });
  });

  it('a choice: the hero takes the biggest upgrade, else the item worth the most, the first on a tie', () => {
    // The Bloodstained Knife (9, req 4) is an upgrade for the druid at 10; Dargol's Hauberk (13, mail) no druid wears.
    const KNIFE = 'item:3225';
    const HAUBERK = 'item:3330';
    // (A feral druid: a healer takes no interest in a dagger's damage, Pawn's sum.)
    expect(questPick(hero(1, 'Druide', 'elfe-de-la-nuit', CONTENT, { role: 'dps' }), [KNIFE, HAUBERK])?.id).toBe(KNIFE);
    // At 3 the knife can't be worn yet: neither is an upgrade, the hauberk is worth the most.
    expect(questPick(hero(1, 'Druide', 'elfe-de-la-nuit', CONTENT, { level: 3 }), [KNIFE, HAUBERK])?.id).toBe(HAUBERK);
    // A warrior at 10: both are upgrades.
    // (Pawn's sum: the protection warrior weighs the dagger's damage a second over the hauberk's armor.)
    expect(questPick(hero(1, 'Guerrier', 'humain'), [KNIFE, HAUBERK])?.id).toBe(KNIFE);
    // Unknown ids are skipped; a tie goes to the first.
    expect(questPick(hero(1), ['item:999999'])).toBeNull();
    const same = cloneContent();
    same.items[KNIFE].price = same.items[HAUBERK].price;
    const low = hero(1, 'Druide', 'elfe-de-la-nuit', assertContent(same), { level: 3 });
    expect(questPick(low, [KNIFE, HAUBERK])?.id).toBe(KNIFE);
    expect(questPick(low, [HAUBERK, KNIFE])?.id).toBe(HAUBERK);
    // In play: the pick is given (the leather bracers), the other one isn't (the cloth shoes).
    const g = hero(2);
    questOn(g, WOLVES);
    run(g, () => g.zone.quests === 1);
    expect(chat(g)).toContain('Récompense : Wolfskin Bracers.');
    expect([holds(g, 'item:6070'), holds(g, 'item:80')]).toEqual([true, false]);
  });

  it('an item the class can\'t use lands in the bag as junk, for the innkeeper', () => {
    const g = hero(3);
    questOn(g, GOLDSHIRE);
    run(g, () => g.zone.quests === 1);
    const it = g.player.bag.find((x) => x.id === 'item:6078');
    expect(it).toBeDefined();
    expect(isJunk(g, it!)).toBe(true);
    expect(chat(g)).toContain('Récompense : Pikeman Shield.');
  });

  it('a quest with an empty reward, or none, gives nothing and says nothing', () => {
    for (const content of [CONTENT, withRewards({ [THREAT]: null })]) {
      const g = hero(4, 'Druide', 'elfe-de-la-nuit', content);
      questOn(g, THREAT);
      run(g, () => g.zone.task !== null);
      chat(g);
      run(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin', { loot: 'take' });
      const atTurnIn = { bag: g.player.bag.length, supplies: { ...g.player.supplies } };
      // No meal between the frame and the end: the fights left the druid hurt, and a meal eats the supplies.
      for (const m of g.group) m.hp = m.mana = 100;
      run(g, () => g.zone.quests === 1);
      expect(chat(g).filter((l) => l.startsWith('Récompense'))).toEqual([]);
      expect(g.player.bag.length).toBe(atTurnIn.bag);
      expect(g.player.supplies).toEqual(atTurnIn.supplies);
      expect(g.lootLog.some((e) => e.how === 'Quête')).toBe(false);
      expect(g.zone.rewards).toMatchObject({ items: { green: 0, white: 0 }, food: 0, drink: 0 });
    }
  });

  it('food: 5 adds five to the supplies, up to the most a bag carries', () => {
    const g = hero(6);
    questOn(g, REST);
    run(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin');
    const n = g.player.supplies.food;
    chat(g);
    // Not hurt: a meal begins as the frame closes, and eats a unit.
    for (const m of g.group) m.hp = m.mana = 100;
    g.dispatch({ type: 'completeQuest' });
    expect(g.player.supplies.food).toBe(n + 5);
    expect(chat(g)).toContain(`Récompense : 5 × ${carriedTier(g, 'food').name}.`);
    expect(g.zone.rewards.food).toBe(5);
    // Two short of the cap: two; at the cap: nothing, and no line.
    for (const [have, add] of [[CONFIG.supplies.max - 2, 2], [CONFIG.supplies.max, 0]] as const) {
      const h = hero(7);
      questOn(h, REST);
      run(h, () => h.zone.phase === 'event' && h.zone.event?.kind === 'turnin');
      h.player.supplies.food = have;
      chat(h);
      for (const m of h.group) m.hp = m.mana = 100;
      h.dispatch({ type: 'completeQuest' });
      expect(h.player.supplies.food).toBe(CONFIG.supplies.max);
      expect(chat(h).filter((l) => l.startsWith('Récompense'))).toEqual(add ? [`Récompense : ${add} × ${carriedTier(h, 'food').name}.`] : []);
    }
  });

  it('drink: 5 is drink for a hero who drinks (the druid), food for one who doesn\'t (a warrior)', () => {
    for (const [cls, race, kind] of [['Druide', 'tauren', 'drink'], ['Guerrier', 'orc', 'food']] as const) {
      // The Scarlet Crusade, in Tirisfal Glades.
      const g = hero(8, cls, race, CONTENT, { zone: 'zone:85' });
      questOn(g, SCARLET);
      run(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin');
      const before = { ...g.player.supplies };
      for (const m of g.group) m.hp = m.mana = 100;
      g.dispatch({ type: 'completeQuest' });
      expect(g.player.supplies[kind], cls).toBe(before[kind] + 5);
      const other = kind === 'food' ? 'drink' : 'food';
      expect(g.player.supplies[other], cls).toBe(before[other]);
      expect(g.zone.rewards[kind], cls).toBe(5);
    }
  });

  it('the elite quest rolls the elite’s table once, as any kill does: no extra roll', () => {
    const content = cloneContent();
    content.lootTables['test:elite'] = { rows: [{ chance: 100, item: 'item:2589' }] };
    content.zones.find((z) => z.id === ELWYNN)!.mobs.find((m) => m.id === 'npc:448@12')!.loot = 'test:elite';
    // (Hogger is an elite: a bare hero needs the levels to take him alone.)
    const g = hero(11, 'Guerrier', 'humain', assertContent(content), { level: 30 });
    questOn(g, GOLDTOOTH, 'elite');
    run(g, () => g.zone.task !== null);
    run(g, () => g.zone.fight?.obj === 'kill' && !!g.loot);
    const items = g.loot!.rows.flatMap((r) => (r.kind === 'item' ? [r] : []));
    expect(items.map((r) => [r.it.id, r.count])).toEqual([['item:2589', 1]]);
  });

  it('nothing on a quest given up after its deaths, nor on one the hearthstone takes home', () => {
    // A mage killed twice on the elite (Hogger): the quest given up. (Over the level a lone mage can beat him, else the quest is put off: quest-skull.test.ts.)
    const g = hero(9, 'Mage', 'humain', CONTENT, { level: 25 });
    questOn(g, GOLDTOOTH, 'elite');
    run(g, () => g.zone.task !== null);
    const die = () => {
      run(g, () => g.zone.phase === 'fight');
      // (The fight's unit holds the life now: the Mate's percent is written from it every tick; the hero is kept at one life each tick, a level-25 mage kills a grey monster before it lands a blow.)
      run(g, () => {
        const u = g.zone.fight?.combat.units.get('hero');
        if (u && u.hp > 1) u.hp = 1;
        return g.zone.phase === 'dead';
      });
    };
    die();
    run(g, () => g.zone.phase !== 'dead');
    // (The first death gave the quest up, `quest.maxDeaths`: the second is on the next fight's step.)
    expect(g.zone.task).toBeNull();
    expect(g.zone.track[1].failed).toBe(true);
    run(g, () => g.zone.outing === 2);
    expect(g.zone.quests).toBe(0);
    expect(holds(g, GLOVES)).toBe(false);
    expect(chat(g).filter((l) => l.startsWith('Récompense'))).toEqual([]);
    // Taken, then the hearthstone before its objective: the inn, no reward.
    const h = hero(10);
    questOn(h, GOLDTOOTH);
    run(h, () => h.zone.task !== null);
    h.dispatch({ type: 'hearth' });
    run(h, () => h.zone.phase === 'inn');
    expect(h.zone.task).toBeNull();
    expect(h.zone.quests).toBe(0);
    expect(holds(h, GLOVES)).toBe(false);
    expect(chat(h).filter((l) => l.startsWith('Récompense'))).toEqual([]);
  });
});

describe('the quest\'s texts', () => {
  it('fill in the hero\'s name, class, race and gender, and the line breaks; any other $ stays', () => {
    const g = hero(1);
    const { name } = g.player;
    expect(questText(g, 'Bonjour, $N ! Toi, $n.')).toBe(`Bonjour, ${name} ! Toi, ${name}.`);
    expect(questText(g, 'Un $C, un $c ; $R, $r.')).toBe(`Un ${g.hero.clsName}, un ${g.hero.clsName} ; ${g.hero.raceName}, ${g.hero.raceName}.`);
    expect(questText(g, '$Gaventurier:aventurière; et $gfrère:sœur;')).toBe('aventurier et frère');
    expect(questText(g, 'Un.$BDeux.$b$BTrois.')).toBe('Un.\nDeux.\n\nTrois.');
    expect(questText(g, '$X et $5 restent, $ aussi.')).toBe('$X et $5 restent, $ aussi.');
    const f = hero(1, 'Druide', 'elfe-de-la-nuit', CONTENT, { gender: 'f' });
    expect(questText(f, 'Une $Gaventurier:aventurière;, $C.')).toBe(`Une aventurière, ${f.hero.clsName}.`);
    // Goldtooth, read back from the plan (its giver and its texts).
    const plan = questOn(g, GOLDTOOTH);
    const d = questDef(g.zoneDef(), plan)!;
    expect(d.giver).toBe('Billy Maclure');
    expect(questText(g, d.text!.details!)).toContain("it wasn't me!\n\nWell anyway");
    // Give Gerard a Drink thanks the hero by name.
    expect(questText(g, g.zoneDef().quests[0].text!.reward!)).toBe(`Thanks, ${name}! And come back if you want to trade again.`);
    expect(questDef(g.zoneDef(), { ...plan, quest: -1 })).toBeNull();
    expect(questDef(g.zoneDef(), { ...plan, quest: 1 })).toBeNull();
  });
});

describe('the reward through the save', () => {
  const saveOf = (g: Game): SaveV4 => sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
  const reload = (s: SaveV4, seed = 99): Game => {
    const g = new Game({ seed, content: CONTENT, save: s });
    g.settings.invitePolicy = 'none';
    return g;
  };

  it('keeps the plan\'s quest index: a reload resumes its reward and texts; an entry the zone lacks reads as none', () => {
    const g = hero(11);
    questOn(g, GOLDTOOTH);
    // (Taken, so that the save is of an outing under way: the log keeps the quest, the track is one that can be lost.)
    run(g, () => g.zone.outing === 1);
    const s = saveOf(g);
    expect(s.outing!.plans[0]).toMatchObject({ name: 'Goldtooth', quest: questEntry(zoneQuest(GOLDTOOTH)) });
    const back = reload(s);
    const plan = back.zone.track[0].plan!;
    expect(plan).toMatchObject({ quest: questEntry(zoneQuest(GOLDTOOTH)), reward: { items: [GLOVES] } });
    expect(questDef(back.zoneDef(), plan)?.text?.reward).toBe(CONTENT.zones.find((z) => z.id === ELWYNN)!.quests[GOLDTOOTH].text!.reward);
    run(back, () => back.zone.quests === 1, undefined, 20 * MIN);
    // 20 minutes since step 9 of #481: the reloaded outing's route is rebuilt from the saved spot, with the fights met and the extras on the way.
    expect(holds(back, GLOVES)).toBe(true);
    // An entry the zone lacks (or another quest's name there): the plan can't be made again from the world, so it is a new outing.
    const far = clone(s);
    far.outing!.plans[0].quest = 999;
    const lost = reload(sanitizeV4(far, defaultSave(CONTENT), CONTENT));
    expect(lost.zone.outing).toBe(0);
    // An older save without the entry: −1.
    const old = clone(s) as unknown as { outing: { plans: Array<Record<string, unknown>> } };
    delete old.outing.plans[0].quest;
    expect(sanitizeV4(old, defaultSave(CONTENT), CONTENT).outing!.plans[0].quest).toBe(-1);
  });
});
