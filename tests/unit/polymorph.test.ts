import { describe, expect, it } from 'vitest';
import type { CreatureDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { conditionOf, creatureUnit, focusFoe, highestKnown, pickTarget, playerTarget, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { morphOf } from '../../src/sim/combat/auras.ts';
import { creatureNamed, dummy, fightOf, hero, mate, rankOf } from './helpers/combat.ts';
import { CONTENT } from './helpers/content.ts';
import { totemDrops } from '../../src/sim/totems.ts';
import type { TotemElement } from '../../src/content/types.ts';

/*
 * Polymorph (phase 5d): a stun that turns the foe into a sheep. It breaks on damage, the party leaves a sheep alone while another
 * foe lives, an area spell waits rather than hit one, and the mage casts it on a fresh foe that is not the focus.
 */

const L = 30;
const TIGER = creatureNamed('Young Stranglethorn Tiger');
const PANTHER = creatureNamed('Young Panther');
const POLY = highestKnown(CONTENT, 'Mage', 'Polymorph', null, L)!;
const RANK_MAX = rankOf('Mage', 'Polymorph');

const foe = (id: string, c: CreatureDef = TIGER, level = L): Unit => creatureUnit(CONTENT, { ...c, dmg: [10, 12] }, level, { id });
const mage = (lines = ['Polymorph'], id = 'mage'): Unit => hero('Mage', L, 'dps', lines, id);
/** A fight advanced until the mage has cast (or `ms` passed). */
const sheeped = (f: Fight, ms = 6000): Unit | undefined => {
  f.advance(ms);
  return f.foes.find((x) => morphOf(x));
};
const strike = (f: Fight, by: Unit, to: Unit, school: 'physical' | 'fire', white: boolean): void => {
  (f as unknown as { strike: (...a: unknown[]) => number }).strike(by, to, 50, school, 0, 'hit', white, false, false);
};

describe('Polymorph: the data and the condition', () => {
  it('is a `cc` condition, not a refresh', () => {
    expect(conditionOf(RANK_MAX)).toBe('cc');
    expect(POLY.morph).toBe('npc:16372');
    expect(CONFIG.combat.polymorphMechanic).toBe(17);
  });

  it('is on the default mage bar, early enough to be reached', () => {
    const lines = CONTENT.classes.Mage.hero!.rotations!.dps!;
    expect(lines).toContain('Polymorph');
    expect(lines.indexOf('Polymorph')).toBeLessThan(lines.indexOf('Frostbolt'));
  });
});

describe('Polymorph: the cast', () => {
  it('lands on the foe that is not the focus; the sheep neither swings nor casts, and the party leaves it alone', () => {
    const m = mage();
    const a = foe('a');
    const b = foe('b', PANTHER);
    const f = fightOf([m], [a, b], 1);
    const s = sheeped(f);
    expect(s).toBe(b);
    expect(focusFoe(f)).toBe(a);
    expect(b.stunnedUntil).toBeGreaterThan(f.now);
    const at = f.log.find((r) => r.kind === 'gain' && r.to === b.id && r.spell === POLY.id)!.t;
    expect(at).toBeGreaterThan(0);
    // (Its swings before the cast landed count; none after.)
    expect(f.log.filter((r) => r.by === b.id && r.t > at && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'miss' || r.kind === 'dodge')).length).toBe(0);
  });

  it('the sheep is not the focus even when it is first in line; with only sheep left, it is', () => {
    const m = mage();
    const a = foe('a');
    const b = foe('b');
    const f = fightOf([m], [a, b], 1);
    sheeped(f);
    const sheep = f.foes.find((x) => morphOf(x))!;
    const other = f.foes.find((x) => x !== sheep)!;
    expect(focusFoe(f)).toBe(other);
    other.alive = false;
    expect(focusFoe(f)).toBe(sheep);
  });

  it('breaks on a white blow, a spell and a dot tick, with a fade record; another stun is left alone', () => {
    for (const how of ['white', 'spell', 'dot'] as const) {
      const m = mage();
      const a = foe('a');
      const b = foe('b');
      const f = fightOf([m], [a, b], 1);
      const s = sheeped(f)!;
      expect(s).toBeTruthy();
      const fades = f.log.length;
      if (how === 'dot') {
        (f as unknown as { strike: (...a: unknown[]) => number }).strike(m, s, 5, 'fire', 99, 'periodic', false, false, true);
      } else strike(f, m, s, how === 'white' ? 'physical' : 'fire', how === 'white');
      expect(morphOf(s), how).toBeNull();
      expect(s.stunnedUntil, how).toBe(0);
      expect(f.log.slice(fades).some((r) => r.kind === 'fade' && r.to === s.id && r.spell === POLY.id), how).toBe(true);
      expect(s.struck).toBe(true);
    }
  });

  it('another stun on the sheep is not lifted by a blow', () => {
    const m = mage();
    const a = foe('a');
    const b = foe('b');
    const f = fightOf([m], [a, b], 1);
    const s = sheeped(f)!;
    const hoj = rankOf('Paladin', 'Hammer of Justice');
    expect(hoj.breaksOnDamage).toBeFalsy();
    expect(rankOf('Mage', 'Polymorph', 1).breaksOnDamage).toBe(true);
    s.auras.push({ id: hoj.id, kind: 'stun', key: 'hoj', by: m.id, target: s.id, until: f.now + 5000, amount: 0, school: 'holy', stacks: 1, spell: hoj, effect: 0 });
    s.stunnedUntil = Math.max(s.stunnedUntil, f.now + 5000);
    strike(f, m, s, 'physical', true);
    expect(morphOf(s)).toBeNull();
    expect(s.auras.some((x) => x.id === hoj.id)).toBe(true);
    expect(s.stunnedUntil).toBeGreaterThan(f.now);
  });

  it('runs out at the spell’s duration', () => {
    const m = mage();
    const f = fightOf([m], [foe('a'), foe('b')], 1);
    f.advance(4000);
    const gain = f.log.find((r) => r.kind === 'gain' && r.spell === POLY.id)!;
    expect(gain).toBeTruthy();
    f.advance(gain.t + POLY.durationMs + 100);
    expect(POLY.durationMs).toBeGreaterThan(10_000);
    const fade = f.log.find((r) => r.kind === 'fade' && r.spell === POLY.id)!;
    expect(fade).toBeTruthy();
    expect(fade.t - gain.t).toBe(POLY.durationMs);
  });

  it('is recast after it ends, on a foe the party has not touched', () => {
    const m = mage();
    const f = fightOf([m], [foe('a'), foe('b')], 1);
    f.advance(80_000);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === m.id && r.spell === POLY.id).length;
    expect(casts).toBeGreaterThanOrEqual(2);
  });

  it('is one per caster; two mages hold two', () => {
    const m = mage();
    const f = fightOf([m], [foe('a'), foe('b'), foe('c')], 1);
    f.advance(15_000);
    expect(f.foes.filter((x) => morphOf(x)).length).toBe(1);
    const m1 = mage(['Polymorph'], 'm1');
    const m2 = mage(['Polymorph'], 'm2');
    const g = fightOf([m1, m2], [foe('a'), foe('b'), foe('c')], 1);
    g.advance(15_000);
    expect(g.foes.filter((x) => morphOf(x)).length).toBe(2);
    expect(focusFoe(g)).toBeTruthy();
    expect(morphOf(focusFoe(g)!)).toBeNull();
  });

  it('a new Polymorph by the same caster on another foe takes the old one off', () => {
    const m = mage();
    const a = foe('a');
    const b = foe('b');
    const c = foe('c');
    const f = fightOf([m], [a, b, c], 1);
    const s = sheeped(f)!;
    const other = [b, c].find((x) => x !== s)!;
    (f as unknown as { resolve: (...x: unknown[]) => void }).resolve(m, POLY, other, 0);
    expect(morphOf(other)).toBeTruthy();
    expect(morphOf(s)).toBeNull();
  });
});

