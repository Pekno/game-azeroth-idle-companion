import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent, dj } from './helpers/content.ts';
import { crushRun, easyFight } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { assertContent, creatureOf, dungeonById } from '../../src/content/index.ts';
import { instanceDisplays } from '../../src/content/displays.ts';
import { foeNameAt, foeSpecAt } from '../../src/render/run-foes.ts';
import type { Content } from '../../src/content/types.ts';
import type { PackDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { recordsSince } from '../../src/sim/combat-log.ts';
import { Game } from '../../src/sim/game.ts';
import { perkK } from '../../src/sim/hero.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun, fieldName, patrolKind, pullCounts, runMeters, startFight, type Incident, type Run } from '../../src/sim/run.ts';
import type { ClassId, Role } from '../../src/sim/types.ts';

/*
 * The dungeon's fights are the engine's (sim/run.ts startFight): the group's units against the pack's or the boss's
 * creatures, the incidents as events of the fight, the wipes emergent, the give-up after CONFIG.dungeon.tries wipes on a
 * node, the meters summed over the run. A clean group of five at 18 in greens against the Deadmines.
 */

const MIN = 60_000;
const D = CONFIG.dungeon;
const DEADMINES = dj('dungeon:36');

/** A level-18 hero of `cls` in `role` in a full doll of greens, in a run of the Deadmines with four clean strangers of the other roles. */
function groupOf(seed: number, roles: readonly Role[] = ['tank', 'heal', 'dps', 'dps'], cls: ClassId = 'Paladin', hero: Role = 'dps', content: Content = CONTENT, combatLog = false): { g: Game; r: Run } {
  const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls, role: hero, equipment: dollOf(CONTENT, cls, 18, 'green', hero) };
  const g = new Game({ content, seed, save, combatLog });
  const mates = [meMate(g, hero), ...roles.map((role) => newMember(g, g.rng.queue, role, true))];
  for (const m of mates) {
    m.traits = [];
    m.level = 18;
  }
  g.run = createRun(g, dungeonById(content, DEADMINES.id), 777 + seed, mates, false);
  g.run.incidents = [];
  g.mode = 'dungeon';
  return { g, r: g.run };
}

/** The fights of the route that are won. */
const cleared = (r: Run) => r.map.route.filter((n) => (n.t === 'pack' || n.t === 'boss') && n.cleared);

/** Steps until `done` (a game hour at most). */
function until(g: Game, done: () => boolean, max = 60 * MIN): void {
  for (let t = 0; t < max && !done(); t += CONFIG.tickMs) g.step();
}

function passRolls(g: Game): void {
  for (const roll of g.rolls) if (!roll.choices.Toi) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
}

/** Steps the run to its summary, passing the rolls as they come. */
function finish(g: Game, r: Run): void {
  for (let t = 0; t < 90 * MIN && !r.summary; t += CONFIG.tickMs) {
    g.step();
    if (g.rolls.length) passRolls(g);
    if (r.kickOffer) g.dispatch({ type: 'voteKick' });
  }
}

describe('the healing potion in a dungeon', () => {
  /** A tank paladin of 18 with potions, a pack of the Deadmines pulled, the hero nearly dying (25 %) as the fight begins. */
  function nearlyDying(seed: number, over: Partial<Game['player']> = {}) {
    const { g, r } = groupOf(seed, ['heal', 'dps', 'dps', 'dps'], 'Paladin', 'tank');
    Object.assign(g.player, { supplies: { food: 5, drink: 5, potion: 3, mana: 0 }, ...over });
    // A pack that lasts: the route's first packs (two miners) fall in four seconds, before the hero has time to drink.
    startFight(g, r.map.route.find((n) => n.t === 'pack' && (n.def as PackDef).mobs.reduce((s, m) => s + m.n, 0) >= 4)!);
    const u = r.fight!.combat.units.get('hero')!;
    u.hp = u.stats.hpMax * 0.25;
    for (let t = 0; t < 60_000 && g.player.supplies.potion === 3 && r.mode === 'fight'; t += CONFIG.tickMs) g.step();
    return { g, r, u };
  }

  it('is drunk in the run’s fights too: the count goes down, the cooldown starts, the chat says it, the hero is healed', () => {
    const { g, r } = nearlyDying(1);
    expect(g.player.supplies.potion).toBe(2);
    expect(g.player.potionCd).toBeGreaterThan(110_000);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
    expect(lines.filter((l) => /^Tu bois une .*Healing Potion : \+\d+ points de vie \(encore 2\)\.$/.test(l))).toHaveLength(1);
    // The meter keeps the heal: the potion's number (the item's, negative) is among the hero's spells.
    expect([...r.fight!.combat.units.get('hero')!.meter.bySpell.keys()].some((id) => id < 0)).toBe(true);
  });

  it('none carried, none drunk; with the cooldown running, none either', () => {
    expect(nearlyDying(1, { supplies: { food: 5, drink: 5, potion: 0, mana: 0 } }).g.player.supplies.potion).toBe(0);
    const wait = nearlyDying(1, { potionCd: 119_000 });
    expect(wait.g.player.supplies.potion).toBe(3);
  });
});

