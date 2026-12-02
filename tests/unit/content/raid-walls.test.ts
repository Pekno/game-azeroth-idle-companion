import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { loose } from './shared.ts';

/*
 * What the importer reads for the raid walls' fixes (issue #14, #111; `docs/design/decisions/combat.md`), in the regenerated world: the cones' angles, the
 * forms' passives, the power drains and burns, the creatures' disarms and summons, the threat scripts, Thundercrash, Inferno's ticks, the charms left
 * out, the enrage dispel and Tranquilizing Shot, the start mana, the bosses' fields. The importer's side is in raid-walls-import.test.ts.
 */

const spell = (id: number) => CONTENT.spells[id];
const creature = (entry: number) => CONTENT.creatures[`npc:${entry}`];
const boss = (name: string) => {
  const all = [...CONTENT.dungeons, ...CONTENT.raids].flatMap((d) => d.bosses);
  const b = all.find((x) => x.name === name);
  if (!b) throw new Error(`no boss named ${name}`);
  return b;
};
const castOf = (entry: number, id: number) => creature(entry).casts?.find((c) => c.spell === id);

describe('the cones’ angles (spell_cone)', () => {
  const angles = (id: number) => spell(id).effects.map((e) => ('area' in e ? e.area?.angle : undefined));

  it('Tail Sweep and Tail Lash reach behind the caster (-82°), Cone of Cold 90°, a cone with no row keeps none', () => {
    expect(angles(15847)).toContain(-82);
    expect(angles(23364)).toContain(-82);
    expect(angles(120)).toContain(90);
    expect(angles(26102).every((a) => a === undefined)).toBe(true);
  });

  it('every cone of the world is a listed one with an angle but two (Lava Breath, Sand Blast: the 60° default)', () => {
    const bare: string[] = [];
    for (const s of Object.values(CONTENT.spells)) for (const e of s.effects) if ('area' in e && e.area?.at === 'cone' && e.area.angle === undefined) bare.push(`${s.id} ${s.name}`);
    expect(bare.sort()).toEqual(['19272 Lava Breath', '26102 Sand Blast']);
  });
});

describe('the forms’ passive spells', () => {
  const formOf = (id: number) => spell(id).effects.find((e) => e.kind === 'shapeshift') as { form: string; passives?: number[] };

  it('each form of the world names its passives, and each is a spell of the world', () => {
    expect(formOf(5487).passives).toEqual([1178, 21178]);
    expect(formOf(9634).passives).toEqual([9635, 21178]);
    expect(formOf(768).passives).toEqual([3025]);
    expect(formOf(5759).passives).toEqual([3025]);
    expect(formOf(783).passives).toEqual([5419]);
    expect(formOf(2457).passives).toEqual([21156]);
    expect(formOf(71).passives).toEqual([7376]);
    expect(formOf(2458).passives).toEqual([7381]);
    for (const s of Object.values(CONTENT.spells)) {
      const f = s.effects.find((e) => e.kind === 'shapeshift') as { form: string; passives?: number[] } | undefined;
      if (!f) continue;
      expect(f.passives !== undefined, `${s.id} ${s.name}`).toBe(!['stealth', 'prowl'].includes(f.form));
      for (const p of f.passives ?? []) expect(spell(p), `${s.name}: ${p}`).toBeDefined();
    }
  });

  it('Dire Bear Form’s passive: +360 % item armor, +600 life (+32 a level), +120 attack power (+3 a level); the bear’s threat +30 %', () => {
    expect(spell(9635).effects).toEqual([
      { kind: 'aura', aura: 'armorBasePct', target: 'self', min: 360, max: 360, perLevel: 0, pct: true, misc: 1 },
      { kind: 'aura', aura: 'hp', target: 'self', min: 600, max: 600, perLevel: 32 },
      { kind: 'aura', aura: 'ap', target: 'self', min: 120, max: 120, perLevel: 3 },
    ]);
    expect(spell(21178).effects).toMatchObject([{ kind: 'aura', aura: 'threatPct', min: 30, pct: true }]);
    expect(spell(3025).effects).toMatchObject([{ aura: 'ap', min: 40, perLevel: 2 }, { aura: 'threatPct', min: -29 }]);
  });
});

