import { describe, expect, it } from 'vitest';
import type { QuestDef, ZoneDef } from '../../src/content/types.ts';
import { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { questEntry, questsAnyReady, questsFor, questsReady } from '../../src/sim/quests.ts';
import { territory } from '../../src/sim/pvp.ts';
import { currentQuest, questsLeft, questsOpen, suggestZone, planWork, zoneProgress } from '../../src/sim/zone.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';

/*
 * A zone's quest list for one hero (v120, sim/quests.ts): the other side's and the other races' quests are invisible, done-ness is by
 * quest entry, and chains, exclusive groups, breadcrumbs and prerequisites from another zone open and close the list.
 */

const zone = (id: number): ZoneDef => CONTENT.zones.find((z) => z.id === `zone:${id}`)!;
const all: QuestDef[] = CONTENT.zones.flatMap((z) => z.quests);
const byId = new Map(all.map((q) => [q.id!, q]));
const entry = (id: string): number => Number(id.slice(6));

const hero = (race: string, cls: string, zoneId: string, level = 60): Game => {
  const g = new Game({ seed: 1, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls }), zone: zoneId, level } });
  g.settings.invitePolicy = 'none';
  // (A level-60 hero finds every quest grey, and takes none by itself: these tests are about what opens a quest, so they are all taken by hand.)
  for (const q of all) g.player.questChoice[questEntry(q)] = 'take';
  return g;
};

/** Every quest of the world done but these. */
const allBut = (g: Game, ...keep: string[]): void => {
  const k = new Set(keep);
  g.player.questsDone = all.filter((q) => !k.has(q.id!)).map(questEntry).sort((a, b) => a - b);
  g.player.questsGiven = [];
};
const done = (g: Game, id: string): void => {
  g.player.questsDone = [...new Set([...g.player.questsDone, entry(id)])].sort((a, b) => a - b);
};
const openIds = (g: Game, z: ZoneDef): string[] => questsOpen(g, z).map((q) => q.id!);

describe('whose quests', () => {
  it('a Horde hero sees none in Elwynn and none of the Barrens’ Alliance-only ones; an Alliance hero none in Durotar', () => {
    const orc = hero('orc', 'Guerrier', 'zone:14', 60);
    expect(questsFor(orc, zone(12))).toEqual([]);
    expect(zoneProgress(orc, zone(12))).toEqual([0, 0]);
    const barrens = zone(17);
    expect(barrens.quests.some((q) => q.side === 'alliance')).toBe(true);
    expect(questsFor(orc, barrens).length).toBeGreaterThan(0);
    expect(questsFor(orc, barrens).every((q) => q.side !== 'alliance')).toBe(true);
    const human = hero('humain', 'Guerrier', 'zone:12', 60);
    expect(questsFor(human, zone(14))).toEqual([]);
    expect(questsFor(human, barrens).every((q) => q.side !== 'horde')).toBe(true);
    // Nothing of the other side is ever left, open, nor counted.
    for (const g of [orc, human]) for (const z of CONTENT.zones) {
      for (const q of questsLeft(g, z)) expect(q.side === undefined || q.side === g.hero.race.faction, `${z.name} ${q.name}`).toBe(true);
    }
  });

  it('a race-only quest is hidden from the other races of its side', () => {
    const q = all.find((x) => x.races && x.races.includes('orc') && !x.races.includes('mort-vivant') && x.side === 'horde')!;
    expect(q).toBeDefined();
    const z = CONTENT.zones.find((x) => x.quests.includes(q))!;
    const orc = hero('orc', 'Guerrier', 'zone:14');
    const undead = hero('mort-vivant', 'Guerrier', 'zone:85');
    expect(questsFor(orc, z)).toContain(q);
    expect(questsFor(undead, z)).not.toContain(q);
    // And a Tauren-only one (if the world has one) is not an orc’s.
    const taur = all.find((x) => x.races?.length === 1 && x.races[0] === 'tauren');
    if (taur) {
      const zt = CONTENT.zones.find((x) => x.quests.includes(taur))!;
      expect(questsFor(orc, zt)).not.toContain(taur);
      expect(questsFor(hero('tauren', 'Guerrier', 'zone:215'), zt)).toContain(taur);
    }
  });
});

