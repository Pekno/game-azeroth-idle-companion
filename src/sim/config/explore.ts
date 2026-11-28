/**
 * Exploration (sim/explore.ts): the zone map's subzones are discovered on the road, for the achievements. On the first
 * step of each outing, then every `every` steps after it, one undiscovered subzone of the zone is found (drawn on its
 * own stream, game.rng.explore). No XP, no gold: the climb does not move.
 */
export const explore = { every: 3 } as const;
