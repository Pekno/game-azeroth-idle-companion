import { describe, expect, it } from 'vitest';
import type { ClassLook } from '../../src/assets/types.ts';
import type { SpellDef } from '../../src/content/types.ts';
import { arcaneBurst, aspectOfLine, blastWave, frostState, holds, holdsAura, rootState, iceStorm, spellFx, stuns, totemFx, type FxCaster, type SpellFx, type TotemLook } from '../../src/render/spell-fx.ts';
import { onBar } from '../../src/sim/uses.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The spells' looks (render/spell-fx.ts) read from the real world: the rules sort every class's lines into families
 * (a missile when the client gives the spell a speed, a shot from the bow whatever the school, a strike, a debuff, a
 * channel's drain or stream, an area, a heal, a ward, a buff, a weapon blow, a proc), with the few by-line exceptions,
 * and every line a rotation plays draws something.
 */

const look = (attack: ClassLook['attack'], school: ClassLook['school']): ClassLook => ({ armor: 'cloth', head: 'none', trim: '#888888', attack, school });
const caster = (attack: ClassLook['attack'], weapon?: FxCaster['weapon']): FxCaster => ({ look: look(attack, 'physical'), weapon });
const lookup = (id: number): SpellDef | undefined => CONTENT.spells[id];

/** Rank 1 of a class line (or a pet's), by its English name. */
function line(cls: string, name: string): SpellDef {
  const book = CONTENT.classSpells[cls] ?? CONTENT.petSpells[cls];
  const l = book?.lines.find((x) => x.line === name);
  if (!l) throw new Error(`${cls} has no line ${name}`);
  return CONTENT.spells[l.ranks[0].id];
}

const fxOf = (cls: string, name: string, kind: 'cast' | 'hit' | 'heal' | 'gain' = 'cast', c: FxCaster = caster('cast')) => spellFx(line(cls, name), { kind }, c, lookup);

describe('the missiles fly at the client’s speed, the rest lands at once', () => {
  it('reads the speed the importer took from spell_template', () => {
    expect(CONTENT.spells[133].speed).toBe(24);
    expect(CONTENT.spells[116].speed).toBe(28);
    expect(CONTENT.spells[686].speed).toBe(20);
    expect(CONTENT.spells[3044].speed).toBe(40);
    expect(CONTENT.spells[7268].speed).toBe(20);
    expect(CONTENT.spells[3110].speed).toBe(16);
    for (const id of [172, 2136, 421, 2912, 585, 8092, 8050]) expect(CONTENT.spells[id].speed, String(id)).toBeUndefined();
    // Rapid Fire has a speed in the client though it is a buff: only a damage spell reads it.
    expect(CONTENT.spells[3045].speed).toBe(40);
    expect(fxOf('Chasseur', 'Rapid Fire').family).toBe('buff');
  });

  it('a Fireball is a fire orb, a Frostbolt a shard, a Shadow Bolt a wisp, Wrath a nature orb, each named by its icon', () => {
    expect(fxOf('Mage', 'Fireball', 'hit')).toMatchObject({ family: 'bolt', school: 'fire', shape: 'orb', flightMs: 250, icon: 'spell_fire_flamebolt' });
    expect(fxOf('Mage', 'Frostbolt', 'hit')).toMatchObject({ family: 'bolt', school: 'frost', shape: 'shard' });
    expect(fxOf('Démoniste', 'Shadow Bolt', 'hit')).toMatchObject({ family: 'bolt', school: 'shadow', shape: 'wisp', icon: 'spell_shadow_shadowbolt' });
    expect(fxOf('Druide', 'Wrath', 'hit')).toMatchObject({ family: 'bolt', school: 'nature', shape: 'orb' });
    expect(fxOf('npc:416', 'Firebolt', 'hit')).toMatchObject({ family: 'bolt', school: 'fire', shape: 'orb', icon: 'spell_fire_firebolt' });
    expect(spellFx(CONTENT.spells[7268], { kind: 'hit' }, caster('cast'))).toMatchObject({ family: 'bolt', school: 'arcane', shape: 'missile', flightMs: 150 });
  });

  it('Death Coil flies and leeches: its motes come back, its heal record draws nothing of its own', () => {
    expect(fxOf('Démoniste', 'Death Coil', 'hit')).toMatchObject({ family: 'bolt', school: 'shadow', leech: true });
    expect(fxOf('Démoniste', 'Death Coil', 'heal').family).toBe('none');
  });

  it('spells without a speed strike without a missile', () => {
    for (const [cls, name, school] of [['Mage', 'Fire Blast', 'fire'], ['Mage', 'Scorch', 'fire'], ['Prêtre', 'Smite', 'holy'], ['Prêtre', 'Mind Blast', 'shadow'], ['Chaman', 'Earth Shock', 'nature'], ['Chaman', 'Frost Shock', 'frost'], ['Démoniste', 'Immolate', 'fire'], ['Démoniste', 'Searing Pain', 'fire'], ['npc:1863', 'Lash of Pain', 'shadow']] as const) {
      expect(fxOf(cls, name, 'hit'), name).toMatchObject({ family: 'strike', school });
    }
  });
});

describe('the rules sort every class’s lines into families', () => {
  it('shots leave the bow whatever their school: a hunter’s stings and Arcane Shot, the paladin’s hammer', () => {
    expect(fxOf('Chasseur', 'Arcane Shot', 'hit', caster('shoot'))).toMatchObject({ family: 'shot', school: 'arcane', shape: 'arrow', flightMs: 150, heavy: true });
    expect(fxOf('Chasseur', 'Serpent Sting', 'cast', caster('shoot'))).toMatchObject({ family: 'shot', school: 'nature' });
    expect(fxOf('Chasseur', 'Multi-Shot', 'hit', caster('shoot', 'gun'))).toMatchObject({ family: 'shot', shape: 'bullet' });
    expect(fxOf('Paladin', 'Hammer of Wrath', 'hit')).toMatchObject({ family: 'shot', school: 'holy', shape: 'hammer' });
    // A channel comes before its ranged class: Volley rains.
    expect(fxOf('Chasseur', 'Volley')).toMatchObject({ family: 'rain', aoe: true });
  });

  it('the auto-attack is the weapon’s own blow in the physical tones', () => {
    expect(spellFx(undefined, { kind: 'hit' }, caster('cast'))).toEqual({ family: 'slash', school: 'physical', flightMs: 0 });
    expect(spellFx(undefined, { kind: 'hit' }, caster('melee'))).toEqual({ family: 'slash', school: 'physical', flightMs: 0 });
    expect(spellFx(undefined, { kind: 'hit' }, caster('shoot'))).toEqual({ family: 'shot', school: 'physical', flightMs: 150, shape: 'arrow' });
    expect(spellFx(undefined, { kind: 'hit' }, caster('shoot', 'gun')).shape).toBe('bullet');
  });

  it('a wand class’s plain blow is its wand’s shot: a small bolt of the record’s school, a miss too, never a slash', () => {
    for (const cls of ['Mage', 'Prêtre', 'Démoniste']) {
      const c = { ...caster('cast'), id: cls };
      expect(spellFx(undefined, { kind: 'hit', school: 'fire' }, c)).toEqual({ family: 'bolt', school: 'fire', flightMs: 150, shape: 'orb' });
      expect(spellFx(undefined, { kind: 'crit', school: 'frost' }, c)).toMatchObject({ family: 'bolt', school: 'frost', shape: 'shard' });
      expect(spellFx(undefined, { kind: 'miss', school: 'arcane' }, c)).toMatchObject({ family: 'bolt', school: 'arcane', shape: 'spark' });
      expect(spellFx(undefined, { kind: 'hit' }, c)).toMatchObject({ family: 'bolt', school: 'physical' });
    }
    // The hybrids that cast and still swing keep the slash.
    for (const cls of ['Druide', 'Chaman']) expect(spellFx(undefined, { kind: 'hit', school: 'physical' }, { ...caster('cast'), id: cls }).family).toBe('slash');
  });

  it('weapon abilities slash, bleeds bleed, and the stances with a melee class draw no slash', () => {
    expect(fxOf('Guerrier', 'Heroic Strike', 'hit', caster('melee'))).toMatchObject({ family: 'slash', heavy: true, school: 'physical' });
    expect(fxOf('Guerrier', 'Rend')).toMatchObject({ family: 'slash', heavy: true, bleed: true });
    expect(fxOf('Voleur', 'Rupture')).toMatchObject({ family: 'slash', bleed: true });
    expect(fxOf('Voleur', 'Kick', 'hit')).toMatchObject({ family: 'slash' });
    expect(fxOf('Guerrier', 'Shield Wall').family).toBe('buff');
    expect(fxOf('Guerrier', 'Battle Stance').family).toBe('none');
    expect(fxOf('Guerrier', 'Slam', 'hit').family).toBe('slash');
  });

  it('a seal’s proc rides the swing, a judgement strikes in holy', () => {
    expect(fxOf('Paladin', 'Seal of Righteousness', 'hit')).toMatchObject({ family: 'proc', school: 'holy' });
    expect(fxOf('Paladin', 'Seal of Righteousness', 'cast').family).toBe('buff');
    expect(fxOf('Paladin', 'Judgement')).toMatchObject({ family: 'strike', school: 'holy' });
  });

  it('the shaman’s lightning is storm: the bolt flies as a zap, the chain arcs and hops', () => {
    expect(fxOf('Chaman', 'Lightning Bolt', 'hit')).toMatchObject({ family: 'bolt', school: 'storm', shape: 'zap' });
    expect(fxOf('Chaman', 'Chain Lightning', 'hit')).toMatchObject({ family: 'lightning', school: 'storm', chain: true });
    expect(fxOf('Chaman', 'Lightning Shield')).toMatchObject({ family: 'buff', school: 'storm', look: 'lightningshield' });
    // Stormstrike stays a physical blow with lightning on the body; Chain Heal, nature in the data, is the client's holy (its precast and its star flash).
    expect(fxOf('Chaman', 'Stormstrike', 'hit')).toMatchObject({ family: 'slash', school: 'physical', look: 'stormstrike' });
    expect(fxOf('Chaman', 'Chain Heal', 'heal')).toMatchObject({ family: 'heal', school: 'holy', chain: true, look: 'chainheal' });
  });

  it('the monsters’ Lightning Bolt, Chain Lightning and Lightning Shield, by name, look the same (no line in the dump)', () => {
    const named = (name: string): SpellFx => {
      const spell = Object.values(CONTENT.spells).find((s) => s.name === name && !s.line);
      expect(spell, name).toBeDefined();
      return spellFx(spell, { kind: 'hit' }, undefined, (id) => CONTENT.spells[id]);
    };
    expect(named('Lightning Bolt')).toMatchObject({ family: 'bolt', school: 'storm', shape: 'zap' });
    expect(named('Chain Lightning')).toMatchObject({ family: 'lightning', school: 'storm', chain: true });
    expect(named('Lightning Shield').look).toBe('lightningshield');
  });

  it('Starfire, Moonfire and Holy Fire fall from the sky; Whirlwind is a ring', () => {
    expect(fxOf('Druide', 'Starfire', 'hit').family).toBe('sky');
    expect(fxOf('Druide', 'Moonfire', 'hit').family).toBe('sky');
    expect(fxOf('Prêtre', 'Holy Fire', 'hit').family).toBe('sky');
    expect(fxOf('Guerrier', 'Whirlwind', 'hit')).toMatchObject({ family: 'nova', aoe: true });
  });

  it('debuffs afflict, channels drain or stream, areas rain or burst', () => {
    expect(fxOf('Démoniste', 'Corruption')).toMatchObject({ family: 'afflict', school: 'shadow', icon: 'spell_shadow_abominationexplosion' });
    for (const s of ['Curse of Agony', 'Curse of Weakness', 'Curse of the Elements']) expect(fxOf('Démoniste', s).family, s).toBe('afflict');
    expect(fxOf('Prêtre', 'Shadow Word: Pain')).toMatchObject({ family: 'afflict', school: 'shadow' });
    expect(fxOf('Chasseur', 'Hunter\'s Mark').family).toBe('afflict');
    expect(fxOf('Paladin', 'Hammer of Justice').family).toBe('afflict');
    expect(fxOf('Démoniste', 'Corruption').bleed).toBeUndefined();
    expect(fxOf('Démoniste', 'Drain Life')).toMatchObject({ family: 'drain', school: 'shadow' });
    expect(fxOf('Démoniste', 'Drain Life', 'heal').family).toBe('none');
    expect(fxOf('Mage', 'Arcane Missiles').family).toBe('stream');
    expect(fxOf('Chasseur', 'Mend Pet').family).toBe('stream');
    expect(fxOf('Démoniste', 'Rain of Fire')).toMatchObject({ family: 'rain', school: 'fire', aoe: true });
    expect(fxOf('Mage', 'Blizzard')).toMatchObject({ family: 'rain', aoe: true });
    // A channel is flagged, whatever it draws (no precast at the hand); a cast or an instant spell is not.
    for (const [c, s] of [['Mage', 'Arcane Missiles'], ['Mage', 'Blizzard'], ['Mage', 'Evocation'], ['Démoniste', 'Drain Life'], ['Prêtre', 'Mind Flay'], ['Chasseur', 'Mend Pet']] as const) expect(fxOf(c, s).channel, s).toBe(true);
    for (const [c, s] of [['Mage', 'Fireball'], ['Mage', 'Frostbolt'], ['Démoniste', 'Corruption'], ['Mage', 'Flamestrike']] as const) expect(fxOf(c, s).channel, s).toBeUndefined();
    // Arcane Missiles' tick (7268, the missile it looses each second) is the channel's too.
    expect(spellFx(CONTENT.spells[7268], { kind: 'hit' }, caster('cast'), lookup)).toMatchObject({ family: 'bolt', shape: 'missile', channel: true });
    expect(fxOf('Mage', 'Flamestrike', 'hit')).toMatchObject({ family: 'rain', aoe: true });
    expect(fxOf('Paladin', 'Consecration')).toMatchObject({ family: 'rain', aoe: true });
    expect(fxOf('Mage', 'Arcane Explosion', 'hit')).toMatchObject({ family: 'nova', aoe: true });
    expect(fxOf('Guerrier', 'Thunder Clap', 'hit').family).toBe('nova');
    expect(fxOf('Guerrier', 'Demoralizing Shout').family).toBe('nova');
    // A frontal cone of a school of magic pours from the hand (Cone of Cold, a breath); a physical one or one behind stays a burst.
    expect(fxOf('Mage', 'Cone of Cold', 'hit')).toMatchObject({ family: 'nova', school: 'frost', aoe: true, cone: true });
    expect(fxOf('Mage', 'Frost Nova', 'hit').cone).toBeUndefined();
    expect(fxOf('Mage', 'Arcane Explosion', 'hit').cone).toBeUndefined();
    const monster = (id: number) => spellFx(CONTENT.spells[id], { kind: 'hit' }, caster('cast'), lookup);
    expect(monster(8873)).toMatchObject({ family: 'nova', school: 'fire', cone: true }); // Flame Breath
    expect(monster(16099)).toMatchObject({ family: 'nova', school: 'frost', cone: true }); // Frost Breath
    expect(monster(18500).cone).toBeUndefined(); // Wing Buffet: physical
    expect(monster(15847).cone).toBeUndefined(); // Tail Sweep: behind
    // An arcane burst round the caster is the client's Arcane Explosion (its dome, its rune circle on each body); no other nova is.
    expect(arcaneBurst(fxOf('Mage', 'Arcane Explosion', 'hit'))).toBe(true);
    expect(['Frost Nova', 'Cone of Cold'].map((n) => arcaneBurst(fxOf('Mage', n, 'hit')))).toEqual([false, false]);
    expect(arcaneBurst(fxOf('Guerrier', 'Thunder Clap', 'hit'))).toBe(false);
  });

  it('the fire missiles are the client’s molten ball, a cast of five seconds the big one; a fire blow with no burn scorches (cast) or flares (instant)', () => {
    const fx = (id: number) => spellFx(CONTENT.spells[id], { kind: 'hit' }, caster('cast'), lookup);
    // Fireball (every rank), Pyroblast (every rank, 6 s) and the monsters' own: bolts of the fire school; only a long cast is the big ball.
    expect(fxOf('Mage', 'Fireball', 'hit').bigBolt).toBeUndefined();
    expect(fxOf('Mage', 'Pyroblast', 'hit')).toMatchObject({ family: 'bolt', school: 'fire', bigBolt: true });
    expect(fx(25306).bigBolt).toBeUndefined(); // Fireball rank 12 (3.5 s)
    expect(fx(18809)).toMatchObject({ family: 'bolt', bigBolt: true }); // Pyroblast rank 8
    expect(fx(17274)).toMatchObject({ family: 'bolt', bigBolt: true }); // a monster's Pyroblast (6 s)
    expect(fx(20228)).toMatchObject({ family: 'bolt', bigBolt: true }); // the instant one: by its name
    expect(fx(9053)).toMatchObject({ family: 'bolt', school: 'fire' }); // a monster's Fireball
    expect(fx(9053).bigBolt).toBeUndefined();
    expect(fxOf('npc:416', 'Firebolt', 'hit').bigBolt).toBeUndefined(); // the Imp's Firebolt
    expect(fxOf('Démoniste', 'Soul Fire', 'hit').bigBolt).toBe(true); // 6 s: the client gives it Pyroblast's missile too
    // The blows: Scorch and Searing Pain are cast, Fire Blast instant; a burning one (Immolate, Flame Shock) is neither.
    expect(fxOf('Mage', 'Scorch', 'hit')).toMatchObject({ family: 'strike', fireBlow: 'scorch' });
    expect(fxOf('Démoniste', 'Searing Pain', 'hit').fireBlow).toBe('scorch');
    expect(fxOf('Mage', 'Fire Blast', 'hit')).toMatchObject({ family: 'strike', fireBlow: 'blast' });
    expect(fxOf('Démoniste', 'Immolate', 'hit').fireBlow).toBeUndefined();
    expect(fxOf('Chaman', 'Flame Shock', 'hit').fireBlow).toBeUndefined();
    expect(fxOf('Mage', 'Frostbolt', 'hit').fireBlow).toBeUndefined();
    expect(fxOf('Chaman', 'Frost Shock', 'hit').fireBlow).toBeUndefined();
    expect(fxOf('Mage', 'Flamestrike', 'hit').fireBlow).toBeUndefined();
  });

  it('heals beam, chains hop, a party heal glows on each; HoTs and shields ward; buffs glow on the receiver', () => {
    expect(fxOf('Prêtre', 'Lesser Heal', 'heal')).toMatchObject({ family: 'heal', school: 'holy' });
    expect(fxOf('Chaman', 'Chain Heal', 'heal')).toMatchObject({ family: 'heal', chain: true });
    expect(fxOf('Prêtre', 'Prayer of Healing', 'heal')).toMatchObject({ family: 'heal', aoe: true });
    expect(fxOf('Prêtre', 'Renew').family).toBe('ward');
    expect(fxOf('Prêtre', 'Renew').absorb).toBeUndefined();
    expect(fxOf('Druide', 'Rejuvenation').family).toBe('ward');
    expect(fxOf('Prêtre', 'Power Word: Shield')).toMatchObject({ family: 'ward', absorb: true });
    expect(fxOf('Druide', 'Regrowth', 'heal').family).toBe('heal');
    for (const [cls, s] of [['Paladin', 'Blessing of Might'], ['Guerrier', 'Battle Shout'], ['Mage', 'Evocation'], ['Chaman', 'Rockbiter Weapon'], ['Chaman', 'Searing Totem'], ['Démoniste', 'Life Tap'], ['Démoniste', 'Demon Skin'], ['npc:416', 'Blood Pact'], ['npc:416', 'Fire Shield']] as const) {
      expect(fxOf(cls, s).family, s).toBe('buff');
    }
    // A paladin's blessing shows its emblem over the receiver's head (`emblem`, drawn by blessing-logo; Kings its own); a seal, a priest's buff and the hunter's Intimidation (Might's look) do not.
    const pal = { ...caster('cast'), id: 'Paladin' } as FxCaster;
    const emblems: Record<string, string> = { 'Blessing of Might': 'might', 'Blessing of Wisdom': 'wisdom', 'Blessing of Kings': 'kings', 'Blessing of Sanctuary': 'sanctuary', 'Blessing of Protection': 'protection', 'Righteous Fury': 'righteous' };
    for (const [s, e] of Object.entries(emblems)) expect(fxOf('Paladin', s, 'cast', pal).emblem, s).toBe(e);
    for (const s of ['Seal of Command', 'Devotion Aura', 'Holy Light']) expect(fxOf('Paladin', s, 'cast', pal).emblem, s).toBeUndefined();
    // (Another class or a monster: no emblem, whatever the look.)
    expect(fxOf('Paladin', 'Blessing of Might').emblem).toBeUndefined();
    expect(fxOf('Chasseur', 'Intimidation', 'cast', { ...caster('cast'), id: 'Chasseur' } as FxCaster).emblem).toBeUndefined();
    // Evocation is wound in the client's water cyclone; the other held self channels keep their glow.
    expect(fxOf('Mage', 'Evocation').cyclone).toBe(true);
    expect(fxOf('Démoniste', 'Life Tap').cyclone).toBeUndefined();
    expect(fxOf('Druide', 'Tranquility').cyclone).toBeUndefined();
    // A friend's Intellect raised by magic is the client's arcane eye over the head, every rank; the other stat buffs and an elixir glow.
    const ai = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Arcane Intellect')!;
    for (const r of ai.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup), `rank ${r.id}`).toMatchObject({ family: 'buff', school: 'arcane', intellect: true });
    expect(fxOf('Prêtre', 'Power Word: Fortitude').intellect).toBeUndefined();
    expect(fxOf('Prêtre', 'Divine Spirit').intellect).toBeUndefined();
    expect(fxOf('Mage', 'Evocation').intellect).toBeUndefined();
    expect(spellFx(CONTENT.spells[11396], { kind: 'cast' }, caster('cast'), lookup).intellect).toBeUndefined(); // Greater Intellect, an elixir
    // A frost aura raising armor is the client's frosted shield over the head: every Frost and Ice Armor rank, a monster's Frost
    // Armor; the other schools' armor auras (Inner Fire, Demon Skin) glow.
    const fa = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Frost Armor')!;
    for (const r of fa.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup), `rank ${r.id}`).toMatchObject({ family: 'buff', school: 'frost', frostArmor: true });
    expect(spellFx(CONTENT.spells[12544], { kind: 'cast' }, caster('cast'), lookup).frostArmor).toBe(true); // a monster's Frost Armor
    expect(fxOf('Prêtre', 'Inner Fire').frostArmor).toBeUndefined();
    expect(fxOf('Démoniste', 'Demon Skin').frostArmor).toBeUndefined();
    expect(fxOf('Mage', 'Arcane Intellect').frostArmor).toBeUndefined();
    expect(fxOf('Mage', 'Mage Armor').frostArmor).toBeUndefined();
    // An arcane aura raising resistances is the client's violet rune shield: every Mage Armor rank, a monster's Resist Arcane;
    // another school's resistance aura (Demon Armor's shadow) and the arcane buffs that raise no resistance don't get it.
    const ma = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Mage Armor')!;
    for (const r of ma.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup), `rank ${r.id}`).toMatchObject({ family: 'buff', school: 'arcane', mageArmor: true });
    expect(spellFx(CONTENT.spells[17175], { kind: 'cast' }, caster('cast'), lookup).mageArmor).toBe(true); // a monster's Resist Arcane
    expect(spellFx(CONTENT.spells[706], { kind: 'cast' }, caster('cast'), lookup).mageArmor).toBeUndefined(); // Demon Armor
    expect(fxOf('Mage', 'Arcane Intellect').mageArmor).toBeUndefined();
    expect(fxOf('Mage', 'Frost Armor').mageArmor).toBeUndefined();
  });

  it('Ice Block encases its caster, a frost root freezes its bodies: states of the body read from the auras', () => {
    // Ice Block alone stuns its own caster and makes them immune in the school of frost (a Phase Shift or a Violent Shield are not frost).
    expect(fxOf('Mage', 'Ice Block')).toMatchObject({ family: 'buff', school: 'frost', iceBlock: true });
    expect(fxOf('Mage', 'Ice Block').frozen).toBeUndefined();
    expect(frostState(fxOf('Mage', 'Ice Block'))).toBe(true);
    for (const id of [8611, 3260, 17651]) expect(spellFx(CONTENT.spells[id], { kind: 'cast' }, caster('cast'), lookup).iceBlock, String(id)).toBeUndefined();
    // Every Frost Nova rank, Frostbite, Chains of Ice and the monsters' Frost Nova and Ice Blast: the ice at the feet of each root.
    const nova = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Frost Nova')!;
    for (const r of nova.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup), `rank ${r.id}`).toMatchObject({ family: 'nova', school: 'frost', frozen: true });
    for (const id of [12494, 113, 11264, 15531]) expect(spellFx(CONTENT.spells[id], { kind: 'cast' }, caster('cast'), lookup).frozen, String(id)).toBe(true);
    // The roots of other schools (Entangling Roots), the frost spells that only slow (Frostbolt, Cone of Cold) and the rest don't get it.
    expect(spellFx(CONTENT.spells[339], { kind: 'cast' }, caster('cast'), lookup).frozen).toBeUndefined(); // Entangling Roots (nature)
    for (const [cls, name] of [['Mage', 'Frostbolt'], ['Mage', 'Cone of Cold'], ['Mage', 'Frost Armor'], ['Mage', 'Fireball']] as const) {
      expect(fxOf(cls, name).frozen, name).toBeUndefined();
      expect(fxOf(cls, name).iceBlock, name).toBeUndefined();
    }
  });

  it('a root that is not frost\'s is a lasting mark of its kind, whatever the spell does beside it (#246)', () => {
    const of = (id: number) => spellFx(CONTENT.spells[id], { kind: 'gain' }, caster('cast'), lookup);
    // The druid's line and the monsters' Entangling Roots, Entangle: the roots round the legs.
    expect(fxOf('Druide', 'Entangling Roots', 'gain')).toMatchObject({ root: 'roots' });
    expect(holds(fxOf('Druide', 'Entangling Roots', 'gain'))).toBe(true);
    for (const id of [339, 11922, 22994]) expect(of(id).root, String(id)).toBe('roots');
    // A web and a net: the physical roots.
    for (const id of [745, 4167, 6533, 12024]) expect(of(id).root, String(id)).toBe('web');
    // Soul Drain, a shadow root: the school's shackle.
    expect(of(7295).root).toBe('school');
    // A root that comes with damage (Counterattack, Hooked Net) holds its mark too.
    for (const id of [19306, 14030]) {
      expect(of(id).root, String(id)).toBe('web');
      expect(holds(of(id)), String(id)).toBe(true);
      expect(rootState(of(id))).toBe(true);
    }
    // Frost's keeps the ice, not a second mark; Feral Charge keeps its own look and its effect adds no second mark.
    expect(of(122).root).toBeUndefined();
    expect(of(122).frozen).toBe(true);
    expect(fxOf('Druide', 'Feral Charge', 'gain').look).toBe('charge');
    expect(of(19675).root).toBeUndefined();
    // Nature's Grasp only triggers a root: the mark is its triggered spell's.
    expect(of(16689).root).toBeUndefined();
    // A spell with no root has none.
    expect(fxOf('Mage', 'Fireball').root).toBeUndefined();
  });

  it('a caster’s own absorb is the client’s: Ice Barrier a dome of ice, Mana Shield a bubble, a school’s Ward a swirl; every other absorb stays the bubble', () => {
    const shells = new Map<string, Set<string>>();
    for (const s of Object.values(CONTENT.spells)) {
      if (!s.effects.some((e) => e.kind === 'aura' && e.aura === 'absorb' && e.target !== 'enemy' && e.target !== 'enemies')) continue;
      const fx = spellFx(s, { kind: 'cast' }, caster('cast'), lookup);
      // (An absorb that comes with a heal, Aegis of Ragnaros's, is the heal's family: no shell either.)
      if (fx.family !== 'ward') {
        expect(fx.shell, `${s.name} ${s.id}`).toBeUndefined();
        continue;
      }
      expect(fx.absorb, `${s.name} ${s.id}`).toBe(true);
      const k = fx.shell ?? 'bubble';
      if (!shells.has(k)) shells.set(k, new Set());
      shells.get(k)!.add(s.name);
    }
    // The rules catch these and no more (a rule that catches more is listed here before it is trusted).
    expect([...(shells.get('ice') ?? [])]).toEqual(['Ice Barrier']);
    expect([...(shells.get('mana') ?? [])]).toEqual(['Mana Shield']);
    expect([...(shells.get('ward') ?? [])].sort()).toEqual(['Fire Ward', 'Frost Ward', 'Shadow Ward']);
    // Power Word: Shield (the priest's own, an ally's, the creatures'), Bone Armor, the Spellstones, the potions' Protections and Sacrifice stay the bubble.
    for (const n of ['Power Word: Shield', 'Bone Armor', 'Spellstone', 'Sacrifice', 'Fire Protection', 'Frost Protection', 'Shadow Protection', 'Holy Protection', 'Nature Protection', 'Arcane Protection', 'Shadow Shield']) expect(shells.get('bubble')?.has(n), n).toBe(true);
    // Every rank of the mage's four lines has its look.
    for (const [name, shell] of [['Ice Barrier', 'ice'], ['Mana Shield', 'mana'], ['Fire Ward', 'ward'], ['Frost Ward', 'ward']] as const) {
      const l = CONTENT.classSpells.Mage.lines.find((x) => x.line === name)!;
      for (const r of l.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup), `${name} rank ${r.rank}`).toMatchObject({ family: 'ward', shell });
    }
    expect(fxOf('Prêtre', 'Power Word: Shield').shell).toBeUndefined();
    expect(fxOf('Prêtre', 'Renew').shell).toBeUndefined();
  });

  it('a stun that names the creature its victim becomes is a transform: every Polymorph and Hex of the world, no other stun', () => {
    const morphs = Object.values(CONTENT.spells).filter((s) => s.morph);
    // 12 before the re-import of 2026-12-02, which adds Greater Polymorph (22274, a squirrel: npc:1412).
    // 13 before Alterac Valley (#236): Captain Balinda Stonehearth's Polymorph.
    expect(morphs.length).toBe(14);
    for (const s of morphs) expect(spellFx(s, { kind: 'cast' }, caster('cast'), lookup), `${s.name} ${s.id}`).toMatchObject({ family: 'afflict', mark: 'morph' });
    // The mage's four ranks turn their victim into the Polymorphed Sheep, display 856 (the dump's TRANSFORM aura 16372).
    const poly = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Polymorph')!;
    expect(poly.ranks).toHaveLength(4);
    for (const r of poly.ranks) expect(CONTENT.spells[r.id].morph, `rank ${r.id}`).toBe('npc:16372');
    expect(CONTENT.creatures['npc:16372'].display).toBe(856);
    expect(fxOf('Paladin', 'Hammer of Justice').mark).toBe('stun');
    expect(fxOf('Guerrier', 'Charge').mark).not.toBe('morph');
    for (const s of Object.values(CONTENT.spells)) if (!s.morph) expect(spellFx(s, { kind: 'cast' }, caster('cast'), lookup).mark, `${s.name} ${s.id}`).not.toBe('morph');
  });

  it('an interrupt of the arcane school is Counterspell’s: the mage’s and the monsters’ four, no Kick, Shield Bash or Earth Shock, no Spell Lock', () => {
    const interrupts = Object.values(CONTENT.spells).filter((s) => s.effects.some((e) => e.kind === 'interrupt'));
    const counters = interrupts.filter((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup).counter);
    expect(counters.map((s) => s.name)).toEqual(['Counterspell', 'Counterspell', 'Counterspell', 'Counterspell']);
    expect(counters.every((s) => s.school === 'arcane')).toBe(true);
    expect(fxOf('Mage', 'Counterspell')).toMatchObject({ family: 'strike', school: 'arcane', counter: true });
    expect(fxOf('Voleur', 'Kick').counter).toBeUndefined();
    expect(fxOf('Guerrier', 'Shield Bash').counter).toBeUndefined();
    expect(fxOf('Chaman', 'Earth Shock').counter).toBeUndefined();
  });

  it('a taunt flashes white on its target, Charge lands its stun, forms, summons and conjurings draw nothing', () => {
    expect(fxOf('Guerrier', 'Taunt')).toMatchObject({ family: 'strike', school: 'physical' });
    expect(fxOf('npc:1196', 'Growl')).toMatchObject({ family: 'strike', school: 'physical' });
    expect(fxOf('Guerrier', 'Charge').family).toBe('afflict');
    expect(fxOf('Guerrier', 'Bloodrage').family).toBe('buff');
    expect(fxOf('Druide', 'Bear Form').family).toBe('none');
    // (The mage's conjurings are a cast with a hand of their own, `utility: 'conjure'`; the warlock's stones are not drawn.)
    expect(fxOf('Mage', 'Conjure Food')).toMatchObject({ family: 'buff', utility: 'conjure' });
    expect(fxOf('Démoniste', 'Create Healthstone').family).toBe('none');
    expect(fxOf('Voleur', 'Stealth').family).toBe('none');
    for (const s of ['Summon Imp', 'Summon Voidwalker', 'Summon Succubus', 'Summon Felhunter']) expect(fxOf('Démoniste', s).family, s).toBe('none');
  });

  it('the shaman’s fire and frost: Flame Shock crackles (the monsters’ too), Frost Shock and Frostbrand’s attack strike in frost, Elemental Mastery and the imbues swirl a ward', () => {
    const of = (id: number, kind: 'cast' | 'hit' = 'cast'): ReturnType<typeof spellFx> => spellFx(CONTENT.spells[id], { kind }, caster('cast'), lookup);
    // Flame Shock: every rank of the class and the monsters' own copies (no line: the name says it), an instant strike with no missile.
    for (const id of [8050, 8052, 10448, 13729, 15039, 22423]) expect(of(id, 'hit'), String(id)).toMatchObject({ family: 'strike', school: 'fire', look: 'flameshock' });
    for (const id of [8056, 10473, 12548, 15089]) expect(of(id, 'hit'), String(id)).toMatchObject({ family: 'strike', school: 'frost' });
    expect(of(8056, 'hit').look).toBeUndefined();
    // Frostbrand's proc is a plain instant frost blow (it has the frost impact, with no flag of its own).
    expect(of(8034, 'hit')).toMatchObject({ family: 'strike', school: 'frost' });
    // Elemental Mastery is nature in the data and a fire spell in the client (the fire precast, the fire ward).
    expect(of(16166)).toMatchObject({ family: 'buff', school: 'fire', look: 'fireward' });
    expect(of(8024)).toMatchObject({ family: 'buff', school: 'fire', look: 'fireward' });
    expect(of(8033)).toMatchObject({ family: 'buff', school: 'frost', look: 'frostward' });
    // The nature imbues have no ward of their own.
    for (const id of [8017, 8232]) expect(['fireward', 'frostward'], String(id)).not.toContain(of(id).look);
  });

  it('the shaman’s nature: Earth Shock (the monsters’ copies too) and Nature’s Swiftness jolt, the imbues have their own look, the waves are nature heals', () => {
    const of = (id: number, kind: 'cast' | 'hit' | 'heal' = 'cast'): ReturnType<typeof spellFx> => spellFx(CONTENT.spells[id], { kind }, caster('cast'), lookup);
    // Earth Shock: every rank of the class and the monsters' own copies, an instant nature strike.
    for (const id of [8042, 8044, 10414, 13281, 13728, 15501]) expect(of(id, 'hit'), String(id)).toMatchObject({ family: 'strike', school: 'nature', look: 'earthshock' });
    // Nature's Swiftness is physical in the data and a nature spell in the client (the nature hand, the chest burst on the caster: the druid's `swiftness`, one model).
    expect(of(16188)).toMatchObject({ family: 'buff', school: 'nature', look: 'swiftness' });
    // The imbues: a buff of the nature school that has no aura to land, each with its own look.
    for (const id of [8017, 8018, 16316]) expect(of(id), String(id)).toMatchObject({ family: 'buff', school: 'nature', look: 'rockbiter' });
    for (const id of [8232, 10486]) expect(of(id), String(id)).toMatchObject({ family: 'buff', school: 'nature', look: 'windfury' });
    // The waves are direct heals of the nature school (the director lands a nature heal as the restoring light), no look of their own; the priest's and the paladin's stay holy.
    for (const id of [331, 8004, 10468]) expect(of(id, 'heal'), String(id)).toMatchObject({ family: 'heal', school: 'nature' });
    expect(of(331, 'heal').look).toBeUndefined();
    for (const id of [635, 2061]) expect(of(id, 'heal').school, String(id)).toBe('holy');
  });

  it('the shaman’s totems: a summon is a drop (the pose and the icon, no light at the hand), what a totem casts has the look the client gives it', () => {
    const book = CONTENT.classSpells['Chaman'];
    /** The look of what a totem line's last rank casts: its own spell, then what it triggers each period. */
    const looksOf = (name: string): Array<TotemLook | undefined> => {
      const l = book.lines.find((x) => x.line === name)!;
      const summon = CONTENT.spells[l.ranks[l.ranks.length - 1].id];
      const e = summon.effects.find((x) => x.kind === 'summon');
      const ts = e && e.kind === 'summon' && e.totemSpell != null ? CONTENT.spells[e.totemSpell] : undefined;
      const trig = ts?.effects.find((x) => x.kind === 'aura' && x.aura === 'periodicTrigger');
      return [totemFx(ts), totemFx(trig && trig.kind === 'aura' && trig.spell != null ? CONTENT.spells[trig.spell] : undefined)];
    };
    const totems = book.lines.filter((l) => CONTENT.spells[l.ranks[0].id].effects.some((e) => e.kind === 'summon' && e.what === 'totem'));
    expect(totems.length).toBe(23);
    for (const l of totems) {
      for (const r of l.ranks) {
        const fx = spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup);
        expect(fx, `${l.line} r${r.rank}`).toMatchObject({ family: 'buff', drop: true });
        // The summon itself has no look of a totem's: it is the plant.
        expect(totemFx(CONTENT.spells[r.id]), `${l.line} r${r.rank}`).toBeUndefined();
      }
    }
    // The buffs and Healing Stream glow gold on the party, Mana Spring blue, Mana Tide is a whirl.
    for (const n of ['Strength of Earth Totem', 'Stoneskin Totem', 'Healing Stream Totem', 'Frost Resistance Totem', 'Fire Resistance Totem', 'Nature Resistance Totem', 'Windwall Totem', 'Grace of Air Totem', 'Tranquil Air Totem']) expect(looksOf(n)[0], n).toBe('gold');
    expect(looksOf('Mana Spring Totem')[0]).toBe('blue');
    expect(looksOf('Mana Tide Totem')[0]).toBe('tide');
    // The pulses round the totem: Fire Nova (10 yd) rings, Magma (8 yd) burns each foe it reaches, Earthbind slows.
    expect(looksOf('Fire Nova Totem')[1]).toBe('nova');
    expect(looksOf('Magma Totem')[1]).toBe('magma');
    expect(looksOf('Earthbind Totem')[1]).toBe('bind');
    // The client plays nothing for these: a missile (Searing), a threat pulse, the dispels, the weapon enchants, the magnet, Sentry.
    for (const n of ['Searing Totem', 'Stoneclaw Totem', 'Tremor Totem', 'Poison Cleansing Totem', 'Disease Cleansing Totem', 'Grounding Totem', 'Windfury Totem', 'Flametongue Totem', 'Sentry Totem']) expect(looksOf(n), n).toEqual([undefined, undefined]);
  });

  describe('the warrior’s spells wear the client’s own pictures: flags from the data, by line for the rest', () => {
    const melee = caster('melee');
    const W = (name: string, kind: 'cast' | 'hit' | 'gain' = 'hit'): SpellFx => fxOf('Guerrier', name, kind, melee);
    /** The names of every spell of the world (monsters' and classes') the rule gives `pick` to, and how many spells that is. */
    const caught = (pick: (fx: SpellFx) => unknown, kind: 'cast' | 'hit' | 'gain' = 'cast'): { names: string[]; n: number } => {
      const hit = Object.values(CONTENT.spells).filter((s) => pick(spellFx(s, { kind }, melee, lookup)));
      return { names: [...new Set(hit.map((s) => s.line || s.name))].sort(), n: hit.length };
    };

    it('four blows land Decisive Strike’s ring, three the blood burst (Execute burns both hands), and the rest their own pop, by line', () => {
      for (const l of ['Heroic Strike', 'Mortal Strike', 'Overpower', 'Revenge']) expect(W(l).blow, l).toBe('decisive');
      for (const l of ['Rend', 'Execute']) expect(W(l).blow, l).toBe('blood');
      // (Bloodthirst's burst is lighter still, the owner, 2026-11-25.)
      expect(W('Bloodthirst').blow).toBe('thirst');
      expect(W('Execute').hands).toBe(true);
      expect(W('Rend', 'cast')).toMatchObject({ family: 'slash', blow: 'blood', bleed: true });
      expect(W('Cleave').blow).toBe('cleave');
      expect(W('Slam').blow).toBe('slam');
      expect(W('Shield Bash').blow).toBe('bash');
      expect(W('Shield Slam').blow).toBe('bash');
      // Another class's blow keeps the steel one.
      expect(fxOf('Voleur', 'Sinister Strike', 'hit', melee).blow).toBeUndefined();
      expect(fxOf('Voleur', 'Kick', 'hit', melee).blow).toBeUndefined();
    });

    it('the data finds the armor debuff (its cracks stay), the disarm and the leg wound, and the monsters’ own of the same shape', () => {
      expect(W('Sunder Armor', 'cast')).toMatchObject({ family: 'slash', blow: 'sunder', mark: 'crack' });
      expect(W('Disarm', 'cast')).toMatchObject({ family: 'slash', blow: 'disarm' });
      expect(W('Hamstring')).toMatchObject({ family: 'slash', blow: 'maim' });
      const sunder = caught((fx) => fx.blow === 'sunder');
      expect(sunder.names).toContain('Sunder Armor');
      expect(sunder.names).toContain('Cleave Armor');
      expect(sunder.n).toBeLessThanOrEqual(15);
      expect(caught((fx) => fx.blow === 'disarm').names).toEqual(['Disarm', 'Riposte']);
      expect(caught((fx) => fx.blow === 'maim').names).toEqual(['Hamstring', 'Wing Clip']);
      // A weakness that deals blows too (Mortal Strike's healing) is not an armor debuff.
      expect(W('Mortal Strike').blow).toBe('decisive');
    });

    it('Thunder Clap is a shockwave with its sparks and the slowed ground, a physical burst with a slow only', () => {
      expect(W('Thunder Clap')).toMatchObject({ family: 'nova', aoe: true, thunder: true, slows: true });
      expect(W('Whirlwind')).toMatchObject({ family: 'nova', whirl: true });
      expect(W('Whirlwind').thunder).toBeUndefined();
      const clap = caught((fx) => fx.thunder);
      expect(clap.names.every((n) => /^Thunder\s?clap$/i.test(n)), clap.names.join()).toBe(true);
      // The mage's Blast Wave slows too, but in frost: its own nova.
      expect(fxOf('Mage', 'Blast Wave', 'hit').thunder).toBeUndefined();
    });

    it('the shouts: Battle Shout’s waves round its caster, the weakening shouts’ blue crescents and marks on each enemy', () => {
      expect(W('Battle Shout', 'cast')).toMatchObject({ family: 'buff', rally: true });
      expect(caught((fx) => fx.rally, 'cast').names).toEqual(['Battle Shout']);
      expect(W('Demoralizing Shout', 'cast')).toMatchObject({ family: 'nova', shout: true, shoutMark: 'demo' });
      expect(W('Piercing Howl', 'cast')).toMatchObject({ family: 'nova', shout: true, shoutMark: 'howl', slows: true });
      expect(W('Demoralizing Shout', 'cast').slows).toBeUndefined();
      const demo = caught((fx) => fx.shoutMark === 'demo', 'cast');
      expect(demo.names).toEqual(['Demoralizing Roar', 'Demoralizing Shout']);
      // A shout that only frightens keeps the old red burst: nothing blue, no mark.
      const fear = Object.values(CONTENT.spells).find((s) => s.name === 'Intimidating Shout')!;
      expect(spellFx(fear, { kind: 'cast' }, melee, lookup)).toMatchObject({ family: 'nova', shout: true });
      expect(spellFx(fear, { kind: 'cast' }, melee, lookup).shoutMark).toBeUndefined();
    });

    it('Charge runs at its target and stuns with the client’s cyan swirl, as Concussion Blow does; a taunt is its spikes', () => {
      // (Every stun holds the client's swirl, the paladin's rule: Charge Stun's by its `stun` mark, Concussion Blow's by the `:stun` mark of a blow that stuns.)
      expect(W('Charge', 'cast')).toMatchObject({ family: 'afflict', charge: true });
      expect(spellFx(CONTENT.spells[7922], { kind: 'gain' }, melee, lookup)).toMatchObject({ family: 'afflict', mark: 'stun' });
      expect(W('Concussion Blow', 'gain')).toMatchObject({ family: 'slash', blow: 'slam' });
      expect(stuns(CONTENT.spells[CONTENT.classSpells['Guerrier'].lines.find((l) => l.line === 'Concussion Blow')!.ranks[0].id])).toBe(true);
      expect(fxOf('Paladin', 'Hammer of Justice').mark).toBe('stun');
      expect(W('Taunt', 'cast').taunt).toBe(true);
      expect(fxOf('Druide', 'Growl', 'cast', melee).taunt).toBe(true);
    });

    it('a stance is an icon over the head; the druid’s forms and the rogue’s Stealth have none', () => {
      expect(W('Battle Stance', 'cast')).toMatchObject({ family: 'none', stance: 'battle' });
      expect(W('Defensive Stance', 'cast')).toMatchObject({ family: 'none', stance: 'defensive' });
      expect(W('Berserker Stance', 'cast')).toMatchObject({ family: 'none', stance: 'berserker' });
      expect(caught((fx) => fx.stance, 'cast').names).toEqual(['Battle Stance', 'Berserk', 'Berserker Stance', 'Defensive Stance']);
      expect(fxOf('Druide', 'Bear Form', 'cast', melee).stance).toBeUndefined();
      expect(fxOf('Voleur', 'Stealth', 'cast', melee).stance).toBeUndefined();
    });

    it('the self buffs: the wall, the shell, the last stand, the sweeping hands, the rages — by what their aura is, the rages by line', () => {
      expect(W('Shield Wall', 'cast')).toMatchObject({ family: 'buff', self: 'wall' });
      expect(W('Shield Block', 'cast')).toMatchObject({ family: 'buff', self: 'block' });
      expect(W('Last Stand', 'cast')).toMatchObject({ family: 'buff', self: 'laststand' });
      expect(W('Sweeping Strikes', 'cast')).toMatchObject({ family: 'buff', self: 'sweeping' });
      expect(W('Bloodrage', 'cast')).toMatchObject({ family: 'buff', self: 'bloodrage' });
      expect(W('Berserker Rage', 'cast')).toMatchObject({ family: 'buff', self: 'bloodrage' });
      expect(W('Death Wish', 'cast')).toMatchObject({ family: 'buff', self: 'deathwish' });
      // (The Turtle's Shell Shield, a hunter pet's line since issue #225, takes less damage as Shield Wall does: the same wall.)
      expect(caught((fx) => fx.self === 'wall', 'cast').names).toEqual(["Blazerunner's Aura", 'Membrane of Viscidus', 'Shell Shield', 'Shield Wall']);
      expect(caught((fx) => fx.self === 'laststand', 'cast').names).toEqual(['Last Stand']);
      expect(caught((fx) => fx.self === 'sweeping', 'cast').names).toEqual(['Sweeping Strikes']);
      // The paladin's Holy Shield blocks in holy: not the shell.
      expect(fxOf('Paladin', 'Holy Shield', 'cast').self).toBeUndefined();
      // The aura of Bloodrage's trigger is the rage too, so its red hands last as long as it.
      expect(holdsAura(spellFx(CONTENT.spells[29131], { kind: 'gain' }, melee, lookup))).toBe(true);
      expect(holdsAura(W('Death Wish', 'gain'))).toBe(true);
      expect(holdsAura(W('Shield Wall', 'gain'))).toBe(false);
      expect(holdsAura(W('Sunder Armor', 'gain'))).toBe(true);
      expect(holdsAura(W('Rend', 'gain'))).toBe(false);
    });
  });

  it('every line a rotation plays draws something', () => {
    for (const [cls, book] of Object.entries(CONTENT.classSpells)) {
      for (const l of book.lines) {
        if (!onBar(CONTENT, cls, l.line)) continue;
        const fx = spellFx(CONTENT.spells[l.ranks[0].id], { kind: 'cast' }, caster('cast'), lookup);
        expect(fx.family, `${cls} ${l.line}`).not.toBe('none');
        expect(fx.icon, `${cls} ${l.line}`).toBeTruthy();
      }
    }
  });
});

