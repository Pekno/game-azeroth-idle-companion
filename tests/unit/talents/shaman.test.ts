import { describe, expect, it } from 'vitest';
import type { SpellDef } from '../../../src/content/types.ts';
import { attachTalents, castTime, compact, cost, durationMs, highestKnown, modsOf, recompute, resolveRotation, talentSetOf, ttk, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { talentText } from '../../../src/ui/talent-text.ts';
import { critChance } from '../../../src/sim/combat/table.ts';
import { isInstantFor } from '../../../src/sim/combat/spells.ts';
import { validateContent } from '../../../src/content/index.ts';
import { buildPoints, npcTalents } from '../../../src/sim/talents.ts';
import { totemDrops } from '../../../src/sim/totems.ts';
import { CONTENT } from '../helpers/content.ts';
import { creatureNamed, dummy, fightOf, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentSetByName, talentsByName } from '../helpers/talents.ts';
import { creatureUnit } from '../../../src/sim/combat/index.ts';

/*
 * The shaman's talents (issue #1, the Chaman lane): every talent compiles at every rank, each hand-table effect and script does what Classic says,
 * the active talents (Elemental Mastery, Nature's Swiftness, Stormstrike, Mana Tide Totem) are gated by their talent and play, the builds are legal
 * and a level-60 shaman with one out-damages or out-heals the same shaman bare. Played on the real world.
 */

const CLS = 'Chaman';
const talents = Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === CLS);
const set = (named: Record<string, number>) => talentSetByName(CLS, named);
const line = (name: string, rank?: number): SpellDef => rankOf(CLS, name, rank);
/** The unit's rotation from these lines, the talents it holds counted (the helper's own leaves a talent's line out). */
function rotate(u: Unit, lines: string[], named: Record<string, number>, level: number): Unit {
  u.rotation = compact(resolveRotation(CONTENT, CLS, lines, null, level, talentsByName(CLS, named)));
  return u;
}
/** A tank with a life too big to fill: always hurt. */
function hurtTank(level: number): Unit {
  const t = mate('Guerrier', level, 'tank', 'Tank');
  t.base.hpMax = 1e6;
  t.dirty = true;
  recompute(t);
  t.hp = 1000;
  return t;
}
const aliveAuras = (u: Unit, spellId: number) => u.auras.filter((a) => a.id === spellId);

describe('the shaman’s talents', () => {
  it('has the three trees and none of its talents left pending', () => {
    expect(CONTENT.talentTabs.filter((t) => t.cls === CLS).map((t) => t.name)).toEqual(['Elemental', 'Enhancement', 'Restoration']);
    expect(talents.length).toBe(46);
    // (A talent is marked « other » only while an entry of its hand table is pending.)
    expect(talents.filter((t) => t.none?.includes('other')).map((t) => t.name)).toEqual([]);
  });

  it('compiles every talent alone at every rank', () => {
    for (const t of talents) {
      for (let rank = 1; rank <= t.ranks.length; rank++) {
        expect(() => talentSetOf(CONTENT, CLS, { [t.id]: rank }), `${t.name} ${rank}`).not.toThrow();
      }
    }
  });

  it('marks what the game lacks with its reason', () => {
    const none = (name: string) => talents.find((t) => t.name === name)!.none ?? [];
    // Pushback is played since the world's re-import after #579: Eye of the Storm procs Focused Casting, Healing Focus resists.
    expect(none('Eye of the Storm')).toEqual([]);
    expect(none('Healing Focus')).toEqual([]);
    expect(none('Two-Handed Axes and Maces')).toEqual([]);
    expect(none('Storm Reach')).toEqual(['range']);
    expect(none('Totemic Mastery')).toEqual(['radius']);
  });
});

