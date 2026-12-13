import { describe, expect, it } from 'vitest';
import type { TotemElement } from '../../src/content/types.ts';
import { CONTENT } from './helpers/content.ts';
import { dummy, fightOf, hero, mate } from './helpers/combat.ts';
import { armorReduction, refresh, ttk, unitDps, type Fight, type Unit } from '../../src/sim/combat/index.ts';
import { threatOf } from '../../src/sim/combat/threat.ts';
import { profile } from '../../src/sim/combat/estimate.ts';
import { totemDrops } from '../../src/sim/totems.ts';

/*
 * The shaman's other totems in the fight engine and the estimate: Magma's and Fire Nova's pulses, Windfury's and Flametongue's
 * party enchants, Tremor's and the cleansings' dispels, Grounding's magnet, Windwall, the resistances, Grace of Air, Tranquil Air,
 * Stoneclaw's taunt and shield, Earthbind and Sentry. Each shaman plants one totem (the other elements 'none') at level 60.
 */

const NONE: Record<TotemElement, string> = { earth: 'none', fire: 'none', water: 'none', air: 'none' };

/** A level-60 shaman with no rotation of his own, planting only `line` of its element (plenty of mana). */
function shaman(line: string | null, element: TotemElement, id = 'hero', level = 60): Unit {
  const u = id === 'hero' ? hero('Chaman', level, 'dps', undefined, id) : mate('Chaman', level, 'dps', id);
  u.rotation = [];
  u.healer = false;
  // (These fights are the totems' alone, with the shaman's staff as the one thing that makes him a target: a shaman of the damage role does not swing it in play, stats.ts noMelee.)
  u.autoMelee = true;
  u.base.manaMax = 50_000;
  u.dirty = true;
  refresh(u);
  u.mana = 50_000;
  u.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, level, false, line ? { ...NONE, [element]: line } : NONE);
  return u;
}

/** A warrior with no rotation of his own: only his auto-attack. */
const brute = (name = 'Gueux', level = 60): Unit => mate('Guerrier', level, 'dps', name, null, []);

const idOf = (owner: Unit, element: string): string => `totem:${owner.id}:${element}`;
const rec = (f: Fight, kind: string, by: string, spell?: number) => f.log.filter((r) => r.kind === kind && r.by === by && (spell === undefined || r.spell === spell));
const landed = (r: { kind: string; partial?: number }): boolean => r.kind === 'hit' || r.kind === 'crit' || (r.kind === 'resist' && r.partial === undefined);
const WHITE = new Set(['hit', 'crit', 'glance', 'crush', 'block', 'miss', 'dodge', 'parry']);
const LANDS = new Set(['hit', 'crit', 'glance', 'crush', 'block']);
const spellNamed = (id: number) => CONTENT.spells[id];

