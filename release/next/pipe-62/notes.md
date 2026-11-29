## Summary
- The flight's map draws the native zone map (smoothed), asked for during the departure Town and faded in from its arrival; Closes #62.
- Audit: no other UI/map picture is drawn pixelized where a twin exists; the kept-pixel ones and why are in `docs/ui/quests-map-and-misc.md`. A new unit test guards it.

## Open
- The zone maps' 300×200 pixel bitmaps stay in `client.json` for now: dropping them needs `client:pixelize` and `assets:push`, a later step.
