# Loot and gear

Part of the design docs (docs/design.md).

## Decided

- Loot is a real pause, as in WoW: after a won fight or a chest the group stays near the bodies for at most 3 s of game time (`CONFIG.loot.window.ms`), with the « Butin » window always displayed; a click or « Tout ramasser » ends it earlier, and at the end the player's pickup rule applies (Tout ramasser by default, Seulement l'utile, Je décide); the next walk is skipped by as much.
  Why: after a fight everything happened in the same instant and nothing stayed on screen; the owner wants "le moment de WoW".
  24 Oct 2026 (v28).
  In a dungeon the run waits for the window as it waits for rolls.
  « comme dans WoW : le sac apparaît X secondes, et la règle prend ou non ».
  The cost was measured and accepted: the simulated climb went from about 58.5 h to about 63 h.
  This choice beats "keep the pace" of 23 Oct.
- Quest rewards are Classic's real ones, read from the dump (`RewItemId`, `RewChoiceItemId`); a quest Classic does not reward with an item gives none.
  The hero picks automatically the biggest upgrade, else the most expensive to resell; the frames show all choices and mark the hero's.
  Among a quest's rewards only food and drink are kept of the consumables (a reward that is a potion, an elixir or a scroll is left out at import, with the special bags, recipes, trade goods and quest items: `LEFT_OUT` in `tools/import-cmangos/build.ts`); the monsters' loot tables keep the dump's potions (`Item.kind` `potion`: 165 distinct ones in the world, the healing and mana lines among them).
  24 Oct 2026 (v31).
- The game waits in front of the quest accept and turn-in frames, with a timer (held while the mouse moves on the frame), as it waits at the loot window; the frames are the client's.
  24 Oct 2026 (v31).
- Loot tables are drawn as CMaNGOS draws them, no more often: a boss draws its table once, a pack draws one table per monster (about 20 draws for a "x20" pack), and CMaNGOS's de-duplication (an equal-chance item already on the corpse is dropped half the time) applies.
  The two extras of the outing (the elite quest's extra roll and the rare's "prize" with the sure blue at 60) are removed.
  The group bonus stays, never a copy, and is drawn from all the dungeon's bosses instead of the last.
  27 Oct 2026 (v42).
  The owner answered three questions before the code.
  Why: loot looked duplicated; the game was drawing more often than CMaNGOS (the same item twice in about 51 % of boss kills).
  Watch: raids now give many more epics (Molten Core 20.5 to 30.3 a week, Naxxramas 15.7 to 36.8) and the druid's set time fell from about 82 h to 35 h (target 10-20 h).
