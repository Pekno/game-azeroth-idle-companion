/*
 * The French sentences of the shaman's talent scripts (src/sim/combat/talent-scripts/shaman.ts), by script id, from the value of the rank held
 * (`v`) and the second value (`v2`, none of these scripts has one), in the window's voice (« tu »).
 */

const num = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');

export const TEXT: Record<string, (v: number, v2: number) => string> = {
  'shaman.shieldSpecialization': (v) => `Augmente de ${num(v)} % la valeur de blocage de ton bouclier.`,
  'shaman.ancestralKnowledge': (v) => `Augmente ta mana maximale de ${num(v)} %.`,
  'shaman.fireNovaDelay': (v) => `Réduit de ${num(Math.abs(v) / 1000)} s le délai avant l’explosion de ton Totem Nova de feu.`,
  'shaman.parry': () => 'Te permet de parer les attaques en mêlée.',
};
