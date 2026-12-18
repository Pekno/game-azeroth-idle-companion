import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { takeBlock } from '../../src/sim/quest-items.ts';
import { autopilot, fingerprint, replay, simulate, type PilotOptions } from '../../src/sim/headless.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { outingSave } from '../../src/sim/resume.ts';
import type { Item } from '../../src/sim/types.ts';
import { objectiveText, planQuest, questGold, zoneReset, type OutingNode, type QuestPlan } from '../../src/sim/zone.ts';
import { asKill, onlyQuest } from './helpers/quests.ts';

/*
 * The quest giver's frames (sim zone.ts: the `offer` and `turnin` road events): the giver walks up and their frame
 * waits for « Accepter » or its time; the objective met (its loot window settled first), the reward frame waits for
 * « Terminer la quête » or its time. The commands do nothing elsewhere, replay exactly, and the pilot can answer at once.
 */

const MIN = 60_000;
const E = CONFIG.zone.eventMs;
/** Elwynn Forest's Goldtooth: the Lion-stamped Gloves. */
const GOLDTOOTH = CONTENT.zones.find((z) => z.id === 'zone:12')!.quests.findIndex((q) => q.name === 'Goldtooth');
const GLOVES = 'item:1359';
/** The level-18 veteran, in Westfall. */
const VET = veteranSave(CONTENT);

/** A level-10 night elf druid in Elwynn Forest, whose Defias Bandits carry coins (so a fight always opens a loot window). */
function hero(seed: number): Game {
  const g = new Game({ seed, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'elfe-de-la-nuit', cls: 'Druide' }), zone: 'zone:12', level: 10 } });
  g.settings.invitePolicy = 'none';
  return g;
}

/**
 * Goldtooth on the track (its giver, then its objective: a pack of Defias Bandits, then a second giver, where it is handed in), the group at its
 * first giver, which offers it alone (the zone's other quests are skipped: a giver offers every quest open since the quest log).
 */
function questOn(g: Game): QuestPlan {
  const zd = g.zoneDef();
  const def = asKill(zd.quests[GOLDTOOTH], 'npc:38@12');
  onlyQuest(g, def);
  const plan: QuestPlan = planQuest(g, def);
  const fights = (n: number): OutingNode[] => Array.from({ length: n }, () => ({ kind: 'fight' }));
  Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'quest', plan }, ...fights(7)], outing: 0, task: null, phase: 'wait', t: 0, event: null });
  return plan;
}
// 8 minutes since step 3 of #481: the quest's kill walks to the grid's camp (861 yards for Goldtooth's bandits), a longer walk than the importer's place.

