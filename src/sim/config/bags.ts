/**
 * The bag slots (sim/bags.ts, Classic's): the backpack (`player.bagSize` cells, the stone's and the supplies' first) is
 * joined by `slots` bags worn beside it, each adding its own `Item.slots` cells (4 to 20). A bag is looted, rewarded by a few
 * quests or bought at the Town's goods vendor (World.merchant), and worn in place of the smallest one when it is bigger
 * (« Équiper les améliorations »; there is no taking one off, so the room never shrinks). The lever: with 0 the game is the
 * one before the bags (no bag is worn or bought, and a bag looted is junk for the innkeeper).
 */
export const bags = { slots: 4 } as const;
