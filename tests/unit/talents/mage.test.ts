import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { Aura } from '../../../src/sim/combat/index.ts';
import { castTime, compact, cost, heroUnit, resolveRotation, talentSetOf, type Unit } from '../../../src/sim/combat/index.ts';
import { damageMult, modsOf } from '../../../src/sim/combat/mods.ts';
import { critChance, resistFraction } from '../../../src/sim/combat/table.ts';
import { highestRankOf } from '../../../src/sim/combat/spells.ts';
import { rotationOf } from '../../../src/sim/bar.ts';
import { buildPoints, legal, buildLines, matchingVariant } from '../../../src/sim/talents.ts';
import { TEXT } from '../../../src/ui/talent-text/mage.ts';
import { CONTENT, game } from '../helpers/content.ts';
import { creatureNamed, dummy, fightOf, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentsByName, talentSetByName } from '../helpers/talents.ts';
import { creatureUnit } from '../../../src/sim/combat/index.ts';
import { threatOf } from '../../../src/sim/combat/threat.ts';

/*
 * The mage's talents (issue #1): every talent compiles at every rank, the hand table has nothing pending, each script does what Classic says,
 * the talent spells are cast by whoever holds the talent, the builds are legal and play, and the first one out-damages no talents.
 */

const LINES = CONTENT.classSpells.Mage.lines;
const tabs = new Set(CONTENT.talentTabs.filter((t) => t.cls === 'Mage').map((t) => t.id));
const talents = Object.values(CONTENT.talents).filter((t) => tabs.has(t.tab));
const line = (name: string) => LINES.find((l) => l.line === name)!;
const spell = (name: string) => rankOf('Mage', name);

/** A level-60 mage with an empty bar (the tests cast by hand), full crit when `crit`, holding `named`. */
function mage(named: Record<string, number> = {}, o: { crit?: boolean; level?: number } = {}): Unit {
  const u = hero('Mage', o.level ?? 60, 'dps', [], 'hero', Object.keys(named).length ? { talentSet: talentSetByName('Mage', named) } : {});
  if (o.crit) {
    u.base.spellCrit = 100;
    u.dirty = true;
  }
  return u;
}
const foe = (id = 'dummy', level = 60) => dummy(level, { id });
const auraOf = (u: Unit, id: number): Aura | undefined => u.auras.find((a) => a.id === id);
const hitsOf = (f: ReturnType<typeof fightOf>, by: string, spellId: number, kind: string) => f.log.filter((r) => r.by === by && r.spell === spellId && r.kind === kind);

describe('the mage’s talents in the world', () => {
  it('have nothing pending: every talent has an effect, a line or its reason', () => {
    const hand = JSON.parse(readFileSync('tools/import-cmangos/talents/Mage.json', 'utf8')) as Record<string, { pending?: string; none?: string }>;
    for (const [k, e] of Object.entries(hand)) if (!k.startsWith('//')) expect(e.pending, k).toBeUndefined();
    expect(talents).toHaveLength(49);
    for (const t of talents) {
      expect(t.fx.length || t.none?.length || t.line, t.name).toBeTruthy();
      // « other » is the pending reason: none of the mage’s is left on it.
      expect(t.none ?? [], t.name).not.toContain('other');
    }
  });

  it('compile at every rank, alone', () => {
    for (const t of talents) {
      for (let r = 1; r <= t.ranks.length; r++) expect(() => talentSetOf(CONTENT, 'Mage', { [t.id]: r }), `${t.name} ${r}`).not.toThrow();
    }
  });

  it('give the five active talents and the three they open their lines, castable only with the talent', () => {
    const lines = ['Presence of Mind', 'Arcane Power', 'Cold Snap', 'Combustion', 'Pyroblast', 'Blast Wave', 'Ice Block', 'Ice Barrier'];
    for (const name of lines) {
      const l = line(name);
      expect(l.talent, name).toBeDefined();
      expect(highestRankOf(CONTENT, l, null, 60, {}), `${name} without`).toBeNull();
      expect(highestRankOf(CONTENT, l, null, 60, { [l.talent!]: 1 }), `${name} with`).not.toBeNull();
    }
  });

  it('call Fire Blast « Trait de feu » and Pyroblast « Explosion pyrotechnique »', () => {
    expect(line('Fire Blast').fr).toBe('Trait de feu');
    expect(line('Pyroblast').fr).toBe('Explosion pyrotechnique');
    expect(line('Blast Wave').fr).toBe('Vague explosive');
    expect(new Set(LINES.map((l) => l.fr)).size).toBe(LINES.length);
  });

  it('write a French sentence for every script of the class', () => {
    const ids = new Set(talents.flatMap((t) => t.fx.filter((f) => f.k === 'script').map((f) => (f as { id: string }).id)));
    expect([...ids].sort()).toEqual(Object.keys(TEXT).sort());
    for (const [id, fn] of Object.entries(TEXT)) expect(fn(5, 10), id).toMatch(/\S/);
  });
});

