/**
 * What one more of a stat is worth to each class in each role, by level bracket (src/sim/item-value.ts reads it; the game never measures).
 * MADE BY `npm run gear:weights` (tools/gear-weights, docs/commands/gear-weights.md); do not edit by hand, run it again when the combat engine,
 * a class's kit or the world's items change a lot.
 *
 * How: the way Classic's players make a Pawn scale, by simulation. For a class in a role at a level, in a representative gear doll (the world's own
 * blues and under, chosen by the old item level x spec rule), the game's engine fights a fixed target: the training dummy at the level (a
 * level-63 raid boss's hit, glancing and crit suppression at 60) for damage dealers (damage a second, 120 s, so a caster's mana runs low),
 * an ally held at 55 % life for healers (effective healing a second, 150 s: Intellect, Spirit and mp5 count as the casts they pay for) and a boss-level
 * foe that swings for 4 % of the tank's life for tanks (the square root of threat a second times the seconds its life lasts). It fights again with 1x and
 * 2x a small step of ONE stat added and the gain of the measure per point (its log, so every class's gain is a share) over the same for the spec's
 * main stat (the highest in base.json `specs`; when the measure hardly sees it, the strongest of the stats a piece is mostly made of: each cell's `main`) is the weight: the main stat is 1. Hit and spell hit are fitted as a line that stops at a cap
 * (a + b x up to c, flat after) over 0 to 14 %, so `hit` / `spellHit` hold the cap, the percent of GEAR hit past which nothing is gained, and their
 * weight is the slope below it. A weight under 0.005 is 0 (and a negative one, noise, is 0). `sp<school>` is the weight of spell power of that school
 * alone (the generic `sp` is every school's), measured for the schools the class casts.
 * Run: 100 seeds a fight, levels 20, 30, 40, 50, 60, 80 cells in 103 s on 15 workers.
 */