describe('the power drains and burns', () => {
  it('the Obsidian Nullifier starts empty, nobody else does', () => {
    expect(Object.values(CONTENT.creatures).filter((c) => c.startMana !== undefined).map((c) => [c.id, c.startMana]).sort()).toEqual([['npc:15262', 0], ['npc:15312', 0]]); // the Obsidian Eradicator (a real patrol of the Temple of Ahn'Qiraj since the re-import of 2026-12-02) starts empty too, as its Nullifier kin
  });

  it('the scripted drains are the drain of their spell on the script’s area: 500 mana (250 for the Destroyer’s), twice that to the caster', () => {
    expect(spell(26559).effects).toEqual([{ kind: 'powerDrain', power: 'mana', min: 500, max: 500, perLevel: 0, gain: 2, target: 'enemies', area: { r: 100, at: 'caster' } }]);
    expect(spell(26559).maxTargets).toBe(12);
    expect(spell(25676).effects).toMatchObject([{ kind: 'powerDrain', min: 500, gain: 2 }]);
    expect(spell(25676).maxTargets).toBe(6);
  });

  it('the casts that were dropped for them are back: the Eradicator’s and Nullifier’s Drain Mana, Moam’s, Heigan’s Mana Burn, Razuvious’s Shout', () => {
    // (The Obsidian Eradicator is no add of Skeram's: its only tie to him is a link that keeps trash from respawning, no aggro link. It left the world with the authored routes (issue #231) and is back since the real patrols (issue #37, re-import of 2026-12-02): three of them walk the Temple of Ahn'Qiraj, and no pack nor boss has it.)
    expect(CONTENT.creatures['npc:15262']).toBeDefined();
    const tempQ = CONTENT.raids.find((r) => r.id === 'raid:531')!;
    expect(tempQ.packs.flatMap((p) => p.mobs).some((m) => m.id === 'npc:15262')).toBe(false);
    expect(tempQ.bosses.some((b) => (b.adds ?? []).some((m) => m.id === 'npc:15262'))).toBe(false);
    expect((tempQ.patrols ?? []).filter((p) => p.mobs.some((m) => m.id === 'npc:15262'))).toHaveLength(3);
    expect(castOf(15262, 26559)).toBeDefined();
    expect(castOf(15312, 26559)).toBeDefined();
    expect(castOf(15340, 25676)).toMatchObject({ initial: [6000, 6000], repeat: [6000, 6000], target: 'self' });
    expect(castOf(15936, 29310)).toMatchObject({ initial: [5000, 5000], repeat: [10000, 10000] });
    expect(castOf(16061, 29107)).toMatchObject({ initial: [25000, 25000], repeat: [25000, 25000] });
    expect(spell(29310).effects).toEqual([{ kind: 'powerBurn', power: 'mana', min: 2313, max: 2687, perLevel: 0, gain: 1, target: 'enemies', area: { r: 25, at: 'caster' } }]);
    expect(spell(29107).effects).toMatchObject([{ kind: 'powerBurn', min: 4050, max: 4950, gain: 2 }]);
  });

  it('every burn and drain is of the mana but Wilt’s three (mana, rage, energy) and System Shock’s two (mana, rage), and Dark Pact stays the pet’s tap', () => {
    for (const s of Object.values(CONTENT.spells)) for (const e of s.effects) if ((e.kind === 'powerDrain' || e.kind === 'powerBurn') && s.id !== 23772 && s.id !== 23774) expect(e.power, `${s.id} ${s.name}`).toBe('mana');
    expect(spell(23772).effects.map((e) => e.kind === 'powerBurn' && e.power)).toEqual(['mana', 'rage', 'energy']);
    // System Shock (23774, Emissary Roman'khan's, in the world since the re-import of 2026-12-02): a leeching nature hit that drains the victim's mana and 10 rage.
    expect(spell(23774).effects.map((e) => e.kind === 'powerDrain' && e.power)).toEqual([false, 'mana', 'rage']);
    expect(spell(18220).effects[0].kind).toBe('petTap');
  });
});