describe('what a pull is', () => {
  it('a pack node holds more monsters than a group fights at once: the pull takes some of each kind, in proportion', () => {
    expect(pullCounts([{ n: 2 }, { n: 1 }], 3)).toEqual([2, 1]);
    expect(pullCounts([{ n: 36 }], 3)).toEqual([3]);
    expect(pullCounts([{ n: 20 }, { n: 10 }], 3)).toEqual([2, 1]);
    expect(pullCounts([{ n: 10 }, { n: 10 }, { n: 10 }], 3)).toEqual([1, 1, 1]);
    expect(pullCounts([{ n: 7 }, { n: 1 }], 1)).toEqual([1, 0]);
    expect(pullCounts([{ n: 5 }], 12)).toEqual([5]);
  });

  it('a pack’s fight pulls CONFIG.dungeon.pull.max of its monsters, a boss alone, each its own creature at the node’s level', () => {
    const { g, r } = groupOf(1);
    const pack = r.map.route.find((n) => n.t === 'pack' && (n.def as PackDef).mobs.reduce((s, m) => s + m.n, 0) > D.pull.max)!;
    // The route's packs are pulled whole (`whole`, issue #231); this rule is the other packs', so the mark comes off the node's copy.
    const { whole: _whole, ...partial } = pack.def as PackDef;
    pack.def = partial;
    // (The tank pulls what the group can hold, D.pull.cost: this one is let pull all of them.)
    const cost = D.pull.cost;
    (D.pull as { cost: number }).cost = 1e9;
    easyFight(g, pack);
    (D.pull as { cost: number }).cost = cost;
    const f = r.fight!;
    expect(f.foeIds).toHaveLength(D.pull.max);
    expect(f.pulled).toBe(D.pull.max);
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      expect(u.level).toBe((pack.def as PackDef).level);
      expect((pack.def as PackDef).mobs.map((m) => m.id)).toContain(u.creature!.id);
    }
    const boss = r.map.route.find((n) => n.t === 'boss')!;
    r.fight = null;
    easyFight(g, boss);
    expect(r.fight!.foeIds).toHaveLength(1);
    const b = r.fight!.combat.units.get('foe0')!;
    expect(b.creature).toBe(creatureOf(CONTENT, (boss.def as { id: string }).id));
    expect(b.rank).toBe(b.creature!.rank);
  });

  it('the side view draws each monster of a pull in its own creature’s look and name, and the dungeon loads every one', () => {
    const { g, r } = groupOf(1);
    // A pack whose pull mixes kinds that the client draws differently.
    const mixed = (n: (typeof r.map.route)[number]) => {
      const def = n.def as PackDef;
      const counts = pullCounts(def.mobs, D.pull.max);
      return new Set(def.mobs.filter((_, k) => counts[k] > 0).map((m) => CONTENT.creatures[m.id].display)).size > 1;
    };
    const pack = r.map.route.find((n) => n.t === 'pack' && mixed(n))!;
    expect(pack).toBeDefined();
    const cost = D.pull.cost;
    (D.pull as { cost: number }).cost = 1e9;
    easyFight(g, pack);
    (D.pull as { cost: number }).cost = cost;
    const f = r.fight!;
    const shown = f.foeIds.map((id, i) => {
      const c = f.combat.units.get(id)!.creature!;
      expect(foeSpecAt(r, i)).toEqual({ display: c.display });
      expect(foeNameAt(r, i)).toBe(c.name);
      return c.display;
    });
    expect(new Set(shown).size).toBeGreaterThan(1);
    expect(foeNameAt(r, 0)).not.toMatch(/×/);
    for (const d of shown) expect(instanceDisplays(r.dungeon, CONTENT.creatures)).toContain(d);
    // A boss keeps its own look and its node's name.
    const boss = r.map.route.find((n) => n.t === 'boss')!;
    r.fight = null;
    easyFight(g, boss);
    expect(foeSpecAt(r, 0)).toEqual({ display: boss.def!.look.display });
    expect(foeNameAt(r, 0)).toBe(boss.name);
  });

  it('a node without a monster is walked through', () => {
    // (A copy of the content: the shared one is never touched.)
    const content = cloneContent();
    dungeonById(content, DEADMINES.id).packs.forEach((p) => (p.mobs = []));
    const { g, r } = groupOf(2, undefined, undefined, undefined, assertContent(content));
    const first = r.map.route.findIndex((n) => n.t === 'pack');
    r.i = first - 1;
    r.mode = 'move';
    until(g, () => r.i >= first);
    expect(r.map.route[first].cleared).toBe(true);
    expect(r.mode).toBe('move');
  });
});

