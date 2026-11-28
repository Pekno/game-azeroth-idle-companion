import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import type { SpellDef, TalentDef } from '../../../src/content/types.ts';
import { applyForm, newFight, passivesFor, recompute, type Fight, type Unit } from '../../../src/sim/combat/index.ts';
import { pointsRange } from '../../../src/sim/combat/damage.ts';
import { compileTalents, modsOf, NO_MODS, talentSetOf } from '../../../src/sim/combat/mods.ts';
import { manaTick } from '../../../src/sim/combat/power.ts';
import { conditionOf } from '../../../src/sim/combat/rotation.ts';
import { castTime, cost, durationMs, FORM_BITS, highestKnown } from '../../../src/sim/combat/spells.ts';
import { SCRIPTS } from '../../../src/sim/combat/talent-scripts/index.ts';
import { legal, npcTalents } from '../../../src/sim/talents.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { TEXT } from '../../../src/ui/talent-text/druid.ts';
import { CONTENT } from '../helpers/content.ts';
import { withFormPassives } from '../helpers/forms.ts';
import { creatureNamed, dummy, hero, mate, plainCreature, rankOf } from '../helpers/combat.ts';
import { talentsByName, talentSetByName, picksOfBuild } from '../helpers/talents.ts';
import { creatureUnit } from '../../../src/sim/combat/index.ts';

/*
 * The druid's talents (docs/sim/class-mechanics.md): every talent compiles at every rank, the hand table's effects and the scripts do what the
 * dump and CMaNGOS say, a form-bound talent follows the form, the active talents' lines belong to the ones who hold them, the suggested builds are
 * legal and play, and a build is worth more than no talent in its role.
 */

const C = 'Druide';
const FORMS = withFormPassives();
const druidTalents = (): TalentDef[] => {
  const tabs = new Set(CONTENT.talentTabs.filter((t) => t.cls === C).map((t) => t.id));
  return Object.values(CONTENT.talents).filter((t) => tabs.has(t.tab));
};
const T = (named: Record<string, number>) => talentsByName(C, named);
const SET = (named: Record<string, number>) => talentSetByName(C, named);
const line = (name: string, rank?: number): SpellDef => rankOf(C, name, rank);
const foeOf = (f: Fight): Unit => f.foes[0];
const fightOf = (party: Unit[], foes: Unit[], seed = 1): Fight => newFight({ content: CONTENT, rng: new Rng(seed), party, foes, log: true, logMax: 1_000_000 });
/** A druid of level 60 in a form, no gear, with these talents (none: the same druid with nothing); `play` keeps its bar, else it casts only what a test tells it to. */
function druid(role: 'tank' | 'dps' | 'heal', named: Record<string, number> | null, form?: 'none' | 'cat' | 'bear' | 'travel' | 'prowl', play = false): Unit {
  const u = hero(C, 60, role, undefined, 'hero', named ? { talentSet: SET(named) } : {});
  if (!play) u.rotation = [];
  if (form !== undefined) applyForm(u, form);
  return u;
}
const records = (f: Fight, by: string, spell: number, kind?: string) => f.log.filter((r) => r.by === by && r.spell === spell && (!kind || r.kind === kind));

describe('the druid’s talents compile', () => {
  it('every talent alone, at every rank, compiles (a script it names exists)', () => {
    const all = druidTalents();
    expect(all).toHaveLength(Object.values(CONTENT.talents).filter((t) => CONTENT.talentTabs.find((x) => x.id === t.tab)?.cls === C).length);
    expect(all.length).toBeGreaterThan(40);
    for (const t of all) for (let r = 1; r <= t.ranks.length; r++) expect(() => compileTalents(CONTENT, C, { [t.id]: r }), `${t.name} rank ${r}`).not.toThrow();
  });

  it('the scripts the table names are the ones the file holds, and each has its French sentence', () => {
    const ids = new Set(druidTalents().flatMap((t) => t.fx.flatMap((f) => (f.k === 'script' ? [f.id] : []))));
    expect([...ids].sort()).toEqual(Object.keys(TEXT).sort());
    for (const id of ids) {
      expect(SCRIPTS[id], id).toBeDefined();
      expect(TEXT[id](5, 3000), id).toMatch(/\S/);
    }
  });

  it('Moonkin Form is a class line like any other active talent: the form, its party aura, the passive the core casts (the shapeshift effect passives)', () => {
    const moonkin = druidTalents().find((t) => t.name === 'Moonkin Form')!;
    expect(moonkin.none).toBeUndefined();
    expect(moonkin.line).toBe('Moonkin Form');
    const lines = CONTENT.classSpells[C].lines.map((l) => l.line);
    expect(lines).toContain('Moonkin Form');
    expect(CONTENT.spells[24858].effects[0]).toEqual({ kind: 'shapeshift', form: 'moonkin', passives: [24905] });
    expect(CONTENT.spells[24907]).toMatchObject({ stances: 1 << 30, effects: [{ kind: 'aura', aura: 'spellCrit', target: 'party', min: 3 }] });
    expect(CONTENT.spells[24905].effects).toMatchObject([{ kind: 'aura', aura: 'armorBasePct', min: 360, misc: 1 }]);
  });
});

