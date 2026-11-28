import { describe, expect, it } from 'vitest';
import { CONTENT, dj, saveWith } from './helpers/content.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { Game } from '../../src/sim/game.ts';
import { bestSlot, fillsSlot, holdsShield, isUpgrade, itemLevelOf, worth } from '../../src/sim/items.ts';
import { needCost, wanted } from '../../src/sim/loot.ts';
import { newMember, meMate } from '../../src/sim/members.ts';
import { mateNeeds, mateUpgrades, mateWants, usable } from '../../src/sim/player.ts';
import { createRun } from '../../src/sim/run.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * The upgrade rule (issue #8): two pieces for a slot are compared by Classic's item level times the fit, not by the gear score's
 * level × quality × slot weight; and a computer-run character Needs only what is an upgrade for what they wear.
 */

const piece = (over: Partial<Item>): Item => ({
  name: 'Pièce du test', quality: 'blue', kind: 'chest', slot: 'chest', type: 'Tissu', use: [], level: 40, price: 10,
  // (The stats grow with the item level, as a budget does: Pawn's sum compares the stats, not the level.)
  stats: [{ stat: 'Intelligence', v: Math.round((over.level ?? 40) * 0.3) }, { stat: 'Esprit', v: Math.round((over.level ?? 40) * 0.2) }], ...over,
});

describe('Classic’s item level in the upgrade rule', () => {
  it('counts the item level alone: quality and slot weight are already in it; a two-hander counts for both hands', () => {
    expect(itemLevelOf(piece({ level: 40, quality: 'green' }))).toBe(40);
    expect(itemLevelOf(piece({ level: 40, quality: 'purple' }))).toBe(40);
    expect(itemLevelOf(piece({ level: 40, slot: 'ring' }))).toBe(40);
    expect(itemLevelOf(piece({ level: 40, slot: 'weapon', hand: 'two' }))).toBe(80);
    expect(itemLevelOf(piece({ level: 40, quality: 'gray' }))).toBe(0);
  });

  it('the piece with more of what the spec weighs beats the one with less, whatever its level or quality', () => {
    const p = { cls: 'Mage' as const, role: 'dps' as const, level: 40, equipment: { chest: piece({ level: 30, quality: 'purple' }) } };
    // The old score (level × quality) would have kept the purple 30 over a green 36; the sum of the stats takes the 36.
    const green36 = piece({ level: 36, quality: 'green' });
    expect(isUpgrade(p, green36, CONTENT)).toBe(true);
    expect(bestSlot(p, green36, CONTENT)!.gain).toBeCloseTo(worth(green36, 'Mage', 'dps', 40) - worth(p.equipment.chest, 'Mage', 'dps', 40), 6);
    expect(isUpgrade(p, piece({ level: 29, quality: 'green' }), CONTENT)).toBe(false);
  });
});

describe('a teammate Needs only an upgrade', () => {
  function inRun() {
    const g = new Game({ content: CONTENT, seed: 3, save: { ...saveWith({ level: 40 }), zone: 'zone:40' } });
    const heal = newMember(g, g.rng.queue, 'heal', true);
    Object.assign(heal, { cls: 'Prêtre', role: 'heal', level: 40 });
    g.run = createRun(g, dj('dungeon:36'), 700, [meMate(g, 'dps'), heal], false);
    g.mode = 'dungeon';
    return { g, heal };
  }

  it('what they wear in the slot is the bar: a better robe is an upgrade, a worse one or an empty hand is not what they Need', () => {
    const { g, heal } = inRun();
    const worn = piece({ id: 'item:900001', level: 38, use: ['Prêtre'] });
    CONTENT.items[worn.id!] = worn;
    heal.gear = { chest: worn.id! };
    const better = piece({ level: 40, use: ['Prêtre'] });
    const worse = piece({ level: 30, use: ['Prêtre'] });
    expect(mateWants(g, heal, worse)).toBe(true);
    expect(mateUpgrades(g, heal, worse)).toBe(false);
    expect(mateNeeds(g, heal, worse)).toBe(false);
    expect(mateNeeds(g, heal, better)).toBe(true);
    heal.gear = {};
    expect(mateNeeds(g, heal, worse)).toBe(true);
    delete CONTENT.items[worn.id!];
  });
});

describe('a Need that is an upgrade costs nothing', () => {
  it('a piece that only fills an empty slot is wanted, so it is not charged as a Need on what the class can’t use', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: saveWith({ level: 18 }) });
    g.player.equipment = {};
    // The world holds pieces that fill the bare slot without suiting the spec (wanted through fillsSlot, not usable).
    const odd = Object.keys(CONTENT.items).map((id) => instantiate(CONTENT, id)!).find((it) => it.slot && it.quality !== 'gray' && (it.req ?? 0) <= 18 && !usable(g, it) && wanted(g, it));
    expect(odd).toBeTruthy();
    expect(needCost(g, odd!)).toEqual({ patience: 0, rep: 0 });
    // A piece that is no use and no upgrade still costs.
    g.player.equipment = { chest: piece({ level: 60, use: [g.player.cls] }) };
    const junk = piece({ level: 5, use: [], type: 'Plaques', stats: [{ stat: 'Force', v: 5 }] });
    expect(wanted(g, junk)).toBe(false);
    expect(needCost(g, junk).rep).toBeLessThan(0);
  });
});

describe('a shield tank keeps its shield', () => {
  const two = piece({ name: 'Deux mains du test', kind: 'sword', slot: 'weapon', hand: 'two', type: 'Épée', use: ['Guerrier', 'Paladin', 'Druide'], level: 60, quality: 'purple', stats: [{ stat: 'Force', v: 60 }] });
  const shield = piece({ name: 'Bouclier du test', kind: 'shield', slot: 'offhand', hand: 'off', type: 'Bouclier', use: ['Guerrier', 'Paladin', 'Chaman'], level: 30, quality: 'green', armor: 400, stats: [{ stat: 'Endurance', v: 5 }] });
  const one = piece({ name: 'Une main du test', kind: 'sword', slot: 'weapon', hand: 'main', type: 'Épée', use: ['Guerrier', 'Paladin'], level: 30, quality: 'green', stats: [{ stat: 'Force', v: 5 }] });

  it.each(['Guerrier', 'Paladin'] as const)('a %s tank takes no two-hander, with a shield or without', (cls) => {
    const p = { cls, role: 'tank' as const, level: 60, equipment: { weapon: one, offhand: shield } };
    expect(bestSlot(p, two, CONTENT)).toBeNull();
    expect(isUpgrade(p, two, CONTENT)).toBe(false);
    expect(fillsSlot({ ...p, equipment: {} }, two, CONTENT)).toBe(false);
  });

  it('a damage dealer or a druid tank still takes it', () => {
    expect(bestSlot({ cls: 'Guerrier', role: 'dps', level: 60, equipment: { weapon: one } }, two, CONTENT)).not.toBeNull();
    expect(holdsShield('Druide', 'tank')).toBe(false);
    expect(holdsShield('Guerrier', 'tank')).toBe(true);
    expect(holdsShield('Paladin', 'tank')).toBe(true);
  });
});