describe('Polymorph: whom it refuses', () => {
  const pick = (foes: Unit[], who: Unit = mage()): Unit | null => {
    const f = fightOf([who], foes, 1);
    return pickTarget(who, who.rotation[0], f);
  };

  it('a lone foe', () => {
    expect(pick([foe('a')])).toBeNull();
    expect(pick([foe('a'), foe('b')])?.id).toBe('b');
  });

  it('a type it does not take (undead), by the data', () => {
    const undead = CONTENT.creatures['npc:570'];
    expect(undead.ctype).toBe(6);
    expect(pick([foe('a'), foe('b', undead, 28)])).toBeNull();
  });

  it('a creature immune to the polymorph mechanic', () => {
    const imm: CreatureDef = { ...TIGER, mechImmune: 1 << (CONFIG.combat.polymorphMechanic - 1) };
    expect(pick([foe('a'), foe('b', imm)])).toBeNull();
    expect(pick([foe('a'), foe('b', { ...TIGER, mechImmune: 1 })])?.id).toBe('b');
  });

  it('a foe that has been hit already, or carries a dot of the party’s', () => {
    const a = foe('a');
    const b = foe('b');
    b.struck = true;
    expect(pick([a, b])).toBeNull();
    const c = foe('c');
    const d = foe('d');
    const who = mage();
    const f = fightOf([who], [c, d], 1);
    d.auras.push({ id: 1, kind: 'dot', key: 'x', by: who.id, target: d.id, until: 1e9, amount: 1, school: 'fire', stacks: 1, spell: POLY, effect: 0 });
    expect(pickTarget(who, who.rotation[0], f)).toBeNull();
  });

  it('an enemy player that is not the focus, for 15 s at most', () => {
    const who = mage();
    const p1 = mate('Guerrier', L, 'dps', 'Gank', null, undefined, { side: 'foe', id: 'p1' });
    const p2 = mate('Guerrier', L, 'dps', 'Autre', null, undefined, { side: 'foe', id: 'p2' });
    const f = fightOf([who], [p1, p2], 1);
    expect(focusFoe(f)).toBe(p1);
    expect(pickTarget(who, who.rotation[0], f)).toBe(p2);
    // A lone enemy player is no one to sheep.
    expect(pick([p1])).toBeNull();
    f.layAuras(who, POLY, p2);
    const a = p2.auras.find((x) => x.kind === 'stun' && x.spell.morph)!;
    expect(a.until - f.now).toBe(15_000);
  });

  it('an enemy mage sheeps a party member who is not its target; the other enemy players leave that member alone', () => {
    const em = mate('Mage', L, 'dps', 'Ennemi', null, ['Polymorph'], { side: 'foe', id: 'em' });
    const other = mate('Guerrier', L, 'dps', 'Autre', null, undefined, { side: 'foe', id: 'p2' });
    const h1 = hero('Guerrier', L, 'tank', undefined, 'h1');
    const h2 = mate('Guerrier', L, 'dps', 'Ami', null, undefined, { id: 'h2' });
    const f = fightOf([h1, h2], [em, other], 1);
    const tgt = em.target;
    const pick1 = pickTarget(em, em.rotation[0], f);
    expect(pick1).toBeTruthy();
    expect(pick1!.id).not.toBe(tgt);
    expect(pick1!.side).toBe('party');
    f.layAuras(em, POLY, pick1!);
    expect(morphOf(pick1!)).toBeTruthy();
    // The other enemy player turns to the member who is not a sheep.
    const hit = playerTarget(other, f);
    expect(hit).not.toBe(pick1);
    expect(hit?.alive).toBe(true);
    // One at a time: the mage casts no second.
    expect(pickTarget(em, em.rotation[0], f)).toBeNull();
  });

  it('a third cast within the window lasts 3.75 s', () => {
    const who = mage();
    const p = mate('Guerrier', L, 'dps', 'Gank', null, undefined, { side: 'foe', id: 'p1' });
    const p2 = mate('Guerrier', L, 'dps', 'Autre', null, undefined, { side: 'foe', id: 'p2' });
    const f = fightOf([who], [p, p2], 1);
    const dur: number[] = [];
    for (let i = 0; i < 3; i++) {
      f.layAuras(who, POLY, p2);
      const a = p2.auras.find((x) => x.kind === 'stun' && x.spell.morph)!;
      dur.push(a.until - f.now);
      strike(f, who, p2, 'fire', false);
      expect(morphOf(p2)).toBeNull();
    }
    expect(dur).toEqual([15_000, 7_500, 3_750]);
    // Immune now: the mage does not pick it.
    expect(pickTarget(who, who.rotation[0], f)).toBeNull();
  });

  it('an elite or boss is spared only when the data says so', () => {
    const boss = Object.values(CONTENT.creatures).find((c) => c.rank !== 'normal' && ((c.mechImmune ?? 0) & (1 << 16)) !== 0 && [1, 7, 8].includes(c.ctype ?? 0));
    expect(boss).toBeTruthy();
    expect(pick([foe('a'), foe('b', boss!, boss!.level[0])])).toBeNull();
  });
});

