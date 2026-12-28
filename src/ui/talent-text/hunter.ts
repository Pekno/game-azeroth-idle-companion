/*
 * The hunter's talents with a script, in French (the Talents window reads them, one sentence by script id; `v` and `v2` are the values of the
 * rank held, the same as the script's: sim/combat/talent-scripts/hunter.ts), in the window's voice (« tu »).
 */

/** The creature types a mask names (the dump's miscvalue: bit n - 1 is the CreatureType n), as the sentence of Monster Slaying and Humanoid Slaying says them. */
import { tr } from '../../i18n/index.ts';
const TYPES: Record<number, string> = { 19: tr('aux bêtes, aux draconiens et aux géants'), 64: tr('aux humanoïdes') };

export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'hunter.slaying': (v, v2) => tr`Augmente de ${v} % les dégâts que tu infliges ${TYPES[v2] ?? tr('à cette sorte de créatures')}, et de ${v} % tes chances de coup critique contre eux.`,
  'hunter.improvedHawk': (v) => tr`Tant que l’Aspect du faucon est actif, tes attaques à distance ont ${v} % de chances d’augmenter de 30 % ta vitesse d’attaque à distance pendant 12 s.`,
  'hunter.improvedMendPet': (v) => tr`Chaque pulsation de Guérison du familier a ${v} % de chances de retirer à ton familier un effet de malédiction, de maladie, de magie ou de poison.`,
  'hunter.spiritBond': (v) => tr`Tant que ton familier est actif, lui et toi récupérez chacun ${v} % de la vie totale toutes les 10 s.`,
  'hunter.improvedScorpidSting': (v) => tr`Quand ta Piqûre de scorpide touche, elle réduit aussi l’Endurance de la cible de ${v} % de la réduction de Force qu’elle inflige, tant qu’elle dure.`,
  'hunter.intimidation': () => tr('Le prochain coup en mêlée de ton familier étourdit la cible pendant 3 s et génère beaucoup de menace.'),
};
