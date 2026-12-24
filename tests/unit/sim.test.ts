import { beforeAll, describe, expect, it, vi } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, cloneFlat as cloneContent, djFlat as djOf } from './helpers/no-positions.ts';
import { crushRun, hurt, noRetreat } from './helpers/fight.ts';
import { dollOf, veteranSave } from './helpers/gear.ts';
import { asKill, doneBefore, entries, holdTask, normalMob, taskOf } from './helpers/quests.ts';
import { questEntry } from '../../src/sim/quests.ts';
import type { QuestDef } from '../../src/content/types.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate, type PilotOptions } from '../../src/sim/headless.ts';
import { canPlay, heroKit, mateLook, playableClasses, racesFor } from '../../src/sim/hero.ts';
import { bestSlot, canWear, fitSlots, gearK, isUpgrade, score, wearLevel } from '../../src/sim/items.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { heroHands } from '../../src/sim/poisons.ts';
import { bagRoom } from '../../src/sim/road.ts';
import { heroSpec, specOf } from '../../src/render/actor.ts';
import { runDrops } from '../../src/sim/wishlist.ts';
import { spawnRoll } from '../../src/sim/loot.ts';
import { layoutOf } from '../../src/sim/map.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { pvpMasteryOf } from '../../src/sim/mastery.ts';
import { addBag, createPlayer, defaultSave, usable } from '../../src/sim/player.ts';
import { roadCells } from '../../src/sim/road.ts';
import { createRun, nodeLevel, packCount, type Run } from '../../src/sim/run.ts';
import { itemRepairCost } from '../../src/sim/scale.ts';
import { repairBill } from '../../src/sim/forge.ts';
import { priceK } from '../../src/sim/rep.ts';
import { gsRefusalChance, gsShortfall } from '../../src/sim/queue.ts';
import { bandGs, questOpensAt } from '../../src/sim/levels.ts';
import { SLOTS, type ClassId, type Item, type Mate } from '../../src/sim/types.ts';
import { fullGreenGs } from '../../src/sim/levels.ts';
import { currentQuest, ghostRunMs, planQuest, questsFor, questsLeft, questsOpen, questsWaitFor, questsWaitRep, offersAt, repOpen, zoneProgress } from '../../src/sim/zone.ts';
import { assertContent, dungeonById } from '../../src/content/index.ts';


const MIN = 60_000;
/** How long the tests give a run to go from the queue to the summary: the engine's fights last (a clean Deadmines run is 15-40 min of game time). */
const RUN = 90 * MIN;
const DUNGEON_PILOT: PilotOptions = { queue: { roles: ['dps'], random: true, dungeons: [] }, recruit: true };
const levels = (g: Game) => g.player.level + g.player.xp;
/** The default hero at level 18 in Westfall (10-20), the Deadmines' zone (a new hero can't queue yet). */
const VETERAN = { ...veteranSave(CONTENT), role: 'heal' as const };
/** The Deadmines (16-21): seven bosses and eight packs on its stored map, every one with its loot table. */
const DEADMINES = djOf('dungeon:36');

/** A fresh game with a hero made on the creation screen (in their race's start zone, unless `zone` is given). */
/** A new hero (level 1, in their start zone); one sent to a zone is level 18 in blues, the level of the zone tests (Westfall). */
const heroGame = (seed: number, cls: ClassId, race = 'humain', zone?: string) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race, cls, ...(cls === 'Druide' ? { role: 'heal' as const } : {}) });
  // (In a doll of blues of their level: the zone's fights are the engine's, a bare level-18 hero cannot play them.)
  return new Game({ seed, content: CONTENT, save: zone ? { ...save, zone, level: 18, equipment: dollOf(CONTENT, cls, 18, 'blue') } : save });
};

/** The world with Regeneration on the troll and Wisp Spirit on the night elf (the real world holds no racials until its import). */
const racialWorld = {
  ...CONTENT,
  racials: {
    ...CONTENT.racials,
    troll: [{ id: 20555, name: 'Regeneration', icon: 'x', kind: 'passive' as const, world: { what: 'rest' as const, v: 10 } }],
    'elfe-de-la-nuit': [{ id: 20585, name: 'Wisp Spirit', icon: 'x', kind: 'passive' as const, world: { what: 'ghostSpeed' as const, v: 75 } }],
  },
};

/** Steps until `done` holds (or a game minute passes). */
function until(g: Game, done: () => boolean): void {
  for (let t = 0; t < MIN && !done(); t += CONFIG.tickMs) g.step();
}

