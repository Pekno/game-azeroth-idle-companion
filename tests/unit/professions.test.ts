import { describe, expect, it } from 'vitest';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, flatGame as game } from './helpers/no-positions.ts';
import { CONTENT as REAL, game as realGame } from './helpers/content.ts';
import { holdTask, killPlan, taskOf } from './helpers/quests.ts';
import { dollOf } from './helpers/gear.ts';
import { PROFESSIONS, type NodeDef, type ProfessionId } from '../../src/content/types.ts';
import { spellById } from '../../src/content/index.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { achIndex, checkAch, isEarned, progress } from '../../src/sim/achievements.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, fingerprint, replay, simulate, type PilotOptions } from '../../src/sim/headless.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { newMember } from '../../src/sim/members.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { castMs, castSpell, gatherNodes, gathererFor, gatherSkillUp, heroShort, learn, learnBlock, mateProfessions, mateSkill, nextRank, profName, rankIndex, rankName, skillUpChance, skinReq, unlearn } from '../../src/sim/professions.ts';
import { Rng } from '../../src/sim/rng.ts';
import { money } from '../../src/sim/text.ts';
import type { Mate } from '../../src/sim/types.ts';
import { extrasFor } from '../../src/sim/zone/stops.ts';
import { nodeShare, type OutingNode } from '../../src/sim/zone.ts';


/*
 * The gathering professions (sim/professions.ts, and zone.ts for the node step and the skinning): the ranks, the skill-ups,
 * the partners' professions, the profession trainer, a node gathered by the hero, a partner or nobody, a corpse skinned.
 */

const MIN = 60_000;
const ELWYNN = 'zone:12';
const ZD = CONTENT.zones.find((z) => z.id === ELWYNN)!;
const node = (id: string): NodeDef => ZD.nodes.find((n) => n.id === id)!;
const COPPER = node('node:1731@12');
const PEACEBLOOM = node('node:1618@12');
const TIN = CONTENT.zones.find((z) => z.id === 'zone:40')!.nodes.find((n) => n.id === 'node:1732@40')!; // Elwynn has no tin since the pools label the nodes (issue #81)
const MINING = { mining: { skill: 1, max: 75 } };

/** A level 10 hero in Elwynn Forest, in a doll of blues (the engine's fights are the monsters' own), no invitation. */
/** A walk of thirty of the old rolled slots, in yards (CONFIG.zone.route.slotYd each): what the extras are drawn over. */
const SLOTS = 30;
const YD = SLOTS * CONFIG.zone.route.slotYd;

const heroAt = (seed: number, over: Record<string, unknown> = {}): Game => {
  const g = game(seed, { zone: ELWYNN, level: 10, equipment: dollOf(CONTENT, defaultSave(CONTENT).cls, 10, 'blue'), ...over });
  g.settings.invitePolicy = 'none';
  return g;
};

/** The hero's track set by hand: the steps given, then two fights so the outing goes on. */
const track = (g: Game, ...steps: OutingNode[]): void => {
  g.zone.track = [...steps, { kind: 'fight' }, { kind: 'fight' }];
  g.zone.outing = 0;
  g.zone.task = null;
};

interface Seen {
  events: SimEvent[];
  piles: Array<{ src: string; name: string; rows: string[] }>;
  lines: string[];
}

/** Plays tick by tick until `done`, the pilot's loot rule applied, noting every event and every pile that opened. */
function play(g: Game, done: () => boolean, pilot: PilotOptions = { loot: 'take' }, max = 10 * MIN): Seen {
  const seen: Seen = { events: [], piles: [], lines: [] };
  let lastPile = -1;
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    if (g.loot && g.loot.id !== lastPile) {
      lastPile = g.loot.id;
      seen.piles.push({ src: g.loot.src, name: g.loot.name, rows: g.loot.rows.map((r) => (r.kind === 'coins' ? `${r.copper}pc` : `${r.it.name}×${r.count}`)) });
    }
    autopilot(g, pilot);
    g.step();
    for (const e of g.takeEvents()) {
      seen.events.push(e);
      if (e.type === 'chat') seen.lines.push(e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''));
    }
  }
  return seen;
}

const casts = (s: Seen) => s.events.filter((e): e is Extract<SimEvent, { type: 'cast' }> => e.type === 'cast');
const gathers = (s: Seen) => s.events.filter((e): e is Extract<SimEvent, { type: 'gather' }> => e.type === 'gather');

