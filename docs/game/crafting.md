# Crafting, buffs and enchanting

Part of the features' docs (docs/game.md).

- **Real crafting** (2026-11-09, phases 3 and 4 of the reputation plan; the owner: « real crafting professions, not a shop »): the Town's profession trainer teaches **Blacksmithing (Forge), Leatherworking (Travail du cuir) and Tailoring (Couture)** at the gatherers' four ranks (75 / 150 / 225 / 300, the world's prices and levels), and **Smelting (Fonderie)** comes with Mining (it takes no slot: its skill is the hero's Mining skill, and every smelt raises it).
  **Alchemy (Alchimie)** (phase 5) and **Enchanting (Enchantement)** (phase 6) are taught too: see below: `CONFIG.crafting.enabled` lists the crafts that are (one line each to turn them on), and no recipe of the others is usable or shown.
  Classic's **two main professions** count the gatherers and the crafts together (Mining + Blacksmithing is the classic pair); forgetting one is free and loses its skill, its recipes and its queue.
  A recipe is learned by where it comes from: the craft's own **start** recipes with the craft;
  the **trainer's rows** at the Métiers tab (price, level and skill of the dump);
  a **master**, free once the skill is there (a stand-in: Classic hides Smelt Dark Iron behind Gloom'rel's gossip and quest 4083, which the zones don't hold, so the Town's trainer teaches it at Mining 230);
  a **recipe item** in the bags (Plans, Pattern, Formula: found, bought from the emissary or the goods vendor), learned by an « Apprendre » button on the item, once, the item consumed.
  A **specialization** (Weaponsmith, Armorsmith, then Master Swordsmith / Hammersmith / Axesmith after Weaponsmith; Dragonscale, Elemental or Tribal Leatherworking) is one choice a craft at the Métiers tab, asking 200 skill and level 40 (blacksmiths), 225 and 40 (leatherworkers), 250 for the Master ones (numbers in `CONFIG.crafting.specs`: the dump has no gate for the spells that teach them, Classic scripts them as quests), free;
  the recipes that ask one are learned only with it (a Master's include the Weaponsmith's).
  **Crafting is a saved queue** of recipes and copies, added from anywhere (the trade window, T) and **played at the Town**: the night's Town window opens by itself on the Métiers tab when the queue has a cast that can begin, and **stays open while a cast runs** (the loot window's rule: a real pause, even at an idle game's pace; the 8 s countdown starts again once the queue is done, and Escape or « Repartir » closes it, dropping the cast with nothing spent).
  A cast takes the recipe's real cast time on game time (a Copper Bracers 5 s, a Mooncloth or an epic 45-60 s), needs the reagents and the recipe's tools carried (checked at each cast, never reserved: a short one leaves the queue with a chat line), spends them when it ends and gives the product to the bag (the loot history says « Fabrication », a better piece is worn by « Équiper automatiquement »);
  a full bag casts nothing and says so, and so does a Unique product the hero already holds (« You can't carry any more of those items », #181).
  The skill rises by the recipe's colour as in Classic (orange 100 %, yellow 75 %, green 25 %, gray never).
  The **stations** the recipes name (Forge, Anvil, Black Forge, Moonwell…) are not asked: the Town's forge and anvil stand in for all of them.
  A recipe with a cooldown (Mooncloth, 4 days) ticks it on game time and is queued once at a time.
  **Away, nothing crafts**: the queue waits and the offline catch-up closes the window as it opens.
  To reach the Town on demand the hero uses the **hearthstone** (the bag's first slot: a click opens its box with « Utiliser », a right click uses it), which brings the group back to the inn once the fight in hand is over (there is no other button; the outing's last step brings it home too);
  « Ouvrir la boutique chaque nuit » (the Aventure window's « La nuit en ville », and the innkeeper's tab) opens the Town's window every night, and a queue with a cast to play opens it by itself.
  **A crafter keeps what the nightly sale would sell**: the reagents and tools of the recipes known that are not gray (as many stacks as the hungriest recipe needs for one cast, two at most, so 13 cells aren't swallowed: a low-level blacksmith with Mining keeps 3-5 stacks), and the recipe items of the craft not yet learned (three at most, for a recipe within 75 points of the skill);
  a hero with no craft sells everything as before.
  **The Town's tabs**: Métiers shows the crafts, their ranks, the specializations, the trainer's recipes within 50 skill points (colored as in the trade window) and the queue;
  Fournitures also sells a crafter the reagents and tools their crafts ask (thread, dyes, fluxes, vials, the hammer: lots at the dump's price, « ×5 ») and the recipes the vendor sells;
  the faction's **emissary sells recipes** (the Recettes section, first on its tab: every recipe item that asks the faction at a rank, at that rank and its price at the hero's reputation rate: Thorium Brotherhood's fire-resistant plans and patterns, the Argent Dawn's and Cenarion Circle's sets), once each (a recipe known or carried is not sold again), those of a craft the hero doesn't practice greyed with « Il te faut Forge » so a player can see what a rank unlocks, and a new rank that opens a recipe the hero can use and pay is news (the window opens on the tab, once a session for each set).
  Blessed Sunfruit, its Juice, Manna Biscuit and the Mantles of the Dawn are not sold yet (phases 5 and 6).
  Measured (2026-11-09, one craft alone, every trainer recipe, the cheapest per point, the materials supplied): **1 → 300 takes about 106-122 game minutes** in Blacksmithing (360-380 casts) and Tailoring, 92 minutes to 295 in Leatherworking (no trainer recipe above), Smelting alone 12 minutes to 140 (the next smelt, Gold, asks 155 and the cap is 150);
  Blacksmithing alone eats about 1,400 Mithril Bars, 710 Copper Bars, 630 Steel and Truesilver Bars each, 540 Bronze Bars;
  Leatherworking 1,800 Thick Leather and 930 Worn Dragonscale;
  Tailoring 260 Mageweave and Silk bolts each.
- **Alchemy and the timed buffs** (2026-11-09, phase 5 of the reputation plan; `docs/sim/buffs-and-enchanting.md` « The timed buffs »): the fourth craft the Town's trainer teaches, through the same trade window (tab « Alchimie », the products under « Potions »): 87 recipes of the dump, the vendor's vials and herbs, the Philosopher's Stone for the transmutes.
  The potions and elixirs are real.
  An **elixir, a flask, Blessed Sunfruit or its Juice lays its aura** (the dump's own: its name, its icon, its stat and its duration: Elixir of Giants +25 Strength for 1 h, a flask 2 h, the Sunfruit +10 Strength for 10 min) on the hero for game time, in every fight (the road, PvP, dungeons, raids) with the time it has left;
  the buff frame shows them with their timers, out of a fight too.
  **Use**: by hand, a right click on the item in the bag (anywhere out of a fight;
  a food also gives its points back at the camp's rest), or by itself as a dungeon or a raid starts, when the character sheet's « Consommables » box has « Boire les élixirs en donjon » ticked (the default): the hero drinks what they carry that **suits their class and role** (a mage does not drink Elixir of Giants;
  the resistances and absorbs only in a raid;
  never the fight tricks of seconds), the aura not already up, and keeps those from the nightly sale and the loot rule.
  **Stacking is CMaNGOS's**: the same aura refreshes; one flask at a time; Sunfruit and Juice are one « Well Fed »; the elixirs stack with anything of another spell.
  **The Healing potions** an Alchemist brews join the potion pocket like a looted one (the engine drinks them nearly dying);
  Mana, Rage and Rejuvenation potions have no system yet, and ten elixirs and potions of the dump (the Detect, Invisibility and Water Breathing ones, Demonslaying, Catseye, Dream Vision, the Ogre Suit) have an effect the game does not play: they stay in the bag and cannot be used.
  Transmute: Arcanite is the dump's 48 h on game time, so Blackfury's 16 Arcanite Bars take 720 h of game time (the first cast is free): left as the dump has it, to judge.
- **Argent Dawn's food** (2026-11-09): the faction's emissary sells, under « Biens », **Enriched Manna Biscuit** (from Amical), **Blessed Sunfruit** (+10 Strength) and its **Juice** (+10 Spirit, from Révéré) by the lot of five at the dump's price (60 pa a lot, at the hero's reputation rate), eaten at the camp's rest for their points (2 148 life and 4 410 mana the Biscuit, 1 933 life the Sunfruit, 4 410 mana the Juice) and, for the last two, a 10-minute buff.
  The Mantles are Enchanting's phase (below): they enchant the shoulders of any class.
- **Enchanting** (2026-11-09, phase 6 of the reputation plan; `docs/sim/buffs-and-enchanting.md` « Enchanting »): the fifth craft the Town's trainer teaches (« Enchantement », the same trade window, key T).
  An **enchantment is the hero's own and sits on a worn piece**: a green line in the tooltip (the character sheet, the inspect window, an item's card), real numbers in the fights (stats, armor, resistances, dodge, spell power, mana per 5 s, weapon damage added to both ends of the range).
  It is kept apart from the item's own numbers, so it does not change the item's score or what the spec wants;
  it is lost with a **broken** piece (nothing from it until the Forge repairs it), and **auto-equip can swap an enchanted piece for a better one, as in Classic**: the old one goes to the bag with its enchantment and the innkeeper buys it back that night.
  Only a **plain** enchantment is ever applied: 73 of the world's 107 (the other 34 are procs and equip spells the stat sheet does not play: Crusader, Fiery Weapon, the Health and Mana ones…), and **the 35 recipes of those are not in the game at all** (not learnable, listed or sold; the ones that drop or are sold stay ordinary items the innkeeper buys).
  **The recipe pane**: the enchantment's effect, **« Cible »** (a choice among the worn pieces that can take it: a Bracer one on the bracers, a Boots one on the boots, an « Enchant 2H Weapon » on a two-hander; empty, it says why: « Tu ne portes pas d'arme de mêlée »), the enchantment already there, the reagents and the Runed Rod, the colour and its chance of a skill point;
  the button reads **« Enchanter »** or, over an enchantment, **« Remplacer <the old one> »** (that click is the player's word; nothing is replaced otherwise).
  It queues like a craft and is cast at the Town; each cast checks again, at its end, that the reagents and the rod are there and that the piece is still worn and of the right slot and class.
  **Disenchanting** is the Enchanting tab's other view (« Désenchanter… », first row of its list): the bag items with a disenchant table (green and better weapons and armor), what the skill asks (nothing, for any item of this world: the dump and the client's table both say 0), a red warning on anything **better than what is worn** or **part of a set**, and a real button on each row (« Désenchanter quand même » under a warning).
  It is a real 3-second cast at the Town, the world's own table rolled for the materials, which go to the bags (the loot history says « Désenchantement »);
  the item is destroyed;
  it raises the Enchanting skill like a recipe (orange to 20, yellow to 40, green to 60, nothing after: the client's Disenchant spell).
  It is never automatic, and an item waiting in the queue is kept from the nightly sale.
  **Argent Dawn's mantles** (the five +5 single-resistance ones from Révéré, the Chromatic from Exalté, under « Biens » at the emissary, 10 and 40 po at the dump's price): usable by every class with no profession, « Utiliser » in the bag or on the item's card enchants the **shoulders worn** with their real enchantment (+5 to one resistance, or to all six);
  it needs a shoulder piece, and over an enchantment the button names the old one (« Remplacer … »).
  Sapphiron's shoulder items (23545, 23547, 23548, 23549) are plain junk in this world (no enchantment, no spell): they stay ordinary items.

**Guild crafters** (issue #2): the people of the world have crafts too (0 to 2 professions each, from their name), shown on a member's, a trial's, a contact's and an applicant's profile before the promotion, with a filter by profession in the guild window.
A member's skill is saved and rises while they are online (faster for a member who « progresse vite »), up to the rank their level allows.
In Fabrication (T), the « Guilde » tab places an order with a member: your own reagents leave the bags, there is no fee, the member crafts when they are online and free, with their own cooldown for the recipe (every alchemist has their own transmute), and delivers at your next night in the Town, also while you are away (the return summary says « Commandes : … »).
One order per member at a time, ten rows at most; « Annuler » returns the reagents, and so does a member leaving the guild.
A recipe item in the bags goes to a member who can learn it (« Plans à confier »); « Suivre » (five recipes) keeps the reagents from the innkeeper's sale.
The hero does not need a craft of his own to order.
