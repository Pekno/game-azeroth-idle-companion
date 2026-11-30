import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dummy, fightOf, hero, mate } from './helpers/combat.ts';
import { buildParty, heroUnitOf } from '../../src/sim/combat-party.ts';
import { cost, fightCost, newFight, refresh, ttk, unitDps, type Fight, type TotemDrop, type Unit } from '../../src/sim/combat/index.ts';
import { Game } from '../../src/sim/game.ts';
import { Rng } from '../../src/sim/rng.ts';
import { ofOwner } from '../../src/sim/text.ts';
import { totemDrops } from '../../src/sim/totems.ts';
import type { Mate, Role } from '../../src/sim/types.ts';
import { withFormPassives } from './helpers/forms.ts';

const FORMS = withFormPassives();

/*
 * The totems in the fight engine (fight.ts plantTotems): planted at the pull and paid for, their auras on the party, Searing's
 * Attack every 2.2 s, the end and the re-drop, and the untouchable rule (never in party or foes: no foe aims at them, their
 * damage and healing are their owner's), through the party bridge (combat-party.ts) and the estimate.
 */

const PICKS = { earth: 'Stoneskin Totem', water: 'Healing Stream Totem' } as const;

/** A shaman of the engine's helpers with no rotation of his own (only his totems act), planting the role's defaults at his level. */
function shaman(level = 45, id = 'hero', picks?: Parameters<typeof totemDrops>[6]): Unit {
  const u = id === 'hero' ? hero('Chaman', level, 'dps', undefined, id) : mate('Chaman', level, 'dps', id);
  u.rotation = [];
  u.healer = false;
  u.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, level, false, picks);
  return u;
}

const idOf = (owner: Unit, element: string): string => `totem:${owner.id}:${element}`;
const attackId = (drops: TotemDrop[]): number => drops.find((d) => d.element === 'fire')!.totemSpell!.id;
const records = (f: Fight, kind: string, by: string, spell?: number) => f.log.filter((r) => r.kind === kind && r.by === by && (spell === undefined || r.spell === spell));

describe('planting', () => {
  it('pays the mana of every drop at the pull, plants them in element order and writes a cast record each', () => {
    const s = shaman();
    const mana0 = s.mana;
    const price = s.totemDrops!.reduce((t, d) => t + cost(s, d.spell), 0);
    const f = fightOf([s], [dummy(45)]);
    expect(s.mana).toBeCloseTo(mana0 - price, 6);
    expect(s.totemDrops!.map((d) => d.element)).toEqual(['earth', 'fire', 'water']);
    expect(f.totems.map((t) => t.id)).toEqual([idOf(s, 'earth'), idOf(s, 'fire'), idOf(s, 'water')]);
    expect(f.totems.map((t) => t.totemElement)).toEqual(['earth', 'fire', 'water']);
    for (const t of f.totems) {
      expect(f.units.get(t.id)).toBe(t);
      expect(t.kind).toBe('totem');
      expect(t.owner).toBe(s.id);
      expect(t.alive).toBe(true);
      expect(t.level).toBe(s.level);
      expect(t.creature?.display).toBeGreaterThan(0);
    }
    expect(f.totems.map((t) => t.name)).toEqual([`Totem de Force de la Terre ${ofOwner(s.name)}`, `Totem incendiaire ${ofOwner(s.name)}`, `Totem de Source de mana ${ofOwner(s.name)}`]);
    const casts = f.log.filter((r) => r.kind === 'cast' && r.by === s.id && s.totemDrops!.some((d) => d.spell.id === r.spell));
    expect(casts.map((r) => [r.t, r.to, r.spell])).toEqual(s.totemDrops!.map((d) => [0, s.id, d.spell.id]));
    expect(s.lastSpendAt).toBe(0);
    // Never among the party or the foes.
    expect(f.party).toEqual([s]);
    expect(f.foes.length).toBe(1);
  });

  it('an owner short of mana skips the totem he cannot pay and goes on to the next', () => {
    const s = shaman();
    const [earth, fire, water] = s.totemDrops!;
    expect(cost(s, fire.spell)).toBeGreaterThan(cost(s, water.spell));
    s.mana = cost(s, earth.spell) + cost(s, water.spell);
    const f = fightOf([s], [dummy(45)]);
    expect(f.totems.map((t) => t.totemElement)).toEqual(['earth', 'water']);
    expect(s.mana).toBeCloseTo(0, 6);
    const none = shaman();
    none.mana = 1;
    expect(fightOf([none], [dummy(45)]).totems).toEqual([]);
  });

  it('an away owner, a dead one and a prebuff-only fight plant nothing', () => {
    const afk = shaman();
    afk.idle = true;
    const mana = afk.mana;
    expect(fightOf([afk], [dummy(45)]).totems).toEqual([]);
    expect(afk.mana).toBe(mana);
    const s = shaman();
    const f = newFight({ content: CONTENT, rng: new Rng(1), party: [s], foes: [], prebuffOnly: true });
    expect(f.totems).toEqual([]);
    expect(s.mana).toBe(s.manaMax);
    // A class with no drops (a mage) plants none either.
    expect(fightOf([hero('Mage', 45)], [dummy(45)]).totems).toEqual([]);
  });
});