- The dump's loot conditions are played as CMaNGOS plays them: a conditioned row is skipped before its roll (`LootTemplate::Process`, `LootGroup::Roll`) when the looter doesn't meet it, and an item's Unique count (`item_template.maxcount`) keeps a copy past it on the corpse.
  The importer folds what the world settles (a quest it doesn't keep is never taken, an item it doesn't have is never held) and leaves out what can never drop; the sim reads the rest: the side, a profession's skill, an item held (bag and worn: the sim has no bank), a quest rewarded, taken or neither, the zone.
  - The Argent Dawn Commission (the Scourgestones' condition) counts **worn** (#34, CONDITION_AD_COMMISSION_AURA; the first rule, #168, counted it held): the hero wears it in the weaker trinket slot where the world's loot tables ask for it and swaps back elsewhere, and it is never sold. The importer writes `wears`, and the committed world says it since the owner's re-import of 30 Nov 2026.
  - In a group the conditions are the hero's (the partners model no quests or professions; the side is the group's).
  - Unique is played on loot only, the hero's share, with one dim loot line.
  - Unique also refuses past the loot (#181, the owner « do A »): a quest whose reward is a held Unique item (a fixed one, or every choice) can't be turned in and waits like one with no room, a vendor (the goods merchant and the emissary: food, mantles) refuses the purchase and clamps the lots to the count, a craft refuses to start.
  - A condition the sim can't hold (a player aura, an instance script: 11 rows) never drops, as for a Classic player without it.
  16 Nov 2026 (issue #168, to build).
  « OK with all recommendations ».
- The import honours Classic's quest locks: a quest needing a reputation of a faction no zone holds leaves the world; one needing the zone faction's reputation waits at the end of the list; one quest per exclusive group; repeatable gear exchanges leave.
  27 Oct 2026 (v44).
  Cause: the same epic ring was received several times and sold for 0.
  The tooltip no longer shows « Prix de vente » for an item without price, as the client.
- Looting as a group follows Classic's default for a group of strangers (green threshold): money split equally, the rest of each corpse to a member in turn (drawn at random per corpse), green or better rolled Need (those who can use it) else Greed; the ninja always Needs.
  30 Oct 2026 (v48).
  The owner: this is one of the drawbacks of grouping, « yes you go quicker, without death yet you loot less and have less xp ».
- Item qualities weigh green 1 / blue 1.6 / purple 2.4; a full mannequin of the level is x1.33 / x1.52 / x1.78 on fights and hits (at that date, while fights still ran on the gear score).
  23 Oct 2026 (v17).
- The equipped gear "holds N steps" shown on the hearthstone and the outing bar; « Équipement conseillé » per zone on the world map and per dungeon in the finder.
  23 Oct 2026.
- The importer keeps the dump's item sets (19 sets); the class's dungeon set is shown in the Character window with where each piece drops; a real wishlist (10 items) drives the finder's star, "Préférer ma liste de souhaits" and a Need without patience cost for a wished piece.
  23 Oct 2026 (v22).
- Armor and weapon proficiency follows Classic: a class wears its own armor and all lighter ones (cloth < leather < mail < plate); hunters and shamans wear mail and warriors and paladins plate from level 40; the dump's class lock (`AllowableClass`) applies; a held-in-off-hand item fits everyone; dual wield only where Classic allows it.
  27 Oct 2026 (v40).
  « Be carefull of what each class can use / wear […] It needs to be coherent to what the classes can do in WoW ».
- A shaman wields two-handed axes and maces only with the Enhancement talent « Two-Handed Axes and Maces », as in Classic: the shaman leaves those two kinds in the importer's weapon table and the wear rule reads the talents, for the hero and every partner's build; loot rolls, the partners' generated gear and the Need rule follow.
  14 Nov 2026 (issue #132, built 15 Nov 2026). Over leaving every shaman the two-handers and the talent without effect.
  The Enhancement build takes the talent (a point of Toughness moves to it), so the computer-run Enhancement shamans keep their two-handers and the others lose them; a talent reset puts a two-hander no longer allowed back in the bag (15 Nov 2026, the plan).
- Every item is worth what it is worth for the class and the role: stat weights per specialization plus a cost for lighter armor on a tank; this decides power, upgrades, and the Needs of the hero, strangers and members.
  27 Oct 2026 (v40).
  « it would make sense to a Heal paladin to need a cloth if it has better stats ».
- The dungeon set block of the Character window appears at level 60 (earlier as soon as a piece is obtained or wished), not from level 1.
  27 Oct 2026.
  « what's the point ? ».
- The Character sheet's « Score » line is coloured against the recommended gear at the hero's level, and the zone list has an « Éq. » column; one colour rule for every score shown against a recommendation (finder, guild, raid, sheet, map); red only appears after level 20 on the sheet and the map, while the finder keeps red from the start because strangers do refuse there.
  27 Oct 2026.
  The zone list stays six tight columns (« Niv. · Éq. · Qu. · Rép. »).
- Dungeon sets are shown by specialization (see guild-and-people).
  3 Nov 2026.
- The hero must not arrive nearly naked at the first dungeons: a fuller start (the shirt in the chest slot rather than a real shirt slot), a strong slowdown of levels 1-20, gear shares that stop at 30, coins following the XP share to 25, and a recommended gear lowered at low level (only for the finder, the strangers' refusals and the sheets; the world map keeps the full green because auto-travel reads it: lowered, it moved the climb from 21 to 50).
  5 Nov 2026 (v95).
  « it's missing body armor, and other […] the levels are too quickly obtained »; « Yes, closer to Classic » on the early gold.
  A druid tauren's bare feet come from the client's table (staff, robe, pants, food, hearthstone); no boots are invented.
  (The shirt gets its real slot on 13 Nov 2026, issue #72, see below; the world map keeps the full green.)
- The upgrade rule scores items by Classic's item level, and the score of the other slots gets stricter, so that computer-run characters stop rolling need on items that do not suit them.
  Classic shows no score of its own, the addons use the item level: two pieces for a slot are compared by their item level times the spec's fit (a two-hander counting for both hands); the gear score of the fights is unchanged.
  A computer-run character Needs only an upgrade for what they wear.
  10 Nov 2026 (issue #8, built).
  « We should use the same iLevel score that is used in wow classic. Also we should tighten HOW the score is computed for other equipment ».
- Choosing between two items follows the upgrade addons (Pawn): an item is worth the sum of its stats times its spec's weights, its equip effects included (spell damage, healing, mp5, attack power, hit, crit, spell hit and crit, defense, dodge, block, a weapon's damage a second), hit counted only up to its cap; the same rule for the hero's upgrades, a stranger's and a guild member's gear and enemy players'.
  The weights are the game's own, the way Classic's players make theirs (Pawn ships no Classic Era scale and its docs prefer a simulator's, Ask Mr. Robot has none for Classic): each class and role fights the same target with and without a little more of one stat, the gain is the weight (the main stat 1), by level bracket, measured by a tool and committed with the genre's other tables.
  Reverses the item level × spec fit comparison of 10 Nov 2026 (issue #8) for choosing between items; the gear score the fights and the finder read is unchanged.
  Why: equip effects counted for nothing, so a raid's mages fought with 68 spell power (Classic's pre-raid mages about 250) in a priest's crown and a melee trinket, and the raid dealt about 4,000 a second for 40.
  24 Nov 2026 (the raid walls, second round, in session).
- The par test compares the hero and the stranger in the same rule: the hero is dressed by value in real items (`valueDollOf`) and the 20 % bound is restored (#40, option 1).
  The balance blocks (`climb`, `class`, `meals`, `rep`, `bosses`, `dungeonLevel`) keep the procedural green doll for now, so the refs stay comparable; moving them would mean pinning a new ref.
  Rejected: lowering the strangers' gear share (it undoes the Pawn rule for them alone) and keeping the widened bound (it hides regressions).
  « Value them, maybe look on the internet how this is computed and use the same idea behind it, there is some addon that exist that tell you if a piece of gear is better than another, so maybe look for one that does this and use the same computation ».
- A real shirt slot, and the tabard with it, as in Classic: cosmetic slots with no stats, filled by the starting outfit's shirt (no longer moved into the chest slot) and by the shirts and tabards from loot, quests and the guild; the character sheet's two greyed wells become real slots; the hero's baked sprite does not change.
  The world map's full green stays the recommended gear the world map and auto-travel read, revisited only if auto-travel is seen sending heroes too early or too late.
  13 Nov 2026 (issue #72, built 15 Nov 2026).
  Built: a shirt or a tabard is never an upgrade and never Needed (Greed only), it fills an empty slot and never replaces a worn one; the reputation tabard worn (`p.tabard`, a faction and not an item, so none is invented) shows in the tabard well, and the world holds no tabard item yet (the Argent Dawn's and the battlegrounds' are not kept, the vendors' are not imported).
  Reverses « the shirt in the chest slot rather than a real shirt slot » (5 Nov 2026) and the greyed wells of the character sheet (22 Oct 2026, `ui-and-windows.md`).
- Dual Wield is learned at Classic's level: 20 for the hunter and the warrior, 10 for the rogue.
  22 Dec 2026 (issue #569).
  « Hunter is ambidextrous too early, it should be level 20 » (the owner, for the hunter); the rogue's 10 is Classic's spell 674 at the rogue trainer (Game Designer, autopilot, #569).
  An off-hand blade saved below the level ends in the bag, or `fitBag` sells it with its chat line: never removed with no trace.

## Rejected

- A silent loot pile accumulating while the road continues.
  Why: the owner wants the bag to appear a few seconds and the rule to take it or not. 24 Oct 2026.
- Procedural quest rewards for the original pack ("un vert, parfois un bleu"): « il n'y a que WoW ».
  24 Oct 2026.
- Choosing the quest reward by hand in a timed window.
  Why: the hero takes the biggest upgrade, else the dearest. 24 Oct 2026.
- Keeping reward potions, bandages and scrolls as junk to resell.
  24 Oct 2026.
- Purely visual quest frames that do not stop the game.
  Why: the owner wants the game to wait at the giver and at the hand-in. 24 Oct 2026.
