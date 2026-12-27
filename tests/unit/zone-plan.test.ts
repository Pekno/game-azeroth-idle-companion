import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, trainedSave } from './helpers/content.ts';
import { holdTask, taskOf } from './helpers/quests.ts';
import { autoTravelTo } from '../../src/sim/zone/travel.ts';
import { zoneById } from '../../src/content/index.ts';
import type { QuestDef, ZoneDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { territory } from '../../src/sim/pvp.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { travelTo, tripTo, bestWork, planWork, questWorkMs, offersAt } from '../../src/sim/zone.ts';
import { searchStats } from '../../src/sim/zone/path.ts';
import { enderZones } from '../../src/sim/zone/where.ts';
import { fightable, geared, noteOutingDeath, workable } from '../../src/sim/zone/danger.ts';
import { basePace, inTown, tripFights } from '../../src/sim/zone/plan.ts';
import { planQuest } from '../../src/sim/zone/quests.ts';
import type { ZoneTask } from '../../src/sim/zone/types.ts';
import { suggestZone } from '../../src/sim/zone/track.ts';

/*
 * Step 3 of #339: one function decides where the hero's work is (`plan.ts`): worth (XP) over cost (the trip and the work's own time), the zone he stands in costs no trip, and
 * when nothing anywhere is worth a quest the level's own zone.
 */

const P = CONFIG.zone.plan;
const hero = (seed: number, race: string, level = 1, cls = 'Voleur'): Game => {
  const g = new Game({ seed, content: CONTENT, save: trainedSave(CONTENT, { name: 'Testeur', race, cls }) });
  g.settings.invitePolicy = 'none';
  g.player.level = level;
  return g;
};

describe('planWork', () => {
  it('always names a zone, for a hero of any level, side and place', () => {
    for (const race of ['humain', 'orc']) {
      for (const level of [1, 8, 15, 25, 35, 45, 55, 60]) {
        const g = hero(level, race, level);
        const plan = planWork(g);
        expect(plan.zone, `${race} ${level}`).toBeTruthy();
        expect(CONTENT.zones.some((z) => z.id === plan.zone.id)).toBe(true);
        expect(bestWork(g).id).toBe(plan.zone.id);
      }
    }
  });

  it('a new hero stays in the zone he starts in: its offers are the work, and standing there costs no trip', () => {
    const g = hero(1, 'humain');
    const plan = planWork(g);
    expect(plan.why).toBe('stay');
    expect(plan.zone.id).toBe(g.player.zone);
    expect(plan.here!.tripMs).toBe(0);
    expect(plan.here!.offers).toBeGreaterThan(0);
  });

  it('ranks the zones by worth over cost, and prices a trip only for a zone he is not in', () => {
    const g = hero(2, 'humain', 20);
    const plan = planWork(g);
    for (let i = 1; i < plan.ranked.length; i++) expect(plan.ranked[i - 1].score).toBeGreaterThanOrEqual(plan.ranked[i].score);
    for (const c of plan.ranked) {
      if (c.zone.id === g.player.zone) expect(c.tripMs).toBe(0);
      else expect(c.tripMs).toBeGreaterThan(0);
      expect(c.gain).toBeGreaterThanOrEqual(0);
      // (A zone with no work is a candidate only as the one he stands in or the level's own, where he grinds.)
      if (c.worth === 0) expect([g.player.zone, suggestZone(g).id]).toContain(c.zone.id);
    }
  });

  it('only the zones he can fight in are places of work (the one test of suggestZone), none of the other side', () => {
    const g = hero(3, 'humain', 12);
    const plan = planWork(g);
    for (const c of plan.ranked) expect(fightable(g, c.zone)).toBe(true);
    expect(plan.ranked.some((c) => c.zone.minLevel > 12)).toBe(false);
  });

  it('leaves a zone he has outgrown for where the work is, and is never without a decision', () => {
    const g = hero(4, 'humain', 40);
    const plan = planWork(g);
    expect(plan.zone.id).not.toBe(g.player.zone);
    expect(['leave', 'go', 'none']).toContain(plan.why);
    if (plan.why === 'none') expect(plan.zone.id).toBe(suggestZone(g).id);
  });

  it('a decision changes nothing in the game', () => {
    const g = hero(5, 'orc', 14);
    const before = JSON.stringify([g.player.zone, g.zone.log.length, g.time]);
    planWork(g);
    planWork(g);
    expect(JSON.stringify([g.player.zone, g.zone.log.length, g.time])).toBe(before);
  });

  it('with « Voyager automatiquement vers la meilleure zone » off, he never changes zone by himself', () => {
    const g = hero(6, 'humain', 1);
    g.settings.autoTravel = false;
    const start = g.player.zone;
    g.player.level = 30;
    g.advance(40 * 60_000);
    expect(g.player.zone).toBe(start);
  });
});

describe('where a quest stands', () => {
  it('an offer is made where its giver stands: every zone the planner lists it in has its giver there', () => {
    const g = hero(7, 'humain', 10);
    for (const z of CONTENT.zones.filter((x) => x.minLevel <= 14)) {
      for (const q of offersAt(g, z)) expect(q).toBeTruthy();
    }
  });

  it('a quest\'s ender with no place is the town of its listed zone', () => {
    const g = hero(8, 'humain', 10);
    const zone = CONTENT.zones.find((z) => z.quests.some((q) => !q.at?.ender?.length && !q.at?.giver?.length && (!q.side || q.side === 'alliance')));
    const def = zone?.quests.find((q) => !q.at?.ender?.length && !q.at?.giver?.length && (!q.side || q.side === 'alliance'));
    if (!zone || !def) return;
    expect(enderZones(g, def, zone.id)).toEqual([zone.id]);
  });
});

describe('the work estimate', () => {
  it('a quest takes at least its own frames, and a kill line adds the kills at the estimated rate', () => {
    const g = hero(9, 'humain', 10);
    const kill = CONTENT.zones.flatMap((z) => z.quests).find((q) => q.goals?.some((x) => x.kind === 'kill'));
    expect(kill).toBeTruthy();
    expect(questWorkMs(g, kill!)).toBeGreaterThanOrEqual(P.questMs + P.killMs);
  });
});

/** A game whose world holds the quests of the zones in `keep` only (the planner's other offers are gone: what a test counts is what it puts in the log). */
function bareGame(seed: number, keep: string[]): Game {
  const content = cloneContent();
  for (const z of content.zones) if (!keep.includes(z.id)) z.quests = [];
  const g = new Game({ seed, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Voleur' }) });
  g.settings.invitePolicy = 'none';
  g.player.level = 12;
  return g;
}
const territoryOk =(g: Game, z: ZoneDef): boolean => territory(g, z) !== 'enemy';
const side = (g: Game): 'alliance' | 'horde' => (g.player.race === 'orc' ? 'horde' : 'alliance');

/** A done quest of the log: a quest listed in `listed` with its progress met. */
function doneTask(g: Game, def: QuestDef, listed: ZoneDef): ZoneTask {
  const t = taskOf(planQuest(g, def, listed), [], { zone: listed.id, done: true });
  g.zone.log.push(t);
  return t;
}

/** The quests of a zone for a side whose ender stands in the zone itself (a hand-in the planner counts there). */
const handIns = (g: Game, z: ZoneDef): QuestDef[] =>
  z.quests.filter((q) => (!q.side || q.side === side(g)) && enderZones(g, q, z.id).includes(z.id)).slice(0, 4);

describe('the decisions', () => {
  it('stays while work is left here: a quest held in the zone keeps him there, whatever pays more elsewhere by a little', () => {
    const g = hero(11, 'humain', 3);
    const zd = g.zoneDef();
    const def = zd.quests.find((q) => (!q.side || q.side === 'alliance') && q.goals?.length && !q.prev?.length)!;
    holdTask(g, taskOf(planQuest(g, def, zd), [], { zone: zd.id, ready: false }));
    const plan = planWork(g);
    expect(plan.why).toBe('stay');
    expect(plan.here!.held).toBe(1);
  });

  it('leaves when nothing is left here: a zone with no offer and no held quest is not a place of work', () => {
    const content = cloneContent();
    const g = new Game({ seed: 12, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Voleur' }) });
    const here = g.zoneDef();
    // Everything he could take here is done.
    g.player.questsDone = here.quests.map((q) => questEntry(q));
    const plan = planWork(g);
    // Nothing here is work (he grinds here at the base pace, or goes where the work pays more over the horizon).
    expect(plan.here?.worth ?? 0).toBe(0);
    expect(plan.here?.hands ?? 0).toBe(0);
  });

  it('a delivery batch beats a lone offer: three hand-ins standing in one zone are the best place of work, the trip priced', () => {
    const g0 = hero(13, 'humain', 12);
    const target = CONTENT.zones.find((z) => z.id !== g0.player.zone && z.minLevel >= 8 && z.minLevel <= 12 && handIns(g0, z).length >= 3 && territoryOk(g0, z))!;
    const defs = handIns(g0, target).slice(0, 3);
    const lone = CONTENT.zones.find((z) => z.id !== target.id && z.id !== g0.player.zone && z.minLevel <= 4 && territoryOk(g0, z) && z.quests.some((q) => !q.side || q.side === 'alliance'))!;
    const g = bareGame(21, [lone.id]);
    for (const def of defs) doneTask(g, def, target);
    const plan = planWork(g);
    const c = plan.ranked.find((x) => x.zone.id === target.id)!;
    expect(c.hands).toBe(3);
    expect(c.tripMs).toBeGreaterThan(0);
    expect(plan.ranked[0].zone.id).toBe(target.id);
  });

  it('two zones each with a good deal of work are each visited once: the work of the first done, the other is what is left', () => {
    const g0 = hero(14, 'humain', 12);
    const zones = CONTENT.zones.filter((z) => z.id !== g0.player.zone && z.minLevel >= 8 && z.minLevel <= 12 && handIns(g0, z).length >= 4 && territoryOk(g0, z)).slice(0, 2);
    expect(zones.length).toBe(2);
    const g = bareGame(22, []);
    const tasks = zones.map((z) => handIns(g0, z).slice(0, 4).map((d) => doneTask(g, d, z)));
    // (The zones stand empty here: #499 prices a trip's fights and refuses a way through a skull, which this test, about the work, leaves out.)
    for (const z of g.content.zones) z.spawns = undefined;
    // (Every candidate priced: the lazy pricing leaves the ones that cannot win out of the ranking, #541.)
    const first = planWork(g, { exhaustive: true });
    expect(zones.map((z) => z.id).sort()).toEqual(first.ranked.filter((c) => c.hands === 4).map((c) => c.zone.id).sort());
    // He goes to the first and hands in what stands there: it is no work any more, the other stays.
    g.player.zone = first.zone.id;
    const done = tasks[zones.findIndex((z) => z.id === first.zone.id)];
    g.zone.log = g.zone.log.filter((t) => !done.includes(t));
    const second = planWork(g);
    expect(second.zone.id).toBe(zones.find((z) => z.id !== first.zone.id)!.id);
    g.player.zone = second.zone.id;
    g.zone.log = [];
    expect(planWork(g).why).toBe('none');
  });
  it('with no work anywhere the level\'s own zone is the answer, never an empty decision', () => {
    const content = cloneContent();
    for (const z of content.zones) z.quests = [];
    const g = new Game({ seed: 15, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Voleur' }) });
    g.player.level = 22;
    const plan = planWork(g);
    expect(plan.why).toBe('none');
    expect(plan.zone.id).toBe(suggestZone(g).id);
  });

  it('a full log takes no offer: the hand-ins and the held quests are still work, the offers are not counted', () => {
    const g = hero(16, 'humain', 10);
    const zd = g.zoneDef();
    const defs = zd.quests.filter((q) => (!q.side || q.side === 'alliance') && q.goals?.length).slice(0, 4);
    for (let i = 0; i < CONFIG.zone.quest.logMax; i++) holdTask(g, taskOf(planQuest(g, defs[i % defs.length], zd), [], { zone: zd.id, ready: false }), false);
    const plan = planWork(g);
    for (const c of plan.ranked) expect(c.offers).toBe(0);
  });

  it('a hand-in that stands in a capital\'s street is the host zone\'s: the zone of its nearest master of the side', () => {
    const g = hero(17, 'orc', 10);
    const def = CONTENT.zones.flatMap((z) => z.quests.map((q) => ({ q, z }))).find(({ q }) => (!q.side || q.side === 'horde') && q.at?.ender?.some((p) => p.map !== undefined));
    expect(def).toBeTruthy();
    const host = enderZones(g, def!.q, def!.z.id);
    expect(host.length).toBeGreaterThan(0);
    for (const id of host) expect(CONTENT.zones.some((z) => z.id === id)).toBe(true);
    g.player.zone = host[0];
    doneTask(g, def!.q, def!.z);
    expect(planWork(g).ranked.find((c) => c.zone.id === host[0])?.hands ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('a zone he cannot fight in is never chosen, but the hand-in in its Town is a place of work', () => {
    const g = hero(18, 'humain', 8);
    // A quest of the low zones handed in, in the Town of a zone above his level.
    let found: { def: QuestDef; from: ZoneDef; to: ZoneDef } | null = null;
    for (const z of CONTENT.zones.filter((x) => x.minLevel <= 8)) {
      for (const q of z.quests) {
        if (found || (q.side && q.side !== 'alliance')) continue;
        const to = enderZones(g, q, z.id).map((id) => CONTENT.zones.find((x) => x.id === id)!).find((e) => e.minLevel > 8 && territoryOk(g, e));
        if (!to) continue;
        const task = taskOf(planQuest(g, q, z), [], { zone: z.id, done: true });
        if (inTown(g, to, task)) found = { def: q, from: z, to };
      }
    }
    expect(found).toBeTruthy();
    if (!found) return;
    expect(fightable(g, found.to)).toBe(false);
    doneTask(g, found.def, found.from);
    const plan = planWork(g, { exhaustive: true });
    const c = plan.ranked.find((x) => x.zone.id === found!.to.id);
    expect(c?.hands).toBe(1);
    expect(c?.held).toBe(0);
    expect(c?.offers).toBe(0);
    for (const x of plan.ranked) if (x.zone.id !== found.to.id) expect(fightable(g, x.zone)).toBe(true);
  });

  it('offers a zone he cannot work are not taken: a quest listed above his reach is no work for him now', () => {
    const g = hero(19, 'humain', 8);
    const high = CONTENT.zones.find((z) => z.minLevel > 12 && z.quests.some((q) => !q.side || q.side === 'alliance'))!;
    const def = high.quests.find((q) => !q.side || q.side === 'alliance')!;
    expect(workable(g, def, g.zoneDef())).toBe(false);
    expect(workable(g, g.zoneDef().quests[0], g.zoneDef())).toBe(true);
  });
});

describe('a hero who has died out of every zone of his level', () => {
  it('is given the zone he lost first back at the decision (step 5b: a level-17 seed stood 45 hours in a grey zone)', () => {
    const g = hero(21, 'humain', 17);
    const band = CONTENT.zones.filter((z) => territory(g, z) !== 'enemy' && z.minLevel <= 17 && z.maxLevel >= 17);
    expect(band.length).toBeGreaterThan(2);
    for (const z of band) {
      g.player.zone = z.id;
      for (let i = 0; i < CONFIG.zone.death.outingMax; i++) noteOutingDeath(g);
    }
    expect(band.every((z) => !fightable(g, z))).toBe(true);
    // (He stands in the first of the band: the ways from the last one cross skulls, which the planner refuses, #499.)
    g.player.zone = band[0].id;
    const plan = planWork(g);
    expect(band.filter((z) => fightable(g, z)).length).toBe(1);
    expect(plan.ranked.some((c) => band.some((z) => z.id === c.zone.id) && c.gain > 0)).toBe(true);
  });
});

describe('the deaths of an outing', () => {
  it('after the third the hero goes home and the zone is lost to the planner until he has gained two levels', () => {
    const g = hero(20, 'humain', 12);
    const zd = g.zoneDef();
    expect(fightable(g, zd)).toBe(true);
    noteOutingDeath(g);
    noteOutingDeath(g);
    expect(g.zone.hearth).toBe(false);
    expect(fightable(g, zd)).toBe(true);
    noteOutingDeath(g);
    expect(g.zone.hearth).toBe(true);
    expect(fightable(g, zd)).toBe(false);
    // He leaves it (no grind where he dies), and none of its work counts.
    expect(planWork(g).zone.id).not.toBe(zd.id);
    expect(planWork(g).ranked.find((c) => c.zone.id === zd.id)?.gain ?? 0).toBe(0);
    g.player.level += CONFIG.zone.quest.backLevels;
    expect(fightable(g, zd)).toBe(true);
  });
});
describe('a hero who earns nothing where he stands', () => {
  it('is never left in a zone that pays him nothing while another he can fight in does: the planner sends him to the best grind (step 5c)', () => {
    const g = hero(30, 'humain', 29);
    const start = g.player.zone;
    // The zones of his band are lost to him (three wipes each), so that `suggestZone`'s zone is not one he can fight in: only the zones below his band are left, which pay him the gray factor.
    const band = CONTENT.zones.filter((z) => z.minLevel <= 29 && 29 <= z.maxLevel && territory(g, z) !== 'enemy');
    for (const z of band) {
      g.player.zone = z.id;
      noteOutingDeath(g);
      noteOutingDeath(g);
      noteOutingDeath(g);
    }
    g.player.zone = start;
    g.zone.log = [];
    const plan = planWork(g);
    const earns = (id: string): number => plan.ranked.find((c) => c.zone.id === id)?.gain ?? 0;
    // Whatever he stands in, the answer earns at least what staying earns, and when he earns nothing here, the answer is a zone that earns something if one is left to him.
    expect(earns(plan.zone.id)).toBeGreaterThanOrEqual(earns(g.zoneDef().id));
    const anyEarns = CONTENT.zones.some((z) => fightable(g, z) && territory(g, z) !== 'enemy' && basePace(g, z) > 0);
    if (anyEarns && earns(g.zoneDef().id) === 0) expect(basePace(g, plan.zone)).toBeGreaterThan(0);
  });

  it('when the zone his gear suits is the other side\'s, the zones of his level he can fight in are the grind\'s candidates (#567: a level-22 seed stood 48 hours in a grey Teldrassil)', () => {
    // (Quests in The Barrens, the zone `suggestZone` names, and in Stonetalon, so that the pardon of a lost zone, #339, does not come; none elsewhere.)
    const content = cloneContent();
    for (const z of content.zones) if (z.id !== 'zone:17' && z.id !== 'zone:406') z.quests = [];
    const g = new Game({ seed: 31, content, save: trainedSave(content, { name: 'Testeur', race: 'elfe-de-la-nuit', cls: 'Voleur' }) });
    g.settings.invitePolicy = 'none';
    g.player.level = 22;
    const home = g.player.zone;
    // His side's zones of the band that his gear reaches are lost to him: what `suggestZone` names is then the other side's, The Barrens.
    for (const z of content.zones.filter((x) => x.minLevel <= 22 && 22 <= x.maxLevel && territory(g, x) !== 'enemy' && geared(g, x))) {
      g.player.zone = z.id;
      for (let i = 0; i < CONFIG.zone.death.outingMax; i++) noteOutingDeath(g);
    }
    g.player.zone = home;
    g.zone.log = [];
    expect(territory(g, suggestZone(g))).toBe('enemy');
    // (Every candidate priced, #541: the rule is which zones are candidates.)
    const plan = planWork(g, { exhaustive: true });
    const grinds = plan.ranked.filter((c) => c.zone.id !== home && c.worth === 0);
    expect(grinds.length).toBeGreaterThan(0);
    for (const c of grinds) {
      expect(fightable(g, c.zone)).toBe(true);
      expect(territory(g, c.zone)).not.toBe('enemy');
      expect(c.zone.minLevel <= 22 && 22 <= c.zone.maxLevel).toBe(true);
    }
  });
});

describe('a zone with no work left (#631)', () => {
  /** An orc of 40 in The Hinterlands with nothing to do there, the Swamp of Sorrows' quests left when `work` is on. */
  const stood = (work: boolean): Game => {
    const content = cloneContent();
    for (const z of content.zones) if (!work || z.id !== 'zone:8') z.quests = [];
    const g = new Game({ seed: 5, content, save: trainedSave(content, { name: 'Testeur', race: 'orc', cls: 'Voleur' }) });
    g.settings.invitePolicy = 'none';
    g.player.level = 40;
    g.player.zone = 'zone:47';
    g.zone.log = [];
    return g;
  };

  it('is left for the work he can reach, though the grind here is worth as much over the horizon', () => {
    for (const exhaustive of [false, true]) {
      const plan = planWork(stood(true), { exhaustive });
      const there = plan.ranked.find((c) => c.zone.id === 'zone:8')!;
      expect(plan.here!.worth).toBe(0);
      // (The trap: by the gains alone he stays.)
      expect(there.gain).toBeLessThanOrEqual(plan.here!.gain * (1 + P.margin));
      expect([plan.zone.id, plan.why]).toEqual(['zone:8', 'leave']);
    }
  });

  it('says there is no quest left, not that the zone is too easy, while its monsters still pay', () => {
    const g = stood(true);
    g.dispatch({ type: 'setAutoTravel', on: true });
    const lines: string[] = [];
    for (let t = 0; t < 30 * 60_000 && !g.zone.travel; t += 20) {
      g.step();
      for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    }
    for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    expect(g.zone.travel?.to).toBe('zone:8');
    expect(lines.some((l) => l.startsWith('Plus de quête pour toi à The Hinterlands'))).toBe(true);
    expect(lines.some((l) => l.includes('trop facile'))).toBe(false);
  });

  it('is where he grinds on when no zone has work', () => {
    const plan = planWork(stood(false));
    expect(plan.why).toBe('none');
    expect(plan.here!.gain).toBeGreaterThan(0);
  });
});

/* Step 11 of #499: the planner prices a trip's fights and refuses a way through a skull; an order of the player's is not refused. */
describe('a trip’s fights in the plan', () => {
  // (Silverpine Forest: since every camp is skirted, #514, a hero's walk out of Durotar meets nothing on the Barrens' way; the way to the forest crosses one pack at level 10, 59 s of fights.)
  const SILVERPINE = 'zone:130';
  const SK = CONFIG.zone.plan as { skullLevels: number };
  const orc = (level = 10): Game => {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Voleur' }), gold: 0 } });
    g.settings.invitePolicy = 'none';
    g.player.level = level;
    return g;
  };

  it('a trip with packs prices more than its bare walk', () => {
    const g = orc();
    const trip = tripTo(g, zoneById(CONTENT, SILVERPINE)!)!;
    const f = tripFights(g, trip);
    expect(f.ms).toBeGreaterThan(0);
    const c = planWork(g).ranked.find((x) => x.zone.id === SILVERPINE);
    if (c) expect(c.tripMs).toBe(trip.ms + f.ms);
  });

  it('refuses a way through a pack skullLevels above the hero for the planner, and not for an order', () => {
    const g = orc();
    const trip = tripTo(g, zoneById(CONTENT, SILVERPINE)!)!;
    const old = SK.skullLevels;
    try {
      // A level-17 human: zones of his band are ranked with their trips' fights priced.
      const l17 = (): Game => hero(21, 'humain', 17);
      const h17 = l17();
      const far = planWork(h17).ranked.filter((c) => c.zone.id !== h17.zoneDef().id && tripFights(h17, tripTo(h17, c.zone)!).ms > 0).map((c) => c.zone.id);
      expect(far.length).toBeGreaterThan(0);
      SK.skullLevels = -99; // (every pack counts as a skull)
      expect(tripFights(g, trip).skull).toBe(true);
      const kept = planWork(l17()).ranked.map((c) => c.zone.id);
      expect(far.filter((id) => kept.includes(id))).toEqual([]);
      expect(autoTravelTo(g)).not.toBe(SILVERPINE);
      expect(travelTo(g, SILVERPINE)).toBe(true);
      expect(g.zone.travel?.to).toBe(SILVERPINE);
      SK.skullLevels = old;
      // (As configured, the planner keeps a zone only when its trip's walks meet no skull.)
      const h = orc();
      for (const c of planWork(h).ranked) {
        const t = c.zone.id === h.zoneDef().id ? null : tripTo(h, c.zone);
        if (t) expect(tripFights(h, t).skull, c.zone.id).toBe(false);
      }
    } finally {
      SK.skullLevels = old;
    }
  });
});

/* #541: the planner prices a trip's real walks and fights only for the candidates that can win; the decision is the one of pricing them all. */
describe('the lazy pricing of the candidates (#541)', () => {
  it('decides as with every candidate priced, for both sides, several levels and places', () => {
    let lazier = 0;
    for (const [race, cls] of [['humain', 'Voleur'], ['orc', 'Guerrier']] as const) {
      for (const level of [1, 12, 25, 45, 60]) {
        for (const seed of [3]) {
          const make = (): Game => hero(seed, race, level, cls);
          const lazy = planWork(make());
          const full = planWork(make(), { exhaustive: true });
          const g = make();
          expect([lazy.zone.id, lazy.why, lazy.here?.gain, lazy.here?.tripMs].join(), `${race} ${level} #${seed}`).toBe([full.zone.id, full.why, full.here?.gain, full.here?.tripMs].join());
          const priced = new Map(full.ranked.map((c) => [c.zone.id, c]));
          for (const c of lazy.ranked) {
            const e = priced.get(c.zone.id)!;
            expect([c.gain, c.tripMs, c.fare], `${race} ${level} ${c.zone.id}`).toEqual([e.gain, e.tripMs, e.fare]);
          }
          // The zone he stands in and the first other one (workable's `next`) are the same, and the lazy list is the exhaustive one with candidates left out, in its order.
          const firstOther = (p: ReturnType<typeof planWork>): string | undefined => p.ranked.find((c) => c.zone.id !== g.zoneDef().id)?.zone.id;
          expect(firstOther(lazy), `${race} ${level} next`).toBe(firstOther(full));
          expect(lazy.ranked.map((c) => c.zone.id)).toEqual(full.ranked.filter((c) => priced.has(c.zone.id) && lazy.ranked.some((x) => x.zone.id === c.zone.id)).map((c) => c.zone.id));
          if (lazy.ranked.length < full.ranked.length) lazier++;
        }
      }
    }
    // (Most of the plans leave candidates unpriced: the pricing is lazy, not just the same.)
    expect(lazier).toBeGreaterThan(3);
  }, 60_000);

  it('the optimistic trip is never longer than the real one, for every zone, as the lazy pricing needs', () => {
    for (const level of [30, 60]) {
      const g = hero(4, 'orc', level, 'Guerrier');
      for (const z of CONTENT.zones) {
        if (z.id === g.zoneDef().id) continue;
        const b = tripTo(g, z, true);
        const e = tripTo(g, z);
        expect(!!b, `${level} ${z.id}`).toBe(!!e);
        if (b && e) expect(b.ms - b.legs.length - 1, `${level} ${z.id}`).toBeLessThanOrEqual(e.ms);
      }
    }
  }, 60_000);

  it('a cold plan runs a bounded number of searches and opens a bounded number of cells (the same on every machine)', () => {
    // Measured at 12 searches and 0.2 M cells at level 10, 8 and 0.5 M at 30, 12 and 0.8 M at 45, 19 and 1.3 M at 60 (59 and 2.4 M the very first time, which lays the docks' boarding points); before the lazy pricing 34 to 46 searches and up to 2.6 M cells.
    for (const level of [10, 30, 45, 60]) {
      const g = hero(3, 'humain', level);
      searchStats.searches = 0;
      searchStats.cells = 0;
      planWork(g);
      expect(searchStats.searches, `level ${level}`).toBeLessThanOrEqual(80);
      expect(searchStats.cells, `level ${level}`).toBeLessThanOrEqual(4_000_000);
    }
  }, 60_000);
});