describe('the auras', () => {
  it('Strength of Earth and Stoneskin are on every party unit, not on the totems nor the foes', () => {
    const a = shaman(45, 'hero');
    const b = shaman(45, 'Ami', PICKS);
    const tank = mate('Guerrier', 45, 'tank', 'Rempart');
    const foe = dummy(45);
    const f = fightOf([a, b, tank], [foe]);
    const soe = a.totemDrops!.find((d) => d.element === 'earth')!.totemSpell!;
    const skin = b.totemDrops!.find((d) => d.element === 'earth')!.totemSpell!;
    for (const u of f.party) {
      expect(u.auras.some((x) => x.spell === soe && x.by === idOf(a, 'earth'))).toBe(true);
      expect(u.auras.some((x) => x.spell === skin && x.by === idOf(b, 'earth'))).toBe(true);
    }
    for (const t of f.totems) expect(t.auras).toEqual([]);
    expect(foe.auras.filter((x) => x.by.startsWith('totem:'))).toEqual([]);
    expect(a.stats.str).toBeGreaterThan(a.base.str);
    // Stoneskin's flat cut takes its points off every physical blow (rank 4 at 45: −16), not off a spell.
    expect(tank.stats.damageTakenFlat.physical).toBe(skin.effects[0].kind === 'aura' ? skin.effects[0].min : NaN);
    expect(tank.stats.damageTakenFlat.physical).toBeLessThan(0);
    expect(tank.stats.damageTakenFlat.fire).toBeUndefined();
  });

  it('Stoneskin cuts the monster’s melee blows by its points, before the armor', () => {
    // (The same fight but for the earth totem: no other totem, the same rolls; the dummy swings 40-60 every 2 s.)
    const taken = (earth: string): { taken: number; blows: number } => {
      const tank = mate('Guerrier', 45, 'tank', 'Rempart', null, undefined, { forms: FORMS });
      const f = fightOf([tank, shaman(45, 'Ami', { earth, fire: 'none', water: 'none' })], [dummy(45, { dmg: [40, 60] })]);
      f.advance(30_000);
      return { taken: tank.meter.taken, blows: f.log.filter((r) => r.by === 'dummy' && r.to === tank.id && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'crush' || r.kind === 'block')).length };
    };
    const skin = taken('Stoneskin Totem');
    const bare = taken('none');
    // The DPS shaman now stands in melee (the melee-shaman change), so his swings move the fight's rolls a little: the blow counts may differ by one, and the cut is read per blow.
    expect(Math.abs(skin.blows - bare.blows)).toBeLessThanOrEqual(1);
    expect(skin.blows).toBeGreaterThan(5);
    expect(skin.taken / skin.blows).toBeLessThan(bare.taken / bare.blows);
  });

  it('Healing Stream ticks every 2 s and Mana Spring gives mana every 2 s, on a permanent aura', () => {
    const a = shaman(45, 'hero');
    const b = shaman(45, 'Ami', PICKS);
    const f = fightOf([a, b], [dummy(45)]);
    a.hp = a.stats.hpMax / 2;
    a.mana = 0;
    f.advance(10_000);
    const stream = idOf(b, 'water');
    const heals = records(f, 'heal', stream);
    expect(heals.filter((r) => r.to === a.id).map((r) => r.t)).toEqual([2000, 4000, 6000, 8000, 10000]);
    expect(heals.length).toBe(10);
    expect(a.meter.healed).toBe(0);
    expect(b.meter.healed).toBeGreaterThan(0);
    const spring = records(f, 'energize', idOf(a, 'water'));
    expect(spring.filter((r) => r.to === a.id).map((r) => r.t)).toEqual([2000, 4000, 6000, 8000, 10000]);
    expect(a.mana).toBeGreaterThan(0);
    // (Permanent: the auras are still on after a long time, no fade.)
    f.advance(50_000);
    expect(f.log.some((r) => r.kind === 'fade' && r.by === stream)).toBe(false);
  });

  it('a unit that joins the fight gets the standing totems’ auras', () => {
    const a = shaman();
    const f = fightOf([a], [dummy(45)]);
    const late = mate('Guerrier', 45, 'tank', 'Retard');
    f.addParty(late);
    const mine = late.auras.filter((x) => x.by.startsWith('totem:'));
    expect(mine.map((x) => [x.by, x.kind])).toEqual([[idOf(a, 'earth'), 'stat'], [idOf(a, 'water'), 'manaRegen']]);
  });
});

