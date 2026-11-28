import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { conditionOf, creatureUnit, highestKnown, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { looseFoe } from '../../src/sim/combat/rotation.ts';
import { crowdOf } from '../../src/sim/combat/auras.ts';
import { extraSeats } from '../../src/sim/queue.ts';
import { raidSeats } from '../../src/sim/raid.ts';
import { newFight } from '../../src/sim/combat/index.ts';
import { Rng } from '../../src/sim/rng.ts';
import { fightOf, hero, mate } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The loose adds (the owner, 2026-11-24): a lone boss opens on its tank, the warlock's Banish, the druid's Hibernate and the priest's Shackle Undead
 * hold their creature types, a warrior or druid of a damage seat takes a monster no tank holds, and the raids and the ten seat more tanks.
 */

const L = 40;
/** A plain monster of a creature type that no mechanic immunity (`mech`: the spell's) spares. */
const ofType = (ctype: number, mech = 0): CreatureDef => {
  const c = Object.values(CONTENT.creatures).find((x) => x.ctype === ctype && x.rank === 'normal' && x.dmg[1] > 0 && !x.casts?.length && !x.schoolImmune && !x.auraImmune && !x.effectImmune && !(mech && ((x.mechImmune ?? 0) & (1 << (mech - 1)))));
  if (!c) throw new Error(`no creature of type ${ctype}`);
  return c;
};
const foe = (c: CreatureDef, id: string): Unit => creatureUnit(CONTENT, { ...c, dmg: [10, 12] }, L, { id });
const heldBy = (f: Fight, u: Unit): boolean => f.foes.some((x) => x.alive && crowdOf(x) && x.auras.some((a) => a.by === u.id));
const strike = (f: Fight, by: Unit, to: Unit, school: 'physical' | 'shadow', white: boolean, amount = 50): void => {
  (f as unknown as { strike: (...a: unknown[]) => number }).strike(by, to, amount, school, 0, 'hit', white, false, false);
};

describe('A lone boss opens on its tank', () => {
  it("shareTanks gives the tank the first blow's threat on a single foe", () => {
    const t = mate('Guerrier', 60, 'tank', 'Tankard');
    const d = hero('Mage', 60, 'dps', ['Frostbolt'], 'mage');
    const boss = foe(ofType(1), 'boss');
    const f = fightOf([d, t], [boss], 1);
    f.shareTanks([t]);
    expect(boss.target).toBe(t.id);
    expect(boss.threat.get(t.id)).toBe(1);
    expect(t.holds).toBe(boss.id);
  });

  it('a five-man group asks it without a hold: the threat and the target, nothing held', () => {
    const t = mate('Guerrier', 40, 'tank', 'Tankard');
    const boss = foe(ofType(1), 'boss');
    const f = fightOf([t], [boss], 1);
    f.shareTanks([t], false);
    expect(boss.threat.get(t.id)).toBe(1);
    expect(t.holds).toBeUndefined();
  });
});

describe('Crowd control by creature type', () => {
  const cases = [
    ['Démoniste', 'Banish', 3, 18],
    ['Démoniste', 'Banish', 4, 18],
    ['Druide', 'Hibernate', 1, 10],
    ['Druide', 'Hibernate', 2, 10],
    ['Prêtre', 'Shackle Undead', 6, 20],
  ] as const;

  it("the spells are `cc` conditions of the right types, on their classes' default bars", () => {
    for (const [cls, line] of cases) {
      const s = highestKnown(CONTENT, cls, line, null, 60)!;
      expect(s, line).toBeTruthy();
      expect(conditionOf(s), line).toBe('cc');
      expect(Object.values(CONTENT.classes[cls].hero!.rotations!).some((l) => l.includes(line)), line).toBe(true);
    }
    expect(highestKnown(CONTENT, 'Démoniste', 'Banish', null, 60)!.creatureTypes).toEqual([3, 4]);
    expect(highestKnown(CONTENT, 'Druide', 'Hibernate', null, 60)!.creatureTypes).toEqual([1, 2]);
    expect(highestKnown(CONTENT, 'Prêtre', 'Shackle Undead', null, 60)!.creatureTypes).toEqual([6]);
  });

  for (const [cls, line, ctype, mech] of cases) {
    it(`${line} holds a creature of type ${ctype}, never another type`, () => {
      const caster = hero(cls, L, cls === 'Druide' ? 'heal' : 'dps', [line], 'caster');
      const wrong = foe(ofType(7), 'wrong');
      const first = foe(ofType(ctype, mech), 'first');
      const target = foe(ofType(ctype, mech), 'target');
      const f = fightOf([caster], [first, wrong, target], 1);
      f.advance(6000);
      expect(crowdOf(first)).toBeNull();
      expect(crowdOf(wrong)).toBeNull();
      expect(crowdOf(target)).toBeTruthy();
      expect(heldBy(f, caster)).toBe(true);
    });

    it(`${line} spares the foe a tank holds`, () => {
      const caster = hero(cls, L, cls === 'Druide' ? 'heal' : 'dps', [line], 'caster');
      const tank = mate('Guerrier', L, 'tank', 'Tankard');
      const tank2 = mate('Paladin', L, 'tank', 'Tankette');
      const a = foe(ofType(ctype, mech), 'a');
      const b = foe(ofType(ctype, mech), 'b');
      // (The tanks share the pull before anyone first looks at the bar: `tanks`.)
      const f = newFight({ content: CONTENT, rng: new Rng(1), party: [caster, tank, tank2], foes: [a, b], log: true, tanks: { units: [tank, tank2], hold: true } });
      expect([tank.holds, tank2.holds]).toEqual([a.id, b.id]);
      f.advance(6000);
      expect(crowdOf(a)).toBeNull();
      expect(crowdOf(b)).toBeNull();
    });
  }

  it('Shackle Undead breaks on a blow; Banish does not, but its victim takes none', () => {
    const p = hero('Prêtre', L, 'dps', ['Shackle Undead'], 'p');
    const a = foe(ofType(6, 20), 'a');
    const b = foe(ofType(6, 20), 'b');
    const f = fightOf([p], [a, b], 1);
    f.advance(6000);
    const s = f.foes.find((x) => crowdOf(x))!;
    expect(s).toBeTruthy();
    strike(f, p, s, 'physical', true);
    expect(crowdOf(s)).toBeNull();

    const w = hero('Démoniste', L, 'dps', ['Banish'], 'w');
    const c = foe(ofType(3, 18), 'c');
    const d = foe(ofType(3, 18), 'd');
    const g = fightOf([w], [c, d], 1);
    g.advance(6000);
    const banished = g.foes.find((x) => crowdOf(x))!;
    expect(banished).toBeTruthy();
    const before = banished.hp;
    strike(g, w, banished, 'shadow', false, 500);
    expect(banished.hp).toBe(before);
    expect(crowdOf(banished)).toBeTruthy();
  });
});

describe("A damage seat's off-tank", () => {
  it('a monster loose on a damage dealer, held by no tank, is `looseFoe`; one a tank holds is not', () => {
    const tank = mate('Paladin', L, 'tank', 'Tankard');
    const d = hero('Mage', L, 'dps', ['Frostbolt'], 'mage');
    const a = foe(ofType(1), 'a');
    const b = foe(ofType(1), 'b');
    const f = fightOf([tank, d], [a, b], 1);
    a.target = tank.id;
    b.target = d.id;
    expect(looseFoe(f)).toBe(b);
    tank.holds = b.id;
    expect(looseFoe(f)).toBeNull();
  });

  it('a warrior in a damage seat takes the tank bar and Defensive Stance for a loose monster, and gives them back when none is loose', () => {
    const w = mate('Guerrier', 60, 'dps', 'Hothead');
    // (A mage with no spell on its bar: nothing of theirs moves the monsters' threat.)
    const dps = hero('Mage', 60, 'dps', ['Arcane Intellect'], 'mage');
    const twin = hero('Guerrier', 60, 'tank');
    const bar = w.rotation;
    const form = w.form;
    w.offTank = { rotation: twin.rotation, form: twin.form, passives: twin.formPassives?.[twin.form], posture: twin.posture, was: null };
    const big = { ...ofType(1), hp: [1e8, 1e8] as [number, number], dmg: [10, 12] as [number, number] };
    const a = creatureUnit(CONTENT, big, 60, { id: 'a' });
    const b = creatureUnit(CONTENT, big, 60, { id: 'b' });
    const tank = mate('Paladin', 60, 'tank', 'Tankard');
    const f = fightOf([w, dps, tank], [a, b], 1);
    // (The tank has the second monster; the first is loose on the mage.)
    b.target = tank.id;
    tank.holds = b.id;
    a.target = dps.id;
    f.advance(8000);
    expect(w.role).toBe('tank');
    expect(w.holds).toBe(a.id);
    expect(w.rotation).toBe(twin.rotation);
    expect(w.form).toBe(twin.form);
    expect(w.form).not.toBe(form);
    // (The next look at their bar, with the first monster down and the second the tank's: nothing is loose.)
    a.alive = false;
    b.target = tank.id;
    (f as unknown as { offTankStep: (u: Unit) => void }).offTankStep(w);
    expect(w.role).toBe('dps');
    expect(w.rotation).toBe(bar);
    expect(w.form).toBe(form);
    expect(w.holds).toBeUndefined();
  });
});

describe('More tank seats', () => {
  it('the forty seat six tanks, the twenty three, the ten of Upper Blackrock Spire three', () => {
    expect(raidSeats(40)).toEqual({ tank: 6, heal: 10, dps: 24 });
    expect(raidSeats(20)).toEqual({ tank: 3, heal: 5, dps: 12 });
    expect(CONFIG.dungeon.seats[10]).toEqual({ tank: 3, heal: 3, dps: 4 });
    const ubrs = CONTENT.dungeons.find((d) => d.size === 10)!;
    expect(extraSeats(ubrs).sort()).toEqual(['dps', 'heal', 'heal', 'tank', 'tank']);
  });
});
