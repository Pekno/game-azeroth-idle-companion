import { describe, expect, it } from 'vitest';
import { CONTENT, dj, openDoors, saveWith } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { recordsSince } from '../../src/sim/combat-log.ts';
import { mateId } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { petsOf } from '../../src/sim/pet.ts';
import { extraSeats } from '../../src/sim/queue.ts';
import { raidMates, raidRec } from '../../src/sim/raid.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import type { ClassId, GuildMember, Mate, Role } from '../../src/sim/types.ts';

/*
 * The break's healers at scale (issue #52): several healers share the targets (a ten's three, a raid's ten), a hero healer heals
 * the others and takes no meal bite while casting, the pets are targets, and the breaks' lengths are measured and printed (one
 * console.info line a case) for the docs. Only loose bounds are asserted; the no-healer break keeps today's length.
 */

const MIN = 60_000;
const UBRS = dj('dungeon:229:2');
const DEADMINES = dj('dungeon:36');
const RAID = 'raid:409';

const mk = (g: Game, role: Role): Mate => {
  const m = newMember(g, g.rng.queue, role, true);
  m.traits = [];
  m.level = 58;
  m.mastery = 50;
  return m;
};

/** A run of `d` by hand at 58, the hero (class `cls`, role `hero`) and four strangers by `roles`, five others for a ten; the combat log on. */
function runOf(d = UBRS, roles: readonly Role[] = ['tank', 'heal', 'dps', 'dps'], cls: ClassId = 'Mage', hero: Role = 'dps', ten = true): { g: Game; r: Run } {
  const g = new Game({ content: CONTENT, seed: 1, combatLog: true, save: saveWith({ cls, race: 'humain', role: hero, level: 58, zone: 'zone:40', equipment: dollOf(CONTENT, cls, 58, 'green', hero) }) });
  const mates = [meMate(g, hero), ...roles.map((x) => mk(g, x))];
  g.run = createRun(g, d, 778, mates, false, null, ten ? extraSeats(d).map((x) => mk(g, x)) : []);
  g.run.incidents = [];
  g.mode = 'dungeon';
  return { g, r: g.run };
}

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A level-60 druid with a founded guild of 39 (6 tanks, 10 healers, the rest DPS), the combat log on, up to a raid's first fight. */
function raidRun(): { g: Game; r: Run } {
  const g = new Game({ seed: 1, content: CONTENT, combatLog: true, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps'));
  g.settings.invitePolicy = 'none';
  openDoors(g);
  g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
  const r = g.run!;
  for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
  return { g, r };
}

/** Wipes the fight on the spot and steps up to the rest. */
function wipeToRest(g: Game, r: Run): void {
  (r.fight!.combat as { over: unknown }).over = 'wipe';
  for (let t = 0; t < 10 * MIN && r.mode !== 'rest'; t += CONFIG.tickMs) g.step();
  expect(r.mode).toBe('rest');
}

interface Watch { ms: number; stacked: number; mends: number; bites: number }

/** Steps the rest to its end; `stacked` counts the ticks a mend was started on a target already projected at the floor. */
function watch(g: Game, r: Run): Watch {
  const w: Watch = { ms: 0, stacked: 0, mends: 0, bites: 0 };
  const seen = new Set<unknown>();
  while (r.mode === 'rest' && w.ms < 5 * MIN) {
    const food = g.player.supplies.food;
    g.step();
    w.ms += CONFIG.tickMs;
    const hero = r.mends.some((x) => x.by.me);
    if (hero && g.player.supplies.food < food) w.bites++;
    const units = r.fight?.combat.units;
    for (const x of r.mends) {
      if (seen.has(x)) continue;
      seen.add(x);
      w.mends++;
      const max = units?.get(mateId(x.to))?.stats.hpMax ?? 1;
      const others = r.mends.filter((y) => y !== x && y.to === x.to).reduce((s, y) => s + (100 * y.amount) / max, 0);
      if (x.to.hp + others >= r.restTo) w.stacked++;
    }
  }
  return w;
}

describe('several healers share the break', () => {
  it('a ten-player dungeon after a wipe: no heal on a target already at the floor, each healer pays its own, everyone rests to full', () => {
    const { g, r } = runOf(UBRS, ['tank', 'heal', 'dps', 'dps'], 'Mage', 'dps', true);
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    wipeToRest(g, r);
    const healers = raidMates(r).filter((m) => m.role === 'heal' && !m.gone);
    expect(healers.length).toBeGreaterThanOrEqual(2);
    const from = r.restSeq;
    const w = watch(g, r);
    console.info(`rest-heals: ten, wipe, hero Mage: ${(w.ms / 1000).toFixed(1)} s, ${w.mends} mends`);
    expect(w.ms).toBeLessThan(5 * MIN);
    expect(w.stacked).toBe(0);
    const heals = recordsSince(g.combat, from).filter((x) => x.kind === 'heal');
    expect(heals.length).toBeGreaterThan(0);
    const casters = new Set(heals.map((x) => x.by));
    expect(casters.size).toBeGreaterThanOrEqual(2);
    for (const id of casters) {
      const m = healers.find((h) => mateId(h) === id)!;
      expect(m, id).toBeTruthy();
    }
    for (const m of raidMates(r)) expect(m.hp, m.name).toBeGreaterThanOrEqual(99.5);
  });

  it('a 40-seat raid after a wipe: several healers heal, nobody is stacked, the break ends with every seat at 99.5', () => {
    const { g, r } = raidRun();
    wipeToRest(g, r);
    const from = r.restSeq;
    const w = watch(g, r);
    console.info(`rest-heals: raid 40, wipe, hero druid: ${(w.ms / 1000).toFixed(1)} s, ${w.mends} mends`);
    expect(w.ms).toBeLessThan(5 * MIN);
    expect(w.stacked).toBe(0);
    const heals = recordsSince(g.combat, from).filter((x) => x.kind === 'heal');
    expect(new Set(heals.map((x) => x.by)).size).toBeGreaterThanOrEqual(2);
    for (const m of raidMates(r)) expect(m.hp, m.name).toBeGreaterThanOrEqual(99.5);
  });
});

describe('a hero healer', () => {
  it('heals the others too, and takes no meal bite while casting', () => {
    const { g, r } = runOf(DEADMINES, ['tank', 'dps', 'dps', 'dps'], 'Paladin', 'heal', false);
    g.player.supplies.food = 30;
    g.player.supplies.drink = 30;
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    wipeToRest(g, r);
    const me = r.mates.find((m) => m.me)!;
    const from = r.restSeq;
    const w = watch(g, r);
    console.info(`rest-heals: 5, wipe, hero Paladin healer with food: ${(w.ms / 1000).toFixed(1)} s, ${w.mends} mends`);
    const heals = recordsSince(g.combat, from).filter((x) => x.kind === 'heal' && x.by === mateId(me));
    expect(heals.some((x) => x.to !== mateId(me))).toBe(true);
    expect(w.bites).toBe(0);
    expect(w.ms).toBeLessThan(5 * MIN);
  });
});

describe('the pets', () => {
  it('are targets of the healers when they have a unit', () => {
    const { g, r } = runOf(DEADMINES, ['tank', 'heal', 'dps', 'dps'], 'Chasseur', 'dps', false);
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    const pets = petsOf(g);
    if (!pets.length) return;
    wipeToRest(g, r);
    const from = r.restSeq;
    const ids = pets.filter((p) => r.fight!.combat.units.has(mateId(p))).map((p) => mateId(p));
    for (const p of petsOf(g)) p.hp = Math.min(p.hp, 20);
    const w = watch(g, r);
    expect(w.ms).toBeLessThan(5 * MIN);
    if (!ids.length) return;
    const healed = recordsSince(g.combat, from).filter((x) => x.kind === 'heal').map((x) => x.to);
    expect(ids.some((id) => healed.includes(id))).toBe(true);
  });
});

describe('the length of the break', () => {
  /** A five-seat break after a wipe: `roles` beside the hero (a warrior), the bag as given. */
  function five(roles: readonly Role[], food: number): number {
    const { g, r } = runOf(DEADMINES, roles, 'Guerrier', 'dps', false);
    Object.assign(g.player.supplies, { food, drink: food });
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    wipeToRest(g, r);
    return watch(g, r).ms;
  }

  it('50 → 99.5 at five seats, with and without a healer, the hero with and without food', () => {
    const noHealer = ['tank', 'dps', 'dps', 'dps'] as const;
    const healer = ['tank', 'heal', 'dps', 'dps'] as const;
    const out = { healFood: five(healer, 5), healNone: five(healer, 0), aloneFood: five(noHealer, 5), aloneNone: five(noHealer, 0) };
    console.info(`rest-heals: five seats after a wipe (ms): ${JSON.stringify(out)}`);
    for (const v of Object.values(out)) expect(v).toBeLessThan(5 * MIN);
    // No healer keeps today's length: the foodless hero waits on the natural rest alone.
    const natural = ((99.5 - CONFIG.dungeon.rezAt) / CONFIG.zone.rest.natural) * 1000;
    expect(Math.abs(out.aloneNone - natural)).toBeLessThan(0.15 * natural + 2000);
    // A healer pays its own mana and drinks it back, and the partners eat from their own stock (#16): a break with a healer can run a little longer than a foodless hero's alone (14.5 s against 12.4 s measured), no more.
    expect(out.healNone).toBeLessThanOrEqual(out.aloneNone + 2500);
  });

  it('a break between two pulls from 60 %', () => {
    const { g, r } = runOf(DEADMINES, ['tank', 'heal', 'dps', 'dps'], 'Guerrier', 'dps', false);
    g.player.supplies.food = 0;
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    (r.fight!.combat as { over: unknown }).over = 'win';
    for (const m of r.mates) m.hp = 60;
    let t = 0;
    for (; t < 60_000 && r.mode === 'fight'; t += CONFIG.tickMs) g.step();
    let ms = 0;
    while (r.mode === 'rest' && ms < 5 * MIN) {
      g.step();
      ms += CONFIG.tickMs;
    }
    console.info(`rest-heals: between pulls from 60 %: ${(ms / 1000).toFixed(1)} s`);
    expect(ms).toBeLessThan(5 * MIN);
  });
});

