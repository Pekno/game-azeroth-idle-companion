import { describe, expect, it } from 'vitest';
import { CONTENT, dj, saveWith } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { recordsSince } from '../../src/sim/combat-log.ts';
import { mateId } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { rezCastMs, rezCostPct, rezSpellOf, riseOf } from '../../src/sim/rez.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import type { ClassId, Mate, Role } from '../../src/sim/types.ts';

/* The rez casts at a dungeon's break (#618): the bodies lie until a member who knows the line raises them, several at once. */

const MIN = 60_000;
const DEADMINES = dj('dungeon:36');

type Seat = [Role, ClassId];

/** A run by hand at 58, a mage hero and four strangers of these classes, stepped to its first fight. */
function inFight(seats: readonly Seat[]): { g: Game; r: Run; mates: Mate[] } {
  const g = new Game({ content: CONTENT, seed: 1, combatLog: true, save: saveWith({ cls: 'Mage', race: 'humain', role: 'dps', level: 58, zone: 'zone:40', equipment: dollOf(CONTENT, 'Mage', 58, 'green', 'dps') }) });
  const mates = seats.map(([role, cls]) => Object.assign(newMember(g, g.rng.queue, role, true), { cls, level: 58, mastery: 50, traits: [] }));
  g.run = createRun(g, DEADMINES, 778, [meMate(g, 'dps'), ...mates], false, null, []);
  g.run.incidents = [];
  g.mode = 'dungeon';
  const r = g.run;
  for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
  expect(r.mode).toBe('fight');
  return { g, r, mates };
}

/** The pull is won on the spot with `down` lying; steps to the break. */
function winWithDown(g: Game, r: Run, down: readonly Mate[]): void {
  for (const m of down) {
    const u = r.fight!.combat.units.get(mateId(m))!;
    u.hp = 0;
    u.alive = false;
    m.hp = 0;
  }
  (r.fight!.combat as { over: unknown }).over = 'win';
  for (let t = 0; t < 5 * MIN && r.mode !== 'rest'; t += CONFIG.tickMs) g.step();
  expect(r.mode).toBe('rest');
}

const said = (g: Game): string[] =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join('')] : []));

const unit = (r: Run, m: Mate) => r.fight!.combat.units.get(mateId(m))!;

/** Steps the break to its end; returns how long it lasted and the ms at which each body stood. */
function rest(g: Game, r: Run, bodies: readonly Mate[], onStand: (m: Mate) => void = () => {}): { ms: number; stood: number[] } {
  let ms = 0;
  const stood: number[] = bodies.map(() => -1);
  while (r.mode === 'rest' && ms < 5 * MIN) {
    g.step();
    ms += CONFIG.tickMs;
    bodies.forEach((m, k) => {
      if (stood[k] >= 0 || m.hp <= 0) return;
      stood[k] = ms;
      onStand(m);
    });
  }
  expect(ms).toBeLessThan(5 * MIN);
  return { ms, stood };
}

