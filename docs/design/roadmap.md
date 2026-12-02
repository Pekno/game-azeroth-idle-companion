# Roadmap

Part of the design docs (docs/design.md).

What is done, grouped by theme, and where to find what is open: GitHub, never a copy here.
The state of « Done » is as of 2026-11-13, after v127.
Versions are listed in `docs/design/history.md`; the balance numbers in `docs/design/balance.md`.

## Done

Grouped by theme; each line is a result, not a version.

- **Foundation**: Vite + TypeScript, pure seeded `sim/`, command journal and replay, strict content validation, the client's pictures by id, versioned save, Vitest, Playwright, the balance script and its local dashboard (v5 to v41).
- **One world, one look**: the CMaNGOS world and the client's pictures, committed; the invented pack removed (v32).
- **The hero and the zone**: creation with Classic's 8 races and 9 classes, level-1 starts in the real starting zones, a roster of up to 10 heroes with a login and character select (v75; the dwarf scene's hero point moved right of the Ironforge door and the hero kept at ×3, #20), the outing with steps, quests with their real objectives, chains and Classic's XP (v10, v120 to v122).
- **The real combat**: a discrete-event engine on Classic's spells, the rotation bar and spellbook, stances and uses, pets and totems, boss casts, ranged casters, spell stacking, class mechanics (v56 to v59, v70, v71, v94 to v109, v122). The fleeing monster that leaves the screen and may return with its own kind is done (issue #10); the Warlock's Fear comes after it (issue #139).
  Class balance leftovers (issue #12, 2026-11-30): the warrior's Rend, the solo warlock's Drain Life, the wands' schools and the melee « Amélioration » shaman are built; the rogue's poison and the mage and shaman review wait for #1's talent trees.
- **Talents**: Classic's 27 trees and 432 talents imported with their effects (per-spell modifiers, passives, procs, class scripts), a point a level from 10 spent by hand in the client's talent window, the talent spells, a build with its rotation for every class and role that partners, strangers and enemy players hold, the trainer's reset (issue #1).
- **The road and the Town**: the inn, provisions, healing potions, bags, durability and the forge, the Town built from client models, flight and the hearthstone, gathering and real crafting, buffs and enchanting, the training dummy (v8 to v29, v61 to v69, v110, v117).
- **Groups and people**: the finder and its incidents, loot rolls with patience and reputation, the Maîtrise, tags and renown, the trial and evaluation, other guilds, unique real-looking players, PvP on the road (v20, v21, v78, v93, v96, v104 to v107).
- **Dungeons and raids**: 25 dungeons and 7 raids imported, real trash, boss casts, raid frames for 40, battle rez and the Soulstone, the doors of Naxxramas, Molten Core, Blackwing Lair and Onyxia (v19, v81 to v92, v110, v114).
- **The endgame at 60**: the Dungeon Set and wishlist, the zones' factions and mounts, the weekly raid with master looter or DKP, rares and collections (v22 to v25, v88).
- **Absence**: the 8 h catch-up, a quarter of it in random dungeons, « À faire maintenant » on the return (v27, v111, v113).
- **Look and feel**: the client's frames and main bar, pixelfx spell effects, level-up, baked 3D models for heroes, creatures, the Town, vegetation and the instances' scenes, a widescreen layout (v51 to v54, v64, v69, v73 to v74, v89, v119).
- **Process**: branches, worktrees and releases by pull request (v123), shorter checks (v124); the two refactors noted after v123 are done (issue #21): `src/sim/zone.ts` is an index over `src/sim/zone/<part>.ts`, and the CSS slices sit in `src/styles/main/<folder>/`, with the same cascade.

Never done and not planned soon (see `docs/design/vision.md`): the whole online layer, BC, an animated boss chest, active emergency cooldowns, a blacklist.

## What is open

Open work lives only in the GitHub issues of `Pekno/game-azeroth-idle-companion` (since 2026-11-10), so it is never copied into the docs to go stale:

- `gh issue list --label decision`: questions waiting for the owner, who answers on the issue, by number.
- `gh issue list --label decided`: answered, but more questions may still be asked there before it is built; the rule, its reason and his words are on the issue and on its topic's page in `docs/design/decisions/` (recorded at the answer, not when built).
- `gh issue list --label task` and `gh issue list --label bug`: ready to implement, what a session starts from. A `decided` issue becomes a `task` when the owner says so, and loses `decided` (2026-11-13: « a task is what can be used to start implementation, "decided" just means I responded but more questions can be prompted after »; one label of the three, 2026-11-14).
- `npm run decisions:audit` lists an answer that has not got there yet (neither `decided` nor `task`, still `decision`, or no page).
- `model: fable` marks the issues whose plan is made with Claude Fable; the `area: …` labels sort them by theme.

A version closes its issues (`Closes #n` in its fragment's `notes.md`).

## Rejected for good (not roadmap)

See `docs/design/decisions.md`: the list of ideas the owner turned down (a hardcore mode, a wall of item level to enter a zone, a rest-place step, a quest reward chosen by hand, and so on).
