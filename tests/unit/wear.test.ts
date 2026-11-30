import { describe, expect, it } from 'vitest';
import { CONTENT, dj, game } from './helpers/content.ts';
import { bestSlot, canWear, fillsSlot, gearScore, isUpgrade, itemLevelOf, itemScore, wearLevel, wearTalentFor } from '../../src/sim/items.ts';
import { Game } from '../../src/sim/game.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createRun } from '../../src/sim/run.ts';
import { policyChoice, spawnRoll, wanted } from '../../src/sim/loot.ts';
import { rollGear } from '../../src/sim/loot-table.ts';
import { generateGear } from '../../src/sim/mate-gear.ts';
import { equip, isJunk, isUp, unequip, wearable } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { npcTalents, resetTalents } from '../../src/sim/talents.ts';
import { itemFit } from '../../src/ui/tooltip.ts';
import type { ClassId, Item } from '../../src/sim/types.ts';

/*
 * Who can wear what, Classic's rule (items.ts canWear / wearLevel): armor of the class's type and every lighter one, the
 * heavier type from level 40 (armorUp), weapons by the classes they are made for, a class lock (`only`), and the
 * equip's refusals.
 */

const piece = (over: Partial<Item>): Item => ({
  name: 'Pièce du test', quality: 'green', kind: 'chest', slot: 'chest', type: 'Tissu', use: [], level: 20, price: 10, stats: [{ stat: 'Intelligence', v: 12 }, { stat: 'Esprit', v: 6 }], ...over,
});
const armor = (type: string, over: Partial<Item> = {}): Item => piece({ type, ...over });
const can = (it: Item, cls: ClassId, level = 60): boolean => canWear(it, CONTENT, cls, level);
const said = (g: ReturnType<typeof game>): string =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : [])).join('\n');

describe('who can wear what', () => {
  it('a druid wears cloth and leather, never mail or plate', () => {
    expect(can(armor('Tissu'), 'Druide')).toBe(true);
    expect(can(armor('Cuir'), 'Druide')).toBe(true);
    expect(can(armor('Mailles'), 'Druide')).toBe(false);
    expect(can(armor('Plaques'), 'Druide')).toBe(false);
    expect(can(armor('Tissu'), 'Mage')).toBe(true);
    expect(can(armor('Cuir'), 'Mage')).toBe(false);
  });

  it('a hunter wears mail from 40 only, a warrior plate from 40 only', () => {
    expect(can(armor('Cuir'), 'Chasseur', 1)).toBe(true);
    expect(can(armor('Mailles'), 'Chasseur', 39)).toBe(false);
    expect(can(armor('Mailles'), 'Chasseur', 40)).toBe(true);
    expect(can(armor('Plaques'), 'Chasseur', 60)).toBe(false);
    expect(can(armor('Mailles'), 'Guerrier', 1)).toBe(true);
    expect(can(armor('Plaques'), 'Guerrier', 39)).toBe(false);
    expect(can(armor('Plaques'), 'Guerrier', 40)).toBe(true);
    expect(can(armor('Plaques'), 'Paladin', 40)).toBe(true);
    expect(can(armor('Mailles'), 'Chaman', 40)).toBe(true);
  });

  it('weapons and shields follow the classes they are made for', () => {
    const shield = piece({ kind: 'shield', slot: 'offhand', type: 'Bouclier', use: ['Guerrier', 'Paladin', 'Chaman'] });
    expect(can(shield, 'Chasseur')).toBe(false);
    expect(can(shield, 'Paladin')).toBe(true);
    const dagger = piece({ kind: 'dagger', slot: 'offhand', hand: 'off', type: 'Dague', use: ['Voleur', 'Paladin'] });
    expect(can(dagger, 'Paladin')).toBe(false);
    expect(can(dagger, 'Voleur')).toBe(true);
  });

  it('an orb, held in the off hand, fits a warrior', () => {
    const orb = piece({ kind: 'offhand', slot: 'offhand', type: undefined, use: ['Mage'] });
    expect(can(orb, 'Guerrier')).toBe(true);
    expect(can(orb, 'Mage')).toBe(true);
  });

  it('a class lock refuses every other class', () => {
    const robe = armor('Tissu', { use: ['Prêtre', 'Mage', 'Démoniste'], only: ['Prêtre'] });
    expect(can(robe, 'Prêtre')).toBe(true);
    expect(can(robe, 'Mage')).toBe(false);
    expect(wearLevel(robe, CONTENT, 'Mage')).toBeNull();
  });

  it('wearLevel: null when never, the req, or the level the armor is learned', () => {
    expect(wearLevel(armor('Mailles'), CONTENT, 'Druide')).toBeNull();
    expect(wearLevel(armor('Cuir', { req: 12 }), CONTENT, 'Druide')).toBe(12);
    expect(wearLevel(armor('Mailles', { req: 25 }), CONTENT, 'Chasseur')).toBe(40);
    expect(wearLevel(armor('Mailles', { req: 45 }), CONTENT, 'Chasseur')).toBe(45);
    expect(wearLevel(armor('Plaques', { req: 20 }), CONTENT, 'Guerrier')).toBe(40);
    expect(wearLevel(armor('Mailles', { req: 20 }), CONTENT, 'Guerrier')).toBe(20);
  });
});

