/**
 * The towns (sim/towns.ts, issue #502): a town is an inn or a flight master's camp, with the people who stand in it.
 * `peopleYd`: a person belongs to a town when they stand within 150 yards of its anchor (measured around the 45 innkeepers: Razor Hill's repairers,
 * trainers and stable master, Goldshire's six class trainers all stand inside it). `joinYd`: a flight master within 250 yards of an innkeeper is that inn's
 * town, not one of its own (the dump puts the masters of Lakeshire, Theramore and Ratchet 185 to 225 yards from their innkeeper).
 */
export const towns = { peopleYd: 150, joinYd: 250 } as const;