describe('a clean group at 18 in greens', () => {
  it('wins most of the Deadmines’ fights and finishes the run (Phase 5: the healer that heals, the pull the tank can hold)', () => {
    let won = 0;
    let wipes = 0;
    let finished = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { g, r } = groupOf(seed);
      finish(g, r);
      wipes += r.wipes;
      won += r.map.route.filter((n) => (n.t === 'pack' || n.t === 'boss') && n.cleared).length;
      if (r.summary === 'done') finished++;
    }
    expect(won / (won + wipes)).toBeGreaterThanOrEqual(0.95);
    expect(finished).toBeGreaterThanOrEqual(18);
    // Twenty whole runs: about 8 s alone, twice that in the full suite (16 s of the default 20 s in a v132 run).
  }, 60_000);

  it('a group without a healer wipes more (a harder pull: six monsters at once)', () => {
    // (The group pulls what its estimate says it holds, down to one: the cut is off, so the six come at once. Four stopped wiping either group once a creature's melee counted its attack power once.)
    const was = { max: D.pull.max, cost: D.pull.cost };
    (D.pull as { max: number; cost: number }).max = 6;
    (D.pull as { max: number; cost: number }).cost = 100;
    // (The route's packs are pulled whole, `pull.max` aside: a copy of the content without that mark gives the six.)
    const open = cloneContent();
    for (const p of dungeonById(open, DEADMINES.id).packs) {
      delete p.whole;
      // The authored packs hold 2 to 5 monsters; each is grown to hold the six that this pull takes.
      const held = p.mobs.reduce((s, m) => s + m.n, 0);
      if (held < 6) { p.mobs[0].n += 6 - held; p.mobs[0].at = Array.from({ length: p.mobs[0].n }, (): [number, number, number] => [10, 10, 0]); }
    }
    const sixAtOnce = assertContent(open);
    const total = (roles: readonly Role[]) => {
      let wipes = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const { g, r } = groupOf(seed, roles, undefined, undefined, sixAtOnce);
        finish(g, r);
        wipes += r.wipes;
      }
      return wipes;
    };
    const without = total(['tank', 'dps', 'dps', 'dps']);
    const withHealer = total(['tank', 'heal', 'dps', 'dps']);
    Object.assign(D.pull, was);
    expect(without).toBeGreaterThan(withHealer);
  }, 60_000);

  it('a fight leaves the fallen standing at CONFIG.dungeon.rezAt, a living healer saying who resurrects them; the group rests before the next pull', () => {
    const { g, r } = groupOf(3);
    const node = r.map.route.find((n) => n.t === 'pack')!;
    easyFight(g, node);
    const tank = r.mates.find((m) => m.role === 'tank')!;
    const healer = r.mates.find((m) => m.role === 'heal')!;
    // The tank falls in the fight: the engine's unit at 0 (the Mate follows).
    const u = r.fight!.combat.units.get(`m:${tank.name}`)!;
    u.hp = 0;
    u.alive = false;
    tank.hp = 0;
    g.takeEvents();
    until(g, () => r.mode !== 'fight', 5 * MIN);
    expect(r.mode).not.toBe('fight');
    expect(tank.hp).toBe(D.rezAt);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines).toContain(`${healer.name} ressuscite ${tank.name}.`);
    // The next pull: everyone at CONFIG.dungeon.restTo at least.
    easyFight(g, r.map.route.find((n) => n.t === 'pack' && n !== node)!);
    for (const m of r.mates) expect(m.hp, m.name).toBeGreaterThanOrEqual(D.restTo);
  });
});

