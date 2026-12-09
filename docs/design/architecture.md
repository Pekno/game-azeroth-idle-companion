# Target architecture

Part of the design docs (docs/design.md).

How the code is meant to be organised, why, what is done and what comes next.
The layer-by-layer detail of what exists is in `docs/sim.md`, `docs/content.md`, `docs/save.md` and `docs/ui.md`; this page keeps the reasons and the plan.

## Principles

1. **A pure, deterministic simulation, separate from rendering.**
   This is the big difference from Poke'Catch, whose save the client is trusted with.
2. **Content is data**, in JSON files (the engine's definitions and the imported world), never in code.
3. **Assets go through ids**, resolved by one picture module (the client's pictures); a missing picture is an error, never a stand-in.
4. **localStorage first**, Supabase as a sync that never blocks the game.
5. **No recurring cost** at the start: static hosting and Supabase's free tier.

## Stack and why

- **Vite + TypeScript in modules**, rather than Poke'Catch's ~75 globals loaded by `<script>`.
- **Rendering**: low-resolution 2D canvas (`image-rendering: pixelated`) for the scene and the map, DOM and CSS for the HUD and windows, WAAPI for sprite animations.
  No engine and no WebGL.
  Characters and creatures are the client's 3D models, but **baked ahead** into pixel sheets by a local tool (three.js in headless Chromium, `npm run bake:models`); the game only draws the pictures.
- **"No WebGL" was reopened on 2026-10-30** (the owner: « never a final decision », after seeing Spires of Azeroth draw WoW models live).
  A local live-3D spike was built, compared with the baked sheets, and removed at his request on 2026-10-31; nothing was committed.
  The measured reasons the sheets stayed: 8 GB of exports against 22 MB of sheets, 350 to 650 KB of glb per creature (3.6 MB per hero before geoset pruning), to host ourselves.
  These are the numbers that were kept; the rest of the spike's detail was not.
- **No heavy UI framework**: the HUD is a few components.
  Reconsider (Preact, say) if windows multiply.
- **Tests**: Vitest for the simulation (seeded runs, balance properties) and Playwright for full journeys.
- **Hosting**: static (Netlify, like Poke'Catch, or self-hosted through Coolify) plus Supabase (auth, database, RPC, realtime).

## Layers

```
src/sim       pure, seeded simulation        src/render   pixel canvases (read-only on the sim)
src/content   base.json + world.json, checks src/ui       DOM HUD/windows, sends commands
src/assets    client.json + drawn art, by id src/fx       WAAPI animations
src/save      schema, migrations, storage    src/main.ts  boot: fetches the world and the pictures
```

Dependencies point one way: `ui` → `render` → `sim` → `content`.
`assets` and `fx` are used by `ui` and `render` only.
The target layout also names `net/` (Supabase: auth, save sync, RPC) and `tools/fx-atelier/` (an effects preview page); neither exists as such (see below).

## The simulation by timeline

- A run is meant to produce a **timeline of events** (movement, fight start, incident, wipe, resurrection, loot, roll, a member leaving…).
  The map, the scene, the chat and the dungeon tracker only read it.
- **Today** they read the simulation's state read-only, plus its events and change flags (`takeEvents()`, `takeChanges()`); turning that stream into a full run timeline is still open (CLAUDE.md's « Where this is heading », item 1).
- **Offline**: compute the timeline at once, then show a summary (« 14 rolls, 3 won, 1 stolen by a ninja ») or an accelerated replay.
  Built as a summary through `simulate()`, capped at 8 h, with no raids; the accelerated replay is not built (`docs/sim/offline.md`).
- **The seed** gives the same run for the same input.
  That allows sharing or replaying a friend's run, **server-side re-simulation to validate a leaderboard time** (anti-cheat), and reproducible tests.

### Choices made on the way (all built)

- **Fixed 20 ms ticks of game time**: the result does not depend on the frame rate (a test checks it).
- **Separate random streams** (zone, queue, guild, loot…, forked in a fixed order, plus one seed per run): an extra guild member does not shift zone fights.
  Streams added later go last so the others' draws stay put.
- **Player actions are journaled commands.**
  The replay is « seed + journal », not « seed + group », because the player's choices (rolls, votes) are part of the run: this is exactly what server validation will replay.
  Character creation is not a command, so the replay needs seed, save and journal.
- **The simulation emits no HTML**: chat lines are segments that keep item references; the view formats them.
- **What is purely visual belongs to the view**: fog, arrival rings, decorative bars, the level flash.
- **Teleport is presentation**: the sim waits in phase `go` for the view's `enterDungeon` (immediate headless); the end-of-run summary waits for `backToZone` the same way.
- **The purity guard**: a second `tsconfig` (`tsconfig.sim.json`) compiles `sim/`, `content/` and the save migrations with no DOM and no Node types, and a test catches `Math.random`.

## Content and pictures

- **The content** is `src/content/base.json` (the engine's definitions, WoW's: classes, spells, races, mounts, sides, names, barks, traits, item bases) and `src/content/world.json` (the imported world), put together by `buildContent` (with the zones' walk grids, `src/assets/walk-grids.bin.gz` of the pictures' store, `docs/content/walk-grids.md`: fetched at boot beside the world and handed to the sim in the content, so the headless runs, the replay and the absence have them synchronously) and validated at boot by `assertContent`.
  The validation is strict: a reference that does not resolve is an error.
- **The pictures** are `src/assets/client.json` (the client's pixelized pictures and fonts) and `src/assets/drawn.ts` (what the game still draws), one `Assets` module; plus the baked sheets (`src/assets/sheets/`).
- **Loading**: `main.ts` fetches the two big JSON files as Vite files (`?url`) so TypeScript never types them and the bundle stays small; tools and Node tests read them from disk.
- **The importer** reads the CMaNGOS dump as a stream, with no database; the table structure comes from `mangos.sql` and a line that does not fit the schema stops everything.
  Fallback if ever needed: load the dump into MariaDB with `InstallFullDB.sh` and re-export with `mysqldump --complete-insert`.
  Detail: `docs/content/importer.md`.
- **A dungeon's map** comes from positions: packs and bosses at their real places, our own pixel map (rooms and corridors) drawn over them, and the route as an ordered list of nodes.
- **Extensions** (BC) would be another import, not a pack: see `docs/design/vision.md` and `docs/design/data-and-rights.md`.
- **History worth knowing**: until 2026-10-24 the game had an invented default pack and two private « Classic » overlays (`PackOverlay`, `mergePack`, `virtual:private-data`).
  They were removed on the owner's order; do not rebuild a pack mechanism.

## The save

Local first, versioned, migrated by pure functions.
Today: key `azeroth-idle-v5` (`groupe-aleatoire-v5` before issue #89, read once and moved over), a roster of heroes with the guild, friends and finder reputation per faction; the sim reads a `SaveV4`.
The old design note said « v3 + migrations » (the state of 2026-10-21, note deleted 2026-11-13); the real shape is in `docs/save/roster-and-migration.md`.

## The backend (Supabase): target, not started

- **Auth**: Discord (scope identify, no email), possibly Google.
- **Table `saves`**: one row per player, state as JSON, `updated_at`, row-level security so each player reaches only their row.
- **Sync, from Poke'Catch's pattern**: localStorage is the truth and the game never waits for the network.
  Push every 15 minutes if something changed, about 30 s after a milestone and when the tab goes to the background.
  Skip the push when only the clock changed (compare a hash of the save without volatile fields).
  Optimistic concurrency: `update … where updated_at = <base>`; no row updated means another device wrote in between.
  Then: only this device advanced, push; only the other advanced, adopt its save; both advanced, the player chooses.
  This came from Poke'Catch's Discord bug reports of players losing progress.
- **RPC** for everything shared: auction house (create, buy, cancel), clear leaderboards, the community world boss, the « Général » feed of notable loots.
- **Run validation by re-simulation**: an Edge Function replays the seed and journal.
  Anything that counts for a leaderboard must be verified server-side, because the save lives in the client and can be edited.
- **Cost**: about 4 writes an hour and a player, inside the free tier.
- **Security**: the publishable key in the client is normal; security rests on RLS and RPC.
- Roadmap items about it: #36 (real players as guildmates) and #37 (stats and tracking), parked (closed) on 14 Nov 2026 until this step starts; see `docs/design/roadmap.md`.

## Tooling

- **Effects workshop**: the lesson of Poke'Catch is a preview page where hitstop, shake, flash, particles and spell families are tuned and exported to code.
  Built differently from the plan: the spell effects are the pixelfx library, vendored in `src/render/pixelfx/` and synced by `npm run fx:sync`; the sprite workshop (`workshop.html`, with its effects view per class spell) previews them.
- **Debug**: `window.__ga`, speed ×N, time skip, save injection (`docs/ui.md`).
- **Balance**: `npm run balance` plays many seeds on worker threads and writes every run as data; the local dashboard compares runs and pins references in `balance/refs/` (`docs/dashboard.md`, `docs/design/balance.md`).

## Done and next, in order

Done (the old design note's migration order, all ticked except 5 and 7):

1. The simulation extracted into `sim/`, all RNG seeded, first tests (v5).
2. Rendering and HUD ported to modules (v5).
3. A versioned save with migration (v5, now v5 roster).
4. The CMaNGOS import as the world: zones (v7), dungeons and raids (v19), the only world since v32.
5. Combat and chest juice: **partly**.
   Hitstop, shake, flash, floating numbers (2026-10-23) and the pixelfx spell effects (v64) are in; the animated boss chest and the loot arc are not.
6. The offline catch-up (v27).
7. Supabase: auth, then save sync, then leaderboards.
   **Not started.**

Next (CLAUDE.md's list, which is the live one):

1. A full run timeline (offline summaries, accelerated replays).
2. The CMaNGOS world is done; the quest and XP plan finished with v122; what remains is the follow-up issues #39 to #45 and names that the config still holds by hand (ids to names).
3. The boss-chest sequence and a combat-juice pass, with the effects workshop.
4. ~~Offline catch-up~~ and ~~dungeons in absence~~: done.
5. Supabase.

## Disagreements between the notes and the code

- The note's `fx/` « hit(), budget(power), storyboard sequences » is not what `src/fx/` holds (`anim.ts`, WAAPI helpers); the combat juice is in `src/render/` and the spell effects in pixelfx.
- The note says `world.json` is 9.5 MB and `client.json` 4.5 MB (2026-10-24); CLAUDE.md says about 14 MB and 5 MB today.
- The note lists `tools/fx-atelier/`; the sprite workshop is the closest thing that exists.
