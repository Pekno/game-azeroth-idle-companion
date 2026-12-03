## Summary
- The cut (`release` stage 1) refuses a fragment whose `notes.md` says a `(local)` step is still pending (`localPending` in `tools/workflow/lib.ts`).
- Rule on short-lived states in e2e specs: `docs/commands/e2e.md`, the `ui-review` skill and the reviewer's checklist (item 11).

## Open
- Not built here: the triage rerun of a red full e2e on the branch and on `origin/main`; a QA-report note naming the unit files that need the dump; a committed `(id, name)` check for importer tables; pixelizer-derived icon collection (the racials' icons are already checked by `assets.test.ts`). Each needs the owner's call or its own issue.