describe('the passives follow the form (multi-form masks)', () => {
  it('Sharpened Claws (form 145 = cat, bear, dire bear): the crit is there in the beast forms and not in the caster’s or the traveller’s', () => {
    const set = SET({ 'Sharpened Claws': 3 });
    const crit = (named: boolean, form: 'none' | 'cat' | 'bear' | 'travel' | 'prowl'): number => {
      const u = hero(C, 60, 'heal', undefined, 'hero', named ? { talentSet: set } : {});
      applyForm(u, form);
      return u.stats.crit;
    };
    for (const form of ['cat', 'bear', 'prowl'] as const) expect(crit(true, form) - crit(false, form), form).toBeCloseTo(6, 6);
    for (const form of ['none', 'travel'] as const) expect(crit(true, form) - crit(false, form), form).toBe(0);
    expect(FORM_BITS.bear & 145).toBe(FORM_BITS.bear);
  });

  it('Heart of the Wild: the intellect always, the stamina in bear form only, the strength in cat form only, by the rank’s percent', () => {
    const stat = (named: boolean, form: 'none' | 'cat' | 'bear', k: 'int' | 'sta' | 'str'): number => {
      const u = hero(C, 60, 'heal', undefined, 'hero', named ? { talentSet: SET({ 'Heart of the Wild': 5 }) } : {});
      u.base.str = 100; u.base.sta = 100; u.base.int = 100;
      applyForm(u, form);
      return u.stats[k];
    };
    for (const form of ['none', 'cat', 'bear'] as const) expect(stat(true, form, 'int') / stat(false, form, 'int'), `int in ${form}`).toBeCloseTo(1.2, 6);
    expect(stat(true, 'bear', 'sta') / stat(false, 'bear', 'sta')).toBeCloseTo(1.2, 6);
    expect(stat(true, 'cat', 'sta') / stat(false, 'cat', 'sta')).toBeCloseTo(1, 6);
    expect(stat(true, 'none', 'sta') / stat(false, 'none', 'sta')).toBeCloseTo(1, 6);
    expect(stat(true, 'cat', 'str') / stat(false, 'cat', 'str')).toBeCloseTo(1.2, 6);
    expect(stat(true, 'bear', 'str') / stat(false, 'bear', 'str')).toBeCloseTo(1, 6);
    // The strength brings its attack power with it.
    expect(druid('dps', { 'Heart of the Wild': 5 }, 'cat').stats.ap).toBeGreaterThan(druid('dps', null, 'cat').stats.ap);
  });

  it('Thick Hide and Natural Weapons: a tenth of the items armor (a percent of the base, not of the Agility one) and the physical damage, in every form', () => {
    const u = druid('tank', { 'Thick Hide': 5, 'Natural Weapons': 5 }, 'bear');
    const v = druid('tank', null, 'bear');
    // (A bare druid wears its starting outfit alone: Thick Hide adds a tenth of its few points of item armor, times Dire Bear Form's 4.6, and nothing of its Agility's.)
    expect(Math.abs(u.stats.armor - v.stats.armor - 0.1 * 4.6 * v.base.itemArmor)).toBeLessThan(0.1);
    // (A partner in items: the tenth is of them alone.)
    const worn = (named: Record<string, number> | null) => { const m = mate(C, 60, 'tank', 'Hide', null, undefined, named ? { talentSet: SET(named) } : { talents: false }); applyForm(m, 'bear'); return m; };
    const a = worn({ 'Thick Hide': 5 });
    const b = worn(null);
    // (CMaNGOS BASE_PCT: the base percents multiply, so in Dire Bear Form the tenth is of the items' armor times the form's 4.6.)
    expect(Math.abs(a.stats.armor - b.stats.armor - 0.1 * 4.6 * b.base.itemArmor)).toBeLessThan(0.1);
    expect((u.stats.damageDone.physical ?? 0) - (v.stats.damageDone.physical ?? 0)).toBe(10);
  });
});