describe('the warlock’s lines carry the flags the director draws them by (a class line, a monster’s spell of the kind, one that has none)', () => {
  const monster = (name: string) => spellFx(Object.values(CONTENT.spells).find((s) => s.name === name)!, { kind: 'cast' }, caster('cast'), lookup);

  it('a drain is a funnel in what it takes: life, mana, a soul by line; Health Funnel flows to the pet', () => {
    expect(fxOf('Démoniste', 'Drain Life').funnel).toBe('life');
    expect(monster('Drain Life').funnel).toBe('life');
    expect(fxOf('Démoniste', 'Drain Mana').funnel).toBe('mana');
    expect(fxOf('Démoniste', 'Drain Soul')).toMatchObject({ family: 'drain', funnel: 'soul' });
    expect(fxOf('Démoniste', 'Health Funnel')).toMatchObject({ family: 'stream', stream: 'give', funnel: 'life' });
    expect(monster('Health Funnel').funnel).toBe('life');
    // Mind Flay flays, Mend Pet gives nature's: neither is a funnel.
    for (const [c, l] of [['Prêtre', 'Mind Flay'], ['Chasseur', 'Mend Pet']] as const) expect(fxOf(c, l).funnel, l).toBeUndefined();
  });

  it('a fire strike with a damage over time burns its target: Immolate, Flame Shock, a monster’s; not a bolt, not a plain strike', () => {
    expect(fxOf('Démoniste', 'Immolate')).toMatchObject({ family: 'strike', school: 'fire', burn: true, look: 'immolate' });
    expect(fxOf('Chaman', 'Flame Shock')).toMatchObject({ family: 'strike', burn: true });
    expect(fxOf('Chaman', 'Flame Shock').look).toBe('flameshock');
    expect(monster('Searing Flames').burn).toBe(true);
    for (const [c, l] of [['Démoniste', 'Searing Pain'], ['Mage', 'Fire Blast'], ['Mage', 'Fireball']] as const) expect(fxOf(c, l).burn, l).toBeUndefined();
  });

  it('a tap is a buff of its own kind, a shadow armor a skin; the other shadow buffs are neither', () => {
    expect(fxOf('Démoniste', 'Life Tap').tap).toBe('life');
    expect(fxOf('Démoniste', 'Dark Pact').tap).toBe('pact');
    expect(fxOf('Démoniste', 'Demon Skin').skin).toBe(true);
    expect(monster('Demon Armor').skin).toBe(true);
    for (const [c, l] of [['Démoniste', 'Create Soulstone'], ['Prêtre', 'Fade'], ['Mage', 'Frost Armor'], ['Prêtre', 'Inner Fire']] as const) {
      expect(fxOf(c, l).skin, l).toBeUndefined();
      expect(fxOf(c, l).tap, l).toBeUndefined();
    }
  });

  it('the lines a warlock’s drawing is chosen by, and the spells that share the name', () => {
    const looks: Array<[string, string, string]> = [
      ['Curse of Agony', 'agony', 'afflict'], ['Curse of Weakness', 'weakness', 'afflict'], ['Curse of Exhaustion', 'exhaustion', 'afflict'], ['Curse of the Elements', 'elements', 'afflict'],
      ['Amplify Curse', 'amplify', 'buff'], ['Death Coil', 'coil', 'bolt'], ['Soul Fire', 'soulfire', 'bolt'],
      ['Searing Pain', 'searing', 'strike'], ['Conflagrate', 'conflagrate', 'strike'], ['Shadowburn', 'shadowburn', 'strike'], ['Immolate', 'immolate', 'strike'],
    ];
    for (const [line, look, family] of looks) expect(fxOf('Démoniste', line), line).toMatchObject({ family, look });
    expect(fxOf('Démoniste', 'Corruption').mark).toBe('plague');
    expect(fxOf('Démoniste', 'Siphon Life').mark).toBe('plague');
    expect(monster('Corruption').mark).toBe('plague');
    expect(monster('Curse of Agony').look).toBe('agony');
    // Shadow Bolt is a rule (a bolt of the shadow school), not a line: it carries no look.
    expect(fxOf('Démoniste', 'Shadow Bolt').look).toBeUndefined();
    expect(fxOf('Prêtre', 'Shadow Word: Pain').mark).toBe('dot');
  });
  it('the paladin’s flags: the lines a drawing is chosen by, the data rules, and the spells that share the names', () => {
    const pal = caster('melee');
    const paladin = { ...pal, id: 'Paladin' };
    const of = (l: string, c: FxCaster = paladin) => fxOf('Paladin', l, 'cast', c);
    const looks: Array<[string, string]> = [
      ['Judgement', 'judgement'], ['Holy Light', 'holylight'], ['Lay on Hands', 'layonhands'], ['Divine Favor', 'favor'], ['Hammer of Justice', 'justice'], ['Seal of Command', 'command'],
      ['Blessing of Might', 'might'], ['Blessing of Wisdom', 'wisdom'], ['Blessing of Kings', 'wisdom'], ['Blessing of Sanctuary', 'sanctuary'], ['Blessing of Protection', 'protection'], ['Righteous Fury', 'righteous'],
    ];
    for (const [line, look] of looks) expect(of(line), line).toMatchObject({ look });
    // The data's rules: a seal, a permanent party aura of holy magic, a shield raised in the holy school, a hard stun, Repentance's hold.
    for (const l of ['Seal of Righteousness', 'Seal of the Crusader', 'Seal of Command']) expect(of(l).seal, l).toBe(true);
    for (const [l, aura] of [['Devotion Aura', 'devotion'], ['Retribution Aura', 'retribution'], ['Sanctity Aura', 'sanctity']] as const) expect(of(l).aura, l).toBe(aura);
    expect(of('Holy Shield').bulwark).toBe(true);
    expect(fxOf('Guerrier', 'Shield Block').bulwark).toBeUndefined();
    expect(of('Hammer of Justice').mark).toBe('stun');
    expect(of('Repentance').mark).toBe('incapacitate');
    expect(fxOf('Mage', 'Polymorph').mark).toBe('morph');
    expect(fxOf('Chasseur', 'Trueshot Aura').aura).toBeUndefined();
    expect(of('Judgement')).not.toHaveProperty('hammer');
    // The holy hand is the paladin's alone, by the caster: a priest, a monster and the hero's other spells have none.
    expect(of('Flash of Light').hand).toBe('low');
    expect(of('Consecration').hand).toBe('high');
    expect(of('Divine Favor').hand).toBe('magic');
    expect(of('Blessing of Might', caster('cast')).hand).toBeUndefined();
    expect(monster('Holy Light').hand).toBeUndefined();
    expect(monster('Holy Light').look).toBe('holylight');
    expect(of('Hammer of Wrath')).toMatchObject({ family: 'shot', shape: 'hammer' });
  });
});

