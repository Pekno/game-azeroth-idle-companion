import { describe, expect, it } from 'vitest';
import { conditionOf } from '../../src/sim/combat/rotation.ts';
import { newFight, type Fight, type FightOptions, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { totemDrops } from '../../src/sim/totems.ts';
import { createRun, startFight } from '../../src/sim/run.ts';
import type { Mate } from '../../src/sim/types.ts';
import { dungeonById } from '../../src/content/index.ts';
import { spellFx } from '../../src/render/spell-fx.ts';
import { conditionText, cooldownOf } from '../../src/ui/spell-text.ts';
import { CONTENT, dj } from './helpers/content.ts';
import { dummy, mate, rotationFor } from './helpers/combat.ts';
import { dollOf } from './helpers/gear.ts';

/*
 * The battle rez, as Classic has it (sim/battle-rez.ts): no limit but each caster's own cooldown, which carries from a fight to
 * the next, and a stranger arrives ready (#64). A druid of any role casts Rebirth on a fallen tank, else a healer, else the
 * fallen DPS who dealt the most; a warlock lays one Soulstone at a time before the pull, and its holder stands by themselves. What a
 * unit does (its blows, its regen, its posture) starts again with it.
 */

const REBIRTH = [20484, 20739, 20742, 20747, 20748];
const REBIRTH_30 = 20739;
const STONE_30 = 20752;
const COOLDOWN = CONFIG.combat.rezCooldownMs;

const rezFight = (party: Unit[], foes: Unit[] = [dummy(30)], o: Partial<FightOptions> = {}, seed = 1): Fight =>
  newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log: true, logMax: 1_000_000, ...o });

/** A fight that carries a caster's cooldown or a stone from the last ones. */
const carrying = (cooldowns: Array<[string, number]>, stones: Array<[string, { spell: number; by: string; left: number }]> = []): Partial<FightOptions> =>
  ({ carried: { cooldowns: new Map(cooldowns), stones: new Map(stones) } });

/** A unit dies now, as a blow would have it. */
const kill = (f: Fight, u: Unit): void => (f as unknown as { fall(x: Unit, by: Unit | null): void }).fall(u, null);

/** The monsters turn to one unit (a druid holding a monster does not cast Rebirth, so the one who falls is not the druid's to carry). The druid roots them, and a rooted monster whose victim is out of reach strikes the highest-threat unit at it, so the unit also gets the top threat. */
const turnTo = (f: Fight, u: Unit): void => f.foes.forEach((x) => { x.target = u.id; x.threat.set(u.id, 1e9); });

const rezzes = (f: Fight) => f.log.filter((r) => r.kind === 'rez');
const rebirths = (f: Fight) => f.log.filter((r) => r.kind === 'cast' && REBIRTH.includes(r.spell));
const stoneOn = (u: Unit) => u.auras.find((a) => a.kind === 'soulstone');
const say = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((x) => (typeof x === 'string' ? x : '')).join('')] : []));

/** A druid healer, a warrior tank, a paladin healer and two DPS at 30 against a target that never hits back. */
function group() {
  const druid = mate('Druide', 30, 'heal', 'Racinelle');
  const tank = mate('Guerrier', 30, 'tank', 'Bouclidur');
  const heal = mate('Prêtre', 30, 'heal', 'Lumifoi');
  const mage = mate('Mage', 30, 'dps', 'Pyrofou');
  const rogue = mate('Voleur', 30, 'dps', 'Lamenoire');
  return { druid, tank, heal, mage, rogue, party: [druid, tank, heal, mage, rogue] };
}

describe('Rebirth in the world', () => {
  it('is the druid’s line, with the dump’s ranks: 2 s, its life and mana, 85 % of the base mana', () => {
    const line = CONTENT.classSpells['Druide'].lines.find((l) => l.line === 'Rebirth')!;
    expect(line.fr).toBe('Renaissance');
    expect(line.ranks.map((r) => [r.id, r.level])).toEqual([[20484, 20], [20739, 30], [20742, 40], [20747, 50], [20748, 60]]);
    expect(REBIRTH.map((id) => CONTENT.spells[id].effects)).toEqual(
      [[400, 700], [750, 1200], [1100, 1700], [1600, 2200], [2200, 2800]].map(([hp, mana]) => [{ kind: 'resurrect', hp, mana }]),
    );
    const s = CONTENT.spells[REBIRTH_30];
    expect(s).toMatchObject({ castMs: 2000, costPct: 85, categoryMs: 1800000 });
    expect(conditionOf(s)).toBe('rez');
    expect(conditionText('rez')).toContain('sinon un soigneur');
  });

  it('its cooldown is Classic’s, the dump’s 30 min, what the tooltip says', () => {
    expect(COOLDOWN).toBe(CONTENT.spells[REBIRTH_30].categoryMs);
    expect(COOLDOWN).toBe(CONTENT.spells[STONE_30].categoryMs);
    expect(cooldownOf(CONTENT.spells[REBIRTH_30])).toBe(COOLDOWN);
  });

  it('is on the three druid bars from 20, the school’s healer pose over the cast', () => {
    for (const role of ['tank', 'dps', 'heal'] as const) {
      expect(rotationFor('Druide', role, 19).some((r) => r.line === 'Rebirth')).toBe(false);
      expect(rotationFor('Druide', role, 20)[0].line).toBe('Rebirth');
    }
    expect(CONTENT.roleClasses.dps).toContain('Druide');
    expect(spellFx(CONTENT.spells[REBIRTH_30], { kind: 'cast' }, undefined)).toMatchObject({ family: 'heal', flightMs: 0 });
  });
});