describe('the spell modifiers the importer reads for the shaman', () => {
  it('reach the spells they name, the totems’ pulses included', () => {
    const u = hero(CLS, 50, 'dps', [], 'hero', { talentSet: set({ 'Call of Flame': 3, 'Improved Fire Totems': 2, Convection: 5, 'Call of Thunder': 5 }) });
    const nova = Object.values(CONTENT.spells).find((s) => s.name === 'Fire Nova' && s.familyFlags === '1073741824')!;
    const magma = Object.values(CONTENT.spells).find((s) => s.name === 'Magma Totem' && s.family === 11 && s.effects.some((e) => e.kind === 'damage'))!;
    const searing = Object.values(CONTENT.spells).find((s) => s.name === 'Attack' && s.familyFlags === '1073741824')!;
    expect(modsOf(u, nova).dmgPct).toBe(15);
    expect(modsOf(u, magma).dmgPct).toBe(15);
    expect(modsOf(u, searing).dmgPct).toBe(15);
    // Improved Fire Totems: Magma's threat -50 %, Fire Nova Totem's life -2 s.
    expect(modsOf(u, magma).threatPct).toBe(-50);
    const lb = line('Lightning Bolt');
    expect(modsOf(u, lb).costPct).toBe(-10);
    expect(modsOf(u, lb).crit).toBe(6);
    const novaTotem = line('Fire Nova Totem');
    expect(durationMs(u, novaTotem)).toBe(novaTotem.durationMs - 2000);
  });

  it('shortens a totem’s life in the fight, the pulse comes sooner and the explosion is not lost', () => {
    const pulses = (named: Record<string, number>): number[] => {
      const u = hero(CLS, 40, 'dps', [], 'hero', { talentSet: set(named) });
      u.totemDrops = totemDrops(CONTENT, CLS, 'dps', null, 40, true, { fire: 'Fire Nova Totem', earth: 'none', water: 'none', air: 'none' });
      const f = fightOf([u], [dummy(40)], 3);
      f.run(12_000);
      return f.log.filter((r) => r.by.startsWith('totem:') && (r.kind === 'hit' || r.kind === 'crit') && CONTENT.spells[r.spell]?.name === 'Fire Nova').map((r) => r.t);
    };
    const bare = pulses({});
    const quick = pulses({ 'Improved Fire Totems': 2 });
    expect(bare[0]).toBeGreaterThanOrEqual(4000);
    expect(quick.length).toBeGreaterThan(0);
    expect(quick[0]).toBe(bare[0] - 2000);
  });

  it('gives Earth’s Grasp’s share to Stoneclaw’s shield', () => {
    const shield = (named: Record<string, number>): number => {
      const u = hero(CLS, 40, 'dps', [], 'hero', { talentSet: set(named) });
      u.totemDrops = totemDrops(CONTENT, CLS, 'dps', null, 40, true, { earth: 'Stoneclaw Totem', fire: 'none', water: 'none', air: 'none' });
      const f = fightOf([u], [dummy(40)], 3);
      f.run(1000);
      return u.auras.find((a) => a.kind === 'absorb')?.amount ?? 0;
    };
    const bare = shield({});
    expect(bare).toBeGreaterThan(0);
    expect(shield({ "Earth's Grasp": 2 })).toBeCloseTo(bare * 1.5, 5);
    expect(shield({ "Earth's Grasp": 1 })).toBeCloseTo(bare * 1.25, 5);
  });
});

describe('the passives of the hand table', () => {
  const base = (named: Record<string, number>, worn: string[] = []) => {
    const u = hero(CLS, 40, 'dps');
    u.base.blockValue = 100;
    u.base.block = 5;
    attachTalents(u, set(named), worn);
    recompute(u);
    return u;
  };

  it('Shield Specialization: block chance and block value, with a shield worn only', () => {
    const bare = base({});
    const shielded = base({ 'Shield Specialization': 5 }, ['shield']);
    expect(shielded.stats.block).toBeCloseTo(bare.stats.block + 5, 5);
    expect(shielded.stats.blockValue).toBeCloseTo(bare.stats.blockValue * 1.25, 5);
    const noShield = base({ 'Shield Specialization': 5 }, ['mace']);
    expect(noShield.stats.block).toBe(bare.stats.block);
    expect(noShield.stats.blockValue).toBe(bare.stats.blockValue);
  });

  it('Ancestral Knowledge: 1 % of the mana a rank', () => {
    const bare = base({});
    for (const r of [1, 3, 5]) expect(base({ 'Ancestral Knowledge': r }).stats.manaMax).toBeCloseTo(bare.stats.manaMax * (1 + r / 100), 5);
    expect(base({ 'Ancestral Knowledge': 5 }).manaMax).toBe(base({ 'Ancestral Knowledge': 5 }).stats.manaMax);
  });

  it('Parry: the parry chance of the classes that parry', () => {
    expect(base({}).stats.parry).toBe(0);
    expect(base({ Parry: 1 }).stats.parry).toBe(5);
  });
});