describe('what opens a quest', () => {
  it('The Legend of Stalvan’s parts open one after the other', () => {
    const duskwood = zone(10);
    const g = hero('humain', 'Guerrier', 'zone:10');
    const parts = ['quest:66', 'quest:67', 'quest:68', 'quest:69', 'quest:72', 'quest:74', 'quest:78', 'quest:79', 'quest:80', 'quest:97', 'quest:98'];
    for (const id of parts) expect(duskwood.quests.map((q) => q.id), id).toContain(id);
    allBut(g, ...parts);
    // Three chains start; only their firsts are open.
    expect(openIds(g, duskwood).filter((id) => parts.includes(id)).sort()).toEqual(['quest:66', 'quest:72', 'quest:78']);
    for (const chain of [['quest:78', 'quest:79', 'quest:80', 'quest:97', 'quest:98'], ['quest:66', 'quest:67', 'quest:68', 'quest:69'], ['quest:72', 'quest:74']]) {
      chain.forEach((id, i) => {
        const open = openIds(g, duskwood).filter((x) => chain.includes(x));
        expect(open, id).toEqual([id]);
        expect(byId.get(id)!.prev ?? [], id).toEqual(i ? [chain[i - 1]] : []);
        done(g, id);
      });
    }
    expect(openIds(g, duskwood).filter((id) => parts.includes(id))).toEqual([]);
    expect(zoneProgress(g, duskwood)[0]).toBe(zoneProgress(g, duskwood)[1]);
  });

  it('an exclusive group closes when one of its members is done, and then no longer counts', () => {
    const darkshore = zone(148);
    const g = hero('elfe-de-la-nuit', 'Druide', 'zone:148');
    allBut(g, 'quest:994', 'quest:995');
    expect(openIds(g, darkshore)).toEqual(expect.arrayContaining(['quest:994', 'quest:995']));
    const [d0, all0] = zoneProgress(g, darkshore);
    done(g, 'quest:994');
    expect(openIds(g, darkshore)).not.toContain('quest:995');
    expect(questsLeft(g, darkshore).map((q) => q.id)).not.toContain('quest:995');
    // The zone can be finished: the closed one is not counted.
    const [d1, all1] = zoneProgress(g, darkshore);
    expect(d1).toBe(d0 + 1);
    expect(all1).toBe(all0 - 1);
    expect(d1).toBe(all1);
  });

  it('a prerequisite in another zone keeps the quest waiting until it is done', () => {
    // Journey to Astranaar (Darkshore) asks Wetlands’ quest:1132.
    const darkshore = zone(148);
    const wetlands = zone(11);
    expect(byId.get('quest:1133')!.prev).toEqual(['quest:1132']);
    expect(wetlands.quests.map((q) => q.id)).toContain('quest:1132');
    const g = hero('elfe-de-la-nuit', 'Druide', 'zone:148');
    allBut(g, 'quest:1132', 'quest:1133');
    expect(openIds(g, darkshore)).not.toContain('quest:1133');
    expect(currentQuest(g, darkshore)).toBeNull();
    expect(openIds(g, wetlands)).toContain('quest:1132');
    done(g, 'quest:1132');
    expect(openIds(g, darkshore)).toEqual(['quest:1133']);
  });

  it('a breadcrumb closes once the quest it leads to is done', () => {
    // The New Horde (Durotar) is a breadcrumb for quest:788.
    const durotar = zone(14);
    expect(byId.get('quest:787')!.breadcrumbFor).toBe('quest:788');
    const g = hero('orc', 'Guerrier', 'zone:14');
    allBut(g, 'quest:787', 'quest:788');
    expect(openIds(g, durotar)).toEqual(expect.arrayContaining(['quest:787', 'quest:788']));
    done(g, 'quest:788');
    expect(openIds(g, durotar)).not.toContain('quest:787');
    expect(zoneProgress(g, durotar)[0]).toBe(zoneProgress(g, durotar)[1]);
  });

  it('the level still cuts the list at the first quest above the hero, and what is open waits for no undone prerequisite', () => {
    const g = hero('humain', 'Guerrier', 'zone:12', 6);
    const z = zone(12);
    const open = questsOpen(g, z);
    expect(open.length).toBeGreaterThan(0);
    const left = questsLeft(g, z);
    expect(left.length).toBeGreaterThan(open.length);
    // The open ones are a prefix of what is left.
    expect(left.slice(0, open.length)).toEqual(open);
    const doneNow = new Set(g.player.questsDone);
    for (const q of open) for (const p of q.prev ?? []) expect(doneNow.has(entry(p)), q.name).toBe(true);
  });
});

