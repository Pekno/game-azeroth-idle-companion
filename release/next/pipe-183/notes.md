## Summary
- The cut (`release` stage 1) refuses a fragment whose `notes.md` says a `(local)` step is still pending (`localPending` in `tools/workflow/lib.ts`).
- Rule on short-lived states in e2e specs: `docs/commands/e2e.md`, the `ui-review` skill and the reviewer's checklist (item 11).

## Open
Left out of this branch, tracked on #183 itself (it stays open for them; the owner may split them into issues):
- The `needs: local` gate for plan steps: whether `pipeline route` reads the label for a `(local)` plan step and keeps the member out of QA's approval and the release. Not checked or built here; only the cut's refusal on `notes.md` is.
- The sweep of the specs that poll a short-lived mode from outside the page (`grep -rn "intervals: \[20\]\|intervals: \[50\]" tests/e2e`: 42 lines, among them `raid.spec.ts`, `pvp.spec.ts`, `stancebar.spec.ts`, `wipe-rest.spec.ts` lines 51/99). Only the rule is written; no spec is changed, as a spec edit cannot be proven without playing each one.
- The triage rerun of a red full e2e on the branch and on `origin/main`; a QA-report note naming the unit files that need the dump; a committed `(id, name)` check for importer tables; pixelizer-derived icon collection (the racials' icons are already checked by `assets.test.ts`).