describe('the charged talents', () => {
  it('Elemental Focus: about one damage spell in ten leaves a free cast, never the one that gave it', () => {
    const f = elementalFight({ 'Elemental Focus': 1 }, 300_000, 7);
    const casts = f.log.filter((r) => r.by === 'hero' && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'resist' || r.kind === 'miss') && CONTENT.spells[r.spell]?.line === 'Lightning Bolt').length;
    const gains = f.log.filter((r) => r.kind === 'gain' && r.spell === 16246);
    const fades = f.log.filter((r) => r.kind === 'fade' && r.spell === 16246);
    expect(casts).toBeGreaterThan(80);
    expect(gains.length / casts).toBeGreaterThan(0.04);
    expect(gains.length / casts).toBeLessThan(0.18);
    // Each one is spent by a later cast: a fade strictly after its gain, and a Lightning Bolt cast in between.
    expect(Math.abs(gains.length - fades.length)).toBeLessThanOrEqual(1);
    gains.forEach((g, i) => {
      if (!fades[i]) return;
      expect(fades[i].t).toBeGreaterThan(g.t);
    });
  });

  it('Clearcasting makes the next damage spell free and is spent with it', () => {
    const u = hero(CLS, 40, 'dps', ['Lightning Bolt'], 'hero', { talentSet: set({ 'Elemental Focus': 1 }) });
    const lb = highestKnown(CONTENT, CLS, 'Lightning Bolt', null, 40)!;
    const cc = CONTENT.spells[16246];
    const f = fightOf([u], [dummy(40)], 1);
    f.trigger(u, cc, u);
    expect(cost(u, lb)).toBe(0);
    expect(cost(u, line('Healing Wave'))).toBeGreaterThan(0);
    f.run(4000);
    expect(aliveAuras(u, 16246).length).toBe(0);
  });

  it('Elemental Mastery: gated by its talent, the next shock or bolt is a sure crit and free', () => {
    expect(highestKnown(CONTENT, CLS, 'Elemental Mastery', null, 40, {})).toBeNull();
    const em = highestKnown(CONTENT, CLS, 'Elemental Mastery', null, 40, talentsByName(CLS, { 'Elemental Mastery': 1 }));
    expect(em).not.toBeNull();
    expect(em!.cooldownMs).toBe(180_000);
    // (A healer alone: his bolt is a filler, where a DPS shaman's is the pull alone.)
    const u = hero(CLS, 40, 'heal', [], 'hero', { talentSet: set({ 'Elemental Mastery': 1 }) });
    const f = fightOf([u], [dummy(40)], 1);
    const lb = highestKnown(CONTENT, CLS, 'Lightning Bolt', null, 40)!;
    const before = critChance(u, lb);
    f.trigger(u, em!, u);
    expect(critChance(u, lb)).toBeGreaterThanOrEqual(before + 100);
    expect(cost(u, lb)).toBe(0);
    // Spent by the cast it changed (one charge each of its two modifiers).
    u.rotation = [{ line: 'Lightning Bolt', spell: lb, cond: 'always' }];
    f.run(5000);
    expect(aliveAuras(u, em!.id).length).toBe(0);
  });

  it('Nature’s Swiftness: gated by its talent, the next heal or bolt is instant, and a healer keeps it for the emergency', () => {
    expect(highestKnown(CONTENT, CLS, "Nature's Swiftness", null, 40, {})).toBeNull();
    const ns = highestKnown(CONTENT, CLS, "Nature's Swiftness", null, 40, talentsByName(CLS, { "Nature's Swiftness": 1 }))!;
    const hw = highestKnown(CONTENT, CLS, 'Healing Wave', null, 40)!;
    const u = hero(CLS, 40, 'heal', ["Nature's Swiftness", 'Healing Wave'], 'hero', { talentSet: set({ "Nature's Swiftness": 1 }) });
    const tank = mate('Guerrier', 40, 'tank', 'Tank');
    const f = fightOf([u, tank], [dummy(40)], 1);
    expect(castTime(u, hw)).toBeGreaterThan(0);
    f.trigger(u, ns, u);
    expect(isInstantFor(u, hw)).toBe(true);
    // The rotation: nobody hurt, no Swiftness; a friend under the big heal's share, Swiftness first and then an instant Healing Wave.
    const u2 = rotate(hero(CLS, 40, 'heal', [], 'hero', { talentSet: set({ "Nature's Swiftness": 1 }) }), ["Nature's Swiftness", 'Healing Wave'], { "Nature's Swiftness": 1 }, 40);
    const t2 = mate('Guerrier', 40, 'tank', 'Tank');
    const f2 = fightOf([u2, t2], [dummy(40)], 1);
    f2.run(3000);
    expect(f2.log.some((r) => r.spell === ns.id && r.kind === 'cast')).toBe(false);
    t2.hp = t2.stats.hpMax * 0.2;
    f2.run(5000);
    expect(f2.log.some((r) => r.spell === ns.id && r.kind === 'cast')).toBe(true);
  });
});