describe('Searing', () => {
  it('throws its Attack at the focus foe every 2.2 s from the plant, with no cast state', () => {
    const s = shaman();
    const foe = dummy(45);
    const f = fightOf([s], [foe]);
    const atk = attackId(s.totemDrops!);
    const fire = f.totems.find((t) => t.totemElement === 'fire')!;
    f.advance(22_000);
    const casts = records(f, 'cast', fire.id, atk);
    expect(casts.map((r) => r.t)).toEqual(Array.from({ length: 10 }, (_, i) => 2200 * (i + 1)));
    expect(casts.every((r) => r.to === foe.id)).toBe(true);
    expect(fire.casting).toBeNull();
    const landed = f.log.filter((r) => r.by === fire.id && r.spell === atk && (r.kind === 'hit' || r.kind === 'crit' || r.kind === 'resist'));
    expect(landed.length).toBeGreaterThanOrEqual(10);
    expect(f.log.some((r) => r.by === s.id && r.spell === atk)).toBe(false);
    expect(s.meter.bySpell.get(atk)!.n).toBeGreaterThanOrEqual(8);
    expect(fire.meter.dealt).toBe(0);
  });

  it('hits harder with more owner spell power, and its damage is the owner’s', () => {
    const run = (sp: number): number => {
      const s = shaman();
      s.base.sp = sp;
      s.dirty = true;
      refresh(s);
      const f = fightOf([s], [dummy(45)], 7);
      f.advance(66_000);
      return s.meter.dealt;
    };
    const weak = run(0);
    const strong = run(1500);
    expect(weak).toBeGreaterThan(0);
    expect(strong).toBeGreaterThan(weak * 1.5);
  });

  it('the totems of an aura have no timer and do nothing else', () => {
    const s = shaman();
    const f = fightOf([s], [dummy(45)]);
    f.advance(30_000);
    for (const t of f.totems.filter((x) => x.totemElement !== 'fire')) {
      expect(t.ai).toBeUndefined();
      expect(f.log.some((r) => r.by === t.id && (r.kind === 'cast' || r.kind === 'hit' || r.kind === 'crit'))).toBe(false);
    }
  });
});

describe('the end and the re-drop', () => {
  it('takes the old totem’s auras off (a fade each), drops it again at once and pays again', () => {
    const a = shaman(45, 'hero');
    // (The other shaman's lines differ: a same line on two shamans is one aura, the latest planter's.)
    const b = shaman(45, 'Ami', PICKS);
    const f = fightOf([a, b], [dummy(45)]);
    const spring = a.totemDrops!.find((d) => d.element === 'water')!;
    const old = f.totems.find((t) => t.id === idOf(a, 'water'))!;
    const dur = spring.spell.durationMs;
    expect(dur).toBeGreaterThan(0);
    f.advance(dur - 1);
    expect(f.totems.includes(old)).toBe(true);
    const mana = a.mana;
    f.advance(dur);
    expect(old.alive).toBe(false);
    expect(f.totems.includes(old)).toBe(false);
    const fresh = f.totems.find((t) => t.id === old.id)!;
    expect(fresh).not.toBe(old);
    expect(fresh.alive).toBe(true);
    expect(f.units.get(old.id)).toBe(fresh);
    expect(f.totems.filter((t) => t.id === old.id).length).toBe(1);
    expect(f.totems.length).toBe(6);
    expect(records(f, 'cast', a.id, spring.spell.id).map((r) => r.t)).toEqual([0, dur]);
    expect(a.mana).toBeLessThan(mana);
    const fades = records(f, 'fade', old.id, spring.totemSpell!.id);
    expect(fades.length).toBe(2);
    expect(fades.every((r) => r.t === dur)).toBe(true);
    // The fresh one's auras are on, by the new unit.
    for (const u of [a, b]) expect(u.auras.filter((x) => x.spell === spring.totemSpell && x.by === fresh.id).length).toBe(1);
    expect(a.auras.some((x) => x.by === old.id && x.spell !== fresh.totemSpell)).toBe(false);
  });

  it('is not dropped again by an owner without the mana', () => {
    const a = shaman(45, 'hero', PICKS);
    a.base.regenMult = 0;
    a.base.mp5 = 0;
    a.dirty = true;
    const f = fightOf([a], [dummy(45)]);
    a.mana = 0;
    const dur = a.totemDrops!.find((d) => d.element === 'water')!.spell.durationMs;
    f.advance(dur + 100);
    expect(f.totems.some((t) => t.totemElement === 'water')).toBe(false);
    expect(f.units.get(idOf(a, 'water'))!.alive).toBe(false);
    expect(f.totems.some((t) => t.totemElement === 'earth')).toBe(true);
  });
});

