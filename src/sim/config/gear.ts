/** The genre's item budget by slot (CONFIG.gear.slotWeight). */
const SLOT_WEIGHT = {
  head: 1, chest: 1, legs: 1,
  shoulders: 0.75, hands: 0.75, waist: 0.75, feet: 0.75,
  neck: 0.55, back: 0.55, wrist: 0.55, ring: 0.55, ring2: 0.55,
  trinket: 0.7, trinket2: 0.7,
  weapon: 0.9, offhand: 0.55, ranged: 0.4,
  // The cosmetic slots are worth nothing: no stat, no score, no budget.
  shirt: 0, tabard: 0,
} as const;
const TWO_HAND = 1.6;
/** A full doll's weight: every slot, the hands holding the heavier of a two-hander or a weapon and an off hand (12.15). */
const FULL_DOLL = Object.values(SLOT_WEIGHT).reduce<number>((s, w) => s + w, 0) - SLOT_WEIGHT.weapon - SLOT_WEIGHT.offhand + Math.max(TWO_HAND, SLOT_WEIGHT.weapon + SLOT_WEIGHT.offhand);
const QUALITY = { gray: 0, white: 0.7, green: 1, blue: 1.6, purple: 2.4 } as const;
export type Quality = keyof typeof QUALITY;

export const gear = {
  /** Gear is the progression: a blue is worth 1.6 greens, a purple 2.4. */
  quality: QUALITY,
  /**
   * Item score = level × quality × slot weight (the genre's item budget by slot).
   * A two-hand weapon weighs `twoHand` in the weapon slot and leaves the off hand empty.
   */
  slotWeight: SLOT_WEIGHT,
  twoHand: TWO_HAND,
  /**
   * gearK = 1 + GS / (perLevel × hero level): fights last 1/√gearK, the hero takes 1/gearK of the damage.
   * Relative to the level, since item scores grow with it and monsters don't get tougher with it. A full doll at
   * the hero's level: whites 1.24, greens 1.34, blues 1.54, purples 1.81 (fights −13 / −19 / −26 %, damage −25 / −35 / −45 %).
   */
  perLevel: 36,
  /**
   * The gear score of a full doll of greens, per level (the slot weights' sum, 12.15): what the other players' `k` counts in
   * (levels.ts fullGreenGs).
   */
  fullGreen: FULL_DOLL * QUALITY.green,
  /**
   * The share of that doll a level asks for (levels.ts recommendedGs): what a hero really wears by then, measured on the climb.
   * The finder's « Équipement conseillé » and the strangers' refusals; a zone's still reads `fullGreen` (levels.ts zoneGs).
   */
  recommendedK: [[1, 0.25], [13, 0.28], [16, 0.33], [20, 0.4], [25, 0.55], [30, 0.6], [35, 0.66], [40, 0.78], [45, 0.87], [50, 1], [60, 1]] as ReadonlyArray<readonly [number, number]>,
  /** Under this share of the recommended score, a zone reads one difficulty harder and the hero is sent elsewhere first. */
  short: 0.7,
  /**
   * How well an item suits a class's role (items.ts roleFit), from the spec's stat weights (base.json `specs`):
   * share = the item's stat points weighted by the spec / its stat points; fit = share / `full` between `min` and 1, times
   * 1 − the spec's `armor` × `armorStep` per armor type under the heaviest the class wears (a priest's robe costs a
   * tank 3 steps). A stat-less piece of a lighter armor type than the class's heaviest counts `bare` (a robe isn't a
   * warrior's). `need`: the fit from which a piece is wanted at all (a Need, an upgrade that counts); `laterGap`: a
   * piece kept in the bag for a later level is at most that many levels above the hero's wear level.
   * `needValue`: the same threshold on the worth fit (items.ts valueFit: Pawn's sum over the 85th percentile of the same slot's items within three levels), what `wants` and the people's pools ask; `need` stays the stat share's, for the Dungeon Set's pick.
   */
  fit: { min: 0.35, full: 0.5, armorStep: 0.15, need: 0.75, needValue: 0.65, bare: 0.5, laterGap: 5 },
  /**
   * The gear of the people who aren't the hero (sim/mate-gear.ts generateGear): strangers, guild members, PvP enemies
   * wear real items of the world, drawn from what a person of their class and role can get (the loot tables, the quest rewards),
   * and go through the hero's own computation (combat/stats.ts heroUnit). A person has a `k`: the share of a full green doll's
   * gear score at their level (1: greens of their level, 1.5: blues). Every slot aims at an item whose level × quality is
   * `k` × the person's `spread` × their level (a draw from their name, ± `spread`: two people of one level really differ),
   * picked by closeness (`sigma`, a share of the target) among the items made for the spec (the fit to the power `fitPower`)
   * whose wear level is within `band` levels under theirs (the share of the level, at least `bandMin`; wider when it holds
   * nothing). `par`: the k of a stranger with no gear score, by level (a player who queues for a dungeon wears the tier of his
   * level: greens to 30, the dungeon blues by 60). `kMin` / `kMax` bound any k. `setups`: the hands by class and role, as
   * weighted picks of `two` (a two-hander), `shield`, `held` (a held off-hand item) and `dual` (a second one-hander); a tank
   * that can hold a shield always has one.
   */
  mate: {
    par: [[1, 1], [30, 1], [60, 1.5]] as ReadonlyArray<readonly [number, number]>,
    kMin: 0.3,
    kMax: 2,
    /**
     * What a level's items make of a `k`, by role, calibrated on the doll this replaced (tests/unit/fixtures/stranger-baseline.json;
     * the first dungeons' wipes, balance block `dungeons`): low-level greens carry little Stamina and Intellect, so the tank and the
     * healer who queue at 18 wear better than the damage dealers, who would otherwise outdo a hero in greens.
     */
    mix: {
      tank: [[1, 1.7], [20, 1.7], [30, 1.1], [60, 1]],
      heal: [[1, 1.7], [20, 1.7], [30, 1.1], [60, 1]],
      dps: [[1, 1.3], [15, 1.3], [30, 1], [45, 0.93], [60, 0.93]],
    } as Record<'tank' | 'heal' | 'dps', ReadonlyArray<readonly [number, number]>>,
    spread: 0.2,
    sigma: 0.15,
    fitPower: 3,
    statless: 0.4,
    band: 0.2,
    bandMin: 4,
    setups: {
      Guerrier: { tank: [['shield', 1]], dps: [['two', 3], ['dual', 2]] },
      Paladin: { tank: [['shield', 1]], heal: [['shield', 3], ['held', 1]], dps: [['two', 1]] },
      Chasseur: { dps: [['two', 3], ['dual', 2]] },
      Voleur: { dps: [['dual', 1]] },
      'Prêtre': { heal: [['held', 1], ['two', 1]], dps: [['held', 1], ['two', 1]] },
      Chaman: { heal: [['shield', 2], ['held', 1], ['two', 1]], dps: [['shield', 2], ['held', 1], ['two', 1]] },
      Mage: { dps: [['held', 1], ['two', 1]] },
      'Démoniste': { dps: [['held', 1], ['two', 1]] },
      Druide: { tank: [['two', 2], ['held', 1]], heal: [['held', 1], ['two', 1]], dps: [['two', 1]] },
    } as Record<string, Partial<Record<string, ReadonlyArray<readonly [string, number]>>>>,
  },
} as const;