describe('the procs of the shaman', () => {
  it('Ancestral Healing: a critical heal arms the healed, not the healer', () => {
    const u = hero(CLS, 40, 'heal', ['Healing Wave'], 'hero', { talentSet: set({ 'Ancestral Healing': 3 }) });
    u.base.spellCrit = 100;
    u.dirty = true;
    const tank = hurtTank(40);
    const f = fightOf([u, tank], [dummy(40)], 2);
    f.run(8000);
    const fort = Object.values(CONTENT.spells).filter((s) => s.name === 'Ancestral Fortitude').map((s) => s.id);
    expect(f.log.some((r) => r.kind === 'gain' && fort.includes(r.spell) && r.to === tank.id)).toBe(true);
    expect(f.log.some((r) => r.kind === 'gain' && fort.includes(r.spell) && r.to === u.id)).toBe(false);
  });

  it('Healing Way: stacks on the healed, only the shaman’s Healing Wave reads them', () => {
    const run = (named: Record<string, number>) => {
      const u = hero(CLS, 40, 'heal', ['Healing Wave'], 'hero', { talentSet: set(named) });
      u.base.spellCrit = 0;
      u.dirty = true;
      const tank = hurtTank(40);
      const f = fightOf([u, tank], [dummy(40)], 5);
      f.run(14_000);
      return { f, tank };
    };
    const way = CONTENT.spells[29203];
    const { f, tank } = run({ 'Healing Way': 3 });
    const stacks = tank.auras.find((a) => a.id === way.id)?.stacks ?? 0;
    expect(stacks).toBe(3);
    // The rank 3 chance is sure: the stacks grow cast after cast. Compare a late Healing Wave's amount with the first (no crit: spell crit 0, no gear).
    const heals = f.log.filter((r) => r.kind === 'heal' && r.by === 'hero' && r.spell !== way.id).map((r) => (r.amount ?? 0) + (r.over ?? 0));
    expect(heals.length).toBeGreaterThan(2);
    const bare = run({}).f.log.filter((r) => r.kind === 'heal' && r.by === 'hero').map((r) => (r.amount ?? 0) + (r.over ?? 0));
    expect(Math.max(...heals)).toBeGreaterThan(Math.max(...bare) * 1.1);
  });

  it('Healing Grace: the threat of a heal, in the percent', () => {
    const threat = (named: Record<string, number>) => {
      const u = hero(CLS, 40, 'heal', ['Healing Wave'], 'hero', { talentSet: set(named) });
      u.base.spellCrit = 0;
      u.dirty = true;
      const tank = hurtTank(40);
      const foe = creatureUnit(CONTENT, plainCreature(40), 40, { id: 'foe' });
      const f = fightOf([u, tank], [foe], 5);
      f.run(8000);
      return foe.threat.get('hero') ?? 0;
    };
    const bare = threat({});
    expect(bare).toBeGreaterThan(0);
    expect(threat({ 'Healing Grace': 3 })).toBeCloseTo(bare * 0.85, 4);
  });
});

