import type { Trait } from '../types.ts';

/**
 * The healing potion (the third supply: the potion tiers are the world's, content.supplies.potion, Classic's Minor to Major
 * Healing Potion with their own heal, price and cooldown). The hero drinks one in a fight when a blow leaves them alive
 * under `below` percent of their life and losing the race (at the fight's pace so far, they would fall before the foes:
 * combat/fight.ts `losing`): instant, off the global cooldown, not while stunned, the tier's cooldown (2 min of game
 * time, shared by every potion: Player.potionCd, across fights) between two. Mates carry none. The night buys them after
 * the Forge, above a reserve (road.ts potionReserve). Measured 2026-11-02 on the simulated climb (8 seeds): drunk at
 * every dip under 30 %, three Major Healing Potions a night (40 pa each) ate the 50s' thin margin and broke heroes fell
 * into a spiral of unpaid repairs and deaths, 52 → 80 h; under 20 % and losing only, 49 h. The balance estimate
 * (combat/estimate.ts, preview.ts) ignores potions: it prices a fight as if none were drunk.
 */
/**
 * `raid`: a raid's members with a mana pool (the hero keeps its own pocket) each drink one Major Mana Potion (`item`, the content's own: its
 * spell's range) under `below` percent of their mana, on the same cooldown as the hero's (the tier's), free (a mate carries no bag).
 * `healing`: a prepared member (`prepared.healing`) drinks a Major Healing Potion (`item`) under `below` percent of their life, on the same
 * cooldown as the mana potion's (one potion cooldown per person, as the hero's).
 *
 * `prepared` (sim/prepared.ts, the owner 2026-11-24): a raid's members (a ten-player dungeon's others too, never five-man strangers) come to a
 * pull with their role's real consumables, free (they carry no bag), laid as the hero's are (the item's use spell's aura, its own duration).
 * How much they bring is a score of the person alone, never a stream: their mastery over 100, plus each tag's `tags` offset, plus a name's
 * hash jitter of ± `jitter` / 2; a piece is brought when the score reaches its threshold (`steps`). `kits`: by seat (a tank, a healer,
 * a melee or a caster damage dealer: the spec's heavier stat), the item ids of each piece in the order of preference (the first one the
 * class suits, items.ts' fit; `elixirs`: the first two suited ones are the first and the second elixir), all in the world.
 * `protection` (the owner 2026-11-25, « Resistances are played as Classic's »): against a boss whose damage is mostly of one school (CONFIG.raid.resist.bosses), a member
 * whose score reaches their seat's step in `steps` drinks that school's Greater Protection Potion (`items`, the world's: an absorb of the school) before the pull, as the
 * rest of their kit. The tanks come first, who take the most of it, then the healers; the damage dealers are the least prepared for a school.
 */
const kit = (elixirs: readonly number[], flask: readonly number[], food: readonly number[]) => ({ elixirs, flask, food });

export const potion = {
  below: 20,
  raid: { item: 13444, below: 25 },
  healing: { item: 13446, below: 20 },
  prepared: {
    steps: { elixir: 0.25, food: 0.4, elixir2: 0.55, flask: 0.7, healing: 0.35 },
    jitter: 0.2,
    tags: {
      tryhard: 0.3, nolife: 0.3, careful: 0.25, pro: 0.3, reroll: 0.1, caller: 0.1,
      casual: -0.3, slacker: -0.4, noob: -0.2, boosted: -0.15, leeroy: -0.5, afk: -0.5, ragequit: -0.1,
    } as Readonly<Partial<Record<Trait, number>>>,
    protection: {
      steps: { tank: 0.2, heal: 0.3, melee: 0.45, caster: 0.45 },
      items: { fire: 13457, frost: 13456, nature: 13458, shadow: 13459, arcane: 13461 } as Readonly<Record<string, number>>,
    },
    kits: {
      // Elixir of Fortitude, Greater Defense, Giants | Flask of Distilled Wisdom | Blessed Sunfruit
      tank: kit([3825, 8951, 9206], [], [13810]),
      // Elixir of the Sages, Greater Intellect, Fortitude | Flask of Distilled Wisdom | Blessed Sunfruit Juice
      heal: kit([13447, 9179, 3825], [13511], [13813]),
      // Elixir of the Mongoose, Giants, Fortitude | | Blessed Sunfruit
      melee: kit([13452, 9206, 3825], [], [13810]),
      // Greater Arcane Elixir, Elixir of the Sages, Fortitude | Flask of Supreme Power | Blessed Sunfruit Juice
      caster: kit([13454, 13447, 3825], [13512], [13813]),
    },
  },
} as const;