describe('Rebirth in a fight', () => {
  it('brings the fallen tank back: 2 s of cast, the rank’s life and mana, then that druid’s cooldown', () => {
    const { druid, tank, party } = group();
    const stood: Array<[string, string]> = [];
    const f = rezFight(party, [dummy(30)], { onRez: (u, by) => stood.push([u.name, by.name]) });
    f.advance(1000);
    kill(f, tank);
    f.advance(30_000);
    const [cast] = rebirths(f);
    expect(cast).toMatchObject({ by: druid.id, to: tank.id, spell: REBIRTH_30 });
    const [rez] = rezzes(f);
    expect(rez).toMatchObject({ by: druid.id, to: tank.id, spell: REBIRTH_30, amount: 750 });
    expect(rez.t - cast.t).toBe(2000);
    expect(tank.alive).toBe(true);
    expect(stood).toEqual([[tank.name, druid.name]]);
    expect(druid.catCds.get(CONTENT.spells[REBIRTH_30].category!)).toBe(cast.t + COOLDOWN);
    // It fell again: that druid is on cooldown, and there is no other.
    kill(f, tank);
    f.advance(60_000);
    expect(tank.alive).toBe(false);
    expect(rezzes(f)).toHaveLength(1);
  });

  it('a druid tank who holds the monster does not cast it', () => {
    const druid = mate('Druide', 30, 'tank', 'Racinelle');
    const heal = mate('Prêtre', 30, 'heal', 'Lumifoi');
    const mage = mate('Mage', 30, 'dps', 'Pyrofou');
    const foe = dummy(30);
    const f = rezFight([druid, heal, mage], [foe]);
    f.advance(3000);
    foe.target = druid.id; // (the premise: the bear holds it)
    kill(f, heal);
    f.advance(33_000);
    expect(rebirths(f)).toEqual([]);
    // The monster turns to the mage: the druid lets go of it and the Rebirth lands.
    foe.target = mage.id;
    f.advance(43_000);
    expect(rebirths(f).map((r) => r.by)).toEqual([druid.id]);
    expect(heal.alive).toBe(true);
  });

  it('an off-tank druid nobody targets still casts it', () => {
    const tank = mate('Guerrier', 30, 'tank', 'Bouclidur');
    const druid = mate('Druide', 30, 'tank', 'Racinelle');
    const heal = mate('Prêtre', 30, 'heal', 'Lumifoi');
    const foe = dummy(30);
    const f = rezFight([tank, druid, heal], [foe]);
    f.advance(3000);
    foe.target = tank.id;
    kill(f, heal);
    f.advance(13_000);
    expect(rebirths(f).map((r) => r.by)).toEqual([druid.id]);
  });

  it('has no limit in a fight but the casters’: two druids, two bodies, one each, and once the cooldown is over, again', () => {
    const { tank, heal, mage } = group();
    const a = mate('Druide', 30, 'dps', 'Griffelune');
    const b = mate('Druide', 30, 'dps', 'Sombrelys');
    const f = rezFight([a, b, tank, heal, mage]);
    kill(f, tank);
    kill(f, heal);
    f.advance(10_000);
    expect(rezzes(f).map((r) => [r.by, r.to])).toEqual([[a.id, tank.id], [b.id, heal.id]]);
    kill(f, tank);
    f.advance(COOLDOWN - 60_000);
    expect(tank.alive).toBe(false);
    f.advance(COOLDOWN + 10_000);
    expect(tank.alive).toBe(true);
    expect(rezzes(f)).toHaveLength(3);
  });

  it('a raid’s two druids cast one on the same body', () => {
    const { tank, party } = group();
    const other = mate('Druide', 30, 'heal', 'Sombrelys');
    const f = rezFight([...party, other]);
    kill(f, tank);
    f.advance(15_000);
    expect(rebirths(f)).toHaveLength(1);
    expect(rezzes(f)).toHaveLength(1);
    expect(other.catCds.size).toBe(0);
  });

  it('a druid still on cooldown from the last fights waits for it to end', () => {
    const { druid, tank, party } = group();
    const f = rezFight(party, [dummy(30)], carrying([[druid.id, 20_000]]));
    kill(f, tank);
    f.advance(19_000);
    expect(rebirths(f)).toEqual([]);
    f.advance(25_000);
    expect(tank.alive).toBe(true);
  });

  it('gives the rank’s mana to a mana class, no rage to a warrior, and pays for itself', () => {
    const { druid, tank, heal, party } = group();
    tank.pow = 40;
    const got: number[] = [];
    const f = rezFight(party, [dummy(30)], { onRez: (u) => got.push(u.hp, Math.min(750, u.stats.hpMax), u.mana) });
    const before = druid.mana;
    kill(f, heal);
    f.advance(10_000);
    expect(got[0]).toBe(got[1]);
    expect(got[2]).toBe(Math.min(1200, heal.manaMax));
    expect(druid.mana).toBeLessThan(before);
    // A warrior comes back with no rage.
    const t = group();
    const seen: number[] = [];
    const g = rezFight(t.party, [dummy(30)], { onRez: (u) => seen.push(u.pow) });
    t.tank.pow = 60;
    kill(g, t.tank);
    g.advance(10_000);
    expect(seen).toEqual([0]);
  });

  it('its posture comes back with it', () => {
    const paladin = mate('Paladin', 30, 'tank', 'Ferblanc');
    const { druid } = group();
    const aura = paladin.posture;
    expect(aura).toBeDefined();
    const f = rezFight([druid, paladin]);
    f.advance(500);
    kill(f, paladin);
    expect(paladin.auras).toEqual([]);
    f.advance(5000);
    expect(paladin.alive).toBe(true);
    expect(paladin.auras.some((a) => a.spell === aura)).toBe(true);
  });

  it('a shaman stands under the totems still up, and plants again those that ended while it lay dead', () => {
    const shaman = mate('Chaman', 30, 'heal', 'Tisseflamme');
    shaman.totemDrops = totemDrops(CONTENT, 'Chaman', 'heal', null, 30, false, { earth: 'Stoneskin Totem', water: 'Healing Stream Totem' });
    const { druid, tank } = group();
    const f = rezFight([druid, shaman, tank]);
    f.advance(100);
    turnTo(f, tank);
    f.advance(500);
    const planted = f.totems.map((t) => t.totemElement);
    expect(planted).toContain('earth');
    expect(planted).toContain('water');
    kill(f, shaman);
    expect(shaman.auras).toEqual([]);
    // The water totem's time is up while the shaman lies dead: nobody drops it again.
    const water = f.totems.find((t) => t.totemElement === 'water')!;
    (f as unknown as { onTotemEnd(t: Unit, s: unknown): void }).onTotemEnd(water, water.totemSummon);
    expect(f.totems.some((t) => t.totemElement === 'water')).toBe(false);
    const earth = f.totems.find((t) => t.totemElement === 'earth')!;
    f.advance(5000);
    expect(shaman.alive).toBe(true);
    expect(shaman.auras.some((a) => a.by === earth.id)).toBe(true);
    expect(f.totems.find((t) => t.totemElement === 'earth')).toBe(earth);
    expect(f.totems.some((t) => t.totemElement === 'water')).toBe(true);
  });

  it('goes Tank > Healer > DPS, the DPS who dealt the most first, never a pet', () => {
    // The tank over the healer.
    {
      const { tank, heal, party } = group();
      const f = rezFight(party);
      kill(f, heal);
      kill(f, tank);
      f.advance(10_000);
      expect(rezzes(f)[0].to).toBe(tank.id);
      expect(heal.alive).toBe(false);
    }
    // The healer over the DPS, whatever the tank's life.
    {
      const { heal, mage, party } = group();
      const f = rezFight(party);
      f.advance(8000);
      mage.meter.dealt = 1e6;
      kill(f, mage);
      kill(f, heal);
      f.advance(16_000);
      expect(rezzes(f)[0].to).toBe(heal.id);
    }
    // One healer of many is still a healer.
    {
      const cat = mate('Druide', 30, 'dps', 'Griffelune');
      const { tank, mage } = group();
      const hs = [mate('Prêtre', 30, 'heal', 'Lumifoi'), mate('Paladin', 30, 'heal', 'Ferblanc'), mate('Chaman', 30, 'heal', 'Tisseflamme')];
      const f = rezFight([cat, tank, mage, ...hs]);
      kill(f, mage);
      kill(f, hs[0]);
      f.advance(10_000);
      expect(rezzes(f)[0].to).toBe(hs[0].id);
    }
    // Of the DPS, the one who dealt the most.
    {
      const { mage, rogue, party } = group();
      mage.meter.dealt = 5000;
      rogue.meter.dealt = 100;
      const f = rezFight(party);
      kill(f, rogue);
      kill(f, mage);
      f.advance(15_000);
      expect(rezzes(f)[0].to).toBe(mage.id);
      expect(rogue.alive).toBe(false);
    }
    // And a DPS alone on the ground is worth it, whoever else dealt more.
    {
      const { mage, rogue, party } = group();
      mage.meter.dealt = 5000;
      rogue.meter.dealt = 100;
      const f = rezFight(party);
      kill(f, rogue);
      f.advance(15_000);
      expect(rogue.alive).toBe(true);
    }
  });

  it('leaves someone away at the keyboard where they lie', () => {
    const { tank, party } = group();
    tank.idle = true;
    const f = rezFight(party);
    kill(f, tank);
    f.advance(15_000);
    expect(rebirths(f)).toEqual([]);
  });

  it('a Rebirth cut short keeps the druid’s cooldown: it starts again', () => {
    const { druid, tank, party } = group();
    const f = rezFight(party);
    kill(f, tank);
    let at = 0;
    while (!druid.casting && at < 10_000) f.advance((at += 20));
    expect(druid.casting?.spell.id).toBe(REBIRTH_30);
    (f as unknown as { cancelCast(u: Unit): void }).cancelCast(druid);
    expect(druid.catCds.size).toBe(0);
    f.advance(at + 15_000);
    expect(rebirths(f).length).toBeGreaterThan(1);
    expect(rezzes(f)).toHaveLength(1);
    expect(tank.alive).toBe(true);
  });

  it('the whole class casts it: a bear shifts out for the cast and back after it, its rage lost', () => {
    const bear = mate('Druide', 30, 'tank', 'Ourspaisible');
    const { heal, party } = group();
    const f = rezFight([bear, ...party.filter((u) => u.cls !== 'Druide' && u.role !== 'tank')]);
    expect(bear.form).toBe('bear');
    bear.pow = 60;
    kill(f, heal);
    let at = 0;
    while (!bear.casting && at < 10_000) f.advance((at += 20));
    expect(bear.casting?.spell.id).toBe(REBIRTH_30);
    expect(bear.form).toBe('none');
    while (!heal.alive && at < 20_000) f.advance((at += 20));
    expect(heal.alive).toBe(true);
    expect(bear.form).toBe('bear');
    expect(bear.power).toBe('rage');
  });

  it('the whole class casts it: a cat too, out of its form for the cast, back in after', () => {
    const cat = mate('Druide', 30, 'dps', 'Griffelune');
    const { tank, heal } = group();
    const f = rezFight([cat, tank, heal]);
    f.advance(1000);
    expect(cat.form).toBe('cat');
    kill(f, tank);
    let at = 1000;
    while (!cat.casting?.spell.effects.some((e) => e.kind === 'resurrect') && at < 10_000) f.advance((at += 20));
    expect(cat.casting?.spell.id).toBe(REBIRTH_30);
    expect(cat.form).toBe('none');
    while (!tank.alive && at < 20_000) f.advance((at += 20));
    expect(tank.alive).toBe(true);
    expect(cat.form).toBe('cat');
  });

  it('no other class casts it, a healer or not', () => {
    const { tank, heal } = group();
    const shaman = mate('Chaman', 30, 'heal', 'Tisseflamme');
    const f = rezFight([tank, heal, shaman]);
    kill(f, tank);
    f.advance(20_000);
    expect(tank.alive).toBe(false);
  });

  it('a unit standing again fights on, with one chain of blows, whenever it fell', () => {
    for (const fellAt of [100, 700, 1500, 2300, 3100]) {
      const { tank, party } = group();
      const f = rezFight(party);
      f.advance(fellAt);
      kill(f, tank);
      let at = fellAt;
      while (!tank.alive && at < 30_000) f.advance((at += 20));
      expect(tank.alive).toBe(true);
      const from = f.now;
      f.advance(from + 30_000);
      const speed = tank.stats.mainHand!.speedMs / (1 + tank.stats.haste);
      const white = f.log.filter((r) => r.by === tank.id && r.t > from && r.spell === 0 && ['hit', 'crit', 'miss', 'dodge', 'parry', 'glance', 'block', 'crush'].includes(r.kind));
      // (A queued Heroic Strike takes a swing's place: never more swings than the weapon's speed allows, and a live chain.)
      expect(white.length).toBeLessThanOrEqual(Math.ceil(30_000 / speed) + 1);
      expect(white.length).toBeGreaterThan(0);
    }
  });

  it('does nothing when all stood: the same seed replays the same fight, on cooldown or not', () => {
    const play = (left: number) => {
      const { druid, party } = group();
      const f = rezFight(party, [dummy(30, { hp: 40_000 })], carrying(left ? [[druid.id, left]] : []), 7);
      f.run();
      return f.log.map((r) => [r.t, r.kind, r.by, r.to, r.spell, r.amount]);
    };
    expect(play(COOLDOWN)).toEqual(play(0));
  });
});