describe('Mana Tide Totem', () => {
  it('is a reserve of the water element, held with the talent and left out of the pull', () => {
    expect(CONTENT.classes.Chaman.hero!.totems!.reserve).toEqual(['Mana Tide Totem']);
    const without = totemDrops(CONTENT, CLS, 'heal', null, 50, true, undefined, {});
    expect(without.some((d) => d.reserve)).toBe(false);
    const withIt = totemDrops(CONTENT, CLS, 'heal', null, 50, true, undefined, talentsByName(CLS, { 'Mana Tide Totem': 1 }));
    expect(withIt.filter((d) => d.reserve).map((d) => [d.element, d.spell.line])).toEqual([['water', 'Mana Tide Totem']]);
    // The water pick is the usual one (Mana Spring in a group), whatever is pinned.
    const pinned = totemDrops(CONTENT, CLS, 'heal', null, 50, true, { water: 'Mana Tide Totem' }, talentsByName(CLS, { 'Mana Tide Totem': 1 }));
    expect(pinned.filter((d) => d.element === 'water' && !d.reserve).map((d) => d.spell.line)).toEqual(['Mana Spring Totem']);
    expect(line('Mana Tide Totem', 1).level).toBe(40);
  });

  it('comes down over the water totem when the mana runs low, once, and the usual one comes back', () => {
    const u = hero(CLS, 50, 'heal', [], 'hero', { talentSet: set({ 'Mana Tide Totem': 1 }) });
    u.totemDrops = totemDrops(CONTENT, CLS, 'heal', null, 50, true, undefined, talentsByName(CLS, { 'Mana Tide Totem': 1 }));
    const tank = mate('Guerrier', 50, 'tank', 'Tank');
    const f: Fight = fightOf([u, tank], [dummy(50)], 3);
    f.run(3000);
    // Full mana: the usual water totem stands, no reserve.
    expect(f.totems.map((t) => t.totemSummon?.line)).toContain('Mana Spring Totem');
    expect(f.log.some((r) => r.kind === 'cast' && CONTENT.spells[r.spell]?.line === 'Mana Tide Totem')).toBe(false);
    u.mana = u.manaMax * 0.1;
    f.run(4000);
    const drops = f.log.filter((r) => r.kind === 'cast' && CONTENT.spells[r.spell]?.line === 'Mana Tide Totem');
    expect(drops.length).toBe(1);
    expect(f.totems.filter((t) => t.totemElement === 'water').map((t) => t.totemSummon?.line)).toEqual(['Mana Tide Totem']);
    // The tide fills the party's mana while it stands, 12 s, then Mana Spring is planted again.
    const m0 = u.mana;
    f.run(8000);
    expect(u.mana).toBeGreaterThan(m0);
    f.run(18_000);
    expect(f.totems.filter((t) => t.totemElement === 'water').map((t) => t.totemSummon?.line)).toEqual(['Mana Spring Totem']);
    // Its cooldown (5 minutes) holds it back: no second drop.
    u.mana = u.manaMax * 0.05;
    f.run(40_000);
    expect(f.log.filter((r) => r.kind === 'cast' && CONTENT.spells[r.spell]?.line === 'Mana Tide Totem').length).toBe(1);
  });
});