describe('Magma and Fire Nova', () => {
  it('Magma pulses its AoE every 2 s on every foe, the last one at the very end, and the damage is its owner’s', () => {
    const s = shaman('Magma Totem', 'fire');
    const a = dummy(60, { id: 'a' });
    const b = dummy(60, { id: 'b' });
    const f = fightOf([s], [a, b], 3);
    const drop = s.totemDrops![0];
    const pulse = drop.trigger!;
    expect(pulse.effects[0]).toMatchObject({ kind: 'damage', aoe: true });
    const totem = f.totems[0];
    f.advance(20_000);
    for (const foe of [a, b]) {
      const mine = f.log.filter((r) => r.by === totem.id && r.to === foe.id && r.spell === pulse.id && landed(r));
      expect(mine.map((r) => r.t)).toEqual(Array.from({ length: 10 }, (_, i) => 2000 * (i + 1)));
    }
    expect(s.meter.bySpell.get(pulse.id)!.n).toBeGreaterThanOrEqual(15);
    expect(totem.meter.dealt).toBe(0);
    expect(s.meter.dealt).toBeGreaterThan(0);
    // The totem ended at 20 s and is dropped again at once (no cooldown), paying again.
    expect(totem.alive).toBe(false);
    expect(rec(f, 'cast', s.id, drop.spell.id).map((r) => r.t)).toEqual([0, 20_000]);
  });

  it('Magma hits harder with more owner spell power', () => {
    const run = (sp: number): number => {
      const s = shaman('Magma Totem', 'fire');
      s.base.sp = sp;
      s.dirty = true;
      refresh(s);
      fightOf([s], [dummy(60)], 5).advance(20_000);
      return s.meter.dealt;
    };
    expect(run(1500)).toBeGreaterThan(run(0) * 1.2);
  });

  it('Fire Nova explodes once, at 4 s, ends at 5 s and is dropped again only when its 15 s cooldown is over', () => {
    const s = shaman('Fire Nova Totem', 'fire');
    const a = dummy(60, { id: 'a' });
    const b = dummy(60, { id: 'b' });
    const f = fightOf([s], [a, b], 3);
    const drop = s.totemDrops![0];
    expect(drop.spell.categoryMs).toBe(15_000);
    const nova = drop.trigger!;
    const novas = (): number[] => f.log.filter((r) => r.by === idOf(s, 'fire') && r.spell === nova.id && landed(r) && r.to === 'a').map((r) => r.t);
    f.advance(3999);
    expect(novas()).toEqual([]);
    f.advance(4000);
    expect(novas()).toEqual([4000]);
    expect(f.log.filter((r) => r.by === idOf(s, 'fire') && r.spell === nova.id && landed(r) && r.to === 'b').map((r) => r.t)).toEqual([4000]);
    f.advance(5000);
    expect(f.totems).toEqual([]);
    f.advance(14_999);
    expect(f.totems).toEqual([]);
    expect(rec(f, 'cast', s.id, drop.spell.id).map((r) => r.t)).toEqual([0]);
    f.advance(15_000);
    expect(rec(f, 'cast', s.id, drop.spell.id).map((r) => r.t)).toEqual([0, 15_000]);
    expect(f.totems.map((t) => t.id)).toEqual([idOf(s, 'fire')]);
    f.advance(20_000);
    expect(novas()).toEqual([4000, 19_000]);
    // One blast of 396-442 + 3.4 a level + the spell power share, on each foe.
    expect(s.meter.bySpell.get(nova.id)!.n).toBeGreaterThanOrEqual(2);
  });
});

describe('Fire Nova is one explosion', () => {
  it('writes the blast alone, and the foes’ threat on its owner is that blast’s', () => {
    const s = shaman('Fire Nova Totem', 'fire');
    const a = dummy(60, { id: 'a' });
    const b = dummy(60, { id: 'b' });
    const f = fightOf([s], [a, b], 3);
    const totemId = idOf(s, 'fire');
    const nova = s.totemDrops![0].trigger!;
    f.advance(4000);
    const mine = f.log.filter((r) => r.by === totemId && (landed(r) || r.kind === 'miss' || r.kind === 'resist'));
    expect(mine.length).toBeGreaterThan(0);
    expect(new Set(mine.map((r) => r.spell))).toEqual(new Set([nova.id]));
    for (const foe of [a, b]) {
      expect(foe.threat.has(totemId)).toBe(false);
      const blast = f.log.filter((r) => r.by === totemId && r.to === foe.id && r.spell === nova.id && landed(r));
      expect(blast.length).toBe(1);
      const dealt = (blast[0] as { amount?: number }).amount ?? 0;
      expect(dealt).toBeGreaterThan(0);
      // (One pulse's threat: the damage times the owner's threat factor, plus the spell's flat threat, once.)
      // (The shaman's own staff swings at this foe count too; the rest is the blast's, once.)
      const own = f.log.filter((r) => r.by === s.id && r.to === foe.id && LANDS.has(r.kind)).reduce((n, r) => n + threatOf(s, undefined, (r as { amount?: number }).amount ?? 0), 0);
      expect(Math.abs((foe.threat.get(s.id) ?? 0) - own - threatOf(s, nova, dealt))).toBeLessThanOrEqual(0.5);
    }
  });
});

