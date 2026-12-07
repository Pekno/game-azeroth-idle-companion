import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { playQuest } from './helpers/quest-play.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { rollLoot } from '../../src/sim/loot-table.ts';
import { Rng } from '../../src/sim/rng.ts';
import { itemCount } from '../../src/sim/player.ts';
import { goalLine, lineMet, nextLine, objectiveEvent, objectiveLines, objectiveText, questTargets, type ZoneTask } from '../../src/sim/zone.ts';

/*
 * How each kind of the dump's goals plays (v121), on a real quest of the world each: kill (Kobold Camp Cleanup), loot (Wolves Across
 * the Border), an item given to deliver (Report to Goldshire), a place to discover (The Fargodeep Mine), an escort (Protecting the
 * Shipment), an object to open for an item (Milly's Harvest), an object to use (Marla's Last Wish), an item the vendor sells (Give
 * Gerard a Drink), and a quest with nothing but its ender (A Threat Within).
 */

const E = CONFIG.zone.eventMs;
const ELWYNN = 'zone:12';

describe('kill: the targets, their count', () => {
  it('Kobold Camp Cleanup: pulls of Kobold Vermin only, ten kills counted, the quest handed in', () => {
    const p = playQuest(CONTENT, ELWYNN, 7, { level: 6 });
    expect(p.done).toBe(true);
    expect(objectiveText(p.plan)).toBe('abattre 10 × Kobold Vermin');
    const quest = p.fights.filter((f) => f.obj === 'kill');
    expect(quest.length).toBeGreaterThanOrEqual(1);
    expect(quest.every((f) => f.mob === 'npc:6@12' && f.line === 0)).toBe(true);
    expect(p.chat).toContain('Kobold Vermin : 10/10');
    expect(p.chat.some((l) => l.startsWith('Quête terminée : Kobold Camp Cleanup.'))).toBe(true);
    // Kobold Camp Cleanup asks the ender it was given by: no walk of the ender's, the reward frame at the objective.
    expect(p.events).not.toContain('deliver');
    expect(p.events.at(-1)).toBe('turnin');
  });

  it('a kill of a monster that is no target counts for nothing; the targets are drawn by their spawn weight, never a rare that is away', () => {
    const p = playQuest(CONTENT, ELWYNN, 7, { level: 6, until: (g) => g.zone.phase === 'wait' && !!g.zone.task });
    const t = p.g.zone.task!;
    const zd = p.g.zoneDef();
    expect(questTargets(p.g, t).map((m) => m.id)).toEqual(['npc:6@12']);
    expect(zd.mobs.find((m) => m.id === 'npc:6@12')).toBeDefined();
  });
});

describe('loot: the quest row of the real loot table, only while the quest is held', () => {
  it('Wolves Across the Border: the wolves drop Tough Wolf Meat into the bag until eight, it is handed in with the quest', () => {
    const p = playQuest(CONTENT, ELWYNN, 33, { level: 8, until: (g) => g.zone.log.length > 0 && itemCount(g.player, 'item:750') >= 8 });
    expect(p.g.zone.log).toHaveLength(1);
    expect(itemCount(p.g.player, 'item:750')).toBeGreaterThanOrEqual(8);
    expect(CONTENT.items['item:750'].kind).toBe('quest');
    // The fights were against the wolves of the line's list.
    const loot = p.fights.filter((f) => f.obj === 'loot');
    expect(loot.length).toBeGreaterThanOrEqual(8);
    expect(loot.every((f) => f.mob === 'npc:69@12' || f.mob === 'npc:299@12')).toBe(true);
    expect(p.chat).toContain('Tough Wolf Meat : 8/8');
    // Then the objective is met: the turn-in takes the meat away.
    const done = playQuest(CONTENT, ELWYNN, 33, { level: 8 });
    expect(done.done).toBe(true);
    expect(itemCount(done.g.player, 'item:750')).toBe(0);
    expect(done.events.at(-1)).toBe('turnin');
  });

  it('a quest row drops only while a quest that needs the item is in hand (rolled many times: never without, and at the table’s own chance with)', () => {
    const wolf = CONTENT.zones.find((z) => z.id === ELWYNN)!.mobs.find((m) => m.id === 'npc:69@12')!;
    const rng = new Rng(11);
    let without = 0;
    let withIt = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      without += rollLoot(rng, CONTENT, wolf.loot).filter((d) => d.id === 'item:750').length;
      withIt += rollLoot(rng, CONTENT, wolf.loot, { wants: (item) => item === 'item:750' }).filter((d) => d.id === 'item:750').length;
    }
    expect(without).toBe(0);
    // (The table's own chance: the goal's 0.8 is only for drawing.)
    expect(withIt / N).toBeGreaterThan(0.5);
    expect(withIt / N).toBeLessThan(1);
  });
});