describe('the druid’s spells, from the client’s own models', () => {
  /** A creature’s spell of that name (no line): a bear’s Maul, a boss’s Enrage. */
  const monster = (name: string) => spellFx(Object.values(CONTENT.spells).find((s) => s.name === name && !s.line)!, { kind: 'cast' }, caster('cast'), lookup);
  it('the lines a druid’s drawing is chosen by, and the spells that share the name', () => {
    const looks: Array<[string, string, string]> = [
      ['Wrath', 'wrath', 'bolt'], ['Moonfire', 'moonfire', 'sky'], ['Starfire', 'starfire', 'sky'], ['Mark of the Wild', 'wild', 'buff'], ["Nature's Grasp", 'wild', 'buff'], ['Thorns', 'thorns', 'buff'],
      ['Innervate', 'touch', 'buff'], ['Omen of Clarity', 'swiftness', 'buff'], ["Nature's Swiftness", 'swiftness', 'buff'], ['Tranquility', 'tranquility', 'buff'],
      ['Faerie Fire', 'faerie', 'afflict'], ['Faerie Fire (Feral)', 'faerie', 'afflict'], ['Insect Swarm', 'swarm', 'afflict'], ['Feral Charge', 'charge', 'afflict'],
      ['Claw', 'claw', 'slash'], ['Shred', 'shred', 'slash'], ['Ravage', 'ravage', 'slash'], ['Rake', 'rake', 'slash'], ['Rip', 'rip', 'slash'], ['Swipe', 'swipe', 'slash'], ['Maul', 'maul', 'slash'],
      ['Ferocious Bite', 'bite', 'slash'], ['Bash', 'bash', 'slash'], ['Pounce', 'pounce', 'slash'], ['Growl', 'growl', 'strike'], ['Demoralizing Roar', 'roar', 'nova'],
      ["Tiger's Fury", 'fury', 'buff'], ['Enrage', 'enrage', 'buff'],
    ];
    for (const [line, look, family] of looks) expect(fxOf('Druide', line), line).toMatchObject({ family, look });
    // Not a rule but a line: the healing, the heals over time and the forms carry no look (the data says them).
    for (const l of ['Healing Touch', 'Regrowth', 'Swiftmend', 'Rejuvenation', 'Rebirth']) expect(fxOf('Druide', l).look, l).toBeUndefined();
    // The shaman’s Nature’s Swiftness and the creatures that bear a druid spell’s name are drawn the same: a pet’s Claw and Growl, a bear’s Maul, a cat’s Rake.
    expect(fxOf('Chaman', "Nature's Swiftness").look).toBe('swiftness');
    for (const [name, look] of [['Maul', 'maul'], ['Rake', 'rake'], ['Thorns', 'thorns'], ['Moonfire', 'moonfire'], ['Wrath', 'wrath']] as const) expect(monster(name).look, name).toBe(look);
    // A boss’s Enrage is a frenzy, not the druid’s; a nature spit or poison bolt is not Wrath.
    expect(monster('Enrage').look).toBeUndefined();
    expect(monster('Enrage').hold).toBeUndefined();
    for (const n of ['Venom Spit', 'Poison Bolt']) expect(monster(n).look, n).toBeUndefined();
  });

  it('what is held on a body: Thorns, Tiger’s Fury, Enrage and the stuns; a direct heal that leaves a heal over time (Regrowth) holds its leaves', () => {
    for (const l of ['Thorns', "Tiger's Fury", 'Enrage']) expect(fxOf('Druide', l).hold, l).toBe(true);
    // Bash's and Pounce's stuns are held as every stun is (a `stun` mark, or the `:stun` mark render/combat.ts gives a blow that stuns), so not by line: one swirl.
    for (const l of ['Bash', 'Pounce']) expect(fxOf('Druide', l).hold, l).toBeUndefined();
    for (const l of ['Mark of the Wild', 'Claw', 'Growl', 'Faerie Fire', 'Healing Touch']) expect(fxOf('Druide', l).hold, l).toBeUndefined();
    expect(fxOf('Druide', 'Regrowth').hot).toBe(true);
    for (const [c, l] of [['Druide', 'Healing Touch'], ['Druide', 'Swiftmend'], ['Chaman', 'Healing Wave'], ['Prêtre', 'Renew'], ['Prêtre', 'Flash Heal']] as const) expect(fxOf(c, l).hot, l).toBeUndefined();
    // Rejuvenation is a ward, a heal over time alone.
    expect(fxOf('Druide', 'Rejuvenation')).toMatchObject({ family: 'ward', school: 'nature' });
  });
});

