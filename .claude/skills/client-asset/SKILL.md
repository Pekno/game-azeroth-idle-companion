---
name: client-asset
description: How to add or replace a UI picture in Azeroth Idle Companion from the game client's own export - finding the texture in local/client, mapping it in tools/lib/ui-spec.ts, running client:pixelize, and checking it reads at game size. Use whenever a window, a plate or an icon needs a picture; nothing is drawn by hand. Not for a sheet baked from a 3D model, a creature, a mount, a building (`bake`), a spell's effect (`spell-fx`), or judging the window once the picture is in (`ui-review`).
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

`client.json` and the UI atlas are pictures of the private store, never tracked here: `npm run assets:push` sends them and rewrites `assets.lock.json`, and the lock is what you commit (`docs/commands/assets.md`). Take the import lock before you start (`npm run import:lock -- take`): `npm run land` refuses a branch that changes `assets.lock.json` without it, so no other feature regenerates the pictures at the same time. It lands first, then the features in flight catch up (the `land` skill); on a conflict of the lock anyway take main's, fetch, and run the pixelizer again.

## 5. Take the drawn one out

`src/assets/drawn.ts` keeps only what the client has no picture for. When you replace a drawn bitmap: remove it there, check nothing in `src/content/base.json` still names it, and update `docs/content/` (what `drawn.ts` still holds). A drawn picture that stays is listed in `notes.md` with the reason the client has none.

## 6. Look at it

Play the window's spec and look at the screenshots at 1152 and 1512 wide (the `ui-review` skill).

## Gotchas

- **The picture is mud in the game** → it was chosen at 32 px and is drawn at 7 (the minimap skull didn't read at 7). Choose from the contact sheet at the drawn size.
- **Another window changed too** → a shared id (`star`, `check`, `skull`) was edited. Give the feature its own id.
- **`frameArt(id)` throws naming areas** → the frame's areas are missing from `FRAME_AREAS` (`src/assets/frames.ts`). Add them.
- **An item's icon is missing after an import** → `client.json` holds an icon per world item id. Run `npm run client:pixelize` after the import.
- **The picture reads wrong although it is the client's** → it is a loosely related spell or item icon. Take the texture the client itself uses for that meaning.
- **The picture is not in the export** → name the client path and ask the owner to export it and report where it landed. Never a stand-in, a hotlink or a download.
- **A unit test says a managed path is tracked** → `client.json` or the atlas was `git add`ed. Unstage it; only `assets.lock.json` is committed.
- **`client:pixelize` writes nothing** → the result failed `clientErrors`. Read what it reports and fix the spec, never the check.

## Check

1. `npm run client:pixelize` wrote its files (it writes nothing unless the result passes `clientErrors`), then `npm run check`.
2. `npx vitest run tests/unit/assets.test.ts` (PowerShell, upper-case `C:\…`) passes: every id the game asks for has its picture.
3. `npm run assets:status` says nothing differs after the push; `git status` shows `assets.lock.json` and no managed path.
4. The window's screenshot at 1152 and 1512 wide, opened with the Read tool, shows the picture sharp at its size and not stretched.
