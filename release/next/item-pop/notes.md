## Summary

- The quest item pop (`drawItemPop`), a 5-pixel chest painted by hand beside the hero when a kill gave a quest item, is removed with its timer in the view. The bodies' loot sparkle, the loot window and the chat are unchanged.

## Decisions

- The owner, 2026-12-27: « I still see a small home made chest asset being drawn when a monster is being looted ». Removed rather than replaced: the client shows nothing there but the sparkle on the body.
- The sim still emits its `questItem` event, which the screen no longer reads.