describe('the rez at a dungeon’s break', () => {
  it('a priest raises the tank: the break lasts at least the cast, the priest pays, the tank rises with the rank’s amounts', () => {
    const { g, r, mates } = inFight([['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Mage'], ['dps', 'Voleur']]);
    const [tank, priest] = mates;
    said(g);
    winWithDown(g, r, [tank]);
    expect(tank.hp).toBe(0);
    const spell = rezSpellOf(g, priest)!;
    const u = unit(r, priest);
    const ms = rezCastMs(u, spell);
    const cost = rezCostPct(g, priest, u, spell);
    const rise = riseOf(unit(r, tank), spell);
    priest.mana = 100;
    let paid = 0;
    let mana = priest.mana;
    let risen = { hp: 0, mana: 0 };
    let landed = false;
    let t = 0;
    while (!landed && t < 2 * ms) {
      mana = priest.mana;
      g.step();
      t += CONFIG.tickMs;
      if (tank.hp > 0) {
        landed = true;
        paid = mana - priest.mana;
        risen = { hp: tank.hp, mana: tank.mana };
      }
    }
    expect(landed).toBe(true);
    expect(Math.abs(t - ms)).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    expect(cost).toBeGreaterThan(0);
    // (Within a tick of regeneration.)
    expect(paid).toBeCloseTo(cost, 0);
    expect(rise.hp).toBeLessThan(100);
    // (The tank's own tick of food may already have landed on them.)
    expect(risen.hp).toBeGreaterThanOrEqual(rise.hp);
    expect(risen.hp).toBeLessThan(rise.hp + 1);
    expect(risen.mana).toBeCloseTo(rise.mana, 0);
    const lines = said(g);
    expect(lines).toContain(`${priest.name} lance Résurrection sur ${tank.name} (10 s).`);
    expect(lines).toContain(`${tank.name} se relève.`);
    expect(recordsSince(g.combat, r.restSeq).some((x) => x.kind === 'cast' && x.by === mateId(priest) && x.to === mateId(tank) && x.spell === spell.id)).toBe(true);
    rest(g, r, []);
    expect(r.mode).not.toBe('rest');
  });

  it('two bodies, a priest and a shaman: the two casts run at the same time', () => {
    const { g, r, mates } = inFight([['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Chaman'], ['dps', 'Voleur']]);
    const [tank, priest, shaman, rogue] = mates;
    winWithDown(g, r, [tank, rogue]);
    priest.mana = 100;
    shaman.mana = 100;
    g.step();
    const casts = r.mends.filter((x) => x.rez);
    expect(casts.map((x) => x.by)).toEqual([priest, shaman]);
    expect(new Set(casts.map((x) => x.to))).toEqual(new Set([tank, rogue]));
    const { stood } = rest(g, r, [tank, rogue]);
    // Both stand within one cast of each other: not one after the other.
    expect(Math.max(...stood)).toBeLessThan(Math.max(...casts.map((x) => x.ms)) + 1000);
  });

  it('a rezzer short of mana drinks first, and the chat says so once', () => {
    const { g, r, mates } = inFight([['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Mage'], ['dps', 'Voleur']]);
    const [tank, priest] = mates;
    winWithDown(g, r, [tank]);
    priest.mana = 0;
    said(g);
    rest(g, r, [tank]);
    expect(said(g).filter((l) => l === `${priest.name} boit avant de lancer Résurrection.`)).toHaveLength(1);
    expect(tank.hp).toBeGreaterThan(0);
  });

  it('a rezzer with nothing to drink waits, and the chat says nothing of a drink', () => {
    const { g, r, mates } = inFight([['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Mage'], ['dps', 'Voleur']]);
    const [tank, priest] = mates;
    winWithDown(g, r, [tank]);
    priest.mana = 0;
    priest.stock = { food: 0, drink: 0 };
    delete priest.meal;
    said(g);
    rest(g, r, [tank]);
    const lines = said(g);
    expect(lines).toContain(`${priest.name} lance Résurrection sur ${tank.name} (10 s).`);
    expect(lines.filter((l) => l.includes('boit avant'))).toHaveLength(0);
  });

  it('with nobody who raises, the fallen come back from the entrance at once', () => {
    const { g, r, mates } = inFight([['tank', 'Guerrier'], ['heal', 'Voleur'], ['dps', 'Mage'], ['dps', 'Voleur']]);
    const [tank] = mates;
    said(g);
    winWithDown(g, r, [tank]);
    expect(tank.hp).toBeGreaterThanOrEqual(CONFIG.dungeon.rezAt);
    expect(said(g)).toContain(`${tank.name} revient de l’entrée.`);
  });

  it('after a wipe everyone stands at rezAt, with no rez cast', () => {
    const { g, r } = inFight([['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Chaman'], ['dps', 'Voleur']]);
    (r.fight!.combat as { over: unknown }).over = 'wipe';
    for (let t = 0; t < 10 * MIN && r.mode !== 'rest'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('rest');
    for (const m of r.mates) expect(m.hp, m.name).toBe(CONFIG.dungeon.rezAt);
    expect(r.mends.some((x) => x.rez)).toBe(false);
  });
});
