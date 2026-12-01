---
name: catch-up
description: How to bring a feature branch of Azeroth Idle Companion up to date when main moved - the rebase, its usual conflicts (world.json, client.json, the sanitizer list, the fragments), the rewritten-commit case, re-recording pinned fixtures and re-checking. Use when `main` moved (a branch landed or a version was cut), before integrating, before a landing, and when a landing or a cut stopped on a rebase. Not for the landing's own steps (`land`), a cut's (`release`), nor for a gate that goes red once the rebase is done (`gate`).
---

# Catching up with main

`land` refuses a branch that doesn't hold `origin/main`'s head. Catch up as soon as you hear main moved: the cost grows with every landing. (A landing catches up by itself with a `main` that gained game code while its CI ran; this skill is for the rest, and for the rebase it stopped on.)

## The steps

```
git fetch
git log --oneline feat/<topic>..origin/main        # what landed, and which of your files it touched
git diff --stat feat/<topic>...origin/main -- <your files>
```

1. Commit or stash your work first; the worktrees must be clean.
2. Rebase the feature: in the checkout that holds `feat/<topic>`, `git rebase origin/main` (or, while the feature has no commit of its own, `git fetch . origin/main:feat/<topic>` from anywhere).
3. Rebase your work branch on it: `npm run integrate -- <name> --into feat/<topic>` does it as its first step and stops on a conflict; or `git rebase feat/<topic>` in your worktree to resolve before the gates.
4. Lane worktrees off `work/<name>` are rebased on it in turn.

If a commit of yours was rewritten upstream of where you rebase (an amended or squashed commit comes back as a conflict against itself), name the range: `git rebase --onto origin/main <old base> <branch>`.

## The usual conflicts

| File | What to do |
|---|---|
| `src/content/world.json`, `src/assets/client.json` (binary) | Take **main's** file (`git checkout --ours` during a rebase: « ours » is the base being rebased onto), finish the rebase, then regenerate at the end if your branch changes their inputs (`npm run import:cmangos -- build`, then `npm run client:pixelize`, then the bake if displays changed). |
| `src/save/sanitize/index.ts` | Keep both entries, in the documented order (alphabetical in the « added since the split » group, above `sanitizeOuting`). |
| `src/ui/changelog.ts` | No branch edits it, only a cut does: if it conflicts, take main's and drop your change to it (a player line belongs in your fragment). |
| `release/next/<name>/` | A folder on `main` is another landing's, folded by the next cut: never edit it. If yours has the same name, `git mv` it to `<topic>-<name>`; `land` refuses a collision. No conflict otherwise: each landing adds its own. |
| `src/styles/main.css`, `docs/` indexes, `tools/workflow/scope.ts` | Keep both lines, each in its documented place. |
| `docs/design/decisions/*.md` | Keep both entries, then delete any entry that now appears twice. |

## After the rebase

- **Pinned fixtures:** a fixture your change moves and main also moved must be re-recorded on top of main's (`tests/unit/fixtures/run-before-tag-rules.json`, read by `tests/unit/tags.test.ts`, is the usual one; the test's comments say what it pins and when it was last recorded). Re-record, read the diff to see it moved for your reason, commit.
- A test helper that depended on a draw order can break when main changed the random draws: fix the helper, not the seed.
- `npm run check`, then the whole unit suite (`npm test`, PowerShell, upper-case `C:\…`), then the specs your feature touches.
- If you had measured: the « before » is now the new main. Rerun the before on it when the landed version touches the same blocks; say so in `## Measured` either way.
- If you had integrated already: integrate again, the gates must pass on the new base.

Say in your report which version you caught up with and what it cost (conflicts, fixtures).

## Gotchas

- **A commit of yours conflicts against itself** → it was amended or squashed upstream of where you rebase. Name the range: `git rebase --onto origin/main <old base> <branch>`.
- **The binary conflict took the wrong `world.json`** → in a rebase « ours » is the base being rebased onto, so main's file is `git checkout --ours`. Take it again, then regenerate at the end.
- **The same conflict comes back commit after commit** (many commits ahead, several versions behind) → squash the branch onto its base first (`git reset --soft <base>`, one commit listing the old subjects), so each conflict is resolved once and not once per commit. The landing squashes anyway.
- **Before resolving, look for what `main` built in parallel:** `git diff <base> origin/main -- src/content/types tools/import-cmangos` for the branch's own new kinds and sections. Keep one mechanism (main's shape, the branch's extra rules where the core agrees), never both. CMaNGOS's source in `local/cmangos/src/mangos-classic/src/game/` settles which side is right.
- **The pins that move with the fights:** take main's side in the conflict, then record again. `PIN_TALENT_MODS=1 npx vitest run tests/unit/talent-mods.test.ts -t "real fights"` stops at the first mismatch (write it, rerun). `PIN_IMMUNITY_REPLAY=1` for `immunity-replay.test.ts`, whose setups must meet no immunity at all (seat a priest, not a paladin or a druid). `tests/unit/fixtures/run-before-tag-rules.json` has no recorder: copy the four received print hashes when only the print moved.
- **Work split over parallel branches:** none of them records a shared pin again (each record is valid for that branch's code alone, and every pick then conflicts on it); it is recorded once on the merged branch. The same for a count in an e2e spec that depends on another branch's behaviour: replay the specs the branches edited after merging, and after any default the owner's answer changed.
- **An import that removes creatures leaves their sheets:** `sheets.test.ts` fails with `extra: n`. List the extras with `creatureDisplays(CONTENT)` (`src/content/displays.ts`) against the folder, delete the PNGs and their lines of `src/assets/sheets/timing.json`, then `npm run assets:push`.
- **One-line doc paragraphs conflict whole** (`docs/commands/test.md`, the `docs/game` pages): split base, ours and theirs into one word per line, `git merge-file -p`, join back. It resolves edits that touch different words.
- **Never `git add -A src` while a rebuilt `world.json` waits in the tree:** it is committed once, rebuilt on the version that lands next. Stage named paths and read `git show --stat HEAD` after each commit.

## Check

1. `git merge-base --is-ancestor origin/main feat/<topic>` exits 0, and `git log --oneline origin/main..feat/<topic>` lists your commits and nothing else.
2. `git grep -n "^<<<<<<< "` finds nothing, and `git status` is clean in every worktree of the feature.
3. `npm run check` passes, then the whole unit suite (`npm test`: PowerShell, upper-case `C:\…`), then the specs your feature touches.
4. Every fixture you recorded again moved for your reason: you read its diff.
5. Your report names the version you caught up with, the conflicts and the fixtures.
