## Summary

- The guild calendar's grid wears the client's Calendar textures: CalendarBackground's four parchment tiles for the days, its two orange strips for the weekday row, CurrentDay's metal frame for today, Highlights' gold glow for the picked day (and, at half strength, under the pointer).
- A raid night's day shows the raid's own LFGIcon behind its initials (`cal:raid:<map>`), as the client's calendar shows an instance's picture in an event's day.
- The pieces are `cal:*` in `tools/lib/ui-spec.ts`, CSS variables from `ui/skin.ts`; `assets.test.ts` checks every raid of the world has its picture.
- This is the `(local)` step of #7's plan (step 10), done on the owner's PC.

Closes #7

## Decisions

- The two textures the owner's export lacked, `Interface\LFGFrame\LFGIcon-OnyxiaEncounter.blp` (the client's Onyxia picture: `LFGDungeons` gives Classic's raids no icon) and `Interface\Calendar\Calendar.blp`, were exported from the client through the bake's own wow.export (`exportTexture`), into `local/client/`. `Calendar.blp` (the minimap's calendar button) is not used.
- The pictures are stretched over a cell (each piece 15 pixels wide, a cell's width at FRAME_K), not cut at the frame's 3 texels a pixel: `pixelize.test.ts` lists them beside `lfgd:` and `achf:` and checks their width.
- The cells touch (no gap): the tiles carry their own grooves, as the client's grid does. Days outside the month and past days are darkened (`filter: brightness`) instead of faded, since a faded tile shows the window behind it.
- The picked day is the gold glow, the hover the same at half strength. The client's blue highlight (Highlights' right square) is left unused: the game already marks the pick in gold everywhere else.
- A raid night's green outline is drawn over today's frame (a night is always today), so it is not hidden by it.

## Measured

- `calendar.spec.ts` and `story-guild.spec.ts` pass; the screenshots `31-calendar-*` at 1152 and 1512 wide were looked at (every state: free day, event, form, night, missed, beyond, DKP).
