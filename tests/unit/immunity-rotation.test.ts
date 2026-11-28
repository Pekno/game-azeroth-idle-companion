import { describe, expect, it } from 'vitest';
import type { CreatureDef, SpellDef } from '../../src/content/types.ts';
import { SCHOOLS } from '../../src/content/types.ts';
import { creatureUnit, type Fight, type Resolved, type Unit } from '../../src/sim/combat/index.ts';
import { pickTarget } from '../../src/sim/combat/rotation.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { CONTENT } from './helpers/content.ts';
import { fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';

/*
 * Not casting into an immunity (issues #134 and #139): a hostile spell is not cast at a target that would refuse it, by the same rule for the hero, a
 * partner, a pet and an enemy player. A creature's own masks are known at once, an immunity aura only `reactMs` (the unit's mastery) after it landed.
 * With another foe that would take the spell it goes there, else the unit holds it; it casts again when the immunity is over.
 */

const bitOf = (mech: number): number => 1 << (mech - 1);
const schoolBit = (s: string): number => 1 << SCHOOLS.indexOf(s as never);
const foeWith = (mech = 0, school = 0, id = 'foe'): Unit => creatureUnit(CONTENT, { ...plainCreature(60), hp: [1e8, 1e8], mechImmune: mech || undefined, schoolImmune: school || undefined } as CreatureDef, 60, { id });
const entry = (u: Unit, line: string): Resolved => {
  const r = u.rotation.find((x) => x.spell.line === line || x.spell.name === line);
  if (!r) throw new Error(`no ${line} on the bar`);
  return r;
};
/** An instant bolt of a school that costs nothing: a bar that casts at each global cooldown. */
const bolt = (school: 'fire' | 'frost' | 'shadow' = 'frost'): Resolved => {
  const base = rankOf('Mage', school === 'fire' ? 'Fireball' : 'Frostbolt');
  const spell: SpellDef = { ...base, castMs: 0, cost: 0, cooldownMs: 0, gcdMs: 1500, effects: base.effects.filter((e) => e.kind === 'damage') };
  return { line: 'bolt', spell, cond: 'always' };
};

const HOJ = rankOf('Paladin', 'Hammer of Justice');
const KICK = CONTENT.spells[1766];
const DIVINE_SHIELD_MOB = CONTENT.spells[13874];
const ICE_BLOCK = CONTENT.spells[11958];

describe('a unit does not press a spell the target would refuse', () => {
  // (A fight's first look at the bars casts at once: what was cast is read from the fight, not asked of `pickTarget` afterwards.)
  const stunned = (u: Unit): boolean => u.auras.some((x) => x.kind === 'stun');
  const casts = (f: Fight, by: string, spell: SpellDef) => f.log.filter((r) => r.kind === 'cast' && r.by === by && r.spell === spell.id);

  it('the paladin does not press Hammer of Justice at a stun-immune target, and does at a free one', () => {
    const p = hero('Paladin', 60, 'dps', ['Hammer of Justice']);
    const shut = foeWith(bitOf(12));
    const f = fightOf([p], [shut], 1);
    f.advance(f.now + 20_000);
    expect(casts(f, p.id, HOJ).length).toBe(0);
    expect(stunned(shut)).toBe(false);
    const p2 = hero('Paladin', 60, 'dps', ['Hammer of Justice']);
    const free = foeWith(0, 0, 'free');
    const g = fightOf([p2], [free], 1);
    expect(casts(g, p2.id, HOJ).length).toBe(1);
  });

  it('it turns to a second foe that would take it', () => {
    const p = hero('Paladin', 60, 'dps', ['Hammer of Justice']);
    const shut = foeWith(bitOf(12), 0, 'a');
    const free = foeWith(0, 0, 'b');
    const f = fightOf([p], [shut, free], 1);
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === HOJ.id).map((r) => r.to)).toEqual(['b']);
    expect(stunned(free)).toBe(true);
    expect(stunned(shut)).toBe(false);
    // (Nothing refused, nothing recorded: the stun was never tried on the first.)
    expect(f.log.filter((r) => r.kind === 'immune').length).toBe(0);
  });

  it('a mage turns Fireball to a second foe when the first is fire-immune, and holds when it is alone', () => {
    const m = hero('Mage', 60, 'dps', ['Fireball']);
    const r = entry(m, 'Fireball');
    const fire = foeWith(0, schoolBit('fire'), 'a');
    const free = foeWith(0, 0, 'b');
    expect(pickTarget(m, r, fightOf([m], [fire, free], 1))).toBe(free);
    expect(pickTarget(m, r, fightOf([m], [fire], 1))).toBeNull();
    // (A frost bolt at the same foe is cast.)
    const m2 = hero('Mage', 60, 'dps', ['Frostbolt']);
    expect(pickTarget(m2, entry(m2, 'Frostbolt'), fightOf([m2], [foeWith(0, schoolBit('fire'))], 1))).not.toBeNull();
  });

  it('a spell is judged on what it is cast for: Frostbolt still goes at a snare-immune foe, Kick is not pressed at an interrupt-immune caster', () => {
    const m = hero('Mage', 60, 'dps', ['Frostbolt']);
    const snare = foeWith(bitOf(11));
    expect(pickTarget(m, entry(m, 'Frostbolt'), fightOf([m], [snare], 1))).toBe(snare);

    const rogue = hero('Voleur', 60, 'dps', ['Kick']);
    expect(entry(rogue, 'Kick').cond).toBe('interrupt');
    const caster = foeWith(bitOf(26), 0, 'a');
    const plain = foeWith(0, 0, 'b');
    const fireball = rankOf('Mage', 'Fireball');
    const run = (foes: Unit[]): Fight => {
      const f = fightOf([rogue], foes, 2);
      for (const x of foes) f.castNow(x, fireball, rogue);
      f.advance(f.now + 2500);
      return f;
    };
    const f = run([caster, plain]);
    // Both cast: the kick goes to the one that can be interrupted, and none is tried on the other.
    expect(f.log.filter((r) => r.kind === 'interrupt').map((r) => r.to)).toEqual(['b']);
    expect(f.log.filter((r) => r.kind === 'immune' && r.to === 'a' && r.spell === KICK.id).length).toBe(0);
    const rogue2 = hero('Voleur', 60, 'dps', ['Kick']);
    const g = fightOf([rogue2], [foeWith(bitOf(26), 0, 'a')], 2);
    g.castNow(g.foes[0], fireball, rogue2);
    g.advance(g.now + 2500);
    expect(g.log.filter((r) => r.kind === 'interrupt').length).toBe(0);
    expect(g.log.filter((r) => r.kind === 'cast' && r.by === rogue2.id && r.spell === KICK.id).length).toBe(0);
  });

  it('an area spell is held only when nobody it would reach takes it', () => {
    const m = hero('Mage', 60, 'dps', ['Blizzard']);
    const r = m.rotation.find((x) => x.cond === 'aoe');
    if (!r) throw new Error('no area spell on the bar');
    const a = foeWith(0, schoolBit('frost'), 'a');
    const b = foeWith(0, schoolBit('frost'), 'b');
    const c = foeWith(0, 0, 'c');
    expect(pickTarget(m, r, fightOf([m], [a, b], 1))).toBeNull();
    expect(pickTarget(m, r, fightOf([m], [a, b, c], 1))).not.toBeNull();
  });

  it('a pet and an enemy player follow the same rule', () => {
    const enemy = mate('Mage', 60, 'dps', 'Zed', null, [], { side: 'foe', id: 'zed' });
    const target = hero('Mage', 60, 'dps', []);
    target.mods = undefined;
    const f = fightOf([target], [enemy], 3);
    const r = bolt('fire');
    // The hero is an ordinary unit with no mask: the bolt goes at it.
    expect(pickTarget(enemy, r, f)).toBe(target);
    // The same hero holding a mask of fire (a creature as a party member): the enemy mage holds.
    const warded = creatureUnit(CONTENT, { ...plainCreature(60), schoolImmune: schoolBit('fire') } as CreatureDef, 60, { id: 'w', side: 'party' });
    const g = fightOf([warded], [enemy], 3);
    enemy.target = warded.id;
    expect(pickTarget(enemy, r, g)).toBeNull();
  });
});

