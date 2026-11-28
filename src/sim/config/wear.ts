/**
 * Durability as Classic has it (Item.dur, in points of the item's own `maxDur`; CMaNGOS mangos-classic: Unit::HandleDamageDealt,
 * Unit::Kill, World.cpp's config defaults). `hitChance`: on every blow that does damage and leaves its victim alive, dealt
 * by the hero or taken by them, this chance (DurabilityLossChance.Damage 0.5 %, in percent / 100) picks one of the `slots`
 * (19, the equipment slots: head, neck, shoulders, shirt, chest, waist, legs, feet, wrists, hands, two rings, two trinkets,
 * back, main hand, off hand, ranged, tabard; an empty one, one with no durability and the shirt and tabard, which the game
 * has no item for, do nothing) and its item loses 1 point. `death`: each worn item loses that share of its points on
 * the hero's death (DurabilityLossAll 0.10: trunc(maxDur × 0.1), at least 1), once per death, wiped or not. Nothing else wears:
 * a won fight costs nothing in itself. A broken item (0) scores nothing and gives no armor and no stats until the Forge repairs it.
 */
export const wear = { hitChance: 0.005, death: 0.1, slots: 19 } as const;