describe('the priest’s lines carry the flags the director draws them by (a class line, a monster’s spell of the kind, one that has none)', () => {
  const priest: FxCaster = { look: look('cast', 'holy'), id: 'Prêtre' };
  const lookup2 = (id: number) => CONTENT.spells[id];
  const lineOf = (name: string, c: FxCaster = caster('cast')) => spellFx(line('Prêtre', name), { kind: 'cast' }, c, lookup2);
  const named = (name: string): SpellDef[] => Object.values(CONTENT.spells).filter((s) => s.name === name);
  const monster = (name: string): SpellFx[] => named(name).map((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2));

  it('the lines the data cannot tell from their neighbours are chosen by name: Smite, the four heals, Renew, the buffs, Mind Blast, Shadow Word: Pain, the scream', () => {
    const looks: Array<[string, SpellFx['look'], SpellFx['family']]> = [
      ['Smite', 'smite', 'strike'], ['Holy Fire', 'holyfire', 'sky'], ['Lesser Heal', 'lesserheal', 'heal'], ['Heal', 'heal', 'heal'], ['Greater Heal', 'greaterheal', 'heal'], ['Flash Heal', 'flashheal', 'heal'],
      ['Renew', 'renew', 'ward'], ['Power Word: Shield', 'pwshield', 'ward'], ['Power Word: Fortitude', 'fortitude', 'buff'], ['Divine Spirit', 'spirit', 'buff'], ['Inner Fire', 'innerfire', 'buff'],
      ['Power Infusion', 'infusion', 'buff'], ['Inner Focus', 'focus', 'buff'], ['Mind Blast', 'shadowburn', 'strike'], ['Shadow Word: Pain', 'pain', 'afflict'], ['Psychic Scream', 'scream', 'nova'],
    ];
    for (const [name, lk, family] of looks) expect(lineOf(name), name).toMatchObject({ family, look: lk });
    // The spells of monsters of the same names wear them, the others of the same family do not.
    for (const name of ['Smite', 'Holy Smite']) for (const fx of monster(name)) expect(fx.look, name).toBe('smite');
    for (const name of ['Heal', 'Flash Heal', 'Renew', 'Power Word: Shield', 'Shadow Word: Pain', 'Mind Blast', 'Psychic Scream', 'Holy Fire']) for (const fx of monster(name)) expect(fx.look, name).toBeTruthy();
    // Exorcism, Holy Shock and Holy Wrath strike with the light alone (the client draws them otherwise); the potions' hour-long absorbs and the
    // other holy heals over time are no Power Word: Shield and no Renew.
    for (const name of ['Exorcism', 'Holy Shock', 'Holy Wrath', 'Holy Protection', 'Flow of the Northspring', 'Blessed Recovery']) for (const fx of monster(name)) expect(fx.look, name).toBeUndefined();
    // The monsters' own Fade (a fear and a speed, id 20672) is not the priest's.
    expect(spellFx(CONTENT.spells[20672], { kind: 'cast' }, caster('cast'), lookup2).veil).toBeUndefined();
    expect(lineOf('Fade').veil).toBe('fade');
  });

  it('Holy Nova is a dome, the only holy burst of damage with no cone; a shout and the other novas are not', () => {
    expect(lineOf('Holy Nova')).toMatchObject({ family: 'nova', school: 'holy', aoe: true, dome: true });
    const domes = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2).dome);
    expect(domes.length).toBeGreaterThan(5);
    for (const s of domes) expect(s.name, String(s.id)).toBe('Holy Nova');
    expect(lineOf('Psychic Scream').dome).toBeUndefined();
  });

  it('a heal for the whole party is a mass heal, the potion’s is not: Prayer of Healing', () => {
    expect(lineOf('Prayer of Healing')).toMatchObject({ family: 'heal', aoe: true, mass: true });
    expect(monster('Prayer of Healing').every((fx) => fx.mass)).toBe(true);
    expect(spellFx(undefined, { kind: 'heal' }, caster('cast'))).toMatchObject({ family: 'heal', aoe: true });
    expect(spellFx(undefined, { kind: 'heal' }, caster('cast')).mass).toBeUndefined();
    expect(lineOf('Lesser Heal').mass).toBeUndefined();
  });

  it('a fear is a mark of its own: Psychic Scream (a shout), the warlock’s Fear, the warrior’s Intimidating Shout and the roars; not Turn Undead, not a bolt', () => {
    expect(lineOf('Psychic Scream')).toMatchObject({ family: 'nova', shout: true, mark: 'fear' });
    // The warlock's Fear is a line of the book since issue #139 (three ranks: 5782, 6213, 6215); the monsters' of the name are the four spells with no line, and every one that is no shout is an `afflict`.
    const fears = named('Fear');
    expect(fears.filter((s) => s.line === 'Fear').map((s) => s.id)).toEqual([5782, 6213, 6215]);
    expect(line('Démoniste', 'Fear').id).toBe(5782);
    expect(fears.filter((s) => !s.line)).toHaveLength(6);
    const afflictMarks = (list: SpellDef[]) => list.map((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2)).filter((fx) => fx.family === 'afflict').map((fx) => fx.mark);
    expect(afflictMarks(fears.filter((s) => s.line === 'Fear'))).toEqual(['fear', 'fear', 'fear']);
    expect(afflictMarks(fears.filter((s) => !s.line))).toEqual(['fear', 'fear', 'fear']);
    expect(monster('Fear').filter((fx) => fx.family === 'afflict').map((fx) => fx.mark)).toEqual(['fear', 'fear', 'fear', 'fear', 'fear', 'fear']);
    expect(spellFx(CONTENT.spells[5246], { kind: 'cast' }, caster('cast'), lookup2)).toMatchObject({ family: 'nova', shout: true, mark: 'fear' });
    for (const s of monster('Terrifying Roar')) expect(s.mark).toBe('fear');
    expect(spellFx(CONTENT.spells[19725], { kind: 'cast' }, caster('cast'), lookup2).mark).not.toBe('fear');
    expect(spellFx(line('Démoniste', 'Death Coil'), { kind: 'cast' }, caster('cast'), lookup2).mark).toBeUndefined();
    // Every fear the world has: an aura `fear` on an enemy, of the shadow school or a weapon's, that deals nothing at once or is a shout.
    const fearing = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2).mark === 'fear');
    expect(fearing.length).toBeGreaterThan(15);
    for (const s of fearing) {
      expect(['shadow', 'physical'], s.name).toContain(s.school);
      expect(s.effects.some((e) => e.kind === 'aura' && e.aura === 'fear'), s.name).toBe(true);
    }
  });

  it('a silence of the shadow school is the breath held at the mouth: the priest’s and a monster’s Spell Lock; the weapons’ and the other schools’ are not', () => {
    expect(lineOf('Silence')).toMatchObject({ family: 'afflict', mark: 'silence' });
    expect(monster('Spell Lock').filter((fx) => fx.family === 'afflict').map((fx) => fx.mark)).toEqual(['silence']);
    for (const name of ['Kick - Silenced', 'Shield Bash - Silenced', 'Counterspell - Silenced']) for (const fx of monster(name)) expect(fx.mark, name).not.toBe('silence');
    for (const fx of monster('Silence')) if (fx.family === 'afflict') expect(fx.mark === 'silence', 'a nature Silence').toBe(fx.school === 'shadow');
  });

  it('Vampiric Embrace carries its flag from its aura; Mana Burn its look from its power burn of mana; Fade and Shadowform their veil', () => {
    expect(lineOf('Vampiric Embrace')).toMatchObject({ family: 'afflict', embrace: true });
    expect(Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2).embrace).map((s) => s.name)).toEqual(['Vampiric Embrace']);
    expect(lineOf('Mana Burn')).toMatchObject({ family: 'strike', look: 'manaburn' });
    expect(monster('Mana Burn').every((fx) => fx.look === 'manaburn')).toBe(true);
    // The other burns of power (a frost burn, Wilt, the weapons' Disrupting Shout) are no Mana Burn.
    for (const name of ['Chains of Ice', 'Wilt', 'Disrupting Shout']) for (const fx of monster(name)) expect(fx.look, name).toBeUndefined();
    expect(lineOf('Fade')).toMatchObject({ family: 'buff', veil: 'fade' });
    expect(lineOf('Shadowform')).toMatchObject({ family: 'buff', veil: 'shadow' });
    // The data gives exactly these spells a veil: six ranks of Fade and the one Shadowform with a school to shut, and the three ranks of Evasion (its line gives the veil: the body is half transparent while it lasts).
    const veiled = Object.values(CONTENT.spells).filter((s) => spellFx(s, { kind: 'cast' }, caster('cast'), lookup2).veil);
    expect(veiled.map((s) => s.name).sort()).toEqual(['Evasion', 'Evasion', 'Evasion', 'Fade', 'Fade', 'Fade', 'Fade', 'Fade', 'Fade', 'Shadowform']);
  });

  it('Mind Flay is a shadow flay (the funnel’s rope): every flay of the shadow school is Mind Flay’s', () => {
    expect(lineOf('Mind Flay')).toMatchObject({ family: 'stream', stream: 'flay', school: 'shadow' });
    const flays = Object.values(CONTENT.spells).filter((s) => { const fx = spellFx(s, { kind: 'cast' }, caster('cast'), lookup2); return fx.family === 'stream' && fx.stream === 'flay' && fx.school === 'shadow'; });
    expect(flays.length).toBeGreaterThan(5);
    // (Soul Tap, 24619: the Zul'Gurub Soulflayer's 12 s shadow channel, which the 2026-12-02 re-import brought and nothing of the world casts, is drawn the same.)
    for (const s of flays) expect(['Mind Flay', 'Soul Tap'], String(s.id)).toContain(s.name);
    expect(flays.filter((s) => s.name === 'Soul Tap').map((s) => s.id)).toEqual([24619]);
  });

  it('a priest’s cast gathers the client’s own at the hand; another class’s or a monster’s keeps its school’s', () => {
    const hand = (name: string) => lineOf(name, priest).hand;
    for (const n of ['Smite', 'Lesser Heal', 'Heal', 'Greater Heal', 'Flash Heal', 'Renew', 'Power Word: Shield', 'Power Word: Fortitude', 'Inner Fire', 'Divine Spirit', 'Prayer of Healing']) expect(hand(n), n).toBe('low');
    for (const n of ['Holy Nova', 'Power Infusion']) expect(hand(n), n).toBe('high');
    expect(hand('Holy Fire')).toBe('fire');
    for (const n of ['Inner Focus', 'Fade']) expect(hand(n), n).toBe('magic');
    // The priest's shadow school gathers the shadow precast in dark blue (`dark`: shadow-hand with the priest's palette), not the warlock's green.
    for (const n of ['Shadow Word: Pain', 'Mind Blast', 'Mind Flay', 'Psychic Scream', 'Silence', 'Vampiric Embrace', 'Mana Burn', 'Shadowform']) expect(hand(n), n).toBe('dark');
    expect(lineOf('Smite').hand).toBeUndefined();
    expect(spellFx(line('Mage', 'Fireball'), { kind: 'cast' }, { look: look('cast', 'fire'), id: 'Mage' }, lookup2).hand).toBeUndefined();
  });
});