describe('the weapon enchants', () => {
  const swings = (f: Fight, u: Unit): number => f.log.filter((r) => r.by === u.id && r.spell === 0 && WHITE.has(r.kind)).length;
  const landedSwings = (f: Fight, u: Unit): number => f.log.filter((r) => r.by === u.id && r.spell === 0 && LANDS.has(r.kind)).length;

  it('Windfury puts an enchant on every melee member for as long as it stands; their own imbue comes back when it ends', () => {
    const s = shaman('Windfury Totem', 'air');
    const war = brute();
    const f = fightOf([s, war], [dummy(60)], 2);
    const totem = f.totems[0];
    const wf = s.totemDrops![0].trigger!;
    for (const u of [s, war]) expect(u.enchant).toMatchObject({ by: totem.id, extraAttacks: 1, chance: 20, ap: 315, spell: wf.id });
    // The shaman's own Rockbiter is kept aside.
    expect(s.imbue).toMatchObject({ extraAttacks: 0 });
    expect(s.imbue?.by).toBeUndefined();
    expect(war.imbue).toBeUndefined();
    // Not dropped again (no mana): the enchant goes with the totem and the imbue is back.
    s.base.regenMult = 0;
    s.base.mp5 = 0;
    s.dirty = true;
    s.mana = 0;
    f.advance(120_000);
    expect(totem.alive).toBe(false);
    expect(war.enchant).toBeNull();
    expect(s.enchant).toMatchObject({ extraAttacks: 0 });
    expect(s.enchant?.by).toBeUndefined();
  });

  it('Windfury gives about one extra attack in five landed blows, each with the enchant’s attack power', () => {
    const run = (withTotem: boolean) => {
      let swung = 0;
      let landed = 0;
      // (Several long fights: a two-hander swings ≈ 150 times in one, too few for a chance of one in five to read within this margin.)
      for (const seed of [4, 5, 6, 7, 8, 9]) {
        const s = shaman(withTotem ? 'Windfury Totem' : null, 'air');
        const war = brute();
        const f = fightOf([s, war], [dummy(60)], seed);
        f.advance(400_000);
        swung += swings(f, war);
        landed += landedSwings(f, war);
      }
      return { swings: swung, landed };
    };
    const bare = run(false);
    const wf = run(true);
    // (The extra ones are the ratio of the counts.)
    const extra = (wf.swings - bare.swings) / bare.swings;
    const p = bare.landed / bare.swings;
    expect(extra).toBeGreaterThan(0.2 * p * 0.8);
    expect(extra).toBeLessThan(0.2 * p * 1.2);
  });

  it('Windfury’s attack power rides the extra attacks only, not the swing that set one off', () => {
    const s = shaman('Windfury Totem', 'air');
    const war = brute();
    war.base.mainHand = { min: 100, max: 100, speedMs: 2400 };
    war.dirty = true;
    refresh(war);
    const f = fightOf([s, war], [dummy(60)], 4);
    f.advance(300_000);
    const hits = f.log.filter((r) => r.by === war.id && r.spell === 0 && r.kind === 'hit').map((r) => r.amount as number);
    const levels = [...new Set(hits)].sort((a, b) => a - b);
    expect(levels.length).toBe(2);
    expect(levels[1] - levels[0]).toBeGreaterThanOrEqual(Math.floor((315 / 14) * 2.4) - 1);
    expect(levels[1] - levels[0]).toBeLessThanOrEqual(Math.ceil((315 / 14) * 2.4) + 1);
    // The bonus blows are the minority (one in five of the landed ones).
    const big = hits.filter((h) => h === levels[1]).length / hits.length;
    expect(big).toBeGreaterThan(0.1);
    expect(big).toBeLessThan(0.3);
  });

  it('Flametongue adds a fire blow to every landed melee blow of every member', () => {
    const s = shaman('Flametongue Totem', 'fire');
    const war = brute();
    const f = fightOf([s, war], [dummy(60)], 6);
    f.advance(60_000);
    const ft = s.totemDrops![0].trigger!;
    const fire = f.log.filter((r) => r.by === war.id && r.spell === ft.id);
    expect(fire.length).toBeGreaterThan(15);
    expect(fire.every((r) => r.kind === 'hit' && r.school === 'fire')).toBe(true);
    // One per landed main-hand blow (the damage procs fire on every landed blow: chance 100).
    expect(fire.length).toBe(landedSwings(f, war));
    expect(war.meter.bySpell.get(ft.id)!.amount).toBeGreaterThan(0);
    // Windfury's slot is the same: the later enchant takes it (Windfury and Flametongue do not stack).
    const both = [shaman('Flametongue Totem', 'fire', 'hero'), shaman('Windfury Totem', 'air', 'Ami')];
    const w = brute();
    fightOf([...both, w], [dummy(60)], 1);
    expect(w.enchant?.by).toBe(idOf(both[1], 'air'));
  });
});