function run(g: Game, done: () => boolean, pilot: PilotOptions | null = null, max = 8 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing}, event ${g.zone.event?.kind})`);
    if (pilot) autopilot(g, pilot);
    g.step();
  }
}

const frame = (g: Game, kind: 'offer' | 'turnin') => g.zone.phase === 'event' && g.zone.event?.kind === kind;
const types = (evs: SimEvent[]) => evs.map((e) => e.type);
const chat = (evs: SimEvent[]): string[] => evs.flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const held = (g: Game): Item[] => [...g.player.bag, ...Object.values(g.player.equipment)].filter((it): it is Item => !!it);

describe('the giver\'s frame', () => {
  it('opens once the giver walked up (questOffer); « Accepter » takes the quest at once', () => {
    const g = hero(1);
    const plan = questOn(g);
    run(g, () => g.zone.phase === 'event');
    expect(g.zone.event?.kind).toBe('quest');
    run(g, () => frame(g, 'offer'));
    expect(types(g.takeEvents())).toContain('questOffer');
    expect([g.zone.task, g.zone.outing, g.zone.event!.dur]).toEqual([null, 0, E.offer]);
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(true);
    expect(g.zone.log[0]?.plan).toBe(plan);
    expect(g.zone.outing).toBe(1);
    expect(g.zone.phase).not.toBe('event');
    expect(chat(g.takeEvents())).toContain(`Nouvelle quête : « ${plan.name} » : ${objectiveText(plan)}.`);
  });

  it('left alone, it takes the quest when its time is up', () => {
    const g = hero(2);
    questOn(g);
    run(g, () => frame(g, 'offer'));
    simulate(g, E.offer - 100);
    expect(frame(g, 'offer')).toBe(true);
    expect(g.zone.task).toBeNull();
    simulate(g, 200);
    expect(g.zone.log).toHaveLength(1);
    expect(g.zone.outing).toBe(1);
  });
});

describe('the reward frame', () => {
  it('opens once the objective is met and its loot window settled (questTurnIn); « Terminer la quête » pays at once', () => {
    const g = hero(3);
    const plan = questOn(g);
    run(g, () => g.zone.task !== null, { quests: 'now' });
    run(g, () => g.zone.phase === 'loot' || frame(g, 'turnin'));
    // The bandits carry coins: their loot window first, the quest not done yet.
    expect(g.zone.phase).toBe('loot');
    expect(g.loot).not.toBeNull();
    expect(g.zone.task).toMatchObject({ done: true });
    expect(types(g.takeEvents())).not.toContain('questTurnIn');
    g.dispatch({ type: 'lootAll' });
    g.step();
    run(g, () => frame(g, 'turnin'));
    expect(frame(g, 'turnin')).toBe(true);
    expect(types(g.takeEvents())).toContain('questTurnIn');
    expect([g.zone.quests, g.zone.outing, g.zone.event!.dur]).toEqual([0, 2, E.turnin]);
    const gold = g.player.gold;
    const xp = g.player.xp;
    const cash = questGold(g, plan);
    expect(g.dispatch({ type: 'completeQuest' })).toBe(true);
    expect(g.zone.quests).toBe(1);
    expect(g.zone.task).toBeNull();
    expect(g.zone.outing).toBe(3);
    expect(g.player.gold).toBe(gold + cash);
    expect(g.player.xp).not.toBe(xp);
    expect(held(g).some((it) => it.id === GLOVES)).toBe(true);
    const lines = chat(g.takeEvents());
    expect(lines.some((l) => l.startsWith(`Quête terminée : ${plan.name}.`))).toBe(true);
    expect(lines).toContain('Récompense : Lion-stamped Gloves.');
  });

  it('left alone, it pays when its time is up', () => {
    const g = hero(4);
    questOn(g);
    run(g, () => frame(g, 'turnin'), { quests: 'now', loot: 'take' });
    simulate(g, E.turnin - 100);
    expect([frame(g, 'turnin'), g.zone.quests]).toEqual([true, 0]);
    simulate(g, 200);
    expect(g.zone.quests).toBe(1);
    expect(g.zone.outing).toBe(3);
  });

  it('comes back after a reload or a dungeon called in the middle of it; the giver walks up again after a reload in theirs', () => {
    const save = (g: Game) => sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), defaultSave(CONTENT), CONTENT);
    const g = hero(5);
    questOn(g);
    run(g, () => frame(g, 'offer'));
    const offered = new Game({ seed: 50, content: CONTENT, save: save(g) });
    offered.settings.invitePolicy = 'none';
    expect([offered.zone.task, offered.zone.outing]).toEqual([null, 0]);
    run(offered, () => offered.zone.phase === 'event');
    expect(offered.zone.event?.kind).toBe('quest');
    run(g, () => frame(g, 'turnin'), { quests: 'now', loot: 'take' });
    // Reloaded: the objective met is kept, its turn-in comes again (not its fight).
    const s = save(g);
    expect(s.outing!.log[0]).toMatchObject({ done: true });
    const back = new Game({ seed: 51, content: CONTENT, save: s });
    back.settings.invitePolicy = 'none';
    expect(back.zone.log[0]).toMatchObject({ done: true });
    run(back, () => frame(back, 'turnin') || back.zone.phase === 'come');
    expect(frame(back, 'turnin')).toBe(true);
    back.dispatch({ type: 'completeQuest' });
    expect(back.zone.quests).toBe(1);
    // Back from a dungeon (zone.ts zoneReset): the same.
    zoneReset(g);
    expect([g.zone.phase, g.zone.event]).toEqual(['wait', null]);
    run(g, () => frame(g, 'turnin') || g.zone.phase === 'come');
    expect(frame(g, 'turnin')).toBe(true);
  });
});

describe('the commands', () => {
  it('do nothing outside their own frame', () => {
    const g = hero(6);
    questOn(g);
    const still = fingerprint(g);
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    expect(g.dispatch({ type: 'completeQuest' })).toBe(false);
    expect(fingerprint(g)).toBe(still);
    run(g, () => frame(g, 'offer'));
    expect(g.dispatch({ type: 'completeQuest' })).toBe(false);
    expect([frame(g, 'offer'), g.zone.task]).toEqual([true, null]);
    g.dispatch({ type: 'acceptQuest' });
    run(g, () => frame(g, 'turnin'), { loot: 'take' });
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    expect([frame(g, 'turnin'), g.zone.quests]).toEqual([true, 0]);
    // In a dungeon, nothing either.
    g.mode = 'dungeon';
    expect(g.dispatch({ type: 'completeQuest' })).toBe(false);
    g.mode = 'zone';
  });

  it('replay exactly with the seed and the journal', () => {
    const live = new Game({ content: CONTENT, seed: 12, save: VET });
    simulate(live, 25 * MIN, { quests: 'now', acceptInvites: true });
    const sent = live.journal.map((j) => j.cmd.type);
    expect(sent).toContain('acceptQuest');
    expect(sent).toContain('completeQuest');
    expect(live.zone.quests).toBeGreaterThan(0);
    const again = replay({ seed: 12, content: CONTENT, save: VET }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('the pilot answers the frames it can take the tick they open (`now`; a refused offer is left to run out), and lets them run their time by default', () => {
    const longest = (pilot: PilotOptions) => {
      const g = new Game({ content: CONTENT, seed: 13, save: VET });
      g.settings.invitePolicy = 'none';
      const most = { offer: 0, turnin: 0 };
      // (40 minutes: the engine's fights run longer than the old formula's, and a quest of another zone is handed in by a trip, #298.)
      for (let t = 0; t < 40 * MIN; t += CONFIG.tickMs) {
        autopilot(g, pilot);
        g.step();
        const k = g.zone.phase === 'event' ? g.zone.event?.kind : undefined;
        // (An offer the bag or the purse can't take is left to run out, as the pilot never destroys an item: not counted.)
        if (k === 'offer' && takeBlock(g, g.zone.event!.plan!.def)) continue;
        if (k === 'offer' || k === 'turnin') most[k] = Math.max(most[k], g.zone.t + CONFIG.tickMs);
      }
      return { most, quests: g.zone.quests };
    };
    const now = longest({ quests: 'now' });
    expect(now.quests).toBeGreaterThan(0);
    expect(now.most.offer).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    expect(now.most.turnin).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    const wait = longest({});
    expect(wait.quests).toBeGreaterThan(0);
    expect(wait.most.offer).toBeGreaterThanOrEqual(E.offer);
    expect(wait.most.turnin).toBeGreaterThanOrEqual(E.turnin);
  });
});