describe('Polymorph: the areas wait', () => {
  it('Arcane Explosion and a chain are refused while a sheep would be hit, and played without', () => {
    const who = mage(['Arcane Explosion']);
    const foes = [foe('a'), foe('b'), foe('c')];
    const f = fightOf([who], foes, 1);
    const r = who.rotation[0];
    expect(pickTarget(who, r, f)).not.toBeNull();
    // A sheep among the three: the area, which reaches all of them, waits.
    const poly = mage(['Polymorph'], 'p');
    f.units.set('p', poly);
    (f as unknown as { resolve: (...x: unknown[]) => void }).resolve(poly, POLY, foes[2], 0);
    expect(morphOf(foes[2])).toBeTruthy();
    expect(pickTarget(who, r, f)).toBeNull();
    // The sheep breaks: the area is played again.
    strike(f, poly, foes[2], 'fire', false);
    expect(pickTarget(who, r, f)).not.toBeNull();
  });

  it('Whirlwind (every foe in reach) waits for a sheep; Cleave’s second blow goes past it', () => {
    const w = hero('Guerrier', 40, 'dps', ['Whirlwind'], 'w');
    const foes = [foe('a'), foe('b'), foe('c')];
    const f = fightOf([w], foes, 1);
    const r = w.rotation[0];
    expect(r.cond).toBe('strike');
    expect(pickTarget(w, r, f)).not.toBeNull();
    const poly = mage(['Polymorph'], 'p');
    f.units.set('p', poly);
    (f as unknown as { resolve: (...x: unknown[]) => void }).resolve(poly, POLY, foes[1], 0);
    expect(morphOf(foes[1])).toBeTruthy();
    expect(pickTarget(w, r, f)).toBeNull();
    // Cleave: the extra blow skips the sheep.
    const cleave = rankOf('Guerrier', 'Cleave');
    const c = hero('Guerrier', L, 'dps', ['Cleave'], 'c');
    f.units.set('c', c);
    const before = f.log.length;
    for (let i = 0; i < 20; i++) (f as unknown as { resolve: (...x: unknown[]) => void }).resolve(c, cleave, foes[0], 0);
    const hit = new Set(f.log.slice(before).filter((x) => x.by === 'c' && x.kind !== 'cast' && x.to).map((x) => x.to));
    expect(hit.has('b')).toBe(false);
    expect(hit.has('c')).toBe(true);
  });
});

