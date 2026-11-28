# Economy

Part of the design docs (docs/design.md).

## Decided

- Food and drink are a gold sink: provisions are bought from the innkeeper (about 30 % of the zone gold at first), consumed on every pause, restocked each night up to the quantities the player chose.
  Why: free, unlimited eating was "trop facile".
  22 Oct 2026 (v13).
- The inn shop opens when the group enters after the night animation, closes by itself after a timer without action (8 s of game time, any action restarts it, Escape closes), and a session setting turns the automatic opening off (restock stays).
  22 Oct 2026 (v13).
- Without provisions the group goes home by hearthstone instead of taking the slow pause (4 %/s): the box « Rentrer s'il n'y a plus rien » is checked by default (`hearthWhenOut`), and the quantity bought then sets how far the outing goes.
  22 Oct 2026 (v13).
  Claude's choice at v13, never reversed.
- Spells cost no resource in the zone, "par simplicité"; only the healing classes spend mana.
  22 Oct 2026 (reversed on 31 Oct 2026 by the real combat, v56: the resources weigh for real).
- The hearthstone and the provisions sit in the first bag slots (the bag loses those slots); a click opens the item's box to set the route and the purchases, a right click uses the stone.
  22 Oct 2026.
  « la pierre de foyer DANS le sac, en première case avec le pain ».
- Items are sold only at the inn: loot takes room in the bag, in stacks; the innkeeper buys back the useless every night before the restock; « Vendre » by hand only at his window; a full bag throws away the cheapest useless item for one worth more, otherwise the loot stays on the ground; a box « Rentrer quand le sac est plein » is unchecked by default.
  Why: with nothing to spend on the road, keeping the gold until the inn changes nothing, but a filling bag makes a third limit to an outing, after provisions and danger.
  23 Oct 2026 (v15).
  One single "useless" rule decides what is bought, thrown, and when the bag-full return triggers (never for a bag of kept items).
- Grey dungeon loot goes to the bag too and no longer counts in the report's gold.
  23 Oct 2026.
- Death costs money: the inn becomes a town with a forge; gear has durability (-1.5 % per fight, -10 % on death or wipe, not on trinkets, cloak and off-hand as in WoW); a broken item no longer counts; the forge repairs (automatically each night by default).
  23 Oct 2026 (v18).
  An item under 40 % brings the group back to town as soon as gold and sellable loot pay the bill.
  (See also 2 Nov 2026: armor wore faster than in Classic and was rebalanced.)
- The guild costs money: charter at 10 silver (as in Classic) with 5 signatures, then roster tiers 20 / 30 / 40 for 1 / 20 / 200 gold and bought group places that let guild members come to dungeons in place of strangers; prices follow the reputation rank.
  23 Oct 2026 (v21).