describe('the creatures’ disarms, summons and charms (issue #111)', () => {
  it('Dropped Weapon (6608, 23365) is the disarm aura on the victim, and the Lashes that trigger them resolve', () => {
    for (const id of [6608, 23365]) expect(spell(id).effects).toEqual([{ kind: 'aura', aura: 'disarm', target: 'enemy', min: 0, max: 0, perLevel: 0, mech: 3 }]);
    expect(spell(6607).effects).toContainEqual({ kind: 'trigger', spell: 6608 });
    expect(spell(23364).effects).toContainEqual({ kind: 'trigger', spell: 23365 });
  });

  it('the Frost Spectres, the Theradrim Shardling and Ouro’s Mound are adds of the world, with Ouro’s Berserk triggering the mound', () => {
    expect(spell(12670).effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:8585', n: 1 }]);
    expect(spell(12671).effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:8585', n: 1 }]);
    expect(spell(21809).effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:11783', n: 1 }]);
    expect(spell(26617).effects).toEqual([{ kind: 'summon', what: 'add', creature: 'npc:15712', n: 1 }]);
    for (const e of [8585, 11783, 15712]) expect(creature(e), String(e)).toBeDefined();
    expect(spell(26615).effects).toContainEqual(expect.objectContaining({ aura: 'periodicTrigger', spell: 26617 }));
    expect(spell(12642).effects).toEqual([{ kind: 'trigger', spell: 12670 }, { kind: 'trigger', spell: 12671 }]);
    expect(castOf(11783, 21809) ?? creature(11783).casts).toBeDefined();
  });

  it('no other creature’s summon is an add: only these twenty-three spells are (Summon Yauj Brood since #158, the bug trio’s script; Nefarian’s seven since his phases: the five tunnels’ Spawn Drakonid, Spawn Chromatic Drakonid and Raise Undead Drakonid; Summon Glob of Viscidus since Viscidus’s script; Summon Spore since Loatheb’s; Kel’Thuzad’s three Summon Types, Gothik’s Trainee, Knight and Mounted Knight and the dead side’s three Spectral summons since their scripts)', () => {
    const adds = Object.values(CONTENT.spells).filter((s) => s.effects.some((e) => e.kind === 'summon' && e.what === 'add')).map((s) => s.id);
    expect(adds.sort((a, b) => a - b)).toEqual([12670, 12671, 21809, 22654, 22655, 22656, 22657, 22658, 22680, 23361, 25789, 25865, 26617, 27884, 27921, 27932, 27939, 28008, 28010, 28421, 28422, 28423, 29234]);
  });

  it('a charm the game does not play drops its spell whole: True Fulfillment, Cause Insanity, Possess, Dominate Mind, Will of Hakkar… are not in the world', () => {
    for (const id of [785, 3442, 7645, 7967, 12888, 15859, 17244, 19469, 24178, 24327, 26079]) expect(spell(id), String(id)).toBeUndefined();
    for (const c of Object.values(CONTENT.creatures)) for (const k of c.casts ?? []) expect(spell(k.spell), `${c.id} ${k.spell}`).toBeDefined();
  });
});

describe('the threat scripts, Thundercrash and Inferno', () => {
  it('Hate to Zero, Net Guard and Wrath of Ragnaros change the caster’s threat on each target', () => {
    expect(spell(9204).effects).toEqual([{ kind: 'threatPct', pct: -100 }]);
    expect(spell(11920).effects).toEqual([{ kind: 'threatPct', pct: -50 }]);
    expect(spell(20566).effects.at(-1)).toEqual({ kind: 'threatPct', pct: -100 });
  });

  it('Thundercrash takes half of the target’s life, at least 200, and doubles the caster’s threat on it', () => {
    expect(spell(25599).effects).toMatchObject([{ kind: 'damage', lifePct: 50, floor: 200, aoe: true }, { kind: 'threatPct', pct: 100 }]);
  });

  it('Inferno ticks 500, 500, 1,000, 1,000, 2,000, 2,000, 3,000 and 5,000 on its triggered spell, whose radius is kept', () => {
    expect(spell(19695).effects[0]).toMatchObject({ aura: 'periodicTrigger', spell: 19698, periodMs: 1000, ticks: [500, 500, 1000, 1000, 2000, 2000, 3000, 5000] });
    expect(spell(19695).durationMs).toBe(8000);
    expect(spell(19698).effects[0]).toMatchObject({ kind: 'damage', area: { r: 20, at: 'caster' } });
  });
});

describe('the enrage dispel and Tranquilizing Shot', () => {
  it('the bosses’ Frenzies carry the enrage dispel type', () => {
    for (const id of [19451, 23128, 23342, 26051, 28371]) expect(spell(id).dispel, `${id} ${spell(id).name}`).toBe('enrage');
  });

  it('the hunter has Tranquilizing Shot at 60 for no gold: one enrage off an enemy', () => {
    const line = CONTENT.classSpells.Chasseur.lines.find((l) => l.line === 'Tranquilizing Shot')!;
    expect(line.ranks).toEqual([{ id: 19801, rank: 1, level: 60, price: 0 }]);
    expect(spell(19801).effects).toEqual([{ kind: 'dispel', target: 'enemy', n: 1, type: 'enrage' }]);
    expect(spell(19801).icon).toBe('spell_nature_drowsy');
  });
});

describe('the bosses’ lists and fields (the scripts’ own)', () => {
  it('Ragnaros’s Magma Blast needs nobody in his melee reach, Ouro’s Boulder his berserk and nobody in reach, Buru’s Creeping Plague his second phase', () => {
    expect(castOf(11502, 20565)).toMatchObject({ outOfReach: true, target: 'random' });
    expect(castOf(15517, 26616)).toMatchObject({ outOfReach: true, hp: [0, 20] });
    expect(castOf(15370, 20512)).toMatchObject({ hp: [0, 20], repeat: [6000, 6000] });
  });

  it('Patchwerk’s Hateful Strike is on the most life of the first four of his threat list', () => {
    expect(castOf(16028, 28308)).toMatchObject({ target: 'hateful', top: 4 });
  });

  it('Vaelastrasz is pulled at 30 % life, Gothik away for 4 min 34 s, Kel’Thuzad for 5 min 25 s, and no other boss has one', () => {
    expect(boss('Vaelastrasz the Corrupt').startHp).toBe(30);
    expect(boss('Gothik the Harvester').awayMs).toBe(274000);
    expect(boss('Kel\'Thuzad').awayMs).toBe(325000);
    const withField = [...CONTENT.dungeons, ...CONTENT.raids].flatMap((d) => d.bosses).filter((b) => b.startHp !== undefined || b.awayMs !== undefined).map((b) => b.name);
    expect(withField.sort()).toEqual(['Gothik the Harvester', 'Kel\'Thuzad', 'Vaelastrasz the Corrupt']);
  });

  it('the casts of Baroness Anastari’s Possess and the Prophet Skeram’s True Fulfillment are gone with their charm', () => {
    expect(castOf(10436, 17244)).toBeUndefined();
    expect(castOf(15263, 785)).toBeUndefined();
  });
});

describe('the validation of the new fields', () => {
  const errors = (edit: (p: ReturnType<typeof loose>) => void): string => {
    const p = loose();
    edit(p);
    return validateContent(p).join('\n');
  };

  it('the regenerated world validates', () => {
    expect(validateContent(loose())).toEqual([]);
  });

  it('refuses a boss start life outside 1 to 100 and a time away that is not above 0', () => {
    const vael = (p: ReturnType<typeof loose>) => p.raids.find((d: { bosses: Array<{ name: string }> }) => d.bosses.some((b) => b.name === 'Vaelastrasz the Corrupt')).bosses.find((b: { name: string }) => b.name === 'Vaelastrasz the Corrupt');
    expect(errors((p) => (vael(p).startHp = 0))).toMatch(/startHp: expected a whole percent from 1 to 100/);
    expect(errors((p) => (vael(p).startHp = 101))).toMatch(/startHp/);
    expect(errors((p) => (vael(p).awayMs = 0))).toMatch(/awayMs: expected a whole number of ms above 0/);
  });

  it('refuses a form’s passive that is no spell of the world, a trigger of a spell that is not, and a summon of an unknown creature', () => {
    expect(errors((p) => (p.spells[5487].effects[0].passives = [1178, 99999999]))).toMatch(/spells\.5487\.effects\[0\]\.passives/);
    expect(errors((p) => (p.spells[5487].effects[0].passives = []))).toMatch(/spells\.5487\.effects\[0\]\.passives/);
    expect(errors((p) => (p.spells[6607].effects[1].spell = 99999999))).toMatch(/spells\.6607\.effects\[1\]\.spell: unknown spell/);
    expect(errors((p) => (p.spells[12670].effects[0].creature = 'npc:99999999'))).toMatch(/spells\.12670\.effects\[0\]\.creature/);
    expect(errors((p) => (p.spells[12670].effects[0].n = 0))).toMatch(/spells\.12670\.effects\[0\]\.n/);
  });

  it('refuses a cone’s angle that is no angle or sits on another area, Inferno’s ticks off by one, and a life share over 100', () => {
    expect(errors((p) => (p.spells[23364].effects[0].area.angle = 400))).toMatch(/area\.angle/);
    expect(errors((p) => (p.spells[26559].effects[0].area.angle = 30))).toMatch(/area\.angle/);
    expect(errors((p) => p.spells[19695].effects[0].ticks.pop())).toMatch(/spells\.19695\.effects\[0\]\.ticks: expected one value per tick \(8\)/);
    expect(errors((p) => (p.spells[25599].effects[0].lifePct = 150))).toMatch(/lifePct/);
  });

  it('refuses a creature’s negative start mana, a top on a cast that is not hateful and an outOfReach that is not true', () => {
    expect(errors((p) => (p.creatures['npc:15312'].startMana = -1))).toMatch(/creatures\.npc:15312\.startMana/);
    expect(errors((p) => (p.creatures['npc:11502'].casts[0].top = 3))).toMatch(/top: expected a whole count of 1 or more, on a hateful cast/);
    expect(errors((p) => (p.creatures['npc:11502'].casts[1].outOfReach = false))).toMatch(/outOfReach/);
  });
});
