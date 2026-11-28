# npm run dashboard and npm run build

Part of the commands' docs (docs/commands.md).

## `npm run dashboard`

`vite --config tools/dashboard/vite.config.ts`: **local only**, never built or deployed (its own Vite config; the game's build names its three pages only).
The dashboard on `localhost:5180`: Balance (run blocks of the report with their flags and threads, live progress, metrics against a baseline), History (runs and committed refs, compare A → B with the CONFIG diff and the metrics beyond the seeds' noise, pin a ref to `balance/refs/`, a metric's trend), Tests (`npm test` and `npm run check`), E2E (Playwright and its screenshots, two runs side by side), Formulas (the genre's curves from `config.ts`/`scale.ts`/`levels.ts`), Sandbox (one custom zone or dungeon simulation, `tools/balance/sandbox.ts`).
Runs are kept in the gitignored `local/dashboard/`.
Detail: `docs/dashboard.md`
## `npm run build`

`check`, then `vite build` to `dist/` with relative paths (static hosting anywhere).
The build writes in the game's version (the top entry of `src/ui/changelog.ts`: its semantic version `X.Y.Z`, tagged `vX.Y.Z` in git; the versions up to 0.176.0 were `vNN` integers and keep their `vNN` tag; the login, the Game Menu and the notes show it as `v0.177.0`), the commit (`git rev-parse`, else `GITHUB_SHA`) and the day (`define` in `vite.config.ts`, read by `ui/version.ts`).
The deploy is `.github/workflows/deploy.yml`, started by hand from the Actions tab with the version to promote (`v0.177.0`, or a legacy `v118`, which is 0.118.0: the workflow reads it as such): it checks out that tag, refuses it when the tag's `changelog.ts` doesn't start at its version (`node tools/release-notes.ts --version`), runs this on GitHub (Node 24) and uploads `dist/` with the Netlify CLI, to production or to the `preview--` URL (secrets `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID`);
a preview may leave the version empty to deploy the selected branch's head.
Once live, production makes the GitHub Release of the tag (`gh release create --verify-tag`, `contents: write`), named by `--title` and listing every version since the latest release (`--since`, each linked to its tag; the first promotion, its version alone);
a version that has its release already (a redeploy, a rollback) makes none, and an older one isn't marked latest (`release-notes.ts --compare a b` orders two versions, a legacy `vNN` tag as `0.NN.0`).
Netlify builds nothing (`ignore` in `netlify.toml`, which still sets `assets/*` cached as immutable since Vite hashes them, the pages revalidated)