/** Steps until `done` holds, failing after 3 game minutes. */
function runUntil(g: Game, done: () => boolean): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > 3 * MIN) throw new Error(`still waiting after 3 min (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

/** A game already inside a dungeon run with four clean strangers. */
function inRun(seed = 1): { g: Game; r: Run } {
  const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), role: 'heal' } });
  const roles = ['tank', 'heal', 'dps', 'dps'] as const;
  const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, DEADMINES, 777, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

const item = (over: Partial<Item>): Item => ({ name: 'Objet test', quality: 'blue', kind: 'mace', slot: 'weapon', use: ['Druide'], level: 40, price: 100, stats: [], ...over });

/** The quests the zone's givers offer the hero now, in order (what a route's hub stop hands out). */
const givers = (g: Game): number[] => offersAt(g, g.zoneDef()).map(questEntry);

describe('determinism', () => {
  it('same seed and same commands, same game', () => {
    const a = simulate(new Game({ content: CONTENT, seed: 42, save: VETERAN }), RUN, DUNGEON_PILOT);
    const b = simulate(new Game({ content: CONTENT, seed: 42, save: VETERAN }), RUN, DUNGEON_PILOT);
    expect(a.player.runs).toBeGreaterThan(0);
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(fingerprint(simulate(new Game({ content: CONTENT, seed: 43, save: VETERAN }), RUN, DUNGEON_PILOT))).not.toBe(fingerprint(a));
  }, 20_000);

  it('a seed and the command journal replay a session', () => {
    const live = simulate(new Game({ content: CONTENT, seed: 9, save: VETERAN }), RUN, { ...DUNGEON_PILOT, acceptInvites: true });
    expect(live.journal.length).toBeGreaterThan(10);
    const again = replay({ seed: 9, content: CONTENT, save: VETERAN }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('never touches Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    simulate(new Game({ content: CONTENT, seed: 5, save: VETERAN }), 10 * MIN, DUNGEON_PILOT);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('is independent of how time is sliced', () => {
    const a = new Game({ content: CONTENT, seed: 8 });
    const b = new Game({ content: CONTENT, seed: 8 });
    for (let i = 0; i < 3000; i++) a.advance(17);
    for (let i = 0; i < 510; i++) b.advance(100);
    expect(a.tick).toBe(b.tick);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
});

describe('zone', () => {
  // On Classic's own XP (CMaNGOS XP::Gain, no share) the first levels go fast (400 XP for the 2nd, 50 a kill): about a level every
  // 4 minutes, then slower and slower (the balance report's climb measures the whole of it).
  it('a new hero climbs the first levels on the genre’s curve', () => {
    for (const seed of [1, 2, 3]) {
      const g = new Game({ content: CONTENT, seed });
      g.settings.invitePolicy = 'none';
      g.settings.autoTravel = false; // a world with no positions has no extents for the planner to price
      const l0 = levels(g);
      simulate(g, 10 * MIN);
      const perMin = (levels(g) - l0) / 10;
      // (0.15-0.6 levels a minute: the very first levels are the quickest; measured 0.23-0.25 on these seeds, 2026-11-11.)
      expect(perMin).toBeGreaterThan(0.15);
      expect(perMin).toBeLessThan(0.6);
    }
    // At level 18 in Westfall, in a doll of greens, the same 10 minutes are about 0.8 of a level (the 8-12 minutes a level of the climb's bracket; the
    // engine's fights, measured with `npm run balance`).
    // (On four seeds: one alone spans 0.45 to 0.9.)
    const gains = [1, 2, 3, 4].map((seed) => {
      const vet = new Game({ content: CONTENT, seed, save: veteranSave(CONTENT) });
      vet.settings.invitePolicy = 'none';
      const v0 = levels(vet);
      simulate(vet, 10 * MIN);
      return levels(vet) - v0;
    });
    const mean = gains.reduce((a, b) => a + b, 0) / gains.length;
    // (v121: the quests are the dump's own and the XP is Classic's: a level-18 kill is 135 of the 19,400 the level costs, so ten minutes
    // are 0.06-0.09 of a level, measured on these seeds; npm run balance measures the climb.)
    expect(mean).toBeGreaterThan(0.03);
    expect(mean).toBeLessThan(1.05);
  });

  it('an outing is a route: a giver\'s hub first, then one objective per quest taken, handed in at their enders (#481)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = new Game({ content: CONTENT, seed });
      const tr = g.zone.track;
      expect(tr.length).toBeGreaterThan(0);
      expect(tr[0].kind).toBe('quest');
      expect(tr.every((n) => n.kind === 'quest' || n.kind === 'objective' || n.grind)).toBe(true);
    }
  });

  it('a quest is picked up from its giver and done by winning its objective', () => {
    // (Seed 3: a pack of Grellkin; seed 4's waves of spiders give a level-1 hero up, on the engine's fights.)
    const g = new Game({ content: CONTENT, seed: 3 });
    g.settings.invitePolicy = 'none';
    const first = currentQuest(g)!;
    expect(g.player.questsDone).toEqual([]);
    // The route is made again once the giver has given the quests: the first quest worked is the first the log held.
    const until = (done: () => boolean): void => {
      for (let t = 0; !done(); t += CONFIG.tickMs) {
        if (t > 20 * MIN) throw new Error(`still waiting after 20 min (phase ${g.zone.phase}, step ${g.zone.outing})`);
        g.step();
      }
    };
    until(() => !!g.zone.task);
    expect(g.zone.log.some((t) => t.plan.name === first.name)).toBe(true);
    until(() => g.zone.log.find((t) => t.plan.name === first.name)?.done === true);
    until(() => g.player.questsDone.includes(questEntry(first)));
  });

  // (Each kind of the dump's goals plays out on a real quest of the world: quest-kinds.test.ts.)

  it('dying on an objective gives the quest up at the first death (CONFIG.zone.quest.maxDeaths, issue #281)', () => {
    const g = heroGame(5, 'Mage', 'humain', 'zone:40');
    g.settings.invitePolicy = 'none';
    const zd = g.zoneDef();
    const quest = currentQuest(g, zd)!;
    const plan = planQuest(g, asKill(quest, normalMob(zd)));
    Object.assign(g.zone, { track: [{ kind: 'objective', plan }, { kind: 'fight' }, { kind: 'fight' }], outing: 0, task: null });
    holdTask(g, taskOf(plan, [], { ready: false }), false);
    // (Staging: a mage a hair from death would break off with Frost Nova, #573; this test is about the quest given up by a death.)
    noRetreat();
    const die = () => {
      runUntil(g, () => g.zone.phase === 'fight');
      hurt(g, g.group[0], 0.001);
      runUntil(g, () => g.zone.phase === 'dead');
    };
    expect(CONFIG.zone.quest.maxDeaths).toBe(1);
    die();
    expect(g.zone.task).toBeNull();
    expect(g.zone.track[0].failed).toBe(true);
    expect(g.player.questsGiven).toEqual([questEntry(quest)]);
    expect(g.player.questsDone).toEqual([]);
    runUntil(g, () => g.zone.outing === 1);
    expect(g.zone.quests).toBe(0);
  });

  it('a zone’s quests are done once each: one given up comes back after the rest, and once all are done no giver comes', () => {
    const g = heroGame(5, 'Druide', 'humain', 'zone:40');
    g.settings.invitePolicy = 'none';
    const zd = g.zoneDef();
    // A hero every quest of the list is open to (levels.ts questOpensAt); the list's last quest left, the second one given up before.
    const mine = questsFor(g, zd);
    const n = mine.length;
    g.player.level = Math.max(...mine.map(questOpensAt));
    // (Two plain quests: no chain after them, no exclusive group, no breadcrumb, no standing.)
    const plain = (q: QuestDef) => !q.exclusive && !q.breadcrumbFor && !q.minRep && !mine.some((x) => x.prev?.includes(q.id!) || x.prevOne?.includes(q.id!));
    const last = mine.findLast(plain)!;
    const second = mine.find((q) => plain(q) && q !== last)!;
    doneBefore(g, zd, mine.filter((q) => q !== last && q !== second), n);
    g.player.questsGiven = [questEntry(second)];
    // (The two are grey to a hero who outlevelled the list: they are taken by hand.)
    for (const q of [last, second]) g.player.questChoice[questEntry(q)] = 'take';
    expect(entries(questsLeft(g))).toEqual([questEntry(last), questEntry(second)]);
    expect(zoneProgress(g, zd)).toEqual([n - 2, n]);
    expect(currentQuest(g)!.name).toBe(last.name);
    expect(givers(g)).toEqual([questEntry(last), questEntry(second)]);
    // Played (a pack each, to be quick): the list's end, then the one given up.
    const play = (q: QuestDef) => {
      const plan = planQuest(g, asKill(q, normalMob(zd)));
      Object.assign(g.zone, { track: [{ kind: 'objective', plan }, { kind: 'fight' }, { kind: 'fight' }, { kind: 'quest', plan }], outing: 0, task: null, phase: 'wait', t: 0, event: null });
      holdTask(g, taskOf(plan, [], { ready: false }), false);
      runUntil(g, () => !!g.zone.task);
      runUntil(g, () => !g.zone.task);
      // (Met, the quest is ready: the giver at the track's end takes it.)
      runUntil(g, () => g.player.questsDone.includes(questEntry(q)));
    };
    play(last);
    expect(g.player.questsDone).toContain(questEntry(last));
    expect(entries(questsLeft(g))).toEqual([questEntry(second)]);
    play(second);
    expect(g.player.questsGiven).toEqual([]);
    expect(zoneProgress(g, zd)).toEqual([n, n]);
    expect(currentQuest(g)).toBeNull();
    // All done: no more givers.
    expect(givers(g)).toEqual([]);
  });

  it('a quest waits for the hero’s level, as in Classic: its MinLevel, and not while it is red to them', () => {
    expect(questOpensAt({ level: 22, minLevel: 17 })).toBe(18);
    expect(questOpensAt({ level: 58, minLevel: 45 })).toBe(54);
    expect(questOpensAt({ level: 1, minLevel: 60 })).toBe(60);
    expect(questOpensAt({})).toBe(1);
    const g = heroGame(5, 'Druide', 'humain', 'zone:40');
    g.settings.invitePolicy = 'none';
    const zd = g.zoneDef();
    // The list runs in the order its quests open (the importer's): the first one past the level-14 hero ends what it offers.
    g.player.level = 14;
    const at = zd.quests.map(questOpensAt);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    const mine = questsFor(g, zd);
    const k = mine.findIndex((q) => questOpensAt(q) > 14);
    expect(k).toBeGreaterThan(0);
    doneBefore(g, zd, mine, k);
    const next = questsLeft(g)[0];
    expect(questOpensAt(next)).toBeGreaterThan(14);
    expect(questsOpen(g)).toEqual([]);
    expect(currentQuest(g)).toBeNull();
    expect(questsWaitFor(g)).toBe(questOpensAt(next));
    // No giver meanwhile.
    expect(givers(g)).toEqual([]);
    // At its level, its giver comes.
    g.player.level = questOpensAt(next);
    expect(questsWaitFor(g)).toBe(questsLeft(g).map(questOpensAt).find((l) => l > g.player.level) ?? null);
    expect(currentQuest(g)!.name).toBe(next.name);
    expect(givers(g)[0]).toBe(questEntry(next));
  });

  it('a quest that asks a standing waits for it, last in the list: the others and those given up don’t wait behind it', () => {
    // Silithus ends on the Cenarion Circle's quests (two at Friendly, then two at Revered); a level-60 hero has done the rest.
    const g = heroGame(5, 'Druide', 'humain', 'zone:1377');
    g.settings.invitePolicy = 'none';
    g.player.level = 60;
    const zd = g.zoneDef();
    const mine = questsFor(g, zd);
    const tail = mine.filter((q) => q.minRep);
    expect(tail.length).toBeGreaterThanOrEqual(4);
    expect(mine.slice(-tail.length)).toEqual(tail);
    const dawn = tail[0].minRep!.faction;
    // One given up before comes back ahead of them.
    const rest = mine.filter((q) => !q.minRep);
    const second = rest.find((q) => !q.exclusive && !q.breadcrumbFor && !rest.some((x) => x.prev?.includes(q.id!) || x.prevOne?.includes(q.id!)))!;
    doneBefore(g, zd, rest.filter((q) => q !== second), rest.length);
    g.player.questsGiven = [questEntry(second)];
    expect(questsLeft(g)[0]).toBe(second);
    expect(questsLeft(g).slice(1).every((q) => q.minRep)).toBe(true);
    expect(questsOpen(g)).toEqual([second]);
    // Done, the list waits for the standing: no level to wait for, no giver meanwhile.
    g.player.questsGiven = [];
    g.player.questsDone = [...g.player.questsDone, questEntry(second)].sort((a, b) => a - b);
    expect(questsOpen(g)).toEqual([]);
    expect(currentQuest(g)).toBeNull();
    expect(questsWaitFor(g)).toBeNull();
    expect(questsWaitRep(g)).toBe('d’être Amical auprès de Cenarion Circle');
    expect(givers(g)).toEqual([]);
    expect(repOpen(g, tail[0])).toBe(false);
    // Friendly: its giver comes, and the list then waits for Revered.
    g.player.reputations[dawn] = 3000;
    expect(currentQuest(g)!.minRep!.min).toBeLessThanOrEqual(3000);
    expect(givers(g)[0]).toBe(questEntry(currentQuest(g)!));
    for (const q of tail.filter((x) => x.minRep!.min <= 3000)) g.player.questsDone.push(questEntry(q));
    g.player.questsDone.sort((a, b) => a - b);
    expect(questsWaitRep(g)).toBe('d’être Révéré auprès de Cenarion Circle');
    // A level still comes first: under the mantles' own level, the level is what the list says it waits for.
    g.player.level = 50;
    g.player.questsDone = g.player.questsDone.filter((e) => !tail.some((q) => questEntry(q) === e));
    const first = questsLeft(g)[0];
    expect(questOpensAt(first)).toBeGreaterThan(50);
    expect(questsWaitFor(g)).toBe(questOpensAt(first));
    expect(questsWaitRep(g)).toBeNull();
  });

  it('a quest given up waits behind the list; given up again, it waits on', () => {
    const g = heroGame(5, 'Mage', 'humain', 'zone:40');
    g.settings.invitePolicy = 'none';
    const zd = g.zoneDef();
    const mine = questsFor(g, zd);
    const k = mine.findIndex((q, i) => i >= 3 && !q.exclusive && !q.breadcrumbFor && !q.minRep);
    doneBefore(g, zd, mine, k);
    // (Grey to the hero a level on, it is taken by hand: the test is about where a quest given up waits.)
    g.player.questChoice[questEntry(mine[k])] = 'take';
    // (Staging: a mage a hair from death would break off with Frost Nova, #573; this test is about where a quest given up by a death waits.)
    noRetreat();
    const giveUp = () => {
      const plan = planQuest(g, asKill(mine[k], normalMob(zd)));
      Object.assign(g.zone, { track: [{ kind: 'objective', plan }, { kind: 'fight' }, { kind: 'fight' }], outing: 0, task: null });
      holdTask(g, taskOf(plan, [], { ready: false }), false);
      for (let d = 0; d < CONFIG.zone.quest.maxDeaths; d++) {
        runUntil(g, () => g.zone.phase === 'fight');
        hurt(g, g.group[0], 0.001);
        runUntil(g, () => g.zone.phase === 'dead');
        // (Deaths wear the doll: a worn-out one sends the group home, which is another test's.)
        for (const it of Object.values(g.player.equipment)) if (it) it.dur = 1;
        // (And the supplies: out of them, the group goes home and the task with it.)
        g.player.supplies = { food: 20, drink: 20, potion: 0, mana: 0 };
        runUntil(g, () => g.zone.phase !== 'dead');
      }
      expect(g.zone.track[0].failed).toBe(true);
    };
    giveUp();
    expect(g.player.questsGiven).toEqual([questEntry(mine[k])]);
    expect(g.player.questsDone).not.toContain(questEntry(mine[k]));
    expect(zoneProgress(g, zd)[0]).toBe(k);
    // It is not offered again before the hero has gained CONFIG.zone.quest.backLevels levels (Classic: one comes back to a quest once outlevelled): it waits behind the list then.
    expect(g.player.questsGaveAt[questEntry(mine[k])]).toBe(g.player.level);
    expect(questsLeft(g)).not.toContain(mine[k]);
    g.player.level += CONFIG.zone.quest.backLevels - 1;
    expect(questsLeft(g)).not.toContain(mine[k]);
    g.player.level++;
    expect(questsLeft(g).filter((q) => !q.minRep).at(-1)).toBe(mine[k]);
    giveUp();
    expect(g.player.questsGiven).toEqual([questEntry(mine[k])]);
    expect(g.player.questsGaveAt[questEntry(mine[k])]).toBe(g.player.level);
    expect(questsLeft(g)).not.toContain(mine[k]);
  });

  it('the adventurer met on the track brings the invitation', () => {
    const g = new Game({ content: CONTENT, seed: 2 });
    g.settings.invitePolicy = 'manual';
    Object.assign(g.zone, { track: [{ kind: 'adventurer' }, { kind: 'fight' }], outing: 0 });
    runUntil(g, () => !!g.zone.invite);
    expect(g.zone.phase).toBe('event');
    expect(g.zone.invite!.mate).toBe(g.zone.event!.mate);
    // The group goes on while the invitation waits for an answer.
    runUntil(g, () => g.zone.outing === 1);
    expect(g.zone.invite).not.toBeNull();
    g.dispatch({ type: 'acceptInvite' });
    expect(g.group).toHaveLength(2);
  });

  it('an outing ends at the inn: the hearthstone there, a night that heals everyone, the walk back', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    g.settings.invitePolicy = 'none';
    // « Ouvrir la boutique chaque nuit » (off by default: then only when the restock falls short).
    g.settings.innShop = true;
    const I = CONFIG.zone.inn;
    const N = 10;
    Object.assign(g.zone, { track: Array.from({ length: N }, () => ({ kind: 'fight' as const })), routeTrack: null, outing: N - 1, task: null });
    until(g, () => g.zone.phase === 'inn');
    expect(g.zone.outing).toBe(N);
    expect(g.takeEvents().some((e) => e.type === 'inn' && e.leg === 'hearth')).toBe(true);
    // (The hearthstone's cast regenerates like any pause, #571: the hero is hurt once it is over, so what follows is the night's.)
    simulate(g, I.hearthMs);
    g.group[0].hp = 30;
    g.group[0].mana = 10;
    simulate(g, I.stayMs / 2);
    expect(g.group[0].hp).toBeGreaterThan(30);
    expect(g.group[0].hp).toBeLessThan(100);
    // In at the inn, the innkeeper's window: the night waits for its timer.
    expect(g.zone.shop).not.toBeNull();
    simulate(g, I.shopMs + I.stayMs / 2 + I.walkMs);
    const events = g.takeEvents();
    expect(events.some((e) => e.type === 'shop')).toBe(true);
    const legs = events.flatMap((e) => (e.type === 'inn' ? [e.leg] : []));
    expect(legs).toEqual(['stay', 'back']);
    expect(g.zone.phase).toBe('wait');
    expect(g.zone.outing).toBe(0);
    expect(g.group[0]).toMatchObject({ hp: 100, mana: 100 });
  });

  it('the ghost runs the road from the inn: the length of the walk out, shorter with Wisp Spirit', () => {
    const ghostRun = (race: string, walked: number) => {
      const g = new Game({ content: racialWorld, seed: 3, save: { ...defaultSave(CONTENT), race } });
      g.settings.invitePolicy = 'none';
      Object.assign(g.zone, { phase: 'dead', t: 0, walked });
      g.group[0].hp = 0;
      const expected = ghostRunMs(g);
      let t = 0;
      for (; t < MIN && g.zone.phase === 'dead'; t += CONFIG.tickMs) g.step();
      expect(g.group[0].hp).toBe(CONFIG.zone.death.rezAt);
      expect(Math.abs(t - expected)).toBeLessThanOrEqual(2 * CONFIG.tickMs);
      return t;
    };
    const W = CONFIG.zone.pace.waitMs;
    const walk = CONFIG.zone.inn.walkMs;
    // A tauren: the night elf (with Wisp Spirit) runs back faster.
    expect(ghostRun('tauren', 0)).toBeCloseTo(walk, -2);
    const far = ghostRun('tauren', 8 * W);
    expect(Math.abs(far - (walk + 8 * W))).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    const elf = ghostRun('elfe-de-la-nuit', 8 * W);
    expect(Math.abs(elf - far / (1 + CONFIG.racials.wispSpirit.ghostSpeedPct / 100))).toBeLessThanOrEqual(3 * CONFIG.tickMs);
  });

  it('invitation policy "none" never invites', () => {
    const g = new Game({ content: CONTENT, seed: 2 });
    g.settings.invitePolicy = 'none';
    simulate(g, 10 * MIN);
    expect(g.group).toHaveLength(1);
  });
});

describe('dungeon', () => {
  it('a random run goes from queue to summary and pays out', () => {
    const g = new Game({ content: CONTENT, seed: 17, save: VETERAN });
    g.settings.rollPolicy = 'fair';
    const gold = g.player.gold;
    const rep = g.player.rep;
    const pilot = { ...DUNGEON_PILOT, queue: DUNGEON_PILOT.queue };
    // Seed 17 draws Wailing Caverns (12 did until the raid walls feature moved the fights before the queue): seven bosses and eight packs, cleared pull after pull, Classic's length.
    for (let t = 0; t < RUN && !(g.player.runs === 1 && g.mode === 'zone'); t += 1000) {
      if (g.player.runs) pilot.queue = null;
      simulate(g, 1000, pilot);
    }
    expect(g.player.runs).toBe(1);
    expect(g.mode).toBe('zone');
    expect(g.player.gold).toBeGreaterThan(gold);
    // The clear's reputation (and maybe the group's bonus), less the drift back toward 60 since.
    // (A run is Classic's length now: the rep above its rest drifts back at 3 an hour while the run lasts, the clear paid at the end.)
    expect(g.player.rep).toBeGreaterThan(rep + CONFIG.dungeon.clearRep - 0.3);
  });

  it('the Deadmines follow their stored map: a start, eight bosses and forty-four packs, the chest after the last boss, every node on one of its floors', () => {
    const m = layoutOf(DEADMINES, 1);
    // Stored: the seed only paints the map's noise.
    expect(layoutOf(DEADMINES, 99).route).toEqual(m.route);
    const count = (t: string) => m.route.filter((n) => n.t === t).length;
    // The owner's hand-drawn route (issue #231): 8 bosses and 50 packs, 47 since Mr. Smite, Captain Greenskin and Edwin VanCleef fight beside the monsters CMaNGOS links to them (their steps hold nothing else), 44 since the real patrols (issue #37, re-import of 2026-12-02) walk their paths and no step pulls them.
    expect([count('start'), count('pack'), count('boss'), count('chest')]).toEqual([1, 44, 8, 1]);
    expect(m.route[0].t).toBe('start');
    expect(m.route[m.route.length - 1].t).toBe('chest');
    expect(m.route[m.route.length - 2]).toMatchObject({ t: 'boss', last: true });
    // The real floors: the two of the Deadmines, the corners between the stops are untyped nodes.
    expect(m.floors.map((f) => f.name)).toEqual(['The Deadmines', 'Ironclad Cove']);
    expect(m.route.some((n) => n.t === undefined)).toBe(true);
    for (const n of [...m.route, m.graveyard]) {
      expect(Number.isInteger(n.f) && n.f >= 0 && n.f < m.floors.length).toBe(true);
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(300);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(200);
    }
    expect(m.graveyard.f).toBe(m.route[0].f);
  });

  it('a stair is taken at once: the party is on the node’s floor the tick it arrives, with no walk between the floors', () => {
    const g = new Game({ seed: 2, content: CONTENT, save: VETERAN });
    const r = createRun(g, DEADMINES, 11, [meMate(g, 'dps')], false);
    const at = r.map.route.findIndex((n, i) => i > 0 && n.f !== r.map.route[i - 1].f);
    expect(at).toBeGreaterThan(0);
    const from = r.map.route[at - 1];
    const to = r.map.route[at];
    // The two floors' pictures are different frames: the nodes are far apart in units, a tick walks a fraction of a unit.
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeGreaterThan((CONFIG.dungeon.speed.move * CONFIG.tickMs) / 1000);
    expect(r.f).toBe(r.map.route[0].f);
    r.i = at - 1;
    r.x = from.x;
    r.y = from.y;
    r.f = from.f;
    r.mode = 'move';
    g.run = r;
    g.mode = 'dungeon';
    g.step();
    expect(r.i).toBe(at);
    expect([r.x, r.y, r.f]).toEqual([to.x, to.y, to.f]);
  });

  it('a ghost runs from the graveyard on its floor and takes the stairs the route took', () => {
    const g = new Game({ seed: 2, content: CONTENT, save: VETERAN });
    const r = createRun(g, DEADMINES, 11, [meMate(g, 'dps')], false);
    const last = r.map.route.length - 1;
    r.i = last;
    r.x = r.map.route[last].x;
    r.y = r.map.route[last].y;
    r.f = r.map.route[last].f;
    r.mode = 'dead';
    r.t = 1e9;
    g.run = r;
    g.mode = 'dungeon';
    g.step();
    expect(r.mode as string).toBe('ghost');
    expect([r.x, r.y, r.f]).toEqual([r.map.graveyard.x, r.map.graveyard.y, r.map.graveyard.f]);
    const floors = new Set<number>();
    for (let i = 0; i < 200_000 && (r.mode as string) === 'ghost'; i++) {
      g.step();
      floors.add(r.f);
    }
    expect(r.mode as string).not.toBe('ghost');
    expect(floors.size).toBe(2);
    expect(r.f).toBe(r.map.route[last].f);
  });

  it('a new hero levels in the zones first: the random dungeon opens with the first dungeon', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    expect(g.player.level).toBe(1);
    expect(g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })).toBe(false);
    expect(JSON.stringify(g.takeEvents())).toContain('la recherche s’ouvre au niveau 10');
    g.player.level = 10;
    expect(g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })).toBe(true);
  });

  it('the deserter debuff blocks the finder until it runs out', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    g.player.deserterMs = 10_000;
    expect(g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })).toBe(false);
    simulate(g, 10_000);
    expect(g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] })).toBe(true);
  });

  it('online guild members take their slot right away', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    g.player.guild.founded = true;
    g.player.guild.members.push({ name: 'Bouclidur', cls: 'Guerrier', race: 'nain', gender: 'm', role: 'tank', level: 18, loyalty: 60, gs: 150, xp: 0, traits: [], online: true, nextToggle: 99999, dkp: 0, pace: 1 });
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    const tank = g.queue!.slots.find((s) => s.role === 'tank')!;
    expect(tank.who?.name).toBe('Bouclidur');
    expect(tank.who?.guild).toBe(true);
  });

  it('a wipe costs the gear the 10 % of one death (Classic’s: trunc(maxDur × 0.1) points), paid later at the Forge: no gold on the spot', () => {
    const { g, r } = inRun(3);
    g.player.equipment.chest = item({ name: 'Plastron cher', kind: 'chest', slot: 'chest', quality: 'blue', level: 40, price: 10_000, maxDur: 100, dcost: 23 });
    g.player.gold = 777;
    // No blow wears anything here: the death alone is counted.
    g.rng.wear.chance = () => false;
    until(g, () => r.mode === 'fight');
    expect(r.mode).toBe('fight');
    crushRun(g);
    until(g, () => r.mode === 'dead');
    expect(r.mode, `${r.fight?.t} ${r.fight?.combat.over}`).toBe('dead');
    // Once, whole: 100 → 90, not the death and the wipe each.
    expect(g.player.equipment.chest!.dur).toBe(90);
    expect(g.player.gold).toBe(777);
    expect(r.wipeRepairs).toBe(repairBill(g));
    expect(r.wipeRepairs).toBeGreaterThanOrEqual(itemRepairCost(g.content, g.player.equipment.chest!, priceK(g)));
    expect(r.repairs).toBe(r.wipeRepairs);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines.some((l) => l.startsWith('Ton équipement a souffert : −10 % de durabilité'))).toBe(true);
    expect(lines.some((l) => l.startsWith('Réparations'))).toBe(false);
  });

  /** A run whose hero wears a blue chest of 100 points (and no blow wears anything): the death is the only wear. */
  const wornRun = (seed: number) => {
    const { g, r } = inRun(seed);
    g.player.equipment.chest = item({ name: 'Plastron cher', kind: 'chest', slot: 'chest', quality: 'blue', level: 40, price: 10_000, maxDur: 100, dcost: 23 });
    g.rng.wear.chance = () => false;
    until(g, () => r.mode === 'fight');
    expect(r.mode).toBe('fight');
    return { g, r };
  };

  it('a hero who falls in a dungeon fight the group wins pays their death once (Classic’s: the death, not the fight), and the win adds nothing', () => {
    const { g, r } = wornRun(5);
    // Every creature a blow from death, one of them swinging at once at a hero a hair from death: they fall, the rest win.
    const f = r.fight!;
    for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
    const hero = f.combat.units.get('hero')!;
    hero.hp = 1e-6;
    hero.base.damageTaken.all = hero.stats.damageTaken.all = 1e6;
    hero.base.dodge = hero.base.parry = hero.base.block = hero.stats.dodge = hero.stats.parry = hero.stats.block = 0;
    for (const id of f.foeIds) {
      const foe = f.combat.units.get(id)!;
      foe.threat.set('hero', 1e9);
      foe.target = 'hero';
      foe.swingAt = f.combat.now;
    }
    until(g, () => f.combat.over !== null || r.mode === 'dead');
    expect(r.mode).not.toBe('dead');
    expect(f.combat.over).toBe('win');
    expect(g.player.equipment.chest!.dur).toBe(90);
    expect(r.wipes).toBe(0);
    expect(r.wipeRepairs).toBe(0);
    expect(r.repairs).toBe(repairBill(g));
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines.filter((l) => l.startsWith('Ton équipement a souffert'))).toHaveLength(1);
    expect(lines.filter((l) => l === 'Tu es mort.')).toHaveLength(1);
  });

  it('a fight that runs out the clock with the hero standing is a wipe and their death, paid once; one where they had already fallen is not paid twice', () => {
    const { g, r } = wornRun(6);
    r.fight!.t = CONFIG.dungeon.maxFightMs;
    until(g, () => r.mode === 'dead');
    expect(r.mode).toBe('dead');
    expect(r.wipes).toBe(1);
    expect(g.player.equipment.chest!.dur).toBe(90);
    expect(r.wipeRepairs).toBe(r.repairs);
    expect(r.repairs).toBe(repairBill(g));
    // Fallen first, then the wipe: the same single payment, counted in the wipe's share.
    const again = wornRun(7);
    crushRun(again.g);
    until(again.g, () => again.r.mode === 'dead');
    expect(again.r.mode).toBe('dead');
    expect(again.g.player.equipment.chest!.dur).toBe(90);
    expect(again.r.wipeRepairs).toBe(again.r.repairs);
  });

});

describe('a dungeon with its own map and loot tables (the Deadmines)', () => {
  const PILOT: PilotOptions = { queue: { roles: ['dps'], random: false, dungeons: [DEADMINES.id] } };
  /** A blue the druid wears (Starsight Tunic, 22) and a green (Wendigo Collar, 15). */
  const BLUE = 'item:12988';
  const GREEN = 'item:2899';
  /** A creature of the dungeon's first pack: the packs the tests rewrite are made of it (a boss would be a wall for a group of five). */
  const TRASH = DEADMINES.packs![0].mobs[0].id;

  it('the run follows the stored map, its nodes carrying their packs and bosses', () => {
    const g = new Game({ seed: 2, content: CONTENT, save: VETERAN });
    const r = createRun(g, DEADMINES, 11, [meMate(g, 'dps')], false);
    const L = DEADMINES.layout!;
    expect(r.map.route.map((n) => n.t ?? '·')).toEqual(L.route.map((n) => n.t ?? '·'));
    for (const n of r.map.route) {
      if (n.t !== 'pack' && n.t !== 'boss') continue;
      const def = n.t === 'pack' ? DEADMINES.packs![n.ref!] : DEADMINES.bosses[n.ref!];
      expect(n.def).toBe(def);
      expect(n.name).toBe(def.name);
    }
    const last = r.map.route.find((n) => n.last)!;
    // The owner's route ends on Cookie, not on VanCleef.
    expect([last.name, nodeLevel(last)]).toEqual(['Cookie', 20]);
    // A copy: the run marks it cleared, the content's map stays as it is.
    const first = r.map.route.findIndex((n) => n.t === 'pack');
    expect(nodeLevel(r.map.route[first])).toBe(DEADMINES.packs![r.map.route[first].ref!].level);
    r.map.route[first].cleared = true;
    expect(L.route[first]).not.toHaveProperty('cleared');
    expect(r.map.floors).toEqual(L.floors);
  });

  it('bosses roll their own tables, packs theirs (a blue or better): nothing procedural; junk is picked up, not rolled', () => {
    const g = new Game({ seed: 5, content: CONTENT, save: VETERAN });
    g.settings.autoAccept = true;
    g.settings.rollPolicy = 'fair';
    g.settings.invitePolicy = 'none';
    const rolled = new Map<number, string>();
    for (let t = 0; t < RUN && g.player.runs < 1; t += 200) {
      simulate(g, 200, PILOT);
      for (const roll of g.rolls) if (!rolled.has(roll.id)) rolled.set(roll.id, roll.item.id ?? '?');
    }
    expect(g.player.runs).toBe(1);
    const items = [...rolled.values()];
    expect(items.length).toBeGreaterThan(0);
    const drops = runDrops(CONTENT, DEADMINES);
    for (const id of items) {
      expect(drops.has(id), id).toBe(true);
      expect(CONTENT.items[id].slot, id).toBeDefined();
      expect(CONTENT.items[id].quality, id).not.toBe('gray');
    }
    // The rest went to someone's bag: picked up, by the hero or a teammate.
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((x) => (typeof x === 'string' ? x : x.item.name)).join('')] : []));
    expect(lines.some((l) => / reçoit |^Tu ramasses /.test(l))).toBe(true);
  });

  /** The first pack's loot window of a run whose packs are `mobs` (the other fights and bosses drop nothing), with the chat said by then. */
  const firstPack = (mobs: Array<{ loot: string; n: number }>, alone: boolean, tables: Record<string, string>) => {
    const content = cloneContent();
    content.lootTables['test:a'] = { rows: [{ chance: 100, item: 'item:2589' }] };
    content.lootTables['test:b'] = { rows: [{ chance: 100, item: 'item:2592' }] };
    const trash = content.creatures[TRASH];
    trash.hp = [30, 30];
    trash.dmg = [1, 2];
    const dm = dungeonById(content, DEADMINES.id);
    dm.packs!.forEach((p) => (p.mobs = mobs.map((m) => ({ id: TRASH, ...m, at: Array.from({ length: m.n }, (): [number, number, number] => [10, 10, 0]) }))));
    dm.bosses.forEach((b) => (b.loot = tables[b.name] ?? 'empty'));
    const g = new Game({ seed: 5, content: assertContent(content), save: VETERAN });
    g.settings.invitePolicy = 'none';
    const roles = ['tank', 'heal', 'dps', 'dps'] as const;
    const mates = [meMate(g, 'dps'), ...(alone ? [] : roles.map((role) => newMember(g, g.rng.queue, role, true)))];
    const r = (g.run = createRun(g, dm, 777, mates, false));
    g.mode = 'dungeon';
    for (let t = 0; t < 5 * MIN && !(g.loot && r.fight?.node.t === 'pack'); t += CONFIG.tickMs) g.step();
    expect(g.loot?.src).toBe('run');
    return { g, r };
  };

  it('a pack rolls one table per monster: each of its kinds, n times', () => {
    // Alone in the run, every pick-up is the hero's: 3 Linen Cloth and 2 Heavy Linen Bandage... in two merged rows.
    // (A node is fought pull after pull: the first pull rolls its own monsters, the kinds in proportion, `taken`.)
    const { g, r } = firstPack([{ loot: 'test:a', n: 3 }, { loot: 'test:b', n: 2 }], true, {});
    const taken = r.fight!.taken!;
    expect(taken[0] + taken[1]).toBeGreaterThan(0);
    const rows = g.loot!.rows.flatMap((x) => (x.kind === 'item' ? [[x.it.id, x.count]] : []));
    expect(rows).toEqual([['item:2589', taken[0]], ['item:2592', taken[1]]].filter((x) => Number(x[1]) > 0));
  });

  it('the others’ pick-ups of a fight are one chat line per member, not one per item', () => {
    const { g, r } = firstPack([{ loot: 'test:a', n: 30 }], false, {});
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((x) => (typeof x === 'string' ? x : x.item.name)).join('')] : []));
    const others = lines.filter((l) => / reçoit Linen Cloth/.test(l));
    expect(others.length).toBeGreaterThan(0);
    const names = others.map((l) => l.split(' reçoit ')[0]);
    // (One line per member per fight: the node is cleared pull after pull, a pull a fight.)
    for (const n of new Set(names)) expect(names.filter((x) => x === n).length).toBeLessThanOrEqual(r.fights);
    expect(names.every((n) => n !== 'Toi' && r.mates.some((m) => m.name === n))).toBe(true);
    // The monsters of the first pull over five seats: the counts are in the lines (« Linen Cloth ×7. »), and add up with the hero's row.
    const total = others.reduce((sum, l) => sum + Number(/ ×(\d+)\.$/.exec(l)?.[1] ?? 1), 0);
    const mine = g.loot!.rows.reduce((sum, x) => sum + (x.kind === 'item' ? x.count : 0), 0);
    expect(total + mine).toBeGreaterThan(0);
    expect(total + mine).toBeLessThanOrEqual(30 - packCount(r.map.route.find((x) => x.t === 'pack')!));
  });

  it('a boss rolls its table once: Edwin VanCleef gives exactly one of his four blues a kill', () => {
    const vc = DEADMINES.bosses.find((b) => b.name === 'Edwin VanCleef')!;
    const blues = new Set(['item:5191', 'item:5193', 'item:5202', 'item:10399']);
    for (const seed of [1, 2, 3, 4]) {
      const content = cloneContent();
      const dm = dungeonById(content, DEADMINES.id);
      dm.packs!.forEach((p) => (p.mobs = [{ id: TRASH, loot: 'empty', n: 1, at: [[10, 10, 0]] }]));
      dm.bosses.forEach((b) => (b.loot = b.name === vc.name ? vc.loot : 'empty'));
      const g = new Game({ seed, content: assertContent(content), save: VETERAN });
      g.settings.autoAccept = true;
      g.settings.invitePolicy = 'none';
      const seen = new Set<number>();
      const rolled: string[] = [];
      for (let t = 0; t < RUN && g.player.runs < 1; t += 200) {
        simulate(g, 200, PILOT);
        for (const roll of g.rolls) if (!seen.has(roll.id)) (seen.add(roll.id), rolled.push(roll.item.id ?? '?'));
      }
      expect(g.player.runs, `seed ${seed}`).toBe(1);
      expect(rolled.filter((id) => blues.has(id)), `seed ${seed}`).toHaveLength(1);
    }
  });

  it('a blue off a pack is rolled for like a boss’s (CONFIG.loot.pack.rollFrom); a wished one, the fair policy Needs', () => {
    // The Deadmines' packs drop the blue and the green for sure.
    const content = cloneContent();
    content.lootTables['test:pack'] = { rows: [{ chance: 100, item: BLUE }, { chance: 100, item: GREEN }] };
    const dm = dungeonById(content, DEADMINES.id);
    for (const p of dm.packs!) p.mobs = [{ id: TRASH, loot: 'test:pack', n: 1, at: [[10, 10, 0]] }];
    const g = new Game({ seed: 5, content: assertContent(content), save: VETERAN });
    g.settings.autoAccept = true;
    g.settings.rollPolicy = 'fair';
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'wish', item: BLUE });
    const seen = new Set<number>();
    const rolled: string[] = [];
    const mine: string[] = [];
    for (let t = 0; t < RUN && g.player.runs < 1; t += 200) {
      simulate(g, 200, PILOT);
      for (const roll of g.rolls) {
        if (!seen.has(roll.id)) {
          seen.add(roll.id);
          rolled.push(roll.item.id ?? '?');
        }
        if (roll.choices['Toi'] && !mine.includes(String(roll.id))) mine.push(String(roll.id), roll.choices['Toi']);
      }
    }
    expect(g.player.runs).toBe(1);
    // Each pack's blue goes to a roll (the green is picked up).
    expect(rolled.filter((x) => x === BLUE).length).toBe(dm.packs!.length);
    expect(rolled).not.toContain(GREEN);
    // The first one is wished: Need (then it leaves the list once won, and the next ones are no upgrade over it).
    expect(mine[1]).toBe('need');
  });

  it('replays exactly: seed, save and journal give the same run', () => {
    const init = { seed: 9, content: CONTENT, save: VETERAN };
    const live = new Game(init);
    live.dispatch({ type: 'setRollPolicy', policy: 'fair' });
    simulate(live, RUN, { ...PILOT, recruit: true });
    expect(live.player.trips).toBeGreaterThan(0);
    const again = replay(init, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  }, 20_000);
});

describe('the finder\'s social gate', () => {
  const dj = DEADMINES;
  const geared = (gs: number, seed = 3) => {
    // The spec is DPS, the role the tests queue for (a seat off the spec weighs less: offspec.test.ts).
    const g = new Game({ content: CONTENT, seed, save: { ...VETERAN, role: 'dps' } });
    g.player.equipment = gs ? { chest: item({ slot: 'chest', kind: 'chest', quality: 'green', level: gs }) } : {};
    return g;
  };

  it('a stranger\'s refusal grows with the hero\'s shortfall against the recommended gear, up to 0.6 at half of it', () => {
    const Q = CONFIG.queue;
    const rec = bandGs(dj);
    expect(gsShortfall(geared(rec), dj)).toBe(0);
    expect(gsRefusalChance(geared(rec), dj)).toBe(0);
    expect(gsRefusalChance(geared(Math.round(rec * 0.75)), dj)).toBeCloseTo((Q.gsRefusal.max - Q.declineChance) / 2, 2);
    expect(gsRefusalChance(geared(Math.round(rec * 0.5)), dj)).toBeCloseTo(Q.gsRefusal.max - Q.declineChance, 2);
    expect(gsRefusalChance(geared(0), dj)).toBeCloseTo(Q.gsRefusal.max - Q.declineChance, 9);
  });

  it('under-geared, more refusals and their own bark, but the queue always goes through; guild members never refuse', () => {
    const run = (gs: number, seeds: number) => {
      let refused = 0;
      let gear = 0;
      let entered = 0;
      let barks = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const g = geared(gs, seed);
        g.settings.autoAccept = true;
        g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [dj.id] });
        for (let t = 0; t < 3 * MIN && g.mode === 'zone'; t += 1000) {
          simulate(g, 1000, { queue: null });
          for (const e of g.takeEvents()) {
            if (e.type !== 'chat' || typeof e.segs[0] !== 'string') continue;
            if (/a refusé la proposition/.test(e.segs[0])) refused++;
            if (/a refusé la proposition : ton équipement/.test(e.segs[0])) gear++;
            const line = e.segs[0];
            if (line.startsWith('[Groupe] ') && g.content.barks.gsRefusal.some((b) => line.endsWith(` : ${b}`))) barks++;
          }
        }
        if (g.mode === 'dungeon') entered++;
      }
      // Each refusal for the gear comes with the stranger's own line.
      expect(barks).toBe(gear);
      return { refused: refused / seeds, gear: gear / seeds, entered };
    };
    const bare = run(0, 30);
    const fine = run(bandGs(dj), 30);
    expect(bare.entered).toBe(30);
    expect(fine.entered).toBe(30);
    expect(bare.gear).toBeGreaterThan(0.3);
    expect(fine.gear).toBe(0);
    expect(fine.refused).toBeLessThanOrEqual(1);
    expect(bare.refused).toBeGreaterThan(fine.refused);
    // A full group of the guild: nobody refuses, whatever the gear.
    const g = geared(0, 7);
    for (const [name, role, cls] of [['Bouclidur', 'tank', 'Guerrier'], ['Lumifoi', 'heal', 'Prêtre'], ['Flèchevive', 'dps', 'Chasseur'], ['Ombrelame', 'dps', 'Voleur']] as const) {
      g.player.guild.members.push({ name, cls, race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [], online: true, nextToggle: 1e9, dkp: 0, pace: 1 });
    }
    // Four places: the whole group is the guild's.
    Object.assign(g.player.guild, { founded: true, places: 4 });
    g.settings.autoAccept = true;
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [dj.id] });
    for (let t = 0; t < MIN && g.mode === 'zone'; t += 1000) simulate(g, 1000, {});
    expect(g.mode).toBe('dungeon');
    expect(JSON.stringify(g.takeEvents())).not.toContain('a refusé la proposition');
  });
});

describe('loot ethics', () => {
  it('Need on an unusable item: patience −40, reputation −8', () => {
    const { g, r } = inRun();
    spawnRoll(g, item({ use: ['Guerrier'] }));
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.patience).toBe(60);
    expect(g.player.rep).toBe(52);
  });

  it('Need on a usable non-upgrade: patience −10, reputation −1', () => {
    const { g, r } = inRun();
    const weak = item({ quality: 'white', level: 1 });
    expect(score(weak)).toBeLessThan(score(g.player.equipment.weapon));
    spawnRoll(g, weak);
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.patience).toBe(100 + CONFIG.loot.patience.needNotUpgrade);
    expect(g.player.rep).toBe(60 + CONFIG.loot.rep.needNotUpgrade);
  });

  it('Need on an upgrade is free, unless you already won 2 items', () => {
    const { g, r } = inRun();
    spawnRoll(g, item({}));
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.patience).toBe(100);
    r.lastWon = 2;
    spawnRoll(g, item({ name: 'Autre' }));
    g.dispatch({ type: 'roll', rollId: g.rolls[1].id, choice: 'need' });
    expect(r.patience).toBe(90);
  });

  it('out of patience, the group votes the hero out: deserter, −15 reputation', () => {
    const { g, r } = inRun();
    r.patience = 35;
    spawnRoll(g, item({ use: ['Guerrier'] }));
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.patience).toBe(0);
    expect(r.voting).toBe(true);
    // At 0 patience, on a Need of what the class can't use (the reason), each stranger votes yes at vote.max (group-kick.ts voteChance).
    simulate(g, CONFIG.loot.vote.startMs + CONFIG.loot.vote.resolveMs + 100);
    expect(r.mode).toBe('over');
    expect(r.summary).toBe('kick');
    expect(g.player.deserterMs).toBeGreaterThan(40_000);
    // The reputation drifts back toward 60 with game time (a few seconds here).
    expect(g.player.rep).toBeCloseTo(60 - 8 - 15, 2);
    expect(g.rolls).toHaveLength(0);
  });
});

describe('paper doll', () => {
  const eqNames = (g: Game) => Object.fromEntries(Object.entries(g.player.equipment).map(([k, it]) => [k, it?.name]));

  it('a two-hander frees the off hand, and an off-hand item frees a two-hander', () => {
    const g = heroGame(1, 'Paladin');
    expect(g.player.equipment.weapon?.hand).toBe('two');
    const shield = item({ name: 'Écu test', kind: 'shield', slot: 'offhand', use: ['Paladin'], armor: 100 });
    g.player.bag.push(shield);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(eqNames(g)).toMatchObject({ offhand: 'Écu test' });
    expect(g.player.equipment.weapon).toBeUndefined();
    expect(g.player.bag.map((i) => i.name)).toContain('Battleworn Hammer');
    const big = item({ name: 'Grande masse', hand: 'two', use: ['Paladin'] });
    g.player.bag.push(big);
    g.dispatch({ type: 'equip', bagIndex: g.player.bag.indexOf(big) });
    expect(eqNames(g)).toMatchObject({ weapon: 'Grande masse' });
    expect(g.player.equipment.offhand).toBeUndefined();
    expect(g.player.bag.map((i) => i.name)).toContain('Écu test');
  });

  it('only classes with dual wield put a one-hander in the off hand', () => {
    const blade = item({ name: 'Lame test', kind: 'sword', hand: 'one', use: ['Guerrier', 'Mage'], quality: 'green', level: 16 });
    const w = heroGame(1, 'Guerrier');
    w.player.level = 20;
    expect(fitSlots(blade, w.content, 'Guerrier', 20)).toEqual(['weapon', 'offhand']);
    expect(bestSlot(w.player, blade, w.content)?.slot).toBe('offhand');
    expect(fitSlots(blade, w.content, 'Mage', 60)).toEqual(['weapon']);
    const offOnly = item({ kind: 'dagger', slot: 'offhand', hand: 'off', use: ['Mage'] });
    expect(fitSlots(offOnly, w.content, 'Mage', 60)).toEqual([]);
  });

  it('Dual Wield is learned at 20 by the hunter and the warrior, at 10 by the rogue: no off-hand weapon or swing before', () => {
    const blade = item({ name: 'Lame test', kind: 'sword', hand: 'one', use: ['Chasseur'], quality: 'green', level: 16, dmg: { min: 5, max: 9, speed: 2 } });
    const offOnly = item({ name: 'Gauchère', type: 'Dague', kind: 'dagger', slot: 'offhand', hand: 'off', use: ['Chasseur'], quality: 'green', level: 16 });
    for (const cls of ['Chasseur', 'Guerrier'] as const) {
      expect(fitSlots(blade, CONTENT, cls, 19)).toEqual(['weapon']);
      expect(fitSlots(blade, CONTENT, cls, 20)).toEqual(['weapon', 'offhand']);
    }
    expect(wearLevel(offOnly, CONTENT, 'Chasseur')).toBe(20);
    const g = heroGame(1, 'Chasseur', 'nain');
    const main = item({ name: 'Droite', kind: 'axe', hand: 'one', use: ['Chasseur'] });
    g.player.equipment.weapon = main;
    g.player.level = 19;
    g.player.bag.push(offOnly);
    g.dispatch({ type: 'equip', bagIndex: g.player.bag.indexOf(offOnly) });
    expect(g.player.equipment.offhand).toBeUndefined();
    expect(g.takeEvents().some((e) => JSON.stringify(e).includes('Tu manieras une arme en main gauche au niveau 20.'))).toBe(true);
    // Even worn by force (an old save's doll), it swings nothing and shows nothing.
    g.player.equipment.offhand = blade;
    expect(heroUnitOf(g).stats.offHand).toBeNull();
    expect(heroSpec(g.content, g.player).offhand).toBeUndefined();
    g.player.level = 20;
    expect(heroUnitOf(g).stats.offHand).not.toBeNull();
    expect(heroSpec(g.content, g.player).offhand).toBe('sword');
    // A zone partner has no level of their own and is drawn at the hero's (only the rogue's look carries a second blade).
    const partner = { cls: 'Voleur', race: 'nain', gender: 'm', role: 'dps' } as Mate;
    g.player.level = 9;
    expect(specOf(g, partner).offhand).toBeUndefined();
    g.player.level = 10;
    expect(specOf(g, partner).offhand).toBeDefined();
    g.player.level = 20;
    // A save below 20 puts the blade back in the bag, one of 20 keeps it on.
    const save = { ...toSave(g.player), equipment: { weapon: main, offhand: blade } };
    const young = createPlayer(g.content, { ...save, level: 19 });
    expect(young.equipment.offhand).toBeUndefined();
    expect(young.bag.map((i) => i.name)).toContain('Lame test');
    expect(createPlayer(g.content, { ...save, level: 20 }).equipment.offhand?.name).toBe('Lame test');
  });

  it('a rogue learns Dual Wield at 10: no off-hand weapon, swing or poison hand before', () => {
    const blade = item({ name: 'Lame test', kind: 'dagger', hand: 'one', use: ['Voleur'], quality: 'green', level: 5, dmg: { min: 3, max: 6, speed: 1.8 } });
    const g = heroGame(1, 'Voleur');
    g.player.equipment.weapon = item({ name: 'Droite', kind: 'dagger', hand: 'one', use: ['Voleur'], level: 5, dmg: { min: 3, max: 6, speed: 1.8 } });
    g.player.equipment.offhand = blade;
    g.player.level = 9;
    expect(fitSlots(blade, CONTENT, 'Voleur', 9)).toEqual(['weapon']);
    expect(heroUnitOf(g).stats.offHand).toBeNull();
    expect(heroHands(g).off).toBe(false);
    g.player.level = 10;
    expect(fitSlots(blade, CONTENT, 'Voleur', 10)).toEqual(['weapon', 'offhand']);
    expect(heroUnitOf(g).stats.offHand).not.toBeNull();
    expect(heroHands(g).off).toBe(true);
  });

  it('a returning save below the level with a full bag loses no blade without a trace', () => {
    const g = heroGame(1, 'Chasseur', 'nain');
    const main = item({ name: 'Droite', kind: 'axe', hand: 'one', use: ['Chasseur'] });
    const blade = item({ name: 'Lame test', kind: 'sword', hand: 'one', use: ['Chasseur'], quality: 'green', level: 16, price: 100 });
    const load = (price: number) => {
      const filler = Array.from({ length: CONFIG.player.bagSize }, (_, i) => item({ name: `Babiole ${i}`, price }));
      const save = { ...toSave(g.player), level: 19, gold: 0, bag: filler, equipment: { weapon: main, offhand: blade } };
      const back = new Game({ seed: 1, content: CONTENT, save });
      return { p: back.player, room: bagRoom(back), chat: JSON.stringify(back.takeEvents()) };
    };
    // The blade is the cheapest: sold, with its chat line.
    const sold = load(10_000);
    expect(sold.p.equipment.offhand).toBeUndefined();
    expect(sold.p.bag.length).toBe(sold.room);
    expect(sold.p.bag.map((i) => i.name)).not.toContain('Lame test');
    expect(sold.chat).toContain('Sac plein');
    expect(sold.chat).toContain('Lame test');
    expect(sold.p.gold).toBeGreaterThan(0);
    // Something else is cheaper: the blade stays in the bag.
    expect(load(1).p.bag.map((i) => i.name)).toContain('Lame test');
  });

  it('rings fill the free finger first, then replace the weaker one', () => {
    const g = heroGame(1, 'Druide');
    g.player.autoEquip = true;
    const ring = (name: string, level: number) => item({ name, kind: 'ring', slot: 'ring', quality: 'green', level });
    addBag(g, ring('A', 20));
    addBag(g, ring('B', 10));
    expect(eqNames(g)).toMatchObject({ ring: 'A', ring2: 'B' });
    addBag(g, ring('C', 15));
    expect(eqNames(g)).toMatchObject({ ring: 'A', ring2: 'C' });
    expect(g.player.bag.map((i) => i.name)).toContain('B');
  });

  it('an item for a later level is not an upgrade yet', () => {
    const g = heroGame(1, 'Druide');
    const later = item({ name: 'Plus tard', hand: 'two', req: 30 });
    expect(isUpgrade(g.player, later, g.content)).toBe(false);
    g.player.bag.push(later);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(g.player.equipment.weapon?.name).toBe('Handcrafted Staff');
    g.player.level = 30;
    expect(isUpgrade(g.player, later, g.content)).toBe(true);
  });

  it('a full doll at the hero level: gearK 1.34 in greens, 1.54 in blues, 1.81 in purples, at any level', () => {
    // The full doll weighs 12.15 (a two-hander in hand): its green score is the recommended one.
    expect(CONFIG.gear.fullGreen).toBeCloseTo(12.15, 9);
    const anchors = { white: 1.24, green: 1.34, blue: 1.54, purple: 1.81 } as const;
    for (const level of [18, 40, 60]) {
      for (const [quality, k] of Object.entries(anchors)) {
        const g = heroGame(1, 'Paladin');
        g.player.level = level;
        for (const s of SLOTS) {
          if (s === 'offhand') delete g.player.equipment[s];
          else g.player.equipment[s] = item({ slot: s, quality: quality as keyof typeof anchors, level, hand: s === 'weapon' ? 'two' : undefined });
        }
        // Each item's score is rounded: within a hundredth.
        expect(Math.abs(gearK(g.player, CONTENT) - k), `${quality} at ${level}`).toBeLessThan(0.01);
        if (quality === 'green') expect(Math.abs(g.gearScore() - fullGreenGs(level)), `level ${level}`).toBeLessThanOrEqual(4);
      }
    }
    // Fights last 1/√gearK, damage 1/gearK: greens −13 % and −25 %, purples −26 % and −45 %.
    expect(1 - 1 / Math.sqrt(anchors.green)).toBeCloseTo(0.136, 2);
    expect(1 - 1 / anchors.purple).toBeCloseTo(0.448, 2);
  });
});

describe('guild', () => {
  it('the first recruit becomes the companion; loyalty comes from affinity', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    // A guild already founded: the recruit joins it (before the charter they are a friend: guild.test.ts).
    g.player.guild.founded = true;
    let m = newMember(g, g.rng.zone, 'heal', true);
    while (pvpMasteryOf(m.name) > 40) m = newMember(g, g.rng.zone, 'heal', true);
    m.affinity = 70;
    g.zone.offer = m;
    // Reputation 100 puts the recruit chance at its 95 % cap; seed 3 lands it.
    g.player.rep = 100;
    g.dispatch({ type: 'recruitOffer' });
    expect(g.member(m.name)).toBeDefined();
    expect(g.player.companion).toBe(m.name);
    expect(g.group.some((x) => x.comp && x.name === m.name)).toBe(true);
    expect(g.member(m.name)?.loyalty).toBe(85);
  });

  it('members under 10 loyalty leave after a run they were in', () => {
    const { g, r } = inRun();
    g.player.guild.members.push({ name: r.mates[1].name, cls: r.mates[1].cls, race: r.mates[1].race, gender: r.mates[1].gender, role: r.mates[1].role, level: 18, loyalty: 5, gs: 150, xp: 0, traits: [], online: true, nextToggle: 1e9, dkp: 0, pace: 1 });
    r.summary = 'done';
    g.dispatch({ type: 'backToZone' });
    expect(g.members).toHaveLength(0);
    expect(g.mode).toBe('zone');
  });

  it('teammates are of the hero’s faction, of a race that can play their class, and a name always shows the same face', () => {
    const orc = trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' });
    const g = new Game({ content: CONTENT, seed: 2, save: orc });
    const horde = CONTENT.races.filter((r) => r.faction === 'horde').map((r) => r.id);
    const mates = Array.from({ length: 40 }, () => newMember(g, g.rng.queue, 'dps', true));
    for (const m of mates) {
      expect(horde).toContain(m.race);
      expect(canPlay(CONTENT, m.race, m.cls), `${m.race} ${m.cls}`).toBe(true);
      expect(mateLook(CONTENT, 'orc', m.name, m.cls)).toEqual({ race: m.race, gender: m.gender });
    }
    expect(new Set(mates.map((m) => m.race)).size).toBeGreaterThan(1);
    expect(new Set(mates.map((m) => m.gender)).size).toBe(2);
    // The look and the name take nothing from the sim's streams: 40 strangers, one draw each (class).
    const twin = new Game({ content: CONTENT, seed: 2, save: orc });
    for (let i = 0; i < 40; i++) twin.rng.queue.next();
    expect(g.rng.queue.state).toBe(twin.rng.queue.state);
    // Not saved: a member gets the same face back from their name on load.
    const save = { ...orc, guild: { name: 'G', founded: true, tier: 0, places: 1, members: [{ name: 'Bouclidur', cls: 'Guerrier', role: 'tank' as const, level: 5, loyalty: 50, gs: 40, xp: 0, traits: [], dkp: 0, pace: 1 }], lootRule: 'dkp' as const, renown: 0, contacts: [], applicants: [], applicantsIn: 0 } };
    const p = createPlayer(CONTENT, save);
    expect(p.guild.members[0]).toMatchObject(mateLook(CONTENT, 'orc', 'Bouclidur', 'Guerrier'));
    expect(Object.keys(toSave(p).guild.members[0])).not.toContain('race');
    // A class the faction can't play (an old save's paladin with a Horde hero) still gets a face of the faction.
    expect(horde).toContain(mateLook(CONTENT, 'orc', 'Bouclidur', 'Paladin').race);
  });

  it('strangers play their faction’s classes: no paladin in the Horde, no shaman in the Alliance', () => {
    const classesMet = (race: string) => {
      const g = new Game({ content: CONTENT, seed: 3, save: trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Guerrier' }) });
      const met = new Set<string>();
      for (const role of ['tank', 'heal', 'dps'] as const) {
        for (let i = 0; i < 60; i++) {
          const m = newMember(g, g.rng.queue, role, true);
          expect(canPlay(CONTENT, m.race, m.cls), `${m.race} ${m.cls}`).toBe(true);
          met.add(m.cls);
        }
      }
      return met;
    };
    const horde = classesMet('tauren');
    expect([horde.has('Paladin'), horde.has('Chaman')]).toEqual([false, true]);
    const alliance = classesMet('humain');
    expect([alliance.has('Paladin'), alliance.has('Chaman')]).toEqual([true, false]);
  });
});

describe('hero', () => {
  it('each class starts in Classic’s outfit: a weapon it can use, and armor it can wear', () => {
    for (const cls of playableClasses(CONTENT)) {
      const g = heroGame(1, cls);
      expect(g.player.cls).toBe(cls);
      expect(g.hero.def).toBe(CONTENT.classes[cls].hero);
      const kit = Object.values(g.player.equipment);
      expect(kit.length, cls).toBeGreaterThanOrEqual(3);
      expect(usable(g, g.player.equipment.weapon!), cls).toBe(true);
      for (const it of kit) expect(canWear(it!, CONTENT, cls, 1), `${cls}: ${it!.name}`).toBe(true);
    }
  });

  it('a new hero starts at level 1 in a starting outfit, in their race’s 1-10 zone', () => {
    for (const [race, zone] of [['humain', 'zone:12'], ['troll', 'zone:14']]) {
      const g = heroGame(1, 'Guerrier', race);
      expect([g.player.level, g.player.xp, g.player.zone]).toEqual([1, 0, zone]);
      expect(g.zoneDef()).toMatchObject({ minLevel: 1, maxLevel: 10 });
      for (const it of Object.values(g.player.equipment)) expect(it!.level, it!.name).toBeLessThanOrEqual(3);
    }
  });

  it('the finder only queues for roles the class can play', () => {
    // A mage can't heal (the priest can queue DPS now: Shadow).
    const g = heroGame(3, 'Mage', 'humain', 'zone:40');
    expect(g.dispatch({ type: 'startQueue', roles: ['heal'], random: true, dungeons: [] })).toBe(false);
    expect(JSON.stringify(g.takeEvents())).toContain('Un mage ne peut pas tenir ce rôle');
    expect(g.dispatch({ type: 'startQueue', roles: ['heal', 'dps'], random: true, dungeons: [] })).toBe(true);
    expect(g.queue?.myRole).toBe('dps');
    expect(g.queue?.slots.find((s) => s.who?.me)?.who?.cls).toBe('Mage');
  });

  // The solo styles are tuned so no class levels much faster or slower than the druid.
  describe('every class levels solo at about the druid pace', () => {
    // Over twelve seeds: three alone can be an unlucky run for a style (the hunter's pet comes late; the resource nodes, free steps for a hero with no profession, shift every seed's draws).
    const climb = (cls: ClassId) =>
      Array.from({ length: 12 }, (_, i) => i + 1).reduce((sum, seed) => {
        const g = heroGame(seed, cls);
        g.settings.invitePolicy = 'none';
        const l0 = levels(g);
        simulate(g, 10 * MIN);
        return sum + levels(g) - l0;
      }, 0);
    let druid = 0;
    beforeAll(() => { druid = climb('Druide'); }, 20_000);
    // Human heroes in Elwynn Forest: every class within 1 % of the druid but the warrior, +8.6 %.
    it.each(playableClasses(CONTENT).filter((cls) => cls !== 'Druide'))('%s', (cls) => {
      const k = climb(cls) / druid;
      // (The engine's classes are Classic's own: the hunter and the warlock, whose pets are slow to come, 0.85; the mage and the shaman, 1.2.)
      expect(k, cls).toBeGreaterThan(0.8);
      expect(k, cls).toBeLessThan(1.3);
    }, 20_000);
  });

  it('racial traits: Regeneration rests quicker; no race is tougher, hits harder or richer any more', () => {
    // Same zone for every race, so only the trait differs.
    const firstFight = (race: string, content = CONTENT) => {
      // (A level-18 mage in blues: a bare level-1 one dies in Westfall, with no coins to count.)
      const g = new Game({ seed: 7, content, save: { ...trainedSave(content, { name: 'Testeur', race, cls: 'Mage' }), zone: 'zone:40', level: 18, equipment: dollOf(content, 'Mage', 18, 'blue') } });
      g.settings.invitePolicy = 'none';
      until(g, () => g.zone.phase === 'fight');
      const gold = g.player.gold;
      until(g, () => g.zone.phase === 'die');
      // What the trait did to the mage's unit (damage done, damage taken), and what the blows left of the mage.
      const hero = g.zone.fight!.combat.units.get('hero')!;
      const dur = hero.base.damageDone.all ?? 0;
      const hp = g.group[0].hp;
      // Its coins wait in the loot window: taken when its time is up.
      until(g, () => g.zone.phase !== 'die' && g.zone.phase !== 'loot');
      return { dur, hp, gold: g.player.gold - gold };
    };
    const human = firstFight('humain');
    expect(firstFight('nain').hp).toBe(human.hp);
    // No invented trait is on the hero's unit or in the coins: every race fights as the human does.
    expect(human.dur).toBeCloseTo(0, 6);
    expect(firstFight('tauren').dur).toBeCloseTo(0, 6);
    // A content where the troll's monsters carry the same coins: no race gets more.
    const coined = { ...CONTENT, zones: CONTENT.zones.map((z) => ({ ...z, mobs: z.mobs.map((m) => ({ ...m, gold: [100, 100] as [number, number] })) })) };
    expect(firstFight('troll', coined).gold).toBe(firstFight('humain', coined).gold);

    // A meal's rate (and the natural rest) go faster, not its points: 10 % a second of 30 % to come, 4 % on top.
    const rested = (race: string) => {
      const g = new Game({ seed: 7, content: racialWorld, save: trainedSave(racialWorld, { name: 'Testeur', race, cls: 'Mage' }) });
      Object.assign(g.zone, { phase: 'rest', t: 0, meal: { food: { left: 30, rate: 10 }, drink: { left: 0, rate: 0 } } });
      g.group[0].hp = 40;
      for (let t = 0; t < 1000; t += CONFIG.tickMs) g.step();
      return [g.group[0].hp, g.zone.meal.food.left];
    };
    const R = CONFIG.zone.rest;
    expect(rested('humain')[0]).toBeCloseTo(40 + 10 + R.natural, 6);
    expect(rested('humain')[1]).toBeCloseTo(20, 6);
    const K = 1 + CONFIG.racials.regeneration.restPct / 100;
    expect(rested('troll')[0]).toBeCloseTo(40 + (10 + R.natural) * K, 6);
    expect(rested('troll')[1]).toBeCloseTo(30 - 10 * K, 6);
  });

  it('racial traits: Wisp Spirit runs back faster; the orc clears dungeons as any race does', () => {
    const ghostRun = (race: string) => {
      const g = new Game({ seed: 3, content: racialWorld, save: { ...trainedSave(racialWorld, { name: 'Testeur', race, cls: 'Mage' }), zone: 'zone:40', level: 18, equipment: dollOf(racialWorld, 'Mage', 18, 'blue') } });
      g.settings.invitePolicy = 'none';
      Object.assign(g.zone, { phase: 'dead', t: 0, outing: 4 });
      g.group[0].hp = 0;
      let t = 0;
      for (; t < MIN && g.zone.phase === 'dead'; t += CONFIG.tickMs) g.step();
      return t;
    };
    expect(ghostRun('elfe-de-la-nuit')).toBeCloseTo(ghostRun('humain') / (1 + CONFIG.racials.wispSpirit.ghostSpeedPct / 100), -2);

    // Same seeds, same strangers, same first pack: only the trait differs.
    const firstFight = (race: string) => {
      const g = heroGame(1, 'Mage', race, 'zone:40');
      const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
      g.run = createRun(g, DEADMINES, 777, mates, false);
      g.mode = 'dungeon';
      until(g, () => !!g.run!.fight);
      return g.run!.fight!.combat.units.get('hero')!.base.damageDone.all ?? 0;
    };
    // The orc hits as the human does in a dungeon: the invented trait is gone.
    expect(firstFight('orc') - firstFight('humain')).toBeCloseTo(0, 6);
  });

  it('a heroine: class and race names agree, the rest of the hero is the same', () => {
    const kit = heroKit(CONTENT, 'Chasseur', 'nain', 'f');
    expect([kit.clsName, kit.raceName]).toEqual(['Chasseresse', 'Naine']);
    expect(heroKit(CONTENT, 'Paladin', 'orc', 'f').clsName).toBe('Paladin');
    expect(['tauren', 'troll', 'mort-vivant', 'gnome'].map((r) => heroKit(CONTENT, 'Mage', r, 'f').raceName)).toEqual(['Taurène', 'Trollesse', 'Morte-vivante', 'Gnome']);
    expect(heroKit(CONTENT, 'Chasseur', 'nain').clsName).toBe('Chasseur');
    expect(kit.roles).toEqual(heroKit(CONTENT, 'Chasseur', 'nain', 'm').roles);
    const g = new Game({ content: CONTENT, seed: 4, save: trainedSave(CONTENT, { name: 'Brunhild', race: 'nain', gender: 'f', cls: 'Prêtre' }) });
    expect([g.player.gender, g.hero.clsName]).toEqual(['f', 'Prêtresse']);
  });

  it('the shaman: a Horde healer or damage dealer who heals themself alone, and drinks', () => {
    const kit = heroKit(CONTENT, 'Chaman', 'tauren', 'f');
    expect([kit.roles, kit.style, kit.clsName, kit.raceName]).toEqual([['heal', 'dps'], 'dps', 'Chamane', 'Taurène']);
    expect(racesFor(CONTENT, 'Chaman').map((r) => r.id)).toEqual(['orc', 'tauren', 'troll']);
    expect(racesFor(CONTENT, 'Paladin').map((r) => r.id)).toEqual(['humain', 'nain']);
    const g = heroGame(1, 'Chaman', 'troll');
    expect([g.player.zone, roadCells(g)]).toEqual(['zone:14', ['hearth', 'food', 'drink', 'potion', 'mana']]);
    for (const it of Object.values(g.player.equipment)) expect(usable(g, it!), it!.name).toBe(true);
  });

  it('the hero keeps their name: no stranger gets it', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: trainedSave(CONTENT, { name: 'Lumifoi', race: 'humain', cls: 'Mage' }) });
    for (let i = 0; i < 40; i++) expect(newMember(g, g.rng.queue, 'heal').name).not.toBe('Lumifoi');
  });

  it('a hero save replays like any other', () => {
    const init = { seed: 11, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'troll', cls: 'Guerrier' }), level: 18, zone: 'zone:17', equipment: dollOf(CONTENT, 'Guerrier', 18, 'green', 'tank') } };
    const live = simulate(new Game(init), RUN, { queue: { roles: ['tank'], random: true, dungeons: [] }, acceptInvites: true });
    expect(live.player.runs).toBeGreaterThan(0);
    expect(fingerprint(replay(init, live.journal, live.tick))).toBe(fingerprint(live));
  });
});
