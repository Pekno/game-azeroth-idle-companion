import { describe, expect, it, vi } from 'vitest';
import { Rng } from '../../src/sim/rng.ts';
import type { AuraKind, SpellDef } from '../../src/content/types.ts';
import { compact, creatureUnit, resolveRotation, type Aura, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { conditionOf } from '../../src/sim/combat/rotation.ts';
import { damageImmune, refusesSpell } from '../../src/sim/combat/immunity.ts';
import { critChance, spellHit, spellTable } from '../../src/sim/combat/table.ts';
import { foeDamage, profile } from '../../src/sim/combat/estimate.ts';
import { formatRecord, type LogContext } from '../../src/ui/combat-log.ts';
import { describe as describeSpell } from '../../src/ui/spell-text.ts';
import { CONTENT } from './helpers/content.ts';
import { creatureNamed, dummy, fightOf, hero, mate, plainCreature, rankOf } from './helpers/combat.ts';
import { talentSetByName, talentsByName } from './helpers/talents.ts';

/*
 * The immunities (issue #127): the importer says which immunity an aura is, the fight plays them (a school immunity nullifies the foe's damage
 * and harmful auras of its schools, a mechanic or state immunity refuses the auras of that kind, an immunity that purges takes off what it
 * makes the holder immune to), a creature's own bubble works as a hero's, and the estimate and the tooltip say what the fight plays.
 */

const ICE_BLOCK = CONTENT.spells[11958];
const DIVINE_SHIELD = CONTENT.spells[642];
const DEATH_WISH = CONTENT.spells[12328];
const BESTIAL_WRATH = CONTENT.spells[19574];
const FLAME_WARD = CONTENT.spells[4979];

const kinds = (s: SpellDef): Array<[AuraKind, number | undefined]> => s.effects.flatMap((e) => (e.kind === 'aura' && e.aura.startsWith('immune') ? [[e.aura, e.misc] as [AuraKind, number | undefined]] : []));
const mage = (named: Record<string, number> = { 'Ice Block': 1 }): Unit => hero('Mage', 60, 'dps', [], 'hero', { talentSet: talentSetByName('Mage', named) });
const mob = (id = 'foe', hp = 1e7, side: 'party' | 'foe' = 'foe'): Unit => creatureUnit(CONTENT, { ...plainCreature(60), hp: [hp, hp] }, 60, { id, side });
const hpOf = (u: Unit): number => u.hp;
const records = (f: Fight, kind: string, to?: string) => f.log.filter((r) => r.kind === kind && (!to || r.to === to));

describe('the importer says which immunity an aura is', () => {
  it('Ice Block and Divine Shield: school immunities over every school, in two masks', () => {
    expect(kinds(ICE_BLOCK)).toEqual([['immuneSchool', 1], ['immuneSchool', 126]]);
    expect(kinds(DIVINE_SHIELD)).toEqual([['immuneSchool', 1], ['immuneSchool', 126]]);
    expect(ICE_BLOCK.purgesImmune && DIVINE_SHIELD.purgesImmune).toBe(true);
  });

  it('Death Wish: the fear mechanic; Bestial Wrath: the stun mechanic; Recklessness: the fear state', () => {
    expect(kinds(DEATH_WISH)).toEqual([['immuneMechanic', 5]]);
    expect(kinds(BESTIAL_WRATH)).toEqual([['immuneMechanic', 12]]);
    expect(kinds(CONTENT.spells[13847])).toEqual([['immuneState', 7]]);
    expect(kinds(FLAME_WARD)).toEqual([['immuneSchool', 4]]);
  });

  it('no aura is the old flat « immune » any more, and a school immunity always says its mask', () => {
    for (const s of Object.values(CONTENT.spells)) for (const e of s.effects) if (e.kind === 'aura') {
      expect(e.aura as string, s.name).not.toBe('immune');
      if (e.aura === 'immuneSchool' || e.aura === 'immuneDamage') expect(e.misc, s.name).toBeGreaterThanOrEqual(1);
    }
  });

  it('the harmful auras carry their mechanic: a Fear is mechanic 5, a Polymorph 17, a Frost Nova root 7', () => {
    const mech = (s: SpellDef, aura: AuraKind): number | undefined => s.effects.find((e) => e.kind === 'aura' && e.aura === aura)?.['mech' as never];
    expect(mech(CONTENT.spells[7399], 'fear')).toBe(5);
    expect(mech(rankOf('Mage', 'Polymorph'), 'stun')).toBe(17);
    expect(mech(rankOf('Mage', 'Frost Nova'), 'root')).toBe(7);
  });

  it('a spell the dump marks « unaffected by invulnerability » says so', () => {
    expect(Object.values(CONTENT.spells).filter((s) => s.ignoresImmunity).length).toBeGreaterThan(20);
  });
});

describe('a school immunity: Ice Block', () => {
  it('stuns the mage for 10 s and protects him from every school, white blows included', () => {
    const u = mage();
    const t = mob();
    const f = fightOf([u], [t], 5);
    const before = hpOf(u);
    f.castNow(u, ICE_BLOCK, u);
    expect(u.stunnedUntil).toBeGreaterThanOrEqual(f.now + 9990);
    f.advance(f.now + 9500);
    expect(hpOf(u)).toBe(before);
    expect(records(f, 'immune', u.id).length).toBeGreaterThan(2);
    expect(records(f, 'hit', u.id).length + records(f, 'crit', u.id).length).toBe(0);
    // Ice Block fades at 10 s, the foe's blows land again.
    f.advance(f.now + 15000);
    expect(hpOf(u)).toBeLessThan(before);
  });

  it('refuses a foe’s spell of any school and its harmful aura, but not a friend’s heal', () => {
    const u = mage();
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const priest = mate('Prêtre', 60, 'heal', 'Anya', null, [], { id: 'priest' });
    const f = fightOf([u, priest], [lock], 7);
    f.castNow(u, ICE_BLOCK, u);
    const n = u.auras.length;
    for (const s of [rankOf('Démoniste', 'Shadow Bolt'), rankOf('Démoniste', 'Corruption'), CONTENT.spells[7399]]) { f.castNow(lock, { ...s, steady: true }, u); f.advance(f.now + 3200); }
    expect(records(f, 'immune', u.id).length).toBeGreaterThanOrEqual(3);
    expect(u.auras).toHaveLength(n);
    u.hp = 100;
    const heal = rankOf('Prêtre', 'Flash Heal');
    f.castNow(priest, heal, u);
    f.advance(f.now + 2500);
    expect(u.hp).toBeGreaterThan(100);
  });

  it('takes off the harmful auras it makes him immune to, as Classic’s purging immunities do', () => {
    const u = mage();
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([u], [lock], 7);
    f.castNow(lock, rankOf('Démoniste', 'Corruption'), u);
    f.castNow(lock, rankOf('Démoniste', 'Curse of Agony'), u);
    expect(u.auras.some((a) => a.by === 'lock')).toBe(true);
    f.castNow(u, ICE_BLOCK, u);
    expect(u.auras.some((a) => a.by === 'lock')).toBe(false);
    expect(records(f, 'fade').some((r) => r.by === 'lock' && r.to === u.id)).toBe(true);
  });

  it('cannot be refused by his own stun: the self-cast goes through', () => {
    const u = mage();
    const f = fightOf([u], [mob()], 5);
    f.castNow(u, ICE_BLOCK, u);
    expect(u.auras.some((a) => a.kind === 'stun')).toBe(true);
  });
});

describe('a partial school immunity, a mechanic immunity and a state immunity', () => {
  it('Quick Flame Ward: fire damage is nullified, frost is not', () => {
    const warded = mob('warded', 1e6);
    const hitter = hero('Mage', 60, 'dps', []);
    const f = fightOf([hitter], [warded], 3);
    f.castNow(warded, FLAME_WARD, warded);
    f.advance(f.now + 1600);
    const hp = hpOf(warded);
    expect(damageImmune(warded, 'fire')).toBe(true);
    expect(damageImmune(warded, 'frost')).toBe(false);
    // (Steady: the warded creature's blows would push these casts past their windows, #579.)
    f.castNow(hitter, { ...rankOf('Mage', 'Fireball'), steady: true }, warded);
    f.advance(f.now + 4000);
    expect(hpOf(warded)).toBe(hp);
    expect(records(f, 'immune', 'warded').some((r) => r.school === 'fire')).toBe(true);
    // (The ward is gone after 10 s; before, a frost spell hurts.)
    f.castNow(hitter, { ...rankOf('Mage', 'Frostbolt'), steady: true }, warded);
    f.advance(f.now + 4000);
    expect(hpOf(warded)).toBeLessThan(hp);
  });

  it('Death Wish refuses a Fear (mechanic 5) and takes off the one that is on, but not a stun', () => {
    const w = hero('Guerrier', 60, 'dps', []);
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([w], [lock], 4);
    const fear = CONTENT.spells[7399];
    for (let i = 0; i < 6 && !w.auras.some((a) => a.kind === 'fear'); i++) { f.castNow(lock, fear, w); f.advance(f.now + 1800); }
    expect(w.auras.some((a) => a.kind === 'fear')).toBe(true);
    f.castNow(w, DEATH_WISH, w);
    expect(w.auras.some((a) => a.kind === 'fear')).toBe(false);
    for (let i = 0; i < 6; i++) { f.castNow(lock, fear, w); f.advance(f.now + 2000); }
    expect(w.auras.some((a) => a.kind === 'fear')).toBe(false);
    expect(records(f, 'immune', w.id).length).toBeGreaterThan(0);
  });

  it('a mechanic immunity refuses only its mechanic: Bestial Wrath’s stun immunity on a pet, a Fear still lands', () => {
    const pet = mob('pet', 1e6, 'party');
    pet.owner = 'hero';
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const owner = hero('Chasseur', 60, 'dps', []);
    const f = fightOf([owner, pet], [lock], 9);
    f.castNow(owner, BESTIAL_WRATH, pet);
    expect(pet.auras.some((a) => a.kind === 'immuneMechanic')).toBe(true);
    const stun = Object.values(CONTENT.spells).find((s) => s.effects.some((e) => e.kind === 'aura' && e.aura === 'stun' && e.mech === 12 && e.target === 'enemy') && s.castMs === 0 && s.durationMs > 0 && s.durationMs < 10000 && !s.morph);
    expect(stun).toBeDefined();
    for (let i = 0; i < 8; i++) { f.castNow(lock, stun!, pet); f.advance(f.now + 2000); }
    expect(pet.auras.some((a) => a.kind === 'stun')).toBe(false);
    expect(records(f, 'immune', 'pet').length).toBeGreaterThan(0);
  });

  it('a state immunity (Recklessness: fear, aura 7) refuses a fear and nothing else', () => {
    const w = hero('Guerrier', 60, 'dps', []);
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([w], [lock], 4);
    f.castNow(w, CONTENT.spells[13847], w);
    for (let i = 0; i < 4; i++) { f.castNow(lock, CONTENT.spells[7399], w); f.advance(f.now + 2000); }
    expect(w.auras.some((a) => a.kind === 'fear')).toBe(false);
    expect(records(f, 'immune', w.id).length).toBeGreaterThan(0);
  });
});

describe('the same rules for everyone: a creature’s bubble', () => {
  it('a creature that casts Divine Shield on itself takes nothing for 12 s, whoever hits it', () => {
    const boss = mob('boss', 1e6);
    const m = hero('Mage', 60, 'dps', ['Fireball', 'Frostbolt']);
    const w = hero('Guerrier', 60, 'dps', ['Heroic Strike'], 'war');
    const f = fightOf([m, w], [boss], 11);
    f.castNow(boss, CONTENT.spells[13874], boss);
    const hp = hpOf(boss);
    f.advance(f.now + 8000);
    expect(hpOf(boss)).toBe(hp);
    expect(records(f, 'immune', 'boss').length).toBeGreaterThan(3);
    f.advance(f.now + 20000);
    expect(hpOf(boss)).toBeLessThan(hp);
  });

  it('an enemy player and a partner hold a bubble the same way', () => {
    const pal = mate('Paladin', 60, 'tank', 'Brann', null, [], { id: 'pal' });
    const foePal = mate('Paladin', 60, 'tank', 'Korg', null, [], { side: 'foe', id: 'korg' });
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([pal], [foePal, lock], 8);
    f.castNow(pal, DIVINE_SHIELD, pal);
    f.castNow(foePal, DIVINE_SHIELD, foePal);
    const a = hpOf(pal);
    f.castNow(lock, rankOf('Démoniste', 'Shadow Bolt'), pal);
    expect(hpOf(pal)).toBe(a);
    const g = hpOf(foePal);
    f.castNow(pal, rankOf('Paladin', 'Holy Shock'), foePal);
    expect(hpOf(foePal)).toBe(g);
  });

  it('a spell unaffected by invulnerability goes through a bubble', () => {
    const through = Object.values(CONTENT.spells).find((s) => s.ignoresImmunity && s.effects.some((e) => e.kind === 'damage' && e.min > 0) && s.school !== 'physical' && s.castMs === 0);
    expect(through).toBeDefined();
    const holder = mob('holder', 1e7, 'party');
    const boss = mob('boss2', 1e7);
    const f = fightOf([holder], [boss], 2);
    f.castNow(holder, DIVINE_SHIELD, holder);
    const hp = hpOf(holder);
    f.castNow(boss, through!, holder);
    expect(hpOf(holder)).toBeLessThan(hp);
  });
});

describe('Ice Block on the mage’s bar', () => {
  it('is a defensive: Ice Block and Divine Shield, cast when the life runs low', () => {
    expect(conditionOf(ICE_BLOCK)).toBe('defensive');
    expect(conditionOf(DIVINE_SHIELD)).toBe('defensive');
    expect(conditionOf(DEATH_WISH)).not.toBe('defensive');
  });

  it('is cast by a mage whose life is low, and not before', () => {
    const u = hero('Mage', 60, 'dps', [], 'hero', { talentSet: talentSetByName('Mage', { 'Ice Block': 1 }) });
    u.rotation = compact(resolveRotation(CONTENT, 'Mage', ['Ice Block', 'Frostbolt'], null, 60, talentsByName('Mage', { 'Ice Block': 1 })));
    expect(u.rotation.map((r) => r.spell.name)).toContain('Ice Block');
    const t = mob('big', 1e7);
    const f = fightOf([u], [t], 6);
    f.advance(f.now + 3000);
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === ICE_BLOCK.id)).toBe(false);
    u.hp = u.stats.hpMax * 0.2;
    u.dirty = true;
    f.castNow(u, rankOf('Mage', 'Frostbolt'), t);
    f.advance(f.now + 8000);
    expect(f.log.some((r) => r.kind === 'cast' && r.spell === ICE_BLOCK.id) || f.log.some((r) => r.spell === ICE_BLOCK.id && r.kind === 'gain')).toBe(true);
  });
});