- Food comes in tiers that give their real points over their real seconds (at WoW's speed x3, `mealK`, because the game's pauses are shorter than Classic's 18-30 s), natural rest of 4 %/s always applies, and at most a second unit is eaten when the first does not bring the hero back over 80 %.
  The innkeeper sells every tier (tiers above the hero's level greyed); one stack per kind is carried, a newly bought tier makes the innkeeper take the old one back at a fifth of its price; the default is « Toujours la meilleure », so the absent player is never stuck on stale bread.
  24 Oct 2026 (v26).
  Click buys one, right click buys five.
  (`mealK` set to 1, Classic's eating time, on 13 Nov 2026 by issue #66, see below.)
- A poor hero keeps his tier: the restock only changes tier if gold (buy-back included) pays the whole restock of the new one.
  24 Oct 2026.
- The town window has five "doors" showing the service's state (« Nourriture 5/5 », « 2 objets usés · 12 pc », « Charte : 3/5 amis »), a night receipt, and a street with five storefronts and five characters; a click on a door is a journaled action (`shopTouch`) that restarts the countdown, which tells its seconds; « Repartir » is the main button.
  24 Oct 2026 (v29).
- Classes that conjure their food and water do not pay for meals: the mage conjures after fights and eats it free (the conjuring target is the restock count), the warlock with Life Tap no longer carries a drink.
  1 Nov 2026 (v57).
- Healing potions are a third provision built like bread (a carried tier, the night restock, 3 by default, « Acheter » at the innkeeper, a bag slot), drunk automatically under 20 % life when the hero is losing (at the fight's pace he would fall before the monsters), once every 2 min; bought at night after the smith and above a reserve (repairs and a meal restock).
  2 Nov 2026 (v65).
  « Make so that Healing potions are used when you're nearly dying ».
  (Potions move from the innkeeper to the Town merchant on 13 Nov 2026 by issues #27 and #66, see below.)
  Why not the simple rule: drunk under 30 % at every passage and bought with all the gold left, potions ruined the 50s (25 to 80 Major Healing Potions per level) and the simulated climb went from 52 to 80 h; "losing" under 20 %: 49 h.
- Bags: four bag slots; 36 bags in the world plus 5 quest rewards; the 4 bags of the general-supplies merchant (6 to 12 slots, 5 silver to 10 gold) are sold in a « Fournitures » tab of the town window with his own person in the street; each bag is shown as the client's container frame; a bigger bag is worn at once with "equip upgrades", a bag is never removed so room never shrinks, only ordinary bags are worn (no soul bag, no quiver), and the merchant buys back the replaced bag on the spot.
  2 Nov 2026 (v67).
  « Add Bags support, so you could go further loot more without having to come back ».
- Buying a bag is by hand only: the town window opens once on the tab when a bigger bag becomes affordable.
  2 Nov 2026.
  (Reversed on 13 Nov 2026 by issues #27 and #67: an automatic night purchase by a player rule, like food, see below.)
- Durability follows Classic's code (CMaNGOS `Unit::HandleDamageDealt`, `Unit::Kill`, `Player::DurabilityRepair`): each damaging non-killing hit, dealt or received by the hero, has 0.5 % chance that one of the 19 slots loses 1 point; each death takes 10 % of every worn item's points; each item has its real maximum; the smith charges Classic's price (the client's `DurabilityCosts` and `DurabilityQuality`, about 40-60 % of the previous price) and « Réparer tout » runs in Classic's order with no partial repair.
  2 Nov 2026 (v68).
  « so it realy is 100% accurate ».
  Why: wear was 1.5 % per item per fight, about 100 times Classic's; a 60 returning to a low zone went bankrupt.
  Measured: repairs fall to about 1 % of the gold per level band (52 % in 51-60 before); the 50s' margin (food + repairs 35 % in 51-60 against 86 %) is now wide and the phase-C target of 30-35 % is no longer held.
- A town goal enters at once by the hearthstone and the town opens on the right tab on arrival; a list of at most four lines made of the audit's list plus v110's (harmonization, discounts at the emissary): « Recrues : 2 à l'essai » rather than « Évaluation ».
  9 Nov 2026 (v111, R1).
  Rejected: opening at the next night (nothing is interrupted but the purchase waits) and text without a button for those goals.
- A wooden dummy in the town street to test damage and DPS, with the damage meter of dungeons: a target at the hero's level or boss level (+3, elite) (the dump's Combat Dummy is level 1; only its name, display and type come from the dump, its armor is the median of the world's creatures at the same level); a « Mannequin » tab in the town window; « Réinitialiser » shelves a trial (5 kept); a setting change mid-fight opens a new trial; hitting the dummy does not wear gear and trials are not saved.
  10 Nov 2026 (v117).
  « add Wooden dummy zone on town to test your damage / dps, use proper model for it ».
  (On 13 Nov 2026, issue #69: the weapon wears on the dummy and the trials are saved, see below.)
- The « food + repairs ≈ 90 % of the gold at 51-60 » constraint is dropped: the economy follows Classic's numbers and is read rather than tuned to a margin.
  The thinnest band (11-30) is watched once the climb pays the trainer (#95).
  10 Nov 2026 (issue #3, built).
  « This rule is not active anymore since we are now trying to be as close to classic as possible with the balancing overall (money, damage, ect...) ».
- The Town's shop keeps its 8 s: time in Town is part of the game, and an absent player is not accommodated more than an active one.
  11 Nov 2026 (issue #28, closed).
  « being absent shouldn't be more accomodated than a "active" one ».
- The simulation pays the class trainer for every spell rank, the balance report's climb included.
  Why: the climb learned its spells for free, so it could not see the trainer's weight at 11-30.
  12 Nov 2026 (issue #95, built).
  « Since buying new spell is an important part of WoW Classic's budget, it needs to be accounted for in the Simulation ».
- IdleCoin (working name) is the game's own twist, a meta layer outside Classic's rules: bought with gold at the auction house (#10), a gold sink for players who farm, it buys addons first (known addons as « meta » things that improve the player's next run), other things later.
  Member training stays in gold until said otherwise; which addons and what each does are settled in #38 (parked on 14 Nov 2026, until IdleCoin is planned after the auction house).
  13 Nov 2026 (issue #18, merged into #38 on 14 Nov, to build).
  « That would be the twist of the game, and the way we integrate known addons into the mix, as "meta" things that can impact the game and improve its replayability ».
- More gold sinks: Classic's vendor potions (minor and lesser healing and mana; the better ones stay Alchemy's) and Classic's vendor bags, at the dump's vendor prices, both bought by a player rule like food.
  A/B the climb per seed before shipping (supplies and repairs already take 57-70 % of the 50s' gold); at 60 the auction house (#10) and IdleCoin (#18) are the big sinks.
  13 Nov 2026 (issue #27, to build).
  The plan's rules, 16 Nov 2026 (issue #27, to build), the owner: « OK with all recommendations »:
  the merchant sells only what Classic's vendors sell without limit in the dump (the bags' and reagents' rule): the Lesser Healing Potion (level 3) and the Lesser Mana Potion (level 14); no vendor sells a Minor Healing Potion and the Minor Mana Potion is sold three at a time by two vendors, so neither is sold; potions looted or crafted, of every tier, still join the stack.
  A better potion looted or crafted is kept and drunk first: the night never sells it back for Lesser ones, it tops up the bought tier once they are drunk.
  The mana potion is a new supply for every hero with a mana pool, drunk in a fight under 20 % mana when, at the fight's pace so far, the hero would run dry before the foes fall; it shares Classic's 2 min potion cooldown with the healing potion, which goes first; the hero only; restock 3 by default; a right click on its bag cell drinks one.
  The existing Fournitures merchant sells them (no Alchemy shop).
  « Acheter chaque nuit un plus grand sac »: after the trainer, only above the potions' reserve (the whole gear's repairs and a full meal restock), the biggest affordable bag that adds cells; the tab opening once on an affordable bigger bag stays only while the rule is off.
  The rule is off by default, 16 Nov 2026 (issue #27, to build), the owner: « Auto bag off by default ». Why: on by default, the climb's seeds spent their teens' cushion on bags and the nights the Forge left gear unpaid went from 0.9 to 18.9 a seed (94 at worst); off, 4.8 (13 at worst).
- Provisions and potions: `mealK` is 1, Classic's eating time (measure the climb: the hero rests longer); potions move to the Town merchant (#27), the innkeeper selling food and drink only, as in Classic; the default restock (food 5, drink 5, potions 3) stays the player's rule.
  A lone hero at 50 with 0 gold is a softlock, a bug: they fall back to a zone a few levels lower, sell the junk, and come back once the repairs are paid; no climb seed may stay stuck.
  13 Nov 2026 (issue #66, to build).
  The broke hero's way out, 16 Nov 2026 (issue #66, to build), the owner: « OK with all recommendations »: when worn gear is broken and the gold and the junk fall short of the Forge's bill, the hero goes, under « Voyager automatiquement », to the zone picked for their level minus 5, and the rule that moves a hero out of a zone below their level waits while they are poor; once the Forge has paid, the usual automatic travel takes them back; with automatic travel off, one chat line advises the move. « Poor » is read from the hero's state, no save field.
  A hero short of gold pays the Forge before the food restock at night (the order of 22 Oct 2026 otherwise stays: provisions first): measured on the climb, some seeds left their gear unpaid for dozens of nights at levels 12-22 while the food took every copper; measured before it ships.
  16 Nov 2026 (issue #187, built), the owner: « Forge before food when poor ».
  The plan's rules, 17 Nov 2026 (issue #187, built), the owner: « OK with all recommendations »: « short of gold » is the gold left after the junk sale below the Forge's bill plus tonight's food and drink bill (the missing units up to the restock, at the tier bought), read from the state, not the broke hero's `poor` (it needs a broken piece, which the trace showed almost never happens); only with « Réparer automatiquement » on; the same rule on a night cut short by a dungeon call. With gold for both, the order changes nothing paid.
- Bags and the merchant: the merchant is a client NPC from the Town's baked people sheets; bag frames stack from the bottom right and the Town window sits on the left, with no overlap at either screen width; an automatic night purchase of bags by the player rule of #27; real bag cells (new loot fills the first hole, an item stays where it was dragged, no self-repacking); armor changes wait for the fight's end, weapon swaps stay allowed.
  13 Nov 2026 (issue #67, to build).
  The plan's rules, 16 Nov 2026 (issue #67, to build), the owner: « OK with all recommendations »: a piece of armor changed by hand in a fight is refused with a red line (« Impossible de changer d'armure en combat. »), an upgrade won in a fight is worn when the fight ends; weapons (main hand, off hand with shields, ranged) and bags may change in a fight, rings and trinkets count as armor; the Town window sits 8 px from the screen's left and 24 px from the top at every width (Classic's merchant frame's place), the Town scene anchored to its right edge, the bag frames shrinking before they would cross it.
  Already built before: the merchant's look (the baked `merchant` people) and the real bag cells (11 Nov 2026).
  The Town window moves just right of the player frame and the party frames, which it covered at the screen's left edge (the frame's 8 px left, its width at ×3, an 8 px gap: 256 px, top 24); the bags keep clear of it at 1152 and 1512.
  16 Nov 2026 (issue #183, to build), the owner: « Right of the player frame ».
  Reverses the bag bought by hand only (2 Nov 2026) and « changing gear is allowed at any time, even in combat » (11 Nov 2026, `ui-and-windows.md`).
- A rare collection keeps paying its purse from the genre's `questMoney` table (`CONFIG.rare.collection.gold` quests' money of the zone's top level), though no quest reads that table since issue #43: collections are the game's own endgame pillar, not a Classic system.
  16 Nov 2026 (issue #184, closed), the owner: « Keep it ».
- The training dummy: the weapon wears per strike as against a monster (armor does not, the dummy never hits); the warrior's rage stays as it is (on a dummy it comes only from damage dealt, an honest reading); the last `CONFIG.dummy.tries` (5) trials are saved with the hero (a v4 field and its sanitizer).
  13 Nov 2026 (issue #69, to build).
  Reverses v117's « hitting the dummy does not wear gear and trials are not saved » (same rules for everything).
  How it wears, 15 Nov 2026: exactly as against a monster, so a blow landed rolls the 0.5 % of CMaNGOS's HIT DONE on any of the 19 slots (armor included, as in every fight; nothing wears from blows taken, the dummy never swings), not the weapon slots alone, which no fight of the game does.
  The owner: « OK with the recommendations ».

## Rejected

- Dedicated food/drink "tiers" invented from memory for the original pack.
  Why: the dump gives the real tiers (levels 1, 5, 15, 25, 35, 45), the importer reads the foods the most innkeepers sell. 22 Oct 2026.
- A silent loot pile accumulating outside the bag while the road goes on, to pick up later.
  Why: the owner wants WoW's moment (see `loot-and-gear.md`). 24 Oct 2026.
- Pausing the town countdown while the mouse hovers the window.
  Why: the game goes on, every action restarts the countdown. 24 Oct 2026.
  (Reversed on 27 Oct 2026: every timed modal holds while the mouse is on it, see `ui-and-windows.md`.)
- A Town window that can be consulted outside the night (a read-only catalogue of the services).
  Set aside on 24 Oct 2026 when the Town was redesigned (v29), left as a possible follow-up and never built: the window opens at night, on a trip's arrival, or when a goal calls (v111).
- An automatic purchase of a bigger bag at night, like « Apprendre automatiquement ».
  Why: the owner wants the purchase by hand only, the town window opening once on the Fournitures tab when a bigger bag becomes affordable. 2 Nov 2026.
  (Reversed on 13 Nov 2026 by issues #27 and #67: bags are bought by a player rule, like food.)
- The innkeeper selling bags, and a bigger backpack window instead of one client container frame per bag.
  Why: in Classic the general-supplies merchant sells bags, with his own person in the street and a « Fournitures » tab; the client's containers are shown one frame each. 2 Nov 2026.
- Keeping the repair price at sale price x wear x 0.5.
  Why: the owner asked for Classic's price from the client's tables (about 40-60 % of the previous one) and Classic's wear, « so it realy is 100% accurate ». 2 Nov 2026.
