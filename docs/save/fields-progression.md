# Fields added to v4: progression and kit

Part of the save's docs (docs/save.md).

- `zone` and `gender` were added to v4 without a bump: nothing was live yet (the owner, 2026-10-21), and `sanitizeV4` fills them in (a save without a gender is `'m'`).
  So were `outingSteps`, `supplies`, `restock` and `hearthWhenOut` (the owner, 2026-10-22), clamped by `outingLength` and `supplyCount`, then `supplyLevel` and `supplyPick` (2026-10-24, the tiered food: whole levels of the world's tiers when `sanitizeV4` is given the content, else 0;
  `createPlayer` reads 0, a level the world lacks or one above the hero's, as the tier of their level for the one carried and as « Toujours la meilleure » for the pick, so `defaultSave`'s zeros fit a hero of any level), then `hearthWhenFull` and the items' `count` (2026-10-23, 1..`CONFIG.bag.maxCount`), `settings` (2026-10-23: the options, session-only before;
  each bad or missing one takes its `DEFAULT_SETTINGS` value;
  `rollPolicy` replaced the `autoRoll` flag the same day: an old `autoRoll: true` reads as `'fair'`, else `'manual'`;
  `recruitPolicy`, 2026-10-25, the Aventure window: `'manual'` when missing or bad), and the items' `dur` (0..1, clamped;
  whole drops it) and `autoRepair` (on when missing), 2026-10-23;
  and the guild's (Phase E, 2026-10-23): `guild.founded` (the saved flag alone: members before the charter are the recruits of the guild-to-be, and a legacy `friends` list is dropped, #77; the prototype's v2 / v3 guilds with members get `founded` in `migrateV2` / `migrateV3`), `tier` (at least the smallest that holds the members), `places` (1..4, 1 when missing), and each member's `gs` (the starting one at their level when missing), `xp`, `traits` (only `KEPT_TRAITS`, unique), `pace` (0.5..1.5, 1 when missing;
  the guild's life, 2026-10-24), `got` (2026-10-30, the item templates they won with the hero, so nobody gives them a second one: strings of 40 characters at most, once each, the latest `loot.gotMax`;
  missing or empty is no field) and a `level` of `levels.max` at most (`busy` and `warned` are runtime, never saved);
  the companion is a member (a recruit before the charter);
  then the `wishlist` and `settings.wishFirst` (the endgame, 2026-10-23: ids once each, the world's own when `loadSave` is given the content, which `readRoster` does, else `createPlayer` drops the others; `CONFIG.wishlist.max` at most) and the items' `set`.
  What a save from before the one world holds that the world doesn't know falls back in `createPlayer`: a zone (an old invented one) to the race's start zone (`zoneById`, `startZoneFor`), a race or a class to the defaults; there is no other key to read (`loadSave(read, nowMs, defaults, content?)`).
- `attuned` (2026-11-08, no bump): the raid ids whose door the hero bought (`CONFIG.reputation.attune`, Naxxramas); `sanitizeV4` keeps the strings once each, and with the content given only the world's raids.
  `factionItems` is inert since the same day (the procedural blue was removed): still read and sanitized as before, nothing uses it.
- `crafts`, `recipes`, `craftCds` and `craftQueue` (2026-11-09, the crafting professions, `docs/sim/professions-and-crafting.md` « Crafting »;
  no bump) were added to v4 like the fields above, each sanitized in `sanitizeV4` (`craftFields`): `crafts` (by craft id, Smelting never: it is Mining's) keeps `{ skill, max, spec }` with a whole skill 1..300, `max` one of the ranks' caps at least the skill (else the smallest that holds it) and `spec` a whole spell id or null, as many crafts as the gatherers leave of `CONFIG.professions.max` (the gatherers come first);
  `recipes` the ids `recipe:<spell>` once each (at most 800, and with the content given only the world's);
  `craftCds` the same ids with whole game ms ≥ 1 (at most 14 days);
  `craftQueue` at most `CONFIG.crafting.queue.entries` entries `{ recipe, n }` of a known id and 1..`queue.copies` copies.
  `createPlayer` (`knownCrafts`) checks them against the world and the hero: a craft the world lacks or past the slots, a `spec` its craft doesn't list, recipes, cooldowns and queue entries of a craft the hero doesn't hold (Smelting counts when they have Mining) are dropped.
  The cast under way (`Game.craftCast`) is runtime, not saved.
  A save from before has none (`{}`, `[]`, `{}`, `[]`).
  Tests: `tests/unit/crafting.test.ts` « the crafts in the save » and « survives a save and a load ».
- **`Item.enchant`** (2026-11-09, phase 6, `docs/sim/buffs-and-enchanting.md` « Enchanting »; no bump) is one more optional field of an `itemV3` (worn pieces, the bag, the loot log): the id of the enchantment, `enchant:<SpellItemEnchantment id>`.
  `itemV3` keeps a well-formed id (`/^enchant:\d+$/`) on a piece that is not a stack;
  `worldItem` (`createPlayer`, the loot window) then keeps it only if **the world applies it** (`plainEnchant`: an id the world lacks and the 34 unsupported ones are dropped) and the item has a `slot` (gear): the numbers are the world's, never saved.
  A stack cannot hold one.
  The fingerprint writes it only when present.
  `craftQueue` entries grow the same way: `slot` (a slot of the doll), `replace` (true only), `item` (`item:<id>`) and `name` (80 characters at most) are kept when well-formed;
  an entry of the Disenchant spell (`recipe:13262`, the sim's own, known with Enchanting) needs its `item`, an enchantment recipe needs its `slot`, and a recipe of an unsupported enchantment is dropped like its `recipes` and `craftCds` ids.
- `reputations`, `tabards`, `tabard`, `potions`, `factionItems` and `mount` (the endgame's second and fourth pillars;
  `potions` and `factionItems` are inert since those goods were removed, 2026-11-09 and 2026-11-08: still sanitized, read by nothing) were added to v4 without a bump too (2026-10-23, nothing is live): `sanitizeV4` keeps whole points within 0..`CONFIG.reputation.max`, the tabards and potions of the world's factions (when the content is given;
  `createPlayer` checks them again), the worn tabard among those bought, potions 1..`potion.max`, a mount 0..2.
  The worn tabard is a faction id (`p.tabard`), not an item: the paper doll shows it in the tabard well, and the doll's `tabard` item slot (`equipment.tabard`) stays empty (the world has no tabard item).
- `raidLocks` (by raid id: `{ weekId, down, ended? }`), the hero's `dkp`, the members' `dkp` and the guild's `lootRule` (the weekly raid) were added to v4 without a bump the same way (2026-10-23): `sanitizeV4` keeps the world's raids' locks with a week id and whole boss indices once each, whole points ≥ 0, `'dkp'` for a bad or missing rule.
- `lootLog` (the loot history: `{ item, who, how, trip, kind, place }`, newest first, `CONFIG.loot.logMax` = 50 at most, no `time`: the game clock restarts at 09:00 each session, so a restored entry reads `time: -1`) and `trips` (the outings and runs started, the number the entries are grouped by) were added to v4 without a bump the same way (2026-10-28, nothing is live): `sanitizeV4` (`lootLogV4`) keeps items through `itemV3`, `who` and `how` as non-empty strings (length-capped), `trip` as a whole number ≥ 0, `kind` only if it is one of `TRIP_KINDS` and, when the content is given, only a `place` that is the world's own zone, dungeon or raid (any other entry is dropped);
  `trips` is a whole number, at least the highest `trip` kept, 0 when missing.
  `createPlayer` passes the items through `worldItem`, drops the places the world lacks (a hand-made save) and gives each entry `time: -1`; `toSave` writes both without the time.
- `achievements` (by achievement id: the wall-clock ms it was earned at, 0 unknown), `stats` (by statistic id of `sim/stats.ts`: whole counts, copper for the gold ones), `explored` (by zone id: the area ids discovered) and `bossKills` (by instance id: counts by boss index) were added to v4 without a bump the same way (2026-10-28, nothing is live): `sanitizeV4` (`journalFields`) keeps the content's own achievement ids (when it is given) with whole stamps ≥ 0, the known stat ids with whole counts ≥ 0, the known zones with their own area ids once each, the known dungeons and raids with at most their number of bosses and whole counts ≥ 0 (an instance without a kill is dropped);
  `createPlayer` filters them against the content again;
  `toSave` writes copies.
  A save without them starts empty, and `initAchievements` then grants quietly what it already meets (stamp 0).
- `role` (the hero's spec, one of ROLES) and `respecs` (how many times the talents were forgotten at the trainer, a whole number ≥ 0; changing the role is free and does not count) were added to v4 without a bump the same way (2026-10-27, nothing is live): `sanitizeV4` keeps a known role, else (with the content) the class's default spec (`soloStyle` of its roles: the damage role), and a whole count;
  `createPlayer` checks the role against the class's roles, else the default spec.
  `newSave` keeps the `role` of the creation's `HeroChoice`.
- `spells` (the spell ids the hero knows), `bar` (the rotation bar) and `settings.autoTrain` (« Apprendre automatiquement ») were added to v4 without a bump the same way (2026-10-31, nothing is live): `spells` is `number[] | null` in `SaveV4`, `sanitizeV4` keeps whole ids ≥ 1 once each and `null` when it lists none (an old save, or a test's `defaultSave`);
  `createPlayer` (`knownSpells`) keeps the ids of the class's lines and, when none is left, teaches the class's `start` and every rank up to the hero's level for free (« Tes sorts jusqu’au niveau N te sont acquis. » at the boot, only for a save handed to `Game` that lists none, above level 1);
  a new hero's save (`newSave`) lists the class's `start`.
  `bar` is `null` (the spec's default rotation, `hero.rotations[role]`) or at most ten entries, each a line name (a non-empty string of 60 characters at most) or `null` for an empty slot: `sanitizeV4` keeps that shape, `createPlayer` turns a line the class lacks into an empty slot.
  `autoTrain` is a boolean, on when missing or not a flag.
  A role change resets `bar` to `null`.
- `settings.awayDungeons` (« Donjons en mon absence », R4, 2026-11-09) was added to v4 without a bump the same way: a boolean, **on** when missing or not a flag (`options` in `save/sanitize/settings.ts`, so an old save gets the dungeons).
  The runs of an absence are not in the save (the catch-up finishes a run it started, `sim/offline.ts`).
- `bags` (the bags worn beside the backpack, `sim/bags.ts`: `CONFIG.bags.slots` places in slot order, each a bag or `null`) was added to v4 without a bump the same way (2026-11-02, nothing is live): `SaveV4.bags` is optional, and a save without it wears none.
  `sanitizeV4` (`bagsV4`) keeps exactly `CONFIG.bags.slots` entries, each an item through `itemV3` of kind `bag` with its cells (`slots`, a whole number 1..36, which `itemV3` keeps on a bag only) or `null` for anything else (a missing entry, a ring, a bag without cells, a non-array: all `null`), and caps `bag` at `CONFIG.player.bagSize` plus the cells of those bags (it was the backpack's alone).
  `createPlayer` passes each through `worldItem` (a bag takes its `kind` and `slots` from the world's template by id, so a bag saved as `junk` before the bags heals, in `bag` too; an id the world lacks is dropped from the item, which stays a bag), keeps it only if it is still a bag, pads or cuts to `CONFIG.bags.slots` (0 wears none), and counts the worn bags' cells where it puts a displaced doll item back into the bag;
  `fitBag`, once the `Game` stands, sells what the road's room (`bagRoom`) doesn't hold.
  `toSave` writes a copy.
- `awayHabit` (`{ playMs, dungeonMs }`, the online time in the zone or a non-raid dungeon and in a dungeon, issue #11, 2026-11-13) was added to v4 without a bump the same way: `sanitizeHabit` (`save/sanitize/habit.ts`, in the « added since the split » group, just above `sanitizeOuting`) keeps whole ms ≥ 0, a month at most, the dungeon time never over the play time; missing or bad is no history, which gives the old 25 % share (`sim/habit.ts`).
- `dummyTries` (`DummyTry[]`, the training dummy's archived tries, newest first, issue #69, 2026-11-15) was added to v4 without a bump the same way: `sanitizeDummy` (`save/sanitize/dummy.ts`, first of the « added since the split » group, alphabetical) keeps the well-formed tries (a known role, a spec name, whole level and number ≥ 1, finite times and amounts ≥ 0), one per number, the newest first, `CONFIG.dummy.tries` at most; missing or bad is none. `createPlayer` copies them to `Player.dummyTries`, `toSave` back (`docs/sim/class-mechanics.md`).
- `talents` (`talent id → rank`, the hero's spent talent points, issue #1, 2026-11-13) was added to v4 without a bump the same way: `sanitizeTalents` (`save/sanitize/talents.ts`, in the « added since the split » group between `sanitizeHabit` and `sanitizeOuting`) keeps the keys that are positive whole ids with a whole rank 1..5, in key order; missing or bad is `{}`.
  `createPlayer` (`savedTalents`) drops the ids that are not the class's or not in the world and keeps `{}` when the set is not a legal spending for the level (`legal`: the budget, the 5 × tier gate, the prerequisites); `knownSpells` drops the lines of talents it doesn't hold. A world without trees keeps none.
  `toSave` writes a copy. The pending clicks of the window are UI state, never saved.
- `rareDown` keeps its shape and meaning (game ms left by monster id) since issue #307: the runtime field is `Player.rareBack`, the game time the rare is back, and `toSave` writes `rareLeftAll` (whole ms ≥ 1) from it; a load reads the ms as the back time, since a `Game` starts at 0.
- `rares`, `rareDown` and `collections` (the rares and their collections) were added to v4 without a bump the same way (2026-10-24, nothing is live): `sanitizeV4` keeps whole kills ≥ 1 and whole ms left > 0 (a week at most) by monster id, the zones once each, the world's own rares and zones when the content is given (`createPlayer` keeps the world's own again).
- `professions` (the gathering professions learned, `sim/professions.ts`: `{ mining?, herbalism?, skinning? }` of `{ skill, max }`), `outing.track[].node` and the loot pile's `src` `node` / `skin` were added to v4 without a bump the same way (2026-11-02, nothing is live): `sanitizeV4` (`professionsV4`) keeps the known ids (at most `CONFIG.professions.max`), a whole `skill` 1..300 and a `max` that is one of the ranks' caps (75, 150, 225, 300) and at least the skill (else the smallest cap that holds it);
  `createPlayer` checks them against the world's professions.
  A `node` step keeps its node's id (`node:<entry>@<zone>`, `outingSave`); `outingV4` drops the field from any other kind and gives no outing for a `node` step without it, and `trackOf` finds the `NodeDef` again in the zone (a node the zone lost makes a new outing).
  `lootV4` keeps `src` `chest`, `node` and `skin` (any other reads as `kill`).
  A gathering in progress (the cast) and a skin in progress are runtime: a reload starts the node step over, and loses the skin (its step is already counted); an older save has none of it.
- `keepFor` (2026-11-09, no bump): the factions whose turn-in materials the hero sets aside at the level cap (`docs/sim/endgame.md` « Turn-ins »); `sanitizeV4` keeps distinct non-empty strings, at most 16, `createPlayer` drops an id the world's factions don't hold.
  Empty by default, and in the `fingerprint` only when it isn't.
- The timed buffs (2026-11-09, phase 5 of the reputation plan, `docs/sim/buffs-and-enchanting.md` « The timed buffs »;
  no bump): `buffs` (`Array<{ spell, left }>`: the aura spell of each consumable used and the game ms it has left, ticked down by `Game.step`;
  `sanitizeV4` keeps at most 16 entries, a whole spell id ≥ 1 once each (the first), `left` whole ms from 1 to 4 h;
  `createPlayer` drops an entry whose aura is no buff of the world;
  `toSave` drops the spent) and `autoBuffs` (« Boire les élixirs en donjon »: a boolean, missing = on).
  Missing: no buffs.
  `tests/unit/save/` has the round trip.
- The healing potions (2026-11-02, the third supply, `docs/sim.md`) came without a bump too: `supplies`, `restock`, `supplyLevel` and `supplyPick` gain a `potion` key and `potionCd` is new (the potions' shared cooldown, game ms left, ticked down by `Game.step`, set when a fight drinks one).
  `sanitizeV4` reads a save from before as no potion carried (`kit`'s `absent`: a free stack is not a gift), the default restock (`CONFIG.supplies.restock.potion`, 3), the best tier of the level for the carried one and for the pick (0), and `potionCd` 0;
  counts are whole and capped at `supplies.max`, the tiers whole levels of the content's `potion` tiers (else 0), `potionCd` whole ms in 0..a day (garbage 0).
  `createPlayer` fills the key of a hand-made save (none carried, the default restock); `toSave` writes the cooldown rounded (0 under half a ms).
  The outing's `meal` has no potion: a potion is never eaten at a meal.
- `formBars` was added to v4 without a bump the same way (2026-11-05, nothing is live): the bars arranged in a form, `{ bear?, cat?, battle?, defensive?, berserker?, stealth? }` (`BAR_FORMS`), each read like `bar` (`formBarLines` in `sanitizeV4`, `savedFormBars` in `createPlayer`);
  any other key or a form with no list is dropped, and a missing form plays its default.
  A bar arranged in a form before this field stays in `bar`, which is now the bar out of the forms (and, for a rogue, what the fight plays after the opener).
- `posture` and `spellCds` were added to v4 without a bump the same way (2026-11-01, nothing is live): `posture` is the class's posture (`sim/posture.ts`; null = automatic, the spec's default among the lines learned; a line name = pinned; `'none'` = none, refused by a class that requires one), `spellCds` the cooldowns out of fights by spell id (`sim/uses.ts`: Evocation's eight minutes; game ms left, ticked down by `Game.step`, whole ms > 0, a day at most).
  `sanitizeV4` keeps a string of at most 60 characters (null otherwise) and whole ms by whole spell id; `createPlayer` keeps a posture only if it is a line of the class's posture (or `'none'` when the class does not require one) and the cooldowns of spells the world has; `toSave` writes them.
  What is in effect (`ZoneState.posture`) is saved in the outing, with a fallen demon (`docs/save/outing-and-quests.md`); a pending cast is not: the wanted posture is resolved again at load and its cast queued again.
  The bar loses its posture, road and utility-only lines on load (`savedBar`: `onBar`).
- `totems` was added to v4 without a bump the same way (2026-11-03): the shaman's picks per element (`sim/totems.ts`; `{ earth?, fire?, water?, air? }`: an element left out = automatic, the role's default among the lines learned; a line name = pinned; `'none'` = no totem of that element).
  `sanitizeV4` (`totemPicks`) keeps the four element keys with a string of 1 to 60 characters, anything else gives `{}`; `createPlayer` (`savedTotems`) keeps `'none'` or a line the class lists under that element, so another class's save reads `{}`.
  A pinned line not learned yet stays saved and reads as automatic until it is (as the posture).
- `poisons` was added to v4 without a bump the same way (2026-11-08): the rogue's picks per hand (`sim/poisons.ts`; `{ main?, off? }`: a hand left out = automatic, the role's default among the lines known; a line name of `hero.poisons.lines`: pinned; `'none'`: nothing on that hand).
  `sanitizeV4` (`poisonPicks`) keeps the two keys with a string of 1 to 60 characters, anything else is dropped (an older save has `{}`); `createPlayer` (`savedPoisons`) keeps only `'none'` or a poison line of the class, and a class without poisons has none.
  `toSave`/`joinSave` copy them with the hero.
  What is applied to the weapons is not saved: `ZoneState.poisons` is the picks' own at boot, free, as the posture is.
- The guild's crafters (2026-12, issue #2, no bump; sanitizer `save/sanitize/artisans.ts`): a member carries `crafts` (skill 1..300 per craft id, at most `CONFIG.professions.max`), `recipes` (`recipe:<n>`, once each, at most `artisans.recipesMax`) and `craftCds` (ms ≥ 1, capped at `artisans.orders.cdMaxMs`), each absent when empty (`memberCraftsV4`, spread into the member in `sanitize/guild.ts`); an old save's member has none and `initCrafts` gives the skill at hydration.
  A hero carries `craftOrders` (`CraftOrder`: at most `orders.max`, reagents `item:<n>` with a count 1..10,000, a valid `slot`, one `cast` / `ready` order per member; an order whose member is off the roster and still `cast` or `ready` becomes `back` with `why: 'gone'`, never dropped, so no reagent is lost), `orderWants` (unique recipe ids, at most `orders.wants`) and `orderSeq` (a whole number ≥ every `seq`), per hero in the roster as `craftQueue` is (`sanitizeArtisans`, first of the « added since the split » group).
