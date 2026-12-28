/*
 * The rogue's talents that are scripts (src/sim/combat/talent-scripts/rogue.ts): one French sentence each, with the value of the rank held
 * (`v`, `v2` as the script reads them). The talents' window reads them; the other talents' texts are made from their effects.
 */

/** The creature types (CreatureType id − 1 is the bit) of a mask, in French, as « les bêtes, les géants et les humanoïdes ». */
import { decimal, tr } from '../../i18n/index.ts';
const TYPES_FR = [tr('aux bêtes'), tr('aux draconiens'), tr('aux démons'), tr('aux élémentaires'), tr('aux géants'), tr('aux morts-vivants'), tr('aux humanoïdes'), tr('aux bestioles'), tr('aux machines')];

/** « 1,67 »: the French write a decimal comma. */
const num = (n: number): string => String(Math.round(n * 100) / 100).replace('.', decimal());

function typesOf(mask: number): string {
  const names = TYPES_FR.filter((_, i) => Math.floor(mask / 2 ** i) % 2 === 1);
  if (names.length <= 1) return names[0] ?? tr('à certaines créatures');
  return tr`${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}

export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'rogue.dualWield': (v) => tr`Augmente de ${v} % les dégâts infligés par ta main gauche.`,
  'rogue.deadliness': (v) => tr`Augmente de ${v} % ta puissance d’attaque.`,
  'rogue.critAvoid': (v) => tr`Réduit de ${-v} % le risque que les attaques de mêlée te touchent par un coup critique.`,
  'rogue.rangedCritAvoid': (v) => tr`Réduit de ${-v} % le risque que les attaques à distance te touchent par un coup critique.`,
  'rogue.rangedAvoid': (v) => tr`Réduit de ${-v} % les chances que les attaques à distance te touchent.`,
  'rogue.spellAvoid': (v) => tr`Réduit de ${-v} % les chances que les sorts te touchent.`,
  'rogue.murder': (v, v2) => tr`Augmente de ${v} % les dégâts que tu infliges ${typesOf(v2)}.`,
  'rogue.serratedBlades': (v) => tr`Tes attaques physiques ignorent ${num(v)} points d’armure de la cible par niveau (${Math.round(v * 60)} au niveau 60).`,
  'rogue.setup': (v) => tr`Te donne ${v} % de chances d’ajouter un point de combo à ta cible quand tu esquives son attaque.`,
  'rogue.relentless': (v, v2) => tr`Tes mouvements de finition ont ${v} % de chances par point de combo de te rendre ${v2} points d’énergie.`,
  'rogue.ruthlessness': (v) => tr`Tes mouvements de finition ont ${v} % de chances d’ajouter un point de combo à ta cible.`,
  'rogue.bladeFlurry': () => tr('Tant que Déluge de lames agit, chacun de tes coups en mêlée inflige autant de dégâts à un autre ennemi proche.'),
};