describe('the scripts', () => {
  it('Predatory Strikes: a share of the level in attack power, in the beast forms alone', () => {
    for (const [rank, k] of [[1, 0.5], [2, 1], [3, 1.5]] as const) {
      const set = { 'Predatory Strikes': rank };
      for (const form of ['cat', 'bear', 'prowl'] as const) expect(druid('dps', set, form).stats.ap - druid('dps', null, form).stats.ap, `${form} ${rank}`).toBeCloseTo(60 * k, 6);
      expect(druid('heal', set, 'none').stats.ap - druid('heal', null, 'none').stats.ap).toBe(0);
      expect(druid('heal', set, 'travel').stats.ap - druid('heal', null, 'travel').stats.ap).toBe(0);
    }
  });

  it('Feral Instinct: the bear’s threat of 1.3 (its passive spell’s aura) grows by 3 points a rank, and only in bear form', () => {
    for (let r = 1; r <= 5; r++) {
      const u = druid('tank', { 'Feral Instinct': r }, 'none');
      applyForm(u, 'bear', passivesFor(FORMS, 'bear', 60));
      expect(u.stats.threatMult, `rank ${r}`).toBeCloseTo(1.3 + (3 * r) / 100, 9);
      // (Only the bear's: a cat with the talent has the threat of one without it.)
      expect(druid('dps', { 'Feral Instinct': r }, 'cat').stats.threatMult).toBeCloseTo(druid('dps', null, 'cat').stats.threatMult, 9);
    }
  });

  it('Reflection: a share of the spirit regeneration continues while casting', () => {
    const regen = (named: Record<string, number> | null): number => {
      const u = druid('heal', named, 'none');
      u.mana = 0;
      u.lastSpendAt = 10_000;
      return manaTick(u, 12_000);
    };
    const none = regen(null);
    expect(none).toBe(0);
    const base = (() => {
      const u = druid('heal', null, 'none');
      u.mana = 0;
      u.lastSpendAt = -1e9;
      return manaTick(u, 12_000);
    })();
    expect(base).toBeGreaterThan(10);
    for (let r = 1; r <= 3; r++) expect(regen({ Reflection: r }) / base, `rank ${r}`).toBeCloseTo((5 * r) / 100, 6);
  });

  it('Furor: shifting into bear form gives 10 rage at the rank’s chance, over many fights', () => {
    const bear = line('Bear Form');
    const shifts = (rank: number): number => {
      let rage = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const u = druid('heal', { Furor: rank }, 'none');
        const f = fightOf([u], [dummy(60, { hp: 1e9 })], seed);
        f.castNow(u, bear, u);
        expect(u.form).toBe('bear');
        if (u.pow >= 10) rage++;
        expect(u.pow === 0 || u.pow === 10).toBe(true);
      }
      return rage / 300;
    };
    expect(shifts(1)).toBeGreaterThan(0.14);
    expect(shifts(1)).toBeLessThan(0.27);
    expect(shifts(5)).toBe(1);
    const u = druid('heal', null, 'none');
    fightOf([u], [dummy(60)]).castNow(u, bear, u);
    expect(u.pow).toBe(0);
  });

  it('Furor: shifting into cat form is capped by the full energy the sim gives a cat', () => {
    const u = druid('heal', { Furor: 5 }, 'none');
    fightOf([u], [dummy(60)]).castNow(u, line('Cat Form'), u);
    expect(u.form).toBe('cat');
    expect(u.pow).toBe(100);
  });

  it('Leader of the Pack: +3 % crit to the whole party in cat and bear forms, off when the druid takes a form that is not one', () => {
    const d = druid('dps', { 'Leader of the Pack': 1 }, 'none');
    const w = mate('Guerrier', 60, 'dps', 'Ally');
    const foe = dummy(60);
    const f = fightOf([d, w], [foe]);
    const before = w.stats.crit;
    f.castNow(d, line('Cat Form'), d);
    expect(w.auras.some((a) => a.id === 24932 && a.by === d.id)).toBe(true);
    recompute(w);
    expect(w.stats.crit - before).toBeCloseTo(3, 9);
    const plain = druid('dps', null, 'none');
    fightOf([plain, mate('Guerrier', 60, 'dps', 'Other')], [dummy(60)]).castNow(plain, line('Cat Form'), plain);
    expect(d.stats.crit - plain.stats.crit).toBeCloseTo(3, 9);
    f.castNow(d, line('Travel Form'), d);
    expect(w.auras.some((a) => a.id === 24932)).toBe(false);
    recompute(w);
    expect(w.stats.crit).toBe(before);
    // A druid already in cat form at the pull gives it with its first swing.
    const c = druid('dps', { 'Leader of the Pack': 1 }, 'cat');
    const w2 = mate('Guerrier', 60, 'dps', 'Ally');
    const f2 = fightOf([c, w2], [dummy(60)]);
    f2.advance(f2.now + 3000);
    expect(w2.auras.some((a) => a.id === 24932)).toBe(true);
    // And the one without the talent gives nothing.
    const n = druid('dps', null, 'cat');
    const w3 = mate('Guerrier', 60, 'dps', 'Ally');
    const f3 = fightOf([n, w3], [dummy(60)]);
    f3.advance(f3.now + 3000);
    expect(w3.auras.some((a) => a.id === 24932)).toBe(false);
  });

  it('Omen of Clarity: with its buff up, melee blows proc Clearcasting a couple of times a minute, and the next spell is free', () => {
    const omen = line('Omen of Clarity');
    const count = (named: Record<string, number> | null, buff: boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const u = druid('dps', named, 'cat', true);
        const f = fightOf([u], [dummy(60, { hp: 1e9 })], seed);
        if (buff) f.castNow(u, omen, u);
        f.run(120_000);
        n += records(f, 'hero', 16870, 'gain').length;
      }
      return n;
    };
    const procs = count({ 'Omen of Clarity': 1 }, true);
    // 2.5 procs a minute of weapon speed over 4 × 2 minutes of about a blow a second, 3 s between two: well over 10, well under 80.
    expect(procs).toBeGreaterThan(10);
    expect(procs).toBeLessThan(80);
    expect(count({ 'Omen of Clarity': 1 }, false)).toBe(0);
    expect(count(null, true)).toBe(0);
    // The charge: the next cast costs nothing and spends it.
    const u = druid('dps', { 'Omen of Clarity': 1 }, 'cat');
    const f = fightOf([u], [dummy(60)]);
    const claw = line('Claw');
    expect(cost(u, claw)).toBeGreaterThan(0);
    f.castNow(u, line('Omen of Clarity'), u);
    f.castNow(u, CONTENT.spells[16870], u);
    expect(cost(u, claw)).toBe(0);
    const pow = u.pow;
    f.castNow(u, claw, foeOf(f));
    expect(u.pow).toBe(pow);
    expect(cost(u, claw)).toBeGreaterThan(0);
  });

  it('Nature’s Grasp: while its aura is up the first melee blow taken roots the attacker (Improved Nature’s Grasp: surely), and the aura is spent', () => {
    const grasp = line('Nature’s Grasp'.replace('’', "'"));
    const play = (named: Record<string, number> | null): { rooted: boolean; kept: boolean } => {
      const u = druid('tank', named, 'bear');
      const foe = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'foe', name: 'Plain' });
      const f = fightOf([u], [foe], 4);
      f.castNow(u, grasp, u);
      f.advance(f.now + 1500);
      return { rooted: foeOf(f).auras.some((a) => a.kind === 'root'), kept: u.auras.some((a) => a.spell.line === grasp.line) };
    };
    const improved = play({ "Nature's Grasp": 1, "Improved Nature's Grasp": 4 });
    expect(improved).toEqual({ rooted: true, kept: false });
    expect(play(null)).toEqual({ rooted: false, kept: true });
    // Improved Nature's Grasp adds its points to the aura's own 35 %.
    const u = druid('tank', { "Nature's Grasp": 1, "Improved Nature's Grasp": 4 }, 'bear');
    expect(modsOf(u, grasp).procChance).toBe(65);
  });

  it('Swiftmend: eats the Rejuvenation or Regrowth on its target, the one with the least time left, and heals all it would have healed', () => {
    const rejuv = highestKnown(CONTENT, C, 'Rejuvenation', null, 60)!;
    const swift = line('Swiftmend');
    const run = (named: Record<string, number> | null) => {
      const u = druid('heal', named, 'none');
      u.base.spellCrit = 0;
      u.base.healing = 0;
      u.dirty = true;
      recompute(u);
      const ally = mate('Guerrier', 60, 'tank', 'Ally');
      ally.hp = 1;
      const f = fightOf([u, ally], [dummy(60)]);
      f.castNow(u, rejuv, ally);
      f.advance(f.now + 100);
      const eff = rejuv.effects.find((e) => e.kind === 'aura' && e.aura === 'hot')!;
      const had = ally.auras.some((a) => a.kind === 'hot');
      const hp = ally.hp;
      f.castNow(u, swift, ally);
      return { had, left: ally.auras.some((a) => a.kind === 'hot'), healed: ally.hp - hp, eff };
    };
    const r = run({ Swiftmend: 1 });
    expect(r.had).toBe(true);
    expect(r.left).toBe(false);
    const e = r.eff as Extract<SpellDef['effects'][number], { kind: 'aura' }>;
    const u = druid('heal', null, 'none');
    const tick = pointsRange(e, rejuv, 60)[0];
    const total = tick * Math.floor(rejuv.durationMs / (e.periodMs as number));
    // (The spell's own heal of a point and its power share come on top: no healing power here, an instant cast.)
    expect(r.healed).toBeGreaterThan(total * 0.99);
    expect(r.healed).toBeLessThan(total * 1.2 + 5);
    expect(u.level).toBe(60);
    // With no Rejuvenation to eat the cast heals next to nothing.
    const bare = druid('heal', { Swiftmend: 1 }, 'none');
    const ally = mate('Guerrier', 60, 'tank', 'Ally');
    ally.hp = 1;
    const f = fightOf([bare, ally], [dummy(60)]);
    f.castNow(bare, swift, ally);
    expect(ally.hp).toBeLessThan(total * 0.5);
  });

  it('Nature’s Grace: a spell crit makes the next Wrath, Moonfire, Starfire, Healing Touch or Regrowth 0.5 s faster, once, and never the crit’s own cast', () => {
    const wrath = highestKnown(CONTENT, C, 'Wrath', null, 60)!;
    const u = druid('dps', { "Nature's Grace": 1 }, 'none');
    u.base.spellCrit = 100;
    u.base.spellHit = 100;
    u.dirty = true;
    recompute(u);
    const f = fightOf([u], [dummy(60)]);
    const base = castTime(u, wrath);
    expect(base).toBeGreaterThan(500);
    f.castNow(u, wrath, foeOf(f));
    f.advance(f.now + 5000);
    expect(u.auras.some((a) => a.id === 16886)).toBe(true);
    expect(castTime(u, wrath)).toBe(base - 500);
    expect(castTime(u, highestKnown(CONTENT, C, 'Rejuvenation', null, 60)!)).toBe(castTime(druid('dps', null, 'none'), highestKnown(CONTENT, C, 'Rejuvenation', null, 60)!));
    // The next cast is the one that uses it: it crits too, and leaves the aura for the one after.
    f.castNow(u, wrath, foeOf(f));
    f.advance(f.now + 5000);
    expect(u.auras.filter((a) => a.id === 16886)).toHaveLength(1);
    // A crit that is not a cast of the family (a heal) works as well.
    const h = druid('heal', { "Nature's Grace": 1 }, 'none');
    h.base.spellCrit = 100;
    h.dirty = true;
    recompute(h);
    const ally = mate('Guerrier', 60, 'tank', 'Ally');
    ally.hp = 1;
    const g = fightOf([h, ally], [dummy(60)]);
    g.castNow(h, highestKnown(CONTENT, C, 'Healing Touch', null, 60)!, ally);
    g.advance(g.now + 6000);
    expect(h.auras.some((a) => a.id === 16886)).toBe(true);
  });

  it('Nature’s Grace: the aura goes with the next cast it changes', () => {
    const moonfire = highestKnown(CONTENT, C, 'Moonfire', null, 60)!;
    const u = druid('dps', null, 'none');
    const f = fightOf([u], [dummy(60)]);
    f.castNow(u, CONTENT.spells[16886], u);
    expect(castTime(u, moonfire)).toBe(Math.max(0, moonfire.castMs - 500));
    f.castNow(u, moonfire, foeOf(f));
    f.advance(f.now + 3000);
    expect(u.auras.some((a) => a.id === 16886)).toBe(false);
  });

  it('Primal Fury: a crit in bear form gives 5 rage at the rank’s chance, none in cat form', () => {
    const rage = (named: Record<string, number> | null, form: 'bear' | 'cat'): number => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const u = druid('tank', named, form, true);
        u.base.crit = 100;
        u.base.hit = 100;
        u.dirty = true;
        recompute(u);
        const f = fightOf([u], [dummy(60, { hp: 1e9 })], seed);
        f.run(20_000);
        n += records(f, 'hero', 16959, 'energize').length;
      }
      return n;
    };
    expect(rage({ 'Primal Fury': 2 }, 'bear')).toBeGreaterThan(30);
    expect(rage({ 'Primal Fury': 2 }, 'cat')).toBe(0);
    expect(rage(null, 'bear')).toBe(0);
    const half = rage({ 'Primal Fury': 1 }, 'bear');
    const whole = rage({ 'Primal Fury': 2 }, 'bear');
    expect(half / whole).toBeGreaterThan(0.35);
    expect(half / whole).toBeLessThan(0.65);
  });

  it('Blood Frenzy: a crit of a cat strike that adds a combo point adds another', () => {
    const claw = line('Claw');
    const points = (named: Record<string, number> | null): number => {
      const u = druid('dps', { 'Sharpened Claws': 3, ...(named ?? {}) }, 'cat');
      u.base.crit = 100;
      u.base.hit = 100;
      u.dirty = true;
      recompute(u);
      const foe = dummy(60);
      const f = fightOf([u], [foe]);
      f.castNow(u, claw, foe);
      return u.combo;
    };
    expect(points(null)).toBe(1);
    expect(points({ 'Blood Frenzy': 2 })).toBe(2);
  });

  it('Nature’s Swiftness: the next Healing Touch, Regrowth, Wrath… is instant, once; the line has its three minutes', () => {
    const ns = line('Nature’s Swiftness'.replace('’', "'"));
    const ht = highestKnown(CONTENT, C, 'Healing Touch', null, 60)!;
    expect(conditionOf(ns)).toBe('charged');
    const u = druid('heal', { "Nature's Swiftness": 1 }, 'none');
    const f = fightOf([u], [dummy(60)]);
    const ally = mate('Guerrier', 60, 'tank', 'Ally');
    f.addParty(ally);
    ally.hp = 1;
    expect(castTime(u, ht)).toBeGreaterThan(1000);
    f.castNow(u, ns, u);
    expect(castTime(u, ht)).toBe(0);
    expect(castTime(u, highestKnown(CONTENT, C, 'Rejuvenation', null, 60)!)).toBe(0);
    expect(u.cds.get(ns.id)).toBe(f.now + 180_000);
    f.castNow(u, ht, ally);
    expect(u.casting).toBeNull();
    expect(u.auras.some((a) => a.kind === 'spellMod')).toBe(false);
    expect(castTime(u, ht)).toBeGreaterThan(1000);
  });
});