describe('the wipes and the give-up', () => {
  it('a wipe is everyone down; the fight is tried again, and at CONFIG.dungeon.tries wipes on the same node the group gives up', () => {
    const { g, r } = groupOf(4);
    g.takeEvents();
    let crushed: object | null = null;
    for (let t = 0; t < 30 * MIN && !r.summary; t += CONFIG.tickMs) {
      g.step();
      if (r.mode === 'fight' && r.fight !== crushed) {
        crushed = r.fight;
        crushRun(g);
      }
      passRolls(g);
    }
    expect(r.summary).toBe('gaveUp');
    expect(r.gaveUp).toBe(true);
    expect(r.wipes).toBe(D.tries);
    expect(r.att).toBe(D.tries);
    // Each wipe was a try on the same node.
    expect(cleared(r)).toHaveLength(0);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    expect(lines.filter((l) => l === 'Le groupe a été anéanti.')).toHaveLength(D.tries);
    expect(lines.some((l) => /^Le groupe renonce : .+ est trop fort pour vous\.$/.test(l))).toBe(true);
    // No chest, no bonus, and no deserter: back to the zone free to queue again.
    expect(r.chest).toBe(0);
    expect(r.prime).toBeNull();
    g.dispatch({ type: 'backToZone' });
    expect(g.player.deserterMs).toBe(0);
    expect(g.mode).toBe('zone');
  });

  it('the tries count the wipes on one node: a win clears them', () => {
    const { g, r } = groupOf(5);
    let n = 0;
    let last: object | null = null;
    // The first fight wipes once, the second try is won.
    for (let t = 0; t < 30 * MIN && !r.summary && !cleared(r).length; t += CONFIG.tickMs) {
      g.step();
      if (r.mode === 'fight' && r.fight !== last) {
        last = r.fight;
        if (n++ === 0) crushRun(g);
        else easyFight2(r);
      }
    }
    expect(r.wipes).toBe(1);
    expect(cleared(r)).toHaveLength(1);
    expect(r.att).toBe(0);
  });

  it('a wipe wears the gear and says who is blamed; the group rests and tries again at the same node', () => {
    const { g, r } = groupOf(6);
    until(g, () => r.mode === 'fight');
    const node = r.fight!.node;
    crushRun(g);
    until(g, () => r.mode === 'dead');
    expect(r.mode).toBe('dead');
    expect(r.att).toBe(1);
    for (const m of r.mates) expect(m.hp, m.name).toBe(0);
    until(g, () => r.mode === 'fight');
    expect(r.fight!.node).toBe(node);
    const field = fieldName(r.fight!.foeIds.map((id) => r.fight!.combat.units.get(id)!));
    expect(g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []))).toContain(`Combat : ${field} (nouvel essai)`);
  });
});

