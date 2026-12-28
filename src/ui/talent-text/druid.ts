/*
 * The French sentences of the druid's talent scripts (src/sim/combat/talent-scripts/druid.ts), one per script id, in the style of the game's
 * spell tooltips and the window's voice (« tu »): `v` and `v2` are the values of the rank shown (the hand table's `v` and `v2`). The talent
 * window's text (ui/talent-text.ts) reads this table.
 */

import { decimal, percent, tr } from '../../i18n/index.ts';
const pct = (n: number): string => `${Math.round(n * 100) / 100}${percent()}`.replace('.', decimal());

export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'druid.feralInstinct': (v) => tr`Augmente de ${pct(v)} la menace que tu génères en forme d’ours.`,
  'druid.predatoryStrikes': (v) => tr`Augmente ta puissance d’attaque en mêlée de ${pct(v)} de ton niveau en forme de félin ou d’ours.`,
  'druid.reflection': (v) => tr`Permet à ${pct(v)} de ta régénération de mana de se poursuivre pendant l’incantation.`,
  'druid.furor': (v) => tr`Quand tu prends la forme d’ours, tu as ${pct(v)} de chances de gagner 10 rage ; quand tu prends la forme de félin, ${pct(v)} de chances de gagner 40 énergie.`,
  'druid.leaderOfThePack': () => tr('En forme de félin ou d’ours, augmente de 3 % les chances de coup critique en mêlée et à distance des membres de ton groupe.'),
  'druid.omenOfClarity': (v, v2) => tr`Tant qu’Augure de clarté est actif, tes attaques en mêlée ont une chance (${pct(v).replace(percent(), '')} fois par minute en moyenne, selon la vitesse de l’arme) de faire que ton prochain sort ne coûte rien, au plus une fois toutes les ${Math.round(v2 / 1000)} s.`,
  'druid.naturesGrasp': () => tr('Tant que Sarments est actif, les attaques en mêlée que tu subis peuvent immobiliser l’attaquant dans des sarments ; l’effet s’épuise après un déclenchement.'),
  'druid.swiftmend': () => tr('Consomme un effet de Récupération ou de Rétablissement sur la cible et la soigne aussitôt de tout ce qu’il lui aurait rendu sur toute sa durée.'),
};