/** A name whose professions include `prof` (and, with `only`, nothing else). */
const nameWith = (prof: ProfessionId, only = false): string => {
  for (let i = 0; i < 5000; i++) {
    const n = `Gatherer${i}`;
    const list = mateProfessions(n);
    if (list.includes(prof) && (!only || list.length === 1)) return n;
  }
  throw new Error('no name');
};

/** A partner of the group with that name (a stranger of the zone: no level of their own). */
const partner = (g: Game, name: string, over: Partial<Mate> = {}): Mate => {
  const m: Mate = { ...newMember(g, g.rng.zone, 'tank', true), name, temp: true, questsLeft: 99, traits: [], ...over };
  g.group.push(m);
  return m;
};

describe('ranks and numbers', () => {
  it('four ranks capped 75, 150, 225, 300 with the base’s names; rankIndex reads a cap or a skill', () => {
    expect(CONFIG.professions.ranks.map((r) => r.max)).toEqual([75, 150, 225, 300]);
    expect([0, 1, 75, 76, 150, 151, 225, 226, 300, 999].map(rankIndex)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3, 3]);
    expect([0, 1, 2, 3].map((i) => rankName(CONTENT, i))).toEqual(['Apprenti', 'Compagnon', 'Expert', 'Artisan']);
    expect(PROFESSIONS.map((p) => profName(CONTENT, p))).toEqual(['Minage', 'Herboristerie', 'Dépeçage']);
  });

  it('the cast of a rank: the client’s spells and times', () => {
    expect([0, 1, 2, 3].map((k) => castSpell(CONTENT, 'mining', k))).toEqual([2575, 2576, 3564, 10248]);
    expect([0, 1, 2, 3].map((k) => castMs(CONTENT, 'mining', k))).toEqual([3200, 3200, 3200, 3200]);
    expect([0, 1, 2, 3].map((k) => castMs(CONTENT, 'herbalism', k))).toEqual([5000, 5000, 5000, 5000]);
    expect([0, 1, 2, 3].map((k) => castMs(CONTENT, 'skinning', k))).toEqual([2000, 2500, 3000, 3000]);
    expect(spellById(CONTENT, 2575).line).toBe('Mining');
  });

  it('skinReq: 0 under level 10, ten a level to 20, five a level after', () => {
    expect([1, 9, 10, 15, 19, 20, 30, 60].map(skinReq)).toEqual([0, 0, 0, 50, 90, 100, 150, 300]);
  });
});

describe('the skill-ups', () => {
  /** Gains out of `n` uses at the skill `skill` against a node asking `req`, the skill put back each time. */
  const rate = (prof: ProfessionId, skill: number, req: number, n = 6000): number => {
    const g = game(3, { professions: { [prof]: { skill: 1, max: 300 } } });
    let gains = 0;
    for (let i = 0; i < n; i++) {
      g.player.professions[prof]!.skill = skill;
      if (gatherSkillUp(g, prof, req)) gains++;
    }
    return gains / n;
  };

  it('the chance by band: sure under +25, 75 % under +50, 25 % under +100, none after (herbalism: no halving)', () => {
    expect(skillUpChance('herbalism', 20, 0)).toBe(1000);
    expect(skillUpChance('herbalism', 30, 0)).toBe(750);
    expect(skillUpChance('herbalism', 60, 0)).toBe(250);
    expect(skillUpChance('herbalism', 100, 0)).toBe(0);
    expect(rate('herbalism', 20, 0, 500)).toBe(1);
    expect(rate('herbalism', 30, 0)).toBeCloseTo(0.75, 1);
    expect(rate('herbalism', 90, 0)).toBeCloseTo(0.25, 1);
    expect(rate('herbalism', 150, 0, 500)).toBe(0);
  });

  it('mining and skinning halve it every 75 points of skill, herbalism never', () => {
    expect(skillUpChance('mining', 74, 50)).toBe(1000);
    expect(skillUpChance('mining', 80, 0)).toBe(125);
    expect(skillUpChance('skinning', 80, 0)).toBe(125);
    expect(skillUpChance('mining', 160, 150)).toBe(250);
    expect(skillUpChance('herbalism', 80, 0)).toBe(250);
    expect(rate('mining', 80, 0)).toBeCloseTo(0.125, 1);
    expect(rate('skinning', 80, 0)).toBeCloseTo(0.125, 1);
    expect(rate('herbalism', 80, 0)).toBeCloseTo(0.25, 1);
  });

  it('a gain says so; no gain at the rank’s cap, and no draw when the chance is nil', () => {
    const g = game(3, { professions: { mining: { skill: 10, max: 75 } } });
    g.takeEvents();
    expect(gatherSkillUp(g, 'mining', 0)).toBe(true);
    expect(g.player.professions.mining!.skill).toBe(11);
    expect(JSON.stringify(g.takeEvents())).toContain('Ta compétence en Minage augmente (11).');
    const before = g.rng.gather.state;
    g.player.professions.mining = { skill: 75, max: 75 };
    expect(gatherSkillUp(g, 'mining', 0)).toBe(false);
    g.player.professions.mining = { skill: 120, max: 150 };
    expect(gatherSkillUp(g, 'mining', 0)).toBe(false);
    expect(g.rng.gather.state).toBe(before);
    // Without the profession: nothing.
    expect(gatherSkillUp(g, 'herbalism', 0)).toBe(false);
  });

  it('the earned skill is an achievement: Professional Journeyman at 150, from the skill-up and at load', () => {
    const a = CONTENT.achievements.find((x) => x.title === 'Professional Journeyman')!;
    expect(a.crit).toEqual({ t: 'profession', n: 150 });
    const g = game(1, { professions: { mining: { skill: 149, max: 150 } } });
    expect(isEarned(g, a)).toBe(false);
    expect(progress(g, a)).toMatchObject({ done: 149, of: 150 });
    g.player.professions.mining!.skill = 150;
    checkAch(g, 'profession');
    expect(isEarned(g, a)).toBe(true);
    // A save that already has it is granted quietly at load.
    const late = game(1, { professions: { skinning: { skill: 150, max: 150 } } });
    expect(isEarned(late, a)).toBe(true);
    expect(achIndex(CONTENT).byKind.get('profession')!.length).toBeGreaterThanOrEqual(3);
  });
});