describe('Polymorph: the areas wait, in PvP', () => {
  it('an enemy mage’s area waits for a sheep among the party', () => {
    const em = mate('Mage', L, 'dps', 'Ennemi', null, ['Arcane Explosion'], { side: 'foe', id: 'em' });
    const h1 = hero('Guerrier', L, 'tank', undefined, 'h1');
    const h2 = mate('Guerrier', L, 'dps', 'Ami', null, undefined, { id: 'h2' });
    const h3 = mate('Guerrier', L, 'dps', 'Tiers', null, undefined, { id: 'h3' });
    const h4 = mate('Guerrier', L, 'dps', 'Quart', null, undefined, { id: 'h4' });
    const f = fightOf([h1, h2, h3, h4], [em, mate('Guerrier', L, 'dps', 'Autre', null, undefined, { side: 'foe', id: 'p2' })], 1);
    const r = em.rotation[0];
    const before = pickTarget(em, r, f);
    f.layAuras(em, POLY, h2);
    expect(morphOf(h2)).toBeTruthy();
    expect(before).toBeTruthy();
    expect(pickTarget(em, r, f)).toBeNull();
  });
});

describe('Polymorph: the areas wait, running channels and totems', () => {
  it('a Blizzard already running is cancelled before the tick that would reach a sheep', () => {
    const caster = mage(['Blizzard'], 'bz');
    const foes = [foe('a'), foe('b'), foe('c')];
    const f = fightOf([caster], foes, 1);
    f.advance(1500);
    expect(caster.casting?.channel).toBe(true);
    const holder = foes.find((x) => x.auras.some((a) => a.by === 'bz' && a.kind === 'dot'))!;
    expect(holder).toBeTruthy();
    // A second mage's Polymorph lands on a foe the channel holds (laid by hand).
    const poly = mage(['Polymorph'], 'p');
    f.units.set('p', poly);
    f.layAuras(poly, POLY, holder);
    expect(morphOf(holder)).toBeTruthy();
    f.advance(3000);
    // The channel stopped, its dots came off, and the sheep still stands.
    expect(caster.casting?.channel).toBeFalsy();
    expect(foes.some((x) => x.auras.some((a) => a.by === 'bz' && a.kind === 'dot'))).toBe(false);
    expect(morphOf(holder)).toBeTruthy();
  });

  it('a mage beside a Magma Totem sheeps a foe standing back, or none', () => {
    const NONE: Record<TotemElement, string> = { earth: 'none', fire: 'none', water: 'none', air: 'none' };
    const build = (totem: boolean): { f: Fight; near: Unit; far: Unit } => {
      const m = mage(['Polymorph'], 'm');
      const sh = mate('Chaman', 60, 'dps', 'Totemiste', null, []);
      sh.rotation = [];
      if (totem) sh.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, 60, false, { ...NONE, fire: 'Magma Totem' });
      const a = foe('a');
      const near = foe('b', PANTHER, L + 3);
      const far = foe('c', TIGER);
      far.mode = 'ranged';
      return { f: fightOf([m, sh], [a, near, far], 1), near, far };
    };
    // Without the totem, the strongest foe that is not the focus is the one.
    const free = build(false);
    expect(pickTarget(free.f.party[0], free.f.party[0].rotation[0], free.f)).toBe(free.near);
    // With it, the foe in the pulse's reach is left alone and the one standing back is picked.
    const held = build(true);
    expect(held.f.totems.some((t) => t.alive)).toBe(true);
    expect(pickTarget(held.f.party[0], held.f.party[0].rotation[0], held.f)).toBe(held.far);
    // With nobody standing back, none.
    held.far.mode = 'melee';
    expect(pickTarget(held.f.party[0], held.f.party[0].rotation[0], held.f)).toBeNull();
  });
});

