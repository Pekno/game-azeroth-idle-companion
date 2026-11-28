---
name: bake
description: How to bake a new sprite sheet for Azeroth Idle Companion from the client's 3D models - exporting the model with bake:export, the sequences step a new model needs, bake:models, and the traps (upper-case drive, the shared wow.export, a failed start). Use when the world wears a creature display, a form, a mount or a node the sheets don't have.
---

# Baking a sheet

The hero, every creature, the forms, the mounts, the nodes and the Town's people are indexed PNGs in `src/assets/sheets/`, baked from the client's models. A sheet the game asks for and doesn't have is an error; `tests/unit/sheets.test.ts` checks the files against the world. `docs/commands/bake.md` has every flag.

The bakes are **local only**: they need the owner's client export and run a browser. Run them from PowerShell after `Set-Location` to the worktree's upper-case `C:\…` path; from a lower-case `c:\…` cwd they fail.

## A few new displays (the usual case)

```
npm run bake:export -- --only <a,b>       # exports the models from wow.export into local/client/…, then bakes them
```

- **A model new to the sheets needs its sequences first:** `npm run bake:export -- --sequences --only <a,b>` fills the clips' durations and speeds (`local/bake/sequences.json`), then the bake. Without it the sheet's timing is missing or wrong.
- A few displays take about 3 minutes: do it in the session. The full export and bake is about 1 h 50: never run it for a few displays.
- `--missing` bakes what the world wears and the sheets lack. `--timing` only with a kind flag or `--only`: bare, it rewrites every entry.
- After an import that changes the world's displays, a bake follows, then `npx vitest run tests/unit/sheets.test.ts`.

## The traps

- `bake:export` drives its **own** wow.export (a clone on the NW.js SDK in `local/wow.export/`, control server on 127.0.0.1:17760). The `wow.export.exe` under `AppData\Local\wow.export` is **the owner's window: never stop it**.
- A bake that failed to start can leave the repo's own `nw.exe` running (the one under `local\wow.export\`): stop that one, and only that one, before retrying.
- `local/` is shared by every worktree: two bakes at once fight over the export folders and the control port. One bake at a time on the machine; say in your report when you run one.
- A running Vite dev server watches folders and can hold a deleted one open on Windows: if an export folder won't delete, that is why.
- A creature's wild model is not a player's form (a wild moonkin is not Moonkin Form): bake the display the client uses for that meaning, or nothing.

## What gets committed

Only the sheets under `src/assets/sheets/` and their JSON indexes. The glTF exports stay in `local/client/`. Say in `notes.md` which displays were baked and from which models.

## Trying a model before a plan

A client WMO or M2 can be previewed in under a minute: add a `trial` style to the worktree's `tools/bake-models/town.json` (`{ wmo, yaw, pitch, doodadSet: 0, scale, marks: {} }`, scale 0.03 to 0.08 for a large building), then `npm run bake:export -- --town --only trial` and `npm run bake:models -- --town --only trial` from PowerShell. Copy the stills out of `src/assets/sheets/town/trial.*.png`, then undo it all: both JSON files, the PNGs, and `local/client/town/trial/` (the shared `local/`). Never `assets:push` a trial.

`local/import/instances.json` (the importer's `--instances-inspect`) lists every WMO a map places. A WMO is cut at its origin by default (`cut`, `base`): one standing below its origin bakes as its roof alone until it gets a large negative cut.