describe('the partners’ professions', () => {
  it('from the name alone: 0 to 2 distinct, the same every time, a mix over many names', () => {
    const counts = [0, 0, 0];
    for (let i = 0; i < 600; i++) {
      const list = mateProfessions(`Nom${i}`);
      expect(mateProfessions(`Nom${i}`)).toEqual(list);
      expect(new Set(list).size).toBe(list.length);
      expect(list.length).toBeLessThanOrEqual(2);
      counts[list.length]++;
    }
    expect(counts.every((c) => c > 60)).toBe(true);
  });

  it('the skill is level × 5 for their professions, 0 for the others; a stranger is at the hero’s level', () => {
    const name = nameWith('mining', true);
    const m = { name, level: 3 } as Mate;
    expect(mateSkill(m, 'mining', 50)).toBe(15);
    expect(mateSkill(m, 'herbalism', 50)).toBe(0);
    expect(mateSkill({ name } as Mate, 'mining', 3)).toBe(15);
    expect(mateSkill({ name, level: 40 } as Mate, 'mining', 3)).toBe(200);
    expect(mateSkill({ name, level: 60 } as Mate, 'mining', 3)).toBe(300);
    expect(rankIndex(mateSkill({ name, level: 40 } as Mate, 'mining', 3))).toBe(2);
    expect(mateSkill({ name, level: 12, me: true } as Mate, 'mining', 3)).toBe(0);
  });

  it('gathererFor: the hero first when able, else the first partner able, never a pet, else nobody', () => {
    const g = heroAt(1);
    expect(gathererFor(g, 'mining', 0)).toBeNull();
    const a = partner(g, nameWith('herbalism', true));
    expect(gathererFor(g, 'mining', 0)).toBeNull();
    const b = partner(g, nameWith('mining', true));
    expect(gathererFor(g, 'mining', 0)).toBe(b);
    // The stranger is level 10: skill 50 at most.
    expect(gathererFor(g, 'mining', 65)).toBeNull();
    expect(gathererFor(g, 'herbalism', 15)).toBe(a);
    g.player.professions.mining = { skill: 70, max: 75 };
    expect(gathererFor(g, 'mining', 65)).toBe(g.group[0]);
    expect(gathererFor(g, 'mining', 80)).toBeNull();
    expect(heroShort(g, 'mining', 80)).toBe(true);
    expect(heroShort(g, 'mining', 65)).toBe(false);
    expect(heroShort(g, 'herbalism', 80)).toBe(false);
  });
});

