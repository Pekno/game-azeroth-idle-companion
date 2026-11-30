/*
 * The warrior's talent scripts in French, one sentence each, in the style of the game's spell tooltips and the window's voice (« tu »): `v` and
 * `v2` are the values of the rank the talent window shows (src/sim/combat/talent-scripts/warrior.ts says what each script does).
 */
export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'warrior.angerManagement': () => 'Te donne environ 1 rage toutes les 3 s en combat.',
  'warrior.anticipation': (v) => `Augmente ta compétence de défense de ${v}.`,
  'warrior.dualWieldSpecialization': (v) => `Augmente de ${v} % les dégâts infligés par ton arme en main gauche.`,
  'warrior.deepWounds': (v) => `Tes coups critiques causent un saignement qui inflige ${v} % des dégâts moyens de ton arme en 12 s.`,
  'warrior.shieldSlam': () => 'Ajoute la valeur de blocage de ton bouclier aux dégâts du coup.',
  'warrior.bloodthirst': () => 'Tes 5 attaques en mêlée suivantes, dans les 8 s, te rendent des points de vie.',
  'warrior.improvedShieldBlock': (v) => `Ta Maîtrise du blocage bloque ${v} coup de plus avant de se dissiper.`,
  'warrior.tacticalMastery': (v) => `Tu conserves jusqu’à ${v} points de rage quand tu changes de posture (le reste est perdu).`,
  'warrior.lastStand': (v) => `Te rend aussitôt ${v} % de ta vie maximale, en plus de la hausse de vie maximale.`,
};
