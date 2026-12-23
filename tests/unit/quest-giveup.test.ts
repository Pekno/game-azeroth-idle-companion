import { describe, expect, it } from 'vitest';
import { saveWith, trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, cloneFlat as cloneContent } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { asKill, eliteMob, normalMob, onlyQuest } from './helpers/quests.ts';
import type { Content, MobDef, QuestDef } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { foeCost } from '../../src/sim/road.ts';
import { takeBlock } from '../../src/sim/quest-items.ts';
import { questBack, questEntry, questOver, questsLeft } from '../../src/sim/quests.ts';
import { eligibleMobs, planQuest, questsReady, skullBlock, skullFoe, suggestZone, type ZoneFight } from '../../src/sim/zone.ts';


/*
 * The give-up loop and the skull filter (v121): a quest given up comes back once the hero has gained a level; a quest whose targets are
 * all skulls is put off (like one without room in the bag) and comes back when the hero can take it; a zone whose quests are given up
 * or put off is dry; a pull with only skulls takes the cheapest.
 */

const ELWYNN = 'zone:12';
const zoneOf = (content: Content = CONTENT) => content.zones.find((z) => z.id === ELWYNN)!;
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const offered = (g: Game): boolean => g.zone.phase === 'event' && g.zone.event?.kind === 'offer';

