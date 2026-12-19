import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, cloneFlat as cloneContent } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import type { Content, QuestDef } from '../../src/content/types.ts';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';

import { collectionGold, collectionOf, rareKilled, rareLeft, rareUp, respawnMs, setRareDown, zoneRares } from '../../src/sim/rares.ts';
import { questMoney } from '../../src/sim/scale.ts';
import { durationText, money, thousands } from '../../src/sim/text.ts';
import { eligibleMobs, planQuest, questTargets, rareMobs, rollTrack } from '../../src/sim/zone.ts';
import { holdTask, taskOf } from './helpers/quests.ts';


/*
 * The rares and their collections (sim/rares.ts): a rare killed is away for its respawn, then back; a rare step finds
 * its rare up or is an ordinary fight; the sure blue at the level cap; a zone's collection and its reward, once.
 * In Durotar (1-10), whose six rares are 9 to 13: Dishu (13, back 6 h 30 after its death) is the one followed here.
 */

const MIN = 60_000;
const ZONE = 'zone:14';
const RARE = 'npc:5865@14';
const ORGRIMMAR = 'faction:76';
/** A rare quest: kill the rare (the zone's Dishu), as the dump asks it of a quest. */
const HUNT: QuestDef = { name: 'La traque', goals: [{ kind: 'kill', target: RARE, count: 1 }] };