describe('equipping across the armor types', () => {
  it('a druid equips a cloth robe (a healing druid wants an Intellect one, not a Strength one) and refuses mail', () => {
    const g = game(1, { cls: 'Druide', role: 'heal', level: 30 });
    const robe = armor('Tissu', { use: ['Prêtre', 'Mage', 'Démoniste'], level: 30, req: 20 });
    expect(bestSlot(g.player, robe, g.content)?.slot).toBe('chest');
    expect(wearable(g, robe)).toBe(true);
    // Restoration (the default spec) wants Intellect: the robe is an upgrade; a Strength robe never is.
    expect(isUpgrade(g.player, robe, g.content)).toBe(true);
    expect(isUpgrade(g.player, { ...robe, stats: [{ stat: 'Force', v: 5 }] }, g.content)).toBe(false);
    g.player.bag.push(robe);
    expect(equip(g, robe)).toBe(true);
    expect(g.player.equipment.chest).toBe(robe);

    const mail = armor('Mailles', { use: ['Guerrier', 'Paladin'] });
    said(g);
    expect(equip(g, mail)).toBe(false);
    expect(wearable(g, mail)).toBe(false);
    expect(said(g)).toContain('Ta classe ne peut pas utiliser cet objet.');
  });

  it('a hunter below 40 is told when he will wear mail, and keeps a near one out of the junk', () => {
    const g = game(2, { cls: 'Chasseur', level: 30 });
    const mail = armor('Mailles', { use: ['Chasseur'], level: 36, req: 36 });
    said(g);
    expect(equip(g, mail)).toBe(false);
    expect(said(g)).toContain('Tu porteras les mailles au niveau 40.');
    expect(wearable(g, mail)).toBe(true);
    expect(isJunk(g, mail)).toBe(false);
    // Kept for a level not far off (laterGap): a req-25 piece is junk until then.
    expect(isJunk(g, { ...mail, req: 25 })).toBe(true);
    g.player.level = 40;
    expect(bestSlot(g.player, mail, g.content)?.slot).toBe('chest');
  });

  it('a too-high piece gives the level line (never "undefined"); an off-hand dagger is not wearable by a paladin', () => {
    const g = game(3, { cls: 'Paladin', level: 10 });
    const high = armor('Mailles', { use: ['Paladin'], req: 20 });
    said(g);
    expect(equip(g, high)).toBe(false);
    expect(said(g)).toContain('Il faut être niveau 20 pour porter cet objet.');
    const dagger = piece({ kind: 'dagger', slot: 'offhand', hand: 'off', type: 'Dague', use: ['Voleur'] });
    expect(wearable(g, dagger)).toBe(false);
  });
});

