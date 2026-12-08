import { describe, expect, it } from 'vitest';
import type { CombatRecord } from '../../src/sim/combat/types.ts';
import { formatRecord, spellName, type LogContext } from '../../src/ui/combat-log.ts';
import { newCombatState, pushRecord, recordsSince } from '../../src/sim/combat-log.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The Combat tab's words (ui/combat-log.ts): each record of the fight engine as a line of French in WoW's wording, « tu » for
 * the hero, a class spell by its line's French name and a creature's by its English one.
 */

const ctx: LogContext = {
  content: CONTENT,
  names: new Map([
    ['hero', 'Toi'],
    ['m:Bouclidur', 'Bouclidur'],
    ['m:Lumina', 'Lumina'],
    ['foe0', 'Defias Pillager'],
    ['foe1', 'Jeune loup'],
    ['foe2', 'Defias Rogue Wizard'],
  ]),
};

const FIREBALL = 133;
const CHARGE = 100;
const BATTLE_SHOUT = 6673;
const SERPENT_STING = 1978;
const LESSER_HEAL = 2050;
/** A creature's Frostbolt (no line: it keeps its English name). */
const FROSTBOLT_MOB = 9672;

const say = (r: Partial<CombatRecord> & Pick<CombatRecord, 'kind' | 'by' | 'to'>) => formatRecord(ctx, { t: 0, spell: 0, school: 'physical', ...r });

