/*
 * The French sentences of the priest's scripted talents (src/sim/combat/talent-scripts/priest.ts), by script id: `v` and `v2` are the values of
 * the rank (the importer's hand table, tools/import-cmangos/talents/Prêtre.json). Style of the game's spell tooltips, in the window's voice (« tu »).
 */

/** The armor percent each rank of Inspiration's buff gives (`v` is the buff's spell id: 14893, 15357, 15359). */
import { tr } from '../../i18n/index.ts';
const INSPIRATION_ARMOR: Readonly<Record<number, number>> = { 14893: 8, 15357: 16, 15359: 25 };

export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'priest.wandSpecialization': (v) => tr`Augmente de ${v} % les dégâts de ta baguette.`,
  'priest.inspiration': (v) => tr`Quand un de tes soins est critique, augmente de ${INSPIRATION_ARMOR[v] ?? 0} % l’armure de sa cible pendant 15 s.`,
  'priest.spiritualGuidanceDamage': (v) => tr`Tes sorts infligent des dégâts supplémentaires égaux à ${v} % de ton Esprit total.`,
  'priest.spiritualGuidanceHealing': (v) => tr`Tes sorts rendent des points de vie supplémentaires égaux à ${v} % de ton Esprit total.`,
  'priest.spiritOfRedemption': () => tr('Quand tu meurs, tu deviens un esprit pendant 15 s : on ne peut plus te cibler, tes soins ne coûtent pas de mana, puis tu meurs.'),
  'priest.mentalStrength': (v) => tr`Augmente ta mana maximale de ${v} %.`,
  'priest.blessedRecovery': (v) => tr`Quand un coup critique en mêlée ou à distance te touche, tu récupères ${v} % des dégâts subis en 6 s.`,
};