describe('the rogue’s lines: the client’s own drawings, by line', () => {
  const melee = caster('melee');
  const rogueFx = (name: string, kind: 'cast' | 'hit' | 'gain' = 'cast') => spellFx(line('Voleur', name), { kind }, melee, lookup);

  it('every line that has a client model of its own is named', () => {
    const looks: Record<string, string> = {
      'Sinister Strike': 'sinister', Backstab: 'backstab', Ambush: 'backstab', 'Ghostly Strike': 'ghostly', Hemorrhage: 'hemorrhage', Riposte: 'riposte', Eviscerate: 'eviscerate',
      Rupture: 'rupture', Garrote: 'garrote', 'Expose Armor': 'expose', 'Kidney Shot': 'kidney', 'Cheap Shot': 'cheapshot', Gouge: 'gouge', Kick: 'kick', Feint: 'feint',
      'Slice and Dice': 'slicedice', Evasion: 'evasion', 'Adrenaline Rush': 'adrenaline', 'Blade Flurry': 'flurry', 'Cold Blood': 'coldblood', 'Instant Poison': 'poison', 'Deadly Poison': 'poison',
    };
    for (const [name, look] of Object.entries(looks)) expect(rogueFx(name).look, name).toBe(look);
    // Stealth, Preparation and Premeditation have no visual in the client.
    for (const name of ['Stealth', 'Preparation', 'Premeditation']) expect(rogueFx(name).look, name).toBeUndefined();
  });

  it('only the rogue’s own lines (and the monsters’ spells of the same names) wear a rogue’s look; no other class’s line does', () => {
    const rogueLooks = new Set(CONTENT.classSpells['Voleur'].lines.map((l) => rogueFx(l.line).look).filter((x) => x !== undefined));
    for (const [cls, book] of Object.entries(CONTENT.classSpells)) {
      if (cls === 'Voleur') continue;
      for (const l of book.lines) {
        const fx = spellFx(CONTENT.spells[l.ranks[0].id], { kind: 'cast' }, caster('melee'), lookup);
        expect(fx.look === undefined || !rogueLooks.has(fx.look), `${cls} ${l.line}`).toBe(true);
      }
    }
  });

  it('the stuns hold the swirl every stun holds, the bleeds their drops, Gouge, Adrenaline Rush and Cold Blood their own loop, and the families stay as they were', () => {
    // (A blow that stuns holds the swirl under its own `:stun` mark, render/combat.ts: the line holds nothing more, or it would draw two.)
    for (const name of ['Kidney Shot', 'Cheap Shot']) {
      expect(rogueFx(name, 'gain').family, name).toBe('slash');
      expect(rogueFx(name, 'gain').hold, name).toBeUndefined();
      expect(stuns(line('Voleur', name)), name).toBe(true);
    }
    for (const name of ['Rupture', 'Garrote']) expect(rogueFx(name, 'gain'), name).toMatchObject({ family: 'slash', bleed: true, hold: true });
    for (const name of ['Gouge', 'Adrenaline Rush', 'Cold Blood']) expect(rogueFx(name, 'gain').hold, name).toBe(true);
    for (const name of ['Sinister Strike', 'Backstab', 'Eviscerate', 'Kick', 'Gouge', 'Riposte', 'Hemorrhage']) expect(rogueFx(name, 'hit').family, name).toBe('slash');
    for (const name of ['Slice and Dice', 'Evasion', 'Adrenaline Rush', 'Blade Flurry', 'Cold Blood', 'Instant Poison', 'Deadly Poison']) expect(rogueFx(name).family, name).toBe('buff');
    // The warrior's bleed and stun have no lasting loop through this: Rend, Concussion Blow, Hamstring.
    for (const name of ['Rend', 'Concussion Blow', 'Hamstring']) {
      const l = CONTENT.classSpells['Guerrier'].lines.find((x) => x.line === name);
      if (l) expect(spellFx(CONTENT.spells[l.ranks[0].id], { kind: 'gain' }, caster('melee'), lookup).hold, name).toBeUndefined();
    }
  });

  it('a monster’s spell of a rogue’s name is drawn the same', () => {
    const rogueIds = new Set(CONTENT.classSpells['Voleur'].lines.flatMap((l) => l.ranks.map((r) => r.id)));
    const others = Object.values(CONTENT.spells).filter((s) => !rogueIds.has(s.id) && ['Kick', 'Gouge', 'Backstab', 'Sinister Strike', 'Evasion', 'Feint', 'Riposte'].includes(s.line || s.name));
    for (const s of others) expect(spellFx(s, { kind: 'hit' }, undefined, lookup).look, `${s.name} (${s.id})`).toBeDefined();
  });
});

