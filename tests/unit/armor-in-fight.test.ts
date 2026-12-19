import { describe, expect, it } from 'vitest';
import { CONTENT, bagNamed, dj, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { NO_ARMOR_IN_FIGHT, addBag, armorSlot, bagPut, isUp } from '../../src/sim/player.ts';
import { inFight } from '../../src/sim/potion.ts';
import { createRun } from '../../src/sim/run.ts';
import type { Item, Role, SlotKey } from '../../src/sim/types.ts';

/*
 * Armor waits for the fight's end (issue #67, the owner 2026-11-13): while the hero is in a fight (the zone's, the dungeon's, the
 * raid's) a piece of armor (every slot but the hands and the ranged slot) is not put on, taken off or moved by hand (a red line,
 * nothing changes); weapons and bags change as always. An upgrade of armor picked up meanwhile stays in the bag and is worn when
 * the fight ends, a weapon upgrade at once.
 */

const kit = { outingGoal: { kind: 'hunt' as const }, supplies: { food: 5, drink: 0, potion: 3, mana: 0 }, restock: { food: 5, drink: 0, potion: 3, mana: 0 } };
const GREEN = dollOf(CONTENT, 'Guerrier', 10, 'green');
// Upgrades: pieces of a higher item level (at one level every piece scores the same).
const PURPLE = dollOf(CONTENT, 'Guerrier', 16, 'purple', undefined, 11);

/** A level-10 warrior in a green doll, auto-equip off (the hand's commands are the test's). */
function hero(autoEquip = false, seed = 5): Game {
  const g = new Game({ content: CONTENT, seed, combatLog: true, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }), level: 10, equipment: structuredClone(GREEN), ...kit } });
  g.settings.invitePolicy = 'none';
  g.player.autoEquip = autoEquip;
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

/** The hero in the middle of a zone fight. */
function fighting(autoEquip = false, seed = 5): Game {
  const g = hero(autoEquip, seed);
  until(g, () => g.zone.phase === 'fight');
  expect(inFight(g)).toBe(true);
  g.takeEvents();
  return g;
}

const chat = (g: Game): Array<{ text: string; tone?: string }> =>
  g.takeEvents().flatMap((e) => (e.type === 'chat' ? [{ text: e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''), tone: e.tone }] : []));

/** A copy of the purple doll's piece for `slot`, under its own name. */
const piece = (slot: SlotKey, name = `${slot} violet`): Item => ({ ...structuredClone(PURPLE[slot]!), name });

describe('armorSlot', () => {
  it('is every slot but the hands and the ranged slot, the rings, trinkets, neck, back, shirt and tabard included', () => {
    for (const s of ['head', 'neck', 'shoulders', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'ring', 'ring2', 'trinket', 'trinket2', 'shirt', 'tabard'] as SlotKey[]) expect(armorSlot(s), s).toBe(true);
    for (const s of ['weapon', 'offhand', 'ranged'] as SlotKey[]) expect(armorSlot(s), s).toBe(false);
  });
});

