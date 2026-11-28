/*
 * The talents the game does not play, or not yet: what each does in Classic (one sentence, with no per-rank number: the world carries none of them,
 * since there is no effect to take them from), and why the game has no mechanic for the ones whose reason is not one of the shared codes. The window shows
 * the sentence in gold and the reason in grey under it (`noMechanicLine`), so a player reads what the talent is and that it does nothing here.
 */

/** The talents imported as « pending »: the game will have them, it does not yet (`docs/sim/class-mechanics.md`). */
export const PENDING_TALENTS: ReadonlySet<string> = new Set<string>();

/** The reason of a talent whose code is `other`, in the sentence that finishes « Sans effet dans ce jeu : … ». */
export const TALENT_WHY: Readonly<Record<string, string>> = {
  'Tactical Mastery': 'la rage n’est jamais vidée quand tu changes de posture',
  'Spirit of Redemption': 'il n’y a pas d’esprit après la mort : un personnage qui tombe est hors du combat',
  'Lightwell': 'le combat n’a pas d’objet sur lequel le groupe puisse cliquer',
};

/** What a talent with no effect in the game does in Classic, by its name (the names are the client's: two classes may share one, they do the same). */
export const TALENT_WHAT: Readonly<Record<string, string>> = {
  'Arctic Reach': 'Augmente la portée de tes sorts de Givre et le rayon de leurs zones d’effet.',
  'Bestial Swiftness': 'Augmente ta vitesse de déplacement en extérieur.',
  'Clever Traps': 'Augmente la durée des effets de tes pièges de givre et les dégâts de tes pièges de feu.',
  'Demonic Sacrifice': 'Sacrifie ton démon pour obtenir un bonus qui dépend de lui.',
  'Destructive Reach': 'Augmente la portée de tes sorts de Destruction.',
  'Elusiveness': 'Réduit le temps de recharge de Disparition et d’Aveuglement.',
  'Entrapment': 'Tes pièges ont une chance d’immobiliser les cibles qu’ils touchent.',
  'Eye of the Storm': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en incantant.',
  'Fel Concentration': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en canalisant un sort de drain.',
  'Fel Domination': 'Ta prochaine invocation de démon est beaucoup plus rapide et coûte moitié moins de mana.',
  'Feline Swiftness': 'Augmente ta vitesse de déplacement.',
  'Flame Throwing': 'Augmente la portée de tes sorts de Feu.',
  'Grim Reach': 'Augmente la portée de tes sorts d’Affliction.',
  'Hawk Eye': 'Augmente la portée de tes armes à distance.',
  'Healing Focus': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en lançant un sort de soins.',
  'Holy Reach': 'Augmente la portée de Châtiment et de Flammes sacrées, et le rayon de Prière de guérison et de Nova sacrée.',
  'Improved Arcane Missiles': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en canalisant Projectiles des arcanes.',
  'Improved Concentration Aura': 'Augmente l’effet de ton Aura de concentration.',
  'Improved Curse of Exhaustion': 'Augmente le ralentissement de ta Malédiction de fatigue.',
  'Improved Enslave Demon': 'Réduit les pénalités du démon asservi et les chances qu’il résiste.',
  'Improved Entangling Roots': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en lançant Sarments étreignants.',
  'Improved Eyes of the Beast': 'Augmente la durée de Œil de la bête.',
  'Improved Ghost Wolf': 'Réduit le temps d’incantation de Loup fantôme.',
  'Improved Intercept': 'Réduit le temps de recharge d’Interception.',
  'Improved Reincarnation': 'Réduit le temps de recharge de Réincarnation et augmente la vie et la mana que tu retrouves.',
  'Improved Revive Pet': 'Ressusciter le familier coûte moins de mana, se lance plus vite et rend plus de vie.',
  'Improved Sap': 'Ton Assommer a une chance de ne pas te sortir du camouflage.',
  'Improved Sprint': 'Sprint a une chance de supprimer les effets de ralentissement et d’immobilisation.',
  'Improved Wing Clip': 'Ta Coupure d’ailes a une chance d’immobiliser la cible.',
  'Intensity': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en incantant un sort de zone de Destruction.',
  'Iron Will': 'Augmente tes chances de résister aux étourdissements et aux charmes.',
  'Lasting Judgement': 'Augmente la durée de tes Jugements de la Lumière et de Sagesse.',
  'Lightwell': 'Invoque une Fontaine de lumière que les membres du groupe utilisent pour se soigner.',
  'Martyrdom': 'Quand tu subis des dégâts, tu as une chance d’incanter sans être retardé ni interrompu pendant un moment.',
  'Master of Deception': 'Réduit les chances que les ennemis te détectent quand tu es camouflé.',
  'Nature\'s Focus': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en lançant certains de tes sorts de druide.',
  'Nature\'s Reach': 'Augmente la portée de tes sorts d’Équilibre.',
  'Pathfinding': 'Augmente la vitesse que te donnent les Aspects du guépard et de la meute.',
  'Pursuit of Justice': 'Augmente ta vitesse de déplacement.',
  'Shadow Reach': 'Augmente la portée de tes sorts d’Ombre.',
  'Spirit of Redemption': 'Quand tu meurs, tu prends la forme d’un esprit pendant quelques secondes : tu peux soigner sans dépenser de mana.',
  'Spiritual Focus': 'Te donne une chance de ne pas être retardé quand tu subis des dégâts en lançant Éclair lumineux ou Lumière sacrée.',
  'Storm Reach': 'Augmente la portée d’Éclair et de Chaîne d’éclairs.',
  'Tactical Mastery': 'Tu conserves une partie de ta rage quand tu changes de posture.',
  'Totemic Mastery': 'Tes totems agissent sur une zone plus large.',
  'Trap Mastery': 'Réduit les chances que tes pièges soient résistés.',
  'Unbreakable Will': 'Augmente tes chances de résister aux étourdissements et aux peurs.',
  'Unyielding Faith': 'Augmente tes chances de résister aux peurs et aux désorientations.',
};

/**
 * What a modifier is said to change where the world's spells cannot name it (poisons and totems are no class line, a judgement has no French name):
 * by talent name, then by the modifier's op.
 */
export const TALENT_SCOPE: Readonly<Record<string, Partial<Record<string, string>>>> = {
  'Call of Flame': { damage: 'tes totems de Feu' },
  'Improved Fire Totems': { threat: 'tes totems de Feu' },
  'Improved Poisons': { procChance: 'tes poisons' },
  'Vile Poisons': { damage: 'tes poisons', dot: 'tes poisons' },
};

/** What an « all effects » modifier changes where the spells it matches are no class line (a judgement has no French name): the whole noun phrase, by talent name. */
export const TALENT_NOUN: Readonly<Record<string, string>> = {
  'Improved Weapon Totems': 'les dégâts de feu de ton Totem Langue de feu',
  'Improved Health Funnel': 'la vie que ta Captation de vie rend à ton démon',
  'Improved Firestone': 'les dégâts de l’attaque de ta Pierre de feu',
  'Improved Spellstone': 'l’absorption de ta Pierre de sort',
  'Improved Seal of Righteousness': 'les dégâts du Jugement de ton Sceau de piété',
  'Improved Seal of the Crusader': 'les dégâts du Sacré subis par la cible sous l’effet du Jugement de ton Sceau du croisé',
};