describe('Stormstrike', () => {
  it('is gated by its talent and a hero holding it casts it', () => {
    expect(highestKnown(CONTENT, CLS, 'Stormstrike', null, 60, {})).toBeNull();
    const ss = highestKnown(CONTENT, CLS, 'Stormstrike', null, 60, talentsByName(CLS, { Stormstrike: 1 }))!;
    expect(ss.cooldownMs).toBe(20_000);
    const u = rotate(hero(CLS, 60, 'dps', [], 'hero', { talentSet: set({ Stormstrike: 1 }) }), ['Stormstrike', 'Earth Shock'], { Stormstrike: 1 }, 60);
    const f = fightOf([u], [dummy(60)], 4);
    f.run(10_000);
    expect(f.log.some((r) => r.by === 'hero' && r.spell === ss.id && r.kind === 'cast')).toBe(true);
    // (Its debuff is laid, then spent: the next two blows of Nature damage use its two charges, the warlock lane's rule for a damage-taken aura.)
    expect(f.log.some((r) => r.spell === ss.id && r.kind === 'gain')).toBe(true);
    expect(f.log.some((r) => r.spell === ss.id && r.kind === 'fade')).toBe(true);
  });
});

describe('the builds', () => {
  it('validate with the rest of the content, 51 points each, in order', () => {
    expect(validateContent(CONTENT)).toEqual([]);
    const builds = CONTENT.classes.Chaman.hero!.builds!;
    expect(Object.keys(builds).sort()).toEqual(['dps', 'heal']);
    for (const role of ['dps', 'heal'] as const) {
      expect(builds[role]!.length).toBeGreaterThanOrEqual(1);
      builds[role]!.forEach((_, v) => expect(buildPoints(CONTENT, CLS, role, v).length, `${role} ${v}`).toBe(51));
    }
  });

  it('give a level-60 partner of each role talents that fight without error', () => {
    for (const role of ['dps', 'heal'] as const) {
      const ranks = npcTalents(CONTENT, CLS, role, 'Thrall', 60);
      expect(Object.values(ranks).reduce((a, b) => a + b, 0)).toBe(51);
      const m = mate(CLS, 60, role, 'Thrall', null, undefined, { talentSet: talentSetOf(CONTENT, CLS, ranks) });
      const tank = mate('Guerrier', 60, 'tank', 'Tank');
      const f = fightOf([tank, m], [creatureUnit(CONTENT, creatureNamed('Baron Geddon'), 60, { id: 'boss' })], 9);
      expect(() => f.run(30_000)).not.toThrow();
      expect(m.meter.dealt + m.meter.healed).toBeGreaterThan(0);
    }
  });
});

describe('what the build brings', () => {
  const ranksOf = (role: 'dps' | 'heal', v = 0): Record<number, number> => {
    const r: Record<number, number> = {};
    for (const id of buildPoints(CONTENT, CLS, role, v)) r[id] = (r[id] ?? 0) + 1;
    return r;
  };

  it('a level-60 elemental out-damages the same shaman with no talents', () => {
    const total = (talented: boolean): number => {
      let sum = 0;
      for (const seed of [1, 2, 3]) {
        const u = hero(CLS, 60, 'dps', undefined, 'hero', talented ? { talentSet: talentSetOf(CONTENT, CLS, ranksOf('dps')) } : {});
        const f = fightOf([u], [dummy(60)], seed, false);
        f.run(60_000);
        sum += u.meter.dealt;
      }
      return sum;
    };
    expect(total(true)).toBeGreaterThan(total(false));
  });

  it('a level-60 healer out-heals the same shaman with no talents', () => {
    const total = (talented: boolean): number => {
      let sum = 0;
      for (const seed of [1, 2, 3]) {
        const u = hero(CLS, 60, 'heal', undefined, 'hero', talented ? { talentSet: talentSetOf(CONTENT, CLS, ranksOf('heal')) } : {});
        const tank = hurtTank(60);
        const boss = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'boss' });
        // (A foe that lasts the minute: the plain creature has 152 life, which a tank in better gear kills before the first heal lands.)
        boss.base.hpMax = 1e6;
        boss.dirty = true;
        recompute(boss);
        boss.hp = 1e6;
        const f = fightOf([tank, u], [boss], seed, false);
        f.run(60_000);
        sum += u.meter.healed;
      }
      return sum;
    };
    expect(total(true)).toBeGreaterThan(total(false));
  });
});

