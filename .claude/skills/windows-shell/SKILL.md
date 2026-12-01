---
name: windows-shell
description: The shell traps of the owner's Windows PC for a session of Azeroth Idle Companion - which shell runs what (npm, vitest, Playwright and the bakes from PowerShell on an upper-case `C:\` path), inline scripts and slash commands that Git Bash or PowerShell 5.1 mangle, CRLF files, junctions, relative paths that land in the main checkout, the owner's own processes. Use before running npm, writing an inline script, posting a comment with gh, editing files from a script or making a junction in a session on Windows. Not for the pipeline's Linux runners, where none of it applies (Bash alone), nor for the gate lock and a red gate (`gate`).
---

# The shells on the owner's PC

A session on the owner's machine has two shells, Git Bash and Windows PowerShell 5.1, and each breaks things the other does not. A command that fails here for no reason of the code is usually one of the lines below. On a Linux runner there is one shell and no drive letter: skip this skill.

## Which shell

| To do | Shell |
|---|---|
| `npm test`, `npx vitest run …`, `npx playwright test …`, `npm run bake:*` | PowerShell, after `Set-Location` to the checkout's **upper-case** `C:\…` path |
| `git`, `gh` with `--body-file`, reading and searching | Either |
| A junction, removing one | PowerShell (`cmd /c mklink /J`, `cmd /c rmdir`) |
| A script longer than a line | Neither inline: write the file, then run it |

## Rules

- **Absolute paths** for everything written. A relative path given to a .NET call (`[IO.File]::…`) resolves against the process's folder, which is the main checkout, not where `Set-Location` went.
- **A script is a file.** Write it with the Write tool into the scratchpad and run that file; never a heredoc with backslashes, never a long `-e`.
- **A comment's body is a file.** `gh issue comment <n> --body-file <file>`, then read the comment back.
- **Edit the repo's files with the Edit tool.** Their working copies have CRLF line endings.
- **The owner's processes are his:** the WoW client, his own `wow.export.exe` (under `AppData\Local\wow.export`), his dev server. Never stop them; other sessions' processes are not yours either.

## Gotchas

- **`npm test` or a bake fails at once with a path error** → the cwd is the lower-case `c:\…` the Bash tool gives. PowerShell, `Set-Location C:\…`, run it again.
- **An inline script lost its backslashes** → a heredoc through the Bash tool eats them. Write the script to a file and run the file.
- **A comment reads `C:/Program Files/Git/auto …`** → Git Bash turned the leading slash of a command (`/go`, `/auto`) into a path. Post slash commands through `--body-file`, or from PowerShell, and read them back.
- **A `.ps1` prints mojibake or fails on an accent** → PowerShell 5.1 reads a file without a BOM as ANSI. Save the script as UTF-8 with a BOM.
- **A repo file's accents turned to garbage** → it went through `Get-Content` and `Set-Content`. Never round-trip a repo file through them; restore it with `git checkout -- <file>`.
- **A script's `replace` did nothing** → the file is CRLF and the pattern was written with `\n`. Split on the file's own line ending, and require exactly one match.
- **`sed -i` changed every line of the diff** → it rewrote the file as LF. Keep `sed -i` for one-line edits, or use the Edit tool.
- **A file appeared in the main checkout** → a relative path. Absolute paths; check `git status` in the main checkout before a landing or a cut merges.
- **A junction made from the Bash tool is a folder with a mangled name** → Bash ate the backslashes of `mklink`. Remove it and make it from PowerShell.
- **Deleting a worktree emptied `node_modules` or `local`** → a recursive delete went through the junction into the shared folder. `cmd /c rmdir <junction>` first, then remove the worktree.
- **A command received one argument less** → PowerShell dropped an empty argument. Pass such inputs through the environment or a file.
- **`Start-Process -ArgumentList` ran the wrong command** → it split a quoted value at its spaces. Use the tool's own background run, and values without spaces.
- **A folder won't delete** → a running Vite dev server watches it. Leave it, or stop your own dev server.
- **`&&` is a parse error** → PowerShell 5.1 has no `&&`: `A; if ($?) { B }`.

## Check

1. The command ran from the shell the table names: for npm, `(Get-Location).Path` starts with an upper-case `C:\`.
2. `git status` in your worktree shows only your change, no file rewritten whole by its line endings (`git diff --stat` would show every line), and `git status` in the main checkout shows nothing of yours.
3. A posted comment was read back (`gh issue view <n> --json comments`) and begins with the text you wrote.
4. After removing a worktree: `node_modules` and `local` of the main checkout still hold their files.

## Version notes

Last checked: 2026-11-30.

- The PC's PowerShell is Windows PowerShell 5.1 (no `&&`, no ternary, ANSI without a BOM).
- The pipeline's stages run on Linux runners since 2026-11-28, so these traps are a local session's only.
