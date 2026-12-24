import type { Content } from '../../../src/content/types.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { dualWields, fitSlots, makeItem, wants } from '../../../src/sim/items.ts';
import { defaultSave } from '../../../src/sim/player.ts';
import { classRoles, soloStyle } from '../../../src/sim/hero.ts';
import { generateGear, wornItems } from '../../../src/sim/mate-gear.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { SLOTS, type ClassId, type Item, type Player, type Role, type SlotKey } from '../../../src/sim/types.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';

/*
 * Gear for the tests' heroes. The zone fights are the engine's now: a monster hits as hard as the dump says, and a hero's
 * blows are their weapon's, so a hero set to a level without the gear that level has (a 2-4 starter weapon at level 18) cannot
 * play the flows the tests are about (quests done, outings walked). A doll is what the climb would have dropped.
 */

/**
 * A full doll for a class: one procedural item of `quality` and `level` per slot (makeItem, drawn until one the spec wants
 * fits the slot), a two-hander when the class has one, rings and trinkets twice. Same as the balance script's makeDoll.
 */
export function dollOf(content: Content, cls: ClassId, level: number, quality: Parameters<typeof makeItem>[2] = 'green', role: Role = soloStyle(classRoles(content, cls)), seed = 7): Player['equipment'] {
  const rng = new Rng(seed);
  const src = { minLevel: level, maxLevel: level, itemSuffixes: ['du test'] };
  const spec = content.classes[cls].hero!.specs[role];
  const twoHand = content.itemBases.some((b) => b.use.includes(cls) && b.slot === 'weapon' && b.hand === 'two');
  const doll: Partial<Record<SlotKey, Item>> = {};
  for (const slot of SLOTS) {
    if (slot === 'offhand' && twoHand) continue;
    for (let k = 0; k < 5000; k++) {
      const it = makeItem(rng, content, quality, src, spec);
      if (!wants(it, content, cls, role, level) || !fitSlots(it, content, cls, CONFIG.levels.max).includes(slot)) continue;
      if (slot === 'weapon' && twoHand !== (it.hand === 'two')) continue;
      doll[slot] = it;
      break;
    }
  }
  // Before Dual Wield is learned the off hand's blade comes off; it is still drawn, so the other slots keep the same items.
  if (!dualWields(content, cls, level) && doll.offhand?.slot === 'weapon') delete doll.offhand;
  return doll;
}

/** The bags a hero above level 1 would have bought: the goods vendor's biggest in every bag slot (the same reasoning as the doll). */
export function bagsOf(content: Content): Item[] {
  const biggest = content.merchant.bags.map((b) => content.items[b.item]).reduce((a, b) => (b.slots! > a.slots! ? b : a));
  return Array.from({ length: CONFIG.bags.slots }, () => ({ ...biggest }));
}

/**
 * A hero's doll dressed by the same rule as the strangers (Pawn's value, docs/design/decisions/loot-and-gear.md): real world items
 * picked by the spec's value lean for a full green doll of the level (`k` 1), the suffixes from `name`. What a stranger of that
 * name, class, role and level wears when built with `mate(cls, level, role, name, fullGreenGs(level))`. `dollOf` stays for every
 * other test and for the balance script's makeDoll.
 */
export function valueDollOf(content: Content, cls: ClassId, level: number, role: Role = soloStyle(classRoles(content, cls)), name = 'Testeur', k = 1): Player['equipment'] {
  return wornItems(content, { name }, generateGear(content, { name, cls, role, level }, k));
}

/**
 * The level-18 veteran the group tests start from, in Westfall, in a full doll of greens of their level (what their quests
 * would have given them): the default class, a spec that heals.
 */
export const veteranSave = (content: Content, level = 18, zone = 'zone:40'): SaveV4 => ({
  ...defaultSave(content),
  // He stays in his zone: automatic travel is on for a real new hero (#339), and a test of the group is not one of it.
  settings: { ...defaultSave(content).settings, autoTravel: false },
  level,
  zone,
  equipment: dollOf(content, content.hero.defaultClass, level),
});