/* ---------- the hunter's self buffs (the aspects lane) ---------- */

describe('the hunter’s aspects, Rapid Fire, Trueshot Aura, Deterrence and Feign Death: the client’s own drawings, by line', () => {
  const shoot = caster('shoot', 'bow');
  const hunterFx = (name: string, kind: 'cast' | 'hit' | 'gain' = 'cast') => spellFx(line('Chasseur', name), { kind }, shoot, lookup);

  it('each line that has a client model of its own is named, and none gathers at the hand (the client has no precast for them)', () => {
    const looks: Record<string, string> = {
      'Aspect of the Hawk': 'hawk', 'Aspect of the Monkey': 'monkey', 'Aspect of the Cheetah': 'cheetah', 'Rapid Fire': 'rapidfire', 'Trueshot Aura': 'trueshot', Deterrence: 'deterrence', 'Feign Death': 'feign',
    };
    for (const [name, look] of Object.entries(looks)) {
      expect(hunterFx(name).look, name).toBe(look);
      expect(hunterFx(name).family, name).toBe('buff');
      expect(hunterFx(name).bare, name).toBe(true);
    }
  });

  it('an aspect holds nothing while it lasts (the client has no state model for it); Deterrence holds its rings; Quick Shots, the Hawk’s proc, is found by its name', () => {
    for (const name of ['Aspect of the Hawk', 'Aspect of the Monkey', 'Aspect of the Cheetah', 'Rapid Fire', 'Trueshot Aura', 'Feign Death']) expect(hunterFx(name, 'gain').hold, name).toBeUndefined();
    expect(hunterFx('Deterrence', 'gain').hold).toBe(true);
    const quick = Object.values(CONTENT.spells).filter((s) => s.name === 'Quick Shots');
    expect(quick.length).toBeGreaterThan(0);
    for (const s of quick) {
      const fx = spellFx(s, { kind: 'gain' }, shoot, lookup);
      expect(fx.look, `${s.name} (${s.id})`).toBe('quickshots');
      expect(fx.hold).toBeUndefined();
      expect(fx.bare).toBeUndefined();
    }
  });

  it('only the hunter’s own lines wear a hunter’s self-buff look; no other class’s line does, and the hunter’s other lines keep theirs', () => {
    const mine = new Set(['hawk', 'monkey', 'cheetah', 'quickshots', 'rapidfire', 'trueshot', 'deterrence', 'feign']);
    for (const [cls, book] of Object.entries(CONTENT.classSpells)) {
      for (const l of book.lines) {
        const fx = spellFx(CONTENT.spells[l.ranks[0].id], { kind: 'cast' }, shoot, lookup);
        const own = fx.look !== undefined && mine.has(fx.look);
        expect(own, `${cls} ${l.line}`).toBe(cls === 'Chasseur' && ['Aspect of the Hawk', 'Aspect of the Monkey', 'Aspect of the Cheetah', 'Rapid Fire', 'Trueshot Aura', 'Deterrence', 'Feign Death'].includes(l.line));
      }
    }
    // Hunter's Mark, Mend Pet, Bestial Wrath and the rest keep their families.
    expect(hunterFx("Hunter's Mark").bare).toBeUndefined();
  });

  it('a posture line is an aspect when it is one of the three (the hero’s own pick on the road pops its animal)', () => {
    expect(aspectOfLine('Aspect of the Hawk')).toBe('hawk');
    expect(aspectOfLine('Aspect of the Monkey')).toBe('monkey');
    expect(aspectOfLine('Aspect of the Cheetah')).toBe('cheetah');
    for (const l of ['Battle Stance', 'Moonkin Form', 'Rapid Fire', null]) expect(aspectOfLine(l), String(l)).toBeNull();
  });

  it('a spell of a hunter’s name that is not the hunter’s (a monster’s) is drawn the same', () => {
    const hunter = new Set(CONTENT.classSpells['Chasseur'].lines.flatMap((l) => l.ranks.map((r) => r.id)));
    const others = Object.values(CONTENT.spells).filter((s) => !hunter.has(s.id) && ['Aspect of the Hawk', 'Aspect of the Monkey', 'Aspect of the Cheetah', 'Rapid Fire', 'Trueshot Aura', 'Deterrence', 'Feign Death'].includes(s.line || s.name));
    for (const s of others) expect(spellFx(s, { kind: 'gain' }, undefined, lookup).look, `${s.name} (${s.id})`).toBeDefined();
  });
});