describe('the data effects', () => {
  it('Impact: a fire spell that hits stuns about its rank in percent of the time (10 % at 5/5)', () => {
    const u = mage({ Impact: 5 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    const fireball = spell('Fireball');
    const n = 3000;
    for (let i = 0; i < n; i++) f.fire(u, t, 'spellHit', fireball, false);
    const tries = f.log.filter((r) => r.spell === 12355 && (r.kind === 'gain' || r.kind === 'resist')).length;
    expect(tries / n).toBeGreaterThan(0.08);
    expect(tries / n).toBeLessThan(0.12);
    // Frost spells do not.
    const g = fightOf([mage({ Impact: 5 })], [foe()], 3);
    for (let i = 0; i < 500; i++) g.fire(g.party[0], g.foes[0], 'spellHit', spell('Frostbolt'), false);
    expect(g.log.filter((r) => r.spell === 12355)).toHaveLength(0);
  });

  it('Frostbite: a Frostbolt or a Cone of Cold that hits roots about its rank × 5 % of the time; Frost Armor is no chill the game plays', () => {
    const u = mage({ Frostbite: 3 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    const n = 2000;
    for (let i = 0; i < n; i++) f.fire(u, t, 'spellHit', spell('Frostbolt'), false);
    const tries = f.log.filter((r) => r.spell === 12494 && (r.kind === 'gain' || r.kind === 'resist')).length;
    expect(tries / n).toBeGreaterThan(0.12);
    expect(tries / n).toBeLessThan(0.18);
    const before = f.log.length;
    for (let i = 0; i < 300; i++) f.fire(u, t, 'cast', spell('Frost Armor'));
    for (let i = 0; i < 300; i++) f.fire(u, t, 'spellHit', spell('Fireball'), false);
    expect(f.log.length).toBe(before);
  });

  it('Improved Scorch: a Scorch that hits stacks Fire Vulnerability, +3 % fire damage taken a stack, five at most', () => {
    const u = mage({ 'Improved Scorch': 3 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    for (let i = 0; i < 60 && (auraOf(t, 22959)?.stacks ?? 0) < 5; i++) f.fire(u, t, 'spellHit', spell('Scorch'), false);
    expect(auraOf(t, 22959)).toMatchObject({ stacks: 5, kind: 'damageTakenPct', amount: 3 });
    expect(t.stats.damageTaken.fire).toBeCloseTo(15, 5);
  });

  it('Winter’s Chill: five frost hits stack five times +2 % crit against the target, for frost spells only', () => {
    const u = mage({ 'Winter\'s Chill': 5 });
    const t = foe();
    const f = fightOf([u], [t], 1);
    for (let i = 0; i < 60 && (auraOf(t, 12579)?.stacks ?? 0) < 5; i++) f.fire(u, t, 'spellHit', spell('Frostbolt'), false);
    expect(auraOf(t, 12579)?.stacks).toBe(5);
    const base = mage();
    expect(critChance(u, spell('Frostbolt'), t) - critChance(base, spell('Frostbolt'))).toBeCloseTo(10, 5);
    expect(critChance(u, spell('Fireball'), t) - critChance(base, spell('Fireball'))).toBeCloseTo(0, 5);
    expect(critChance(u, spell('Frostbolt')) - critChance(base, spell('Frostbolt'))).toBeCloseTo(0, 5);
  });

  it('Arcane Concentration: Clearcasting makes the next spell free, once', () => {
    const u = mage({ 'Arcane Concentration': 5 });
    const t = foe();
    const f = fightOf([u], [t], 2);
    const frostbolt = spell('Frostbolt');
    const full = cost(u, frostbolt);
    expect(full).toBeGreaterThan(0);
    for (let i = 0; i < 400 && !auraOf(u, 12536); i++) f.fire(u, t, 'spellHit', frostbolt, false);
    expect(auraOf(u, 12536)).toBeDefined();
    expect(cost(u, frostbolt)).toBe(0);
    const mana = u.mana;
    f.castNow(u, frostbolt, t);
    f.advance(f.now + 4000);
    expect(auraOf(u, 12536)).toBeUndefined();
    expect(u.mana).toBeGreaterThanOrEqual(mana - 1);
    expect(cost(u, frostbolt)).toBe(full);
  });

  it('Improved Blizzard: each tick of Blizzard chills the target', () => {
    const u = mage({ 'Improved Blizzard': 3 });
    const t = foe();
    const f = fightOf([u], [t], 4);
    for (let i = 0; i < 30 && !auraOf(t, 12486); i++) f.fire(u, t, 'periodic', spell('Blizzard'));
    expect(auraOf(t, 12486)).toMatchObject({ kind: 'slow' });
    const none = mage();
    const g = fightOf([none], [foe()], 4);
    for (let i = 0; i < 30; i++) g.fire(none, g.foes[0], 'periodic', spell('Blizzard'));
    expect(g.foes[0].auras.some((a) => a.kind === 'slow')).toBe(false);
  });

  it('Arcane Mind raises the mana, Arcane Subtlety the spell penetration, and the target’s resistance counts less', () => {
    const base = mage();
    const u = mage({ 'Arcane Mind': 5, 'Arcane Subtlety': 2 });
    expect(u.stats.manaMax).toBeCloseTo(base.stats.manaMax * 1.1, 0);
    expect(u.stats.spellPen).toBe(10);
    expect(base.stats.spellPen).toBe(0);
    const t = foe();
    t.stats.resist.fire = 150;
    expect(resistFraction(u, t, 'fire')).toBeLessThan(resistFraction(base, t, 'fire'));
    // (CMaNGOS's curve: (150 - 10) over 5 × 60, × 0.75: 35 %, the table's mean at that row.)
    expect(resistFraction(u, t, 'fire')).toBeCloseTo(((150 - 10) / (5 * 60)) * 0.75, 2);
  });
});

describe('the scripts', () => {
  it('Ignite: a fire crit sets the target burning for its rank × 4 % of the blow a tick, twice', () => {
    const u = mage({ Ignite: 5 }, { crit: true });
    const t = foe();
    const f = fightOf([u], [t], 5);
    f.castNow(u, spell('Fireball'), t);
    f.advance(f.now + 9000);
    const crits = hitsOf(f, u.id, spell('Fireball').id, 'crit');
    expect(crits.length).toBeGreaterThan(0);
    const ticks = hitsOf(f, u.id, 12654, 'periodic');
    expect(ticks).toHaveLength(2);
    const blow = crits[0].amount!;
    for (const k of ticks) expect(Math.abs(k.amount! - blow * 0.2)).toBeLessThanOrEqual(2);
  });

  it('Ignite: a frost crit, or a hit that is no crit, lays none', () => {
    const u = mage({ Ignite: 5 }, { crit: true });
    const t = foe();
    const f = fightOf([u], [t], 5);
    f.castNow(u, spell('Frostbolt'), t);
    f.advance(f.now + 5000);
    expect(f.log.filter((r) => r.spell === 12654)).toHaveLength(0);
    const v = mage({ Ignite: 5 });
    v.base.spellCrit = 0;
    v.dirty = true;
    const g = fightOf([v], [foe()], 5);
    g.castNow(v, spell('Fireball'), g.foes[0]);
    g.advance(g.now + 5000);
    expect(g.log.filter((r) => r.spell === 12654)).toHaveLength(0);
  });

  it('Combustion: a stack of crit a fire hit, the third crit ends it all', () => {
    const u = mage({ Combustion: 1 }, { crit: true });
    const t = foe();
    const f = fightOf([u], [t], 6);
    expect(modsOf(u, spell('Scorch')).crit).toBe(0);
    f.castNow(u, spell('Combustion'), u);
    expect(auraOf(u, 28682)?.stacks).toBe(1);
    expect(modsOf(u, spell('Scorch')).crit).toBe(10);
    expect(modsOf(u, spell('Frostbolt')).crit).toBe(0);
    const scorch = spell('Scorch');
    f.castNow(u, scorch, t);
    f.advance(f.now + 2500);
    // The first crit: 2 left, a stack more.
    expect(auraOf(u, 28682)?.stacks).toBe(2);
    f.castNow(u, scorch, t);
    f.advance(f.now + 2500);
    expect(auraOf(u, 28682)?.stacks).toBe(3);
    f.castNow(u, scorch, t);
    f.advance(f.now + 2500);
    expect(auraOf(u, 28682)).toBeUndefined();
    expect(modsOf(u, scorch).crit).toBe(0);
  });

  it('Shatter: +10 % crit a rank against a target a frost spell roots, nothing otherwise', () => {
    const u = mage({ Shatter: 3 });
    const base = mage();
    const t = foe();
    const fb = spell('Fireball');
    expect(critChance(u, fb, t)).toBe(critChance(base, fb, t));
    const nova = spell('Frost Nova');
    const root: Aura = { id: nova.id, kind: 'root', key: 'nova', by: u.id, target: t.id, until: 1e9, amount: 0, school: 'frost', stacks: 1, spell: nova, effect: 1 };
    t.auras.push(root);
    expect(critChance(u, fb, t) - critChance(base, fb, t)).toBeCloseTo(30, 5);
    expect(critChance(u, spell('Frostbolt'), t) - critChance(base, spell('Frostbolt'), t)).toBeCloseTo(30, 5);
    // The tooltip's chance, with no target, is the plain one.
    expect(critChance(u, fb)).toBe(critChance(base, fb));
    // A root of another school does not freeze.
    root.spell = { ...nova, school: 'nature' };
    expect(critChance(u, fb, t)).toBe(critChance(base, fb, t));
  });

  it('Shatter: Frost Nova cast by the mage freezes the target for it', () => {
    const u = mage({ Shatter: 5 });
    const t = foe();
    const f = fightOf([u], [t], 8);
    for (let k = 0; k < 20 && !t.auras.some((a) => a.kind === 'root'); k++) {
      u.catCds.clear();
      f.castNow(u, spell('Frost Nova'), t);
      f.advance(f.now + 2000);
    }
    expect(t.auras.some((a) => a.kind === 'root' && a.spell.school === 'frost')).toBe(true);
    expect(critChance(u, spell('Scorch'), t) - critChance(mage(), spell('Scorch'), t)).toBeCloseTo(50, 5);
  });

  it('Master of Elements: a fire or frost crit gives back its rank × 10 % of the base cost, once a cast', () => {
    const run = (named: Record<string, number>): { mana: number; u: Unit } => {
      const u = mage(named, { crit: true });
      const t = foe();
      const f = fightOf([u], [t], 9);
      f.castNow(u, spell('Fire Blast'), t);
      return { mana: u.mana, u };
    };
    const a = run({});
    const b = run({ 'Master of Elements': 3 });
    const fb = spell('Fire Blast');
    expect(b.mana - a.mana).toBeCloseTo(fb.cost * 0.3, 3);
    // An arcane crit gives nothing.
    const u = mage({ 'Master of Elements': 3 }, { crit: true });
    const t = foe();
    const f = fightOf([u], [t], 9);
    f.castNow(u, spell('Arcane Explosion'), t);
    const c = mage({}, { crit: true });
    const g = fightOf([c], [foe()], 9);
    g.castNow(c, spell('Arcane Explosion'), g.foes[0]);
    expect(u.mana).toBeCloseTo(c.mana, 3);
  });

  it('Magic Absorption: a spell fully resisted gives back its rank in percent of the mana, and +2 resistance a rank', () => {
    const u = mage({ 'Magic Absorption': 5 });
    const t = foe();
    const f = fightOf([u], [t], 1);
    u.mana = 0;
    f.fire(u, t, 'resist');
    expect(u.mana).toBeCloseTo(u.manaMax * 0.05, 3);
    expect(u.stats.resist.fire).toBe(10);
  });

  it('Wand Specialization: the wand’s blows, not the spells', () => {
    const base = mage();
    const u = mage({ 'Wand Specialization': 2 });
    const t = foe();
    expect(damageMult(u, t, undefined)).toBe(1);
    u.stats.ranged = { min: 100, max: 120, speedMs: 1500, wand: true, school: 'arcane' };
    expect(damageMult(u, t, undefined)).toBeCloseTo(1.25, 5);
    expect(damageMult(u, t, spell('Fireball'))).toBe(1);
    expect(u.stats.damageDone.fire ?? 0).toBe(base.stats.damageDone.fire ?? 0);
    u.autoMelee = true;
    expect(damageMult(u, t, undefined)).toBe(1);
  });

  it('Arcane Resilience: armor equal to half the intellect', () => {
    const base = mage();
    const u = mage({ 'Arcane Resilience': 1 });
    expect(u.stats.armor - base.stats.armor).toBeCloseTo(base.stats.int * 0.5, 3);
    expect(base.stats.int).toBeGreaterThan(50);
  });
});

describe('the talent spells', () => {
  it('Presence of Mind: the next cast is instant, and spends the aura', () => {
    const u = mage({ 'Presence of Mind': 1 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    const fb = spell('Fireball');
    expect(castTime(u, fb)).toBeGreaterThan(0);
    f.castNow(u, spell('Presence of Mind'), u);
    expect(auraOf(u, 12043)).toBeDefined();
    expect(castTime(u, fb)).toBe(0);
    f.advance(f.now + 1500);
    f.castNow(u, fb, t);
    expect(auraOf(u, 12043)).toBeUndefined();
    expect(castTime(u, fb)).toBeGreaterThan(0);
    // The cooldown is three minutes.
    expect(u.catCds.get(spell('Presence of Mind').category!)).toBeGreaterThan(f.now + 100000);
  });

  it('Arcane Power: +30 % damage and +30 % cost on the mage’s spells for 15 s', () => {
    const u = mage({ 'Arcane Power': 1 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    const fb = spell('Fireball');
    const before = cost(u, fb);
    f.castNow(u, spell('Arcane Power'), u);
    const m = modsOf(u, fb);
    expect(m.dmgPct).toBe(30);
    expect(m.costPct).toBe(30);
    expect(cost(u, fb)).toBeCloseTo(before * 1.3, 5);
    f.advance(f.now + 16000);
    expect(auraOf(u, 12042)).toBeUndefined();
    expect(cost(u, fb)).toBe(before);
  });

  it('Cold Snap: frees the frost spells’ cooldowns, and keeps its own', () => {
    const u = mage({ 'Cold Snap': 1 });
    const t = foe();
    const f = fightOf([u], [t], 3);
    const nova = spell('Frost Nova');
    const block = spell('Ice Block');
    const fire = spell('Fire Blast');
    u.catCds.set(nova.category!, 1e9);
    u.catCds.set(block.category!, 1e9);
    u.catCds.set(fire.category!, 1e9);
    f.castNow(u, spell('Cold Snap'), u);
    expect(u.catCds.has(nova.category!)).toBe(false);
    expect(u.catCds.has(block.category!)).toBe(false);
    // The fire spells keep theirs.
    expect(u.catCds.get(fire.category!)).toBe(1e9);
    expect(u.cds.get(spell('Cold Snap').id)).toBeGreaterThan(f.now + 500000);
  });

  it('Pyroblast, Blast Wave, Ice Block and Ice Barrier are cast by a mage who holds them', () => {
    for (const [talent, name] of [['Pyroblast', 'Pyroblast'], ['Blast Wave', 'Blast Wave'], ['Ice Block', 'Ice Block'], ['Ice Barrier', 'Ice Barrier']] as const) {
      const u = mage({ [talent]: 1 });
      const t = foe();
      const f = fightOf([u], [t], 3);
      const s = spell(name);
      f.castNow(u, s, name === 'Ice Block' || name === 'Ice Barrier' ? u : t);
      f.advance(f.now + 7000);
      expect(f.log.some((r) => r.by === u.id && r.spell === s.id), name).toBe(true);
    }
  });

  it('Ice Block is played: the mage takes nothing for its 10 seconds, and it is a defensive on the Frost build’s bar (issue #127)', () => {
    const u = mage({ 'Ice Block': 1 });
    const t = creatureUnit(CONTENT, { ...plainCreature(60), hp: [1e7, 1e7] }, 60, { id: 'beast' });
    const f = fightOf([u], [t], 3);
    const hp = u.hp;
    f.castNow(u, spell('Ice Block'), u);
    f.advance(f.now + 9000);
    expect(u.hp).toBe(hp);
    expect(f.log.some((r) => r.kind === 'immune' && r.to === u.id)).toBe(true);
    expect(CONTENT.spells[spell('Ice Block').id].effects.filter((e) => e.kind === 'aura' && e.aura === 'immuneSchool')).toHaveLength(2);
    const frost = buildLines(CONTENT, 'Mage', 'dps', talentsByName('Mage', { 'Ice Block': 1 }), 0);
    expect(frost).toContain('Ice Block');
    expect(frost).toContain('Frostbolt');
    expect(frost.length).toBeLessThanOrEqual(10);
  });

  it('are on the bar of whoever holds them, behind the line’s own talent', () => {
    const none = rotationOf(CONTENT, 'Mage', 'dps', {});
    // A mage with no talent plays the ten lines of before the trees, in their order.
    expect(none).toEqual(['Arcane Intellect', 'Evocation', 'Polymorph', 'Counterspell', 'Frost Nova', 'Cone of Cold', 'Blizzard', 'Arcane Explosion', 'Fire Blast', 'Frostbolt']);
    const ranks = talentsByName('Mage', { 'Cold Snap': 1, 'Ice Barrier': 1, 'Ice Block': 1, 'Presence of Mind': 1, 'Arcane Power': 1, Pyroblast: 1, 'Blast Wave': 1, Combustion: 1 });
    const bar = rotationOf(CONTENT, 'Mage', 'dps', ranks);
    expect(bar).toHaveLength(10);
    expect(bar).toContain('Cold Snap');
    // (The role's list is ten slots, and its first ten held lines cut the filler: a build brings its own rotation, sim/talents.ts buildLines.)
    // Whoever holds the talent lines of a build plays that build's rotation, which keeps its filler: Frostbolt, or Fireball for Fire.
    const cases: Array<[Record<string, number>, number, string]> = [[{ 'Cold Snap': 1, 'Ice Barrier': 1 }, 0, 'Frostbolt'], [{ 'Presence of Mind': 1, 'Arcane Power': 1 }, 1, 'Frostbolt'], [{ Pyroblast: 1, Combustion: 1 }, 2, 'Fireball']];
    for (const [named, variant, filler] of cases) {
      const held = talentsByName('Mage', named);
      expect(matchingVariant(CONTENT, 'Mage', 'dps', held), JSON.stringify(named)).toBe(variant);
      const lines = buildLines(CONTENT, 'Mage', 'dps', held, variant);
      expect(lines.length, JSON.stringify(named)).toBeLessThanOrEqual(10);
      // (With a talent line of the build still missing, the lines listed after the filler take the free slots: they never play.)
      expect(lines, JSON.stringify(named)).toContain(filler);
    }
  });
});

describe('the builds', () => {
  const VARIANTS = CONTENT.classes.Mage.hero!.builds!.dps!;

  it('are three of 51 points, legal point by point, and the content validates', () => {
    expect(validateContent(CONTENT)).toEqual([]);
    expect(VARIANTS).toHaveLength(3);
    for (let v = 0; v < VARIANTS.length; v++) {
      const pts = buildPoints(CONTENT, 'Mage', 'dps', v);
      expect(pts, `variant ${v}`).toHaveLength(51);
      const ranks: Record<number, number> = {};
      for (const id of pts) ranks[id] = (ranks[id] ?? 0) + 1;
      expect(legal(CONTENT, 'Mage', 60, ranks), `variant ${v}`).toBe(true);
    }
  });

  it('a level-60 partner of each plays a fight without error', () => {
    for (let v = 0; v < VARIANTS.length; v++) {
      const ranks: Record<number, number> = {};
      for (const id of buildPoints(CONTENT, 'Mage', 'dps', v)) ranks[id] = (ranks[id] ?? 0) + 1;
      const m = mate('Mage', 60, 'dps', `Variant ${v}`, null, rotationOf(CONTENT, 'Mage', 'dps', ranks) as string[], { talentSet: talentSetOf(CONTENT, 'Mage', ranks) });
      const c = plainCreature(60);
      const f = fightOf([m], [creatureUnit(CONTENT, c, 60, { id: 'foe', name: c.name })], 11);
      expect(f.run(180000), `variant ${v}`).not.toBe('timeout');
      expect(m.meter.dealt).toBeGreaterThan(0);
    }
  });

  it('the first out-damages the same mage with no talents, in the same seeded fights', () => {
    const ranks: Record<number, number> = {};
    for (const id of buildPoints(CONTENT, 'Mage', 'dps', 0)) ranks[id] = (ranks[id] ?? 0) + 1;
    const total = (talented: boolean): number => {
      let dealt = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = game(1, { cls: 'Mage', race: 'humain', level: 60 });
        const lines = buildLines(CONTENT, 'Mage', 'dps', talented ? ranks : {}, talented ? 0 : null) as string[];
        const rot = compact(resolveRotation(CONTENT, 'Mage', lines, null, 60, talented ? ranks : undefined));
        const u = heroUnit(CONTENT, g.player, { role: 'dps' }, rot, { id: 'hero', ...(talented ? { talentSet: talentSetOf(CONTENT, 'Mage', ranks) } : {}) });
        const t = dummy(60, { hp: 1e9, armor: 3000 });
        const f = fightOf([u], [t], seed, false);
        f.advance(120000);
        dealt += u.meter.dealt;
      }
      return dealt;
    };
    const with51 = total(true);
    const none = total(false);
    expect(with51).toBeGreaterThan(none);
    void creatureNamed;
  });
});

describe('Arcane Meditation', () => {
  it('keeps 5, 10, 15 % of the mana regeneration while casting (the share `castRegen` holds, as the priest’s Meditation)', () => {
    expect(mage().stats.castRegen).toBe(0);
    expect([1, 2, 3].map((r) => mage({ 'Arcane Meditation': r }).stats.castRegen)).toEqual([0.05, 0.1, 0.15]);
  });
});

describe('Improved Counterspell', () => {
  /** One Counterspell on a foe in the middle of a cast: whether it cut it, and whether the foe is silenced (spell 18469) after. */
  function counter(named: Record<string, number>, seed: number, casting = true): { cut: boolean; silenced: boolean } {
    const u = mage(named);
    const caster = foe();
    if (casting) caster.casting = { spell: spell('Fireball'), target: u.id, until: 1e9, start: 0, full: 1e9 };
    const f = fightOf([u], [caster], seed);
    f.castNow(u, spell('Counterspell'), caster);
    return { cut: f.log.some((r) => r.kind === 'interrupt'), silenced: !!auraOf(caster, 18469) };
  }

  it('silences the caster it interrupted: sure at rank 2, never when the Counterspell cut nothing or was resisted', () => {
    let cuts = 0;
    let misses = 0;
    let silenced = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const got = counter({ 'Improved Counterspell': 2 }, seed);
      // (The silence is a spell of its own with its own roll to hit, as the proc of Classic's data was: a cut Counterspell silences nearly always, a failed one never.)
      if (got.silenced) expect(got.cut, `seed ${seed}`).toBe(true);
      silenced += got.silenced ? 1 : 0;
      if (got.cut) cuts++;
      else misses++;
      expect(counter({ 'Arcane Meditation': 1 }, seed).silenced, `seed ${seed}, no talent`).toBe(false);
      // (A Counterspell with nothing to cut was a « cast » of Counterspell before: it silenced anyway.)
      expect(counter({ 'Improved Counterspell': 2 }, seed, false).silenced, `seed ${seed}, nothing cast`).toBe(false);
    }
    expect(cuts).toBeGreaterThan(30);
    expect(misses).toBeGreaterThan(0);
    expect(silenced).toBeGreaterThan(cuts * 0.8);
  });

  it('rolls its chance once a landed interrupt: 50 % at rank 1', () => {
    let cuts = 0;
    let silenced = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const got = counter({ 'Improved Counterspell': 1 }, seed);
      if (got.cut) cuts++;
      if (got.silenced) silenced++;
    }
    expect(silenced / cuts).toBeGreaterThan(0.38);
    expect(silenced / cuts).toBeLessThan(0.62);
  });
});

describe('the gaps the trees left (issue #131)', () => {
  it('Arcane Resilience reads the total intellect, a buff’s too', () => {
    const base = mage({ 'Arcane Resilience': 1 });
    const fb = mage({ 'Arcane Resilience': 1 });
    const f = fightOf([fb], [foe()], 3);
    const armor = fb.stats.armor;
    f.castNow(fb, spell('Arcane Intellect'), fb);
    const gained = fb.stats.int - base.stats.int;
    expect(gained).toBeGreaterThan(0);
    // (The buff's own armor is none: the armor gained is the talent's half of the intellect it gave.)
    expect(fb.stats.armor - armor).toBeCloseTo(gained * 0.5, 3);
  });

  it('the threat talents lower the threat of their school only', () => {
    const bare = mage();
    // (Arcane Subtlety 2 ranks: -20 / -40 % of the arcane; Frost Channeling 3: -10 / -20 / -30 % of the frost; Burning Soul 2: -15 / -30 % of the fire.)
    const cases: Array<[string, number, string, string, number]> = [
      ['Arcane Subtlety', 2, 'Arcane Missiles', 'Fireball', 0.6],
      ['Frost Channeling', 3, 'Frostbolt', 'Fireball', 0.7],
      ['Burning Soul', 2, 'Fireball', 'Frostbolt', 0.7],
    ];
    for (const [talent, rank, own, other, k] of cases) {
      const u = mage({ [talent]: rank });
      expect(u.stats.threatMult, talent).toBe(1);
      expect(threatOf(u, spell(own), 1000) / threatOf(bare, spell(own), 1000), `${talent} on ${own}`).toBeCloseTo(k, 9);
      expect(threatOf(u, spell(other), 1000), `${talent} leaves ${other}`).toBe(threatOf(bare, spell(other), 1000));
      expect(threatOf(u, undefined, 1000), `${talent} leaves a white blow`).toBe(threatOf(bare, undefined, 1000));
    }
  });
});