describe('the warlock’s Soulstone in a fight', () => {
  const warlock = (name = 'Grimval') => mate('Démoniste', 30, 'dps', name);

  it('is the warlock’s line, with the dump’s ranks: the stone’s life and mana, its 30 min, from 18', () => {
    const line = CONTENT.classSpells['Démoniste'].lines.find((l) => l.line === 'Create Soulstone')!;
    expect(line.fr).toBe('Pierre d’âme');
    expect(line.ranks.map((r) => [r.id, r.level])).toEqual([[693, 18], [20752, 30], [20755, 40], [20756, 50], [20757, 60]]);
    expect(line.ranks.map((r) => CONTENT.spells[r.id].effects)).toEqual(
      [[400, 700], [750, 1200], [1100, 1700], [1600, 2200], [2200, 2800]].map(([hp, misc]) => [{ kind: 'aura', aura: 'soulstone', target: 'ally', min: hp, max: hp, perLevel: 0, misc }]),
    );
    expect(CONTENT.spells[STONE_30].durationMs).toBe(1_800_000);
    expect(conditionOf(CONTENT.spells[STONE_30])).toBe('stone');
    expect(rotationFor('Démoniste', 'dps', 17).some((r) => r.line === 'Create Soulstone')).toBe(false);
    expect(rotationFor('Démoniste', 'dps', 18)[0].line).toBe('Create Soulstone');
  });

  it('is on the tank at the pull, laid out of combat: no cast, no mana, no time; then its warlock’s cooldown', () => {
    const lock = warlock();
    const { tank, heal, mage } = group();
    const laid: Array<[string, string]> = [];
    const f = rezFight([lock, tank, heal, mage], [dummy(30)], { onStone: (h, by) => laid.push([h.name, by.name]) });
    expect(stoneOn(tank)).toMatchObject({ id: STONE_30, by: lock.id, amount: 750, misc: 1200 });
    expect(laid).toEqual([[tank.name, lock.name]]);
    expect(lock.catCds.get(831)).toBe(COOLDOWN);
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === STONE_30)).toEqual([]);
    expect(f.log.filter((r) => r.kind === 'gain' && r.spell === STONE_30)).toHaveLength(1);
    // The same warlock already on cooldown opens with the same mana and the same first spell: it cost nothing.
    const other = group();
    const free = warlock();
    rezFight([free, other.tank, other.heal, other.mage], [dummy(30)], carrying([[free.id, 60_000]]));
    expect(stoneOn(other.tank)).toBeUndefined();
    expect(lock.mana).toBe(free.mana);
    expect(lock.casting?.spell.id).toBe(free.casting?.spell.id);
    [heal, mage, lock].forEach((u) => expect(stoneOn(u)).toBeUndefined());
  });

  it('goes Tank > Healer, then the warlock, then a DPS, never to someone away; alone, to nobody', () => {
    {
      const lock = warlock();
      const { tank, heal } = group();
      tank.idle = true;
      rezFight([lock, tank, heal]);
      expect(stoneOn(tank)).toBeUndefined();
      expect(stoneOn(heal)).toBeDefined();
    }
    {
      const lock = warlock();
      const { mage } = group();
      rezFight([lock, mage]);
      expect(stoneOn(lock)).toBeDefined();
    }
    {
      // A solo warlock's fall is the wipe: their stone would stand nobody up.
      const lock = warlock();
      rezFight([lock]);
      expect(stoneOn(lock)).toBeUndefined();
      expect(lock.catCds.size).toBe(0);
    }
  });

  it('each warlock lays their own: two warlocks, the tank and the healer', () => {
    const a = warlock();
    const b = warlock('Cendrine');
    const { tank, heal } = group();
    rezFight([a, b, tank, heal]);
    expect(stoneOn(tank)?.by).toBe(a.id);
    expect(stoneOn(heal)?.by).toBe(b.id);
  });

  it('one stone per warlock: with one of theirs out, off cooldown or not, they lay no other', () => {
    const lock = warlock();
    const { tank, heal, mage } = group();
    const f = rezFight([lock, tank, heal, mage], [dummy(30)], carrying([], [[tank.id, { spell: STONE_30, by: lock.id, left: 40_000 }]]));
    f.advance(20_000);
    expect([tank, heal, mage, lock].filter((u) => stoneOn(u)).map((u) => u.name)).toEqual([tank.name]);
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === STONE_30)).toEqual([]);
    // Another warlock's stone doesn't hold them back.
    const other = warlock('Cendrine');
    const g = group();
    rezFight([other, g.tank, g.heal], [dummy(30)], carrying([], [[g.tank.id, { spell: STONE_30, by: lock.id, left: 40_000 }]]));
    expect(stoneOn(g.heal)?.by).toBe(other.id);
  });

  it('a stone laid in the last fights is still on its holder, for what is left of it; its warlock waits', () => {
    const lock = warlock();
    const { tank, heal } = group();
    const f = rezFight([lock, tank, heal], [dummy(30)], carrying([[lock.id, 60_000]], [[tank.id, { spell: STONE_30, by: lock.id, left: 40_000 }]]));
    expect(stoneOn(tank)).toMatchObject({ id: STONE_30, by: lock.id, until: 40_000, amount: 750, misc: 1200 });
    expect(stoneOn(heal)).toBeUndefined();
    f.advance(41_000);
    expect(stoneOn(tank)).toBeUndefined();
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === STONE_30)).toEqual([]);
    // Its warlock's cooldown over, a new one, cast in the fight.
    f.advance(120_000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === STONE_30)).toHaveLength(1);
    expect(stoneOn(tank)).toBeDefined();
  });

  it('its holder stands by themselves after the wait, with the stone’s life and mana, and only once', () => {
    const lock = warlock();
    const { tank, heal } = group();
    const stood: Array<[string, string]> = [];
    const got: number[] = [];
    const f = rezFight([lock, tank, heal], [dummy(30)], {
      onRez: (u, by) => {
        stood.push([u.name, by.name]);
        got.push(u.hp, Math.min(750, u.stats.hpMax));
      },
    });
    f.advance(1000);
    kill(f, tank);
    expect(stoneOn(tank)).toBeUndefined();
    expect(tank.rising).toBe(true);
    f.advance(1000 + CONFIG.combat.soulstoneMs - 20);
    expect(tank.alive).toBe(false);
    f.advance(1000 + CONFIG.combat.soulstoneMs);
    expect(tank.alive).toBe(true);
    expect(tank.rising).toBe(false);
    expect(got[0]).toBe(got[1]);
    expect(rezzes(f)).toHaveLength(1);
    expect(rezzes(f)[0]).toMatchObject({ by: tank.id, to: tank.id, spell: STONE_30 });
    expect(stood).toEqual([[tank.name, tank.name]]);
    // It fell again: no stone left.
    kill(f, tank);
    f.advance(60_000);
    expect(tank.alive).toBe(false);
    expect(rezzes(f)).toHaveLength(1);
  });

  it('works with its warlock dead; no druid begins a Rebirth on who is about to stand, and each keeps their own cooldown', () => {
    const lock = warlock();
    const cat = mate('Druide', 30, 'dps', 'Griffelune');
    const { tank, heal, mage } = group();
    const f = rezFight([lock, cat, tank, heal, mage]);
    f.advance(500);
    kill(f, lock);
    kill(f, tank);
    f.advance(500 + CONFIG.combat.soulstoneMs + 100);
    expect(tank.alive).toBe(true);
    expect(rebirths(f).filter((r) => r.to === tank.id)).toEqual([]);
    // The druid, untouched by the stone, turns to the warlock.
    f.advance(15_000);
    expect(lock.alive).toBe(true);
    expect(rebirths(f).map((r) => r.to)).toEqual([lock.id]);
  });

  it('nobody stands from a wipe', () => {
    const lock = warlock();
    const { heal } = group();
    const f = rezFight([lock, heal]);
    expect(stoneOn(heal)).toBeDefined();
    f.advance(500);
    kill(f, lock);
    kill(f, heal);
    expect(f.over).toBe('wipe');
    f.advance(500 + CONFIG.combat.soulstoneMs + 100);
    expect(heal.alive).toBe(false);
    expect(rezzes(f)).toEqual([]);
  });

  it('a foe-side warlock (the PvP’s) lays none', () => {
    const lock = warlock();
    lock.side = 'foe';
    const { tank, heal } = group();
    rezFight([tank, heal], [lock]);
    [lock, tank, heal].forEach((u) => expect(stoneOn(u)).toBeUndefined());
  });

  it('the screen’s helper puts nothing on anyone (a prebuff-only fight)', () => {
    const lock = warlock();
    const { tank } = group();
    rezFight([lock, tank], [], { prebuffOnly: true });
    expect(stoneOn(tank)).toBeUndefined();
  });
});

