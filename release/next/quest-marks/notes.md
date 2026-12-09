## Summary

- The minimap's quest marks: the « ! » (giver with a quest to offer) and « ? » (ender of a ready quest) are 16 px, haloed and drawn over the arrow; the nearest of each beyond the round map is held on the rim. Closes #309

## Decisions

- Before: the « ! » existed but were 13 px of yellow on Westfall's yellow ground with no outline, under the hero's arrow when it stood on a hub, and a mark past 0.92 of the radius was dropped. The road scene already puts the « ! » / « ? » over the giver and the ender (`render/events.ts`), unchanged.
- No sim change: `zoneMapMarks` and `questMarks` are read as they were.

## Open

- The grey « ? » at the ender of a quest held and not finished: the client's `GossipFrame/IncompleteQuestIcon` is in the manifest but not exported to `local/client/` (the gossip's `ActiveQuestIcon` we have is gold), and the sim has no mark for that state. It needs an export, a ui-spec cell, `npm run client:pixelize` (the pictures' store, the import lock) and an `incomplete` mark kind built from `enderSpots` of the open quests.