describe('two shamans, one totem line', () => {
  const strength = { earth: 'Strength of Earth Totem' } as const;
  const NONE = { earth: 'none', fire: 'none', water: 'none', air: 'none' } as const;
  const plant = (level: number, id: string): Unit => {
    const u = id === 'hero' ? hero('Chaman', level, 'dps', undefined, id) : mate('Chaman', level, 'dps', id);
    u.rotation = [];
    u.healer = false;
    u.totemDrops = totemDrops(CONTENT, 'Chaman', 'dps', null, level, false, { ...NONE, ...strength } as Parameters<typeof totemDrops>[6]);
    return u;
  };

  it('the stronger totem’s aura applies, and the weaker one’s comes back when the stronger one is gone', () => {
    const high = plant(60, 'hero');
    const low = plant(40, 'Ami');
    const war = mate('Guerrier', 60, 'tank', 'Rempart');
    const f = fightOf([high, low, war], [dummy(60)]);
    const own = (u: Unit, by: Unit) => u.auras.filter((a) => a.by === idOf(by, 'earth'));
    const mine = war.auras.filter((a) => a.by.startsWith('totem:'));
    expect(mine.length).toBe(1);
    expect(mine[0].by).toBe(idOf(high, 'earth'));
    expect(own(war, low).length).toBe(0);
    const stat = mine[0].amount;
    high.base.regenMult = 0;
    high.base.mp5 = 0;
    high.dirty = true;
    high.mana = 0;
    const dur = high.totemDrops![0].spell.durationMs;
    f.advance(dur + 100);
    expect(f.totems.some((t) => t.id === idOf(high, 'earth'))).toBe(false);
    const after = war.auras.filter((a) => a.by.startsWith('totem:'));
    expect(after.length).toBe(1);
    expect(after[0].by).toBe(idOf(low, 'earth'));
    expect(after[0].amount).toBeLessThan(stat);
  });

  it('the weaker aura comes back on the living only, and on nobody once the fight is over', () => {
    const high = plant(60, 'hero');
    const low = plant(40, 'Ami');
    const war = mate('Guerrier', 60, 'tank', 'Rempart');
    const fallen = mate('Guerrier', 60, 'dps', 'Tombe');
    const f = fightOf([high, low, war, fallen], [dummy(60)]);
    const totemAuras = (u: Unit) => u.auras.filter((a) => a.by.startsWith('totem:'));
    expect(totemAuras(fallen).length).toBe(1);
    fallen.alive = false;
    fallen.hp = 0;
    fallen.auras.length = 0;
    high.base.regenMult = 0;
    high.base.mp5 = 0;
    high.dirty = true;
    high.mana = 0;
    f.advance(high.totemDrops![0].spell.durationMs + 100);
    expect(f.totems.some((t) => t.id === idOf(high, 'earth'))).toBe(false);
    expect(totemAuras(war).map((a) => a.by)).toEqual([idOf(low, 'earth')]);
    expect(totemAuras(fallen).length).toBe(0);
    // Over: the stronger totem's end re-applies nothing.
    const g = fightOf([plant(60, 'hero'), plant(40, 'Ami'), mate('Guerrier', 60, 'tank', 'Rempart')], [dummy(60)]);
    const w2 = g.party.find((u) => u.id === 'Rempart')!;
    const stronger = g.totems.find((t) => t.owner === 'hero')!;
    (g as unknown as { over: boolean }).over = true;
    (g as unknown as { retire(t: Unit): void }).retire(stronger);
    expect(w2.auras.filter((a) => a.by.startsWith('totem:')).length).toBe(0);
  });
});

