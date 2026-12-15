## Summary
- The Warsong Gulch and Arathi Basin map window is 580×420 (was 384×278) with its marks 1.5×; its width follows the box; the HUD pieces around it are hidden while it is open. Closes #424

## Decisions
- 580×420, from spike 2's measures: the same ratio as the crops, about 9 px of slack above the action bar. (Game Designer, autopilot, #424)
- The minimap, outing bar, tracker, meter, queue pill and chat are `visibility:hidden` while the map is open, as the world map does. The chat stays hidden for a match until the map is closed (it opens by itself at the start); the owner can undo it by removing one CSS rule in `hud-cover.css`, but the box would then have to go back to about 392×284. (Game Designer, autopilot, #424)
- Alterac Valley's 150×440 strip, 400 px window and 8 px edge are unchanged, and its chat stays visible.

## Rejected
- 600×434 (the world map's size): fits in no layout.
- 592×429: the largest that fits, but leaves 1-2 px above the action bar.