describe('a weapon skill a talent grants (Two-Handed Axes and Maces)', () => {
  const talent = Object.values(CONTENT.talents).find((t) => t.name === 'Two-Handed Axes and Maces')!;
  const axe = Object.values(CONTENT.items).find((i) => i.slot === 'weapon' && i.hand === 'two' && i.kind === 'axe' && !i.only && !i.req && i.stats.length > 0)!;
  const talents = { [talent.id]: 1 };

  it('the shaman can’t wield a two-handed axe without it, and can with it (the hero’s talents, a partner’s `npcTalents`)', () => {
    expect(axe.use).not.toContain('Chaman');
    expect(canWear(axe, CONTENT, 'Chaman', 60)).toBe(false);
    expect(canWear(axe, CONTENT, 'Chaman', 60, {})).toBe(false);
    expect(canWear(axe, CONTENT, 'Chaman', 60, talents)).toBe(true);
    expect(wearLevel(axe, CONTENT, 'Chaman')).toBeNull();
    expect(wearLevel(axe, CONTENT, 'Chaman', talents)).not.toBeNull();
    // It grants the two-handed grip only, and to the class that has the talent in its tree: a two-handed sword stays out, a mage stays out.
    const one = Object.values(CONTENT.items).find((i) => i.slot === 'weapon' && i.hand === 'two' && i.kind === 'sword' && !i.use.includes('Chaman'))!;
    expect(canWear(one, CONTENT, 'Chaman', 60, talents)).toBe(false);
    expect(wearTalentFor(axe, CONTENT, 'Chaman')?.name).toBe('Two-Handed Axes and Maces');
    expect(wearTalentFor(axe, CONTENT, 'Mage')).toBeNull();
  });

  it('a hero with the talent wears it; resetting the talents puts it back in the bag', () => {
    const g = game(1, { cls: 'Chaman', race: 'orc', level: 60, gold: 100000 });
    g.player.talents = talents;
    g.player.bag.push({ ...axe });
    expect(wearable(g, g.player.bag[0])).toBe(true);
    expect(equip(g, g.player.bag[0], true)).toBe(true);
    expect(g.player.equipment.weapon?.id).toBe(axe.id);
    g.zone.shop = { t: 0 } as never;
    expect(resetTalents(g)).toBe(true);
    expect(g.player.equipment.weapon).toBeUndefined();
    expect(g.player.bag.some((i) => i.id === axe.id)).toBe(true);
  });

  it('without the talent the hero is told which one allows it', () => {
    const g = game(1, { cls: 'Chaman', race: 'orc', level: 60 });
    expect(itemFit(g, axe)![0]).toBe('Requiert le talent Two-Handed Axes and Maces');
    g.player.talents = talents;
    expect(itemFit(g, axe)![0]).not.toMatch(/Requiert/);
  });

  it('a partner’s gear and wants follow their own talents: only a build that picks it can hold the axe', () => {
    const held = { cls: 'Chaman', role: 'dps', level: 60, equipment: {}, talents } as const;
    // (Whether the spec weighs the axe's stats is the weights' business, not the talent's: the wear rule is `canWear`.)
    expect(canWear(axe, CONTENT, 'Chaman', 60)).toBe(false);
    expect(canWear(axe, CONTENT, 'Chaman', 60, talents)).toBe(true);
    expect(bestSlot(held, axe, CONTENT)?.slot).toBe('weapon');
    expect(bestSlot({ ...held, talents: {} }, axe, CONTENT)).toBeNull();
    // A person's talents are their build's (`npcTalents`): those whose build picks the talent hold the axe in their pools, the others never.
    const names = Array.from({ length: 300 }, (_, k) => `Tester${k}`);
    const grants = (n: string): boolean => (npcTalents(CONTENT, 'Chaman', 'dps', n, 60)[talent.id] ?? 0) > 0;
    const wield = (n: string): boolean => {
      const w = generateGear(CONTENT, { name: n, cls: 'Chaman', role: 'dps', level: 60 }, 1.2).weapon;
      return !!w && CONTENT.items[w].hand === 'two' && ['axe', 'mace'].includes(CONTENT.items[w].kind);
    };
    expect(names.some(grants)).toBe(true);
    expect(names.filter(grants).some(wield)).toBe(true);
    expect(names.filter((n) => !grants(n)).some(wield)).toBe(false);
  });
});

