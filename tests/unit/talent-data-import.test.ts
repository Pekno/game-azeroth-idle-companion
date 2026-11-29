import { describe, expect, it } from 'vitest';
import { DOLL_SLOTS, SLOTS } from '../../src/sim/types.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The talent data (issues #125, #132, #137, #122, #72): what the importer reads of the dump for the lines, items and effects the talents name,
 * in the real world. The combat phase plays them; these pin what the world carries.
 */

const spell = (id: number) => CONTENT.spells[id];
const line = (cls: string, name: string) => CONTENT.classSpells[cls].lines.find((l) => l.line === name)!;

describe('the new class lines', () => {
  it('are in the world with their ranks and Classic’s French names', () => {
    for (const [cls, en, fr, ranks] of [
      ['Voleur', 'Deadly Poison', 'Poison mortel', 5], ['Démoniste', 'Drain Soul', 'Drain d’âme', 4], ['Démoniste', 'Drain Mana', 'Drain de mana', 4], ['Démoniste', 'Create Healthstone', 'Création de pierre de soins', 5],
      ['Démoniste', 'Create Firestone', 'Création de pierre de feu', 4], ['Démoniste', 'Create Spellstone', 'Création de pierre de sort', 3], ['Guerrier', 'Hamstring', 'Brise-genou', 3], ['Mage', 'Mana Shield', 'Bouclier de mana', 6],
      ['Paladin', 'Blessing of Protection', 'Bénédiction de protection', 3], ['Prêtre', 'Mana Burn', 'Brûlure de mana', 5], ['Druide', 'Moonkin Form', 'Forme de sélénien', 1], ['Chaman', 'Frostbrand Weapon', 'Arme de givre', 5],
    ] as const) {
      const l = line(cls, en);
      expect(l.fr, en).toBe(fr);
      expect(l.ranks.length, en).toBe(ranks);
    }
    expect(line('Voleur', 'Deadly Poison').ranks.map((r) => r.id)).toEqual([2835, 2837, 11357, 11358, 25347]);
  });

  it('read the new auras and effects: mana leech, mana burn, reflect, healing taken, pacify, the base armor percent', () => {
    expect(spell(5138).effects[0]).toMatchObject({ kind: 'aura', aura: 'manaLeech', manaGain: 1, periodMs: 1000, target: 'enemy' });
    expect(spell(8129).effects[0]).toMatchObject({ kind: 'powerBurn', power: 'mana', gain: 0.5, min: 191, max: 203, target: 'enemy' });
    expect(spell(543).effects).toMatchObject([{ aura: 'absorb', misc: 4 }, { aura: 'reflect', misc: 4, min: 0 }]);
    expect(spell(6143).effects[1]).toMatchObject({ aura: 'reflect', misc: 16 });
    expect(spell(1008).effects).toMatchObject([{ aura: 'damageTakenFlat', min: 15 }, { aura: 'healingTakenFlat', min: 30 }]);
    expect(spell(604).effects[1]).toMatchObject({ aura: 'healingTakenFlat', min: -20 });
    expect(spell(1463).effects[0]).toMatchObject({ aura: 'absorb', manaPerPoint: 2, misc: 1 });
    expect(spell(1022).effects).toMatchObject([{ aura: 'immuneSchool', misc: 1, target: 'ally' }, { aura: 'pacify', target: 'ally' }]);
    expect(spell(24905).effects[0]).toMatchObject({ aura: 'armorBasePct', min: 360, misc: 1 });
    // A creature's mana leech, reflect and healing taken stay unplayed, as they were (its power drains and burns are played since the raid walls: `powerDrain`, `powerBurn`), but Magic Reflection (20619: Majordomo's script-target spell, aura 28),
    // and a rogue's poison's proc, a class spell's own (Wound Poison's healing taken, #11).
    const poisonProcs = new Set(Object.values(CONTENT.spells).flatMap((s) => (s.line ? s.effects.flatMap((e) => (e.kind === 'weaponEnchant' && e.proc?.spell ? [e.proc.spell] : [])) : [])));
    expect(poisonProcs.has(13218)).toBe(true);
    for (const s of Object.values(CONTENT.spells)) {
      if (s.line || s.id === 20619 || poisonProcs.has(s.id)) continue;
      for (const e of s.effects) expect(e.kind === 'aura' && (e.aura === 'manaLeech' || e.aura === 'reflect' || e.aura === 'healingTakenFlat'), `${s.id} ${s.name}`).toBe(false);
    }
  });

  it('say which spells the core casts first (Forbearance) and which form passive it casts (Moonkin Form)', () => {
    expect(spell(1022).precast).toEqual([25771]);
    expect(spell(25771).effects[0]).toMatchObject({ aura: 'immuneMechanic', misc: 25 });
    expect(spell(24858).effects[0]).toEqual({ kind: 'shapeshift', form: 'moonkin', passives: [24905] });
    expect(spell(24858).triggers).toEqual([24907]);
    expect(spell(24907)).toMatchObject({ stances: 1 << 30, effects: [{ aura: 'spellCrit', target: 'party', min: 3 }] });
    expect(spell(740).stancesNot).toBe(1 << 30);
    expect(spell(5176).unshifted).toBe(true);
  });
});

