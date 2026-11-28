# The dashboard

Part of the dashboard's docs (docs/dashboard.md).

## The dashboard (`npm run dashboard`)
- **Local only.** Vite with its own config (`tools/dashboard/vite.config.ts`: root `tools/dashboard`, `localhost:5180`, `strictPort`, the API plugin `apply: 'serve'`).
  The game's `vite.config.ts` and its build never see it: `rollupOptions.input` names `index.html`, `prototype/index.html` and `workshop.html` only, and nothing under `src/` imports `tools/` (both guarded by `tests/unit/dashboard.test.ts`).
  The deploy builds the game alone.
- **The game's pictures:** the page takes `src/assets/client.json` by URL, as `main.ts` and the workshop do, and serves its icons through `src/assets/index.ts` (`icons.ts`): class icons with the names in the WoW class colors, race faces, side medallions, the tank/heal/dps icons, zone maps as thumbnails (a dungeon or raid shows its entrance zone's), item qualities in their colors, the greed/need icons for the roll policies, food and drink, coins for every copper amount, and the client's fonts (Friz Quadrata for the titles).
  Unlike the game, a picture it lacks shows its name with a console warning: it is a tool.
- **A block** is a card (`block-view.ts`): its headline tiles (a caption says why a row was picked: « slowest class », « most gold/h »), then its categories nested and collapsible (remembered per block), a table per category with rows (the row's icon and name, a column per `col`, an inline bar, the change against the baseline, the target in the header), each one click from a bar chart of one of its columns (bars by default for classes and races), the plain numbers as a list, the curves, and the report's text folded.
  A snapshot without structure shows as a flat table.
- **Tabs** (English, like the balance report it shows):
  - **Balance**: a run form (the blocks from `--list` with their last durations, the global options, each block's own flags, the threads, a label), live progress (units done / total, blocks rendered, the streamed log), then each block's text, metrics (± sd, n, min–max, target, Δ against a baseline: the latest ref, else the previous run; a significant change highlighted) and series (the baseline dashed, the target dotted).
  - **History**: local runs and committed refs in one list.
    **Compare** A → B: the meta side by side (the commit, the files changed in a dirty tree), the **CONFIG diff** (`diffConfig`), whether `base.json`/`world.json` changed, the metrics diff by block (« significant only », sort by |Δ%|), the series overlaid, a line diff of each block's text.
    **Pin** copies a run to `balance/refs/`.
    **Trend**: one metric key across every run and ref, ± sd as a band.
  - **Tests**: « Unit tests » (an optional file filter) and « Check » (both `tsc` passes, as `npm run check`), per-file results and failures, the history of counts and durations.
  - **E2E**: runs Playwright (it builds and serves on :4173 and writes `test-results/screens/`: not while another session's e2e runs), then a gallery by the screenshots' prefix, and two runs side by side.
  - **Formulas**: the genre's curves drawn in the page from `src/sim/config.ts`, `scale.ts` and `levels.ts` (pure modules; editing `config.ts` or a file under `src/sim/config/` reloads the page): XP to the next level, minutes per level against `CONFIG.scale.climb`, kill XP by mob level and the gray line, coins, quest XP and money, `recommendedGs`, item prices;
    and, under « The fight engine », the `combat.ttk.<class>` and `combat.life.<class>` series of the newest local balance run that has a `combat` block (seconds to kill and life lost a fight, by level and class: the engine's fights need the world, which this tab never loads, so the run measured them; it says so when there is none).
    Never `world.json` or `client.json` (`tests/unit/content/source-guards.test.ts` forbids it).
  - **Sandbox**: one custom simulation (`tools/balance/sandbox.ts`): a hero (class, race, role, level, gear quality, picked by their icons: the class icons, the races' faces under their side's medallion, the role icons, the quality gems) in a zone (outing steps, restock, invitations) or queued for random dungeons (the roll policy), minutes and seeds;
    two runs side by side.
- **Storage**, all under the gitignored `local/dashboard/`: `runs/<kind>/<id>.json` (kinds `balance`, `sandbox`, `test`, `check`, `e2e`; id `<yyyymmdd-hhmmss>-<sha7>`), `screens/<e2eRunId>/*.png` (copied after each e2e), `tmp/`, and `unit-ms.json` (each unit's last compute time, which the runner schedules longest first).
  **Refs** are committed: `balance/refs/<version>-<sha7>[-<label>].json`, a pinned balance snapshot (1-space JSON), one per version worth keeping.
- **The plugin stays thin** (`api.ts`, `jobs.ts`, `store.ts`, types in `api-types.ts`): it spawns `node` on the scripts (no shell; `cwd` the repo root with an upper-case drive letter, which Vitest needs), streams them as server-sent events, and reads and writes the files.
  The sim never runs in its process.
  One job of a kind at a time; cancel kills the process tree (`taskkill /T` on Windows).
  A Vite restart loses the jobs in memory, not the stored runs.
- **API** (`/api`, JSON): `GET meta` (git, version, cores, the balance `--list`, each block's last ms;
  `?refresh` re-reads), `GET content-index` (the sandbox's `--index`), `POST jobs {kind, params}` → `{id}` (409 when one of that kind runs), `GET jobs` (to reattach after a reload), `GET jobs/:id/stream` (SSE: the buffered log, then `{type: 'log' | 'progress' | 'end'}` events), `POST jobs/:id/cancel`, `GET runs?kind=`, `GET|DELETE runs/:kind/:id`, `POST runs/balance/:id/pin {label?}`, `GET refs`, `GET refs/:file`, `GET screens?run=` and `GET screens/:run/:file`.
  POSTs must be `application/json` (a page of another site can't send that without a CORS preflight, so it can't start a job), and a job's flags are the report's own options only (`--json`, `--jobs`, `--blocks`, `--label` are the job's to set).
