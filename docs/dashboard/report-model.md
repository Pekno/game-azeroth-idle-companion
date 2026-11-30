# The balance report as data: measures, blocks and snapshots

Part of the dashboard's docs (docs/dashboard.md).

## The balance report as data (`tools/balance`)

`node tools/balance.ts` (`npm run balance`) is a thin CLI over these modules;
the text it prints is the same as the sequential script's before them, byte for byte, whatever `--jobs` (checked on 2026-10-27 against the full default report and a quick one; only the compute time and the offline block's throughput line differ, being timings).
- **Measures and units** (`measures.ts`, the loop bodies in `lib.ts`): a measure is an expensive computation cut into independent units, mostly one seed each (`zone:solo`, `zone:class:<cls>`, `dj:18:fair`, `set:wish`, `raid:full`, `zoneAt:<zoneId>` one zone each, `climb:plain` one race each…).
  `resolveMeasure(ctx, id)` gives its unit keys, `run(key)` plays one unit from its own seed (a fresh `Game`, as the old loop body did) and returns a structured-cloneable raw, `agg(raws)` puts the raws back together in key order: the old means, sums and extrapolations, unchanged.
- **The `offline` block's dungeons (R4, 2026-11-09).** Besides the zone-versus-live check (`offlineSeed` plays the catch-up with `dungeonShare: 0`, so `offline.same` keeps its meaning) the block measures the random dungeons of an absence, two measures a seed a unit: `offrun:<level>:<share>:<rolls>` (one 8 h absence of the default hero in greens at 29, 45 and 58, the share 0 (zone only) and the share with « Je décide » and with the fair roll: levels, XP, net gold, gear score before and after, runs, given up, kicked, wipes, rolls lapsed, deaths, compute ms;
  metrics `offline.run.<level>.<zone|share.rolls>.*`) and `offseries:<share>:<rolls>` (6 absences of 8 h one after the other from level 41 in greens, travelling on by themselves, the share 0 and the share with each roll policy: the level and gear score reached, the lowest net gold of an absence, the hours of absence to level 60, the median gap between real rewards up to it (a level, +0.5 % of the gear score or a mount, the audit's G2, read every game minute on the absences end to end, the plateau after 60 left out), runs, given up, rolls lapsed;
  metrics `offline.series.<zone|share.rolls>.*`).
  `--blocks offline` runs them.
- **Blocks** (`blocks.ts`, `BLOCKS` in the report's order): `{ id, title, flags, needs(ctx), render(ctx, raws, out) }`.
  `out.line()` writes the text, `out.metric(key, label, valueOrPerSeedArray, { unit, target, noisy })` a number (a per-seed array keeps its mean, sd, n, min and max: `stats`), `out.series()` a curve.
  A measure several blocks need runs once.
  The `guild` block also reports the members' gear against their curve (the measure `guildGear`, 100 h of the guild's life from level 10, `guildGearSeed`: `guild.gear.ratio<h>h` = the members' mean average item level over the curve's target at each 20 h checkpoint, `guild.gear.min<h>h` the lowest, `guild.gear.changesH` the items worn a member an hour) the guild farming at 60 (the measure `guildFarm`, 40 h of ten level-60 members: `guild.farm.gs<h>h` the mean gs at 0 and each 10 h, `guild.farm.atRec<h>h` the share at `raidRec()`, `guild.farm.wornH` the items worn a member an hour) and the new people the hero met an hour of dungeons (`guild.namesPerHour`, from `Player.namesMet`: the figure that tells how long the nickname pieces last, `docs/sim.md`).
  Ids: `zone`, `zone-class`, `zone-race`, `zone-grouped`, `outing-length`, `gear`, `class-gear`, `combat`, `meals`, `dungeons`, `rolls`, `guild`, `guild-run`, `traits`, `dungeons-high`, `set`, `rep`, `rares`, `raid`, `offline`, `zones`, `climb`, `offspec`, `professions`, `bags`, `pvp`.
- **The runner** (`run.ts`, `worker.ts`): the measures the selected blocks need, their units on `--jobs` worker threads (the cores less one by default; `--jobs 1` plays them in process), the longest first by `local/dashboard/unit-ms.json`;
  the blocks render in order on the main thread and print as soon as the ones before them have.
  A worker builds its `Ctx` once (`makeCtx`, the content loaded: ≈ 150 ms, ≈ 100 MB); a unit gets a measure id and a key, both strings, so nothing but strings and raws cross a thread.
- **The options** are one table (`options.ts`: name, default, help, group `report` or `run`) for the CLI's `parseArgs`, `--list` and `makeCtx`.
- **The CLI's run options**: `--jobs N`, `--blocks id,id` (all by default), `--json <file>` (writes the snapshot, and puts progress on stderr: `::units N`, `::unit <measure> <key> <ms>`, `::block <id> <ms>`), `--label <text>`, `--list` (the blocks and options as JSON).
- **Wall time** of the full default report (2,637 units on 2026-11-12): ≈ 25 min with `--jobs 15`, the climbs taking 7–9 min each; it was ≈ 4 min 15 s on 1,382 units (12 seeds, 16 cores) on 2026-10-27.
  It takes every core meanwhile: `npm test` run beside it can time out (a heavy `loot.test.ts` case did, 2026-10-27); lower `--jobs` to work alongside.
  The critical path is the Dungeon Set's slowest seed without the wishlist (≈ 3 min, up to `--setCap` 120 h of game time); the set (≈ 1 670 s) and the raid (≈ 1 640 s) hold most of the compute.
- **The snapshot** (`report.ts`, `schema: 1`): `kind` (`balance` or `sandbox`), `id`, `meta` (date, git sha/branch/subject, `dirty` and the files changed, the version, node, jobs, wall time, each unit's ms, the label), `args` (every option, defaults filled), `config` (CONFIG as JSON), `contentHash` (sha-256 of `base.json` and `world.json`), `blocks` (`{ id, title, lines, metrics, series, ms }`).
  JSON writes NaN as null: read a snapshot back through `reviveSnapshot`.
  `report.ts` is pure (no Node, no DOM): the page imports it too.
- **What counts as a change** (`significant`): with a spread on both sides, a move beyond twice the standard error of the difference of the means; otherwise beyond 5 % (`REL_THRESHOLD`); never for a `noisy` metric (throughput, timings).
  `diffSnapshots` lines up two snapshots by metric key, `diffConfig` lists the CONFIG leaves that differ.
- **A metric's place** (2026-10-27, the owner: « use the WoW icons … collapsible categories instead of repeating "Level 18 XXXX" … more graphical »): besides its key and label, a metric says where it goes on the page.
  `group` is its categories, outermost first: a title (« Level 18 », « By dungeon ») or an `EntityRef` drawn with its icon.
  The page nests them as collapsible sections.
  `row` is the thing it is about (`{ kind, id, label? }`): a class (ClassId), a race, a role, a side, a zone (`zone:12`), a dungeon, a raid, an item quality, a reputation rank, a roll policy, an item, a supply tier, a level, an outing length, a week or an hour, `other`.
  A category's metrics with rows make a table, one row per thing with its icon and one column per `col` (the metric's short name).
  `headline` marks the block's two to six key numbers, drawn as tiles.
  A block sets them with scopes: `out.group(part, fn)` and `out.row(ref, fn)` around its `out.metric` calls, whose options add `col` and `headline`.
  A snapshot without them (older runs, the first ref) shows as a flat list.