describe('untouchable', () => {
  it('no foe aims at a totem and no foe holds threat on one, in a long fight; the threat is the owner’s', () => {
    const s = shaman();
    const tank = mate('Guerrier', 45, 'tank', 'Rempart');
    const foe = dummy(45, { dmg: [150, 220] });
    const f = fightOf([s, tank], [foe], 3);
    const seen = new Set<string>();
    let owners = 0;
    for (let t = 100; t <= 150_000; t += 100) {
      f.advance(t);
      if (foe.target) seen.add(foe.target);
      owners = Math.max(owners, foe.threat.get(s.id) ?? 0);
      for (const k of foe.threat.keys()) expect(k.startsWith('totem:')).toBe(false);
    }
    expect([...seen].every((id) => !id.startsWith('totem:'))).toBe(true);
    expect(owners).toBeGreaterThan(0);
    // The totems outlived their first run and were dropped again, still never in the party.
    expect(f.log.filter((r) => r.kind === 'cast' && r.by === s.id).length).toBeGreaterThan(3);
    expect(f.party.some((u) => u.kind === 'totem')).toBe(false);
    expect(f.foes.some((u) => u.kind === 'totem')).toBe(false);
    expect(f.log.some((r) => r.to.startsWith('totem:') && r.kind !== 'gain')).toBe(false);
  });

  it('a party with only totems left is a wipe', () => {
    const s = shaman();
    const foe = dummy(45, { dmg: [1_000_000, 1_000_000] });
    const f = fightOf([s], [foe]);
    expect(f.run(60_000)).toBe('wipe');
    expect(s.alive).toBe(false);
    expect(f.totems.length).toBeGreaterThan(0);
    expect(f.totems.every((t) => t.alive)).toBe(true);
  });

  it('a victory ends the fight with the totems standing; the foes die to their damage', () => {
    const s = shaman();
    const foe = dummy(45, { hp: 400 });
    const f = fightOf([s], [foe], 2);
    expect(f.run(120_000)).toBe('win');
    expect(f.log.some((r) => r.kind === 'kill' && r.to === foe.id)).toBe(true);
  });
});

describe('the party bridge', () => {
  const shamanGame = (level = 45, role: Role = 'dps'): Game =>
    new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level, role } });
  const friend = (cls: string, role: Role, name: string): Mate => ({ name, cls, race: 'orc', gender: 'm', role, traits: [], known: [], hp: 100, mana: 100, level: 45 } as Mate);

  it('the hero plants his picks, a partner shaman his role’s defaults, a raid’s extra seat his role’s too, the away healer none', () => {
    const g = shamanGame();
    g.dispatch({ type: 'setTotem', element: 'earth', line: 'Stoneskin Totem' });
    const heal = friend('Chaman', 'heal', 'Soigneur');
    const extra = friend('Chaman', 'dps', 'Figurant');
    g.group.push(heal);
    const p = buildParty(g, null, { mates: g.group, extra: [extra] });
    const lines = (u: Unit): string[] => (u.totemDrops ?? []).map((d) => d.spell.line);
    expect(lines(p.hero)).toEqual(['Stoneskin Totem', 'Searing Totem', 'Mana Spring Totem', 'Windfury Totem']);
    const partner = p.party.find((u) => u.name === 'Soigneur')!;
    // (Grouped: a healer's water is Mana Spring first; his earth is Stoneskin, his air Windfury.)
    expect(lines(partner)).toEqual(['Stoneskin Totem', 'Searing Totem', 'Mana Spring Totem', 'Windfury Totem']);
    // (A raid's extra seat plants the same grouped defaults as a partner of his role.)
    expect(lines(p.party.find((u) => u.name === 'Figurant')!)).toEqual(['Strength of Earth Totem', 'Searing Totem', 'Mana Spring Totem', 'Windfury Totem']);
    const away = buildParty(g, heal).party.find((u) => u.name === 'Soigneur')!;
    expect(away.idle).toBe(true);
    const f = newFight({ content: CONTENT, rng: new Rng(1), party: [away], foes: [dummy(45)] });
    expect(f.totems).toEqual([]);
    // A class without totems has none.
    expect(buildParty(shamanGame(), null).party.every((u) => u.cls === 'Chaman')).toBe(true);
  });

  it('the hero’s seat off-spec plants the seat’s defaults; the road’s solo unit plants the alone picks', () => {
    const g = shamanGame(45, 'dps');
    expect((heroUnitOf(g, undefined, 'heal', true).totemDrops ?? []).map((d) => d.spell.line)).toEqual(['Stoneskin Totem', 'Searing Totem', 'Mana Spring Totem', 'Windfury Totem']);
    expect((heroUnitOf(g, undefined, 'heal', false).totemDrops ?? []).map((d) => d.spell.line)).toEqual(['Stoneskin Totem', 'Searing Totem', 'Healing Stream Totem']);
    expect((heroUnitOf(g).totemDrops ?? []).map((d) => d.spell.line)).toEqual(['Strength of Earth Totem', 'Searing Totem', 'Mana Spring Totem']);
    const mage = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }), level: 45 } });
    expect(heroUnitOf(mage).totemDrops).toBeUndefined();
  });
});

