---
name: client-asset
description: How to add or replace a UI picture in Azeroth Idle Companion from the game client's own export - finding the texture in local/client, mapping it in tools/lib/ui-spec.ts, running client:pixelize, and checking it reads at game size. Use whenever a window, a plate or an icon needs a picture; nothing is drawn by hand.
---

# A picture from the client

The game's pictures are the client's, pixelized, served by id from `src/assets/client.json`. A picture the game asks for and doesn't have is an error, never a stand-in, and a new one is never drawn. `docs/content/overview.md` and `docs/commands/import-and-pixelize.md` hold the detail.

## 1. Find it

- The export is in the gitignored `local/client/` (the owner's wow.export of his own client), with the client's tables as CSV (`Item.csv`, `ManifestInterfaceData.csv`…): read the tables before guessing a file or an id.
- Prefer **the texture the client itself uses for that meaning**: the minimap vignettes, the target frame's skull and dragon, the quest tags, the loot frame, the dropdown's backdrop. A loosely related spell or item icon reads wrong.
- Check what is already in `client.json`: `tools/lib/ui-spec.ts` lists every id with its source file. Reuse an id when the meaning is the same.
- Not in the export: say so and ask the owner to export it (name the client path). Don't settle for a stand-in, and don't hotlink or download one.

## 2. Preview it at its real size

Before wiring it in, pixelize the candidates into a contact sheet in your scratchpad (`tools/lib/pixelize.ts`) at the size the game will draw them. A picture that reads at 32 px can be mud at 7 px (the minimap skull didn't read at 7): choose with the preview, and show it in your report.

## 3. Map it

- Add the id in `tools/lib/ui-spec.ts`, with its texture and rectangle. Give the feature **its own ids**: changing a shared one (`star`, `check`, `skull`) changes every window that uses it.
- A window on a client frame also needs its areas in `FRAME_AREAS` (`src/assets/frames.ts`); `frameArt(id)` throws naming what a frame lacks.
- An item's icon comes with the world: an import that changes the items needs a pixelize after it.

## 4. Regenerate

```
npm run client:pixelize        # writes src/assets/client.json only when the result passes clientErrors
npm run check
npx vitest run tests/unit/assets.test.ts      # PowerShell, upper-case C:\ cwd
```

`client.json` is committed (≈ 5 MB, binary in `.gitattributes`). Another feature in flight may regenerate it too: on a conflict take main's file and run the pixelizer again; never merge it by hand.

## 5. Take the drawn one out

`src/assets/drawn.ts` keeps only what the client has no picture for. When you replace a drawn bitmap: remove it there, check nothing in `src/content/base.json` still names it, and update `docs/content/` (what `drawn.ts` still holds). A drawn picture that stays is listed in `notes.md` with the reason the client has none.

## 6. Look at it

Play the window's spec and look at the screenshots at 1152 and 1512 wide (the `ui-review` skill).