describe('shirts and tabards are dress, not gear', () => {
  const shirt = Object.values(CONTENT.items).find((i) => i.slot === 'shirt' && i.level >= 5)!;
  const g0 = () => game(2, { cls: 'Guerrier', race: 'humain', level: 20 });

  it('score nothing and are never an upgrade', () => {
    expect(itemScore(shirt)).toBe(0);
    expect(itemLevelOf(shirt)).toBe(0);
    const g = g0();
    expect(isUpgrade(g.player, shirt, CONTENT)).toBe(false);
    expect(wanted(g, shirt)).toBe(false);
    expect(policyChoice(g, shirt, 'aggressive')).toBe('greed');
    expect(policyChoice(g, shirt, 'fair')).toBe('greed');
  });

  it('dress an empty cosmetic slot and never replace a worn one', () => {
    const g = g0();
    delete g.player.equipment.shirt;
    expect(fillsSlot(g.player, shirt, CONTENT)).toBe(true);
    expect(isUp(g, shirt)).toBe(true);
    expect(isJunk(g, { ...shirt })).toBe(false);
    g.player.equipment.shirt = { ...shirt };
    expect(fillsSlot(g.player, shirt, CONTENT)).toBe(false);
    // A spare one is junk for the innkeeper, like any non-upgrade.
    expect(isJunk(g, { ...shirt })).toBe(true);
  });

  it('can be taken off and put back (the doll’s cosmetic slots)', () => {
    const g = g0();
    g.player.equipment.shirt = { ...shirt };
    expect(unequip(g, 'shirt')).toBe(true);
    expect(g.player.equipment.shirt).toBeUndefined();
    expect(g.player.bag.some((i) => i.id === shirt.id)).toBe(true);
    expect(equip(g, g.player.bag.find((i) => i.id === shirt.id)!, true)).toBe(true);
    expect(g.player.equipment.shirt?.id).toBe(shirt.id);
  });

  it('are not part of the extra gear a share rolls, nor the gear score', () => {
    const g = g0();
    const before = gearScore(g.player, CONTENT);
    g.player.equipment.shirt = { ...shirt };
    expect(gearScore(g.player, CONTENT)).toBe(before);
    for (const t of Object.keys(CONTENT.lootTables)) for (const d of rollGear(new Rng(7), CONTENT, t, 6)) expect(CONTENT.items[d.id].slot).not.toBe('shirt');
  });
});

describe('a shirt in a dungeon’s roll', () => {
  it('no partner Needs it, not even a ninja or a greedy one: their plan is Greed or Pass, the hero’s Need would be a ninja’s', () => {
    const shirt = Object.values(CONTENT.items).find((i) => i.slot === 'shirt' && i.level >= 5)!;
    const g = new Game({ content: CONTENT, seed: 5 });
    const me = meMate(g, 'dps');
    const mates = [me, ...(['tank', 'heal', 'dps', 'dps'] as const).map((role, k) => ({ ...newMember(g, g.rng.queue, role, true), traits: k < 2 ? (['ninja'] as const) : (['greedy'] as const), known: [] }))];
    g.run = createRun(g, dj('dungeon:36'), 777, mates as never, false);
    g.mode = 'dungeon';
    spawnRoll(g, { ...shirt });
    const plan = g.rolls[0].plan;
    expect(plan).toHaveLength(4);
    for (const pl of plan) {
      expect(pl.ninja, pl.name).toBe(false);
      expect(pl.usable, pl.name).toBe(false);
      expect(['greed', 'pass']).toContain(pl.alt);
    }
  });
});
