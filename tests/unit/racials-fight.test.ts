import { describe, expect, it } from 'vitest';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import type { RacialDef, SpellDef } from '../../src/content/types.ts';
import { pullRecords, newCombatState } from '../../src/sim/combat-log.ts';
import { conditionOf } from '../../src/sim/combat/rotation.ts';
import { reactMs } from '../../src/sim/combat/lock.ts';
import { racialRotation } from '../../src/sim/combat/racials.ts';
import { newFight, type Unit } from '../../src/sim/combat/index.ts';
import { Rng } from '../../src/sim/rng.ts';
import { generateGear, personUnit } from '../../src/sim/mate-gear.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { Game } from '../../src/sim/game.ts';
import { dummy, fightOf, mate, rankOf } from './helpers/combat.ts';
import { WORLD, trainedSave } from './helpers/content.ts';

/* The active racials in a fight (rotation.ts conditions, fight.ts reactions): Blood Fury's burst, Will of the Forsaken's and Escape Artist's break free, War Stomp's kick, on fixture spells of a fixture world.racials. */

const world = WORLD as { spells: Record<number, SpellDef> };
const { purgesImmune: _purges, ...base } = rankOf('Guerrier', 'Berserker Rage');
const fixture = (id: number, name: string, over: Partial<SpellDef>): SpellDef => ({ ...structuredClone(base), id, name, line: name, rank: 1, racial: true, stances: 0, gcdMs: 0, cooldownMs: 120_000, ...over } as SpellDef);
const FURY = fixture(9_100_001, 'Blood Fury', { durationMs: 15_000, effects: [{ kind: 'aura', aura: 'ap', target: 'self', min: 100, max: 100, perLevel: 0 }] });
const WILL = fixture(9_100_002, 'Will of the Forsaken', { durationMs: 5_000, purgesImmune: true, effects: [{ kind: 'aura', aura: 'immuneMechanic', target: 'self', min: 0, max: 0, perLevel: 0, misc: 5 }] });
const ESCAPE = fixture(9_100_003, 'Escape Artist', { effects: [{ kind: 'dispel', target: 'self', n: 2, mechanic: 'root' }, { kind: 'dispel', target: 'self', n: 2, mechanic: 'snare' }] });
const STOMP = fixture(9_100_004, 'War Stomp', { cooldownMs: 120_000, range: 8, effects: [{ kind: 'aura', aura: 'stun', target: 'enemy', min: 0, max: 0, perLevel: 0, mech: 12 }], durationMs: 2000, mech: 12 });
const FEAR = Object.values(world.spells).find((s) => s.effects.some((e) => e.kind === 'aura' && e.aura === 'fear' && e.target === 'enemy') && s.durationMs >= 6000 && !s.breaksOnDamage)!;
const ROOT = Object.values(world.spells).find((s) => s.effects.some((e) => e.kind === 'aura' && e.aura === 'root' && e.target === 'enemy') && s.durationMs >= 6000 && !s.breaksOnDamage)!;
const CASTER = Object.values(world.spells).find((s) => s.castMs >= 2000 && s.effects.some((e) => e.kind === 'damage'))!;
const spells = { ...world.spells, [FURY.id]: FURY, [WILL.id]: WILL, [ESCAPE.id]: ESCAPE, [STOMP.id]: STOMP };
const content = buildContent(BASE, { ...(WORLD as object), spells }) as Content;

const racials: Record<string, RacialDef[]> = {
  orc: [{ id: 1, name: 'Blood Fury', icon: 'x', kind: 'active', spells: [FURY.id] }],
};
const withRacials = buildContent(BASE, { ...(WORLD as object), spells, racials }) as Content;

const give = (u: Unit, s: SpellDef): void => { u.rotation.push({ line: s.line, spell: s, cond: conditionOf(s) }); };
const foeOf = (level: number, boss: boolean): Unit => {
  const d = dummy(level + (boss ? 3 : 0), { id: 'foe' });
  d.rank = boss ? 'elite' : 'normal';
  if (boss) d.boss = true;
  return d;
};
const casts = (f: { log: Array<{ kind: string; spell: number; by: string; t: number }> }, s: SpellDef, by?: string) => f.log.filter((r) => r.kind === 'cast' && r.spell === s.id && (!by || r.by === by));
const lay = (f: unknown, by: Unit, t: Unit, spell: SpellDef, kind: string): void => {
  const idx = spell.effects.findIndex((e) => e.kind === 'aura' && e.aura === kind);
  (f as { addAura(...a: unknown[]): void }).addAura(by, t, spell, idx, spell.effects[idx], 0);
};

const decide = (f: unknown, u: Unit): void => (f as { decide(u: Unit): void }).decide(u);

describe('the racials’ conditions', () => {
  it('conditionOf reads the config for a racial spell, by its name, and not for another', () => {
    expect(conditionOf(FURY)).toBe('burst');
    expect(conditionOf(WILL)).toBe('breakFree');
    expect(conditionOf(ESCAPE)).toBe('breakFree');
    expect(conditionOf(STOMP)).toBe('interrupt');
    expect(conditionOf({ ...FURY, racial: undefined })).not.toBe('burst');
  });
});