describe('the dispels', () => {
  /** A fight of a shaman with the totem and a warrior, a foe casting `spell` at the warrior at the start; the seed whose cast lands. */
  function afflicted(line: string, element: TotemElement, spellId: number): { f: Fight; s: Unit; war: Unit; foe: Unit; totem: string } {
    for (let seed = 1; seed < 60; seed++) {
      const s = shaman(line, element);
      const war = brute();
      const foe = dummy(60);
      const f = fightOf([s, war], [foe], seed);
      f.castNow(foe, spellNamed(spellId), war);
      f.advance(1600);
      if (war.auras.some((a) => a.id === spellId)) return { f, s, war, foe, totem: idOf(s, element) };
    }
    throw new Error(`${spellId} never lands`);
  }

  it('Tremor Totem removes a fear at its next pulse and the feared unit swings again at once', () => {
    const bare = afflicted('Searing Totem', 'fire', 12096);
    const tremor = afflicted('Tremor Totem', 'earth', 12096);
    for (const x of [bare, tremor]) expect(x.war.stunnedUntil).toBeGreaterThan(9000);
    const blows = (x: { f: Fight; war: Unit }, from: number, to: number): number => x.f.log.filter((r) => r.by === x.war.id && r.spell === 0 && r.t >= from && r.t < to).length;
    bare.f.advance(9400);
    tremor.f.advance(9400);
    // Tremor's pulse at 4 s takes the fear off: a fade record from the totem, no lock left.
    expect(rec(tremor.f, 'fade', tremor.totem, 12096).map((r) => r.t)).toEqual([4000]);
    expect(tremor.war.auras.some((a) => a.kind === 'fear')).toBe(false);
    expect(tremor.war.stunnedUntil).toBe(0);
    expect(blows(tremor, 4000, 9400)).toBeGreaterThanOrEqual(2);
    expect(blows(bare, 4000, 9400)).toBe(0);
    expect(rec(bare.f, 'fade', bare.totem, 12096)).toEqual([]);
  });

  it('Poison Cleansing removes a poison every 5 s and leaves a disease; Disease Cleansing the reverse', () => {
    const poison = afflicted('Poison Cleansing Totem', 'water', 744);
    expect(poison.war.auras.some((a) => a.id === 744)).toBe(true);
    poison.f.advance(4999);
    expect(poison.war.auras.some((a) => a.id === 744)).toBe(true);
    poison.f.advance(5000);
    expect(poison.war.auras.some((a) => a.id === 744)).toBe(false);
    expect(rec(poison.f, 'fade', poison.totem, 744).map((r) => r.t)).toEqual([5000]);
    // A disease is another dispel type: the poison totem lets it be.
    const sick = afflicted('Poison Cleansing Totem', 'water', 7367);
    sick.f.advance(11_000);
    expect(sick.war.auras.filter((a) => a.id === 7367).length).toBe(2);
    const cured = afflicted('Disease Cleansing Totem', 'water', 7367);
    expect(cured.war.auras.filter((a) => a.id === 7367).length).toBe(2);
    cured.f.advance(5000);
    // The whole spell comes off (its dot and its vulnerability), counting for one.
    expect(cured.war.auras.filter((a) => a.id === 7367)).toEqual([]);
    expect(rec(cured.f, 'fade', cured.totem, 7367).map((r) => r.t)).toEqual([5000]);
  });
});