describe('where a hero is sent', () => {
  it('the zone suggested fits the level and is never the other side’s', () => {
    for (const [race, start] of [['orc', 'zone:14'], ['mort-vivant', 'zone:85'], ['tauren', 'zone:215'], ['humain', 'zone:12'], ['nain', 'zone:1']] as const) {
      const g = hero(race, 'Guerrier', start, 1);
      for (const level of [1, 10, 11, 12, 15, 20, 25, 30]) {
        g.player.level = level;
        const z = suggestZone(g);
        expect(territory(g, z), `${race} ${level} ${z.name}`).not.toBe('enemy');
        expect(z.minLevel <= level && level <= z.maxLevel, `${race} ${level} ${z.name}`).toBe(true);
      }
    }
    // Horde at 11-12: the Barrens or Silverpine, never Elwynn nor Westfall; Alliance at 11-20: never the Barrens.
    for (const level of [11, 12]) {
      const g = hero('orc', 'Guerrier', 'zone:14', level);
      expect(['zone:17', 'zone:130']).toContain(suggestZone(g).id);
    }
    for (const level of [11, 15, 20]) {
      const g = hero('humain', 'Guerrier', 'zone:12', level);
      expect(suggestZone(g).id).not.toBe('zone:17');
    }
  });

  it('with « Voyager automatiquement vers la meilleure zone », a hero with no quest left in their zone sets off for one of their level that has some', () => {
    const barrens = zone(17);
    const make = () => {
      const g = hero('orc', 'Guerrier', 'zone:17', 30); // (At 20 the trip's fights, priced since #499, keep him grinding in the Barrens, where he still earns: he sets off once the zone is grey)
      g.player.questsDone = questsFor(g, barrens).map(questEntry).sort((a, b) => a - b);
      return g;
    };
    const g = make();
    expect(questsOpen(g, barrens)).toEqual([]);
    g.dispatch({ type: 'setAutoTravel', on: true });
    // Where he is sent is the planner's answer (plan.ts: the zone that earns most over the horizon), a zone other than the one he has done with that has quests for him.
    const next = planWork(g).zone;
    expect(next.id).not.toBe('zone:17');
    expect(questsOpen(g, next).length).toBeGreaterThan(0);
    let to: string | undefined;
    for (let t = 0; t < 2 * 60_000 && !to; t += CONFIG.tickMs) {
      g.step();
      to = g.zone.travel?.to;
    }
    expect(to).toBe(next.id);
    // Off: it stays.
    const stay = make();
    for (let t = 0; t < 2 * 60_000; t += CONFIG.tickMs) stay.step();
    expect(stay.zone.travel).toBeNull();
    expect(stay.player.zone).toBe('zone:17');
  });
});

describe('whether a zone has a quest ready (issue #170)', () => {
  it('questsAnyReady answers as questsReady does, for every zone, whatever is done, given up, back, put off or asking a standing', () => {
    // A small LCG: the states are many and varied, and the same on every run.
    let s = 12345;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    let checked = 0;
    let dryButReady = 0;
    for (const [race, start] of [['orc', 'zone:14'], ['humain', 'zone:12'], ['tauren', 'zone:215'], ['nain', 'zone:1']] as const) {
      for (let k = 0; k < 8; k++) {
        const level = 1 + Math.floor(rnd() * 60);
        const g = hero(race, 'Guerrier', start, level);
        const mine = all.filter((q) => rnd() < 0.9 || q.minRep);
        const given = mine.filter(() => rnd() < 0.08).map(questEntry);
        const later = mine.filter((q) => !given.includes(questEntry(q)) && rnd() < 0.08).map(questEntry);
        // Half the states with every other quest done: the zones are dry but for what was given up or put off (questsLeft's back, put and tail).
        const rest = (k >= 4 ? all : mine).map(questEntry).filter((e) => !given.includes(e) && !later.includes(e));
        g.player.questsDone = rest.filter(() => k >= 4 || rnd() < 0.6).sort((a, b) => a - b);
        g.player.questsGiven = given;
        g.player.questsGaveAt = Object.fromEntries(given.map((e) => [e, rnd() < 0.5 ? level : 0]));
        g.player.questsLater = later;
        // A full bag and an empty purse put off what the later list holds.
        if (k % 2) g.player.gold = 0;
        for (const z of CONTENT.zones) {
          const want = questsReady(g, z).length > 0;
          expect(questsAnyReady(g, z), `${race} ${level} ${z.name}`).toBe(want);
          checked++;
          if (want && k >= 4) dryButReady++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // Zones whose only ready quests are given up and back, or ask a standing: the walk past questsLeft's main part was taken.
    expect(dryButReady).toBeGreaterThan(0);
  });
});
