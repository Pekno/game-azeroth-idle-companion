## Summary

- Part of #317. Five of the twelve places joined only by an automatic link are now walked to: a cluster's centre (monster or node) votes with its nearest spawn of the same name, a quest goal over a cave with its nearest spawn when it is 20 yards under the surface, and a grid's box grows to the mouth of a cave or tunnel the zone's places stand in (`tools/walk-grids/reach.ts`). Islands 12 to 7.
- Mulgore's vein, Silithus's Hive Lord, Eastern Plaguelands' Scourgestones, Stranglethorn's ogre mound and, as a consequence, one of Thousand Needles' iron butte nodes.

## Decisions

- The three cliff nodes were to wait for the owner: one of them (Thousand Needles, (-4761,-1702)) stopped being an island because its cluster's real Iron Deposits stand on the canyon floor 44 and 53 yards away. The two others have no spawn within 60 yards and stay.
- Wetlands' Foggy MacKreel is left: the wiki says he is reached by a mounted jump. Thousand Needles' harpies are left: no step joins the canyon floor to the main land in the data read.

## Open

- Its centre is synthetic for every cluster: the importer could place a cluster's centre on one of its spawns (a `world.json` change, not made here).