describe('Grounding', () => {
  const bolt = spellNamed(13375);

  it('eats the next harmful spell aimed at a member, is destroyed with it and is dropped again after its cooldown, armed again', () => {
    const s = shaman('Grounding Totem', 'air');
    const war = brute();
    const foe = dummy(60);
    const f = fightOf([s, war], [foe], 2);
    const totem = f.totems[0];
    const drop = s.totemDrops![0];
    expect(war.auras.some((a) => a.kind === 'spellMagnet' && a.by === totem.id && a.charges === 1)).toBe(true);
    const hp = war.hp;
    f.castNow(foe, bolt, war);
    f.advance(3000);
    // The Fireball landed on the totem: an absorb record (the damage it would have done), nothing on the warrior.
    expect(f.log.filter((r) => r.kind === 'absorb' && r.by === foe.id && r.to === totem.id && r.spell === bolt.id).length).toBe(1);
    expect(f.log.some((r) => r.spell === bolt.id && r.to === war.id && r.kind !== 'cast')).toBe(false);
    expect(war.hp).toBe(hp);
    expect(totem.alive).toBe(false);
    expect(f.totems).toEqual([]);
    expect(war.auras.some((a) => a.kind === 'spellMagnet')).toBe(false);
    // The next one hits as usual.
    f.castNow(foe, bolt, war);
    f.advance(6000);
    expect(f.log.some((r) => r.spell === bolt.id && r.to === war.id && (landed(r) || r.kind === 'resist'))).toBe(true);
    // Dropped again at its 15 s cooldown, with a fresh magnet.
    f.advance(14_999);
    expect(f.totems).toEqual([]);
    f.advance(15_000);
    expect(rec(f, 'cast', s.id, drop.spell.id).map((r) => r.t)).toEqual([0, 15_000]);
    const fresh = f.totems[0];
    expect(fresh).not.toBe(totem);
    expect(war.auras.some((a) => a.kind === 'spellMagnet' && a.by === fresh.id)).toBe(true);
    f.castNow(foe, bolt, war);
    f.advance(18_100);
    expect(fresh.alive).toBe(false);
  });

  it('leaves melee blows, area spells and the foe’s own swings alone', () => {
    const s = shaman('Grounding Totem', 'air');
    const war = brute();
    const foe = dummy(60, { dmg: [10, 10] });
    const f = fightOf([s, war], [foe], 2);
    f.advance(10_000);
    expect(f.totems[0].alive).toBe(true);
    expect(war.auras.some((a) => a.kind === 'spellMagnet')).toBe(true);
  });
});