describe('the cooldowns from a fight to the next, in a run', () => {
  /** A level-30 run of the Deadmines: the hero (a warrior tank) and four others of these classes, no incident. */
  function run(classes: [string, string, string, string], seed = 1) {
    const save = { ...defaultSave(CONTENT), settings: { ...defaultSave(CONTENT).settings, autoTravel: false }, level: 30, zone: 'zone:40', cls: 'Guerrier', role: 'tank', equipment: dollOf(CONTENT, 'Guerrier', 30, 'green', 'tank') };
    const g = new Game({ content: CONTENT, seed, save: save as never });
    const mates: Mate[] = [meMate(g, 'tank'), newMember(g, g.rng.queue, 'heal', true), newMember(g, g.rng.queue, 'dps', true), newMember(g, g.rng.queue, 'dps', true), newMember(g, g.rng.queue, 'dps', true)];
    for (const m of mates) {
      m.traits = [];
      m.level = 30;
    }
    classes.forEach((c, i) => (mates[i + 1].cls = c));
    const dungeon = dungeonById(CONTENT, dj('dungeon:36').id);
    g.run = createRun(g, dungeon, 777 + seed, mates, false);
    g.run.incidents = [];
    g.mode = 'dungeon';
    return { g, r: g.run, mates };
  }
  /** A pull of that run's boss whose foes never die. */
  function pull(g: Game) {
    const r = g.run!;
    const node = r.map.route.find((n) => n.t === 'boss')!;
    r.i = r.map.route.indexOf(node);
    startFight(g, node);
    for (const id of r.fight!.foeIds) {
      const foe = r.fight!.combat.units.get(id)!;
      foe.base.hpMax = foe.stats.hpMax = foe.hp = 1e7;
    }
    return r.fight!;
  }

  it('has the druid bring the hero back: the line, the Mate’s life, the count, the death’s price paid each time', () => {
    const { g, r, mates } = run(['Druide', 'Mage', 'Mage', 'Mage']);
    const f = pull(g);
    const hero = f.combat.units.get('hero')!;
    g.step();
    g.takeEvents();
    const dur0 = r.repairs;
    kill(f.combat, hero);
    turnTo(f.combat, f.combat.units.get(`m:${mates[2].name}`)!);
    const paid = r.repairs - dur0;
    expect(paid).toBeGreaterThan(0);
    expect(mates[0].hp).toBe(0);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    g.step();
    expect(mates[0].hp).toBeGreaterThan(0);
    expect(r.rezzes).toBe(1);
    expect(say(g).filter((l) => l.includes('Renaissance'))).toEqual([`${mates[1].name} te ressuscite en plein combat (Renaissance).`]);
    kill(f.combat, hero);
    expect(f.heroDeath).toBeGreaterThan(paid);
  });

  it('a druid who rezzed is still on cooldown in the next pull, and ready again 30 min of game time after', () => {
    const { g, mates } = run(['Druide', 'Mage', 'Mage', 'Mage']);
    const first = pull(g);
    const hero = first.combat.units.get('hero')!;
    kill(first.combat, hero);
    turnTo(first.combat, first.combat.units.get(`m:${mates[2].name}`)!);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    const id = `m:${mates[1].name}`;
    const ready = g.battleRez.ready.get(id)!;
    expect(ready).toBeGreaterThan(g.time);
    expect(ready).toBeLessThanOrEqual(g.time + COOLDOWN);
    // The next pull is a new engine: the druid still waits.
    const next = pull(g);
    const druid = next.combat.units.get(id)!;
    expect(druid.catCds.get(26)).toBe(ready - g.time);
    const again = next.combat.units.get('hero')!;
    kill(next.combat, again);
    for (let t = 0; t < 10_000; t += CONFIG.tickMs) g.step();
    expect(again.alive).toBe(false);
    // 30 min on, the pull after that has them ready.
    g.time = ready;
    const later = pull(g);
    expect(later.combat.units.get(id)!.catCds.get(26)).toBeUndefined();
  });

  it('a stranger first seen arrives ready, and is on cooldown only once they cast', () => {
    const { g, mates } = run(['Druide', 'Mage', 'Mage', 'Mage']);
    const id = `m:${mates[1].name}`;
    const f = pull(g);
    expect(g.battleRez.ready.has(id)).toBe(false);
    expect(f.combat.units.get(id)!.catCds.get(26)).toBeUndefined();
    const hero = f.combat.units.get('hero')!;
    kill(f.combat, hero);
    turnTo(f.combat, f.combat.units.get(`m:${mates[2].name}`)!);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    const at = g.battleRez.ready.get(id)!;
    expect(at).toBeLessThanOrEqual(g.time + COOLDOWN);
    expect(at).toBeGreaterThan(g.time + COOLDOWN - 2_000 - 20_000);
  });

  it('a stranger warlock lays a stone at the first pull', () => {
    const { g } = run(['Prêtre', 'Démoniste', 'Mage', 'Mage']);
    const rez = g.rng.rez.state;
    const f = pull(g);
    expect(f.combat.units.get('hero')!.auras.some((a) => a.kind === 'soulstone')).toBe(true);
    expect(g.rng.rez.state).toBe(rez);
  });

  it('a guild member or the companion is ready like a stranger, and the warlock’s stone costs a whole cooldown', () => {
    const { g, mates } = run(['Druide', 'Démoniste', 'Mage', 'Mage']);
    mates[1].guild = true;
    mates[2].comp = true;
    pull(g);
    expect(g.battleRez.ready.has(`m:${mates[1].name}`)).toBe(false);
    // (The warlock laid their stone: that cooldown is one they earned, a whole one.)
    expect(g.battleRez.ready.get(`m:${mates[2].name}`)).toBe(g.time + COOLDOWN);
  });

  it('a warlock whose stone is on someone out of this fight is held back, off cooldown or not', () => {
    const { g, mates } = run(['Prêtre', 'Démoniste', 'Mage', 'Mage']);
    const id = `m:${mates[2].name}`;
    g.battleRez.stones.set('m:Ailleurs', { spell: STONE_30, by: id, until: g.time + 100_000 });
    const f = pull(g);
    expect(f.combat.party.flatMap((u) => u.auras).filter((a) => a.kind === 'soulstone')).toEqual([]);
    expect(f.combat.units.get(id)!.catCds.get(831)).toBe(100_000);
  });

  it('a stone stays on its holder from a pull to the next, stands them up with its line, and its warlock waits 30 min for the next', () => {
    const { g, r, mates } = run(['Prêtre', 'Démoniste', 'Mage', 'Mage']);
    const lock = `m:${mates[2].name}`;
    const first = pull(g);
    const laidAt = g.time;
    expect(first.combat.units.get('hero')!.auras.some((a) => a.kind === 'soulstone')).toBe(true);
    expect(g.battleRez.stones.get('hero')).toMatchObject({ by: lock, until: laidAt + 1_800_000 });
    expect(g.battleRez.ready.get(lock)).toBe(laidAt + COOLDOWN);
    // The next pull: the same stone, for what is left of it, and nothing new from the warlock.
    g.time += 60_000;
    const next = pull(g);
    const hero = next.combat.units.get('hero')!;
    const held = hero.auras.find((a) => a.kind === 'soulstone')!;
    expect(held.until).toBe(1_800_000 - 60_000);
    expect(next.combat.party.flatMap((u) => u.auras).filter((a) => a.kind === 'soulstone')).toHaveLength(1);
    g.step();
    g.takeEvents();
    kill(next.combat, hero);
    expect(g.battleRez.stones.has('hero')).toBe(false);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    expect(r.rezzes).toBe(1);
    expect(say(g).filter((l) => l.includes('Pierre d’âme'))).toEqual(['Tu te relèves en plein combat (Pierre d’âme).']);
    // The one after: no stone, the warlock still waiting; 30 min after it was laid, a new one.
    const third = pull(g);
    expect(third.combat.party.flatMap((u) => u.auras).filter((a) => a.kind === 'soulstone')).toEqual([]);
    g.time = laidAt + COOLDOWN;
    const fourth = pull(g);
    expect(fourth.combat.units.get('hero')!.auras.some((a) => a.kind === 'soulstone')).toBe(true);
  });
});

