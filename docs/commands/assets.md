# The pictures' store: assets:fetch, assets:push, assets:status

The client's pictures are not tracked by this repository.
They are files of a private store, a git repository of their own (`assets-azeroth-idle-companion`, under the same owner), and are fetched into the paths they always had; the code, the tests and the build read them from disk as before.

Why: the pictures derive from Blizzard's client (`docs/design/data-and-rights.md`); this repository holds the code and the world (CMaNGOS, GPL v3).
Each regeneration also added its weight to this repository's history for good; the store's history can be reset at will.

## What is managed

`MANAGED` in `tools/assets/lib.ts`, and the same lines in `.gitignore`:

| Path | What |
|---|---|
| `src/assets/client.json` | the pixelized pictures a scene canvas draws, the fonts |
| `src/assets/ui-atlas.png` | the UI's atlas |
| `src/assets/sheets/` | the baked sheets and their marks (`town.json`, `transports.json`, `flora.json`, `glues.json`, `timing.json`) |
| `src/assets/zone-maps/` | the zone maps' native PNGs, and `areas.json`, the zone of each terrain chunk (`npm run walk-grids -- zones`) |
| `src/assets/dungeon-maps/` | the instances' floors |
| `tools/dungeon-maps/overrides/` | the floors redrawn by hand |
| `src/assets/walk-grids.bin.gz` | the zones' walkable grids (`npm run walk-grids -- build`, `docs/content/walk-grids.md`) |

The code beside them (`src/assets/*.ts`) stays tracked.

## The lock

`assets.lock.json`, committed at the root, is all this repository knows of the pictures:

- `repo`: the store's name (its owner is this repository's, read from `origin`);
- `commit`: the store's commit that holds them, where to look first;
- `tree`: the git tree id of the managed paths. This is the pictures' identity: `tools/assets/lib.ts` computes the same id from the files on disk (`treeId`, git's own arithmetic, which git checks at each push), so a checkout names its pictures by content;
- `files`, `bytes`: for the messages.

A change to the pictures is a change to this one file: it is what a pull request shows, what `integrate` reads to pick the gates (`tools/workflow/scope.ts` treats it as `src/assets/**`), and what conflicts when two branches both regenerate (take the target's, fetch, regenerate, push).

## The commands

- **`npm run assets:fetch`** makes the managed paths the lock's pictures.
  - It first compares a stamp (`.assets-stamp.json`, gitignored: the tree, the files' count, sizes and newest date) with a few thousand `stat`s, ≈ 0.1 s; then reads every file (≈ 1 s) if the stamp doesn't hold; then writes only the files that differ, from the store's blobs (`git cat-file --batch`; not `tar`, which mangles the accents of the heroes' file names on Windows), and deletes the managed files the store lacks.
  - The store is a bare clone in `local/assets/store.git`, shared by every worktree through its `local/` junction: the network is needed only for a commit that clone doesn't hold yet.
  - `-- --from <folder>` copies from a checkout of the store, with no network (CI). `-- --quiet` says nothing when there is nothing to do.
  - It runs by itself before `npm run dev`, `check`, `test` and `e2e` (npm's pre-scripts), when a worktree is made (`worktree:new`, the pipeline's landing worktree, `balance:main`'s scratch one), after `integrate`'s rebase, before `land`'s and `release --finish`'s gate and after a merge moved the main checkout: git itself no longer switches the pictures with the branch.
  - `ASSETS_SKIP=1` skips it: for someone without access to the store, who built the pictures from their own client.
  - `ASSETS_URL` overrides the store's address.
- **`npm run assets:push`** (`-- --message "<what changed>"`), after a `client:pixelize`, a bake, `dungeon-maps -- webp` or `walk-grids -- build`: the files on disk become one commit of the store (blobs written as they are, a tree made from an index of its own, no working tree), pushed to its `main`, and the lock is rewritten to name it. Commit the lock with the change that needed the new pictures. Nothing is pushed when the disk is already the lock's tree.
  - **One import at a time:** a branch that rewrites the lock (a pixelize, a bake, `dungeon-maps -- webp`, or an import, which also rewrites `world.json`) holds the import lock first (`npm run import:lock -- take`, `docs/commands/workflow.md`), and `npm run land` refuses it otherwise: two branches cannot both change the lock, and git cannot merge it, only regenerate it. It lands first, and the features in flight catch up with it. A manual session lands it with `npm run land` like any branch (the `land` skill); the pipeline never hands an import or a bake to a builder.
- **`npm run assets:status`** prints both trees and lists what changed, is missing or is extra on disk; exits 1 when they differ.

`tests/unit/assets-store.test.ts` fails when the pictures on disk are not the lock's (a branch switched by hand, a regeneration not pushed), and when a managed path is tracked again.

## Line endings

The store holds bytes as they are: no `autocrlf`, on any machine. The sheets' JSON files are LF, as the tools write them (git used to check them out as CRLF on Windows).

## CI and the deploy

`.github/actions/assets` reads the lock, checks the store's commit out with a read-only deploy key (the secret `ASSETS_DEPLOY_KEY`; the key's public half is a deploy key of the store) and runs `assets:fetch -- --from`. `ci.yml` and `deploy.yml` call it after `setup-node`, only where `assets.lock.json` exists (a tag older than the store holds the pictures as tracked files).

It checks out the lock's `commit` by name: after a reset of the store's history, push again and commit the new lock before the next pull request.
The text-only stages of the pipeline (`pipeline-hosted.yml`) read no picture and fetch none.

**A branch that changed the pictures** (an import, a bake: its lock names another commit of the store) cannot copy them from the home checkout, and a worktree has no credential for the store. So `pipeline-runner.yml` seeds the store's clone at its set-up: `node tools/assets/cli.ts seed <ref prefix>…` reads the lock of the issue's work branch (`origin/work/pipe-<n>`) and of every `origin/feat/*`, and fetches and pins each store commit whose tree is not the checkout's, over ssh with the deploy key (written to a file for that step alone, deleted at its end). The worktree's `assets:fetch` then finds the commit in `local/assets/store.git` with no network. Before this (#54, 2026-11-29), every build of #11, whose first step was an import, died at its worktree with « Repository not found ».

`pipeline-runner.yml` (the build, QA, the landing) calls the same action for its home checkout, then every worktree the scripts make there takes the pictures from that checkout (`fetchAssets` in `tools/workflow/lib.ts` runs `assets:fetch -- --from <home>` on a runner, when both locks name the same tree): a runner has no credential for the store over https, and the deploy key is used only by the action's own step. Off a runner (the owner's PC) a worktree reads the store's clone in `local/assets/store.git`, as above.