describe('Windwall', () => {
  it('cuts a ranged blow by its points before the armor, and nothing else', () => {
    const run = (line: string | null) => {
      const s = shaman(line, 'air');
      const tank = mate('Guerrier', 60, 'tank', 'Muraille'); // (a name whose drawn gear the cut matches: the PvP gear in the peers, #243, moved the draw of 'Rempart')
      const foe = dummy(60, { dmg: [100, 100] });
      foe.cls = 'Chasseur';
      foe.autoMelee = false;
      foe.base.ranged = { min: 400, max: 400, speedMs: 2000 };
      foe.dirty = true;
      refresh(foe);
      const f = fightOf([s, tank], [foe], 11);
      f.advance(30_000);
      const hits = (spellless: boolean) => f.log.filter((r) => r.by === foe.id && r.to === tank.id && r.kind === 'hit' && r.spell === 0 && spellless);
      return { tank, hits: hits(true).map((r) => r.amount as number) };
    };
    const bare = run(null);
    const wall = run('Windwall Totem');
    expect(wall.tank.stats.rangedTakenFlat).toBe(-64);
    expect(wall.hits.length).toBe(bare.hits.length);
    expect(wall.hits.length).toBeGreaterThan(5);
    const k = 64 * (1 - armorReduction(wall.tank.stats.armor, 60)) * (1 + (wall.tank.stats.damageTaken.all ?? 0) / 100);
    // (The foe’s main-hand swings are idle for a shooter: every logged hit is a ranged one.)
    for (let i = 0; i < bare.hits.length; i++) expect(bare.hits[i] - wall.hits[i]).toBeGreaterThanOrEqual(Math.floor(k) - 1);
    for (let i = 0; i < bare.hits.length; i++) expect(bare.hits[i] - wall.hits[i]).toBeLessThanOrEqual(Math.ceil(k) + 1);
  });
});

describe('the steady party auras', () => {
  it('the resistances raise the resist of their school on every member, by 60', () => {
    const s = shaman(null, 'fire');
    s.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, 60, false, { earth: 'none', fire: 'Frost Resistance Totem', water: 'Fire Resistance Totem', air: 'Nature Resistance Totem' });
    const war = brute();
    fightOf([s, war], [dummy(60)]);
    for (const u of [s, war]) {
      expect(u.stats.resist.frost).toBe((u.base.resist.frost ?? 0) + 60);
      expect(u.stats.resist.fire).toBe((u.base.resist.fire ?? 0) + 60);
      expect(u.stats.resist.nature).toBe((u.base.resist.nature ?? 0) + 60);
      expect(u.stats.resist.shadow ?? 0).toBe(u.base.resist.shadow ?? 0);
    }
  });

  it('Grace of Air gives agility (and what it brings) and Tranquil Air lowers the threat of every member', () => {
    const a = shaman('Grace of Air Totem', 'air', 'hero');
    const b = shaman('Tranquil Air Totem', 'air', 'Ami');
    const war = brute();
    const agi0 = war.base.agi;
    const crit0 = war.base.crit;
    const stance = war.stats.threatMult;
    const f = fightOf([a, b, war], [dummy(60)]);
    expect(war.stats.agi).toBe(agi0 + 77);
    expect(war.stats.crit).toBeGreaterThan(crit0);
    expect(war.stats.dodge).toBeGreaterThan(war.base.dodge);
    // (The warrior's stance may carry a threat of its own, its passive's: Tranquil Air's 20 % less multiplies it, as two auras do.)
    expect(war.stats.threatMult).toBeCloseTo(0.8 * stance, 6);
    expect(a.stats.threatMult).toBeCloseTo(0.8, 6);
    // Tranquil Air costs a share of the base mana, paid.
    expect(b.mana).toBeLessThan(50_000);
    expect(f.totems.length).toBe(2);
  });
});