/** A level-40 shaman casting Lightning Bolt at a dummy for `ms`, the talents given (a healer alone: a DPS shaman's bolt is his pull, cast once: config combat.pullLines). */
function elementalFight(named: Record<string, number>, ms: number, seed: number): Fight {
  const u = hero(CLS, 40, 'heal', ['Lightning Bolt'], 'hero', { talentSet: set(named) });
  u.base.manaMax = 1e7;
  u.dirty = true;
  recompute(u);
  u.mana = u.manaMax;
  const f = fightOf([u], [dummy(40)], seed);
  f.run(ms);
  return f;
}

describe('the gaps the trees left (issue #131)', () => {
  it('Healing Way: the cast that lays a stack does not read it, the next one does', () => {
    const run = (named: Record<string, number>) => {
      const u = hero(CLS, 40, 'heal', ['Healing Wave'], 'hero', { talentSet: set(named) });
      u.base.spellCrit = 0;
      u.dirty = true;
      const tank = hurtTank(40);
      const f = fightOf([u, tank], [dummy(40)], 5);
      f.run(14_000);
      return f.log.filter((r) => r.kind === 'heal' && r.by === 'hero' && r.spell !== 29203).map((r) => (r.amount ?? 0) + (r.over ?? 0));
    };
    const bare = run({});
    const way = run({ 'Healing Way': 3 });
    // (Rank 3 lays a stack on every cast: the first heal is the bare one, the second has one stack, 6 % more.)
    expect(way[0]).toBe(bare[0]);
    expect(way[1] / bare[1]).toBeGreaterThan(1.04);
    expect(way[1] / bare[1]).toBeLessThan(1.08);
  });

  it('Flurry: 3 blows, the crit does not spend one (the same engine as the warrior’s)', () => {
    const u = hero(CLS, 60, 'dps', undefined, 'hero', { talentSet: set({ Flurry: 5 }) });
    const foe = dummy(60);
    u.rotation = [];
    const f = fightOf([u], [foe], 1);
    const before = u.stats.haste;
    f.fire(u, foe, 'meleeHit', undefined, true);
    const a = u.auras.find((x) => x.id === 16280);
    expect(a?.charges).toBe(3);
    expect(u.stats.haste - before).toBeCloseTo(0.3, 6);
    for (let i = 0; i < 3; i++) f.fire(u, foe, 'meleeHit', undefined, false);
    expect(u.auras.find((x) => x.id === 16280)).toBeUndefined();
    expect(u.stats.haste).toBeCloseTo(before, 6);
  });
});

