# Cardinal rules

Part of the design docs (docs/design.md).

## Decided

- One hero, alone, at the start; the group and then the guild are built along the way, like Classic's journey.
  Why: five characters from the first minute made the game a spreadsheet, and the finder-only format halves the scope.
  20 Oct 2026.
  « non, un seul héros ».
- Three tiers, each with its own reason to exist: zones (XP, quests), dungeons (loot ++), raids (loot +++++++).
  22 Oct 2026, the owner's own structure.
- WoW's feel comes from the genre's conventions; the data comes from CMaNGOS classic-db (GPL v3), never from scraping Wowhead (EU database rights) and never from hotlinking its pictures.
  Icons and pictures come from the owner's own game client, exported with wow.export.
  20-22 Oct 2026.
  (The "original content only" rule of the first days was dropped on 21 Oct, see `content-and-import.md`.)
- The simulation is deterministic: fixed 20 ms ticks of game time, separate random streams, every player action a journaled command (seed + journal replays a session), every delay in game time.
  21 Oct 2026 (v5).
- Nothing is live, so no save migrations for dev saves: the full 17-slot mannequin was added "without migration".
  21 Oct 2026.
  « rien n'est en ligne ».
- Gear is the progression: whoever struggles to push further should want to run dungeons; dungeons and items come from CMaNGOS.
  23 Oct 2026 (audit of the game loop).
- Doors are soft: no item-level wall to enter a zone; danger, displayed numbers (« équipement conseillé ») and social refusals in the finder.
  Hard doors only for level-60 dungeons (attunement quests) and raids (resistances).
  23 Oct 2026.
- Only the WoW pack counts: nothing is written for the original pack, and no invented dungeon fills a level gap (the dump has none between 32 and 52).
  23 Oct 2026.
- Big implementation phases are delegated to subagents; the main session orchestrates and validates (tests, balance report, diff review).
  23 Oct 2026.
- One world and one look, WoW's: the game is only for WoW and is described as such.
  The world is CMaNGOS (`src/content/world.json`) and the look is the client's pictures (`src/assets/client.json`), both derived and versioned in the repo; the raw exports and the dump stay out of git in `local/`.
  No original pack, no private packs, no second presentation, strict data (a reference that does not resolve is an error, a missing picture is an error and never a stand-in).
  24-25 Oct 2026 (v32).
  « This game IS ONLY for WoW and should be described as such ».
- Unit tests run on the real data, with the English names of the zones and dungeons; the invented content is deleted, fixtures included (only the importer's mini dump stays).
  25 Oct 2026.
- Where Classic has a rule, follow it rather than invent a refusal or a cap: the owner's constant preference, applied to partial deaths (25 Oct), group XP and loot (26-30 Oct), quest level gates (26 Oct), and the real combat engine (31 Oct).
  Stated again on 7 Nov 2026 (the spell multiplier back to 1) and 11 Nov 2026 (XP, coins and gear shares removed).
- The game is named Azeroth Idle Companion (displayed everywhere); the save key `groupe-aleatoire-v4`, the npm package and folder, and the v4 prototype keep the old name as internal names.
  2 Nov 2026.
  « Can you change all "Groupe aléatoire" name to "Azeroth Idle Companion" ».
  (On 13 and 16 Nov 2026, issue #89: the code's identifiers, then every file and mention, follow the name too, see below.)
- Same rules for everyone: the hero, NPC partners and enemy players share one behaviour and one look; a difference needs a reason.
  5-6 Nov 2026 (v99-v103).
  « Yes the rule for non-player/player enemy or friend have the same behaviour »; « Align all of them ».
  Applied: enemy players stealth, enemy druids are drawn in their form, enemy pets and totems exist, the cost of stealth and shapeshift is paid by all (the one who hides slows the whole group rather than arriving late, 1.3 s more per fight in the front rank), mounts and Travel Form by level for the eye only (partners have no gold), a partner's fallen demon is re-summoned (10 s, its mana, the group waits), Sinister Strike-like back-of-target rule for all.
  « Same rule as real player, if it mean the group needs to wait then it needs to wait ».
  Stated again on 13 Nov 2026 (issue #61, then #63): « a non player should act as a player, with same costs and no non player specific rules ».
- The cardinal rule is stated outright: « as the cardinal rule we try to align with WOW CLASSIC as much as possible, so tune to 1 » (`spellK` from 1.6 back to 1).
  7 Nov 2026 (v107-v108).
- The final name is « Azeroth Idle Companion ».
  No separate tone was chosen: the world's text is Classic's own, imported.
  10 Nov 2026 (issue #15, closed).
  « Final name is "Azeroth Idle Companion" ».
- The code's identifiers take the name: the save key `groupe-aleatoire-v5` becomes `azeroth-idle-v5` (`SAVE_KEY`), the old key read once and moved over through the legacy-key path (`LEGACY_KEYS`, covered by `tests/unit/save/`); the dev UI-preference key `groupe-aleatoire-ui` and the `package.json` name follow.
  13 Nov 2026 (issue #89, built).
  The old v5 key is left in place, as every legacy key, and the dev UI preference is not carried over (it is gone altogether since issue #83: the UI is native in every build).
  16 Nov 2026 (issue #89).
- Every other file, folder and mention takes the name too: the package is `azeroth-idle-companion`, and the docs, skills and agents name no « groupe-aleatoire » path (a worktree is `..\<checkout>-<name>`, the main checkout's folder name, which the tooling reads from `git worktree list`).
  What keeps the working name: the legacy save keys (`groupe-aleatoire-v1` to `-v5`, what the old saves are stored under, and the e2e specs that seed one), the v4 prototype (untouched, it reads `-v2`), and the dated records of the decisions.
  The main checkout's folder, the live worktrees and the per-folder Claude project paths are the machine's: the owner renames the checkout by hand when no worktree is live.
  16 Nov 2026 (issue #89, built).
  « YEs, and any other file, folder or mention needs to be ported to the new azeroth idle companion ».

## Rejected

- A Hardcore mode.
  Rejected 23 Oct 2026.
- Rerolls (alts).
  Rejected 23 Oct 2026, then brought back on 3 Nov 2026 as a roster of heroes with a guild and the finder reputation per faction (see `guild-and-people.md`).
- Keeping the invented content (the original pack) as a fixture for the unit tests.
  Why: the owner takes the real data everywhere. 24-25 Oct 2026.
- Any mention of "pack" in names, scripts, chat lines or docs (except the dungeons' monster packs, WoW's own word).
  25 Oct 2026.
- A damage bonus for the ganker (kept 10-14 levels above, better equipped, capped at 60, but no bonus).
  Why: « just like fiendly non-players, some are generated with better gear and better level than other ». 6 Nov 2026.
- Writing content for the original pack (zones 32-60, dungeons).
  Why: only the WoW pack counts. 23 Oct 2026.
- An item-level wall to enter a zone.
  Why: doors are soft (danger, displayed numbers, social refusals in the queue); hard only for the 60 dungeons and the raids. 23 Oct 2026.
