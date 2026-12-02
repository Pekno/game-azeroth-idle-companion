import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { creatureDisplays, morphDisplays } from '../../../src/content/displays.ts';
import { linesFor } from '../../../src/ui/spellbook-model.ts';
import { knownSpells } from '../../../src/sim/player.ts';
import { type Loose, loose } from './shared.ts';

describe('the ranged creatures and the casts’ stance fields (validate.ts)', () => {
  /** A copy of the content whose first creature casts one real spell, and what `edit` makes of it. */
  const withCaster = (edit: (c: Loose, spell: number) => void): string => {
    const p = loose();
    const c = Object.values(p.creatures)[0] as Loose;
    const spell = Number(Object.keys(p.spells)[0]);
    c.casts = [{ spell, initial: [1000, 1000], repeat: [5000, 5000], weight: 1, target: 'victim' }];
    delete c.ranged;
    delete c.flee;
    edit(c, spell);
    return validateContent(p).filter((e) => e.startsWith(`creatures.${c.id}`)).join('\n');
  };

  it('accept a ranged creature whose main spell is one of its casts, and every new cast field', () => {
    expect(withCaster((c, s) => {
      c.casts[0] = { ...c.casts[0], mode: 'ranged', near: true, free: true, chance: [75, 25] };
      c.ranged = { main: [s], chase: 25, noMelee: true, meleeBelow: 30 };
      c.flee = 15;
    })).toBe('');
  });

  it('refuse a ranged creature with no casts, a main spell that is not in the world or not in the casts, and a chase of 0', () => {
    expect(withCaster((c, s) => { c.casts = null; c.ranged = { main: [s], chase: 20 }; })).toMatch(/ranged: a ranged creature needs casts/);
    expect(withCaster((c) => { c.ranged = { main: [999999999], chase: 20 }; })).toMatch(/ranged\.main\[0\]: expected a spell of the world/);
    expect(withCaster((c, s) => { c.ranged = { main: [Number(Object.keys(CONTENT.spells).find((k) => Number(k) !== s))], chase: 20 }; })).toMatch(/ranged\.main\[0\]: expected a spell that is an entry of casts/);
    expect(withCaster((c, s) => { c.ranged = { main: [s], chase: 0 }; })).toMatch(/ranged\.chase: expected a distance over 0/);
  });

  it('refuse a meleeBelow or a flee outside the integers 1 to 99', () => {
    for (const bad of [0, 100, 12.5, '30']) {
      expect(withCaster((c, s) => { c.ranged = { main: [s], chase: 20, meleeBelow: bad }; })).toMatch(/ranged\.meleeBelow: expected a life percent from 1 to 99/);
      expect(withCaster((c) => { c.flee = bad; })).toMatch(/\.flee: expected a life percent from 1 to 99/);
    }
  });

  it('refuse a chance outside 0 to 100 and a mode, near or free that is not a literal', () => {
    expect(withCaster((c) => { c.casts[0].chance = [101, 0]; })).toMatch(/casts\[0\]\.chance: expected \[ranged, melee\] percents/);
    expect(withCaster((c) => { c.casts[0].chance = [50, -1]; })).toMatch(/casts\[0\]\.chance/);
    expect(withCaster((c) => { c.casts[0].chance = [50]; })).toMatch(/casts\[0\]\.chance/);
    expect(withCaster((c) => { c.casts[0].mode = 'far'; })).toMatch(/casts\[0\]\.mode: expected ranged, melee or absent/);
    expect(withCaster((c) => { c.casts[0].near = false; })).toMatch(/casts\[0\]\.near: expected true or absent/);
    expect(withCaster((c) => { c.casts[0].free = 1; })).toMatch(/casts\[0\]\.free: expected true or absent/);
  });
});

