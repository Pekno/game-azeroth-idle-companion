---
name: bake
description: How to bake a new sprite sheet for Azeroth Idle Companion from the client's 3D models - exporting the model with bake:export, the sequences step a new model needs, bake:models, and the traps (upper-case drive, the shared wow.export, a failed start). Use when the world wears a creature display, a form, a mount or a node the sheets don't have. Not for a UI picture or an icon (`client-asset`) or a spell's effect (`spell-fx`).
---

# Baking a sheet

The hero, every creature, the forms, the mounts, the nodes and the Town's people are indexed PNGs in `src/assets/sheets/`, baked from the client's models. A sheet the game asks for and doesn't have is an error; `tests/unit/sheets.test.ts` checks the files against the world. `docs/commands/bake.md` has every flag.

The bakes are **local only**: they need the owner's client export and run a browser. Run them from PowerShell after `Set-Location` to the worktree's upper-case `C:\…` path; from a lower-case `c:\…` cwd they fail.

## A few new displays (the usual case)

```
npm run bake:export -- --only <a,b>       # exports the models from wow.export into local/client/…, then bakes them
```

- **A model new to the sheets needs its sequences first:** `npm run bake:export -- --sequences --only <a,b>` fills the clips' durations and speeds (`local/bake/sequences.json`), then the bake. Without it the sheet's timing is missing or wrong.
- A few displays are done in the session; the full export and bake is never run for a few displays (the durations are under « Version notes »).
- `--missing` bakes what the world wears and the sheets lack. `--timing` only with a kind flag or `--only`.
- After an import that changes the world's displays, a bake follows.
- `bake:export` drives its **own** wow.export (a clone on the NW.js SDK in `local/wow.export/`, with a control server on 127.0.0.1). The `wow.export.exe` under `AppData\Local\wow.export` is **the owner's window: never stop it**.
- `local/` is shared by every worktree: one bake at a time on the machine; say in your report when you run one.

## What gets committed

The sheets are pictures of the private store, never tracked here: after the bake, `npm run assets:push` sends them and rewrites `assets.lock.json`, and the lock is what you commit (`docs/commands/assets.md`). Take the import lock before you start (`npm run import:lock -- take`): one bake or import in flight at a time, and `npm run land` refuses a branch that changes the lock without it. It lands first, then the features in flight catch up (the `land` skill). The glTF exports stay in `local/client/`. Say in `notes.md` which displays were baked and from which models.

## Trying a model before a plan

A client WMO or M2 can be previewed in under a minute: add a `trial` style to the worktree's `tools/bake-models/town.json` (`{ wmo, yaw, pitch, doodadSet: 0, scale, marks: {} }`, scale 0.03 to 0.08 for a large building), then `npm run bake:export -- --town --only trial` and `npm run bake:models -- --town --only trial` from PowerShell. Copy the stills out of `src/assets/sheets/town/trial.*.png`, then undo it all: both JSON files, the PNGs, and `local/client/town/trial/` (the shared `local/`). Never `assets:push` a trial.

`local/import/instances.json` (the importer's `--instances-inspect`) lists every WMO a map places.

## Gotchas

- **A bake fails at once from the Bash tool** → its cwd is the lower-case `c:\…`. Run it from PowerShell after `Set-Location` to the upper-case `C:\…` path (the `windows-shell` skill).
- **A new sheet's timing is missing or wrong** → the model was new to the sheets and was baked without its sequences. Run `bake:export -- --sequences --only <a,b>` first, then the bake.
- **Every timing entry changed** → `--timing` was run bare, which rewrites them all. Restore the timing file from the store (`npm run assets:status` names what differs; `docs/commands/assets.md`), then run it again with a kind flag or `--only`.
- **A retry does not start, or the control port is taken** → a bake that failed to start left the repo's own `nw.exe` running (the one under `local\wow.export\`). Stop that one, and only that one.
- **Two bakes overwrite each other's exports** → `local/` and the control port are shared by every worktree. Wait for the other bake.
- **An export folder won't delete** → a running Vite dev server watches it and holds it open on Windows. Stop that dev server (not the owner's: ask him), or leave the folder.
- **The sheet shows the wrong creature for a form** → a creature's wild model is not a player's form (a wild moonkin is not Moonkin Form). Bake the display the client uses for that meaning, or nothing.
- **A WMO bakes as its roof alone** → it is cut at its origin by default (`cut`, `base`) and stands below it. Give it a large negative cut.
- **A unit test says a managed path is tracked** → a sheet was `git add`ed. Unstage it; only `assets.lock.json` is committed.

## Check

1. `npx vitest run tests/unit/sheets.test.ts` (PowerShell, upper-case `C:\…`) passes: no sheet the world wears is missing, none is extra.
2. Open each new sheet with the Read tool and look: the right creature, every row filled, nothing clipped.
3. `npm run assets:status` says nothing differs after the push, and `git status` shows `assets.lock.json` and no file under `src/assets/sheets/`.
4. What a still cannot show (the walk, the attack in motion): ask the owner to open the workshop's Bake tab on that display and report what looks off.

## Version notes

Last checked: 2026-11-30.

- A few displays export and bake in about 3 minutes; the full run takes about 1 h 50.
- The bake's wow.export listens on port 17760.