export const weights = {
  brackets: [20, 30, 40, 50, 60],
  /** The one weight that is not measured: Stamina's floor (of the main stat's 1) for the roles whose meter does not die (damage dealers, healers); see src/sim/item-value.ts. */
  staFloor: 0.1,
  specs: {
    'Guerrier:tank': {
      20: { main: 'sta', hit: 5, spellHit: 0, w: { wdps: 2.63, dodge: 1.25, parry: 1.25, hit: 1.17, sta: 1, crit: 0.67, block: 0.61, defense: 0.52, str: 0.36, agi: 0.18, ap: 0.17, blockValue: 0.17, armor: 0.02 } },
      30: { main: 'sta', hit: 5, spellHit: 0, w: { wdps: 2.9, hit: 1.74, crit: 1.68, sta: 1, dodge: 0.92, parry: 0.92, defense: 0.64, str: 0.45, agi: 0.28, blockValue: 0.26, ap: 0.21, block: 0.11, armor: 0.027 } },
      40: { main: 'sta', hit: 4, spellHit: 0, w: { hit: 3.79, wdps: 3.55, dodge: 3.42, parry: 3.42, crit: 1.96, defense: 1.6, block: 1.32, sta: 1, str: 0.51, agi: 0.37, blockValue: 0.36, ap: 0.24, armor: 0.033 } },
      50: { main: 'sta', hit: 5, spellHit: 0, w: { wdps: 3.43, crit: 3.14, hit: 3.08, dodge: 2.78, parry: 2.78, defense: 1.85, sta: 1, blockValue: 0.56, str: 0.55, agi: 0.49, ap: 0.26, armor: 0.029 } },
      60: { main: 'sta', hit: 7.5, spellHit: 0, w: { dodge: 7.84, parry: 7.84, hit: 5.76, wdps: 3.29, crit: 3.27, defense: 2.82, sta: 1, str: 0.59, agi: 0.47, blockValue: 0.43, ap: 0.28, block: 0.1, armor: 0.028 } },
    },
    'Guerrier:dps': {
      20: { main: 'str', hit: 5, spellHit: 0, w: { wdps: 7.91, crit: 3.04, hit: 1.99, str: 1, ap: 0.51, agi: 0.26 } },
      30: { main: 'str', hit: 4.5, spellHit: 3.5, w: { wdps: 6.96, crit: 4.45, hit: 3.65, str: 1, ap: 0.5, agi: 0.28, spellHit: 0.009 } },
      40: { main: 'str', hit: 6, spellHit: 3.5, w: { crit: 7.53, wdps: 7.33, hit: 2.8, str: 1, ap: 0.5, agi: 0.45, spellHit: 0.041 } },
      50: { main: 'str', hit: 6, spellHit: 2, w: { crit: 11.91, wdps: 7.24, hit: 6.15, str: 1, agi: 0.51, ap: 0.5, spellHit: 0.25 } },
      60: { main: 'str', hit: 7.5, spellHit: 0, w: { crit: 14.4, wdps: 7.64, hit: 6.88, str: 1, agi: 0.68, ap: 0.5 } },
    },
    'Paladin:tank': {
      20: { main: 'sta', hit: 3.5, spellHit: 0, w: { wdps: 1.52, dodge: 1.22, parry: 1.22, sta: 1, hit: 0.81, block: 0.7, defense: 0.52, crit: 0.52, str: 0.23, agi: 0.18, blockValue: 0.16, ap: 0.11, armor: 0.021 } },
      30: { main: 'sta', hit: 2.5, spellHit: 0, w: { wdps: 1.75, dodge: 1.61, parry: 1.61, sta: 1, crit: 0.96, hit: 0.92, block: 0.91, defense: 0.71, str: 0.27, agi: 0.23, blockValue: 0.21, ap: 0.12, armor: 0.029 } },
      40: { main: 'sta', hit: 0, spellHit: 0, w: { dodge: 2.94, parry: 2.94, wdps: 2.24, defense: 1.36, block: 1.21, crit: 1.11, sta: 1, str: 0.34, blockValue: 0.33, agi: 0.3, ap: 0.16, armor: 0.031 } },
      50: { main: 'sta', hit: 0, spellHit: 0, w: { dodge: 2.41, parry: 2.41, wdps: 2.36, crit: 1.76, defense: 1.67, sta: 1, blockValue: 0.93, block: 0.58, str: 0.41, agi: 0.34, ap: 0.17, armor: 0.029 } },
      60: { main: 'sta', hit: 0.5, spellHit: 0, w: { hit: 4.18, defense: 2.45, wdps: 2.39, crit: 1.94, dodge: 1.69, parry: 1.69, sta: 1, blockValue: 0.98, block: 0.47, str: 0.41, agi: 0.39, ap: 0.17, armor: 0.032 } },
    },
    'Paladin:heal': {
      20: { main: 'healing', hit: 0, spellHit: 0, w: { healing: 1, mp5: 0.072 } },
      30: { main: 'healing', hit: 0, spellHit: 0, w: { healing: 1, mp5: 0.62 } },
      40: { main: 'healing', hit: 0, spellHit: 0, w: { spellCrit: 4.25, int: 2.3, mp5: 1.6, healing: 1 } },
      50: { main: 'healing', hit: 0, spellHit: 0, w: { mp5: 2.64, healing: 1 } },
      60: { main: 'healing', hit: 0, spellHit: 0, w: { mp5: 4.82, healing: 1, spi: 0.3 } },
    },
    'Paladin:dps': {
      20: { main: 'str', hit: 5, spellHit: 3.5, w: { wdps: 7.16, crit: 3.28, hit: 2.76, str: 1, spellHit: 0.77, sp: 0.56, spholy: 0.56, ap: 0.5, spellCrit: 0.33, agi: 0.25, int: 0.011 } },
      30: { main: 'str', hit: 5, spellHit: 3, w: { wdps: 7.11, hit: 4.24, crit: 4.24, str: 1, mp5: 0.8, spellHit: 0.62, sp: 0.61, spholy: 0.61, ap: 0.5, int: 0.41, spellCrit: 0.36, agi: 0.25, spi: 0.19 } },
      40: { main: 'str', hit: 5.5, spellHit: 3, w: { wdps: 7.09, crit: 6.25, hit: 5.56, str: 1, ap: 0.5, agi: 0.36, spellHit: 0.062 } },
      50: { main: 'str', hit: 5.5, spellHit: 0.5, w: { crit: 13.56, wdps: 6.93, hit: 5.28, str: 1, agi: 0.73, ap: 0.49, spellHit: 0.096 } },
      60: { main: 'str', hit: 7.5, spellHit: 14, w: { crit: 13.32, hit: 9.9, wdps: 6.44, str: 1, agi: 0.67, ap: 0.46, spellHit: 0.18 } },
    },
    'Chasseur:dps': {
      20: { main: 'agi', hit: 5, spellHit: 0, w: { rdps: 9.41, hit: 3.79, crit: 3.19, mp5: 1.25, agi: 1, rap: 0.87, int: 0.8, spi: 0.2 } },
      30: { main: 'agi', hit: 5, spellHit: 0, w: { rdps: 9.1, crit: 5.75, hit: 4.82, mp5: 1.59, int: 1.13, agi: 1, rap: 0.83, spi: 0.28 } },
      40: { main: 'agi', hit: 5.5, spellHit: 0, w: { rdps: 9.13, crit: 7.72, hit: 5.97, mp5: 2.91, int: 1.63, agi: 1, rap: 0.81, spi: 0.48 } },
      50: { main: 'agi', hit: 5.5, spellHit: 0, w: { crit: 10.02, rdps: 7.73, hit: 5.93, mp5: 1.99, int: 1.9, agi: 1, rap: 0.78 } },
      60: { main: 'agi', hit: 0, spellHit: 0, w: { crit: 11.53, rdps: 9.32, int: 2.45, agi: 1, rap: 0.76, mp5: 0.39 } },
    },
    'Voleur:dps': {
      20: { main: 'agi', hit: 13, spellHit: 0.5, w: { wdps: 9.33, crit: 3.3, spellHit: 1.65, hit: 1.01, agi: 1, str: 0.82, ap: 0.79, sp: 0.57, spellCrit: 0.15 } },
      30: { main: 'agi', hit: 13, spellHit: 2, w: { wdps: 8.16, crit: 4.15, hit: 2.41, sp: 1.61, spellHit: 1.5, agi: 1, str: 0.81, ap: 0.78, spellCrit: 0.25 } },
      40: { main: 'agi', hit: 14, spellHit: 2, w: { wdps: 7.42, crit: 5.52, spellHit: 3.4, hit: 3.08, sp: 1.39, agi: 1, str: 0.78, ap: 0.76, spellCrit: 0.42 } },
      50: { main: 'agi', hit: 14, spellHit: 3, w: { wdps: 7.22, crit: 6.18, hit: 3.46, spellHit: 2.46, sp: 1.82, agi: 1, str: 0.77, ap: 0.75, spellCrit: 0.39 } },
      60: { main: 'agi', hit: 14, spellHit: 13, w: { crit: 8.68, wdps: 7.27, hit: 4.25, spellHit: 3.53, sp: 1.02, agi: 1, str: 0.7, ap: 0.68, spellCrit: 0.56 } },
    },
    'Prêtre:heal': {
      20: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.2, int: 1, spellCrit: 0.83, healing: 0.52, spi: 0.37 } },
      30: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.05, int: 1, spellCrit: 0.86, healing: 0.43, sta: 0.35, spi: 0.14 } },
      40: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.05, int: 1, spellCrit: 0.84, healing: 0.35, sta: 0.21, spi: 0.16 } },
      50: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.58, spellCrit: 1.53, int: 1, healing: 0.39, sta: 0.33, spi: 0.096 } },
      60: { main: 'int', hit: 0, spellHit: 0, w: { spellCrit: 2.36, mp5: 1.56, int: 1, spi: 0.66, sta: 0.37, healing: 0.33 } },
    },
    'Prêtre:dps': {
      20: { main: 'int', hit: 5, spellHit: 3, w: { rdps: 9.19, crit: 2.26, sp: 1.92, hit: 1.85, spellCrit: 1.3, spholy: 1.18, int: 1, mp5: 0.88, spellHit: 0.84, spshadow: 0.82, spi: 0.78, rap: 0.64, agi: 0.17 } },
      30: { main: 'int', hit: 5, spellHit: 3, w: { rdps: 10.82, crit: 4.09, hit: 3.33, sp: 2.07, spshadow: 1.44, spellCrit: 1.26, int: 1, spellHit: 0.95, rap: 0.76, spholy: 0.68, sta: 0.28, agi: 0.27 } },
      40: { main: 'int', hit: 5.5, spellHit: 3, w: { rdps: 6.85, crit: 2.98, hit: 2.64, spellCrit: 1.51, sp: 1.27, spellHit: 1.06, int: 1, spshadow: 0.9, rap: 0.48, spholy: 0.41, sta: 0.4, agi: 0.16 } },
      50: { main: 'int', hit: 5, spellHit: 2.5, w: { rdps: 4.63, spellHit: 3.79, hit: 2.93, crit: 2.85, spellCrit: 2.24, sp: 1.56, spshadow: 1.12, int: 1, sta: 0.5, spholy: 0.48, rap: 0.33, agi: 0.15, mp5: 0.04 } },
      60: { main: 'int', hit: 8.5, spellHit: 4.5, w: { spellHit: 4.09, spellCrit: 1.13, int: 1, sp: 0.89, spshadow: 0.89, rdps: 0.87, mp5: 0.77, hit: 0.6, crit: 0.56, spi: 0.16, rap: 0.062, agi: 0.027 } },
    },
    'Chaman:heal': {
      20: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.53, int: 1, spellCrit: 0.76, healing: 0.36, spi: 0.3 } },
      30: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.55, spellCrit: 1.17, int: 1, healing: 0.43, spi: 0.27 } },
      40: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.31, int: 1, spellCrit: 0.96, spi: 0.25, healing: 0.23 } },
      50: { main: 'int', hit: 0, spellHit: 0, w: { spellCrit: 1.73, mp5: 1.67, int: 1, spi: 0.37, healing: 0.27 } },
      60: { main: 'int', hit: 0, spellHit: 0, w: { spellCrit: 1.21, int: 1, mp5: 0.62, healing: 0.12 } },
    },
    'Chaman:dps': {
      20: { main: 'str', hit: 4, spellHit: 3.5, w: { wdps: 7.15, hit: 2.6, crit: 2.38, spellHit: 1.42, str: 1, mp5: 0.85, int: 0.78, sp: 0.68, spi: 0.54, spfire: 0.52, ap: 0.5, spellCrit: 0.37, agi: 0.19, spnature: 0.17 } },
      30: { main: 'str', hit: 5, spellHit: 3.5, w: { wdps: 7.09, hit: 4.33, crit: 4.05, spellHit: 2.51, str: 1, spellCrit: 0.92, sp: 0.9, int: 0.88, spfire: 0.69, mp5: 0.61, ap: 0.5, agi: 0.25, spnature: 0.23 } },
      40: { main: 'str', hit: 6, spellHit: 3.5, w: { crit: 7.95, wdps: 7.06, hit: 3.86, spellHit: 3.02, spellCrit: 1.56, mp5: 1.43, int: 1.13, str: 1, sp: 0.77, spfire: 0.62, ap: 0.5, agi: 0.47, spi: 0.21, spnature: 0.16 } },
      50: { main: 'str', hit: 4.5, spellHit: 3, w: { crit: 11.81, hit: 10.53, spellHit: 8.23, wdps: 7.04, spellCrit: 1.84, mp5: 1.64, int: 1.24, str: 1, sp: 0.84, spfire: 0.72, agi: 0.61, ap: 0.5, spi: 0.33, spnature: 0.12 } },
      60: { main: 'str', hit: 5.5, spellHit: 9.5, w: { crit: 16.11, hit: 12.51, wdps: 7.03, spellHit: 5.47, mp5: 2.57, int: 1.67, spellCrit: 1.14, str: 1, agi: 0.8, spi: 0.66, sp: 0.5, ap: 0.5, spfire: 0.44, spnature: 0.067 } },
    },
    'Mage:dps': {
      20: { main: 'int', hit: 5, spellHit: 0.5, w: { spellHit: 4.03, rdps: 3.85, spellCrit: 1.77, sp: 1.58, spfrost: 1.37, int: 1, mp5: 0.94, crit: 0.85, hit: 0.56, rap: 0.27, spfire: 0.25, spi: 0.17, agi: 0.065 } },
      30: { main: 'int', hit: 5.5, spellHit: 0, w: { rdps: 2.94, spellCrit: 2.28, sp: 1.57, spfrost: 1.38, hit: 1.01, crit: 1.01, int: 1, mp5: 0.97, spfire: 0.23, rap: 0.21, agi: 0.064 } },
      40: { main: 'int', hit: 5, spellHit: 3, w: { spellCrit: 3.77, rdps: 3.07, sp: 1.37, hit: 1.22, crit: 1.22, spfrost: 1.18, mp5: 1.12, int: 1, spellHit: 0.33, rap: 0.22, spfire: 0.21, spi: 0.075, agi: 0.07 } },
      50: { main: 'int', hit: 5, spellHit: 3, w: { spellCrit: 5.6, rdps: 2.3, crit: 1.55, mp5: 1.41, sp: 1.32, spfrost: 1.18, int: 1, hit: 0.94, spi: 0.72, spellHit: 0.69, rap: 0.16, spfire: 0.16, agi: 0.072 } },
      60: { main: 'int', hit: 7.5, spellHit: 8.5, w: { spellHit: 11.34, spellCrit: 5.71, rdps: 2.7, crit: 2.11, hit: 1.99, mp5: 1.55, spi: 1.1, int: 1, sp: 0.9, spfrost: 0.73, rap: 0.19, spfire: 0.17, agi: 0.1 } },
    },
    'Démoniste:dps': {
      20: { main: 'sp', hit: 5, spellHit: 3, w: { rdps: 2.81, sp: 1, spshadow: 0.79, crit: 0.68, hit: 0.6, mp5: 0.54, spellHit: 0.48, int: 0.31, spellCrit: 0.24, rap: 0.2, spfire: 0.19, sta: 0.18, spi: 0.057, agi: 0.051 } },
      30: { main: 'sp', hit: 5, spellHit: 3, w: { rdps: 2.37, hit: 1.04, spshadow: 1.04, sp: 1, crit: 0.88, spellHit: 0.63, spellCrit: 0.34, mp5: 0.33, rap: 0.17, int: 0.074, agi: 0.055 } },
      40: { main: 'sp', hit: 5.5, spellHit: 3, w: { rdps: 1.74, sp: 1, spshadow: 0.94, spellHit: 0.85, crit: 0.79, hit: 0.71, spellCrit: 0.5, mp5: 0.39, int: 0.2, rap: 0.12, sta: 0.074, agi: 0.043 } },
      50: { main: 'sp', hit: 7, spellHit: 2, w: { spellCrit: 2.09, rdps: 1.74, spshadow: 1.03, spellHit: 1, sp: 1, crit: 0.96, mp5: 0.19, hit: 0.15, rap: 0.12, int: 0.098, agi: 0.049, sta: 0.041 } },
      60: { main: 'sp', hit: 0.5, spellHit: 9.5, w: { spellHit: 5.03, hit: 2.85, spellCrit: 1.8, rdps: 1.48, sp: 1, crit: 0.97, spshadow: 0.93, mp5: 0.53, int: 0.19, rap: 0.11, sta: 0.091, spi: 0.049, agi: 0.047 } },
    },
    'Druide:tank': {
      20: { main: 'sta', hit: 6, spellHit: 0, w: { wdps: 2.3, sta: 1, crit: 0.78, dodge: 0.71, hit: 0.64, parry: 0.38, str: 0.32, defense: 0.25, agi: 0.17, ap: 0.16, armor: 0.056 } },
      30: { main: 'sta', hit: 5, spellHit: 0, w: { wdps: 2.67, crit: 1.93, dodge: 1.69, parry: 1.69, hit: 1.63, sta: 1, defense: 0.57, str: 0.38, agi: 0.29, ap: 0.19, armor: 0.076 } },
      40: { main: 'sta', hit: 5.5, spellHit: 0, w: { crit: 3.55, wdps: 3.11, hit: 2.6, dodge: 1.97, parry: 1.97, sta: 1, defense: 0.72, str: 0.42, agi: 0.38, ap: 0.21, armor: 0.12 } },
      50: { main: 'sta', hit: 5, spellHit: 0, w: { hit: 2.92, wdps: 2.7, parry: 2.58, crit: 2.37, dodge: 1.68, sta: 1, defense: 0.99, str: 0.38, agi: 0.37, ap: 0.19, armor: 0.1 } },
      60: { main: 'sta', hit: 4.5, spellHit: 0, w: { crit: 4.96, hit: 3.71, dodge: 2.89, parry: 2.89, wdps: 2.32, sta: 1, agi: 0.43, str: 0.34, defense: 0.23, ap: 0.17, armor: 0.13 } },
    },
    'Druide:heal': {
      20: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 3.78, int: 1, spi: 0.91, healing: 0.71, spellCrit: 0.56 } },
      30: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 6.83, spi: 1.76, spellCrit: 1.7, healing: 1.58, int: 1 } },
      40: { main: 'int', hit: 0, spellHit: 0, w: { spi: 1.07, int: 1, mp5: 0.76, spellCrit: 0.52, healing: 0.37 } },
      50: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.51, spi: 1.04, int: 1, spellCrit: 0.78, healing: 0.27 } },
      60: { main: 'int', hit: 0, spellHit: 0, w: { mp5: 1.61, spi: 1.12, spellCrit: 1.09, int: 1, healing: 0.27 } },
    },
    'Druide:dps': {
      20: { main: 'agi', hit: 5, spellHit: 0, w: { wdps: 9.61, hit: 5.78, crit: 3.99, str: 1.34, agi: 1, ap: 0.67 } },
      30: { main: 'agi', hit: 5, spellHit: 0, w: { wdps: 8.36, hit: 6.29, crit: 5.16, str: 1.3, agi: 1, ap: 0.65 } },
      40: { main: 'agi', hit: 5, spellHit: 3, w: { hit: 9.42, wdps: 8.21, crit: 7.4, str: 1.21, agi: 1, ap: 0.58, spellHit: 0.29 } },
      50: { main: 'agi', hit: 5, spellHit: 3.5, w: { hit: 10.23, crit: 9.92, wdps: 6.97, str: 1.18, agi: 1, ap: 0.49, spellHit: 0.093 } },
      60: { main: 'agi', hit: 5, spellHit: 0, w: { crit: 13.19, hit: 11.49, wdps: 5.5, agi: 1, str: 0.93, ap: 0.39 } },
    },
  },
} as const;