describe('the class-dedicated data of the world (the one rebuild of phase 0)', () => {
  const rankOf = (cls: string, line: string, rank: number) => CONTENT.spells[CONTENT.classSpells[cls].lines.find((l) => l.line === line)!.ranks[rank - 1].id];

  it('gives Kidney Shot rank 1 its second per combo point, as rank 2', () => {
    expect(CONTENT.spells[408]).toMatchObject({ name: 'Kidney Shot', rank: 1, comboReq: true, durationMs: 0, durationPerCombo: 1000 });
    expect(CONTENT.spells[8643]).toMatchObject({ rank: 2, durationMs: 1000, durationPerCombo: 1000 });
    // The guard's removal changed no other combo spell: only the finishers that have a per-point part and no flat one.
    for (const s of Object.values(CONTENT.spells)) if (s.comboReq && s.durationPerCombo && s.durationMs === 0) expect(s.id, s.name).toBe(408);
  });

  it('reads Overpower and Revenge as reactives, not finishers; a creature’s Overpower is left as it was', () => {
    for (const r of [1, 2, 3, 4]) expect(rankOf('Guerrier', 'Overpower', r), `Overpower ${r}`).toMatchObject({ reactive: 'dodged', family: 4 });
    for (const r of [1, 2, 3, 4]) expect(rankOf('Guerrier', 'Overpower', r).comboReq).toBeUndefined();
    for (const r of [1, 2, 3, 4, 5]) expect(rankOf('Guerrier', 'Revenge', r).reactive, `Revenge ${r}`).toBe('defended');
    expect([CONTENT.spells[14895].comboReq, CONTENT.spells[14895].reactive]).toEqual([true, undefined]);
  });

  it('reads Polymorph: its four ranks, the sheep it makes, what breaks it and whom it takes; Feign Death drops threat; Innervate lands on an ally', () => {
    for (const r of [1, 2, 3, 4]) {
      expect(rankOf('Mage', 'Polymorph', r), `Polymorph ${r}`).toMatchObject({ morph: 'npc:16372', breaksOnDamage: true, creatureTypes: [1, 7, 8] });
      expect(rankOf('Mage', 'Polymorph', r).effects).toEqual([{ kind: 'aura', aura: 'stun', target: 'enemy', min: 0, max: 0, perLevel: 0, mech: 17 }]);
    }
    expect(CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Polymorph')!.ranks.map((r) => r.level)).toEqual([8, 20, 40, 60]);
    expect(rankOf('Chasseur', 'Feign Death', 1).effects).toEqual([{ kind: 'dropThreat' }]);
    const inn = rankOf('Druide', 'Innervate', 1);
    expect(inn).toMatchObject({ durationMs: 20000, cooldownMs: 360000 });
    expect(inn.effects).toEqual([
      { kind: 'aura', aura: 'castRegen', target: 'ally', min: 100, max: 100, perLevel: 0, pct: true },
      { kind: 'aura', aura: 'manaRegenPct', target: 'ally', min: 400, max: 400, perLevel: 0, pct: true },
    ]);
  });

  it('gives each Instant Poison rank its own enchantment’s proc spell at 20 %, rank 1 learned at level 20 for nothing', () => {
    const line = CONTENT.classSpells.Voleur.lines.find((l) => l.line === 'Instant Poison')!;
    expect(line.ranks.map((r) => [r.id, r.level, r.price > 0])).toEqual([[8681, 20, false], [8687, 28, true], [8691, 36, true], [11341, 44, true], [11342, 52, true], [11343, 60, true]]);
    const procs = line.ranks.map((r) => (CONTENT.spells[r.id].effects[0] as { proc: { spell: number; chance: number } }).proc);
    expect(procs).toEqual([8680, 8685, 8689, 11335, 11336, 11337].map((spell) => ({ spell, chance: 20 })));
    // The proc spells are in the world, nature damage rising with the rank.
    const damage = procs.map((p) => (CONTENT.spells[p.spell].effects[0] as { school: string; min: number }));
    expect(damage.every((d) => d.school === 'nature')).toBe(true);
    expect(damage.map((d) => d.min)).toEqual([...damage.map((d) => d.min)].sort((a, b) => a - b));
  });

  it('brings every transform’s creature into the world, with its type and mechanic immunities, and its look into the displays', () => {
    const morphs = Object.values(CONTENT.spells).filter((s) => s.morph);
    expect(new Set(morphs.map((s) => s.morph)).size).toBe(6); // 5 between the authored instance routes (issue #231: the Squirrel (npc:1412, display 134) left the world, so Greater Polymorph (22274) carried no morph) and the re-import of 2026-12-02 (the Squirrel is back with the quests' summoned creatures and the patrols' casts)
    for (const s of morphs) expect(CONTENT.creatures[s.morph!], `${s.id} ${s.name}`).toBeTruthy();
    expect(CONTENT.creatures['npc:16372']).toMatchObject({ name: 'Polymorphed Sheep', display: 856, ctype: 8 });
    expect(morphDisplays(CONTENT)).toEqual([134, 304, 856, 1206, 6297]); // 134: the Squirrel
    for (const d of morphDisplays(CONTENT)) expect(creatureDisplays(CONTENT)).toContain(d);
    // Every creature has its CreatureType; the mechanic mask is there where the dump gives one.
    expect(Object.values(CONTENT.creatures).filter((c) => c.ctype).length).toBeGreaterThan(3000);
    expect(Object.values(CONTENT.creatures).filter((c) => c.mechImmune).length).toBeGreaterThan(500);
    // Every proc spell resolves.
    for (const s of Object.values(CONTENT.spells)) for (const e of s.effects) if (e.kind === 'weaponEnchant' && e.proc?.spell) expect(CONTENT.spells[e.proc.spell], `${s.name} proc`).toBeTruthy();
  });

  it('refuses a transform into a creature the world lacks, a proc spell it lacks and malformed new fields', () => {
    const run = (edit: (p: Loose) => void): string => {
      const p = loose();
      edit(p);
      return validateContent(p as never).join(' | ');
    };
    expect(run((p) => { p.spells[118].morph = 'npc:1'; })).toMatch(/spells\.118\.morph: unknown creature "npc:1"/);
    expect(run((p) => { p.spells[8681].effects[0].proc.spell = 424242; })).toMatch(/proc\.spell: unknown spell "424242"/);
    expect(run((p) => { p.spells[8681].effects[0].proc.chance = 0; })).toMatch(/proc\.chance/);
    expect(run((p) => { p.spells[118].breaksOnDamage = false; })).toMatch(/breaksOnDamage: expected true or absent/);
    expect(run((p) => { p.spells[118].creatureTypes = []; })).toMatch(/creatureTypes/);
    expect(run((p) => { p.spells[7384].reactive = 'parried'; })).toMatch(/reactive: expected dodged, defended or absent/);
    expect(run((p) => { p.creatures['npc:16372'].ctype = 0; })).toMatch(/ctype/);
    expect(run((p) => { p.creatures['npc:16372'].mechImmune = -1; })).toMatch(/mechImmune/);
  });

  it('plays the new lines: the trainer sells them and a granted save knows them', () => {
    for (const [cls, name] of [['Guerrier', 'Overpower'], ['Guerrier', 'Revenge'], ['Chasseur', 'Feign Death'], ['Druide', 'Innervate'], ['Voleur', 'Instant Poison'], ['Mage', 'Polymorph']] as const) {
      expect(linesFor(CONTENT, cls).map((l) => l.line), name).toContain(name);
      const ids = new Set(CONTENT.classSpells[cls].lines.find((l) => l.line === name)!.ranks.map((r) => r.id));
      expect(knownSpells(CONTENT, cls, 60, null).spells.some((id) => ids.has(id)), `${cls} ${name} granted`).toBe(true);
    }
  });
});
