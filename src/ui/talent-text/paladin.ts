/*
 * The paladin's talents with a hand-written effect (src/sim/combat/talent-scripts/paladin.ts): one French sentence each, in the style of the game's
 * spell tooltips and the window's voice (« tu »), from the rank's values (`v`, `v2`).
 */
import { tr } from '../../i18n/index.ts';
export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'paladin.anticipation': (v) => tr`Augmente ta compétence de défense de ${v}.`,
  'paladin.shieldSpecialization': (v) => tr`Augmente de ${v} % les dégâts absorbés par ton bouclier.`,
  'paladin.eyeForAnEye': (v) => tr`Les coups critiques des sorts qui te visent infligent à leur lanceur ${v} % des dégâts que tu as subis, sans dépasser la moitié de ta vie.`,
  'paladin.illumination': (v) => tr`Quand ta Lumière sacrée, ton Éclair lumineux ou ton Horion sacré soigne par un coup critique, tu as ${v} % de chances de récupérer un montant de mana égal au coût de base du sort.`,
  'paladin.sealOfCommand': (v) => tr`Te donne une chance d’infliger des dégâts du Sacré supplémentaires égaux à 70 % des dégâts de ton arme (${v} fois par minute en moyenne). Le Jugement de ce sceau inflige moitié moins de dégâts à une cible qui n’est pas étourdie.`,
};
