## Summary
- Refs #37 (not Closes: step 8, the import and the A/B, is local on the owner's PC).
- The invented patrol incident is replaced by the dungeons' real patrollers: the importer stores each walker, its linked creatures, its path and the fights it passes near; the sim plays one only on a fight within `patrol.reach`, joins it at 6 s as its own creatures with their XP, loot and reputation, and it is gone for the run.
- Steps never pull a patroller; the workshop's route editor draws the paths; the balance report counts incidents by kind.

## Decisions
- The owner, 2026-11-30, accepted every recommendation: (Q1) a slot is placed only on a fight with a fitting kind, else another kind, else nothing; (Q2) no patrol as its own step; (Q3) the import ships with this feature; (Q4) the A/B is a gate and only `patrol.reach` may be tuned (5 to 30 yd, recorded); (Q5) the walker and its linked spawns join, no cap.
- `patrol.reach` = 10 yd, the importer's default step radius, so the sim has one number; the world keeps fights within 30 yd. It is not a Classic value (Classic's aggro radius is ≈ 20 yd).
- (Game Designer, autopilot, #37) The workshop panel is in English.

## Open
- Patrols play only once step 8's import lands: until then the world has no `patrols`, no patrol plays and the incident slot goes to another kind (the mix shifts toward disconnections).
- A harder fight from real elite patrols is accepted as Classic, to be read in step 8's measures.