describe('the rest after a wipe', () => {
  /** A run wiped on its first fight, up to the rest: the hero's bag as given, `chat` the lines since the wipe. */
  function wiped(supplies: { food: number; drink: number }, roles: readonly Role[], cls: ClassId = 'Paladin', hero: Role = 'dps', combatLog = false) {
    const { g, r } = groupOf(6, roles, cls, hero, CONTENT, combatLog);
    Object.assign(g.player.supplies, supplies);
    until(g, () => r.mode === 'fight');
    crushRun(g);
    until(g, () => r.mode === 'dead');
    g.takeEvents();
    until(g, () => r.mode === 'rest');
    const me = r.mates.find((m) => m.me)!;
    const chat = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));
    return { g, r, me, chat };
  }

  /** The game ms from here to the next pull (the quitters left out: `groupOf` clears the traits). */
  function restMs(g: Game, r: Run): number {
    let t = 0;
    while (r.mode === 'rest' && t < 5 * MIN) {
      g.step();
      t += CONFIG.tickMs;
    }
    return t;
  }

  it('everyone stands at CONFIG.dungeon.rezAt, the hero eats and drinks from their bag, and nobody pulls before all are full', () => {
    const { g, r, me, chat } = wiped({ food: 5, drink: 5 }, ['tank', 'heal', 'dps', 'dps']);
    expect(r.mode).toBe('rest');
    for (const m of r.mates) {
      expect(m.hp, m.name).toBe(D.rezAt);
      expect(m.mana, m.name).toBe(D.rezAt);
    }
    expect(g.player.supplies.food).toBeLessThan(5);
    expect(g.player.supplies.drink).toBeLessThan(5);
    expect(chat.some((l) => l.startsWith('Le groupe se repose : ') && l.includes(`(encore ${g.player.supplies.food})`))).toBe(true);
    const fight = r.fight;
    let lastHp = 0;
    for (let t = 0; t < 5 * MIN && r.mode === 'rest'; t += CONFIG.tickMs) {
      lastHp = me.hp;
      g.step();
    }
    expect(r.mode).toBe('fight');
    expect(r.fight).not.toBe(fight);
    // The last tick of the rest left everyone full, the pull only then, and full of the pools the buffs just raised.
    expect(lastHp).toBeGreaterThan(90);
    for (const m of r.mates) {
      expect(m.hp, m.name).toBeGreaterThanOrEqual(99.5);
      expect(m.mana, m.name).toBeGreaterThanOrEqual(99.5);
    }
    for (const u of r.fight!.combat.party) {
      expect(u.hp, u.id).toBe(u.stats.hpMax);
      expect(u.mana, u.id).toBe(u.stats.manaMax);
    }
    // One meal a rest.
    const left = g.player.supplies.food;
    g.step();
    expect(g.player.supplies.food).toBe(left);
  });

  it('with no food left a healer of the group heals the hero, faster than the natural rest alone, and nobody hearths out', () => {
    const healed = wiped({ food: 0, drink: 0 }, ['tank', 'heal', 'dps', 'dps'], 'Guerrier');
    const healer = healed.r.mates.find((m) => m.role === 'heal')!;
    expect(healed.g.player.hearthWhenOut).toBe(true);
    expect(healed.chat).toContain(`Plus rien à manger : ${healer.name} te soigne.`);
    const alone = wiped({ food: 0, drink: 0 }, ['tank', 'dps', 'dps', 'dps'], 'Guerrier');
    expect(alone.chat).toContain('Plus rien à manger : tu récupères lentement.');
    const withHealer = restMs(healed.g, healed.r);
    const without = restMs(alone.g, alone.r);
    const perk = perkK(healed.g.hero, 'rest');
    const natural = CONFIG.zone.rest.natural * perk;
    expect(withHealer).toBeLessThan(without);
    expect(without / 1000).toBeCloseTo((99.5 - D.rezAt) / natural, 0);
    expect(healed.g.mode).toBe('dungeon');
    expect(healed.r.mode).toBe('fight');
    expect(healed.g.player.supplies.food).toBe(0);
  });

  it('a healer heals the lowest first and pays mana', () => {
    const { g, r } = wiped({ food: 0, drink: 0 }, ['tank', 'heal', 'dps', 'dps'], 'Guerrier', 'dps', true);
    const healer = r.mates.find((m) => m.role === 'heal')!;
    const low = r.mates.find((m) => m.name !== healer.name && !m.me)!;
    low.hp = 20;
    const from = g.combat.seq;
    for (let t = 0; t < 8000 && r.mode === 'rest' && !recordsSince(g.combat, from).some((x) => x.kind === 'heal'); t += CONFIG.tickMs) g.step();
    const heal = recordsSince(g.combat, from).find((x) => x.kind === 'heal')!;
    expect(heal).toBeDefined();
    expect(heal.to).toBe(`m:${low.name}`);
    expect(heal.by).toBe(`m:${healer.name}`);
    expect(healer.mana).toBeLessThan(D.rezAt);
  });

  it('a break with no healer is as before', () => {
    const { g, r } = wiped({ food: 0, drink: 0 }, ['tank', 'dps', 'dps', 'dps'], 'Guerrier', 'dps', true);
    const from = g.combat.seq;
    const ms = restMs(g, r);
    expect(recordsSince(g.combat, from).filter((x) => x.kind === 'heal' || x.kind === 'cast')).toHaveLength(0);
    expect(ms / 1000).toBeCloseTo((99.5 - D.rezAt) / (CONFIG.zone.rest.natural * perkK(g.hero, 'rest')), 0);
  });

  it('a healer out of mana drinks: it casts nothing and the break still ends', () => {
    const { g, r } = wiped({ food: 0, drink: 0 }, ['tank', 'heal', 'dps', 'dps'], 'Guerrier', 'dps', true);
    const healer = r.mates.find((m) => m.role === 'heal')!;
    healer.mana = 0;
    const from = g.combat.seq;
    for (let t = 0; t < 200; t += CONFIG.tickMs) g.step();
    expect(recordsSince(g.combat, from).filter((x) => x.kind === 'cast')).toHaveLength(0);
    expect(healer.mana).toBeGreaterThan(0); // it rose from 0: the healer drinks
    const dry = healer.mana;
    for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
    expect(healer.mana).toBeGreaterThan(dry);
    expect(restMs(g, r)).toBeLessThan(5 * MIN);
    expect(r.mode).toBe('fight');
  });

  it('the food beats the wait: a hero with some is up sooner than one with nothing and no healer', () => {
    const fed = wiped({ food: 5, drink: 0 }, ['tank', 'dps', 'dps', 'dps'], 'Guerrier');
    const unfed = wiped({ food: 0, drink: 0 }, ['tank', 'dps', 'dps', 'dps'], 'Guerrier');
    expect(restMs(fed.g, fed.r)).toBeLessThan(restMs(unfed.g, unfed.r));
  });

  it('a healer hero with no food heals themselves', () => {
    const { chat } = wiped({ food: 0, drink: 5 }, ['tank', 'dps', 'dps', 'dps'], 'Paladin', 'heal');
    expect(chat).toContain('Plus rien à manger : tu te soignes.');
  });

  it('a hero without mana drinks nothing and has no mana to wait for', () => {
    const { g, me, chat } = wiped({ food: 5, drink: 5 }, ['tank', 'heal', 'dps', 'dps'], 'Guerrier');
    expect(g.player.supplies.drink).toBe(5);
    expect(me.mana).toBe(100);
    expect(chat.some((l) => l.includes('à boire'))).toBe(false);
  });

  it('a hero with mana and no drink is told, and their mana comes back by the natural rest alone', () => {
    const { g, r, me, chat } = wiped({ food: 5, drink: 0 }, ['tank', 'heal', 'dps', 'dps']);
    expect(chat).toContain('Plus rien à boire : ta mana revient lentement.');
    const before = me.mana;
    g.step();
    expect(me.mana - before).toBeCloseTo((CONFIG.zone.rest.natural * perkK(g.hero, 'rest') * CONFIG.tickMs) / 1000, 5);
    expect(r.mode).toBe('rest');
  });
});

