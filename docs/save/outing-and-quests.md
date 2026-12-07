# The outing, the pet, members and quests in the save

Part of the save's docs (docs/save.md).

- `outing` (`OutingSave`, `sim/resume.ts`) was added to v4 without a bump the same way (2026-10-23, the owner: a reload healed everyone and started over from the inn while the XP stayed): `outingSave(g)` keeps the track (the quests by index in `plans`, their monsters and the rares' by id), the step reached (`at`), the quest in hand, where the group stood (`state`: `road`, `rest` with what the meal still has to give back (`meal`, per kind `{ left, rate }`;
  an older save's booleans `fed` read as none), `dead`, `inn`, `travel` (the flight), and `t` into it), the hearthstone asked, the night's (or the landing's) errands done (`shopDone`, false while the Town window is open), the trip asked or flown, and the hero's and the companion's life and mana (`life`, by name;
  partners met on the road don't stay);
  `writeSave(game)` passes it to `toSave(p, outing)`.
  `resumeOuting` (the `Game` constructor, after the zone group) puts back the life first, then the track when its zone is the hero's and its monsters are still there (else a new outing, the life kept), then the state: on the road the group walks on to the step reached, the one under way (a fight, a visitor) starting over at the life it had, so a reload heals no one.
  A flight goes on from its leg (`resumeOuting`'s `travel` case: `t` and `shopDone` back; a trip to the hero's own zone is kept only in that state, a flight landed there, else dropped: a trip asked to where the hero is has nothing left to do): saved in the air, the departure zone's track comes back and the landing rolls the new one;
  saved after the landing (`landing` raises `save`), the new zone's;
  with the arrival window open, `shopDone` was saved false, so its errands run again (nothing left to sell or buy) and it opens again (`travelStep`).
  `sanitizeV4` (`outingV4`) keeps its shape (at most `CONFIG.zone.outing.max` steps, indexes in range, life 0..100, a known state), else null.
  The state `loot` and `outing.loot` (2026-10-24, no bump): the loot window open at a corpse or a chest, its rows (`lootSave`: the `full` flag isn't kept, tried again; `lootV4`: at most 16 rows, whole copper > 0, items through the item sanitizer, counts 1..`CONFIG.bag.maxCount`), `t` its time open;
  `resumeOuting` opens it again (`lootFromSave`) and the zone stands there, else (none, broken, another zone) the group walks on: the step was counted.
  A dungeon's window isn't saved, like the run.
  `settings.lootPolicy` too ('all' when missing or bad).
  `stepDone` raises `save`, so the step reached is written as the road goes.
  The state `fallen` and `loot.held` (2026-10-25, no bump): the group waiting on a fallen member's resurrection or ghost run after a won fight, `t` the time waited, the pile saved as the `loot` state's with `held` implied (`resumeOuting` restores it held, so it neither ticks nor loots until the wait ends);
  the dead are the `life` entries at 0.
  `resumeOuting` comes back in `fallen` only when the zone's track is read and a member is still at 0 (else the road); in every other state but `dead` a member saved at 0 (a `save` after a fall mid-fight, a `pagehide`) stands again at `CONFIG.zone.death.rezAt` on reload.
  Issue #224 (2026-12-04, no bump): `OutingSave.state` also holds `'mourn'` (the hero lying dead or the popup's countdown; `t` is game time, past its end the first tick releases; the hero stays at 0 and the loot pile stays held), `released` (`true` when the hero let go of their body during a resurrection wait, state `fallen`) and `recap` (the death recap: `max` and the last hits `{ ago, by, spell, amount, over, left }`, sanitized field by field in `save/sanitize/outing.ts`). A build without `'mourn'` reads it back as the road through `oneOf`.
  `OUTING_STATES` gained `'fallen'`; `outingV4` needs nothing else.
- `hearthCd` (v121, no bump): the Hearthstone's cooldown, game ms left (`Player.hearthCd`, Classic's hour from the cast, ticked down by `Game.step`); `sanitizeV4` keeps whole ms in 0..a day, missing or garbage: 0 (ready).
  The outing's `walk` (optional, same version): the ms of the way home on foot under way (state `inn`), whole, 1..10 h (an hour until #42 made it the road walked out); absent when the stone was cast.
  The outing's `walked` (optional, no bump, #42): the road walked out since the outing began, in ms of a walk on foot (`ZoneState.walked`), whole, 0..10 h; absent at 0; read back by `resumeOuting` with the track.
- The outing's `pos` (optional, no bump, 2026-12-07, issue #285): where the group stands in the zone, `[x, y]` in yards of the world (`ZoneState.at`, the real walks: `docs/sim/outing.md`), whole numbers within ±20,000, written only when the hero stands in the zone the outing is of; `outingV4` drops anything else (not an array of two finite numbers, out of range), and `resumeOuting` puts the group there. Missing (an old save, a bad value): the zone's inn for the hero's side, else its flight master. The walk under way is not saved: a reload plans it again from `pos`.
- The outing's `posture` and `demonGone` (optional, no bump, 2026-11-16, #55 point 8): the hero's posture in effect when the save was written (`ZoneState.posture`: a line, or null for none) and a warlock's demon fallen and waiting to be summoned again (`ZoneState.demonGone`, `true` or absent); `outingSave` writes both, `outingV4` keeps a line of 1..60 characters or null, and the flag only when `true`, anything else being missing.
  `resumeOuting` puts the saved posture in effect again when it is a line the hero's class has and they know (or none, when the class allows it), else leaves the wanted one in effect at once, as a save from before does; then `postureChanged(g, quiet)` resolves the wanted posture again and queues its cast (`why: 'pick'`) with **no line in the chat** when it differs (a stance picked and not cast when the page reloaded, a group formed since).
  A saved `demonGone` of the posture in effect makes no demon stand and queues its summon again (`why: 'resummon'`, quiet). A cast pending at the save is not saved; `Game.unposed` (the partners yet to cast theirs) neither: the partners present at load count as in posture. The road shift is runtime too.
- The hunter's pet (2026-10-31, no bump, no new field): its life travels in the outing's `life` list like a member's, by its name (« Familier de <player> », « Familier d’<member> »), `{ name, hp, mana }`, each member's followed by their pets (the non-temporary ones: a stranger's, like the stranger, doesn't stay);
  `resumeOuting` puts them back by name (`petsOf`), and a pet saved at 0 outside the `dead` state stands again at `rezAt` like the others.
  A save at level 10 or more with no entry simply has a pet at full life.
  `sanitizeV4`'s cap of 10 entries holds the hero, the group's members and their pets.
- `outing.track[].pvp` and `.revealed` were added to v4 without a bump the same way (2026-11-03, PvP on the road, `docs/sim.md`): a `pvp` step keeps its enemies (1 to `CONFIG.pvp.size.max` of `{ name, race, cls, gender, role: 'dps' | 'heal', level, gs?, ganker? }`) and whether the chat announced it.
  `outingV4` keeps a whole `level` ≥ 1 (capped at the level cap), a finite `gs` (0..10) and `ganker: true`, and gives no outing for a `pvp` step whose list is missing, empty, longer than the max, or has an entry with a missing name, race or class, a role that isn't `dps` or `heal`, a bad level or `gs`;
  `trackOf` checks each enemy's race exists and `canPlay(race, cls)` in the world, else a new outing.
  The statistics `honorKills`, `pvpFights`, `pvpWins`, `pvpDeaths` ride in `stats` like the others; the `hk` achievements in `achievements`.
  The `pvp` random stream is not saved (a reload resumes the saved track).
- `plans[].quest` (the def's index in the zone's list, −1 for none: `trackOf` reads the reward, the texts and the giver back when the name still matches) and `task.done` (the objective met, its turn-in frame pending) were added to `outing` the same way (2026-10-24, nothing is live): `outingV4` keeps a whole index ≥ −1 and the flag.
  So was `track[].meals` (2026-10-28: the meals on the way to a step, the outing bar's marks): a whole count up to 99, none when 0 or not a number.
- ~~`Item.shirt`~~ (2026-11-05, gone with #72): a starting shirt used to sit in the chest slot with this flag. A shirt has its own slot now (`equipment.shirt`, `slot: 'shirt'`); `itemV3` reads an old item's `shirt: true` as that slot, `sanitizeBag` moves an old chest-worn one to `equipment.shirt`, and the field is gone from the type. No bump.
  A save from before keeps its old invented pieces until they are replaced (dev saves are disposable).
- **What a template owns survives a reload** (2026-11-08): `itemV3` kept an allowlist with no `combat` (the equip spells' numbers and the flat resistances, 1,070 items), `block` (a shield's block value, 240) or `shirt`, so a reload dropped them (the shirt flag is gone since #72: it is a slot now).
  `worldItem` (`sim/player.ts`) now takes all three from the template of an item whose id the world knows (the world is the truth: a re-import changes them), and `itemV3` keeps a sanitized `combat` (known numeric fields, the six magic schools and `armor` in `resist`, the six schools in `spBySchool`), and `block` on an item the world lacks.
  `worldItem` takes `kind`, `type`, `slot`, `use` and `only` from the template too (#132, #137): an old save's thrown weapon becomes `thrown`, an old shaman two-hander loses the shaman from its `use`, a shirt takes its slot. `equipment` and a member's `gear` read the 19 `DOLL_SLOTS`.
  `stack` and `suffixPool` are template-only too, and already read from the template (`stack`) or never carried by an instance (`suffixPool`).
  Tests: `tests/unit/save/gear-and-bags.test.ts` « what an item's template owns survives a reload ».
- `MemberSave.gear` (a friend's or a guild member's worn items, slot → item id; 2026-11-04) was added to v4 without a bump the same way: `memberV3` (`sanitizeV4`) keeps, under the known slots only (`SLOTS`), a string id of at most 40 characters, nothing else, and leaves the field out when none is left;
  `memberSave` (`toSave`) writes it, `copyMember` (`roster.ts`) copies it;
  hydration (`player.ts runtimeMember`) drops the ids the content lacks, and a member with no gear gets some made (`memberGear`: at the share of the recommended score their saved `gs` stands for, else the par stranger's of their level).
  `MemberSave.gs` is now an input only (a number kept by `memberV3` when present, for the gear made without any): `toSave` no longer writes it, the runtime `GuildMember.gs` is derived from the gear and the level.
  A random suffix is not saved: it is rolled from the name and the id every time (`mate-gear.ts itemOf`), so the same item with the same stats comes back.
  No `Mate.gear` in a save (the copies in the group are rebuilt from the member).
- `savedAt` (the wall-clock ms the save was written: `writeSave(game, savedAt = Date.now())` passes it to `toSave(p, outing, savedAt)`; 0 unknown) was added to v4 without a bump the same way (2026-10-24, nothing is live): `sanitizeV4` keeps a whole number ≥ 0, 0 when missing or bad;
  the boot measures the absence from it (`absence` in `ui/offline.ts`) for the offline catch-up, and the save is written again right after one.
  The members' offline progress needs nothing new (their `level`, `xp`, `gs`).
- `questsDone` (v120: the quests done, by the dump's quest entry, `quest:<entry>` → the number) and `questsGiven` (the quests given up, in give-up order) replace the old per-zone pointer `zoneQuests` and `zoneFailed`, added to v4 without a bump like the rest (the owner: old dev saves are disposable): `sanitizeV4` keeps whole numbers from 1 to 99,999 once each, at most 20,000 of them, `questsDone` sorted, `questsGiven` in order and without the ones done;
  anything else is dropped.
  An older save's `zoneQuests` / `zoneFailed` are **dropped on load, not converted** (the hero's quests start over; their gold, level and gear are kept).
  The outing's quest plans (`OutingSave.plans[].quest`) hold the quest entry too (−1 none); on resume the def is found by entry and name (`resume.ts trackOf`), so an older save's index reads as none.
  `questsGaveAt` (v121, no bump): the hero's level when each quest of `questsGiven` was given up, by entry (`Player.questsGaveAt`); the quest comes back once the hero's level is higher.
  `sanitizeV4` keeps whole levels 1..60 for entries still in `questsGiven`; missing (an older save): none, and the quest is back at once.
- **v121, the quests' own objectives** (no bump; old dev saves are disposable):
  - `questsLater` (the quests put off for want of room in the bag or of gold when their offer ran out, in order: `sim/quest-items.ts`, `questsLeft` puts them behind the rest until the hero can take them) and `questGot` (the progress of the quests taken and not finished, by quest entry → the counts of their goals, at most 8 each, whole numbers 0..999, at most 200 quests;
    the task shares its array, so a quest's kills, uses, places and ambushes go on from one outing to the next;
    the items are in the bag) were added to the player.
    `sanitizeV4` keeps the entries as `questsDone` and `questsGiven` are kept (`questsLater` without the done ones, `questGot` without the done ones either), and anything else is dropped.
  - `OutingSave.plans[]` is now `{ name, quest }` alone: the plan is the world's, made again from its def by `planQuest` on resume (`resume.ts trackOf`), so its goals, names, reward, XP and reputation are never saved;
    a quest the zone no longer has (or one of another name) makes it a new outing, the life kept.
    A plan of before v121 (it kept a rolled objective: `obj`, `target`, `need`, `item`, `npc`) is **dropped on load**: `outingV4` returns no outing.
  - `OutingSave.task` is now `{ plan, got: number[], tries, turns?, ready, done? }`: `got` the counts by goal (as `questGot`; `trackOf` pads or cuts it to the plan's goals, and the task's array becomes the player's `questGot[entry]`), `turns` the pulls and events spent on the objective (a whole number up to 9,999).
    The old `step` and the single `got` are gone; a gathering's `ambush` flag is not saved (the pull it announces is lost on a reload).
  - `destroyItem` (bag index) is a journaled command, not a saved field; the UI sends it after the « Détruire [objet] ? » popup of an item dropped on the world, at any time.
- **The quest log** (2026-12-06, issue #24, no bump; `docs/sim/quests.md` « The quest log »):
  - `OutingSave.task` is replaced by `log` and `active`: `log` is `QuestLogSave[]`, one `{ quest, name, got, tries, turns?, ready, done? }` per quest of the hero's log in the order taken (at most `CONFIG.zone.quest.logMax` (20), once each, entries ≥ 1: a made-up quest has none and is not saved), `active` the index of the quest an objective step was working (absent: none).
    `got` is the counts by goal, as `questGot`; `done` is a quest met that waits to be handed in (the reward frame is no longer saved as such: the quest is handed in at the next giver or the outing's end).
  - **An old single `task` loads as a log of one**: `outingV4` reads `raw.task` through `plans[task.plan]` (name and entry), `active` 0.
  - **The log is read whatever the track did**: `resumeOuting` rebuilds each quest from the world by entry (`resume.ts logOf`: its own zone's `planQuest`, `questZone`; a quest the world lost or renamed is dropped), shares the counts with `Player.questGot`, and sets `ZoneState.task` to the active quest only when the track is read and its zone is the hero's. A flight, a dungeon or a new zone never drops the log; the tracks' giver and objective steps that name a quest of the log share its plan.
  - A giver's or an objective's `plan` index in the track is optional now (a step's plan is only a preview; a track with none is read).
  - `questChoice` (`Player.questChoice`, entry → `'skip' | 'take'`, the player's own say, by `skipQuest` / `takeQuestBack`): `questChoiceV4` keeps whole entries 1..`QUEST_ENTRY_MAX` of the two values, not those of a quest done (done forgets the choice), at most 2,000; missing: none.
  - Tests: `tests/unit/save/quests-and-outing.test.ts`, `tests/unit/quest-log.test.ts` « the save ».
