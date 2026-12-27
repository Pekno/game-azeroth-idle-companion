## Summary

- The quest item pop (`drawItemPop`), a 5-pixel chest painted by hand beside the hero when a kill gave a quest item, is removed with its timer in the view. The bodies' loot sparkle, the loot window and the chat are unchanged.
- The dungeon map's end chest and graveyard, rectangles painted by hand, are now the client's minimap chest (`roadChest`, greyed once opened) and gravestone (`bgPoi:graveyard:neutral`). Both were already in the atlas: no pixelize, no new picture.

## Decisions

- The owner, 2026-12-27: « I still see a small home made chest asset being drawn when a monster is being looted », then « Can you make sure these kind of custom assets are not present ? ». The pop is removed rather than replaced: the sparkle on the body and the loot window already say it.
- The sim still emits its `questItem` event, which the screen no longer reads.
- Left as they are: plain map marks (dots, the ×, the hero's arrow), light, weather and shadows, and the scenery the code paints.