describe('the sixth stream', () => {
  it('rng.gather is forked after the five others: they keep their seeds, and nothing draws from it before a gathering', () => {
    const g = heroAt(5);
    const root = new Rng(5);
    for (let i = 0; i < 5; i++) root.fork();
    expect(g.rng.gather.state).toBe(root.fork().state);
    const stood = g.rng.gather.state;
    // A hero with no profession and no partner: nodes and corpses pass, and nothing is drawn from it.
    simulate(g, 10 * MIN, { loot: 'take' });
    expect(g.rng.gather.state).toBe(stood);
  });
});

describe('the profession trainer', () => {
  const town = (gold: number, level = 40, over: Record<string, unknown> = {}): Game => {
    const g = game(1, { gold, level, ...over });
    g.zone.shop = { t: 0 } as never;
    g.takeEvents();
    return g;
  };
  const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

  it('only in the Town, out of a group', () => {
    const g = game(1, { gold: 1000 });
    expect(learnBlock(g, 'mining')).toBe('L’entraîneur des métiers est en ville : passe la nuit à l’auberge.');
    expect(g.dispatch({ type: 'learnProfession', prof: 'mining' })).toBe(false);
    expect(said(g)).toContain('L’entraîneur des métiers est en ville : passe la nuit à l’auberge.');
    expect(g.player.professions).toEqual({});
    expect(unlearn(g, 'mining')).toBe(false);
    g.zone.shop = { t: 0 } as never;
    g.queue = { phase: 'wait' } as never;
    expect(learnBlock(g, 'mining')).toBe('Tu ne peux pas apprendre un métier en groupe.');
  });

  it('learns Apprentice for the dump’s flat price and says it', () => {
    const g = town(100);
    const price = CONTENT.professions.find((p) => p.id === 'mining')!.ranks[0].cost;
    expect(price).toBe(10);
    expect(g.dispatch({ type: 'learnProfession', prof: 'mining' })).toBe(true);
    expect(g.player.professions.mining).toEqual({ skill: 1, max: 75 });
    expect(g.player.gold).toBe(100 - price);
    expect(said(g)).toContain('Tu apprends Minage (Apprenti).');
  });

  it('short of gold: the price in the reason', () => {
    const g = town(5);
    expect(learnBlock(g, 'mining')).toBe(`Il te faut ${money(10)}.`);
    expect(learn(g, 'mining')).toBe(false);
    expect(g.player.gold).toBe(5);
  });

  it('the next rank asks the skill and the gold, then raises the cap', () => {
    const g = town(100_000, 40, { professions: { mining: { skill: 49, max: 75 } } });
    expect(nextRank(g, 'mining')).toBe(1);
    expect(learnBlock(g, 'mining')).toBe('Il te faut 50 en Minage pour le rang suivant.');
    g.player.professions.mining!.skill = 50;
    g.player.gold = 499;
    expect(learnBlock(g, 'mining')).toBe(`Il te faut ${money(500)}.`);
    g.player.gold = 100_000;
    expect(learn(g, 'mining')).toBe(true);
    expect(g.player.professions.mining).toEqual({ skill: 50, max: 150 });
    expect(g.player.gold).toBe(100_000 - 500);
    expect(said(g)).toContain('Te voilà Compagnon en Minage.');
    // Expert at 125 (4500), Artisan at 200 (50000).
    g.player.professions.mining!.skill = 125;
    expect(learn(g, 'mining')).toBe(true);
    expect(g.player.professions.mining!.max).toBe(225);
    expect(g.player.gold).toBe(100_000 - 500 - 4500);
    g.player.professions.mining!.skill = 200;
    expect(learn(g, 'mining')).toBe(true);
    expect(g.player.professions.mining!.max).toBe(300);
    expect(learnBlock(g, 'mining')).toBe('Tu es déjà Artisan.');
    expect(nextRank(g, 'mining')).toBeNull();
  });

  it('two professions at most; Artisan Skinning from level 35', () => {
    const g = town(1_000_000, 34);
    expect(learn(g, 'mining')).toBe(true);
    expect(learn(g, 'herbalism')).toBe(true);
    expect(learnBlock(g, 'skinning')).toBe('Tu connais déjà deux métiers.');
    expect(learnBlock(g, 'herbalism')).toBe('Il te faut 50 en Herboristerie pour le rang suivant.');
    unlearn(g, 'mining');
    expect(learn(g, 'skinning')).toBe(true);
    g.player.professions.skinning = { skill: 200, max: 225 };
    expect(learnBlock(g, 'skinning')).toBe('Dès le niveau 35.');
    g.player.level = 35;
    expect(learnBlock(g, 'skinning')).toBeNull();
  });

  it('forgetting is free and loses the skill', () => {
    const g = town(0, 40, { professions: { mining: { skill: 80, max: 150 } } });
    expect(g.dispatch({ type: 'unlearnProfession', prof: 'mining' })).toBe(true);
    expect(g.player.professions).toEqual({});
    expect(g.player.gold).toBe(0);
    expect(said(g)).toContain('Tu oublies Minage.');
    expect(unlearn(g, 'mining')).toBe(false);
  });
});

