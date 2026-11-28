import type { Quality } from '../../sim/types.ts';
import type { RecipeStack } from './crafting.ts';
import type { AuraKind } from './spells.ts';

/** A thing a faction's emissary sells: an item at a standing (a rank index, 3 Neutral · 4 Friendly · 5 Honored · 6 Revered · 7 Exalted) for `price` copper. */
export interface FactionGood {
  item: string;
  rank: number;
  price: number;
  /** The recipe it teaches (a recipe item). */
  recipe?: string;
  /** The enchantment it applies (an enchant scroll: the shoulder mantles). */
  enchant?: string;
}

/** A repeatable quest: items for reputation. */
export interface TurnInDef {
  /** « turnin:<quest id> ». */
  id: string;
  quest: number;
  name: string;
  /** The side its quest is for (the Alliance or Horde races), when it is for one. */
  side?: 'alliance' | 'horde';
  /** Every faction the quest pays (the kept ones). */
  rep: Array<{ faction: string; value: number }>;
  items: RecipeStack[];
  /** The standing asked to be offered it (raw reputation points of the faction). */
  minRep?: { faction: string; value: number };
  /** The standing above which it is no longer offered. */
  maxRep?: { faction: string; value: number };
}

/**
 * A class's quest at an emissary that hands items and gold for a piece of gear (tier 3: a Desecrated token, the Wartorn scraps and the
 * crafted materials, for the Argent Dawn's armor). Not repeatable, no reputation paid: the standing asked is the quest's own.
 */
export interface ExchangeDef {
  /** « exchange:<quest id> ». */
  id: string;
  quest: number;
  name: string;
  /** The class it is for (a base class id). */
  cls: string;
  /** The faction whose emissary takes it, and the standing asked (raw reputation points). */
  faction: string;
  minRep: number;
  /** What it takes from the bags. */
  items: RecipeStack[];
  /** Materials no source of the world gives, paid in gold instead (their price is already in `cost`). */
  bought?: RecipeStack[];
  /** Copper asked: the quest's own, plus the price of `bought`. */
  cost?: number;
  /** The piece it gives. */
  reward: string;
}

/** A consumable's timed aura: its use spell, the spell that lays the aura (the use spell or the one it triggers) and what it plays as. */
export interface BuffDef {
  spell: number;
  aura: number;
  durationMs: number;
  /** The aura kinds the engine plays (`AURA_KINDS`) the aura's effects map to. */
  kinds: AuraKind[];
  /** Every effect of the aura maps to a kind the engine plays. */
  playable: boolean;
}

/** The durability a procedural item (sim/items.ts makeItem) has: the points and the repair-cost row of what the world has of its kind. */
export interface DurabilityProc {
  /** Points (0: no durability, as the world's cloaks, rings and most held off-hands). */
  maxDur: number;
  /** The DurabilityCosts column (0..28) of the kind, the most common of the world's. */
  dcost: number;
}

/**
 * The client's DurabilityCosts and DurabilityQuality (the importer reads them from `local/client`), the Forge's price:
 * trunc(points lost × costs[item level][dcost] × quality[item's quality]), then the reputation discount.
 */
export interface DurabilityDef {
  /** By item level (1..100): 29 multipliers, the 21 weapon subclasses' then the 8 armor subclasses'. */
  costs: Record<number, number[]>;
  /** The price modifier of each quality (DurabilityQuality at (quality + 1) × 2). */
  quality: Record<Quality, number>;
  /** By `durabilityKey` (sim/items.ts): the world's median points and most common repair column of each item base × quality. */
  proc: Record<string, DurabilityProc>;
}