describe('the hunter’s pet, from the client’s own models', () => {
  const BEASTS = ['npc:1196', 'npc:2043', 'npc:2956', 'npc:2958', 'npc:3123'];
  const melee = caster('melee');

  it('every beast’s Bite is the Decisive Strike’s ring on the chest, its Claw and Growl the druid’s drawings', () => {
    for (const c of BEASTS) {
      expect(fxOf(c, 'Bite', 'hit', melee), c).toMatchObject({ family: 'slash', look: 'bite', blow: 'decisive' });
      expect(fxOf(c, 'Growl', 'cast', melee), c).toMatchObject({ family: 'strike', look: 'growl', taunt: true });
    }
    for (const c of BEASTS.filter((x) => CONTENT.petSpells[x].lines.some((l) => l.line === 'Claw'))) expect(fxOf(c, 'Claw', 'hit', melee), c).toMatchObject({ family: 'slash', look: 'claw' });
  });

  it('the Bite is the pet’s own: no other spell of the world bears the name, so the line catches nothing else', () => {
    const bites = Object.values(CONTENT.spells).filter((s) => s.name === 'Bite');
    expect(bites.length).toBeGreaterThan(0);
    const petIds = new Set(Object.values(CONTENT.petSpells).flatMap((p) => p.lines).filter((l) => l.line === 'Bite').flatMap((l) => l.ranks.map((r) => r.id)));
    for (const s of bites) expect(petIds.has(s.id), `spell ${s.id}`).toBe(true);
    // Ferocious Bite keeps its own look.
    expect(fxOf('Druide', 'Ferocious Bite', 'hit').look).toBe('bite');
    expect(fxOf('Druide', 'Ferocious Bite', 'hit').blow).toBeUndefined();
  });
});

