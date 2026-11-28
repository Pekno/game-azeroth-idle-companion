/**
 * The genre's numbers (Classic's): XP, life, coins and prices by level, so that what a player sees
 * reads as a lot or a little the way it does there. Rows of [level, value] are interpolated between
 * their levels (scale.ts curve). They are rounded anchors of the game's tables, as wikis document them.
 */
export const scale = {
  /**
   * NOT a target for the hero: the game sets no pace (the hero's climb is whatever the quests, kills and dungeons give; the
   * balance report compares it with Classic's /played, tools/balance/lib.ts CLASSIC_REF). This table is read by one thing only:
   * the guild's members, who climb on their own at these minutes of ×1 game time per level, by bracket of hero levels
   * [from, to, minutes] (guild.own, × their pace; scale.ts). It is the old target pace, kept as their rate (≈ 53 h from 1 to 60).
   */
  climb: [
    [1, 10, 4],
    [11, 20, 12],
    [21, 30, 20],
    [31, 40, 45],
    [41, 50, 80],
    [51, 60, 180],
  ],
  xp: {
    /** A same-level kill: base + perLevel × hero level, × elite for an elite (then xpFactor for the level gap). */
    base: 45,
    perLevel: 5,
    /** An elite's multiplier (CMaNGOS XP::Gain: ×2 in the world, `eliteDungeon` in an instance), on top of the creature's own ExperienceMultiplier (CreatureDef.xpK). */
    elite: 2,
    eliteDungeon: 2.5,
    /** A quest's full XP by its level. */
    quest: [[1, 80], [5, 360], [10, 550], [15, 870], [20, 1130], [25, 1450], [30, 1780], [35, 2070], [40, 2650], [45, 3120], [50, 3970], [55, 4200], [60, 4500]],
    /** Full XP up to `questFull` levels over the quest's, then these shares a level after another, then `questMin`. */
    questFull: 5,
    questSteps: [0.8, 0.6, 0.4, 0.2],
    questMin: 0.1,
  },
  /** Life: the first `low` points of Stamina give 1 each, the others `per`; mana likewise from Intellect. */
  stamina: { low: 20, per: 10 },
  intellect: { low: 20, per: 15 },
  /** Armor from each point of Agility. */
  armorPerAgi: 2,
  /**
   * A humanoid's coins by level (the mean; the monsters carry their own, MobDef.gold), × `elite` for an elite: what the
   * dungeons' end chest counts in (scale.ts eliteCoins).
   */
  coins: {
    mob: [[1, 2], [5, 7], [10, 13], [15, 20], [20, 29], [25, 40], [30, 53], [35, 68], [40, 82], [45, 100], [50, 125], [55, 180], [60, 215]],
    elite: 4,
  },
  /** A quest's money by its level (what the genre's quests pay when they pay). */
  questMoney: [[1, 20], [5, 130], [10, 330], [15, 700], [20, 1150], [25, 1800], [30, 2600], [35, 4000], [40, 5500], [45, 8000], [50, 10000], [55, 12500], [60, 17000]],
  /** A chest on the road, by level (the genre's Battered, Solid and Iron Bound chests). */
  chest: [[1, 10], [5, 15], [10, 50], [15, 90], [20, 165], [30, 300], [40, 600], [50, 800], [60, 1000]],
  /** A food or drink by its tier's level, when the tier gives no price (the innkeepers' bread and water). */
  supplyPrice: [[1, 5], [5, 25], [15, 100], [25, 200], [35, 400], [45, 800]],
  /**
   * What one restores (life for a food, mana for a drink) and over how many seconds, by its tier's level, when the tier
   * gives none: the innkeepers' bread and water, Classic's tooltips (the Food and Drink auras of the dump's spells).
   */
  supplyHeal: {
    food: [[1, 61], [5, 243], [15, 552], [25, 874], [35, 1392], [45, 2148]],
    drink: [[1, 151], [5, 436], [15, 835], [25, 1344], [35, 1992], [45, 2934]],
  },
  supplySeconds: [[1, 18], [5, 21], [15, 24], [25, 27], [35, 30]],
  item: {
    /** A green chest piece's armor by type, a0 + a1 × level; the slot's share is the item base's `armor`. */
    armor: { Tissu: [10, 1.1], Cuir: [40, 1.9], Mailles: [80, 4] },
    /** A green shield's armor by level. */
    shield: [[1, 40], [10, 265], [20, 400], [30, 570], [40, 910], [50, 1530], [60, 1800]],
    /** Armor and sell price by quality. */
    armorQ: { gray: 0.8, white: 0.95, green: 1, blue: 1.12, purple: 1.25 },
    priceQ: { gray: 0.2, white: 0.6, green: 1, blue: 1.35, purple: 2 },
    /** Stat points: perLevel × level × slot weight × gear quality, over 1-2 stats (green) or 2-3 (blue, purple). */
    statsPerLevel: 0.28,
    /** A green one-hander's sell price by level; another slot × its weight × slotPrice, a two-hander × twoHandPrice. */
    price: [[1, 10], [5, 90], [10, 330], [15, 700], [20, 1400], [25, 2700], [30, 4600], [35, 7500], [40, 11000], [45, 16000], [50, 23000], [55, 30000], [60, 42000]],
    slotPrice: 0.55,
    twoHandPrice: 1.15,
  },
} as const;