describe('the estimate follows the fight', () => {
  it('a foe holding an immunity takes no white blows and no spell of its school in the profile', () => {
    const u = hero('Guerrier', 60, 'dps', ['Heroic Strike'], 'war');
    const m = hero('Mage', 60, 'dps', ['Fireball', 'Frostbolt']);
    const t = dummy(60, { id: 'est' });
    expect(profile(u, t).white).toBeGreaterThan(0);
    const bubble = mob('b');
    const f = fightOf([u, m], [bubble], 1);
    f.castNow(bubble, DIVINE_SHIELD, bubble);
    expect(profile(u, bubble).white).toBe(0);
    expect(profile(m, bubble).mana + profile(m, bubble).free).toBe(0);
    f.castNow(bubble, FLAME_WARD, bubble);
  });

  it('a creature that bubbles itself on a timer prices its bubble as time the party waits', () => {
    const c = Object.values(CONTENT.creatures).find((x) => x.casts?.some((k) => !k.once && !k.whenCasting && (CONTENT.spells[k.spell]?.effects ?? []).some((e) => e.kind === 'aura' && e.aura === 'immuneSchool' && e.misc === 126 || (e.kind === 'aura' && e.aura === 'immuneSchool' && e.misc === 1))));
    if (!c) return; // (no creature of the world casts one on a timer: nothing to price)
    const u = creatureUnit(CONTENT, c, c.level[1], { id: 'x' });
    expect(u.spellEst!.immune).toBeGreaterThan(0);
    expect(u.spellEst!.immune).toBeLessThanOrEqual(0.6);
    expect(foeDamage(u, hero('Guerrier', 60, 'tank', []), 30, false)).toBeGreaterThanOrEqual(0);
  });

  it('no creature the world has holds the estimate to nothing: the share is capped', () => {
    for (const c of Object.values(CONTENT.creatures)) {
      const u = creatureUnit(CONTENT, c, c.level[1], { id: 'y' });
      expect(u.spellEst!.immune).toBeLessThanOrEqual(0.6);
      expect(u.spellEst!.immune).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('the tooltip says what the fight plays', () => {
  const plain = { cost: 0, castMs: 0, channel: false, cooldownMs: 0, crit: 0, effects: [] };
  const says = (s: SpellDef): string[] => describeSpell(s, plain);

  it('Ice Block says invulnerable once, and the stun it carries', () => {
    const lines = says(ICE_BLOCK);
    expect(lines.filter((l) => l.includes('invulnérable'))).toEqual(['Te rend invulnérable pendant 10 s.']);
  });

  it('Death Wish: fear; Bestial Wrath: the pet and the stun; Flame Ward: the fire damage; Recklessness: fear again', () => {
    expect(says(DEATH_WISH)).toContain('T’immunise contre la peur pendant 30 s.');
    expect(says(BESTIAL_WRATH).join(' ')).toContain('Immunise ton familier contre l’étourdissement');
    expect(says(FLAME_WARD).join(' ')).toContain('contre les dégâts de Feu');
    expect(says(CONTENT.spells[13847]).join(' ')).toContain('contre la peur');
  });

  it('the log says it: « X est insensible à … »', () => {
    const ctx = { names: new Map([['hero', 'Toi'], ['foe', 'Gorak']]), content: CONTENT } as unknown as LogContext;
    const line = formatRecord(ctx, { t: 0, kind: 'immune', by: 'foe', to: 'hero', spell: 0, school: 'physical' });
    expect(line?.text).toContain('Tu es insensible à');
    const mine = formatRecord(ctx, { t: 0, kind: 'immune', by: 'hero', to: 'foe', spell: 133, school: 'fire' });
    expect(mine?.text).toContain('Gorak est insensible à');
  });
});

describe('a fight with no immunity is untouched', () => {
  it('replays bit for bit: same log whether the immunity module is asked or not (no immune record, no extra draw)', () => {
    const run = (): string => {
      const u = hero('Mage', 60, 'dps', ['Frostbolt']);
      const t = mob('foe', 3000);
      const f = fightOf([u], [t], 21);
      f.run();
      return JSON.stringify(f.log.map((r) => [r.t, r.kind, r.by, r.to, r.spell, r.amount]));
    };
    const a = run();
    expect(a).toBe(run());
    expect(a).not.toContain('"immune"');
  });
});

describe('creatureNamed is still the world’s', () => {
  it('Lieutenant Valorcall casts a Divine Shield the fight now plays', () => {
    const c = creatureNamed('Lieutenant Valorcall');
    expect(c.casts?.some((k) => CONTENT.spells[k.spell]?.effects.some((e) => e.kind === 'aura' && e.aura === 'immuneSchool'))).toBe(true);
  });
});

/*
 * The immunity checks and the hit roll follow CMaNGOS's Unit.cpp (issue #138): IsImmuneToSpell, IsImmuneToSpellEffect, IsImmuneToDamage and
 * Unit::SpellHitResult, each rule read from the source and one test each.
 */
const BANISH = CONTENT.spells[8994];
const STONESKIN = CONTENT.spells[28995];
const aura = (kind: AuraKind, misc: number, by: string, to: string): Aura => ({ id: 1, kind, key: `t-${kind}-${misc}`, by, target: to, until: 1e9, amount: 0, school: 'physical', stacks: 1, misc, spell: CONTENT.spells[1766], effect: 0 });
const lockFoe = (id = 'lock'): Unit => mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id });
/** Casts until `done` or ten tries, a foe's cast at a unit being a roll. */
const until = (f: Fight, cast: () => void, done: () => boolean): void => { for (let i = 0; i < 10 && !done(); i++) { cast(); f.advance(f.now + 2500); } };

describe('the importer reads what Unit.cpp reads (issue #138)', () => {
  it('a spell’s own Mechanic, NO_AVOIDANCE and ALWAYS_HIT, an interrupt’s mechanic, a creature’s SchoolImmuneMask', () => {
    expect(CONTENT.spells[1776].mech).toBe(14);
    expect(CONTENT.spells[8349].noAvoid).toBe(true);
    expect(CONTENT.spells[20467].alwaysHit).toBe(true);
    expect(CONTENT.spells[20188].alwaysHit).toBe(true);
    expect(CONTENT.spells[1766].effects.find((e) => e.kind === 'interrupt')).toEqual({ kind: 'interrupt', mech: 26 });
    expect(CONTENT.spells[2139].effects[0]).toEqual({ kind: 'interrupt', mech: 26 });
    const masked = Object.values(CONTENT.creatures).filter((c) => c.schoolImmune);
    expect(masked.length).toBe(125); // 124 before the re-import of 2026-12-04 (issue #225; the Son of Flame of issue #200, Ragnaros's script summon, mask 4), 121 before the re-import of 2026-12-02 (three masked creatures join: the Fam'retor Guardian and the Frenzied Black Drake, quest creatures of zones 3 and 46, and the Blackwing Spellbinder, a real patrol of Blackwing Lair, issue #37), 117 before Gothik’s four spectral adds (2026-11-25: Spectral Trainee, Death Knight, Horse and Rider, mask 124); 116 before the routes’ packs at their entry radius (2026-11-24: they pull a masked creature back in), 117 before the authored instance routes (issue #231: a masked creature no step reaches left the world)
    for (const c of masked) expect(c.schoolImmune, c.name).toBeLessThanOrEqual(127);
    expect(Object.values(CONTENT.spells).filter((s) => s.alwaysHit).length).toBe(14);
    expect(Object.values(CONTENT.spells).filter((s) => s.noAvoid).length).toBe(9);
  });
});

describe('the hit roll (Unit::SpellHitResult)', () => {
  const avoiding = (spell: SpellDef, seed: number): number => {
    const u = mage();
    const foe = mob('foe', 1e9);
    foe.stats.spellAvoid = 90;
    const f = fightOf([u], [foe], seed);
    for (let i = 0; i < 20; i++) { u.mana = u.manaMax; f.castNow(u, spell, foe); f.advance(f.now + 100); }
    // (Only the cast's own: Frost Armor's Chilled, laid by the foe's blows on the mage, is a spell that can be resisted too.)
    return records(f, 'resist', foe.id).filter((r) => r.spell === spell.id).length;
  };

  it('a spell of damage class none is never rolled: a foe that avoids 90 % of spells resists none of its casts', () => {
    expect(Object.values(CONTENT.spells).filter((s) => s.dmgClass === 'none' && s.effects.some((e) => e.kind === 'damage')).length).toBeGreaterThan(20);
    const bolt: SpellDef = { ...rankOf('Mage', 'Fireball'), castMs: 0, cost: 0 };
    expect(avoiding({ ...bolt, dmgClass: 'none' }, 3)).toBe(0);
    // (The same spell of class magic is resisted.)
    expect(avoiding(bolt, 3)).toBeGreaterThan(5);
  });

  it('a spell marked NO_AVOIDANCE is not rolled either (Fire Nova)', () => {
    const nova = CONTENT.spells[8349];
    expect(nova.dmgClass).toBe('magic');
    expect(avoiding(nova, 3)).toBe(0);
    expect(avoiding({ ...nova, noAvoid: undefined }, 3)).toBeGreaterThan(5);
  });

  it('an unrolled spell draws no random number for its hit', () => {
    const base = rankOf('Mage', 'Fireball');
    const draws = (spell: SpellDef): number => {
      const u = mage();
      const foe = mob('foe', 1e9);
      const f = fightOf([u], [foe], 4);
      const spy = vi.spyOn((f as unknown as { rng: Rng }).rng, 'next');
      f.castNow(u, spell, foe);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const flat: SpellDef = { ...base, castMs: 0, cost: 0, dmgClass: 'none' };
    expect(draws({ ...flat, dmgClass: 'magic' })).toBe(draws(flat) + 1);
  });

  it('ALWAYS_HIT: a melee spell has no miss chance but can still be dodged (Judgement of Command); a magic one lands (Judgement of the Crusader)', () => {
    const p = hero('Paladin', 60, 'dps', []);
    const foe = mob('foe', 1e9);
    foe.stats.dodge = 10;
    foe.stats.spellAvoid = 90;
    const joc = CONTENT.spells[20467];
    const t = spellTable(p, foe, joc);
    const plain = spellTable(p, foe, { ...joc, alwaysHit: undefined });
    expect(plain.p.miss).toBeGreaterThan(0);
    expect(t.p.miss).toBe(0);
    expect(t.p.dodge).toBeCloseTo(plain.p.dodge, 10);
    expect(t.p.dodge).toBeGreaterThan(0.05);
    const crusader = CONTENT.spells[20188];
    expect(spellHit(p, foe, crusader)).toBe(1);
    expect(spellHit(p, foe, { ...crusader, alwaysHit: undefined })).toBeLessThan(0.2);
  });
});

describe('Shatter is for the spells of its mask (Aura::isAffectedOnSpell)', () => {
  it('a mage spell of the mask gains it against a frozen foe, a spell of another family or of another mask does not', () => {
    const u = mage({ Shatter: 3 });
    const base = mage();
    const foe = mob();
    const nova = rankOf('Mage', 'Frost Nova');
    foe.auras.push({ id: nova.id, kind: 'root', key: 'nova', by: u.id, target: foe.id, until: 1e9, amount: 0, school: 'frost', stacks: 1, spell: nova, effect: 1 });
    const fb = rankOf('Mage', 'Fireball');
    expect(critChance(u, fb, foe) - critChance(base, fb, foe)).toBeCloseTo(30, 5);
    // The wand's Shoot is of family 0 (the world holds none): a spell of that family stands in.
    const shoot = { ...fb, family: 0, familyFlags: '0' };
    expect(critChance(u, shoot, foe)).toBe(critChance(base, shoot, foe));
    // Ignite, a mage spell whose mask is outside Shatter's row (11170).
    const ignite = CONTENT.spells[12654];
    expect(ignite.family).toBe(3);
    expect(critChance(u, ignite, foe)).toBe(critChance(base, ignite, foe));
  });
});

describe('a school immunity is helpful or not (Unit::IsImmuneToSpell)', () => {
  it('a creature’s Banish refuses a friend’s heal, where an Ice Block does not', () => {
    const u = mage();
    const priest = mate('Prêtre', 60, 'heal', 'Anya', null, [], { id: 'priest' });
    const lock = lockFoe();
    const f = fightOf([u, priest], [lock], 7);
    until(f, () => f.castNow(lock, BANISH, u), () => u.auras.some((a) => a.kind === 'immuneSchool'));
    expect(u.auras.some((a) => a.kind === 'immuneSchool' && a.by === 'lock')).toBe(true);
    u.hp = 100;
    f.castNow(priest, rankOf('Prêtre', 'Flash Heal'), u);
    f.advance(f.now + 2500);
    expect(u.hp).toBe(100);
    expect(records(f, 'immune', u.id).some((r) => r.by === 'priest')).toBe(true);
    // Under his own Ice Block (a helpful immunity) the same heal lands.
    const v = mage();
    const priest2 = mate('Prêtre', 60, 'heal', 'Anya', null, [], { id: 'priest2' });
    const g = fightOf([v, priest2], [mob()], 7);
    g.castNow(v, ICE_BLOCK, v);
    v.hp = 100;
    g.castNow(priest2, rankOf('Prêtre', 'Flash Heal'), v);
    g.advance(g.now + 2500);
    expect(v.hp).toBeGreaterThan(100);
  });

  it('a friend’s buff is refused on a Banished unit too (Power Word: Shield)', () => {
    const u = mage();
    const priest = mate('Prêtre', 60, 'heal', 'Anya', null, [], { id: 'priest' });
    const lock = lockFoe();
    const f = fightOf([u, priest], [lock], 7);
    until(f, () => f.castNow(lock, BANISH, u), () => u.auras.some((a) => a.kind === 'immuneSchool'));
    f.castNow(priest, rankOf('Prêtre', 'Power Word: Shield'), u);
    expect(u.auras.some((a) => a.kind === 'absorb')).toBe(false);
  });
});

describe('a damage immunity refuses damage only (Unit::IsImmuneToDamage)', () => {
  it('Stoneskin: a spell of damage alone is refused whole, an aura lands, and a dot lands but ticks nothing', () => {
    const u = mage();
    const lock = lockFoe();
    const f = fightOf([u], [lock], 6);
    expect(kinds(STONESKIN)).toEqual([['immuneDamage', 127]]);
    u.auras.push(aura('immuneDamage', 127, u.id, u.id));
    const hp = u.hp;
    // A bolt: all its effects are damage, so the whole spell is refused (no roll, an immune record).
    f.castNow(lock, rankOf('Démoniste', 'Shadow Bolt'), u);
    f.advance(f.now + 3500);
    expect(u.hp).toBe(hp);
    expect(records(f, 'immune', u.id).length).toBeGreaterThan(0);
    expect(records(f, 'resist', u.id).length).toBe(0);
    // A fear (an aura): not damage, it lands.
    until(f, () => f.castNow(lock, CONTENT.spells[7399], u), () => u.auras.some((a) => a.kind === 'fear'));
    expect(u.auras.some((a) => a.kind === 'fear')).toBe(true);
    // Corruption is one periodic damage: every effect is damage, so it is refused whole as well.
    f.castNow(lock, rankOf('Démoniste', 'Corruption'), u);
    f.advance(f.now + 3000);
    expect(u.auras.some((a) => a.kind === 'dot')).toBe(false);
  });

  it('a spell of damage and an aura: the damage is refused, the aura lands (a Frostbolt’s slow)', () => {
    const u = mage();
    const foeMage = mate('Mage', 60, 'dps', 'Vael', null, [], { side: 'foe', id: 'fm' });
    const f = fightOf([u], [foeMage], 6);
    u.auras.push(aura('immuneDamage', 127, u.id, u.id));
    const hp = u.hp;
    const bolt: SpellDef = { ...rankOf('Mage', 'Frostbolt'), castMs: 0, cost: 0 };
    until(f, () => { foeMage.mana = foeMage.manaMax; f.castNow(foeMage, bolt, u); }, () => u.auras.some((a) => a.kind === 'slow'));
    expect(u.auras.some((a) => a.kind === 'slow')).toBe(true);
    expect(u.hp).toBe(hp);
  });
});

describe('a mechanic immunity: the whole spell, or one effect (IsImmuneToSpell, IsImmuneToSpellEffect)', () => {
  it('the spell’s own mechanic refuses the whole spell, its damage too: Gouge on a unit immune to knockout', () => {
    const rogue = hero('Voleur', 60, 'dps', []);
    const foe = mob('foe', 1e9);
    foe.auras.push(aura('immuneMechanic', 14, foe.id, foe.id));
    const f = fightOf([rogue], [foe], 3);
    rogue.pow = 100;
    f.castNow(rogue, CONTENT.spells[1776], foe);
    expect(foe.hp).toBe(foe.stats.hpMax);
    expect(foe.auras.some((a) => a.kind === 'stun')).toBe(false);
    expect(records(f, 'immune', foe.id).length).toBe(1);
  });

  it('an effect’s mechanic refuses that effect only: Frostbolt’s damage lands on a unit immune to snares, its slow does not', () => {
    const u = mage();
    const foe = mob('foe', 1e9);
    foe.auras.push(aura('immuneMechanic', 11, foe.id, foe.id));
    const f = fightOf([u], [foe], 2);
    // (Steady: the foe's blows would push the cast past its window, #579.)
    const bolt: SpellDef = { ...rankOf('Mage', 'Frostbolt'), steady: true };
    expect(bolt.mech).toBeUndefined();
    for (let i = 0; i < 6 && foe.hp === foe.stats.hpMax; i++) { u.mana = u.manaMax; f.castNow(u, bolt, foe); f.advance(f.now + 3000); }
    expect(foe.hp).toBeLessThan(foe.stats.hpMax);
    expect(foe.auras.some((a) => a.kind === 'slow')).toBe(false);
    expect(records(f, 'immune', foe.id).length).toBeGreaterThan(0);
  });

  it('an interrupt is an effect of its own mechanic: Kick’s damage lands on a caster immune to interrupts, the cast is not cut', () => {
    const rogue = hero('Voleur', 60, 'dps', []);
    const caster = mob('foe', 1e9);
    caster.casting = { spell: rankOf('Démoniste', 'Shadow Bolt'), target: rogue.id, until: 1e9, start: 0, full: 1e9 };
    caster.auras.push(aura('immuneMechanic', 26, caster.id, caster.id));
    const f = fightOf([rogue], [caster], 3);
    rogue.pow = 100;
    f.castNow(rogue, rankOf('Voleur', 'Kick'), caster);
    expect(records(f, 'interrupt').length).toBe(0);
    expect(caster.casting).not.toBeNull();
    expect(caster.hp).toBeLessThan(caster.stats.hpMax);
    expect(records(f, 'immune', caster.id).length).toBe(1);
    // Without the immunity it is cut.
    const r2 = hero('Voleur', 60, 'dps', []);
    const c2 = mob('foe2', 1e9);
    c2.casting = { spell: rankOf('Démoniste', 'Shadow Bolt'), target: r2.id, until: 1e9, start: 0, full: 1e9 };
    const g = fightOf([r2], [c2], 3);
    for (let s = 0; s < 8 && !g.log.some((r) => r.kind === 'interrupt'); s++) { r2.pow = 100; r2.catCds.clear(); g.castNow(r2, rankOf('Voleur', 'Kick'), c2); }
    expect(g.log.some((r) => r.kind === 'interrupt')).toBe(true);
  });
});

describe('a charged immunity: Fear Ward', () => {
  const WARD = CONTENT.spells[6346];
  const FEAR = CONTENT.spells[7399];
  const setup = () => {
    const w = hero('Guerrier', 60, 'dps', []);
    const lock = mate('Démoniste', 60, 'dps', 'Gorak', null, [], { side: 'foe', id: 'lock' });
    const f = fightOf([w], [lock], 4);
    return { w, lock, f };
  };
  const wardOf = (u: Unit) => u.auras.find((a) => a.id === 6346);
  const feared = (u: Unit) => u.auras.some((a) => a.kind === 'fear');

  it('a unit with Fear Ward has one charge', () => {
    const { w, f } = setup();
    f.castNow(w, WARD, w);
    expect(wardOf(w)?.charges).toBe(1);
  });

  it('the first fear is refused and the ward fades; the second lands', () => {
    const { w, lock, f } = setup();
    f.castNow(w, WARD, w);
    f.castNow(lock, FEAR, w);
    expect(records(f, 'immune', w.id).length).toBeGreaterThan(0);
    expect(wardOf(w)).toBeUndefined();
    expect(records(f, 'ward', w.id).some((r) => r.spell === 6346)).toBe(true);
    expect(feared(w)).toBe(false);
    for (let i = 0; i < 8 && !feared(w); i++) { f.advance(f.now + 2000); f.castNow(lock, FEAR, w); }
    expect(feared(w)).toBe(true);
  });

  it('an uncharged fear immunity that also covers the fear keeps the ward', () => {
    const { w, lock, f } = setup();
    f.castNow(w, WARD, w);
    f.castNow(w, DEATH_WISH, w);
    for (let i = 0; i < 4; i++) { f.castNow(lock, FEAR, w); f.advance(f.now + 2000); }
    expect(feared(w)).toBe(false);
    expect(wardOf(w)?.charges).toBe(1);
  });

  it('refusesSpell on its own spends nothing', () => {
    const { w, lock, f } = setup();
    f.castNow(w, WARD, w);
    for (let i = 0; i < 3; i++) expect(refusesSpell(lock, w, FEAR, (id) => (id === w.id ? w.side : lock.side))).toBe(true);
    expect(wardOf(w)?.charges).toBe(1);
  });
});