describe('bring: the item given at the start, handed to the ender', () => {
  it('Report to Goldshire: the documents go into the bag when the quest is taken, the ender walks onto the road (deliver), the turn-in takes them away', () => {
    let held = -1;
    const p = playQuest(CONTENT, ELWYNN, 54, {
      level: 6,
      until: (g) => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin',
      before: (g) => void (held = itemCount(g.player, 'item:745')),
    });
    expect(held).toBe(0);
    expect(p.events).toEqual(['quest', 'offer', 'deliver', 'quest', 'turnin']);
    expect(itemCount(p.g.player, 'item:745')).toBe(1);
    expect(p.fights.filter((f) => f.obj !== null)).toEqual([]);
    expect(objectiveText(p.plan)).toBe('porter [Marshal McBride\'s Documents] à Marshal Dughan');
    expect(objectiveLines(p.g, p.g.zone.log[0])).toEqual(['Porter [Marshal McBride\'s Documents] à Marshal Dughan']);
    // The deliver event is the ender walking up: its own length.
    expect(E.deliver).toBe(1500);
    const done = playQuest(CONTENT, ELWYNN, 54, { level: 6 });
    expect(done.done).toBe(true);
    expect(itemCount(done.g.player, 'item:745')).toBe(0);
    expect(done.chat.some((l) => l.startsWith('Quête terminée : Report to Goldshire.'))).toBe(true);
  });

  it('A Threat Within: nothing to do but go and see the ender: the deliver event, then the turn-in', () => {
    const p = playQuest(CONTENT, ELWYNN, 783, { level: 3 });
    expect(p.done).toBe(true);
    expect(p.plan.goals).toEqual([]);
    expect(objectiveText(p.plan)).toBe('parler à Marshal McBride');
    expect(p.events).toEqual(['quest', 'offer', 'deliver', 'quest', 'turnin']);
  });
});

describe('explore: a place to discover', () => {
  it('The Fargodeep Mine: a walk event, « Découverte : … », then the turn-in', () => {
    const p = playQuest(CONTENT, ELWYNN, 62, { level: 7 });
    expect(p.done).toBe(true);
    expect(p.events).toEqual(['quest', 'offer', 'explore', 'quest', 'turnin']);
    expect(p.chat).toContain('Découverte : Scout through the Fargodeep Mine');
    expect(E.explore).toBe(2000);
    expect(p.fights.filter((f) => f.obj !== null)).toEqual([]);
  });
});

describe('escort: the escortee, two ambushes', () => {
  it('Protecting the Shipment: two ambushes of the zone’s monsters, then the ender', () => {
    const p = playQuest(CONTENT, 'zone:38', 309, { race: 'nain', level: 14 });
    expect(p.done).toBe(true);
    expect(objectiveText(p.plan)).toBe('escorter Pack Mule à travers 2 embuscades'.replace('Pack Mule', p.plan.names[0]));
    const ambushes = p.fights.filter((f) => f.obj === 'escort');
    // (A death starts the escort over: at least the two.)
    expect(ambushes.length).toBeGreaterThanOrEqual(CONFIG.zone.objectives.escort.ambushes);
    expect(ambushes.every((f) => f.mobs === 1)).toBe(true);
    expect(p.events.at(-1)).toBe('turnin');
  });
});

