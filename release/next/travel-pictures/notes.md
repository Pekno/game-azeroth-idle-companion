## Summary

Part of #307, #301 and #314. The pictures and their loading only: no scene and no sim rule uses them yet.

### #314: the grey question mark

- `ui.questIncomplete` (14 px, in the UI atlas, `ui:questIncomplete` at 2391,4066): the client's `Interface/GossipFrame/IncompleteQuestIcon` (FileDataID 365195), exported with the bake's wow.export into `local/client/gossipframe/incompletequesticon.png` and mapped in `tools/lib/ui-spec.ts`. It reads as a grey « ? » beside `roadQuest`'s yellow « ! ».
- The client has no grey « ! » texture for a quest above the hero's level (retail draws the yellow `AvailableQuestIcon` desaturated), so none was added.