describe('the battle rez on the road', () => {
  /** A hero with a partner of that class on the road, a fight under way against monsters that never die. */
  function zone(partner: string, withTank = false) {
    const save = { ...defaultSave(CONTENT), settings: { ...defaultSave(CONTENT).settings, autoTravel: false }, level: 30, zone: 'zone:40', cls: 'Guerrier', role: 'tank', equipment: dollOf(CONTENT, 'Guerrier', 30, 'green', 'tank') };
    const g = new Game({ content: CONTENT, seed: 3, save: save as never });
    g.settings.invitePolicy = 'none';
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    const m = newMember(g, g.rng.queue, partner === 'Druide' ? 'heal' : 'dps', true);
    m.cls = partner;
    m.traits = [];
    m.level = 30;
    g.group.push(m);
    // (A tank beside the partner: the monsters turn to them, as a druid holding a monster does not cast Rebirth; a group of two leaves the druid the one they strike.)
    if (withTank) {
      const tank = newMember(g, g.rng.queue, 'tank', true);
      tank.cls = 'Guerrier';
      tank.traits = [];
      tank.level = 30;
      g.group.push(tank);
    }
    g.battleRez.ready.set(`m:${m.name}`, 0);
    for (let t = 0; t < 180_000 && g.zone.phase !== 'fight'; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('fight');
    const f = g.zone.fight!;
    for (const id of f.foeIds) {
      const foe = f.combat.units.get(id)!;
      foe.base.hpMax = foe.stats.hpMax = foe.hp = 1e7;
    }
    return { g, m, f };
  }

  it('a partner druid brings the hero back in the middle of a zone’s fight, and is on cooldown for the next', () => {
    const { g, m, f } = zone('Druide', true);
    const hero = f.combat.units.get('hero')!;
    g.step();
    g.takeEvents();
    turnTo(f.combat, [...f.combat.units.values()].find((u) => u.id.startsWith('m:') && u.id !== `m:${m.name}`)!);
    kill(f.combat, hero);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    expect(g.zone.phase).toBe('fight');
    g.step();
    expect(g.group[0].hp).toBeGreaterThan(0);
    expect(say(g).filter((l) => l.includes('Renaissance'))).toEqual([`${m.name} te ressuscite en plein combat (Renaissance).`]);
    expect(g.battleRez.ready.get(`m:${m.name}`)).toBeGreaterThan(g.time);
  });

  it('a partner warlock’s stone is on the hero in a zone’s fight, and stands them up', () => {
    const { g, f } = zone('Démoniste');
    const hero = f.combat.units.get('hero')!;
    expect(hero.auras.some((a) => a.kind === 'soulstone')).toBe(true);
    g.step();
    g.takeEvents();
    kill(f.combat, hero);
    for (let t = 0; t < 20_000 && !hero.alive; t += CONFIG.tickMs) g.step();
    expect(hero.alive).toBe(true);
    expect(say(g).filter((l) => l.includes('Pierre d’âme'))).toEqual(['Tu te relèves en plein combat (Pierre d’âme).']);
  });
});
