---
name: issues
description: How to create and manage GitHub issues of Pekno/game-azeroth-idle-companion - the label flow (decision, decided, task, bug), the body of a task or a question, permalinks to the repo, recording the owner's answer on the issue and in docs/design/decisions, and the decisions audit. Use when filing a bug or a question, turning an answer into a task, or cleaning the board. Not for driving the pipeline's stops and its `pipe:*` labels (`manager`), nor for a landing's `Closes` lines and pull request (`land`).
---

# Issues of Pekno/game-azeroth-idle-companion

Issues are in English. An open question lives only on GitHub: no page of `docs/` lists open questions.

## The labels: one of three, in this order

| Label | Meaning | Who builds |
|---|---|---|
| `decision` | Needs the owner's call. | Nobody. |
| `decided` | He answered, but more may be asked there. | Nobody yet. |
| `task` | Ready to implement. A `decided` issue becomes one when the owner says so, and loses `decided`. | A session. |
| `bug` | A bug. | A session. |

Beside them: `model: fable` (the spec and the plan are made with Claude Fable), `area: …`, `lane:…`, and the pipeline's own `pipe:*` state label `needs: local` (work that reads `local/`; the pipeline sets it itself from a `Local: <the step>` or `Importer lane` line at the start of a line of the body, or from a `needs-local: yes` line of a refine or plan, and it blocks every stage but the landing; never removed by the pipeline; a task filed for the owner's PC carries such a line) and `pipe:local` (shipped, waits for the owner's machine, then `/done`) (`docs/commands/pipeline.md`): never set or remove a `pipe:*` label by hand except the two entries, `pipe:refine` (a new issue to refine) and `pipe:plan` (a `task` ready to plan). An issue carries **one** of `decision`, `decided`, `task`.

## Writing one

Before writing, `git rev-parse origin/main` for the permalink sha, and search the open issues for a duplicate (`gh issue list --search "<words>"`).

**Every repo path is a permalink** at that full sha with its line range: `[src/ui/inspect.ts#L207-L227](https://github.com/Pekno/game-azeroth-idle-companion/blob/<sha>/src/ui/inspect.ts#L207-L227)`. A `.md` file needs `?plain=1` before the `#L…` or GitHub ignores the lines. Link the page that holds the passage, not an index. Content only on an unmerged branch: `blob/main/<path>`, no lines.

Write the body to a file and pass `--body-file` (quotes and backslashes break on the command line).

A **bug** (`bug`, plus its area):

```
What happens, and what should (one or two sentences, with the screenshot or the numbers).

## Cause
Where it comes from, with permalinks. « Not found yet » if so.

## To do
- The fix, and every other place that reads the same thing.
- The test that would have caught it.
```

A **task** from an ask of the owner's (`task`): his words quoted with the date, `## Today` (what the code does, with permalinks), `## To build` (bullets a session can follow), and what was decided, under its own heading, in his words.

A **question** (`decision`): the question in the first line, `### Context` (what is measured or built today), `### Options` numbered, each with its cost, and your recommendation. One question per issue unless they can't be answered apart.

## When the owner answers

1. Comment on the issue: « **Decided (the owner, YYYY-MM-DD): <the choice>.** », then the rule in bullets, his words quoted where they settle something. The audit finds answers by that exact opening.
2. Relabel: `decided`, or `task` when he says it is ready (then retitle a question-form title to the work).
3. Record the rule **at once** under `## Decided` on its topic's page in `docs/design/decisions/`, under its topic (not appended at the end), with a dated line « 14 Nov 2026 (issue #n, to build). ». On a branch, since `main` takes no commits.
4. `npm run decisions:audit` lists what lags; `-- --fix` sets the labels. The docs are written by hand.

Don't quote « **Decided (the owner** » in a comment that isn't his answer (a merge note, a summary): the audit reads it as one.

## Closing and merging

- Landed: the landing's pull request closes it through `Closes #n` in the fragment's `notes.md` (once, under `## Summary`; the pipeline adds it when the builder left it out). An issue with a hand step due (`(local)`) stays open at `pipe:local`, with `Refs #n`.
- Shipped in a version: the cut sets the milestone `vX.Y.Z` on the issue and comments « Shipped in », a cut closing none (`release`).
- Parked: `gh issue close <n> --reason "not planned"` with a comment saying what it waits for.
- A duplicate: `gh issue close <n> --duplicate-of <m>`, after copying what the kept one lacks.

## Gotchas

- **A comment that should read `/go` reads `C:/Program Files/Git/go`** → Git Bash rewrote the leading slash of an inline body. Always `--body-file`, then read the comment back.
- **The body lost its quotes or backslashes** → it was passed on the command line. Write it to a file and pass `--body-file`.
- **A permalink to a `.md` file opens at the top** → GitHub ignores the lines without `?plain=1` before `#L…`.
- **A permalink is dead a week later** → it pointed at a branch, or at a short sha. Use the full sha of `origin/main`.
- **The audit says an issue is answered when it isn't** → a comment quotes « **Decided (the owner** » outside his answer. Reword that comment.
- **Someone unrelated was notified** → a bare `@name` in the body. Put roles and code in backticks.
- **`gh issue view` refuses its flags** → `--comments` and `--json` don't combine: `--json title,body,labels,comments`.
- **A `--jq` filter matches nothing** → `test("…")` with escaped parentheses. Prefer `contains("…")`.
- **An issue carries two of `decision`, `decided`, `task`** → a label was added without removing the old one. `gh issue edit <n> --remove-label <old>`.

## Check

1. `gh issue view <n> --json title,labels,body`: one of `decision`, `decided`, `task` (or `bug`), its area, and no `pipe:*` label you set by hand beside the two entries.
2. Every repo path in the body is a link at the full sha, with its lines; open one and see it land on the passage.
3. After an answer: the « **Decided (the owner, …)** » comment is there, the rule is on its topic's page under `## Decided`, and `npm run decisions:audit` exits 0.
4. A duplicate search was made before filing.

## Version notes

- 2026-12-02 (#184): the pipeline sets `needs: local` itself; a task filed for the owner's PC carries a `Local: <the step>` line (or `Importer lane`) at the start of a line of its body.