describe('the warlock’s stones', () => {
  it('are items of the world with the spell their use slot casts and the cooldown they carry', () => {
    const stones = Object.values(CONTENT.spells).flatMap((s) => s.effects.flatMap((e) => (e.kind === 'conjureItem' ? [e.item] : [])));
    expect(new Set(stones).size).toBe(12);
    expect(CONTENT.items['item:5512'].cast).toEqual({ spell: 6262, category: 1153, categoryMs: 120000 });
    expect(CONTENT.items['item:5510'].cast).toEqual({ spell: 5723, category: 30, categoryMs: 180000 });
    expect(CONTENT.items['item:13603'].cast).toEqual({ spell: 17730, categoryMs: 180000, cooldownMs: 180000 });
    expect(spell(6201).triggers).toEqual([6262]);
    expect(spell(6262).effects[0]).toMatchObject({ kind: 'heal', min: 100 });
  });

  it('hold the Firestone’s proc in the off hand (a holdable: the dump’s relic type of 13699 is the client’s 23) and the Spellstone’s dispel and absorb', () => {
    for (const id of ['item:1254', 'item:13699', 'item:13700', 'item:13701']) expect(CONTENT.items[id], id).toMatchObject({ slot: 'offhand', kind: 'offhand', heldProc: { perSec: 1.8 } });
    expect(CONTENT.items['item:13699'].heldProc!.spell).toBe(17933);
    expect(spell(17933)).toMatchObject({ family: 5, familyFlags: '2097152', effects: [{ kind: 'damage', school: 'fire' }] });
    expect(spell(128).effects).toMatchObject([{ kind: 'dispel', target: 'self', type: 'magic' }, { kind: 'aura', aura: 'absorb', min: 400, misc: 126 }]);
    // The talents meet them (no noSpell): Improved Firestone and Improved Spellstone are mods.
    const mod = (name: string) => Object.values(CONTENT.talents).find((t) => t.name === name)!;
    expect(mod('Improved Firestone').fx).toMatchObject([{ k: 'mod', op: 'allEffects', mask: '2097152', v: [15, 30] }]);
    expect(mod('Improved Spellstone').fx).toMatchObject([{ k: 'mod', op: 'allEffects', mask: '131072', v: [15, 30] }]);
    expect(mod('Improved Spellstone').none).toBeUndefined();
  });
});

describe('Frostbrand Weapon', () => {
  it('procs Frostbrand Attack at the rate CMaNGOS gives it: 9 procs per minute for the first rank, the weapon speed rule for the others', () => {
    const ranks = line('Chaman', 'Frostbrand Weapon').ranks;
    const procs = ranks.map((r) => (spell(r.id).effects[0] as { proc: { spell: number; ppm?: number; perSec?: number } }).proc);
    expect(procs[0]).toEqual({ spell: 8034, ppm: 9 });
    for (const p of procs.slice(1)) expect(p.perSec).toBe(1.8);
    expect(spell(8034).effects).toMatchObject([{ aura: 'slow' }, { kind: 'damage', school: 'frost' }]);
    expect(spell(ranks[0].id).effects[0]).toMatchObject({ reach: { fam: 11, mask: '16777216' } });
  });
});

describe('the items’ kinds and slots', () => {
  it('have a thrown kind, a shirt and a tabard slot beside the 17 scored ones', () => {
    expect(SLOTS).toHaveLength(17);
    expect(DOLL_SLOTS).toHaveLength(19);
    expect(Object.values(CONTENT.items).some((i) => i.kind === 'thrown' && i.slot === 'ranged')).toBe(true);
    expect(Object.values(CONTENT.items).some((i) => i.kind === 'dagger' && i.slot === 'ranged')).toBe(false);
    // A start outfit keeps its shirt in its own slot, a caster's robe or not (the client's table gives some pairs none).
    const outfits = Object.values(CONTENT.startOutfits).flatMap((byClass) => Object.values(byClass));
    expect(outfits.filter((ids) => ids.some((id) => CONTENT.items[id].slot === 'shirt')).length).toBeGreaterThan(outfits.length / 2);
    expect(CONTENT.startOutfits.humain.Mage.some((id) => CONTENT.items[id].slot === 'shirt')).toBe(true);
    expect(Object.values(CONTENT.items).some((i) => 'shirt' in i)).toBe(false);
  });

  it('leave the shaman out of the two-handed axes and maces (Two-Handed Axes and Maces gives them)', () => {
    for (const i of Object.values(CONTENT.items)) if (i.slot === 'weapon' && i.hand === 'two' && (i.kind === 'axe' || i.kind === 'mace')) expect(i.use, i.name).not.toContain('Chaman');
    const talent = Object.values(CONTENT.talents).find((t) => t.name === 'Two-Handed Axes and Maces')!;
    expect(talent.fx).toEqual([{ k: 'wear', kinds: ['axe', 'mace'], hand: 'two' }]);
  });
});