describe('the automatic passives read the class’s own lines', () => {
  it('each modifier of the tree changes the lines it names, and only them', () => {
    const maul = line('Maul');
    const claw = line('Claw');
    const bear = druid('tank', { Ferocity: 5 }, 'bear');
    expect(cost(bear, maul)).toBe(cost(druid('tank', null, 'bear'), maul) - 5);
    expect(cost(bear, line('Growl'))).toBe(cost(druid('tank', null, 'bear'), line('Growl')));
    const cat = druid('dps', { Ferocity: 5, 'Improved Shred': 2 }, 'cat');
    expect(cost(cat, claw)).toBe(cost(druid('dps', null, 'cat'), claw) - 5);
    expect(cost(cat, line('Shred'))).toBe(cost(druid('dps', null, 'cat'), line('Shred')) - 12);
    expect(durationMs(druid('tank', { 'Brutal Impact': 2 }, 'bear'), line('Bash'), 0)).toBe(durationMs(druid('tank', null, 'bear'), line('Bash'), 0) + 1000);
    const wrath = highestKnown(CONTENT, C, 'Wrath', null, 60)!;
    expect(castTime(druid('dps', { 'Improved Wrath': 5 }, 'none'), wrath)).toBe(castTime(druid('dps', null, 'none'), wrath) - 500);
    expect(modsOf(druid('dps', null, 'none'), wrath)).toBe(NO_MODS);
  });
});

