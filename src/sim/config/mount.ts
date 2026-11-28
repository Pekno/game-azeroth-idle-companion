/**
 * The mounts, at the Town's stables (sim/mount.ts): the first at `level[0]` for `price[0]` (90 po), the epic one at
 * `level[1]` for `price[1]` (1 000 po; −`discount` at an Exalté faction's Town), at the hero's reputation rank price.
 * A mount speeds the road by `speed` (+60 %, +100 %): the walk between two steps (zone.pace.waitMs), the trip to
 * another zone (zone.travelMs), the walk back from the inn (zone.inn.walkMs), the walk home along the road walked out (the hearthstone on its cooldown), the ghost runs (zone.death, and the
 * dungeon's speed.ghost); the monster's approach and the fights keep their pace. `roadSpells`: the spells that speed the
 * walk too (Travel Form, Aspect of the Cheetah: their `road` use, sim/uses.ts), by line, as a factor: the best of them and
 * the mount's counts (mount.ts roadK; the walk between two steps and the walk back from the inn only).
 */
export const mount = { level: [40, 60], price: [900_000, 10_000_000], speed: [1.6, 2], discount: 0.2, roadSpells: { 'Travel Form': 1.4, 'Aspect of the Cheetah': 1.3 } as Readonly<Record<string, number>> } as const;