describe('the combat log in words', () => {
  it('says the hero’s blows with « tu » and their spells by the line’s French name', () => {
    expect(say({ kind: 'hit', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire', amount: 312 })).toEqual({ text: 'Ta Boule de feu touche Defias Pillager : 312 (Feu).', tone: 'hero' });
    expect(say({ kind: 'hit', by: 'hero', to: 'foe0', amount: 41 })).toEqual({ text: 'Tu touches Defias Pillager : 41.', tone: 'hero' });
  });

  it('gilds the « critique » of a critical hit', () => {
    const l = say({ kind: 'crit', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire', amount: 468 })!;
    expect(l.text).toBe('Ta Boule de feu inflige un coup critique à Defias Pillager : 468 (Feu).');
    expect(l.gold).toBe('critique');
    expect(l.text).toContain(l.gold!);
    expect(say({ kind: 'crit', by: 'hero', to: 'foe0', amount: 82 })!.text).toBe('Tu infliges un coup critique à Defias Pillager : 82.');
    expect(say({ kind: 'crit', by: 'foe0', to: 'hero', amount: 46 })!.text).toBe('Defias Pillager t’inflige un coup critique : 46.');
  });

  it('says what the party takes in red, and what a teammate does in the teammate’s own name', () => {
    expect(say({ kind: 'hit', by: 'foe0', to: 'hero', amount: 23 })).toEqual({ text: 'Defias Pillager te touche : 23.', tone: 'taken' });
    expect(say({ kind: 'hit', by: 'foe0', to: 'm:Bouclidur', amount: 19 })).toEqual({ text: 'Defias Pillager touche Bouclidur : 19.', tone: 'taken' });
    expect(say({ kind: 'hit', by: 'm:Bouclidur', to: 'foe0', amount: 30 })).toEqual({ text: 'Bouclidur touche Defias Pillager : 30.', tone: 'mate' });
    // A creature's spell keeps its English name, « de » its caster.
    expect(say({ kind: 'hit', by: 'foe2', to: 'hero', spell: FROSTBOLT_MOB, school: 'frost', amount: 40 })!.text).toBe('Frostbolt de Defias Rogue Wizard te touche : 40 (Givre).');
    expect(say({ kind: 'hit', by: 'm:Lumina', to: 'foe1', spell: FIREBALL, school: 'fire', amount: 55 })!.text).toBe('Boule de feu de Lumina touche Jeune loup : 55 (Feu).');
  });

  it('says a totem’s blows in its own name, and its auras and its mana by its line’s French name', () => {
    const totems = { ...ctx, names: new Map([...ctx.names, ['totem:hero:fire', 'Totem incendiaire de Thrall'], ['totem:hero:earth', 'Totem de Force de la Terre de Thrall'], ['totem:hero:water', 'Totem de Source de mana de Thrall']]) };
    const line = (r: Partial<CombatRecord> & Pick<CombatRecord, 'kind' | 'by' | 'to'>) => formatRecord(totems, { t: 0, spell: 0, school: 'physical', ...r });
    // Searing's Attack (rank 1, 22048): the totem strikes, its spell is not named beside it; it is the party's side.
    expect(line({ kind: 'hit', by: 'totem:hero:fire', to: 'foe0', spell: 22048, school: 'fire', amount: 10 })).toEqual({ text: 'Totem incendiaire de Thrall touche Defias Pillager : 10 (Feu).', tone: 'mate' });
    expect(line({ kind: 'resist', by: 'totem:hero:fire', to: 'foe0', spell: 22048, school: 'fire', partial: 0.5 })!.text).toBe('Defias Pillager résiste à 50 % de l’attaque.');
    // Strength of Earth (8076) and Mana Spring (5677): the totem's line, not the aura's English name.
    expect(spellName(CONTENT, CONTENT.spells[8076])).toBe('Totem de Force de la Terre');
    expect(line({ kind: 'gain', by: 'totem:hero:earth', to: 'hero', spell: 8076 })!.text).toBe('Tu gagnes Totem de Force de la Terre.');
    expect(line({ kind: 'fade', by: 'totem:hero:earth', to: 'hero', spell: 8076 })!.text).toBe('Totem de Force de la Terre s’estompe.');
    expect(line({ kind: 'energize', by: 'totem:hero:water', to: 'hero', spell: 5677, amount: 4 })!.text).toBe('Tu récupères 4 points de mana (Totem de Source de mana).');
  });

  it('says a miss, a dodge, a parry, a resist', () => {
    expect(say({ kind: 'miss', by: 'foe0', to: 'hero' })!.text).toBe('Defias Pillager te manque.');
    expect(say({ kind: 'miss', by: 'hero', to: 'foe0' })!.text).toBe('Tu manques Defias Pillager.');
    expect(say({ kind: 'dodge', by: 'foe0', to: 'hero' })!.text).toBe('Tu esquives Defias Pillager.');
    expect(say({ kind: 'dodge', by: 'hero', to: 'foe0' })!.text).toBe('Defias Pillager esquive ton attaque.');
    expect(say({ kind: 'parry', by: 'foe0', to: 'm:Bouclidur' })!.text).toBe('Bouclidur pare Defias Pillager.');
    expect(say({ kind: 'resist', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' })!.text).toBe('Defias Pillager résiste à Ta Boule de feu.');
    expect(say({ kind: 'resist', by: 'foe2', to: 'hero', spell: FROSTBOLT_MOB, school: 'frost', partial: 0.5 })!.text).toBe('Tu résistes à 50 % de Frostbolt de Defias Rogue Wizard.');
  });

  it('says a unit moving out of a creature’s area, in the creature’s name', () => {
    expect(say({ kind: 'avoid', by: 'foe0', to: 'm:Bouclidur', spell: FROSTBOLT_MOB, school: 'frost' })).toEqual({ text: 'Bouclidur s’écarte de Frostbolt (Defias Pillager).', tone: 'mate' });
    expect(say({ kind: 'avoid', by: 'foe0', to: 'hero', spell: FROSTBOLT_MOB, school: 'frost' })).toEqual({ text: 'Tu t’écartes de Frostbolt (Defias Pillager).', tone: 'taken' });
  });

  it('says a heal in green, with the overheal in parentheses', () => {
    expect(say({ kind: 'heal', by: 'm:Lumina', to: 'm:Bouclidur', amount: 240, over: 60, spell: LESSER_HEAL, school: 'holy' })).toEqual({ text: 'Lumina soigne Bouclidur : 240 (+60 en trop).', tone: 'heal' });
    expect(say({ kind: 'heal', by: 'm:Lumina', to: 'hero', amount: 100, spell: LESSER_HEAL, school: 'holy' })!.text).toBe('Lumina te soigne : 100.');
    expect(say({ kind: 'heal', by: 'hero', to: 'm:Bouclidur', amount: 90, spell: LESSER_HEAL, school: 'holy' })!.text).toBe('Tes Soins inférieurs soignent Bouclidur : 90.');
  });

  it('says a tick of a damage over time', () => {
    expect(say({ kind: 'periodic', by: 'hero', to: 'foe1', spell: SERPENT_STING, school: 'nature', amount: 4 })!.text).toBe('Ta Morsure de serpent inflige 4 points de dégâts à Jeune loup (Nature).');
    expect(say({ kind: 'periodic', by: 'hero', to: 'foe1', spell: SERPENT_STING, school: 'nature', amount: 1 })!.text).toBe('Ta Morsure de serpent inflige 1 point de dégâts à Jeune loup (Nature).');
    expect(say({ kind: 'periodic', by: 'foe2', to: 'hero', spell: FROSTBOLT_MOB, school: 'frost', amount: 7 })!.text).toBe('Frostbolt de Defias Rogue Wizard t’inflige 7 points de dégâts (Givre).');
  });

  it('says a battle rez, whoever casts it and whoever stands', () => {
    expect(say({ kind: 'rez', by: 'hero', to: 'm:Bouclidur', spell: 20484, school: 'nature', amount: 400 })).toEqual({ text: 'Tu ressuscites Bouclidur (Renaissance).', tone: 'heal' });
    expect(say({ kind: 'rez', by: 'm:Bouclidur', to: 'hero', spell: 20484, school: 'nature', amount: 400 })!.text).toBe('Bouclidur te ressuscite (Renaissance).');
    expect(say({ kind: 'rez', by: 'm:Bouclidur', to: 'pet:hero', spell: 20484, school: 'nature', amount: 400 })!.text).toContain('Bouclidur ressuscite ');
    expect(say({ kind: 'rez', by: 'm:Bouclidur', to: 'm:Bouclidur', spell: 693, school: 'shadow', amount: 400 })).toEqual({ text: 'Bouclidur se relève (Pierre d’âme).', tone: 'heal' });
    expect(say({ kind: 'rez', by: 'hero', to: 'hero', spell: 693, school: 'shadow', amount: 400 })!.text).toBe('Tu te relèves (Pierre d’âme).');
    expect(say({ kind: 'stone', by: 'hero', to: 'hero', spell: 693, school: 'shadow', amount: 3000 })).toBeNull();
  });

  it('says a kill and a fall in grey, auras and power, an interrupt; a cast starting is not said', () => {
    expect(say({ kind: 'kill', by: 'hero', to: 'foe1' })).toEqual({ text: 'Jeune loup meurt.', tone: 'kill' });
    expect(say({ kind: 'fall', by: 'foe0', to: 'm:Bouclidur' })!.text).toBe('Bouclidur meurt.');
    expect(say({ kind: 'fall', by: 'foe0', to: 'hero' })!.text).toBe('Tu meurs.');
    expect(say({ kind: 'gain', by: 'hero', to: 'hero', spell: BATTLE_SHOUT })!.text).toBe('Tu gagnes Cri de guerre.');
    expect(say({ kind: 'fade', by: 'hero', to: 'hero', spell: BATTLE_SHOUT })!.text).toBe('Cri de guerre s’estompe.');
    expect(say({ kind: 'energize', by: 'hero', to: 'hero', spell: CHARGE, amount: 9 })!.text).toBe('Tu récupères 9 points de rage (Charge).');
    expect(say({ kind: 'interrupt', by: 'hero', to: 'foe2', spell: FROSTBOLT_MOB, school: 'frost' })!.text).toBe('Tu interromps Defias Rogue Wizard (Frostbolt).');
    expect(say({ kind: 'cast', by: 'hero', to: 'foe0', spell: FIREBALL, school: 'fire' })).toBeNull();
  });

  it('says a potion drunk by its tier’s name, the healing one and the mana one (a negative spell id)', () => {
    // The healing potion is a heal record, the mana potion an energize record: both name the world's tier of that item.
    expect(say({ kind: 'heal', by: 'hero', to: 'hero', spell: -858, amount: 160 })).toEqual({ text: 'Tu bois Lesser Healing Potion : 160.', tone: 'heal' });
    expect(say({ kind: 'energize', by: 'hero', to: 'hero', spell: -3385, amount: 312 })).toEqual({ text: 'Tu bois Lesser Mana Potion : 312 points de mana.', tone: 'aura' });
    expect(say({ kind: 'heal', by: 'hero', to: 'hero', spell: -999_999, amount: 5 })!.text).toBe('Tu bois une potion : 5.');
  });

  it('names a class spell by its line and any other spell by its own name', () => {
    expect(spellName(CONTENT, CONTENT.spells[FIREBALL])).toBe('Boule de feu');
    expect(spellName(CONTENT, CONTENT.spells[FROSTBOLT_MOB])).toBe('Frostbolt');
    expect(spellName(CONTENT, undefined)).toBe('');
  });

  it('names a hunter pet family line by its French name', () => {
    const hp = CONTENT.hunterPets!;
    const line = Object.values(hp.families).flatMap((f) => f.lines).find((l) => l.line === 'Screech')!;
    const spell = CONTENT.spells[line.ranks[0].id];
    expect(line.fr).not.toBe('Screech');
    expect(spellName(CONTENT, spell)).toBe(line.fr);
  });

  it('says a spent Fear Ward: the fear it absorbed, on whom', () => {
    expect(say({ kind: 'ward', by: 'm:Lumina', to: 'm:Bouclidur', spell: 6346, school: 'holy' })).toEqual({ text: 'Gardien de peur absorbe la peur sur Bouclidur.', tone: 'aura' });
    expect(say({ kind: 'ward', by: 'm:Lumina', to: 'hero', spell: 6346, school: 'holy' })).toEqual({ text: 'Gardien de peur absorbe la peur.', tone: 'aura' });
  });

  it('names the talent in the spirit line, from the rank id the fight records', () => {
    const talent = Object.values(CONTENT.talents).find((t) => t.name === 'Spirit of Redemption')!;
    expect(say({ kind: 'spirit', by: 'm:Lumina', to: 'm:Lumina', spell: talent.ranks[0], school: 'holy', amount: 15000 })!.text).toBe('Lumina devient un esprit (Spirit of Redemption).');
  });

  it('says the fall, the spirit of Redemption and its end', () => {
    expect(say({ kind: 'fall', by: 'foe0', to: 'm:Lumina' })!.text).toBe('Lumina meurt.');
    expect(say({ kind: 'spirit', by: 'm:Lumina', to: 'm:Lumina', school: 'holy', amount: 15000 })).toEqual({ text: 'Lumina devient un esprit.', tone: 'heal' });
    expect(say({ kind: 'spirit', by: 'hero', to: 'hero', school: 'holy' })!.text).toBe('Tu deviens un esprit.');
    expect(say({ kind: 'spiritEnd', by: 'm:Lumina', to: 'm:Lumina' })).toEqual({ text: 'Lumina meurt.', tone: 'kill' });
    expect(say({ kind: 'spiritEnd', by: 'hero', to: 'hero' })).toEqual({ text: 'Tu meurs.', tone: 'kill' });
  });
});

describe('pushRecord', () => {
  const rec: CombatRecord = { kind: 'cast', t: 5, by: 'm:Lumina', to: 'hero', spell: LESSER_HEAL, school: 'holy' } as CombatRecord;
  it('keeps nothing when the log is off, and numbers the record when it is on', () => {
    const off = newCombatState(false);
    pushRecord(off, rec);
    expect(off.seq).toBe(0);
    expect(recordsSince(off, 0)).toEqual([]);
    const on = newCombatState(true);
    pushRecord(on, rec);
    expect(on.seq).toBe(1);
    expect(recordsSince(on, 0)).toEqual([rec]);
    expect(recordsSince(on, 1)).toEqual([]);
  });
});
