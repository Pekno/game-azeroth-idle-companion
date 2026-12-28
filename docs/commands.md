# Commands in full

The detail behind the rules in CLAUDE.md (moved out of it on 2026-10-25, unchanged).
Update it when a test file, an e2e step, a balance block or a tool option changes.

This layer's detail is a folder of topic pages (docs/commands/); read the page of the topic you touch.

- `docs/commands/dev-check.md`: the dev server and the type check.
- `docs/commands/test.md`: the unit tests: what each file covers.
- `docs/commands/e2e.md`: the Playwright steps.
- `docs/commands/balance.md`: the balance report: its blocks and flags.
- `docs/commands/import-and-pixelize.md`: the importer, the French names (`names`), the English table (`i18n`) and the client's pictures.
- `docs/commands/assets.md`: the pictures' private store: assets:fetch, assets:push, assets:status, the lock.
- `docs/commands/gear-weights.md`: gear:weights, the stat weights measured by simulation.
- `docs/commands/bake.md`: bake:models, bake:characters, bake:export, fx:sync and fx:reference.
- `docs/commands/dashboard-build.md`: the local dashboard and the build.
- `docs/commands/workflow.md`: worktree:new, worktree:remove, integrate, land, release (the cut), import:lock and decisions:audit.
- `docs/commands/agents.md`: the manager conversation, the pipeline's personas, the skills, and the lessons of earlier waves.
- `docs/commands/pipeline.md`: the GitHub pipeline: its stages, labels and commands, the router, `npm run pipeline`.
- `docs/commands/habits.md`: what to run after changes, the fonts, the imports' rules.
