import type { ItemKind } from '../../src/sim/types.ts';

/*
 * The names an item's `type` carries (the game's, French: « Hache », « Bouclier »), by the dump's item subclass: weapons
 * (class 2) and armor (class 4). The items' import writes them (build.ts) and a talent's weapon scope names the same kinds
 * (talents.ts), so a talent that asks for « Épée » and the item it asks about agree by construction.
 */
export const WEAPON_TYPE: Record<number, string> = {
  0: 'Hache', 1: 'Hache', 2: 'Arc', 3: 'Arme à feu', 4: 'Masse', 5: 'Masse', 6: 'Arme d’hast', 7: 'Épée', 8: 'Épée', 10: 'Bâton',
  13: 'Arme de pugilat', 14: 'Divers', 15: 'Dague', 16: 'Arme de jet', 17: 'Lance', 18: 'Arbalète', 19: 'Baguette', 20: 'Canne à pêche',
};
export const ARMOR_TYPE: Record<number, string> = { 1: 'Tissu', 2: 'Cuir', 3: 'Mailles', 4: 'Plaques', 6: 'Bouclier', 7: 'Libram', 8: 'Idole', 9: 'Totem' };

/** The game's item kind of a weapon subclass (what `Item.kind` holds, which a talent's weapon scope names). */
export const WEAPON_KIND: Record<number, ItemKind> = {
  0: 'axe', 1: 'axe', 2: 'bow', 3: 'gun', 4: 'mace', 5: 'mace', 6: 'polearm', 7: 'sword', 8: 'sword', 10: 'staff',
  13: 'fist', 14: 'mace', 15: 'dagger', 16: 'thrown', 17: 'polearm', 18: 'crossbow', 19: 'wand', 20: 'staff',
};