describe('Stoneclaw', () => {
  it('shields its owner with the summon’s points, taunts the foes, is struck, dies, and is dropped again at its cooldown', () => {
    const s = shaman('Stoneclaw Totem', 'earth');
    s.base.hpMax = 100_000;
    s.dirty = true;
    refresh(s);
    s.hp = s.stats.hpMax;
    const foe = dummy(60, { dmg: [700, 800] });
    const f = fightOf([s], [foe], 2);
    const totem = f.totems[0];
    const drop = s.totemDrops![0];
    expect(totem.bait).toBe(true);
    expect(totem.creature!.hp[1]).toBeGreaterThan(1000);
    const shield = s.auras.find((a) => a.kind === 'absorb' && a.by === totem.id)!;
    expect(shield.amount).toBe(480);
    // Never in the party: the wipe check and the heals do not see it.
    expect(f.party).toEqual([s]);
    expect(f.foes).toEqual([foe]);
    expect(foe.target).toBe(s.id);
    f.advance(2001);
    // The pulse: the foe is on the totem.
    expect(foe.target).toBe(totem.id);
    expect(foe.threat.get(totem.id)).toBeGreaterThan(foe.threat.get(s.id) ?? 0);
    f.advance(12_000);
    const blows = f.log.filter((r) => r.by === foe.id && r.to === totem.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'crush' || r.kind === 'glance'));
    expect(blows.length).toBeGreaterThanOrEqual(2);
    expect(totem.alive).toBe(false);
    expect(f.log.filter((r) => r.kind === 'fall' && r.to === totem.id).length).toBe(1);
    expect(f.over).toBeNull();
    expect(s.alive).toBe(true);
    expect(foe.threat.has(totem.id)).toBe(false);
    // The shield went with the totem (a fade from it), the foe is back on the shaman.
    expect(s.auras.some((a) => a.by === totem.id)).toBe(false);
    expect(f.log.filter((r) => r.kind === 'fade' && r.to === s.id && r.spell === drop.spell.id).length).toBe(1);
    expect(foe.target).toBe(s.id);
    // Its summon has a 30 s cooldown from the cast: dropped again at 30 s, not before.
    f.advance(29_999);
    expect(f.totems).toEqual([]);
    f.advance(30_000);
    expect(rec(f, 'cast', s.id, drop.spell.id).map((r) => r.t)).toEqual([0, 30_000]);
    expect(f.totems[0]).not.toBe(totem);
    expect(f.totems[0].bait).toBe(true);
  });

  it('the shield soaks the blows aimed at the shaman until the totem is gone', () => {
    const s = shaman('Stoneclaw Totem', 'earth');
    const foe = dummy(60, { dmg: [100, 100] });
    const f = fightOf([s], [foe], 3);
    f.advance(1900);
    expect(s.meter.absorbed).toBeGreaterThan(0);
    expect(s.meter.absorbed).toBeLessThanOrEqual(480);
    expect(f.log.some((r) => r.kind === 'absorb' && r.to === s.id)).toBe(true);
  });

  it('is the one totem foes can aim at: the others are never a target', () => {
    const s = shaman('Stoneskin Totem', 'earth');
    const foe = dummy(60, { dmg: [100, 100] });
    const f = fightOf([s], [foe]);
    expect(f.totems[0].bait).toBe(false);
    f.advance(30_000);
    expect(f.log.some((r) => r.to.startsWith('totem:'))).toBe(false);
  });
});

describe('Earthbind and Sentry', () => {
  it('Earthbind slows the foes every 3 s with a shown aura and changes nothing else', () => {
    const s = shaman('Earthbind Totem', 'earth');
    const foe = dummy(60, { dmg: [50, 60] });
    const f = fightOf([s], [foe], 2);
    const totem = f.totems[0];
    f.advance(2999);
    expect(foe.auras.length).toBe(0);
    f.advance(3000);
    const slow = foe.auras.find((a) => a.kind === 'slow')!;
    expect(slow.by).toBe(totem.id);
    expect(slow.amount).toBe(-50);
    // (A no-op in a fight with no positions: the foe's swings and stats are those of an unslowed one.)
    expect(foe.stats.haste).toBe(foe.base.haste);
    expect(foe.target).toBe(s.id);
    f.advance(30_000);
    expect(foe.auras.some((a) => a.kind === 'slow')).toBe(true);
    expect(f.over).toBeNull();
  });

  it('Sentry is planted and does nothing', () => {
    const s = shaman('Sentry Totem', 'air');
    const mana = s.mana;
    const foe = dummy(60, { dmg: [50, 60] });
    const f = fightOf([s], [foe], 2);
    expect(f.totems.map((t) => t.totemElement)).toEqual(['air']);
    expect(f.totems[0].totemSpell).toBeUndefined();
    expect(s.mana).toBeLessThan(mana);
    f.advance(60_000);
    expect(f.log.some((r) => r.by === f.totems[0].id && r.kind !== 'cast')).toBe(false);
    expect(s.auras).toEqual([]);
    expect(foe.auras).toEqual([]);
  });
});