/** An orc warrior in Durotar at Dishu's level (13), in a doll of blues (the engine's fights are the monsters' own: a bare one dies to the rare). */
const durotar = (seed: number, over: Record<string, unknown> = {}, content: Content = CONTENT) => {
  const g = new Game({ seed, content, save: { ...trainedSave(content, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone: ZONE, level: 13, equipment: dollOf(content, 'Guerrier', 13, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  // (The boot's « Tes sorts… » line is not what these tests read.)
  g.takeEvents();
  return g;
};
const rareOf = (g: Game) => g.zoneDef().mobs.find((m) => m.id === RARE)!;
/** Durotar's other rares away for a long while: Dishu is the only one to meet. */
const alone = (g: Game) => {
  for (const m of zoneRares(g.zoneDef())) if (m.id !== RARE) setRareDown(g.player, m.id, 100 * 60 * MIN);
  return g;
};
/** Every step an ordinary fight, no quest in hand. */
const plain = (g: Game) => {
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.zone.task = null;
};
/** The track's step `at` holds the zone's rare, and the group is there. */
const rareStep = (g: Game, at = 12) => {
  plain(g);
  g.zone.track[at] = { kind: 'rare', mob: rareOf(g) };
  g.zone.outing = at;
};
/** A Durotar where Dishu is met in nearly every ordinary fight while it is up. */
const common = () => {
  const content = cloneContent();
  content.zones.find((z) => z.id === ZONE)!.mobs.find((m) => m.id === RARE)!.weight = 1e6;
  return content;
};

function runUntil(g: Game, done: () => boolean, max = 5 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('up or down', () => {
  it('a rare killed is away for its respawn: out of the ordinary fights, the rare steps and the rare quests; Game.step brings it back', () => {
    const g = alone(durotar(1, { outingSteps: 30 }));
    const m = rareOf(g);
    const zd = g.zoneDef();
    // Its own timer, from the dump's spawns: 6 h 30.
    expect(m.respawn).toBe(23_400);
    expect(respawnMs(m)).toBe(23_400_000);
    // Every rare of the world has its own timer.
    for (const z of CONTENT.zones) for (const r of zoneRares(z)) expect(respawnMs(r), r.id).toBe(r.respawn! * 1000);
    expect(eligibleMobs(zd, 13, false, g.player)).toContain(m);
    expect(rareMobs(zd, 13, g.player)).toEqual([m]);
    rareKilled(g, m);
    expect(chat(g)[0]).toBe(`${m.name} ne reviendra pas avant ≈ ${durationText(respawnMs(m))}.`);
    expect(durationText(respawnMs(m))).toBe('6 h 30');
    expect(rareUp(g.player, m)).toBe(false);
    expect(eligibleMobs(zd, 13, false, g.player)).not.toContain(m);
    // Without the hero, the zone's list as it is.
    expect(eligibleMobs(zd, 13, false)).toContain(m);
    expect(rareMobs(zd, 13, g.player)).toEqual([]);
    // No rare step on a long outing, and its quest has nobody to hunt.
    for (let i = 0; i < 20; i++) expect(rollTrack(g).some((n) => n.kind === 'rare')).toBe(false);
    expect(questTargets(g, taskOf(planQuest(g, HUNT)))).toEqual([]);
    // The time left runs down with game time, and the save keeps it: a reload changes nothing.
    for (let i = 0; i < 100; i++) g.step();
    expect(rareLeft(g.player, m)).toBe(respawnMs(m) - 100 * CONFIG.tickMs);
    const back = new Game({ content: CONTENT, seed: 2, save: toSave(g.player) });
    expect(rareLeft(back.player, m)).toBe(rareLeft(g.player, m));
    setRareDown(back.player, RARE, 3 * CONFIG.tickMs);
    back.step();
    back.step();
    expect(rareUp(back.player, m)).toBe(false);
    back.step();
    expect(rareUp(back.player, m)).toBe(true);
    expect(rareLeft(back.player, m)).toBe(0);
    expect(questTargets(back, taskOf(planQuest(back, HUNT))).map((m) => m.id)).toEqual([RARE]);
  });

  it('a rare killed is down exactly its respawn of game time, keeps its ms left through the save, and is up on the tick it is due', () => {
    const g = durotar(4);
    const m = rareOf(g);
    rareKilled(g, m);
    expect(rareLeft(g.player, m)).toBe(respawnMs(m));
    g.step(respawnMs(m) - 2 * CONFIG.tickMs);
    expect(rareLeft(g.player, m)).toBe(2 * CONFIG.tickMs);
    const back = new Game({ content: CONTENT, seed: 4, save: toSave(g.player) });
    expect(rareLeft(back.player, m)).toBe(2 * CONFIG.tickMs);
    for (const x of [g, back]) {
      x.step();
      expect(rareUp(x.player, m)).toBe(false);
      x.step();
      expect(rareUp(x.player, m)).toBe(true);
      expect(rareLeft(x.player, m)).toBe(0);
    }
  });

  it('an ordinary fight may draw a rare while it is up: it counts, and is not met again until it is back', () => {
    const g = durotar(3, {}, common());
    plain(g);
    runUntil(g, () => g.zone.phase === 'fight');
    expect(g.zone.fight).toMatchObject({ rareNode: false, obj: null, mob: { id: RARE }, mobs: 1 });
    runUntil(g, () => (g.player.rares[RARE] ?? 0) > 0);
    expect(rareLeft(g.player, rareOf(g))).toBe(respawnMs(rareOf(g)));
    const lines = chat(g);
    expect(lines).toContain(`${rareOf(g).name} ne reviendra pas avant ≈ 6 h 30.`);
    expect(lines).toContain('Collection de Durotar : 1/6 rares.');
    for (let k = 0; k < 8; k++) {
      const f0 = g.zone.fight;
      runUntil(g, () => g.zone.fight !== f0 && g.zone.phase === 'fight');
      expect(g.zone.fight!.mob!.id).not.toBe(RARE);
    }
    // Back after its respawn: the next fight is it again.
    setRareDown(g.player, RARE, CONFIG.tickMs);
    const f0 = g.zone.fight;
    runUntil(g, () => g.zone.fight !== f0 && g.zone.phase === 'fight');
    expect(g.zone.fight!.mob!.id).toBe(RARE);
  });

  it('a rare step meets its rare when it is up (and it counts), else it is an ordinary fight', () => {
    const g = durotar(2, { outingSteps: 30 });
    rareStep(g);
    runUntil(g, () => g.zone.outing === 13);
    expect(g.player.rares[RARE]).toBe(1);
    expect(collectionOf(g)).toEqual({ total: 6, got: 1, done: false });
    const h = durotar(2, { outingSteps: 30 });
    rareStep(h);
    setRareDown(h.player, RARE, 60 * MIN);
    runUntil(h, () => h.zone.phase === 'fight');
    expect(h.zone.fight!.rareNode).toBe(false);
    expect(h.zone.fight!.mob!.id).not.toBe(RARE);
    runUntil(h, () => h.zone.outing === 13);
    expect(h.player.rares[RARE]).toBeUndefined();
  });

  it('a rare quest’s target counts; its rare away (killed since the quest was planned), the quest is given up after its turns, never fought elsewhere', () => {
    const g = alone(durotar(5));
    const objective = (plan: ReturnType<typeof planQuest>) => {
      plain(g);
      g.zone.track[1] = { kind: 'objective', plan };
      g.zone.outing = 1;
      g.zone.log = [];
      holdTask(g, taskOf(plan));
    };
    const plan = planQuest(g, HUNT);
    expect(questTargets(g, taskOf(plan)).map((m) => m.id)).toEqual([RARE]);
    objective(plan);
    runUntil(g, () => g.zone.outing === 2);
    expect(g.player.rares[RARE]).toBe(1);
    // Planned while it was up, its objective comes once it is away: nothing to pull, a turn waited, then the quest is given up.
    delete g.player.rareBack[RARE];
    const later = planQuest(g, HUNT);
    setRareDown(g.player, RARE, 60 * MIN);
    objective(later);
    const given = g.player.stats.questsGivenUp ?? 0;
    const fought = g.zone.fight;
    runUntil(g, () => g.zone.task === null);
    expect(g.player.stats.questsGivenUp).toBe(given + 1);
    expect(g.zone.track[1].failed).toBe(true);
    expect(g.zone.fight).toBe(fought);
  });

  it('at the level cap the rare steps reach every rare of the zone, gray ones too (its collection is all of them)', () => {
    const g = durotar(1, { level: 60 });
    const zd = g.zoneDef();
    expect(zoneRares(zd)).toHaveLength(6);
    expect(rareMobs(zd, 60, g.player).map((m) => m.id)).toEqual(zoneRares(zd).map((m) => m.id));
    expect(rareMobs(zd, 30, g.player)).toEqual([]);
  });
});

describe('collections', () => {
  it('every rare a zone lists; complete once, with a purse and its faction’s gift', () => {
    const g = durotar(4);
    const all = zoneRares(g.zoneDef());
    expect(collectionOf(g)).toEqual({ total: 6, got: 0, done: false });
    const gold = g.player.gold;
    const rep = g.player.reputations[ORGRIMMAR] ?? 0;
    const [a, ...rest] = all;
    rareKilled(g, a);
    expect(collectionOf(g)).toEqual({ total: 6, got: 1, done: false });
    expect(chat(g)).toContain('Collection de Durotar : 1/6 rares.');
    expect(g.player.gold).toBe(gold);
    // Killed again: nothing new.
    rareKilled(g, a);
    expect(chat(g).some((l) => l.startsWith('Collection'))).toBe(false);
    expect(g.player.rares[a.id]).toBe(2);
    for (const m of rest.slice(0, -1)) rareKilled(g, m);
    expect(collectionOf(g)).toEqual({ total: 6, got: 5, done: false });
    expect(g.player.gold).toBe(gold);
    chat(g);
    rareKilled(g, rest[rest.length - 1]);
    const purse = collectionGold(g.zoneDef());
    expect(purse).toBe(Math.round(CONFIG.rare.collection.gold * questMoney(10)));
    expect(g.player.gold).toBe(gold + purse);
    expect(g.player.reputations[ORGRIMMAR]).toBe(rep + CONFIG.rare.collection.rep);
    expect(chat(g)).toContain(`Collection complète : tu as abattu tous les rares de Durotar ! ${money(purse)} et +${thousands(CONFIG.rare.collection.rep)} réputation auprès d’Orgrimmar.`);
    expect(g.player.collections).toEqual([ZONE]);
    // Once: the next kills give nothing more.
    rareKilled(g, a);
    expect(g.player.gold).toBe(gold + purse);
    expect(g.player.collections).toEqual([ZONE]);
  });

  it('a zone without rares has no collection, and a rare killed there completes nothing', () => {
    // Deadwind Pass (55-60): no rare (and no elite).
    const g = durotar(1, { zone: 'zone:41', level: 58 });
    expect(zoneRares(g.zoneDef())).toEqual([]);
    expect(collectionOf(g)).toEqual({ total: 0, got: 0, done: false });
    const gold = g.player.gold;
    rareKilled(g, CONTENT.zones.find((z) => z.id === ZONE)!.mobs.find((m) => m.id === RARE)!);
    expect(chat(g).some((l) => l.startsWith('Collection'))).toBe(false);
    expect(g.player).toMatchObject({ rares: { [RARE]: 1 }, collections: [] });
    expect(g.player.gold).toBe(gold);
  });

  it('a session that kills a rare replays exactly', () => {
    const content = common();
    const init = { seed: 7, content, save: { ...trainedSave(content, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), level: 13, equipment: dollOf(content, 'Guerrier', 13, 'blue'), outingSteps: 15 } };
    const live = new Game(init);
    live.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    simulate(live, 3 * MIN);
    live.dispatch({ type: 'setOutingSteps', steps: 20 });
    simulate(live, 3 * MIN);
    expect(live.player.rares[RARE]).toBeGreaterThan(0);
    expect(rareLeft(live.player, rareOf(live))).toBeGreaterThan(0);
    const again = replay(init, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});