describe('Blood Fury (burst)', () => {
  it('an orc casts it against a boss and never against a zone pack', () => {
    const boss = newFight({ content, rng: new Rng(1), party: [(() => { const u = mate('Guerrier', 40, 'dps', 'Grom'); give(u, FURY); return u; })()], foes: [foeOf(40, true)], log: true, logMax: 1_000_000 });
    boss.advance(8_000);
    expect(casts(boss, FURY)).toHaveLength(1);
    const pack = fightOf([(() => { const u = mate('Guerrier', 40, 'dps', 'Grom'); give(u, FURY); return u; })()], [foeOf(40, false)], 1, true, content);
    pack.advance(8_000);
    expect(casts(pack, FURY)).toHaveLength(0);
  });

  it('fires against an elite at the hero’s own level (a level-60 boss for a level-60 hero)', () => {
    const u = mate('Guerrier', 40, 'dps', 'Grom');
    give(u, FURY);
    const foe = foeOf(40, false);
    foe.rank = 'elite';
    foe.boss = true;
    const f = newFight({ content, rng: new Rng(1), party: [u], foes: [foe], log: true, logMax: 1_000_000 });
    f.advance(8_000);
    expect(casts(f, FURY)).toHaveLength(1);
  });

  it('never fires against an elite that is not a boss (a pack’s or a zone’s), at the hero’s own level or above', () => {
    for (const gap of [0, 3]) {
      const u = mate('Guerrier', 40, 'dps', 'Grom');
      give(u, FURY);
      const foe = foeOf(40 + gap, false);
      foe.rank = 'elite';
      const f = fightOf([u], [foe], 1, true, content);
      f.advance(8_000);
      expect(casts(f, FURY)).toHaveLength(0);
    }
  });

  it('the hero and a mate (the same path, heroUnit) fire the same active', () => {
    const g = new Game({ seed: 5, content: withRacials, save: { ...trainedSave(withRacials, { name: 'Testeur', race: 'orc', cls: 'Guerrier', role: 'tank' }), level: 40 } });
    const hero = heroUnitOf(g);
    const who = { name: 'Seat', cls: 'Guerrier' as const, role: 'dps' as const, level: 40 };
    const seat = personUnit(withRacials, { ...who, race: 'orc', rotation: [] }, generateGear(withRacials, who, 0.5));
    for (const u of [hero, seat]) {
      const r = u.rotation.find((x) => x.line === 'Blood Fury')!;
      expect(r?.cond).toBe('burst');
    }
    expect(racialRotation(withRacials, 'orc', 'Guerrier', 40).map((r) => r.cond)).toEqual(['burst']);
  });
});

describe('Will of the Forsaken (break free)', () => {
  const run = (mastery: number): number => {
    const u = mate('Guerrier', 40, 'dps', 'Forsaken');
    u.mastery = mastery;
    give(u, WILL);
    const foe = mate('Guerrier', 40, 'dps', 'Enemy', null, undefined, { side: 'foe' });
    const f = fightOf([u], [foe], 1, true, content);
    lay(f, foe, u, FEAR, 'fear');
    expect(u.auras.some((a) => a.kind === 'fear')).toBe(true);
    // (Looked at before it is noticed, the racial is held.)
    decide(f, u);
    expect(casts(f, WILL, u.id)).toHaveLength(0);
    f.advance(6_000);
    const c = casts(f, WILL, u.id);
    expect(c).toHaveLength(1);
    expect(c[0].t).toBeGreaterThanOrEqual(reactMs(u) - 1);
    expect(c[0].t).toBeLessThan(reactMs(u) + 50);
    return c[0].t;
  };

  it('casts after its reaction time, a higher mastery reacts sooner', () => {
    const slow = run(20);
    const fast = run(90);
    expect(fast).toBeLessThan(slow);
  });
});

describe('Escape Artist (break free)', () => {
  it('a gnome breaks a root once it has noticed it', () => {
    const u = mate('Guerrier', 40, 'dps', 'Gnome');
    give(u, ESCAPE);
    const foe = mate('Guerrier', 40, 'dps', 'Enemy', null, undefined, { side: 'foe' });
    const f = fightOf([u], [foe], 1, true, content);
    lay(f, foe, u, ROOT, 'root');
    expect(u.auras.some((a) => a.kind === 'root')).toBe(true);
    decide(f, u);
    f.advance(reactMs(u) - 100);
    expect(u.auras.some((a) => a.kind === 'root')).toBe(true);
    expect(casts(f, ESCAPE)).toHaveLength(0);
    f.advance(reactMs(u) + 500);
    expect(casts(f, ESCAPE)).toHaveLength(1);
    expect(u.auras.some((a) => a.kind === 'root')).toBe(false);
  });
});

describe('War Stomp (interrupt)', () => {
  it('stops a foe’s cast', () => {
    const u = mate('Guerrier', 40, 'dps', 'Tauren');
    give(u, STOMP);
    const foe = mate('Mage', 40, 'dps', 'Caster', null, undefined, { side: 'foe' });
    foe.casting = { spell: CASTER, target: u.id, until: 8_000, start: 0, full: 8_000 };
    const f = fightOf([u], [foe], 1, true, content);
    f.advance(reactMs(u) + 600);
    expect(casts(f, STOMP, u.id).length).toBeGreaterThan(0);
    expect(foe.casting).toBeFalsy();
  });
});

describe('the chat line', () => {
  it('each racial cast writes one line, « <name> utilise <spell> »', () => {
    const u = mate('Guerrier', 40, 'dps', 'Grom');
    give(u, FURY);
    const f = newFight({ content, rng: new Rng(1), party: [u], foes: [foeOf(40, true)], log: true, logMax: 1_000_000 });
    f.advance(8_000);
    const lines: string[] = [];
    pullRecords(newCombatState(true), f, 0, (t) => lines.push(t));
    expect(lines).toEqual(['Grom utilise Blood Fury.']);
    pullRecords(newCombatState(true), f, 0, (t) => lines.push(t));
    expect(lines).toHaveLength(1);
  });
});