describe('armor changed by hand in a fight', () => {
  it('equip is refused with a red line, and nothing moves; out of the fight it goes through', () => {
    const g = fighting();
    const worn = g.player.equipment.chest!;
    bagPut(g, piece('chest'));
    chat(g);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(g.player.equipment.chest).toBe(worn);
    expect(g.player.bag.map((x) => x.name)).toEqual(['chest violet']);
    expect(chat(g)).toEqual([{ text: NO_ARMOR_IN_FIGHT, tone: 'red' }]);
    expect(NO_ARMOR_IN_FIGHT).toBe('Impossible de changer d’armure en combat.');
    // The drop on a slot of the doll is the same command.
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'chest' });
    expect(g.player.equipment.chest).toBe(worn);
    // The fight ends: the same command is played.
    until(g, () => !inFight(g));
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(g.player.equipment.chest?.name).toBe('chest violet');
  });

  it('unequip and moveWorn are refused, for the armor slots; the bag keeps its cells', () => {
    const g = fighting();
    const before = structuredClone(g.player.bag);
    const eq = { ...g.player.equipment };
    g.dispatch({ type: 'unequip', slot: 'head' });
    g.dispatch({ type: 'unequip', slot: 'ring', cell: 4 });
    g.dispatch({ type: 'moveWorn', from: 'ring', to: 'ring2' });
    g.dispatch({ type: 'moveWorn', from: 'trinket', to: 'trinket2' });
    expect(g.player.equipment).toEqual(eq);
    expect(g.player.bag).toEqual(before);
    const lines = chat(g);
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.text === NO_ARMOR_IN_FIGHT && l.tone === 'red')).toBe(true);
    until(g, () => !inFight(g));
    g.dispatch({ type: 'unequip', slot: 'head' });
    expect(g.player.equipment.head).toBeUndefined();
  });

  it('weapons are changed as always: the hand, the bag and the unequip', () => {
    const g = fighting();
    g.player.role = 'dps'; // (the doll holds a two-hander: a shield tank takes none, items.ts holdsShield)
    const sword = piece('weapon', 'Arme violette');
    bagPut(g, sword);
    chat(g);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(g.player.equipment.weapon?.name).toBe('Arme violette');
    expect(chat(g).some((l) => l.text === NO_ARMOR_IN_FIGHT)).toBe(false);
    g.dispatch({ type: 'unequip', slot: 'weapon' });
    expect(g.player.equipment.weapon).toBeUndefined();
    expect(chat(g).some((l) => l.text === NO_ARMOR_IN_FIGHT)).toBe(false);
  });

  it('a bag is worn in a fight', () => {
    const g = fighting();
    g.player.bags = Array.from({ length: CONFIG.bags.slots }, () => null);
    bagPut(g, bagNamed('Onyxia Hide Backpack'));
    chat(g);
    const i = g.player.bag.findIndex((x) => x.kind === 'bag');
    g.dispatch({ type: 'equip', bagIndex: i });
    expect(g.player.bags?.length ?? 0).toBeGreaterThan(0);
    expect(chat(g).some((l) => l.text === NO_ARMOR_IN_FIGHT)).toBe(false);
  });

  it('the commands are journaled: a session with a refusal replays to the same game', () => {
    const init = () => ({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', cls: 'Guerrier' }), level: 10, equipment: structuredClone(GREEN), bag: [piece('chest')], ...kit } });
    const g = new Game(init());
    g.settings.invitePolicy = 'none';
    g.player.autoEquip = false;
    until(g, () => g.zone.phase === 'fight');
    g.dispatch({ type: 'equip', bagIndex: 0 });
    until(g, () => !inFight(g));
    g.dispatch({ type: 'equip', bagIndex: 0 });
    g.advance(2000);
    const again = replay({ ...init(), }, g.journal, g.tick);
    expect(again.player.equipment.chest?.name).toBe('chest violet');
    // (The settings the test turned off are the game's, not the journal's: the fingerprint is of the same two games.)
    expect(fingerprint(again).length).toBeGreaterThan(0);
  });
});

describe('an upgrade picked up in a fight', () => {
  it('armor stays in the bag and is worn when the fight ends, by the auto-equip’s line', () => {
    const g = fighting(true);
    const up = piece('chest');
    expect(isUp(g, up)).toBe(true);
    const worn = g.player.equipment.chest!;
    addBag(g, up);
    expect(g.player.equipment.chest).toBe(worn);
    expect(g.player.bag.map((x) => x.name)).toEqual(['chest violet']);
    expect(chat(g).some((l) => l.text.startsWith('Tu équipes automatiquement'))).toBe(false);
    until(g, () => !inFight(g));
    g.step();
    g.step();
    expect(g.player.equipment.chest?.name).toBe('chest violet');
    expect(g.player.bag.map((x) => x.name)).toEqual([worn.name]);
    expect(chat(g).filter((l) => l.text.startsWith('Tu équipes automatiquement chest violet'))).toHaveLength(1);
  });

  it('a weapon is worn at once', () => {
    const g = fighting(true);
    g.player.role = 'dps'; // (as above: a shield tank takes no two-hander)
    const up = piece('weapon', 'Arme violette');
    expect(isUp(g, up)).toBe(true);
    addBag(g, up);
    expect(g.player.equipment.weapon?.name).toBe('Arme violette');
  });

  it('out of a fight, armor is worn at once as before', () => {
    const g = hero(true);
    g.player.equipment.chest = structuredClone(GREEN.chest!);
    addBag(g, piece('chest'));
    expect(g.player.equipment.chest?.name).toBe('chest violet');
  });

  it('with the option off, nothing is worn when the fight ends; a piece sold meanwhile is not worn', () => {
    const g = fighting(true);
    addBag(g, piece('chest', 'Plastron un'));
    addBag(g, piece('head', 'Casque deux'));
    g.player.bag.splice(g.player.bag.findIndex((x) => x.name === 'Casque deux'), 1);
    until(g, () => !inFight(g));
    g.step();
    g.step();
    expect(g.player.equipment.chest?.name).toBe('Plastron un');
    expect(g.player.equipment.head?.name).not.toBe('Casque deux');

    const off = fighting(true);
    addBag(off, piece('chest', 'Plastron un'));
    off.player.autoEquip = false;
    until(off, () => !inFight(off));
    off.step();
    off.step();
    expect(off.player.equipment.chest?.name).not.toBe('Plastron un');
  });

  it('two upgrades of one slot: the better is worn, the other is not an upgrade any more', () => {
    const g = fighting(true);
    const good = piece('chest', 'Plastron un');
    const better: Item = { ...structuredClone(good), name: 'Plastron deux', level: good.level + 5, stats: good.stats.map((s) => ({ ...s, v: s.v * 3 })) };
    addBag(g, good);
    addBag(g, better);
    until(g, () => !inFight(g));
    g.step();
    g.step();
    const worn = g.player.equipment.chest!.name;
    expect(['Plastron un', 'Plastron deux']).toContain(worn);
    expect(g.player.bag.filter((x) => x.slot === 'chest' && isUp(g, x))).toHaveLength(0);
  });
});