describe('an immunity aura is noticed after the unit’s reaction time', () => {
  /** Plays a Divine Shield on the foe at T, a party unit with one bolt on its bar; returns the times of the unit’s casts after T and the fade. */
  function play(mastery: number): { react: number; shieldAt: number; casts: number[]; fadeAt: number; after: number[]; fight: Fight } {
    const u = mate('Mage', 60, 'dps', 'Anya', null, [], { id: 'anya' });
    u.mastery = mastery;
    u.rotation = [bolt('frost')];
    const foe = foeWith(0, 0, 'boss');
    const f = fightOf([u], [foe], 6);
    // (The bolt is cast at 0, 1.5 s, 3 s…: the shield lands half a second before the second.)
    f.advance(1000);
    const shieldAt = f.now;
    f.castNow(foe, DIVINE_SHIELD_MOB, foe);
    f.advance(shieldAt + 14000);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === 'anya' && r.t >= shieldAt).map((r) => r.t);
    const fade = f.log.find((r) => r.kind === 'fade' && r.to === 'boss' && r.spell === DIVINE_SHIELD_MOB.id);
    const fadeAt = fade ? fade.t : Infinity;
    return { react: reactMs(u), shieldAt, casts, fadeAt, after: casts.filter((t) => t >= fadeAt), fight: f };
  }

  it('the party keeps casting until reactMs has passed, then holds, and casts again after it fades', () => {
    const o = play(50);
    expect(o.fadeAt).toBeLessThan(Infinity);
    const during = o.casts.filter((t) => t >= o.shieldAt && t < o.fadeAt);
    // The cast half a second after the shield (600 ms to notice at mastery 50) goes into it; the next ones, two seconds after, do not.
    expect(o.react).toBeGreaterThan(500);
    expect(during).toEqual([1500]);
    expect(o.fight.log.filter((r) => r.kind === 'immune' && r.by === 'anya' && r.spell !== 0).length).toBeGreaterThan(0);
    // It casts again at once when the shield is over (the end of the aura wakes it).
    expect(o.after.length).toBeGreaterThan(0);
    expect(o.after[0] - o.fadeAt).toBeLessThanOrEqual(5);
  });

  it('a unit of high mastery reacts sooner than one of low mastery', () => {
    const sharp = play(100);
    const slow = play(0);
    expect(sharp.react).toBeLessThan(slow.react);
    // The sharp one has noticed the shield (250 ms) when its next cast comes (500 ms after it), the slow one has not (960 ms).
    const n = (o: ReturnType<typeof play>): number => o.casts.filter((t) => t >= o.shieldAt && t < o.fadeAt).length;
    expect(n(sharp)).toBe(0);
    expect(n(slow)).toBe(1);
  });

  it('with another foe that takes the spell, the party turns to it once the shield is noticed', () => {
    const u = mate('Mage', 60, 'dps', 'Anya', null, [], { id: 'anya' });
    u.mastery = 100;
    u.rotation = [bolt('frost')];
    const a = foeWith(0, 0, 'a');
    const b = foeWith(0, 0, 'b');
    const f = fightOf([u], [a, b], 6);
    f.advance(f.now + 500);
    const at = f.now;
    f.castNow(a, DIVINE_SHIELD_MOB, a);
    f.advance(at + 6000);
    const late = f.log.filter((r) => r.kind === 'cast' && r.by === 'anya' && r.t >= at + reactMs(u) + 1500);
    expect(late.length).toBeGreaterThan(2);
    expect(late.every((r) => r.to === 'b')).toBe(true);
  });

  it('an enemy player follows the same rule against the hero’s Ice Block', () => {
    const me = hero('Mage', 60, 'dps', [], 'hero', {});
    const enemy = mate('Mage', 60, 'dps', 'Zed', null, [], { side: 'foe', id: 'zed' });
    enemy.mastery = 50;
    enemy.rotation = [bolt('frost')];
    const f = fightOf([me], [enemy], 8);
    f.advance(f.now + 1500);
    const at = f.now;
    f.castNow(me, ICE_BLOCK, me);
    f.advance(at + 14000);
    const fade = f.log.find((r) => r.kind === 'fade' && r.to === 'hero' && r.spell === ICE_BLOCK.id);
    expect(fade).toBeTruthy();
    const fadeAt = fade!.t;
    const during = f.log.filter((r) => r.kind === 'cast' && r.by === 'zed' && r.t >= at && r.t < fadeAt);
    for (const r of during) expect(r.t - at).toBeLessThan(reactMs(enemy) + 1);
    expect(during.length).toBeGreaterThan(0);
    const after = f.log.find((r) => r.kind === 'cast' && r.by === 'zed' && r.t >= fadeAt);
    expect(after).toBeTruthy();
    expect(after!.t - fadeAt).toBeLessThanOrEqual(5);
  });

  it('a fight with no immunity draws and records as before: the rule adds nothing to a bar with nothing refused', () => {
    const run = (): string => {
      const u = hero('Mage', 60, 'dps', ['Frostbolt']);
      const f = fightOf([u], [foeWith()], 21);
      f.advance(20_000);
      return JSON.stringify(f.log.map((r) => [r.t, r.kind, r.by, r.to, r.spell, r.amount]));
    };
    expect(run()).toBe(run());
    expect(run()).not.toContain('"immune"');
  });
});