describe('a node step', () => {
  it('gathered by the hero: one cast per use on the cast bar, the pile, the ore, the skill', () => {
    const g = heroAt(1, { professions: MINING });
    track(g, { kind: 'node', node: COPPER });
    g.takeEvents();
    const seen = play(g, () => g.zone.outing >= 2);
    const gs = gathers(seen);
    expect(gs).toHaveLength(1);
    const uses = gs[0].uses;
    expect(gs[0]).toMatchObject({ prof: 'mining', who: 'me' });
    expect(uses).toBeGreaterThanOrEqual(2);
    expect(uses).toBeLessThanOrEqual(4);
    // The bar fills once per use, with the client's spell and time.
    const cs = casts(seen).slice(0, uses);
    expect(cs.map((c) => [c.spell, c.ms])).toEqual(Array.from({ length: uses }, () => [2575, 3200]));
    // The pile bears the node’s name and holds the ore.
    const pile = seen.piles.find((p) => p.src === 'node')!;
    expect(pile.name).toBe('Copper Vein');
    expect(pile.rows.some((r) => r === `Copper Ore×${uses}`)).toBe(true);
    expect(g.player.bag.some((i) => i.name === 'Copper Ore')).toBe(true);
    // A point of skill per use at this skill (always under the node’s + 25), said once each.
    expect(g.player.professions.mining!.skill).toBe(1 + uses);
    expect(seen.lines.filter((l) => l.startsWith('Ta compétence en Minage augmente')).length).toBe(uses);
    expect(g.player.stats.nodesGathered).toBe(1);
    expect(g.zone.track[0].done).toBe(true);
    expect(g.zone.cast).toBeNull();
  });

  it('each use takes the cast time on the cast phase', () => {
    const g = heroAt(2, { professions: MINING });
    track(g, { kind: 'node', node: COPPER });
    play(g, () => g.zone.phase === 'cast');
    expect(g.zone.cast).toMatchObject({ why: 'gather', spell: 2575, ms: 3200 });
    const t0 = g.time;
    play(g, () => g.zone.phase !== 'cast' || g.zone.cast!.gather!.uses > 0);
    expect(g.time - t0).toBeGreaterThanOrEqual(3200 - CONFIG.tickMs);
    expect(g.time - t0).toBeLessThanOrEqual(3200 + 2 * CONFIG.tickMs);
  });

  it('an herb is one use, cast five seconds, and the pile is its plant', () => {
    const g = heroAt(3, { professions: { herbalism: { skill: 1, max: 75 } } });
    track(g, { kind: 'node', node: PEACEBLOOM });
    const seen = play(g, () => g.zone.outing >= 1 && !g.loot);
    expect(casts(seen).filter((c) => c.spell === castSpell(CONTENT, 'herbalism', 0))).toHaveLength(1);
    expect(casts(seen)[0].ms).toBe(5000);
    expect(seen.piles[0]).toMatchObject({ src: 'node', name: 'Peacebloom' });
  });

  it('by a partner when the hero can’t: the group waits, one line, no pile, nothing for the hero’s count', () => {
    const g = heroAt(4);
    const mate = partner(g, nameWith('mining', true));
    track(g, { kind: 'node', node: COPPER });
    g.takeEvents();
    const seen = play(g, () => g.zone.outing >= 1);
    expect(seen.lines).toContain(`${mate.name} récolte Copper Vein.`);
    expect(seen.piles.filter((p) => p.src === 'node')).toHaveLength(0);
    expect(gathers(seen)[0]).toMatchObject({ prof: 'mining', who: 'mate' });
    expect(casts(seen).length).toBe(gathers(seen)[0].uses);
    expect(g.player.stats.nodesGathered).toBeUndefined();
    expect(g.player.bag.some((i) => i.name === 'Copper Ore')).toBe(false);
    expect(g.zone.track[0].done).toBe(true);
  });

  it('by nobody: the step costs no time, and the faint line only when the hero has the profession below the skill', () => {
    const g = heroAt(5);
    track(g, { kind: 'node', node: COPPER }, { kind: 'node', node: TIN });
    g.takeEvents();
    let guard = 0;
    while (g.zone.outing < 1 && guard++ < 5000) g.step();
    // The tick that passes the first node leaves the walk done: the next step begins on the next tick.
    expect(g.zone.phase).toBe('wait');
    expect(g.zone.t).toBe(stepWaitMs(g));
    g.step();
    expect(g.zone.outing).toBe(2);
    expect(g.zone.track.slice(0, 2).every((n) => n.done)).toBe(true);
    expect(JSON.stringify(g.takeEvents())).not.toContain('Il te faudrait');

    const h = heroAt(5, { professions: MINING });
    track(h, { kind: 'node', node: TIN });
    const seen = play(h, () => h.zone.outing >= 1);
    expect(seen.lines).toContain('Un filon : Tin Vein. Il te faudrait Minage (65).');
    expect(casts(seen)).toHaveLength(0);
    expect(h.zone.t).toBeGreaterThanOrEqual(stepWaitMs(h) - CONFIG.tickMs);
  });

  it('the node roll: for everyone at the zone\'s real share of what a walk meets', () => {
    // (A route's extras are drawn per yard walked: `YD` is thirty of the old rolled slots.)
    let nodes = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const n of extrasFor(heroAt(seed, {}), YD, 0).filter((x) => x.kind === 'node')) {
        nodes++;
        expect(ZD.nodes).toContain(n.node);
      }
    }
    expect(nodes).toBeGreaterThan(0);
    // Each slot draws the zone's share: the walks hold that many, with the seeds' noise.
    const expected = nodeShare(ZD) * SLOTS * 60;
    expect(nodes).toBeGreaterThan(expected * 0.6);
    expect(nodes).toBeLessThan(expected * 1.4);
  });

  it('nodeShare is the zone\'s nodes among its nodes and creatures; a zone with none has no share', () => {
    const nodes = ZD.nodes.reduce((s, n) => s + n.weight, 0);
    const mobs = ZD.mobs.reduce((s, m) => s + (m.weight ?? 1), 0);
    expect(nodeShare(ZD)).toBeCloseTo(nodes / (nodes + mobs), 10);
    expect(nodeShare({ ...ZD, nodes: [] })).toBe(0);
  });

  it('gatherNodes: the zone\'s nodes of a held profession at or under the skill, and how many stand there', () => {
    expect(gatherNodes(heroAt(1), 'mining')).toEqual({ pool: [], standing: 0 });
    const { pool, standing } = gatherNodes(heroAt(1, { professions: { mining: { skill: 70, max: 75 } } }), 'mining');
    expect(pool).toEqual(ZD.nodes.filter((n) => n.prof === 'mining' && n.skill <= 70));
    expect(standing).toBeCloseTo(pool.reduce((s, n) => s + n.weight, 0), 10);
  });

  describe('the gatherer\'s rolls', () => {
    const BARRENS = CONTENT.zones.find((z) => z.name === 'The Barrens')!;
    const SWAMP = CONTENT.zones.find((z) => z.name === 'Swamp of Sorrows')!;
    const trackOf = (seed: number, zone: string, professions: Record<string, unknown>): OutingNode[] => extrasFor(heroAt(seed, { zone, professions }), YD, 0);
    const added = (seed: number, zone: string, professions: Record<string, unknown>): OutingNode[] => {
      const plain = trackOf(seed, zone, {});
      const mine = trackOf(seed, zone, professions);
      // The gatherer's draws come last, on their own stream: what the zone's stream drew is the same with or without a profession.
      expect(mine.slice(0, plain.length).map((n) => n.kind)).toEqual(plain.map((n) => n.kind));
      return mine.slice(plain.length);
    };

    it('a hero with no gathering profession draws nothing, Skinning included', () => {
      for (const professions of [{}, { skinning: { skill: 1, max: 75 } }]) {
        const g = heroAt(3, { professions });
        const before = g.rng.gather.state;
        extrasFor(g, YD, 0);
        expect(g.rng.gather.state).toBe(before);
      }
    });

    it('nothing the hero can gather in the zone: no roll and no draw', () => {
      expect(SWAMP.nodes.filter((n) => n.prof === 'mining' && n.skill <= 1)).toEqual([]);
      const g = heroAt(3, { zone: SWAMP.id, professions: MINING });
      const before = g.rng.gather.state;
      extrasFor(g, YD, 0);
      expect(g.rng.gather.state).toBe(before);
    });

    it('only adds nodes of the hero\'s pool: the zone\'s draws stay where they were', () => {
      for (let seed = 1; seed <= 12; seed++) {
        const mine = added(seed, ELWYNN, MINING);
        for (const n of mine) {
          expect(n.kind).toBe('node');
          expect(n.node!.prof).toBe('mining');
          expect(n.node!.skill).toBeLessThanOrEqual(1);
        }
      }
    });

    it('rolls with what stands in the zone, clamped at max', () => {
      const G = CONFIG.zone.outing.gatherer;
      const full = { mining: { skill: 300, max: 300 } };
      const standing = gatherNodes(heroAt(1, { professions: full }), 'mining').standing;
      const rolls = (Math.min(G.max, standing / G.perRoll) * SLOTS) / CONFIG.zone.outing.per;
      for (let seed = 1; seed <= 6; seed++) {
        const n = added(seed, ELWYNN, full).length;
        expect(n).toBeGreaterThanOrEqual(Math.floor(rolls));
        expect(n).toBeLessThanOrEqual(Math.ceil(rolls));
      }
      // The Barrens hold far more herbs than `max` takes.
      const herbs = { herbalism: { skill: 300, max: 300 } };
      expect(gatherNodes(heroAt(1, { zone: BARRENS.id, professions: herbs }), 'herbalism').standing / G.perRoll).toBeGreaterThan(G.max);
      for (let seed = 1; seed <= 6; seed++) expect(added(seed, BARRENS.id, herbs)).toHaveLength((G.max * SLOTS) / CONFIG.zone.outing.per);
    });

    it('each held profession rolls on its own nodes', () => {
      const both = { mining: { skill: 300, max: 300 }, herbalism: { skill: 300, max: 300 } };
      const nodes = Array.from({ length: 6 }, (_, k) => added(k + 1, ELWYNN, both)).flat();
      expect(new Set(nodes.map((n) => n.node!.prof))).toEqual(new Set(['mining', 'herbalism']));
    });
  });

  it('is the same game for the same seed, and a journal replays it', () => {
    const save = { zone: ELWYNN, level: 10, gold: 5000, equipment: dollOf(CONTENT, defaultSave(CONTENT).cls, 10, 'blue') };
    const init = { seed: 9, content: CONTENT, save: { ...defaultSave(CONTENT), ...save } };
    const run = (): Game => {
      const g = new Game(init);
      g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
      // The Town’s window opens for a player who asks for it (the pilot learns while it is open).
      g.dispatch({ type: 'setInnShop', on: true });
      g.dispatch({ type: 'hearth' });
      simulate(g, 12 * MIN, { professions: ['mining', 'herbalism'], shop: 'wait', loot: 'take' });
      return g;
    };
    const a = run();
    const b = run();
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(Object.keys(a.player.professions).length).toBeGreaterThan(0);
    expect(a.journal.some((j) => j.cmd.type === 'learnProfession')).toBe(true);
    const again = replay(init, a.journal, a.tick);
    expect(fingerprint(again)).toBe(fingerprint(a));
    expect(fingerprint(a)).toContain('"professions":{"mining"');
  });
});