describe('the estimate', () => {
  it('the drops’ mana leaves the pool and Searing adds its damage to the owner', () => {
    const plain = shaman();
    plain.totemDrops = [];
    const withTotems = shaman();
    const foe = dummy(45);
    const searing = withTotems.totemDrops!.filter((d) => d.element === 'fire');
    withTotems.totemDrops = searing;
    expect(unitDps(withTotems, foe)).toBeGreaterThan(unitDps(plain, foe));
    expect(ttk([withTotems], [dummy(45, { hp: 20_000 })])).toBeLessThan(ttk([plain], [dummy(45, { hp: 20_000 })]));
    // More spell power, more estimated damage.
    withTotems.base.sp = 800;
    withTotems.dirty = true;
    refresh(withTotems);
    const stronger = unitDps(withTotems, foe);
    withTotems.base.sp = 0;
    withTotems.dirty = true;
    refresh(withTotems);
    expect(stronger).toBeGreaterThan(unitDps(withTotems, foe));
  });

  it('counts the totems’ auras like the fight: Stoneskin and Healing Stream ease the cost, Strength of Earth the warrior’s blows, and nothing stays on', () => {
    const party = (earth: string, water: string): Unit[] => {
      const s = shaman(45, 'Ami', { earth, fire: 'none', water });
      return [mate('Guerrier', 45, 'tank', 'Rempart'), s];
    };
    const foes = () => [dummy(45, { hp: 20_000, dmg: [150, 220] })];
    const bare = party('none', 'none');
    const skin = party('Stoneskin Totem', 'none');
    const stream = party('none', 'Healing Stream Totem');
    const soe = party('Strength of Earth Totem', 'none');
    const cost = (p: Unit[]) => fightCost(p, foes(), p[0].id);
    expect(cost(skin)).toBeLessThan(cost(bare));
    expect(cost(stream)).toBeLessThan(cost(bare));
    expect(ttk(soe, [dummy(45, { hp: 20_000 })])).toBeLessThan(ttk(bare, [dummy(45, { hp: 20_000 })]));
    // The estimate puts them on and takes them off again.
    for (const u of [...skin, ...stream, ...soe]) expect(u.auras).toEqual([]);
    expect(skin[0].stats.damageTakenFlat).toEqual({});
  });
});

describe('determinism', () => {
  it('advancing in 17 ms steps or in one go gives the same records and the same Rng', () => {
    const make = (): Fight => {
      const a = shaman(45, 'hero');
      const b = shaman(45, 'Ami', PICKS);
      const tank = mate('Guerrier', 45, 'tank', 'Rempart');
      return fightOf([a, b, tank], [dummy(45, { dmg: [150, 220] })], 11);
    };
    const one = make();
    const steps = make();
    one.advance(130_000);
    for (let t = 17; t < 130_000 + 17; t += 17) steps.advance(t);
    expect(one.log.length).toBeGreaterThan(200);
    expect(JSON.stringify(steps.log)).toBe(JSON.stringify(one.log));
    expect(steps.rng.state).toBe(one.rng.state);
    expect(steps.totems.map((t) => t.id)).toEqual(one.totems.map((t) => t.id));
  });
});