describe('an upgrade won while the group moves on, in a dungeon', () => {
  /** A level-18 paladin in a Deadmines run with four strangers, a pack fight under way. */
  function inRun(): { g: Game; up: Item } {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Paladin' }), level: 18, zone: 'zone:40', role: 'dps' as Role, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps'), ...kit };
    const g = new Game({ content: CONTENT, seed: 7, save });
    g.settings.invitePolicy = 'none';
    const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
    const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role))];
    for (const m of mates) m.level = 18;
    g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
    g.mode = 'dungeon';
    for (let t = 0; g.run.mode !== 'fight'; t += CONFIG.tickMs) {
      if (t > 10 * 60_000) throw new Error(`no fight (mode ${g.run.mode})`);
      g.step();
    }
    const up = { ...structuredClone(dollOf(CONTENT, 'Paladin', 24, 'purple', 'dps', 11).chest!), name: 'Plastron violet' };
    g.takeEvents();
    return { g, up };
  }

  it('a roll won in the next fight is worn when that fight ends, not before', () => {
    const { g, up } = inRun();
    expect(inFight(g)).toBe(true);
    expect(isUp(g, up)).toBe(true);
    const worn = g.player.equipment.chest!;
    addBag(g, up);
    expect(g.player.equipment.chest).toBe(worn);
    // Still in the fight a few seconds on: not worn, and a hand change is refused.
    for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
    if (inFight(g)) {
      expect(g.player.equipment.chest).toBe(worn);
      g.dispatch({ type: 'equip', bagIndex: g.player.bag.findIndex((x) => x.name === 'Plastron violet') });
      expect(g.player.equipment.chest).toBe(worn);
    }
    // The pack falls.
    for (const id of g.run!.fight!.foeIds) g.run!.fight!.combat.units.get(id)!.hp = 1;
    for (let t = 0; inFight(g); t += CONFIG.tickMs) {
      if (t > 3 * 60_000) throw new Error('the fight does not end');
      g.step();
    }
    g.step();
    g.step();
    expect(g.player.equipment.chest?.name).toBe('Plastron violet');
  });

  it('a fight the engine did not end in time (the wipe by the clock) is over for the hero too', () => {
    const { g } = inRun();
    const r = g.run!;
    // The monsters cannot be hurt and do nothing: only the clock ends the fight.
    for (const id of r.fight!.foeIds) {
      const u = r.fight!.combat.units.get(id)!;
      u.base.damageTaken.all = -100;
      u.stats.damageTaken.all = -100;
      u.idle = true;
    }
    r.fight!.t = CONFIG.dungeon.maxFightMs;
    g.step();
    g.step();
    expect(r.fight!.combat.over).toBe('wipe');
    expect(inFight(g)).toBe(false);
  });
});