describe('skinning', () => {
  /** A hero at his first fight with that skinning skill; the monster is made skinnable (or not), level 6. */
  const atFight = (seed: number, skin: string | undefined, over: Record<string, unknown> = {}): { g: Game } => {
    const g = heroAt(seed, over);
    track(g, { kind: 'fight' });
    play(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    f.level = 6;
    f.mob = { ...f.mob!, skin };
    if (!skin) delete f.mob!.skin;
    return { g };
  };

  it('after the kill’s window: a cast per corpse, a second pile of skin, the count, the step on', () => {
    const { g } = atFight(6, 'skin:113', { professions: { skinning: { skill: 1, max: 75 } } });
    const mobs = g.zone.fight!.mobs;
    const seen = play(g, () => g.zone.outing >= 1 && g.zone.phase === 'wait' && !g.zone.cast);
    const skinCasts = casts(seen).filter((c) => c.spell === 8613);
    expect(skinCasts).toHaveLength(mobs);
    expect(skinCasts[0].ms).toBe(2000);
    const pile = seen.piles.find((p) => p.src === 'skin');
    expect(pile).toBeDefined();
    expect(g.player.stats.skinned).toBe(mobs);
    expect(g.player.stats.kills).toBe(mobs);
    expect(gathers(seen)[0]).toMatchObject({ prof: 'skinning', who: 'me', uses: mobs });
    expect(g.zone.fight!.skinned).toBe(true);
    // Once: the cast count stays after the pile closes.
    play(g, () => g.zone.phase === 'wait' || g.zone.phase === 'come');
    expect(g.player.stats.skinned).toBe(mobs);
  });

  it('a monster without skin, or a hero without the skill: no cast', () => {
    const none = atFight(6, undefined, { professions: { skinning: { skill: 1, max: 75 } } }).g;
    const s1 = play(none, () => none.zone.outing >= 1 && none.zone.phase === 'wait');
    expect(casts(s1)).toHaveLength(0);
    expect(none.player.stats.skinned).toBeUndefined();
    const unskilled = atFight(6, 'skin:113').g;
    const s2 = play(unskilled, () => unskilled.zone.outing >= 1 && unskilled.zone.phase === 'wait');
    expect(casts(s2)).toHaveLength(0);
    expect(s2.lines.some((l) => l.includes('Il te faudrait'))).toBe(false);
    // A skill below the monster’s: the faint line.
    const short = atFight(6, 'skin:113', { professions: { skinning: { skill: 1, max: 75 } } }).g;
    short.zone.fight!.level = 30;
    const s3 = play(short, () => short.zone.outing >= 1 && short.zone.phase === 'wait');
    expect(casts(s3)).toHaveLength(0);
    expect(s3.lines.some((l) => /^Il te faudrait Dépeçage \(150\) pour dépecer /.test(l))).toBe(true);
  });

  it('a partner skins when the hero can’t: one line', () => {
    const { g } = atFight(6, 'skin:113');
    const mate = partner(g, nameWith('skinning', true));
    const seen = play(g, () => g.zone.outing >= 1 && g.zone.phase === 'wait');
    expect(seen.lines).toContain(`${mate.name} dépèce les corps.`);
    expect(seen.piles.filter((p) => p.src === 'skin')).toHaveLength(0);
    expect(g.player.stats.skinned).toBeUndefined();
  });

  it('an objective’s fight is skinned before its turn-in, and the turn-in still comes', () => {
    const g = heroAt(7, { professions: { skinning: { skill: 1, max: 75 } } });
    const quest = g.zoneDef().quests[0];
    expect(quest).toBeDefined();
    track(g, { kind: 'fight' });
    play(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    f.level = 6;
    f.mob = { ...f.mob!, skin: 'skin:113' };
    // The fight stands for a pack objective whose turn-in waits.
    f.obj = 'kill';
    // The quest is in the log (ready: the fight stands for its last kill), and a turn-in is made at a giver's step: one follows this fight, as the route's hub stop would.
    const held = holdTask(g, taskOf(killPlan(g, f.mob!.id)));
    g.zone.track.splice(1, 0, { kind: 'quest', plan: held.plan });
    const order: string[] = [];
    for (let t = 0; t < 5 * MIN && !order.includes('turnin'); t += CONFIG.tickMs) {
      autopilot(g, { loot: 'take' });
      g.step();
      if (g.zone.phase === 'cast' && g.zone.cast?.why === 'skin' && !order.includes('skin')) order.push('skin');
      if (g.zone.phase === 'event' && g.zone.event?.kind === 'turnin') order.push('turnin');
    }
    expect(order).toEqual(['skin', 'turnin']);
  });
});

describe('the save', () => {
  it('professions round trip through the save', () => {
    const g = heroAt(1, { professions: { mining: { skill: 80, max: 150 }, skinning: { skill: 12, max: 75 } } });
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(back.professions).toEqual({ mining: { skill: 80, max: 150 }, skinning: { skill: 12, max: 75 } });
    const g2 = new Game({ seed: 1, content: CONTENT, save: back });
    expect(g2.player.professions).toEqual(g.player.professions);
  });
});

describe('the absence', () => {
  it('the offline report counts the nodes gathered and the skill gained', () => {
    // (The real world: a flat one has no places to walk between, so a walk meets no resource node.)
    const g = realGame(11, { zone: ELWYNN, level: 10, equipment: dollOf(REAL, defaultSave(REAL).cls, 10, 'blue'), professions: MINING });
    g.settings.invitePolicy = 'none';
    const report = catchUp(g, 2 * 60 * MIN, { minMs: 0 })!;
    expect(report.nodes).toBeGreaterThan(0);
    expect(report.professions).toHaveLength(1);
    expect(report.professions[0]).toMatchObject({ id: 'mining', name: 'Minage', from: 1 });
    expect(report.professions[0].to).toBeGreaterThan(1);
    expect(report.professions[0].to).toBe(g.player.professions.mining!.skill);
  });
});