describe('Polymorph: a monster’s own, on the party', () => {
  it('turns a hero into a sheep that cannot act (it breaks on the first blow it takes, like any)', () => {
    const resolve = (f: Fight, from: Unit, to: Unit): void => { (f as unknown as { resolve: (...x: unknown[]) => void }).resolve(from, POLY, to, 0); };
    // A foe that never strikes: the sheep stays one and does nothing.
    const m = mage(['Frostbolt']);
    const quiet = dummy(L, { id: 'q' });
    const f = fightOf([m], [quiet], 1);
    for (let i = 0; i < 12 && !morphOf(m); i++) resolve(f, quiet, m);
    expect(morphOf(m)).toBeTruthy();
    expect(m.stunnedUntil).toBe(30_000);
    f.advance(10_000);
    expect(morphOf(m)).toBeTruthy();
    expect(f.log.filter((r) => r.by === m.id && r.t > 0 && (r.kind === 'cast' || r.kind === 'hit'))).toEqual([]);
    // A foe that strikes frees it.
    const m2 = mage(['Frostbolt']);
    const f2 = fightOf([m2], [foe('a')], 1);
    for (let i = 0; i < 12 && !morphOf(m2); i++) resolve(f2, f2.foes[0], m2);
    f2.advance(2000);
    expect(morphOf(m2)).toBeNull();
    expect(f2.log.some((r) => r.kind === 'fade' && r.to === m2.id && r.spell === POLY.id)).toBe(true);
    expect(f2.log.some((r) => r.by === m2.id && r.t > 0 && r.kind === 'cast')).toBe(true);
  });
});