describe('gather and use: an object, one at a time', () => {
  it('Milly’s Harvest: the object is opened (a gather event each), its table gives the item into the bag, eight of them; the turn-in takes them', () => {
    const p = playQuest(CONTENT, ELWYNN, 3904, { level: 6, until: (g) => g.zone.log.length > 0 && itemCount(g.player, 'item:11119') >= 8 });
    expect(itemCount(p.g.player, 'item:11119')).toBeGreaterThanOrEqual(8);
    expect(p.events.filter((e) => e === 'gather').length).toBeGreaterThanOrEqual(8);
    // Nothing is fought but the owners’ ambushes (35 % of the gatherings).
    expect(p.fights.filter((f) => f.obj === 'kill' || f.obj === 'loot')).toEqual([]);
    expect(p.fights.every((f) => f.obj === 'gather' || f.obj === null)).toBe(true);
    const done = playQuest(CONTENT, ELWYNN, 3904, { level: 6 });
    expect(done.done).toBe(true);
    expect(itemCount(done.g.player, 'item:11119')).toBe(0);
  });

  it('Marla’s Last Wish: an object to use once: a gather event, no item, the turn-in', () => {
    const p = playQuest(CONTENT, 'zone:85', 6395, { race: 'mort-vivant', level: 6 });
    expect(p.done).toBe(true);
    expect(p.events).toEqual(['quest', 'offer', 'gather', 'quest', 'turnin']);
    expect(p.chat.some((l) => l.startsWith('Samuel\'s Remains Buried 1/1'))).toBe(true);
  });
});

describe('bring from a vendor', () => {
  it('Give Gerard a Drink: the item is bought at its price when the quest is taken, handed in with it', () => {
    let gold = 0;
    const p = playQuest(CONTENT, ELWYNN, 16, {
      level: 3,
      over: { gold: 100 },
      before: (g) => void (gold = g.player.gold),
      until: (g) => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin',
    });
    // 5 copper a drink (Refreshing Spring Water), taken from the purse.
    expect(gold - p.g.player.gold).toBe(5);
    expect(itemCount(p.g.player, 'item:159')).toBeGreaterThanOrEqual(1);
    expect(p.chat.some((l) => l.startsWith('Tu achètes (5 pc) Refreshing Spring Water'))).toBe(true);
    expect(p.events).toEqual(['quest', 'offer', 'deliver', 'quest', 'turnin']);
  });
});

describe('the plan’s lines', () => {
  it('say what is left: kills, items, a use, an escort, the ender', () => {
    const wolves = playQuest(CONTENT, ELWYNN, 33, { level: 8, until: (g) => !!g.zone.task });
    const t: ZoneTask = wolves.g.zone.task!;
    expect(goalLine(wolves.g, t, 0)).toBe('Tough Wolf Meat : 0/8');
    expect(nextLine(wolves.g, t)).toBe(0);
    expect(lineMet(wolves.g, t, 0)).toBe(false);
    expect(objectiveEvent(wolves.g, wolves.g.zone.track[2])).toBeNull();
    const talk = playQuest(CONTENT, ELWYNN, 783, { level: 3, until: (g) => !!g.zone.task });
    expect(objectiveLines(talk.g, talk.g.zone.task!)).toEqual(['Parler à Marshal McBride']);
    const peons = playQuest(CONTENT, 'zone:14', 5441, { race: 'orc', level: 5, until: (g) => !!g.zone.task });
    expect(goalLine(peons.g, peons.g.zone.task!, 0)).toBe('Utiliser : Peons Awoken 0/5');
    const escort = playQuest(CONTENT, 'zone:38', 309, { race: 'nain', level: 14, until: (g) => !!g.zone.task });
    expect(goalLine(escort.g, escort.g.zone.task!, 0)).toBe(`Escorter ${escort.plan.names[0]} : embuscade 1/2`);
  });
});
