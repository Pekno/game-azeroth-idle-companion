/**
 * The guild's crafters (sim/artisans.ts, issue #2): the people of the world have crafts, and the hero orders from them with his own reagents.
 * Every number here is invented (Classic has no guild crafting); the reasons are in docs/design/balance.md.
 *
 * - `crafts`: how many crafts a person has, drawn from a hash of their name (`craft:<name>`), apart from the gathering draw (40 % none, 40 % one, 20 % two),
 *   which stays untouched. `none` and `one` are the cumulative cuts: under 0.35 none, under 0.8 one (45 %), else two (20 %). That is ≈ 0.85 craft a person before
 *   the gatherers' slots cut it (CONFIG.professions.max is 2 in all), ≈ 0.6 after: ≈ 12 % of people per craft, so a roster of 40 has ≈ 5 of each.
 * - `skillPerHour`: the skill a crafter gains per hour online at pace 1, never past the rank their level allows. Classic raises a skill by crafting; this passive
 *   rise stands in for the crafting a member does off screen (the hero does not get it). 4 an hour takes a level-35 member from 175 to 300 in ≈ 31 h.
 * - `paceWords`: the pace (0.5..1.5) from which a member « progresse vite » (1.15 and over) or « lentement » (0.85 and under), the word shown before promoting.
 * - `orders`: `max` rows in the hero's list (the oldest delivered one goes first), `wants` the recipes he may follow (their reagents kept from the innkeeper's sale),
 *   `cdMaxMs` the longest cooldown a save may hold (14 days, as the hero's own `craftCds`).
 * - `recipesMax`: the recipes handed to one member, at most (the hero's own are capped at 800; a member learns the ones that were given).
 */
export const artisans = {
  crafts: { none: 0.35, one: 0.8 },
  skillPerHour: 4,
  paceWords: { fast: 1.15, slow: 0.85 },
  orders: { max: 10, wants: 5, cdMaxMs: 14 * 86_400_000 },
  recipesMax: 200,
} as const;