describe('the active talents', () => {
  const ACTIVE: Array<[string, string]> = [
    ["Nature's Grasp", "Nature's Grasp"], ['Omen of Clarity', 'Omen of Clarity'], ['Feral Charge', 'Feral Charge'], ['Insect Swarm', 'Insect Swarm'],
    ['Swiftmend', 'Swiftmend'], ["Nature's Swiftness", "Nature's Swiftness"], ['Faerie Fire (Feral)', 'Faerie Fire (Feral)'],
  ];
  it('a hero who holds the talent knows the line, a hero who does not never does; the line belongs to its talent', () => {
    for (const [talent, spell] of ACTIVE) {
      const t = druidTalents().find((x) => x.name === talent)!;
      expect(t.line, talent).toBe(spell);
      const held = { [t.id]: 1 };
      expect(highestKnown(CONTENT, C, spell, null, 60, held), talent).not.toBeNull();
      expect(highestKnown(CONTENT, C, spell, null, 60, {}), talent).toBeNull();
      expect(highestKnown(CONTENT, C, spell, null, 60), talent).toBeNull();
    }
  });

  it('each line is cast by a hero who holds its talent', () => {
    for (const [talent, spell] of ACTIVE) {
      const u = druid('dps', { [talent]: 1 }, 'none');
      u.mana = u.manaMax;
      const foe = dummy(60);
      const f = fightOf([u], [foe]);
      const s = highestKnown(CONTENT, C, spell, null, 60, T({ [talent]: 1 }))!;
      const target = s.effects.some((e) => e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies')) ? foe : s.effects.some((e) => e.kind === 'heal') ? u : u;
      f.castNow(u, s, spell === 'Feral Charge' || spell === 'Faerie Fire (Feral)' ? foe : target);
      expect(f.log.some((r) => r.by === 'hero' && r.spell === s.id), talent).toBe(true);
    }
  });

  it('Faerie Fire (Feral) lays its armor debuff, and Insect Swarm its damage over time', () => {
    const u = druid('tank', { 'Faerie Fire (Feral)': 1, 'Insect Swarm': 1 }, 'bear');
    u.base.spellHit = 100;
    u.dirty = true;
    recompute(u);
    const foe = dummy(60);
    const f = fightOf([u], [foe]);
    f.castNow(u, highestKnown(CONTENT, C, 'Faerie Fire (Feral)', null, 60, T({ 'Faerie Fire (Feral)': 1 }))!, foe);
    expect(foe.auras.some((a) => a.kind === 'armor')).toBe(true);
    const ff = highestKnown(CONTENT, C, 'Faerie Fire (Feral)', null, 60, T({ 'Faerie Fire (Feral)': 1 }))!;
    expect(foe.stats.armor).toBe(dummy(60).stats.armor + (ff.effects.find((e) => e.kind === 'aura' && e.aura === 'armor') as { min: number }).min);
    f.castNow(u, highestKnown(CONTENT, C, 'Insect Swarm', null, 60, T({ 'Insect Swarm': 1 }))!, foe);
    expect(foe.auras.some((a) => a.kind === 'dot')).toBe(true);
  });

  it('the conditions of the new lines: Swiftmend is a heal, Nature’s Swiftness a charged modifier, Omen of Clarity a buff', () => {
    expect(conditionOf(line('Swiftmend'))).toBe('heal');
    expect(conditionOf(line("Nature's Swiftness"))).toBe('charged');
    expect(conditionOf(line('Omen of Clarity'))).toBe('buff');
  });
});

describe('the suggested builds', () => {
  const builds = CONTENT.classes[C].hero!.builds!;
  it('there is a build for each of the druid’s roles, the content validates clean, and each is 51 legal points', () => {
    expect(validateContent(CONTENT)).toEqual([]);
    expect(Object.keys(builds).sort()).toEqual(['dps', 'heal', 'tank']);
    for (const [role, variants] of Object.entries(builds)) {
      for (const [i, picks] of variants.entries()) {
        const ranks: Record<number, number> = {};
        let points = 0;
        for (const pick of picksOfBuild(picks)) {
          const [name, n] = pick.split(':');
          const id = Number(Object.keys(T({ [name]: 1 }))[0]);
          ranks[id] = (ranks[id] ?? 0) + Number(n);
          points += Number(n);
        }
        expect(points, `${role} ${i}`).toBe(51);
        expect(legal(CONTENT, C, 60, ranks), `${role} ${i}`).toBe(true);
      }
    }
  });

  it('a level-60 partner of each role holding variant 0 fights without error', () => {
    for (const role of ['tank', 'dps', 'heal'] as const) {
      const set = talentSetOf(CONTENT, C, npcTalents(CONTENT, C, role, 'Fenhorn', 60));
      expect(set.passives.length + set.mods.length + set.procs.length + set.scripts.length, role).toBeGreaterThan(5);
      const u = mate(C, 60, role, 'Fenhorn', null, undefined, { talentSet: set });
      const tank = mate('Guerrier', 60, 'tank', 'Shield');
      const foe = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'foe', name: 'Plain' });
      const f = fightOf([u, tank], [foe], 2);
      expect(() => f.run(60_000), role).not.toThrow();
    }
  });
});

