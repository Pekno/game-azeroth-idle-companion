/**
 * Playing a role that is not the hero's spec (the finder lets them tick any role of the class; run.ts offSpec):
 * - `gearK`: × the gear score for the seat's role (their stuff suits the spec), feeding the strangers' gear refusals at
 *   the proposal (Game.seatGearScore);
 * - `statK`: in the fight, the hero's attack power, spell power, healing, armor and life are this share of what their
 *   gear gives: 1, all of it, because the real talents (one tree) and the per-spec gear weights already make the off-spec
 *   seat weaker, as in Classic (the owner, 2026-11-14); they play the class's default rotation of the seat;
 * - `inspect`: one stranger's chance to inspect the hero during a run (rolled once at its first pull, own random stream;
 *   it plays at a pack or boss drawn among the route's) and blame them in chat: `patience` (negative) off the group's
 *   patience; each wipe after that costs `wipePatience` more. Under loot.patience.voteBelow the usual vote follows, and
 *   the kick. `perRun` is that chance at level 60 and mastery 50 (four average strangers: 1 - (1 - perRun)^4 ≈ 30 %);
 *   it is scaled by the level factor (the hero's talent points over level 60's: 0 before level 10) and by the mastery
 *   factor `1 + (mastery - 50) * perPoint` clamped to [`min`, `max`] (sim/run.ts inspectChance).
 */
export const offSpec = { gearK: 0.75, statK: 1, inspect: { perRun: 0.0853, perPoint: 0.03, min: 0.1, max: 2 }, patience: -25, wipePatience: -15 } as const;
