# Later fields and storage

Part of the save's docs (docs/save.md).

- `notesSeen` (on the roster, not a hero: the game version whose release notes the player last read, the version number of `ui/changelog.ts`) was added to v5 without a bump (2026-11-10): `sanitizeRoster` keeps a whole number > 0, drops anything else (a string of v116's `'0.7.0'` too; missing: a roster from before the notes, which gets the latest notes once).
  `setNotesSeen` (`storage.ts`) writes it when the notes close on the character select and when a hero enters the world (`docs/ui.md`).
- `honor` (`SaveV4.honor`, per hero: `{ week, kills, points, rp, best, last }`, issue #239, 4 Dec 2026, `docs/sim/honor.md`) was added to v4 without a bump: `sanitizeHonor` (`save/sanitize/honor.ts`, between `sanitizeHabit` and `sanitizeTalents`) keeps whole numbers from 0, `best` from 0 to 14, `week` a non-empty string of 40 characters at most (else `''`), `last` (`week`, `kills`, `points`, `standing`, `earned`, `decay`, `was`) or `null`; a missing or bad field is zeros and `last: null`. Nothing reads `honorKills` to fill it. `tests/unit/save/honor.test.ts` checks it.
- `tipsSeen` and `tipsOff` (on the roster, not a hero: the tutorial tips met and the switch, issue #161, `docs/ui/tips.md`) were added to v5 without a bump:
  `sanitizeTips` (`save/sanitize/tips.ts`, called by `sanitizeRoster` after the heroes) keeps the known `TIP_IDS` once each in their order, and `tipsOff` only when it is the literal `true`.
  A roster **without** `tipsSeen` (saved before the tips) is seeded from what its heroes' saves prove (`provenTips`: level, kills, quests, outings, groups, professions, deaths, dungeons, the talent level, the cap; every window hint once any hero is past level 1), `[]` when it has no hero; a present `tipsSeen: []` stays empty.
  `emptyRoster()` writes both, so a new roster never looks like an old one; `storedTips`, `markTipsSeen` (writes nothing when no id is new) and `setTips` (`storage.ts`) read and write them.
  `tests/unit/save/tips.test.ts` checks them.
- No save at all (an empty roster) means a first visit: `main.ts` shows the creation screen, then adds the hero to the roster and writes it right away.
  Boot: the roster's `last` hero (else the first) is joined (`joinSave`) and played, with the catch-up measured from the roster's `savedAt`; `startApp(game, debug, fresh, offline, heroId)` passes the hero's id to every `writeSave`.
- **Mastery, tags seen, trainings, renown, contacts and applicants (2026-11-06, the bosses, mastery and renown rework: `docs/sim/zone-fights.md` « The skill », « The tags », `docs/sim/guild.md` « The guild's renown »).** Added to v4 without a bump, each sanitized field by field in `sanitizeV4`:
  - the hero's `mastery` (`SaveV4.mastery`, per hero: it stays in the `chars`): 0..100, two decimals (`masteryValue`); a missing or non-numeric one is `CONFIG.mastery.start` (50), an out-of-range number is clamped.
  - each member's (`MemberSave`, `memberV3`) `mastery` (same rule, but a missing or non-numeric one stays **absent** in the save shape: `runtimeMember` in `player.ts` derives it from the name and the tags, `masteryOf` in `sim/mastery.ts`, and the next `toSave` writes it), `known` (the tags of theirs the hero has seen: a unique subset of their saved `traits`, which are `KEPT_TRAITS`: every tag but a carry, since a member keeps them all;
    absent when the field is not a list, and then hydration makes it a copy of all their traits;
    an empty list is kept by `memberSave` when they have traits, since it says none seen, and left out when they have none) and `train` (a training under way at the guild: `left` the game ms, a whole number from 1 ms to 8 h, `gain` the points it will give, 0..10 in two decimals;
    either one bad drops it); `sulk` (issue #33, 30 Nov 2026: the game ms left before the companion walks the road again after leaving the zone group for a tag, a whole number from 1 ms to `guild.roadSulkMs`, absent for none).
  - each member's memory (2026-11-07, the guild profile): `since` (the clock's stamp when they joined, `g.clock`, 0 unknown), `runs` (dungeons finished with the hero), `raids` (raid nights), `bosses` (bosses fought with the hero, wipes included), `trained` (trainings finished): each a finite whole number ≥ 0 (`tallies` in `migrate.ts`), absent when missing or not a number (read as 0).
    A contact's (`ContactSave`) `met` (the last meeting `{ how: 'dungeon' | 'raid' | 'road', where, at }`: a known `how`, a non-empty `where` of 60 characters at most and a finite `at`, else the whole `met` is dropped) and `times` (times played together, same rule as the counts).
  - the guild's (`SaveV4.guild`, shared by a faction's heroes in `SideSave.guild`;
    `copySide` copies the new arrays too): `renown` (a whole number from 0 to `CONFIG.guild.renown.max`, 0 when missing), `contacts` and `applicants` (`ContactSave`: guildless people the hero played with, and those who applied;
    at most `CONFIG.guild.contacts.max` and `CONFIG.guild.applicants.max`, in order, with unique names, none a member's;
    each a non-empty `name` of 24 characters at most, a string `cls`, a valid `role` (else `dps`), a `level` from 1 to `levels.max`, `traits` of the known trait ids (unique), `known` a unique subset of them, then, only when present and a number, `aff` 0..100 (the road affinity they left with), `bosses` a whole number 0..9999 (bosses fought together) and `why` `'renown'` or `'declined'` (why they said no last time);
    anything else in the list is dropped) and `applicantsIn` (game ms to the next applicants, a whole number from 0 to `CONFIG.guild.applicants.everyMs`, 0 when missing).
  - the trial and the evaluation (2026-11-07, `docs/sim/guild.md` « Hidden Maîtrise, the trial and the evaluation »), added to v4 without a bump;
    an old save reads as titularised, not evaluated, insight 0: each member's `trial` (`true` or absent: only the literal `true` is kept, in `memberV3`), `audit` (the same rule: a member under evaluation) and `insight` (a finite number above 0, clamped to 0..100 and rounded to two decimals; absent for 0 or anything else), and the guild's `kickHeat` (a finite number above 0, clamped to 0..10,000 and rounded to three decimals, absent for 0; shared per side like the guild).
    `memberSave` (the roster's write) copies the three member fields only when set, and the guild's copy carries `kickHeat`.
    `tests/unit/save/guild-recruits.test.ts` checks them.
  - the former members, the notes and « Masquer hors ligne » (2026-11-15, #75 and #76, `docs/sim/guild.md` « Former members »), added to v4 without a bump:
    `guild.former` (`FormerSave`: a contact's fields, then `note`, `insight` 0..100 (two decimals, absent for 0), `left` (a whole stamp from 0) and `was` (`trial` or `recruit`: a row without a valid `was` is dropped); at most `CONFIG.guild.former.max`, newest first, unique names, none a member's; a contact or an applicant never holds one's name; missing: none; `contactV4` reads the common fields, `formerV4` the rest, the SaveV4 field is optional so older fixtures stay valid);
    a member's `note` (`memberV3`, `noteV4`: a string trimmed and cut to `CONFIG.guild.noteMax` 31 characters, dropped when empty or not text), also on a former member;
    `settings.hideOffline` (`true` only when it is the literal `true`, else `false`).
    `memberSave` and `formerSave` write the fields only when set, `copySide` copies `former`; `tests/unit/save/guild-recruits.test.ts` and `options-and-wishlist.test.ts` check them.
  - `Mate.mastery` is runtime only.
    `fingerprint` (`headless.ts`) reads all of the above.
    The `social` random stream, forked last in `Game`, draws the applicants and a contact's answer, nothing else.
  - the guild's life among the others (#25, `docs/sim/guild.md`), added to v4 without a bump, one helper `guildRivalsV4` (`save/sanitize/rivals.ts`) that `sanitizeGuild` spreads into the `guild` object (not an entry of the ordered list: a second sanitizer returning `guild` would overwrite the first): `foundedWeek` (a non-empty string of 40 characters at most), `raidFirsts` (`raidId:ref` → week id, the raid must exist), `poachIn` (a whole number from 0 to `CONFIG.rivals.poach.everyMs`) and `courtship` (`{ name, by, left, talked? }`: `name` a member's, `by` a non-empty string of 24 characters at most, `left` a whole number from 1 to `decideMs`, `talked` only the literal `true`). `copySide` deep-copies `raidFirsts` and `courtship`; `toSave` writes `foundedWeek`, `raidFirsts` and `courtship` only when set. `tests/unit/save/rivals.test.ts` checks them.

- **A bag item's cell** (2026-11-11, no version bump): `cell` on the items of `bag` only, the cell the item sits in (`sim/bag-cells.ts`), a whole number of 0 to 199 (`bagItemV3` in `save/sanitize/item.ts`; anything else is dropped).
  Worn gear and worn bags keep none.
  A save without cells loads with its items in the bag's order (`fitBag` pins them), and a cell past the room or taken twice falls to the first free one.
  Since the same day a hero may take gear off (the `unequip` command), so a save may have no weapon: `createPlayer` gives the starting outfit only when nothing is worn and the bag is empty.
- `migrate.ts` is pure: v1 → v2 → v4 and v3 → v4 (then `loadRoster` makes a roster of one) (legacy heroes get the base's default hero, the night elf druid « Aventurier »), then `sanitizeV4` (`save/sanitize/`, one sanitizer per feature, re-exported by `migrate.ts`) coerces anything to a valid save.
  Unknown race/class ids fall back to the defaults in `createPlayer`.
  Old keys are read, never deleted (the prototype still uses v2).
  `save/sanitize/index.ts` holds the ordered list of sanitizers, whose order is the saved object's key order: a new feature's sanitizer is a file of its own in `save/sanitize/`, listed in the « added since the split » group, alphabetical, just above `sanitizeOuting`.
- If you change the shape of `SaveV4`, `Player` or the roster, bump the version and key, add a migration and extend `tests/unit/save/` (`migrations.test.ts` for a bump).
- Every storage access is wrapped in try/catch (`storage.ts`).
  The UI saves on the `save` change flag and on `pagehide`.
- **The reset** (`resetSave()` in `save/storage.ts`, from the select's Escape menu, issue #215): removes `SAVE_KEY` and every `LEGACY_KEYS` value (the loader falls back to them, so removing only the current key would bring an old save back), does nothing in a tab that lost the claim (returns false), and drops the cached roster.
- **One tab writes the save** (2026-10-25: with the game open in two tabs, each wrote its own hero over the other's, and a reload read whichever wrote last, the other tab's zone): `main.ts` calls `claimSave()` before it reads the save, which posts a claim on a `BroadcastChannel` named after `SAVE_KEY`;
  every other tab of the game, on that claim, writes its last state once (`onSaveLost`, set by `ui/app.ts`), then `writeSave` writes nothing more there (`ownsSave()` false: `pagehide` and the change flags too), its frame loop and keys stop, and the veil says « Partie ouverte ailleurs » (`#elsewhere`) with « Jouer ici » (`#playhere`, a reload: that tab claims it back).
  A tab claimed while it booted (the world loading, the creation screen) shows it at once.

## The guild calendar (#7)

`calendar: { nextId, events }` (`CalendarSave`, the hero's own, beside `raidLocks`; v4, no bump): each event is `{ id, kind: 'raid', raidId, at, tz, weekId, repeat?, done?, missed? }`. `sanitizeCalendar` (`save/sanitize/calendar.ts`, before `sanitizeDummy`) keeps the well-formed ones (whole unique ids, a raid the content has, whole `at` and `tz` within ±900 min), sorted by instant, at most `CONFIG.calendar.maxEvents`, and sets `nextId` above every id; missing or bad: none. The night under way, the reminders and the missed nights are transient, never saved.