describe('a build is worth more than no talent in its role (measured, nothing printed)', () => {
  const named = (role: 'tank' | 'dps' | 'heal'): Record<string, number> => Object.fromEntries(picksOfBuild(CONTENT.classes[C].hero!.builds![role]![0]).map((p) => [p.split(':')[0], Number(p.split(':')[1])]));
  const build = (role: 'tank' | 'dps' | 'heal'): ReturnType<typeof talentSetOf> => talentSetByName(C, named(role));

  it('a cat deals more damage in the same fights', () => {
    const dealt = (talents: boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const u = mate(C, 60, 'dps', 'Cat', null, undefined, talents ? { talentSet: build('dps') } : {});
        const f = fightOf([u], [dummy(60, { hp: 1e9 })], seed);
        f.advance(60_000);
        n += u.meter.dealt;
      }
      return n;
    };
    expect(dealt(true)).toBeGreaterThan(dealt(false));
  });

  it('a bear takes less in the same fights', () => {
    const taken = (talents: boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const u = mate(C, 60, 'tank', 'Bear', null, undefined, talents ? { talentSet: build('tank') } : {});
        const foe = creatureUnit(CONTENT, plainCreature(60), 60, { id: 'foe', name: 'Plain' });
        const f = fightOf([u], [foe], seed);
        f.advance(30_000);
        n += u.meter.taken;
      }
      return n;
    };
    expect(taken(true)).toBeLessThan(taken(false));
  });

  it('a healer heals more with one cast, and casts it faster', () => {
    const ht = highestKnown(CONTENT, C, 'Healing Touch', null, 60)!;
    const heal = (talents: boolean): number => {
      const u = druid('heal', talents ? named('heal') : null, 'none');
      const ally = mate('Guerrier', 60, 'tank', 'Ally');
      ally.hp = 1;
      const f = fightOf([u, ally], [dummy(60)], 3);
      u.base.spellCrit = 0;
      u.dirty = true;
      recompute(u);
      f.castNow(u, ht, ally);
      f.advance(f.now + 4000);
      return f.log.filter((r) => r.by === u.id && r.spell === ht.id && r.kind === 'heal').reduce((n, r) => n + (r.amount ?? 0), 0);
    };
    expect(heal(false)).toBeGreaterThan(0);
    expect(heal(true)).toBeGreaterThan(heal(false));
    expect(castTime(druid('heal', named('heal'), 'none'), ht)).toBeLessThan(castTime(druid('heal', null, 'none'), ht));
  });
});

void creatureNamed;