function runTo(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, event ${g.zone.event?.kind}, step ${g.zone.outing})`);
    g.step();
  }
}

/** A mage of `level` in Elwynn, in a green doll. */
function hero(seed: number, level: number, content: Content = CONTENT): Game {
  const save = trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Mage' });
  const g = new Game({ content, seed, save: { ...save, zone: ELWYNN, level, equipment: dollOf(content, 'Mage', level, 'green') } });
  g.settings.invitePolicy = 'none';
  return g;
}

/** An Elwynn quest with the zone's elite as its one target. */
const eliteQuest = (): QuestDef => asKill(zoneOf().quests[0], eliteMob(zoneOf()));

/** The track: the giver, the objective, then fights. */
function onTrack(g: Game, def: QuestDef): void {
  onlyQuest(g, def);
  const plan = planQuest(g, def);
  const fights = Array.from({ length: 8 }, () => ({ kind: 'fight' as const }));
  Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, ...fights], outing: 0, task: null, phase: 'wait', t: 0, event: null });
}

describe('a quest given up', () => {
  it('comes back only once the hero has gained CONFIG.zone.quest.backLevels levels since (two, issue #281)', () => {
    const g = hero(1, 5);
    const q = zoneOf().quests.find((x) => !x.prev?.length && !x.minRep && !x.exclusive && !x.breadcrumbFor && (x.level ?? 1) <= 5)!;
    const entry = questEntry(q);
    g.player.questChoice[entry] = 'take'; // (a level on, the quest is grey: taken by hand all the same)
    expect(questsLeft(g)).toContain(q);
    questOver(g, entry, true);
    expect(g.player.questsGiven).toEqual([entry]);
    expect(g.player.questsGaveAt[entry]).toBe(5);
    expect(questBack(g, entry)).toBe(false);
    expect(questsLeft(g)).not.toContain(q);
    g.player.level = 6;
    expect(questBack(g, entry)).toBe(false);
    expect(questsLeft(g)).not.toContain(q);
    g.player.level = 6 + CONFIG.zone.quest.backLevels - 1;
    expect(questBack(g, entry)).toBe(true);
    expect(questsLeft(g)).toContain(q);
    // Given up again at 7: gone again; done: gone from both lists.
    questOver(g, entry, true);
    expect(g.player.questsGaveAt[entry]).toBe(7);
    expect(questsLeft(g)).not.toContain(q);
    g.player.level = 8;
    questOver(g, entry, false);
    expect(g.player.questsGiven).toEqual([]);
    expect(g.player.questsGaveAt).toEqual({});
  });

  it('is saved with its level, sanitized field by field', () => {
    const g = hero(2, 8);
    const entry = questEntry(zoneOf().quests[2]);
    questOver(g, entry, true);
    const s = toSave(g.player);
    expect(s.questsGaveAt).toEqual({ [entry]: 8 });
    // A level for a quest not given up, a junk key, a level that is no whole number: dropped.
    expect(sanitizeV4({ ...s, questsGaveAt: { ...s.questsGaveAt, 999: 5, junk: 3 } }, s).questsGaveAt).toEqual({ [entry]: 8 });
    expect(sanitizeV4({ ...s, questsGaveAt: { [entry]: 'x' } }, s).questsGaveAt).toEqual({});
    expect(sanitizeV4({ ...s, questsGaveAt: { [entry]: 0.5 } }, s).questsGaveAt).toEqual({});
    expect(sanitizeV4({ ...s, questsGaveAt: [1, 2] }, s).questsGaveAt).toEqual({});
    // An older save has none: the quest given up is back at once.
    const old: Record<string, unknown> = { ...s };
    delete old.questsGaveAt;
    const loaded = sanitizeV4(old, s);
    expect(loaded.questsGaveAt).toEqual({});
    expect(loaded.questsGiven).toEqual([entry]);
    expect(saveWith().questsGaveAt).toEqual({});
  });
});

describe('a quest whose targets are all skulls', () => {
  it('is not taken: the reason, then put off until the hero can', () => {
    const g = hero(3, 2);
    const def = eliteQuest();
    const elite = zoneOf().mobs.find((m) => m.id === eliteMob(zoneOf()))!;
    expect(skullFoe(g, elite)).toBe(true);
    const why = `${elite.name} est trop fort pour toi : il faudrait un groupe.`;
    expect(skullBlock(g, def)).toBe(why);
    expect(takeBlock(g, def)).toBe(why);
    onTrack(g, def);
    runTo(g, () => offered(g));
    chat(g);
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    expect(chat(g)).toContain(why);
    // The frame runs out: put off, the objective skipped.
    runTo(g, () => !offered(g));
    const entry = questEntry(def);
    expect(g.player.questsLater).toEqual([entry]);
    expect(g.zone.task).toBeNull();
    // It waits behind the list and is not something the zone has to offer (questsReady) until the hero can take it.
    const ready = (): boolean => questsReady(g).some((q) => questEntry(q) === entry);
    expect(ready()).toBe(false);
    g.player.level = 40;
    expect(skullBlock(g, def)).toBeNull();
  });

  it('a mixed quest is taken, and pulls its fair targets first', () => {
    const g = hero(4, 2);
    const zd = zoneOf();
    const fair = zd.mobs.find((m) => m.id === normalMob(zd))!;
    expect(skullFoe(g, fair)).toBe(false);
    const def: QuestDef = { ...zd.quests[0], goals: [{ kind: 'kill', target: eliteMob(zd), count: 1 }, { kind: 'kill', target: fair.id, count: 3 }] };
    expect(skullBlock(g, def)).toBeNull();
    onTrack(g, def);
    const seen = new Set<string>();
    runTo(g, () => {
      if (offered(g)) g.dispatch({ type: 'acceptQuest' });
      if (g.zone.fight?.obj === 'kill') seen.add(g.zone.fight.mob!.id);
      return seen.size > 0 && g.zone.fight?.obj !== 'kill';
    });
    expect([...seen]).toEqual([fair.id]);
  });

  it('a quest in hand whose last targets are skulls is put off with its progress kept', () => {
    const g = hero(5, 2);
    const zd = zoneOf();
    const def: QuestDef = { ...zd.quests[0], goals: [{ kind: 'kill', target: normalMob(zd), count: 1 }, { kind: 'kill', target: eliteMob(zd), count: 1 }] };
    onTrack(g, def);
    runTo(g, () => offered(g) || g.player.questsLater.length > 0);
    if (offered(g)) g.dispatch({ type: 'acceptQuest' });
    runTo(g, () => g.player.questsLater.length > 0 || g.player.questsGiven.length > 0);
    const entry = questEntry(def);
    expect(g.player.questsLater).toEqual([entry]);
    expect(g.player.questGot[entry]).toEqual([1, 0]);
    expect(g.zone.task).toBeNull();
    expect(g.player.questsGiven).toEqual([]);
  });
});

describe('a zone with nothing to do', () => {
  it('does not count the quests given up: it is dry, and the next zone is the one that suits the hero', () => {
    const g = hero(6, 10);
    const zd = zoneOf();
    const mine = questsReady(g, zd);
    expect(mine.length).toBeGreaterThan(0);
    for (const q of mine) questOver(g, questEntry(q), true);
    expect(questsReady(g, zd)).toEqual([]);
    expect(questsLeft(g, zd).filter((q) => !q.minRep)).toEqual([]);
    const next = suggestZone(g);
    expect(next.id).not.toBe(ELWYNN);
    expect(questsReady(g, next).length).toBeGreaterThan(0);
  });
});

describe('a pull of skulls only', () => {
  it('takes the cheapest of them, not any', () => {
    const content = cloneContent();
    const zd = zoneOf(content);
    for (const m of zd.mobs) if (!m.rank || m.rank === 'normal') m.level = [40, 40];
    const g = hero(7, 3, content);
    // Only the skulls are left of the zone's normal and rare monsters (a few of the dump's are harmless even at 40, and with the mage's
    // opener priced, issue #576, a rare of 12 is under the skull's bar).
    zd.mobs = zd.mobs.filter((m) => (m.rank && m.rank !== 'normal' && m.rank !== 'rare') || skullFoe(g, m));
    const wild = eligibleMobs(zd, 3, false, g.player);
    expect(wild.length).toBeGreaterThan(1);
    const cost = (m: MobDef): number => foeCost(g, m.id, Math.min(m.level[1], Math.max(m.level[0], 3)));
    expect(wild.every((m) => cost(m) > CONFIG.zone.objectives.maxCost * CONFIG.zone.objectives.skull)).toBe(true);
    const low = Math.min(...wild.map(cost));
    const cheapest = new Set(wild.filter((m) => cost(m) === low).map((m) => m.id));
    expect(cheapest.size).toBeLessThan(wild.length);
    Object.assign(g.zone, { track: Array.from({ length: 30 }, () => ({ kind: 'fight' as const })), outing: 0, task: null, phase: 'wait', t: 0 });
    const seen: string[] = [];
    let last: ZoneFight | null = null;
    runTo(g, () => {
      const f = g.zone.fight;
      if (f && f !== last) {
        last = f;
        seen.push(f.mob!.id);
      }
      return seen.length >= 1;
    });
    // (The first pull: the deaths that follow wear the gear, and the estimate with it.)
    expect(cheapest.has(seen[0])).toBe(true);
  });
});

describe('a hero out of provisions', () => {
  /** A level-10 mage out of food and drink, with `gold`, hurt and at a meal: does the group go home for provisions? */
  function wentHome(gold: number): boolean {
    const g = hero(11, 10);
    Object.assign(g.player, { gold, supplies: { food: 0, drink: 0, potion: 0, mana: 0 } });
    g.group[0].hp = 30;
    g.group[0].mana = 20;
    Object.assign(g.zone, { track: Array.from({ length: 10 }, () => ({ kind: 'fight' as const })), outing: 2, task: null, phase: 'wait', t: 0 });
    let home = false;
    for (let t = 0; t < 90_000 && !home; t += CONFIG.tickMs) {
      g.step();
      if (g.zone.phase === 'inn') home = true;
    }
    return home;
  }

  it('goes home for them only if the purse can pay for some: a broke hero hunts on instead of walking home to buy nothing', () => {
    expect(wentHome(100_000)).toBe(true);
    expect(wentHome(0)).toBe(false);
  });
});
