/*
 * The talents the game does not play, or not yet: what each does in Classic (one sentence, with no per-rank number: the world carries none of them,
 * since there is no effect to take them from), and why the game has no mechanic for the ones whose reason is not one of the shared codes. The window shows
 * the sentence in gold and the reason in grey under it (`noMechanicLine`), so a player reads what the talent is and that it does nothing here.
 */

/** The talents imported as « pending »: the game will have them, it does not yet (`docs/sim/class-mechanics.md`). */
import { tr } from '../../i18n/index.ts';
export const PENDING_TALENTS: ReadonlySet<string> = new Set<string>();

/** The reason of a talent whose code is `other`, in the sentence that finishes « Sans effet dans ce jeu : … ». */
export const TALENT_WHY: Readonly<Record<string, string>> = {
  'Lightwell': tr('le combat n’a pas d’objet sur lequel le groupe puisse cliquer'),
};

/** What a talent with no effect in the game does in Classic, by its name (the names are the client's: two classes may share one, they do the same). */
export const TALENT_WHAT: Readonly<Record<string, string>> = {
  'Arctic Reach': tr('Augmente la portée de tes sorts de Givre et le rayon de leurs zones d’effet.'),
  'Bestial Swiftness': tr('Augmente ta vitesse de déplacement en extérieur.'),
  'Clever Traps': tr('Augmente la durée des effets de tes pièges de givre et les dégâts de tes pièges de feu.'),
  'Demonic Sacrifice': tr('Sacrifie ton démon pour obtenir un bonus qui dépend de lui.'),
  'Destructive Reach': tr('Augmente la portée de tes sorts de Destruction.'),
  'Elusiveness': tr('Réduit le temps de recharge de Disparition et d’Aveuglement.'),
  'Entrapment': tr('Tes pièges ont une chance d’immobiliser les cibles qu’ils touchent.'),
  'Fel Domination': tr('Ta prochaine invocation de démon est beaucoup plus rapide et coûte moitié moins de mana.'),
  'Feline Swiftness': tr('Augmente ta vitesse de déplacement.'),
  'Flame Throwing': tr('Augmente la portée de tes sorts de Feu.'),
  'Grim Reach': tr('Augmente la portée de tes sorts d’Affliction.'),
  'Hawk Eye': tr('Augmente la portée de tes armes à distance.'),
  'Holy Reach': tr('Augmente la portée de Châtiment et de Flammes sacrées, et le rayon de Prière de guérison et de Nova sacrée.'),
  'Improved Concentration Aura': tr('Augmente l’effet de ton Aura de concentration.'),
  'Improved Curse of Exhaustion': tr('Augmente le ralentissement de ta Malédiction de fatigue.'),
  'Improved Enslave Demon': tr('Réduit les pénalités du démon asservi et les chances qu’il résiste.'),
  'Improved Eyes of the Beast': tr('Augmente la durée de Œil de la bête.'),
  'Improved Ghost Wolf': tr('Réduit le temps d’incantation de Loup fantôme.'),
  'Improved Intercept': tr('Réduit le temps de recharge d’Interception.'),
  'Improved Reincarnation': tr('Réduit le temps de recharge de Réincarnation et augmente la vie et la mana que tu retrouves.'),
  'Improved Revive Pet': tr('Ressusciter le familier coûte moins de mana, se lance plus vite et rend plus de vie.'),
  'Improved Sap': tr('Ton Assommer a une chance de ne pas te sortir du camouflage.'),
  'Improved Sprint': tr('Sprint a une chance de supprimer les effets de ralentissement et d’immobilisation.'),
  'Improved Wing Clip': tr('Ta Coupure d’ailes a une chance d’immobiliser la cible.'),
  'Lasting Judgement': tr('Augmente la durée de tes Jugements de la Lumière et de Sagesse.'),
  'Lightwell': tr('Invoque une Fontaine de lumière que les membres du groupe utilisent pour se soigner.'),
  'Master of Deception': tr('Réduit les chances que les ennemis te détectent quand tu es camouflé.'),
  'Nature\'s Reach': tr('Augmente la portée de tes sorts d’Équilibre.'),
  'Pathfinding': tr('Augmente la vitesse que te donnent les Aspects du guépard et de la meute.'),
  'Pursuit of Justice': tr('Augmente ta vitesse de déplacement.'),
  'Shadow Reach': tr('Augmente la portée de tes sorts d’Ombre.'),
  'Storm Reach': tr('Augmente la portée d’Éclair et de Chaîne d’éclairs.'),
  'Totemic Mastery': tr('Tes totems agissent sur une zone plus large.'),
  'Trap Mastery': tr('Réduit les chances que tes pièges soient résistés.'),
};

/**
 * What a modifier is said to change where the world's spells cannot name it (poisons and totems are no class line, a judgement has no French name):
 * by talent name, then by the modifier's op.
 */
export const TALENT_SCOPE: Readonly<Record<string, Partial<Record<string, string>>>> = {
  'Call of Flame': { damage: tr('tes totems de Feu') },
  'Improved Fire Totems': { threat: tr('tes totems de Feu') },
  'Improved Poisons': { procChance: tr('tes poisons') },
  'Vile Poisons': { damage: tr('tes poisons'), dot: tr('tes poisons') },
};

/** What an « all effects » modifier changes where the spells it matches are no class line (a judgement has no French name): the whole noun phrase, by talent name. */
export const TALENT_NOUN: Readonly<Record<string, string>> = {
  'Improved Weapon Totems': tr('les dégâts de feu de ton Totem Langue de feu'),
  'Improved Health Funnel': tr('la vie que ta Captation de vie rend à ton démon'),
  'Improved Firestone': tr('les dégâts de l’attaque de ta Pierre de feu'),
  'Improved Spellstone': tr('l’absorption de ta Pierre de sort'),
  'Improved Seal of Righteousness': tr('les dégâts du Jugement de ton Sceau de piété'),
  'Improved Seal of the Crusader': tr('les dégâts du Sacré subis par la cible sous l’effet du Jugement de ton Sceau du croisé'),
};
