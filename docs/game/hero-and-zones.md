# The hero, the roster and the zones

Part of the features' docs (docs/game.md).

- On the first visit the player creates the hero: race (the 8 WoW Classic races under Alliance and Horde, each race with its Classic racials), gender (the face, and class and race names that agree: Guerrière, Naine, Orque…), class (9, Classic's with the Shaman; each race only plays its Classic classes, so no Horde paladin or Alliance shaman; each class with its roles, starting gear, spells and solo style) and name.
- **Lessons** (`docs/ui/tips.md`; they replace issue #161's tutorial tips): the game teaches itself by short animated tours on the real controls, the screen dimmed, the control lit, a hand showing the gesture, each one skippable and played once per player.
  A new hero gets one at a time: the quest giver's on its first window, the fight's as the first fight starts, then the loot, the outing bar, the orders of the map at level 2; a window's plays the first time the player opens it, a popup's (an invitation, a proposal, a loot roll, the release) on the popup, its countdown held.
  **The screen grows with the hero**: a control with no use yet is hidden until its level (the finder and the guild at 10 with the first dungeon, the talents at their first point, the Town's later doors, the tracker's foot at 3), and appears glowing and named, one at a time.
  Aide lists the lessons and replays any; its box switches them off, which also shows the whole screen at once. A returning roster is not taught again.
- **The races' racials and class pairs** (`base.json` `races` for the French texts, `world.racials` for the spells, issue #5): each race carries Classic's real racials, read from the dump's `spell_template` (29 in all; the same rules for every fighter, hero, partner, guild member, stranger and enemy player: `docs/sim/hero-and-finder.md`).
  The warrior is the only class every race plays; the paladin is Alliance only and the shaman Horde only, as in Classic.
  The sim does not check the pair (a test can make a dwarf mage): the creation screen enforces it.
  The creation screen and the character window show them (`docs/ui/windows.md`).
  Until the import of step 10 has run, the world carries none and every race shows none.

  | Race | Racials (active in bold) |
  |---|---|
  | Humain | Diplomacy (+10 % faction reputation), The Human Spirit, Sword Specialization, Mace Specialization |
  | Nain | **Stoneform**, Gun Specialization, Frost Resistance |
  | Elfe de la nuit | Quickness, Nature Resistance, Wisp Spirit (ghost speed) |
  | Gnome | **Escape Artist**, Expansive Mind, Arcane Resistance |
  | Orc | **Blood Fury**, Hardiness (stun resistance), Command (pet damage), Axe Specialization |
  | Mort-vivant | **Will of the Forsaken**, Cannibalize (rest), Shadow Resistance |
  | Tauren | **War Stomp**, Endurance, Cultivation (Herbalism +15), Nature Resistance |
  | Troll | **Berserking**, Regeneration (rest), Beast Slaying, Throwing Specialization, Bow Specialization |

  Left out, as nothing in the game plays them: Underwater Breathing, Perception, Find Treasure, Shadowmeld, Engineering Specialization.
  The human's +10 % reputation is Classic's, on the factions' reputation only (not the finder's).
  The eight invented traits (`CONFIG.perks`) are gone; the pace moves per race and the `zone-race` block measures it, with no tuning back (issue #5).
- **The 39 zones** (counted on today's `world.json`, so a re-import can move a figure; the levels are the importer's, the factions are the one a zone's quests reward most for each side, « — » for a side Classic gives none, `docs/sim/endgame.md`).
  The start zones are the races' real ones: Elwynn Forest (Humain), Dun Morogh (Nain, Gnome), Teldrassil (Elfe de la nuit), Durotar (Orc, Troll), Tirisfal Glades (Mort-vivant), Mulgore (Tauren).

  | Zone | Levels | Alliance faction | Horde faction | Rares |
  |---|---|---|---|---|
  | Elwynn Forest | 1-10 | Stormwind | — | 7 |
  | Dun Morogh | 1-10 | Ironforge | — | 6 |
  | Tirisfal Glades | 1-10 | — | Undercity | 10 |
  | Durotar | 1-10 | — | Orgrimmar | 6 |
  | Mulgore | 1-10 | — | Thunder Bluff | 6 |
  | Teldrassil | 1-10 | Darnassus | — | 6 |
  | Westfall | 10-20 | Stormwind | — | 9 |
  | Loch Modan | 10-20 | Ironforge | — | 8 |
  | Silverpine Forest | 10-20 | — | Undercity | 6 |
  | Darkshore | 10-20 | Darnassus | — | 10 |
  | The Barrens | 10-25 | Ratchet | Orgrimmar | 20 |
  | Redridge Mountains | 15-25 | Stormwind | — | 8 |
  | Stonetalon Mountains | 15-27 | Gnomeregan Exiles | Thunder Bluff | 6 |
  | Ashenvale | 18-30 | Darnassus | Thunder Bluff | 15 |
  | Duskwood | 18-30 | Stormwind | — | 5 |
  | Hillsbrad Foothills | 20-30 | Stormwind | Undercity | 11 |
  | Wetlands | 20-30 | Ironforge | — | 8 |
  | Thousand Needles | 25-35 | Ratchet | Thunder Bluff | 8 |
  | Alterac Mountains | 30-40 | Stormwind | — | 2 |
  | Arathi Highlands | 30-40 | Stormwind | Orgrimmar | 8 |
  | Desolace | 30-40 | Darnassus | Orgrimmar | 6 |
  | Stranglethorn Vale | 30-45 | Booty Bay | Booty Bay | 8 |
  | Dustwallow Marsh | 35-45 | Stormwind | Orgrimmar | 10 |
  | Badlands | 35-45 | Ironforge | Orgrimmar | 8 |
  | Swamp of Sorrows | 35-45 | Stormwind | Orgrimmar | 9 |
  | Feralas | 40-50 | Darnassus | Darkspear Trolls | 8 |
  | The Hinterlands | 40-50 | Ironforge | Undercity | 10 |
  | Tanaris | 40-50 | Gadgetzan | Gadgetzan | 7 |
  | Searing Gorge | 43-50 | Thorium Brotherhood | Thorium Brotherhood | 7 |
  | Azshara | 45-55 | — | — | 10 |
  | Blasted Lands | 45-55 | — | — | 8 |
  | Un'Goro Crater | 48-55 | — | — | 7 |
  | Felwood | 48-55 | Timbermaw Hold | Timbermaw Hold | 7 |
  | Burning Steppes | 50-58 | Ironforge | — | 10 |
  | Western Plaguelands | 51-58 | Argent Dawn | Argent Dawn | 13 |
  | Eastern Plaguelands | 53-60 | Argent Dawn | Argent Dawn | 9 |
  | Winterspring | 53-60 | Everlook | Everlook | 7 |
  | Deadwind Pass | 55-60 | — | — | 0 |
  | Silithus | 55-60 | Cenarion Circle | Cenarion Circle | 9 |

- **The roster** (2026-11-03, the owner: a real roster, reversing the 23 Oct rejection of rerolls): every page load plays the client's login, then the character select lists the heroes (up to 10), each with their own progress.
  Heroes of one faction share **one guild (its recruits too) and the finder reputation** (`rep`); the zone factions' reputations stay per hero, as in Classic.
  Escape with nothing open is the Game Menu, whose « Déconnexion » goes back to the select.
  Only the hero who was in the world when the page was left (`roster.last`) gets the offline catch-up (up to 8 h); entering another hero catches nothing up, so no two heroes idle in parallel and the shared guild is never caught up twice.
  Names are unique across the roster; deleting a hero (typing SUPPRIMER) keeps their faction's guild.
  Detail: `docs/ui.md`, `docs/save.md`.
- The hero quests solo in a zone, gets invited into groups, and queues for dungeons with random teammates (leeroy, ninja, AFK healer…).
  A dungeon's and a raid's fights are the engine's too: the group (and a raid's forty) against the pack's or the boss's real creatures, a wipe being everyone down (a living druid of any role who knows Rebirth brings a fallen tank back in the middle of it, else a healer, else the DPS who dealt the most;
  a warlock lays a Soulstone before the pull on a tank, else a healer, and whoever holds it stands by themselves;
  no limit but each caster's 30 min cooldown, a stranger arriving with a random part of it left, and one stone per warlock;
  it works in the zone's fights too), then the ghost run and a rest before the next try (everyone regenerates to full;
  the hero eats and drinks from their bag, and the healers of a dungeon's group heal the hurt first);
  three wipes on the same pack or boss and the group gives up (« Le groupe renonce »: no chest, no deserter).
  A DPS meter under the run's tracker shows each member's damage and healing, and the summary ends with the same table.
- **The quest log** (2026-12-06, issue #24; the rules in `docs/sim/quests.md`): the hero holds up to 20 quests, from every zone, in a journal (L) that lists them by zone, the one being worked and the ones to hand in marked; the tracker under the minimap watches five of them. « Abandonner » (with the client's confirmation) and « Refuser » on a giver's frame pass a quest for good, listed under « Passées » with « Reprendre » to have it offered again; grey quests no giver offers by itself are listed under « Trop faciles », taken back by hand the same way.
- **Quests given up and quests too strong** (v121): a quest the hero gave up (one death on it since issue #281) comes back only after they have gained two levels, as one returns to a quest once outlevelled;
  a quest whose targets are all beyond what the hero can fight (« X est trop fort pour toi : il faudrait un groupe. ») is not taken but put off, like a quest without room in the bag, and comes back when they can;
  a zone with only such quests left is finished for the hero, and with « Voyager automatiquement vers la meilleure zone » they move on.
  A hero whose worn gear is broken and who has neither the gold nor the junk to pay the Forge (2026-11-16, issue #66) goes, under that option, to an easier zone (the one picked for five levels below theirs) to earn it back, and the option's usual moves wait until the Forge has been paid; with the option off, one line says an easier zone would help.
  A dungeon pays XP only for the creatures the group fought, and a flight to another zone casts the Hearthstone only when it is ready (it lays its hour), else the group walks to the Town first.
- A zone's fights are played by the fight engine, spell by spell: each member plays their class's rotation (the highest rank they know of each line, in the bar's order), a monster hits as its real numbers say, and the monsters turn on whoever holds their threat (a tank first, else the hunter's beast or the warlock's Voidwalker, sent in first and holding with Growl or Torment), each with their own life (the hero included);
  a monster walks up to whoever it is after.
  A ranged hero or mate with no tank in the group opens the fight (issue #576): the first spell is cast on a monster that is not fighting yet, and it walks in only once the spell has been cast (not in an ambush, a pack that falls on the group, an escort or a gathering).
  The pets play their real abilities by rank (the Imp casts Firebolt from behind its master and pays its mana, the Voidwalker Torment and Suffering, the Succubus Lash of Pain, the Felhunter Spell Lock and Tainted Blood, the beasts Growl for focus), and a hunter the monster reaches fights with the melee weapon and Raptor Strike, Classic's dead zone, until it turns away.
  The hero's buffs and debuffs (with the client's colored borders and their timers) show at the top right, the target's under its frame, as Classic's buff frame.
  A member who falls is resurrected in place once the fight is won by anyone alive who knows their class's rez (a priest, paladin or shaman; a druid too, the owner's call): the spell's own cast and mana (they drink first if short), one body after the other, the hero first, the body rising with the rank's life and mana, the loot held until the last one stands, the outing bar counting the casts down; else the group waits while the ghost runs back from the inn, as long as the road walked; a dead hero earns no XP for that kill, keeps the quest credit and loots after the resurrection.
  In a dungeon or a raid the same rez is cast at the break after the fight, several rezzers at once.
  Only when nobody stands is it a wipe.
  The screen plays the engine's records a quarter of a second behind it (the wind-up first, then the blow, its number, a miss said in a word), the Combat tab of the chat reads them out in WoW's wording, and the cast bar follows the hero's casts.
  **The action bar is the rotation:** its ten slots are the hero's ten lines in priority order (a click picks one up, a second click swaps two, a right click empties one), arranged from the spellbook (P: « Placer », « Retirer ») and taught by the class trainer in the Town (« Apprendre », or automatically each night while the gold lasts).
  The default bars play what a class has: the mage's has no Fireball at levels 1-3 (Frostbolt comes at 4; until then the fallback plays the start spells when no striking line is on the bar), a mage's long buffs (Arcane Intellect, Frost Armor) are on the party at the pull, paid for out of combat.
- Between two fights, as in Classic, life and mana come back by spirit while the hero walks (fast for a level-10 mage, slowly at 60 where food matters), and the hero sits down to eat and drink under what the next fight costs them.
  A group pulls what it can kill: a tank alone takes one monster at a time (two with a healer behind), a quest's pack, a wave or a dungeon's pack is cut to what the estimate says the group holds, and a monster or an elite the hero would lose to is left alone.
  A healer keeps its mana for the heals (it casts its damage spells only above 60 % of the pool when someone else needs healing), heals the tank early and the others later.
  A level-60 player is a talented one: Classic's 27 talent trees, a point a level from 10 (51 at 60), spent by hand in the talent window (N); partners, guild members, strangers and enemy players hold the build of their class and role. Nothing else stands for talents: a hero who spends no point has none.
- Zones have monsters with levels and encounter weights; a new hero starts at level 1 in their race's start zone, and the world map (M) takes them to another one.
  Monsters too weak for the hero ("gray") give no XP.
- A new hero wears Classic's own starting outfit, by race and class: the shirt (in the doll's shirt slot, under the robe or chest piece) or robe, trousers, boots where the client's table gives them (not to druids, shamans, tauren or troll warriors and hunters, or troll priests), the weapon, a warrior's shield, a hunter's bow, a rogue's throwing weapon.
  Some of those pieces are gray, as in Classic.
  A slot with nothing in it takes any piece above gray the class can wear, whatever the spec thinks of it, until something better comes.
- The first levels leave time to gear up: levels 1-10 take ≈ 4 minutes each, 11-20 ≈ 11 (2026-11-05, the owner: heroes reached the first dungeons in a few whites), and through level 20 a kill rolls for gear at the pace of its XP, fading to the tables' own rates at 30.
  The coins follow the same pace up to level 25, so a level earns Classic's coins from kills.
  A hero comes to level 16 with ≈ 8 slots filled and ≈ 2.5 greens, level 20 with ≈ 6 greens (the world has no head, neck, shoulder or ring piece under item level 16).
- A zone's quests come once each, in the order they open to the hero: as in Classic, a quest's giver waits for its minimum level, and for the hero to be no more than 4 levels under it (red).
  The zone's list waits at the first one above the hero (« Prochaines quêtes de la zone au niveau N. ») while the hero fights on; a quest's reward asks no level of its own, since the quest was its gate.
- An outing runs a set number of steps (5 to 30) between two nights at the Town's inn, the further it goes the harder the monsters hit, but an outing that ends with the Hearthstone on its hour of cooldown walks home along the road (each step done, faster on a mount), so going further saves the walks;
  the bar's + and − (the gear beside them opens the Aventure window) push or cut the outing under way by 5 steps, and keep that length for the next outings, and only the few steps ahead of the group are known: the rest of the road is fog (the quest tracker and the log don't name a giver beyond it either);
  every meal break uses food and drink the innkeeper sells, and the hero carries Classic's healing potions, and a mana potion when they have a mana pool (Minor to Major: the Town's goods merchant sells the Lesser Healing Potion from level 3 and the Lesser Mana Potion from level 14, the better ones come from loot and Alchemy; three of each kept each night by default, the Town window's « Fournitures » tab and the Aventure window's « Les repas » set the count): in a fight, when a blow leaves the hero under 20 % of their life and the fight is going badly (at its pace so far, they would fall before the monsters), they drink one on their own, instantly, once every two minutes (one cooldown for all the potions, kept between fights, and not while stunned) and the heal rolls between the potion's two numbers;
  the mana potion is drunk the same way when the mana is under 20 % of the pool and, at the fight's pace so far, it would run out before the monsters fall (the two potions share the two minutes, the healing one first), and a right click on its bag cell drinks it by hand; the same line works in dungeons and raids;
  in a fight the hero's hands also cut and save: a click on the cast row under the target frame (« Clic : Kick ») casts the hero's interrupt now instead of after its reaction time (a click while it is on cooldown gets a red line, nothing is queued), and the emergency spells on the bar (Shield Block, Evasion, Blessing of Protection, Innervate…) glow when the fight turns bad (under half the hero's life, or an ally's for Blessing of Protection; Innervate when a healer is under 30 % mana) and a click casts one at once; with no click the hero plays them as before, at the same dungeons and raids, for the hero alone;
  a healing or mana potion that drops goes to the hero's potions if it is the tier they carry (or they carry none) and they can drink it; a better one waits in the bag and takes over at night (the lower ones carried sold back), a lesser one is junk for the innkeeper (who sells food and drink only);
  the loot nobody keeps waits in the bag until the innkeeper buys it back at night, fights and deaths wear the gear that the Town's blacksmith repairs for gold (death costs money, not XP), and the hearthstone in the bag takes the group home early.
