/**
 * Food and drink, sold by the innkeeper at their tier's price (CONFIG.scale.supplyPrice when the tier
 * gives none), and the healing and mana potions, sold by the Town's merchant (its `sold` tiers, issue #27), restocked up to
 * `restock` each night by default (the owner, 2026-11-13: food 5, drink 5, potions 3), at most `max` of each. One tier of each
 * is carried: switching to another (the night's pick, or « Acheter » on another tier), the seller takes back the units
 * carried at `sellBack` of their price (the genre's sell price).
 */
export const supplies = { restock: { food: 5, drink: 5, potion: 3, mana: 3 }, max: 40, sellBack: 0.2 } as const;
