/**
 * The zones' rares and their collections (the endgame's fifth pillar, sim/rares.ts). A rare (rank rare or rareElite)
 * the hero kills is away for its respawn (MobDef.respawn, from the dump's spawn timers): not met in ordinary fights,
 * nor on rare steps (zone.far.rare) and rare quests, until then. At the level cap
 * the rare steps and the rare quests reach every rare of the zone up to the window's top (levels.window), however far
 * under the hero (`capAll`): the world's 55-60 zones list rares of 44 to 56 that a level-60 hero's window never meets,
 * and a zone's collection is every rare it lists.
 * A zone's collection completes once each of its rares has fallen (once per zone): a purse of `collection.gold` quests'
 * money of the zone's top level (scale.questMoney) and `collection.rep` reputation with its faction, when it has one.
 * The world has other players (issue #31, the owner): every minute of game time, each rare that is up may be killed by someone
 * else, which starts its respawn as if killed then (sim/rares.ts stepOthers). `others.down` is the share of its time a rare
 * spends dead because of them, in the stationary regime, by the zone's top level: `low` for a zone of 1 to `cap`, `cap` for
 * the level cap, linear between. It is the one judgment call of the rule: Classic's open world is busiest where the
 * levelling players pass (the pyramid of levels, a zone is crowded for the few hours its band lasts) and thin at 60, where
 * players raid and run dungeons; the hero's own kills come on top. The kill rate follows from it and from the rare's own
 * respawn R: rate = down / ((1 - down) × R), so a long timer is not hunted any less often than a short one, it is down longer.
 */
export const rare = { capAll: true, collection: { gold: 10, rep: 1000 }, others: { down: { low: 0.35, cap: 0.15 }, everyMs: 60_000 } } as const;
