/*
 * The mage's talents that carry a hand-written effect (src/sim/combat/talent-scripts/mage.ts), as a French sentence each, in the style of the game's
 * tooltips and the window's voice (« tu »): `v` and `v2` are the values of the rank the line is written for.
 */
import { tr } from '../../i18n/index.ts';
export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'mage.ignite': (v) => tr`Tes coups critiques avec des sorts de Feu font brûler la cible pendant 4 s : ${2 * v} % des dégâts du coup, en deux fois.`,
  'mage.combustion': (v, v2) => tr`Chaque sort de Feu qui touche augmente de ${v2} % tes chances de coup critique avec les sorts de Feu ; l’effet cesse après ${v} coups critiques.`,
  'mage.shatter': (v) => tr`Augmente de ${v} % tes chances de coup critique avec tes sorts contre une cible gelée, c’est-à-dire immobilisée par un sort de Givre.`,
  'mage.masterOfElements': (v) => tr`Quand un de tes sorts de Feu ou de Givre inflige un coup critique, tu récupères ${v} % de son coût de base en mana.`,
  'mage.magicAbsorption': (v) => tr`Quand tu résistes entièrement à un sort, tu récupères ${v} % de ta mana maximale.`,
  'mage.wandSpecialization': (v) => tr`Augmente de ${v} % les dégâts de ta baguette.`,
  // `v` is the chance in percent, `v2` the schools' mask of the ward it improves (4 fire, 16 frost): Improved Fire Ward and Frost Warding.
  'mage.wardReflect': (v, v2) => (v2 === 16 ? tr`Donne à ton Gardien de givre ${v} % de chances de renvoyer les sorts de Givre tant qu’il dure.` : tr`Donne à ton Gardien de feu ${v} % de chances de renvoyer les sorts de Feu tant qu’il dure.`),
  'mage.arcaneResilience': (v) => tr`Augmente ton armure d’une valeur égale à ${v} % de ton Intelligence.`,
};