/** Gives the fight under way a blow from death (the group wins it in seconds). */
function easyFight2(r: Run): void {
  for (const id of r.fight!.foeIds) r.fight!.combat.units.get(id)!.hp = 1;
}

describe('the incidents are events of the fight', () => {
  /** The run's first pack followed by another pack, a leeroy's, with the incident planned on it. */
  function planned(inc: Incident, trait?: 'leeroy' | 'gear' | 'afk', seed = 7): { g: Game; r: Run; at: number } {
    const { g, r } = groupOf(seed);
    const at = r.map.route.findIndex((n) => n.t === 'pack');
    // (The Deadmines' route has no pack right before another: the next node is made one, as some dungeons' are.)
    const second = r.map.route.findIndex((n, i) => i > at && n.t === 'pack');
    r.map.route[at + 1] = { ...r.map.route[second], x: r.map.route[at + 1].x, y: r.map.route[at + 1].y, cleared: false };
    expect(at).toBeGreaterThan(0);
        if (trait) r.mates[trait === 'afk' ? 2 : 3].traits = [trait];
    r.incidents = [{ at, inc, played: false }];
    r.i = at - 1;
    r.mode = 'move';
    return { g, r, at };
  }

  it('a patrol joins the fight CONFIG.dungeon.incidents.patrol.n creatures of the pack’s first kind at patrol.afterMs', () => {
    const { g, r } = planned('patrol');
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    expect(f.inc).toBe('patrol');
    const pulled = f.foeIds.length;
    // The pack’s creatures hold: the patrol comes in the middle of the fight.
    for (const id of f.foeIds) {
      const u = f.combat.units.get(id)!;
      u.base.hpMax = u.stats.hpMax = u.hp = 1e7;
    }
    until(g, () => f.t > D.incidents.patrol.afterMs - 200);
    expect(f.foeIds).toHaveLength(pulled);
    until(g, () => f.t > D.incidents.patrol.afterMs + 200);
    expect(f.foeIds).toHaveLength(pulled + D.incidents.patrol.n);
    const kind = patrolKind(r, f.node);
    for (const id of f.foeIds.slice(pulled)) expect(f.combat.units.get(id)!.creature!.id).toBe(kind!.id);
    expect(f.patrolAt).toBeNull();
    // The fight over, the patrol is down too.
    const first = r.fight;
    // (A node is cleared pull after pull: this pull is the node's last.)
    f.node.left = [...f.taken!];
    for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
    until(g, () => r.fight !== first || r.mode !== 'fight', 5 * MIN);
    expect(r.map.route[r.i].cleared).toBe(true);
  });

  it('a patrol takes the nearest earlier pack that has mobs, and none when no pack has any (no throw)', () => {
    const { r } = groupOf(5);
    const route = r.map.route;
    const at = route.findIndex((n, i) => i > 1 && n.t === 'boss');
    const boss = route[at];
    const own = patrolKind(r, boss)!;
    expect(own).toBeDefined();
    // An empty pack just before the node is skipped, the earlier pack's kind is kept.
    const empty = { ...(route[at - 1].def as object), mobs: [] };
    const saved = route.slice();
    const defs = route.map((n) => n.def);
    route.splice(at, 0, { ...route[at - 1], t: 'pack', def: empty as never });
    expect(patrolKind(r, route[at + 1])).toEqual(own);
    // No pack with mobs anywhere: no patrol kind.
    const dj0 = r.dungeon.packs.slice();
    for (const n of route) if (n.t === 'pack') n.def = { ...(n.def as object), mobs: [] } as never;
    (r.dungeon as { packs: unknown[] }).packs = dj0.map((p) => ({ ...p, mobs: [] }));
    expect(patrolKind(r, route[route.length - 1])).toBeUndefined();
    (r.dungeon as { packs: unknown[] }).packs = dj0;
    route.splice(0, route.length, ...saved);
    route.forEach((n, i) => (n.def = defs[i]));
  });

  it('a leeroy’s pull brings the next pack in at once, and the node is cleared with it', () => {
    const { g, r, at } = planned('leeroy', 'leeroy');
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    expect(f.inc).toBe('leeroy');
    expect(f.who!.traits).toContain('leeroy');
    const next = r.map.route[at + 1];
    expect(f.foeIds.length).toBeGreaterThan(f.pulled);
    expect(f.foeIds.length - f.pulled).toBeLessThanOrEqual(D.pull.max);
    // The extras are the next pack’s creatures, at its level.
    const extra = f.combat.units.get(f.foeIds[f.pulled])!;
    expect((next.def as PackDef).mobs.map((m) => m.id)).toContain(extra.creature!.id);
    expect(extra.level).toBe((next.def as PackDef).level);
    expect(next.cleared).toBeFalsy();
    // (Both packs are down to this pull.)
    f.node.left = [...f.taken!];
    next.left = [...f.takenNext!];
    for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
    until(g, () => r.mode !== 'fight', 5 * MIN);
    expect(r.map.route[at].cleared).toBe(true);
    expect(next.cleared).toBe(true);
  });

  it('an AFK member acts never', () => {
    const { g, r } = planned('afk', 'afk');
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    const mate = f.who!;
    const u = f.combat.units.get(`m:${mate.name}`)!;
    expect(u.idle).toBe(true);
    easyFight2(r);
    until(g, () => r.mode !== 'fight', 5 * MIN);
    expect(f.combat.units.get(`m:${mate.name}`)!.meter.dealt).toBe(0);
  });

  it('a disconnected member acts never either, in the one fight', () => {
    const { g, r } = planned('dc');
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    r.incidents = [{ at: boss, inc: 'dc', played: false }];
    r.i = boss - 1;
    r.mode = 'move';
    until(g, () => r.mode === 'fight');
    const f = r.fight!;
    expect(f.inc).toBe('dc');
    expect(f.combat.units.get(`m:${f.who!.name}`)!.idle).toBe(true);
    // The next fight, everybody is back.
    r.incidents.forEach((x) => (x.played = true));
    for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
    until(g, () => r.mode !== 'fight', 5 * MIN);
  });

  it('an under-geared member has CONFIG.dungeon.incidents.gear.armorK of his armor and hpK of his life', () => {
    const base = (() => {
      const { g, r } = planned('patrol', undefined, 9);
      r.mates[3].traits = [];
      until(g, () => r.mode === 'fight');
      const m = r.mates[3];
      const u = r.fight!.combat.units.get(`m:${m.name}`)!;
      return { armor: u.base.armor, hp: u.base.hpMax };
    })();
    const { g, r } = planned('gear', 'gear', 9);
    until(g, () => r.mode === 'fight');
    const m = r.fight!.who!;
    const u = r.fight!.combat.units.get(`m:${m.name}`)!;
    expect(u.base.armor).toBeCloseTo(base.armor * D.incidents.gear.armorK, 6);
    expect(u.base.hpMax).toBe(Math.round(base.hp * D.incidents.gear.hpK));
  });
});