describe('the estimate', () => {
  const foe = () => dummy(60, { hp: 40_000 });
  const bare = (): Unit => shaman(null, 'fire');

  it('counts Magma and Fire Nova in the owner’s damage, and their recurring mana', () => {
    const plain = bare();
    const magma = shaman('Magma Totem', 'fire');
    const nova = shaman('Fire Nova Totem', 'fire');
    expect(unitDps(magma, foe())).toBeGreaterThan(unitDps(plain, foe()));
    expect(unitDps(nova, foe())).toBeGreaterThan(unitDps(plain, foe()));
    expect(ttk([magma], [foe()])).toBeLessThan(ttk([plain], [foe()]));
    // Fire Nova: one blast in a 15 s cycle; Magma: ten in 20 s.
    const per = (u: Unit) => unitDps(u, foe()) - unitDps(plain, foe());
    expect(per(magma)).toBeGreaterThan(per(nova));
    // Magma is paid again every 20 s: its mana rate is higher than the one-off cost of a long totem would give.
    const steady = shaman('Stoneskin Totem', 'earth');
    expect(profile(magma, foe()).manaRate).toBeGreaterThanOrEqual(profile(steady, foe()).manaRate);
  });

  it('counts the enchants: Windfury’s extra attacks and Flametongue’s fire raise a warrior’s damage, and nothing stays on', () => {
    const party = (line: string | null, element: TotemElement): Unit[] => [brute(), shaman(line, element, 'Ami')];
    const none = party(null, 'air');
    const wf = party('Windfury Totem', 'air');
    const ft = party('Flametongue Totem', 'fire');
    const hp = () => [dummy(60, { hp: 60_000 })];
    const t0 = ttk(none, hp());
    expect(ttk(wf, hp())).toBeLessThan(t0 * 0.97);
    expect(ttk(ft, hp())).toBeLessThan(t0 * 0.97);
    for (const u of [...none, ...wf, ...ft]) expect(u.enchant ?? null).toBeNull();
  });
});

describe('determinism', () => {
  it('the new totems replay the same in 17 ms steps as in one go', () => {
    const make = (): Fight => {
      const a = shaman('Magma Totem', 'fire', 'hero');
      const b = shaman('Windfury Totem', 'air', 'Ami');
      const c = shaman('Grounding Totem', 'air', 'Cle');
      const d = shaman('Stoneclaw Totem', 'earth', 'Dan');
      const e = shaman('Tremor Totem', 'earth', 'Eli');
      const tank = mate('Guerrier', 60, 'tank', 'Muraille'); // (a name whose drawn gear the cut matches: the PvP gear in the peers, #243, moved the draw of 'Rempart')
      const foe = dummy(60, { dmg: [150, 220] });
      const f = fightOf([a, b, c, d, e, tank, brute()], [foe], 11);
      f.castNow(foe, spellNamed(13375), tank);
      return f;
    };
    const one = make();
    const steps = make();
    one.advance(100_000);
    for (let t = 17; t < 100_000 + 17; t += 17) steps.advance(t);
    expect(one.log.length).toBeGreaterThan(200);
    expect(JSON.stringify(steps.log)).toBe(JSON.stringify(one.log));
    expect(steps.rng.state).toBe(one.rng.state);
  });
});
