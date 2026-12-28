/*
 * The French sentence of each of the warlock's talent scripts (src/sim/combat/talent-scripts/warlock.ts), in the style of the game's spell tooltips
 * and the window's voice (« tu »): `v` and `v2` are the values of the rank held, as the script reads them.
 */

import { decimal, tr } from '../../i18n/index.ts';
export const TEXT: Record<string, (v: number, v2: number) => string> = {
  // `v` is the rank (1 to 5): each demon gets the aura of its own.
  'warlock.masterDemonologist': (v) =>
    tr`Donne un bonus à ton démon, selon celui que tu invoques : le diablotin génère ${4 * v} % de menace en moins, le marcheur du Vide subit ${2 * v} % de dégâts physiques en moins, la succube inflige ${2 * v} % de dégâts en plus et le chasseur corrompu gagne ${(0.2 * v).toFixed(1).replace('.', decimal())} résistance à toutes les écoles de magie par niveau.`,
  // `v` is the percent.
  'warlock.felStamina': (v) => tr`Augmente l’Endurance de ton diablotin, de ton marcheur du Vide, de ta succube et de ton chasseur corrompu de ${v} %.`,
  'warlock.felIntellect': (v) => tr`Augmente l’Intelligence de ton diablotin, de ton marcheur du Vide, de ta succube et de ton chasseur corrompu de ${v} %.`,
  // `v` is the percent of the mana Drain Mana drains that hurts the foe, the percent more life his Healthstones give.
  'warlock.improvedDrainMana': (v) => tr`${v} % du mana drainé par ton Drain de mana inflige des dégâts à l’adversaire.`,
  'warlock.improvedHealthstone': (v) => tr`Augmente de ${v} % les points de vie rendus par tes pierres de soins.`,
  // `v` is the share of the damage the warlock takes that his demon takes instead, `v2` the damage both deal more.
  'warlock.soulLink': (v, v2) => tr`${v} % des dégâts que tu subis sont subis par ton démon à ta place. De plus, ton démon et toi infligez ${v2} % de dégâts en plus.`,
};
