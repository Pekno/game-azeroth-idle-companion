import { CONTENT } from '../helpers/content.ts';
import { type SaveV2 } from '../../../src/save/schema.ts';
import { defaultSave } from '../../../src/sim/player.ts';

export const DEFAULTS = defaultSave(CONTENT);
export const NOW = 1_800_000_000_000;

/** A save as the v4 prototype writes it. */
export const V2: SaveV2 = {
  lvl: 22,
  xp: 0.4,
  gold: 99999,
  rep: 75,
  runs: 6,
  autoEq: false,
  compName: 'Lumifoi',
  desUntil: NOW + 20_000,
  guild: {
    name: 'Les Testeurs',
    members: [
      { n: 'Lumifoi', cls: 'Prêtre', col: '#cfe3ff', r: 'heal', lv: 22, loy: 64, on: false, nx: 12345 },
      { n: 'Ferblanc', cls: 'Guerrier', col: '#d0743c', r: 'tank', lv: 21, loy: 8 },
    ],
  },
  eq: {
    weapon: { n: 'Bâton des Ronces', q: 'blue', k: 'staff', sk: 'weapon', slot: 'Deux mains|Bâton', use: ['Druide', 'Mage'], st: ['44 - 70 Dégâts|Vitesse 3,20', '(17,8 dégâts par seconde)', '+5 Esprit', '+3 Intelligence'], eq: null, lv: 17, pr: 4000, sc: 37 },
    feet: { n: 'Bottes usées', q: 'white', k: 'boots', sk: 'feet', slot: 'Pieds|Cuir', use: ['Voleur', 'Druide', 'Chasseur'], st: ['28 Armure'], lv: 12, pr: 90 },
  },
  bag: [
    { n: 'Anneau du roncier', q: 'purple', k: 'ring', sk: 'ring', slot: 'Doigt|', use: ['Druide'], st: ['+6 Endurance', '+4 Esprit'], eq: 'Équipé : rend 3 points de mana toutes les 5 s.', lv: 17, pr: 7000 },
    { n: 'Fragment rouillé', q: 'gray', k: 'sword', pr: 276, use: [], slot: '|', st: [], lv: 0 },
  ],
};