describe('the hunter’s stings, Raptor Strike, Counterattack and Hunter’s Mark carry the flags the director draws them by (a class line, a monster’s spell of the kind, one that has none)', () => {
  const bow = caster('shoot', 'bow');
  const H = (name: string, kind: 'cast' | 'hit' | 'gain' = 'cast'): SpellFx => fxOf('Chasseur', name, kind, bow);
  /** The names of every spell of the world the rule gives `pick` to. */
  const caught = (pick: (fx: SpellFx) => unknown, c: FxCaster = bow): string[] => [...new Set(Object.values(CONTENT.spells).filter((s) => pick(spellFx(s, { kind: 'cast' }, c, lookup))).map((s) => s.line || s.name))].sort();

  it('the three stings are shots that wear their own missile: a damage over time, a sleep, a weakening', () => {
    expect(H('Serpent Sting')).toMatchObject({ family: 'shot', sting: 'serpent' });
    expect(H('Wyvern Sting')).toMatchObject({ family: 'shot', sting: 'wyvern' });
    expect(H('Scorpid Sting')).toMatchObject({ family: 'shot', sting: 'scorpid' });
    // The other shots, the aimed ones, the slows and the nets have none: they are not poisons.
    for (const name of ['Arcane Shot', 'Multi-Shot', 'Concussive Shot', 'Scatter Shot', 'Aimed Shot', 'Tranquilizing Shot']) expect(H(name).sting, name).toBeUndefined();
  });

  it('the rule catches the sting lines and three monsters’ shots of the kind, no other class’s spell', () => {
    expect(caught((fx) => fx.sting)).toEqual(['Parasite', 'Poisoned Shot', 'Scorpid Sting', 'Serpent Sting', 'Slowing Poison', 'Wyvern Sting']);
    // A poison that holds the cloud (a damage over time) or the Zs (a sleep): Scorpid Sting's gathering is a one-shot.
    expect(holdsAura(H('Serpent Sting'))).toBe(true);
    expect(holdsAura(H('Wyvern Sting'))).toBe(true);
    expect(holdsAura(H('Scorpid Sting'))).toBe(false);
  });

  it('Raptor Strike lands Decisive Strike’s ring, Counterattack its rings and the slowed ground under what it roots; only Counterattack is a blow that roots', () => {
    const melee = caster('melee');
    expect(fxOf('Chasseur', 'Raptor Strike', 'hit', melee)).toMatchObject({ family: 'slash', blow: 'decisive' });
    expect(fxOf('Chasseur', 'Counterattack', 'hit', melee)).toMatchObject({ family: 'slash', blow: 'counter', slows: true });
    expect(caught((fx) => fx.blow === 'counter', melee)).toEqual(['Counterattack']);
    // (Hamstring and Wing Clip keep the maim.)
    expect(fxOf('Guerrier', 'Hamstring', 'hit', melee).blow).toBe('maim');
  });

  it('Hunter’s Mark is the sigil, and no other spell is', () => {
    expect(H("Hunter's Mark")).toMatchObject({ family: 'afflict', mark: 'sigil' });
    expect(caught((fx) => fx.mark === 'sigil')).toEqual(["Hunter's Mark"]);
  });
});

describe('the mage’s areas: Blizzard’s ice storm and Blast Wave’s fire nova, by rule from the data', () => {
  const byId = (id: number, kind: 'cast' | 'hit' | 'periodic' = 'hit') => spellFx(CONTENT.spells[id], { kind }, caster('cast'), lookup);

  it('a frost area channel is an ice storm: every rank of Blizzard and the monsters’ own, not the non-channel ground areas or other schools’ rains', () => {
    const ranks = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Blizzard')!.ranks;
    expect(ranks).toHaveLength(6);
    for (const r of ranks) expect(iceStorm(byId(r.id, 'periodic')), String(r.id)).toBe(true);
    // The monsters' channelled Blizzards (8364, 27618) too; their instant ground areas of the same name (19099, 26607) are a glow on the floor.
    for (const id of [8364, 27618]) expect(iceStorm(byId(id, 'periodic')), String(id)).toBe(true);
    for (const id of [19099, 26607, 28547, 16350]) expect(iceStorm(byId(id)), String(id)).toBe(false);
    // Rain of Fire (fire) and Volley (physical arrows) are channels of the same family and keep their own looks.
    expect(iceStorm(spellFx(line('Démoniste', 'Rain of Fire'), { kind: 'periodic' as never }, caster('cast'), lookup))).toBe(false);
    expect(iceStorm(spellFx(line('Chasseur', 'Volley'), { kind: 'periodic' as never }, caster('cast'), lookup))).toBe(false);
    // Frost Nova, Cone of Cold and Frostbolt are not areas over time.
    for (const n of ['Frost Nova', 'Cone of Cold', 'Frostbolt']) expect(iceStorm(fxOf('Mage', n)), n).toBe(false);
  });

  it('an instant fire burst round its caster of ten yards or more is the client’s fire nova: Blast Wave, the Fire Novas, Flamebreak, Explosion, Armageddon', () => {
    const ranks = CONTENT.classSpells.Mage.lines.find((l) => l.line === 'Blast Wave')!.ranks;
    expect(ranks).toHaveLength(5);
    for (const r of ranks) expect(blastWave(byId(r.id)), String(r.id)).toBe(true);
    // The monsters' Blast Waves, the Fire Novas (the shaman's totem pulses them too), Flamebreak, Explosion, Armageddon.
    for (const id of [15091, 15744, 16046, 17145, 17277, 20229, 22424, 23039, 23331, 30092, 8349, 11306, 12470, 16079, 20203, 16785, 20476, 20479]) expect(blastWave(byId(id)), String(id)).toBe(true);
    // A shield's proc (5 yd), Magma Totem's and Immolation's pulses (8 yd) are smaller bursts: they stay the nova's ring.
    for (const id of [3052, 8187, 20153, 16806]) expect(blastWave(byId(id)), String(id)).toBe(false);
    // Not a fire nova: another school's burst, a cone, a spell cast over time, a breath, a ranged volley.
    for (const [c, n] of [['Mage', 'Arcane Explosion'], ['Mage', 'Frost Nova'], ['Mage', 'Cone of Cold'], ['Mage', 'Fireball'], ['Guerrier', 'Thunder Clap'], ['Guerrier', 'Whirlwind']] as const) expect(blastWave(fxOf(c, n, 'hit')), n).toBe(false);
    for (const id of [11988, 13900, 15743, 18351, 23308, 9435]) expect(blastWave(byId(id)), String(id)).toBe(false);
  });
});

describe('the mage’s utility lines: the client’s own look of each, by rule from the data', () => {
  /** Every spell of the world that gets a utility look, by its line and the look. */
  const caught = (): Map<string, string[]> => {
    const out = new Map<string, string[]>();
    for (const s of Object.values(CONTENT.spells)) {
      const u = spellFx(s, { kind: 'cast' }, caster('cast'), lookup).utility;
      if (!u) continue;
      out.set(u, [...(out.get(u) ?? []), s.line || s.name]);
    }
    return new Map([...out].map(([k, v]) => [k, [...new Set(v)].sort()]));
  };

  it('Conjure Food and Water are the conjurings (the warlock’s stones are not), Cold Snap a reset of frost’s cooldowns drawn in frost', () => {
    const c = caught();
    expect(c.get('conjure')).toEqual(['Conjure Food', 'Conjure Water']);
    // The stones (conjureItem) and every other spell keep what they had: only a `conjure` effect.
    for (const n of ['Create Healthstone', 'Create Firestone', 'Create Spellstone']) expect(fxOf('Démoniste', n).utility, n).toBeUndefined();
    expect(c.get('coldSnap')).toEqual(['Cold Snap']);
    // The dump gives Cold Snap no school: its effect names frost, so the cast, the hand and the ice are frost's. Preparation (a family, no school) is a plain buff.
    expect(fxOf('Mage', 'Cold Snap')).toMatchObject({ family: 'buff', school: 'frost', utility: 'coldSnap' });
    expect(fxOf('Voleur', 'Preparation')).toMatchObject({ family: 'buff', school: 'physical' });
    expect(fxOf('Voleur', 'Preparation').utility).toBeUndefined();
  });

  it('an aura that moves both the damage and the healing taken is Amplify Magic (up) or Dampen Magic (down): those two lines and no other', () => {
    const c = caught();
    expect(c.get('amplify')).toEqual(['Amplify Magic']);
    expect(c.get('dampen')).toEqual(['Dampen Magic']);
    // Every rank, and the other lines that move the damage taken alone (Amplify Flames, Stoneskin, Blessing of Sanctuary…) are plain buffs or debuffs.
    for (const [n, u] of [['Amplify Magic', 'amplify'], ['Dampen Magic', 'dampen']] as const) {
      for (const r of CONTENT.classSpells.Mage.lines.find((l) => l.line === n)!.ranks) expect(spellFx(CONTENT.spells[r.id], { kind: 'cast' }, caster('cast'), lookup).utility, `${n} ${r.id}`).toBe(u);
    }
    expect(fxOf('Paladin', 'Blessing of Sanctuary').utility).toBeUndefined();
  });

  it('a self aura that adds a percent to the spells’ damage is Arcane Power, a fire spell’s on the crit chance Combustion (through its trigger), Presence of Mind is by line', () => {
    const c = caught();
    expect(c.get('power')).toEqual(['Arcane Power']);
    expect(c.get('combustion')).toEqual(['Combustion']);
    expect(c.get('presence')).toEqual(['Presence of Mind']);
    expect(fxOf('Mage', 'Combustion')).toMatchObject({ family: 'buff', school: 'fire', utility: 'combustion' });
    expect(fxOf('Mage', 'Arcane Power')).toMatchObject({ family: 'buff', school: 'arcane', utility: 'power' });
    // The same data in other classes' cooldowns (Nature's Swiftness: the cast time cut to nothing; Divine Favor, Inner Focus, Elemental Mastery: the crit chance) stays a plain buff.
    for (const [cls, n] of [['Druide', "Nature's Swiftness"], ['Paladin', 'Divine Favor'], ['Prêtre', 'Inner Focus'], ['Chaman', 'Elemental Mastery']] as const) expect(fxOf(cls, n).utility, n).toBeUndefined();
  });
});