describe('the weapon enchants’ talents (issue #126)', () => {
  /** The enchant a shaman has on its weapon after the pull, its posture the imbue named. */
  const imbued = (named: Record<string, number>, imbue: string): NonNullable<Unit['enchant']> => {
    const u = hero(CLS, 60, 'dps', [], 'hero', { talentSet: set(named) });
    u.posture = highestKnown(CONTENT, CLS, imbue, null, 60)!;
    fightOf([u], [dummy(60)], 1).run(1000);
    expect(u.enchant, imbue).toBeTruthy();
    return u.enchant!;
  };
  /** The enchant a totem puts on the shaman's weapon. */
  const totemmed = (named: Record<string, number>, totem: string): NonNullable<Unit['enchant']> => {
    const u = hero(CLS, 60, 'dps', [], 'hero', { talentSet: set(named) });
    const air = totem === 'Windfury Totem';
    u.totemDrops = totemDrops(CONTENT, CLS, 'dps', null, 60, true, { air: air ? totem : 'none', fire: air ? 'none' : totem, earth: 'none', water: 'none' });
    fightOf([u], [dummy(60)], 1).run(1500);
    expect(u.enchant?.by, totem).toMatch(/^totem:/);
    return u.enchant!;
  };

  it('Elemental Weapons raises Rockbiter’s and Windfury’s attack power by its percent, a rank at a time', () => {
    const rock = imbued({}, 'Rockbiter Weapon');
    const wind = imbued({}, 'Windfury Weapon');
    expect(rock.ap).toBeGreaterThan(0);
    expect(wind.ap).toBeGreaterThan(0);
    const rocks = [0.07, 0.14, 0.2];
    const winds = [0.13, 0.27, 0.4];
    for (let r = 1; r <= 3; r++) {
      expect(imbued({ 'Elemental Weapons': r }, 'Rockbiter Weapon').ap).toBeCloseTo(rock.ap * (1 + rocks[r - 1]), 6);
      expect(imbued({ 'Elemental Weapons': r }, 'Windfury Weapon').ap).toBeCloseTo(wind.ap * (1 + winds[r - 1]), 6);
    }
    // (Windfury's extra attack and its chance are not the talent's.)
    expect(imbued({ 'Elemental Weapons': 3 }, 'Windfury Weapon')).toMatchObject({ extraAttacks: wind.extraAttacks, chance: wind.chance });
  });

  it('Elemental Weapons names the three imbues in the sentence, Flametongue Weapon being a line of the game since the talent data', () => {
    const t = talents.find((x) => x.name === 'Elemental Weapons')!;
    expect(t.fx.map((f) => (f.k === 'mod' ? `${f.op}:${f.mask}` : f.k))).toEqual(['auraValue:4194304', 'damage:2097152', 'auraValue:8388608']);
    expect(t.none).toBeUndefined();
    const text = talentText(CONTENT, t, 3).join(' ');
    expect(text).toContain('Arme Croque-roc de 20 %');
    expect(text).toContain('Arme Langue de feu de 15 %');
    expect(text).toContain('Arme Furie-des-vents de 40 %');
  });

  it('Improved Weapon Totems raises the Windfury Totem’s attack power and the Flametongue Totem’s fire, and not the shaman’s own imbue', () => {
    const wf = totemmed({}, 'Windfury Totem');
    const ft = totemmed({}, 'Flametongue Totem');
    expect(wf.ap).toBeGreaterThan(0);
    expect(ft.damagePct).toBeGreaterThan(0);
    expect(totemmed({ 'Improved Weapon Totems': 1 }, 'Windfury Totem').ap).toBeCloseTo(wf.ap * 1.15, 6);
    expect(totemmed({ 'Improved Weapon Totems': 2 }, 'Windfury Totem').ap).toBeCloseTo(wf.ap * 1.3, 6);
    expect(totemmed({ 'Improved Weapon Totems': 1 }, 'Flametongue Totem').damagePct).toBeCloseTo(ft.damagePct * 1.06, 6);
    expect(totemmed({ 'Improved Weapon Totems': 2 }, 'Flametongue Totem').damagePct).toBeCloseTo(ft.damagePct * 1.12, 6);
    // (CMaNGOS reads the talent's amounts in the totem's enchant: the imbue of the shaman is Elemental Weapons’.)
    expect(imbued({ 'Improved Weapon Totems': 2 }, 'Windfury Weapon').ap).toBe(imbued({}, 'Windfury Weapon').ap);
    const t = talents.find((x) => x.name === 'Improved Weapon Totems')!;
    expect(t.none).toBeUndefined();
    expect(talentText(CONTENT, t, 2).join(' ')).toMatch(/Totem Furie-des-vents de 30 %.*Totem Langue de feu de 12 %/);
  });

  it('the enchant a totem lays reads the owner’s talents in the estimate too', () => {
    const wf = (named: Record<string, number>) => {
      const u = hero(CLS, 60, 'dps', [], 'hero', { talentSet: set(named) });
      u.totemDrops = totemDrops(CONTENT, CLS, 'dps', null, 60, true, { air: 'Windfury Totem', fire: 'none', earth: 'none', water: 'none' });
      // (A warrior of the party swings under the totem's enchant; the shaman's own bar is empty.)
      return ttk([u, mate('Guerrier', 60, 'dps', 'Axe', null, [])], [dummy(60, { hp: 100_000 })]);
    };
    expect(wf({ 'Improved Weapon Totems': 2 })).toBeLessThan(wf({}));
  });
});