describe('the run’s meters', () => {
  it('sum the fights’ meters by member: the hero’s damage, the healer’s healing, the pets’ folded into their owners’', () => {
    const { g, r } = groupOf(8, ['tank', 'heal', 'dps', 'dps'], 'Chasseur');
    const hero = r.mates.find((m) => m.me)!;
    const nodes = r.map.route.filter((n) => n.t === 'pack').slice(0, 2);
    let total = 0;
    let lastFight = 0;
    for (const node of nodes) {
      r.i = r.map.route.indexOf(node);
      r.mode = 'move';
      r.fight = null;
      until(g, () => r.mode === 'fight');
      const f = r.fight!;
      if (f.taken) f.node.left = [...f.taken];
      expect(runMeters(r).get(hero.name)!.dealt, 'live').toBeGreaterThanOrEqual(total);
      for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
      until(g, () => f.folded, 5 * MIN);
      // The hero’s fight meter plus their pet’s.
      const mine = [...f.combat.units.values()].filter((u) => u.id === 'hero' || u.owner === 'hero').reduce((s, u) => s + u.meter.dealt, 0);
      total += mine;
      lastFight = f.combat.units.get('hero')!.meter.dealt;
      passRolls(g);
      until(g, () => r.mode === 'move' || !!g.loot, MIN);
      if (g.loot) g.dispatch({ type: 'lootAll' });
      until(g, () => r.mode === 'move', MIN);
    }
    expect(total).toBeGreaterThan(0);
    expect(r.meters.get(hero.name)!.dealt).toBeCloseTo(total, 6);
    expect(runMeters(r).get(hero.name)!.dealt).toBeCloseTo(total, 6);
    expect(r.meters.get(hero.name)!.activeMs).toBeGreaterThan(0);
    // The fight’s own meters are the last fight’s, by unit id (the Combat tab and the summary read them).
    expect(g.combat.fightMeters!.get('hero')!.dealt).toBe(lastFight);
    const heal = r.mates.find((m) => m.role === 'heal')!;
    expect(r.meters.get(heal.name)).toBeDefined();
  });
});
