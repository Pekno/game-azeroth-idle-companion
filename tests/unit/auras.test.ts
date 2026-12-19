import { describe, expect, it } from 'vitest';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { frameMates, heroAuras, mateAuras, targetAuras } from '../../src/sim/auras.ts';
import { meMate } from '../../src/sim/members.ts';
import { createRun } from '../../src/sim/run.ts';
import type { ClassId, Mate } from '../../src/sim/types.ts';

/* The auras helper the buff frame reads: the hero's standing set out of a fight, the live auras in one, the target's. */

function fighter(cls: ClassId, level: number, over: object = {}, seed = 31): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

const lines = (g: Game): string[] => heroAuras(g).map((a) => a.spell.line ?? a.spell.name);

describe('the hero’s auras', () => {
  it('out of a fight, a warlock’s standing set is his posture and his Imp’s Blood Pact, with no timer and no debuff', () => {
    const g = fighter('Démoniste', 20, { posture: 'Summon Imp' });
    expect(g.zone.phase).not.toBe('fight');
    const auras = heroAuras(g);
    expect(lines(g)).toEqual(expect.arrayContaining(['Demon Skin', 'Blood Pact']));
    for (const a of auras) {
      expect(a.left).toBeNull();
      expect(a.debuff).toBe(false);
    }
    // Kept until what it depends on changes.
    expect(heroAuras(g)).toBe(auras);
  });

  it('a partner priest’s Fortitude joins the set', () => {
    const g = fighter('Démoniste', 20, { posture: 'Summon Imp' });
    expect(lines(g)).not.toContain('Power Word: Fortitude');
    g.group.push({ name: 'Soigne', cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', traits: [], known: [], hp: 100, mana: 100, temp: true, level: 20, questsLeft: 9 });
    expect(lines(g)).toContain('Power Word: Fortitude');
  });

  it('in a fight they are the unit’s own, with their time left, and a monster’s dot on the hero is a debuff with its dispel', () => {
    const g = fighter('Démoniste', 20);
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const live = heroAuras(g);
    expect(live.length).toBeGreaterThan(0);
    const poison = CONTENT.spells[744];
    expect(poison.dispel).toBe('poison');
    const hero = f.combat.units.get('hero')!;
    const foe = f.combat.units.get(f.foeIds[0])!;
    for (let k = 0; k < 30 && !hero.auras.some((a) => a.spell === poison); k++) f.combat.castNow(foe, poison, hero);
    const a = heroAuras(g).find((x) => x.spell === poison);
    expect(a).toBeDefined();
    expect(a!.debuff).toBe(true);
    expect(a!.left).toBeGreaterThan(0);
    expect(a!.left).toBeLessThanOrEqual(poison.durationMs);
    expect(a!.by).toBe(foe.name);
    expect(a!.spell.dispel).toBe('poison');
    expect(live.some((x) => x.debuff)).toBe(false);
  });
});

describe('the target’s auras', () => {
  it('hold the hero’s Corruption as a debuff with at most its duration left, and nothing out of a fight', () => {
    const g = fighter('Démoniste', 12);
    expect(targetAuras(g)).toEqual([]);
    until(g, () => g.zone.phase === 'fight');
    until(g, () => g.zone.phase !== 'fight' || targetAuras(g).some((a) => a.spell.line === 'Corruption'), 60_000);
    const c = targetAuras(g).find((a) => a.spell.line === 'Corruption');
    expect(c).toBeDefined();
    expect(c!.debuff).toBe(true);
    expect(c!.left).toBeGreaterThan(0);
    expect(c!.left).toBeLessThanOrEqual(12_000);
    expect(c!.by).toBe('Toi');
  });
});

describe('a partner’s auras', () => {
  const priest = (): Mate => ({ name: 'Soigne', cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', traits: [], known: [], hp: 100, mana: 100, temp: true, level: 20, questsLeft: 9 });
  const inGroup = (): { g: Game; m: Mate } => {
    const g = fighter('Démoniste', 20, { posture: 'Summon Imp' });
    const m = priest();
    g.group.push(m);
    return { g, m };
  };
  const lineOf = (a: { spell: { line?: string | null; name: string } }): string => a.spell.line ?? a.spell.name;

  it('out of a fight, they carry the standing set, with no timer, kept until what it depends on changes', () => {
    const { g, m } = inGroup();
    const auras = mateAuras(g, m);
    expect(auras.map(lineOf)).toContain('Power Word: Fortitude');
    for (const a of auras) {
      expect(a.left).toBeNull();
      expect(a.debuff).toBe(false);
    }
    expect(mateAuras(g, m)).toBe(auras);
    // The hero's own row reads the same set.
    expect(heroAuras(g).map(lineOf)).toContain('Power Word: Fortitude');
  });

  it('someone down or gone carries nothing', () => {
    const { g, m } = inGroup();
    m.hp = 0;
    expect(mateAuras(g, m)).toEqual([]);
    m.hp = 100;
    expect(mateAuras(g, m).map(lineOf)).toContain('Power Word: Fortitude');
    m.gone = true;
    expect(mateAuras(g, m)).toEqual([]);
  });

  it('in a fight they are the partner’s own unit’s, a monster’s poison on them a debuff with its time left', () => {
    const { g, m } = inGroup();
    until(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const unit = [...f.units].find(([, x]) => x === m)![0];
    const u = f.combat.units.get(unit)!;
    const foe = f.combat.units.get(f.foeIds[0])!;
    const poison = CONTENT.spells[744];
    for (let k = 0; k < 30 && !u.auras.some((a) => a.spell === poison); k++) f.combat.castNow(foe, poison, u);
    const a = mateAuras(g, m).find((x) => x.spell === poison);
    expect(a?.debuff).toBe(true);
    expect(a?.left).toBeGreaterThan(0);
    expect(a?.by).toBe(foe.name);
    // The hero's row isn't theirs.
    expect(heroAuras(g).some((x) => x.spell === poison)).toBe(false);
  });

  it('in a dungeon they read the run’s members: the zone’s partners aren’t there, nor anyone yet to arrive or gone', () => {
    const { g, m } = inGroup();
    expect(frameMates(g)).toBe(g.group);
    const healer = { ...priest(), name: 'Lumina' };
    const late = { ...priest(), name: 'Retard', cls: 'Mage' as const, role: 'dps' as const };
    const r = (g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'dps'), healer, late], false));
    g.mode = 'dungeon';
    r.arrived = 2;
    expect(frameMates(g)).toBe(r.mates);
    expect(mateAuras(g, healer).map(lineOf)).toContain('Power Word: Fortitude');
    expect(heroAuras(g).map(lineOf)).toContain('Power Word: Fortitude');
    expect(heroAuras(g).map(lineOf)).not.toContain('Arcane Intellect');
    r.arrived = 3;
    expect(heroAuras(g).map(lineOf)).toContain('Arcane Intellect');
    late.gone = true;
    expect(mateAuras(g, late)).toEqual([]);
    expect(mateAuras(g, m)).toEqual([]);
    r.mode = 'dead';
    expect(mateAuras(g, healer)).toEqual([]);
  });
});
