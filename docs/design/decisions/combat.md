# Combat

Part of the design docs (docs/design.md).

## Decided

- **A ranged class pulls with a cast** (issue #576). The owner, 2026-12-22: « usualy it's the player that does the attack first, it rarely bodypull as a ranged class, so it gets the upper hand by casting the first spell for free… free where the mob is not fighting ». The plan's four choices were approved by the Game Designer on the owner's behalf (Game Designer, autopilot, #576):
  - **Who opens:** Mage, Warlock, Priest, Druid (when the current form can cast the opener), Hunter and DPS Shaman, in a zone pull with no tank. Melee, groups with a tank, ambushes, packs, escorts, gathering, PvP, dungeons and raids start as before. The same code serves the hero and the mates.
  - **With what:** a short cast from `combat.openers`. **Pyroblast, the owner's example, is left out**: it is in no entry, so a mage opens with Frostbolt (Fireball before learning it). A 6 s cast would need an invented gate for the fights it is not worth; the issue names Frostbolt as an opener too. The owner can ask for it back.
  - **A hunter with no shot to cast pulls with his bow** (below level 6, or with no mana). Before 2026-12-27 his fights started with the monster on him, biting within half a second; the owner, playing one: « ranged should be able to cast freely without being targeted for their first attack ».
  - **The walk** starts when the opener's cast ends: the cast is free. This is more generous than CMaNGOS, where the walk overlaps the spell's flight.
  - **The walk's length is the opener's range at the monster's own run** (the owner, 2026-12-28: « yes, build the range and speed walk », after asking whether the 2 s had been checked against « the maximum attack range of the player vs move speed of the mob »; it had not). Classic's numbers: a bow from 35 yd, most bolts from 30, Fireball from 35; blows land at 5 yd and a bow stops at 8; a monster runs at `SpeedRun` × 7 yd/s, 8 for 84 % of the world's creatures, 6 for about half of the normal monsters that start at level 10 or under. So 3.1 to 5 s in most fights where every walk took 2 s, and a hunter shoots twice before melee instead of once. The 2 s (`closeMs`) stays where two units run at each other.
  - **The pet, the demon and the other party members** join when the monster enters combat.

- Three talent rules are played the same for the hero, the partners and enemy players (#28; the owner accepted each recommendation, 2026-11-30; the Game Designer's autopilot restated them):
  - **Frost Armor's chill:** the whole Chilled aura (6136) as the dump has it; the attack-speed slow is played, the movement slow is laid but has no effect; it does not feed Frostbite; slows from different spells sum as the stacker does, with no exclusion invented.
  - **Tactical Mastery:** Classic's cap, a stance change leaves the warrior at most the talent's 5 to 25 rage (0 without it); no stance dancing; faithful, with a small effect.
  - **Spirit of Redemption:** 15 s as a down, untargetable spirit who heals for no mana, then dies (option a: he counts as down for the wipe, loot and rez rules). **Departure:** drawn as the priest's own sheet at half alpha, a render effect and not the client's spirit picture; option b, baking that display, stays open.
  - Lightwell, the shaman's melee stance, the Subtlety build with the rotation tuning and the Balance druid build (#122) are left to their own issues.

- Dragging a spell from the spellbook onto the action bar, and a slot off the bar, is allowed (the click flow stays as a fallback); the bar stays the one editor of the rotation, so the 31 Oct 2026 rejection of a separate « Rotation » list stands.
  Why: Classic's book is a grid you drag from; a second list would be a second editor. 2026-11-30 (Game Designer, autopilot, #60).
- A class's action bar holds the real Classic spells of that class with their French client names, and the cooldown sweeps round like the client's.
  22 Oct 2026 (v12).
  « les vrais sorts de Classic de chaque classe ».
  (Reworked into the real combat engine on 31 Oct 2026, see below.)
- Each class shows its Classic resource: rage for the warrior, energy for the rogue, mana for the others, and the form's resource for a druid in combat (bear: rage, cat: energy, reset to 0 on a shape change).
  At that date rage and energy were displayed only, drawn by the view from the hits with Classic's real figures; the DPS's mana stayed full.
  25 Oct 2026.
  (The real combat of 31 Oct made resources weigh for real.)
- The hunter has a pet and fights at range: at level 10 (Classic's Training), the pet has its own life and takes the blows in place of the hunter; below 10 the hunter fights as in Classic, melee when the monster is on him.
  Starter pets by race are Classic creatures of the region already baked: Ice Claw Bear (dwarf), Nightsaber Stalker (night elf), Adult Plainstrider (tauren), Bloodtalon Scythemaw (troll), Prairie Wolf (orc).
  31 Oct 2026 (v55).
  « Hunter needs to have a pet and fight from a distance, since in classic you can't use a ranged weapon in close quarter ».
  The owner chose a real tank in the simulation rather than a pet that is only drawn.
  The pet holds aggro behind a tank partner and in front of everyone else; Revive Pet raises it at 30 % after the fight; it eats the hero's food; its hits weigh 1.4 (at 0.8 it spared the hunter all his deaths).
- The pet is named like WoW's « Familier de X » and its frame sits right under the owner's name (a smaller one under each partner hunter's frame); partner hunters' pets follow the same rules as the hero's.
  31 Oct 2026.
  « have the pet's frame right under the player's name (note that it should also be the same for non player hunter) ».
- The combat is a real simulation, not a drawn duration: discrete events on a priority queue with Classic's formulas (melee table, armor `armor / (armor + 400 + 85 x level)`, `spell_bonus_data` coefficients, rage `7.5 x damage / RC(level)`, energy 20 per 2 s, Spirit regeneration and the 5-second rule, threat x1.3 for the tank, Taunt), run by `src/sim/combat/`.
  31 Oct 2026 (v56).
  « it would be nice to shift over a real simulation rather than a fake one… like wowsims/classic ».
  The levers of the abstract fight (`zone.fight.*`, `zone.damage.*`, `gearK` on fights, `solo.*`, `pet.damage`, `dungeon.wipe.*`, `raid.wipe`, `fightLengthK`, `fightDamageK`) disappear; the pace is set afterwards on the XP, never on the dump's numbers.
  Settles two open questions (a stat-driven fight, 23 Oct; rage / energy / DPS mana weighing, 25 Oct): yes.
- Spells are Classic's real ones: a chosen set of about 12 to 16 per class (22 for the druid, three roles), every rank imported from the dump (strict import for them), bought from the class trainer at the dump's levels and prices automatically each night in town when gold allows (an « Apprendre les sorts automatiquement » rule in Aventure; a poor hero keeps the old rank). « In town » becomes the nearest town that has his class trainer, where the hero goes when an outing ends and spells wait (18 Dec 2026, issue #494, built by #502; `zones-and-quests.md`; it supersedes the spells bought each night in any town; only the hero travels to train, the partners' spells come with their level).
  31 Oct 2026.
  Rejected here: free at level-up, paid by hand only, and the whole trainable spellbook (100-180 per class).
- The action bar is the rotation: slot order = priority, a number on each slot, a click takes a slot and a second swaps it; a spellbook (P, then K) on the client's `spellbook/` frame places or removes a spell; every spell carries a built-in condition (no DoT already up, buffs maintained, heal under 60 %, Execute under 20 %, finisher at 4 combo points).
  31 Oct 2026.
- Monsters cast their dump spells from the start (Rushing Charge of the boar, Frostbolt of the Defias Rogue Wizard); the import is tolerant for them (an unmodelled effect is ignored and counted); a monster with no timers (`creature_spell_list`) casts in turn every 6 to 12 s respecting cooldowns.
  31 Oct 2026.
  (Boss lists and timers followed on 6-7 Nov, see `raids-and-endgame.md`.)
- Immunity auras are played, from the dump's own data (issue #127): a school immunity nullifies what a foe does of those schools, a mechanic or state immunity refuses the harmful auras of that mechanic, an immunity that purges takes off what it covers.
  14 Nov 2026. The engine had applied and shown the dump's immunities and played none (Ice Block was a 10 s stun with no protection). The cardinal rule: Classic's numbers and the dump's flags, no invented gate: the refusal is only for a foe's blow or aura (never the holder's own cast, a friend's heal, a buff), a spell the dump marks `ignoresImmunity` goes through, `purgesImmune` takes off the harmful auras, and the creatures' own bubbles (Divine Shield, the Wards, Anti-Magic Shield) work as the hero's.
  Ice Block is a `defensive` of the bar (cast under 30 % of the life, as Last Stand was in v130) and takes Cold Snap's place among the Frost build's ten lines (not Fire Blast's, which the build's Improved Fire Blast and Impact are for: dropping it cost the solo mage 10 to 12 % of its damage at 45 and 58, the `combat` block against `main`). The party's rotation does not wait out a creature's bubble (it keeps casting into it, as the creature's own AI does): an idle fight has no one who looks at the foe's auras.
  (The last sentence was reversed by issue #139, below: the party stops casting into a bubble once it has noticed it. The « only a foe's » gate was aligned with `Unit.cpp` by #138, below.)
- A creature's `MechanicImmuneMask` is not played as an immunity (it stays Polymorph's target filter): it covers 667 of 1,031 elites and 214 of 218 dungeon and raid bosses (99 stun, 194 fear, 86 root, 97 snare, 85 polymorph), so switching it on would change which bosses can be stunned and feared, a balance call that is the owner's.
  (Reversed by issue #134, below: the mask is played.)
- Spells cost their real resource; only classes with a mana pool drink (paladin, hunter, priest, shaman, mage, warlock, druid), never the warrior (rage) nor the rogue (energy); the druid keeps his mana and his forms bring the fight's resource (bear: rage at 0 at the pull, cat: energy at 100, normal form: mana for heals, Rebirth and the shapeshift paid at the first form and after each drink).
  31 Oct 2026.
  (Reverses « par simplicité, les sorts ne coûtent rien », 22 Oct.) « not every class has mana ».
- A combat tab in the chat and a damage meter in dungeons and raids; in a dungeon, 3 wipes on the same pack or boss and the group gives up (« Le groupe a renoncé »: no chest, no bonus, no deserter), a dungeon pull takes 3 creatures of the pack, the fallen of a won fight rise at 50 % (replaced by #618: a rez spell's own amounts).
  31 Oct 2026.
- Flat talents stand for the 51 points the sim does not model (+45 % damage, +40 % healing, +25 % life, -10 % damage taken and +5 crit at 60, linear from 10, for the hero and teammates, not pets nor monsters).
  Superseded on 13 Nov 2026: Classic's real trees, and no share in their place (below).
  31 Oct 2026.
  At that date XP and coin shares above 1 compensated Classic-long fights (removed on 11 Nov).
- Spell uses (rotation, stance, route, utility) are deduced from their effects; each class has one stance chosen in the spellbook (K and P), cast for real and kept between fights: the warlock's demon is a real pet, the druid's form persists (Travel Form between steps), the rogue opens stealthed (slower to engage), the warrior's stance imposes its spells and buffs.
  The bar only shows what can be cast, left to right; conditions are built in, displayed in every tooltip and never adjustable; Life Tap, Evocation and the food and water conjurings play out of combat when their moment comes.
  1 Nov 2026 (v57).
  « support for specific condition on skills in a generic way ».
  The stance is automatic by default: alone the warrior is in Battle Stance, grouped (a tank with a partner, in a dungeon or raid) in Defensive; a pinned stance is the player's.
- Pets and demons use their real abilities, imported by rank, and every pet starts beside its master: a melee pet runs to the monster, a caster stays behind and casts; the monster walks to whoever holds its threat; the hunter's dead zone (8 m) enters the simulation (melee weapon and Raptor Strike when the monster is on him, shots otherwise).
  1 Nov 2026 (v58).
  « Since we model proper aggro, the mob should close up to the character to fight ».
  Buffs of the hero and the auras on the target are displayed.
- Taunts work as in Classic: the MOD_TAUNT aura (3 s) forces the monster on its caster for its duration, and anyone not in melee needs 130 % of the holder's threat to pull (CMaNGOS `ThreatContainer::SelectNextVictim`), 110 % in melee (`CONFIG.combat.threat.switchAtRange`).
  2 Nov 2026 (v62).
  « my pet is not holding the aggro even with it's taunt skill ».
- A lone boss opens on its tank with the first blow's threat, as each foe of a pack already did when the tanks share the pull: the tank pulls, the healers' first heal no longer takes the boss.
  Until then a lone boss started on the first tank with no threat at all, and any heal or buff took it at once (Ossirian killed a healer at 0.3 s, Broodlord spent the fight on the damage dealers).
  24 Nov 2026 (the raid walls, second round, in session). A bug fix, no question asked.
- Shaman totems are their "passive" skill: a « Totems » tab in the spellbook, one choice per element (default, pinned, none); the mana is paid at the pull without a cast; they are untouchable (no monster targets or hits them) with the Stoneclaw Totem as the one exception; they drop from a little higher and plant in the ground, stay fixed, replace the old ones, and each has a discreet effect; every Classic totem is imported and simulated.
  3 Nov 2026 (v70-v71).
  « all should and need to be modelized since we use real simulation ».
  Models are the ones the dump gives the totem creatures (`creature/spells/earthelementaltotem.m2`...), not the files named in the request.
- Pets walk on a line in front of the members' feet, half a place from their master, drawn over them; in the engine they come right after the five of the group, before the other raid places, so area spells reach them.
  3 Nov 2026.
  (Pets were invisible, hidden 4 px behind the next member, and immortal in raids because area spells reach only the first 12 units.)
- Battle resurrection in dungeons, raids and on the road: only druids cast it (Rebirth, the whole class, as DPS or healer or tank), with a cooldown like Classic's, 30 min of game time (`CONFIG.combat.rezCooldownMs`), no limit per fight; the order is Tank > Healer > DPS; the warlock's Soulstone exists, one stone per warlock, placed before the pull for free, following the same order, the bearer rising alone after 3 s.
  3-4 Nov 2026 (v83, v90, v91, v92).
  Zone keeps its after-fight resurrections.
  Strangers' cooldown is drawn at random (uniform over 30 min at first meeting, kept under their name); guild, friends and companion arrive ready.
  (Superseded on 13 Nov 2026 by issue #64: strangers arrive ready too, see below.)
  « instead of 1 per fight, let's implement a "timed" based one, similar to classic ».
  « Yes make it randomized… ONE stone per Warlock ».
  (Reverses « 1 Battle rez per fight », 3 Nov, and the morning's choice that the stone shares the single charge; the same-day conditions "half the healers missing, tank under 50 %" were dropped for the fixed order.)
  The game counter follows game speed, not real time, which would break replay and headless simulation.
  Not saved: a reload resets cooldowns.
- Rotations were fixed on 5 Nov 2026 in the conditions logic, not the bar order: rogues never cast Rupture or Eviscerate, cat druids spent their energy on Tiger's Fury, warriors their rage on Sunder Armor.
  Finishers now play in turn, and under 30 % life only immediate finishers go; Feint at 80 % threat; Tiger's Fury at twice its cost.
  A bug (two warriors reading each other's Sunder Armor as absent and recasting forever) explained the Baron Geddon wall: a full guild went from 2.1 to 6.1 bosses a week in Molten Core with the fix.
- Each form keeps its own arranged bar (`Player.formBars`), as in Classic; the same for the warrior's stances and the rogue's stealth; the default bar of a form takes the rotation of the role that declares the form (bear: tank, cat: DPS); Mangle rank 1 and Sunder Armor rank 1 are pinned (Classic teaches them by quest).
  5 Nov 2026 (v97-v98).
  « Yes as in Classic, the bar change ».
- Prowl is a third druid posture, chosen automatically by the DPS once he knows Ravage (level 32); Ravage and Pounce only cast from Prowl, as in Classic; no net damage gain is sought (the slower walk offsets the opening).
  5 Nov 2026 (v98).
  The stealthed hero's model is semi-transparent until his first hit on screen; partners' while walking only.
- Partners and place-holders in raids that are rogues or feral druids really stealth in fights with their openings, by the hero's rules; enemy PvP players stealth too; an AFK or disconnected partner does not (no monster would see him and the fight would never end).
  5 Nov 2026.
  « Should NPC rogues and feral druids really stealth in fights : YES »; « Yes the rule for non-player/player enemy or friend have the same behaviour ».
- Bosses really cast their spells: the weight (`Probability`) is read as a weight not a percentage; EventAI is imported for bosses; 77 boss lists (49 raid, 28 dungeon) transcribed from CMaNGOS's public boss scripts, the importer checking every id and name against the dump (the files are `tools/import-cmangos/bosses/*.json`).
  6-7 Nov 2026 (v104).
  « Yes they should cast them, since everything is simulated they should properly cast their spells ».
  The hero and fake players may dodge an area spell « like they would move out of the way », never a spell cast on the tank; reaction time follows Mastery (`reactMs` = 600 ms x (1 - (mastery - 50) x 0.012), bounded 250-1,200 ms; same rule for hero, partners and enemy players, monsters never dodge).
- Each monster casts its own spells, from its EventAI, not from `creature_template_spells` (which are the buttons of a possessed creature or vehicle that the core never reads for AI): 2,530 creatures cast; 822 cast nothing because their AI casts nothing.
  Area spells of the group reach the target and the melee, not a caster staying at a distance unless targeted or the area is wide (same rule for enemy players on the group).
  7 Nov 2026 (v107-v108).
  « Why that was the point of this whole thing for mobs to use THEIR spell ».
- Casters stand at range then close in as the core does (EventAI action 57 set-ranged-mode, main-spell flag 0x100, `ChanceRangedAttack` 75 %), pay their mana (an unpayable spell is skipped), flee at 15 % for 10 s once without calling for help, can be silenced and school-locked (Kick 5 s, Counterspell 10 s), mana back 1 % per second after 5 s without spending.
  7 Nov 2026 (v107).
  « also one to mine, craft or other that could be used for players ».
- A mage, priest or warlock with a wand shoots between spells in the wand's school (74 wands in the world); without a wand, no staff swing at range; a healer shoots when nobody is under 75 %; hybrid healers (paladin, druid, shaman) keep their melee.
  7 Nov 2026.
  « ranged spell casted use close range attack/animation instead of using a wand ».
- Drain Life (a channel that heals its caster) has its own condition: cast only when the warlock's life is under 50 % (`combat.conditions.drainBelow`, the counterpart of Life Tap, which asks for more than 50 %); Shadow Bolt is the filler again.
  7 Nov 2026.
- Class-dedicated behaviour is visible and right: combo points are shown and follow Classic (held on the target, a missed finisher does not spend them); slots momentarily unusable are dimmed as in the client but never hidden nor reordered (the 1 Nov rule "no greyed slots" still holds for spells not learned or of another form); a stance bar for the classes that have one in Classic (warrior, druid, paladin, rogue's Stealth); the druid's resource follows his form out of combat; the missing class spells arrive (Fulgurance, Vengeance, Innervate, Feign Death, Instant Poison, Polymorph).
  8 Nov 2026 (v109).
  « One thing that we need to fix, is class dedicated behaviour ».
- Rogue poisons are applied like the shaman's enchants through a « Poisons » tab of the spellbook: one choice per weapon, a real cast and then kept, not a rotation spell.
  8 Nov 2026.
  « Rogues poisons needs to be applied similar to enchants from shamans, through the menu ».
- Healers heal like a raid's: before a heal, a healer counts what is already on the way to the target (the heals being cast at it, every caster's heals over time on it) and heals only the rest; it casts the lowest rank it knows that covers what is missing (the top rank only under `bigHealBelow`); long buffs are laid before the pull and cast in a fight only on someone who has none (a member who rose); a raid's members drink a Major Mana Potion (2 min cooldown) as the hero does.
  How closely a healer reads the frames follows its Maîtrise, as its reactions do: a high mastery counts the heals on the way and fits the rank closely, a low one overheals more. The same rule for the hero's mates, a raid's members and enemy players.
  Why: a raid's ten healers healed blind and at the top rank, 40 to 60 % of their healing was overheal, their mana was at 10 % by 30 s and the fights last 150 to 300 s; with unlimited mana Broodlord, Garr, Ossirian and Rajaxx were killed.
  24 Nov 2026 (the raid walls, second round, in session).
  « Count heals on the way, Downrank to the missing life, Raid members drink potions, No buffs mid-fight, Also make it based on mastery, a noob will be more efficient than a pro » (read as the pro being the efficient one, the way every reaction follows Maîtrise).
- When the foes outnumber the tanks, the loose ones are held as a Classic raid holds them: a caster crowd-controls one by its creature type as Polymorph does (the warlock's Banish on elementals and demons, the druid's Hibernate on beasts and dragonkin, the priest's Shackle Undead on the undead), and a warrior or druid in a damage seat takes a foe no tank holds in Defensive Stance or Bear Form (an off-tank).
  Why: Garr's 8 Firesworn on 4 tanks and Drakkisath's 2 guards beside him on 2 tanks ran loose onto the healers; the sim's only crowd control was Polymorph.
  24 Nov 2026 (the raid walls, second round, in session).
  « Banish and other CC, DPS off-tank loose adds, More tank seats ».
- A damage dealer's threat cap follows Classic's two thresholds: in melee the 110 % a monster turns at, at range the 130 % (CMaNGOS `ThreatContainer::SelectNextVictim`), each still scaled by Maîtrise as decided in v169 (a pro sits closer to it, a newcomer further under).
  Why: one band (0.8 to 1.15 of the tank's threat) held a raid's warlocks back 31 % of their time.
  25 Nov 2026 (the raid walls, third round, in session).
  « Classic's ranged 130 % ».
- A raid brings Classic's raid utility, assigned one per raid as raid leaders did: one warlock each on Curse of the Elements, Curse of Recklessness and Curse of Shadow on the boss (instead of Curse of Agony), shadow priests' Shadow Weaving and fire mages' Improved Scorch stacking as their talents say, paladins' Blessing of Kings with the blessings split by class, the priests' Fear Ward on a tank (the races that have it in Classic) and the shamans' Tremor Totem against fears.
  Why: none of them was cast, so casters lost their curse's 10 % and more, and Magmadar's Panic kept a third of the raid out for 8 s of every 30.
  25 Nov 2026 (the raid walls, third round, in session).
  « Blessing of Kings, Curses on the boss, Fear Ward and Tremor Totem ».
- Fear Ward absorbs one fear, then fades; its priest lays it again off its cooldown, a turn between priests as in 1.12 (`CONFIG.combat.immuneCharges`, 6346 → 1; issue #39).
  Why: the dump's spell has `ProcCharges` 1 and a proc on an immune hit, which the importer drops, so the 10-minute immunity played a ward that was never spent. It follows the dump, no departure; the table stands until the importer carries the charge. The balance moves (tanks feared between wards) are accepted, not softened.
  27 Nov 2026 (the owner approved the spec of #39; the plan by the Game Designer on his behalf, autopilot of the batch `combat-talents`).
  « Check CMaNGOS's code and data; if it consumes the ward on a fear, play the charge ».
- Polymorph really transforms the enemy into a sheep (creature 16372, model 856) that cannot attack and walks from side to side; it holds back the group's area spells, which would break it.
  8 Nov 2026.
  « This needs to realy transform the enemy in a sheep that can't attack and just moves side to side ».
- Spell stacking follows the CMaNGOS core (`Unit::AddSpellAuraHolder`, `SpellStacking.cpp`), not a "same class only" rule: the same spell from the same caster takes a charge or refreshes; from another caster, damage and heals over time coexist (two Rend, two Corruption); a stacking debuff is one shared pile (two warriors raise the same Sunder Armor to 5); Curse of Agony keeps one pile per caster; similar spells exclude each other (Sunder Armor and Expose Armor); `spell_group` groups (curses, stings, blessings, aspects, auras, judgements: one per caster; seals, mage and warlock armors: one per target) come from a versioned list since the dump predates a classic-db update.
  11-12 Nov 2026 (v122).
  « stackable bleeds… are really important ».
  The rotation no longer recasts a spell whose peer is already up (a hunter's two stings replaced each other at every hit).
  Measured: the warrior gains 13-15 % DPS (he finally reaches Sunder Armor 5), Molten Core is a little easier, BWL, AQ and Naxxramas do not move.
- Stances are imported for every class that has them in Classic (the priest has none), everything at once (Succubus and Felhunter, Travel Form, Aspect of the Cheetah, the stances, Stealth and its openings), at the price of a world regeneration (+11 MB of history) and new sheets to bake; K opens the reworked spellbook (also P), with real tooltips and a stance tab.
  1 Nov 2026 (v57).
  « You missed adding the Skills tab (K)… Having greyed out icons on the action bar is not good ».
  Rejected with it: a « Compétences » tab on the sheet and an information window of its own (see Rejected).
  Defensive stance from level 10 for every tank dropped the simulated climb from 54.8 h to 64.3 h (most heroes are warriors and a lone warrior in Defensive loses 10 % damage and Charge, Thunder Clap and Execute), so the automatic stance tells alone (Battle) from grouped (Defensive), as in Classic.
- The totems of v71 follow Classic's details: the Stoneclaw Totem is the one touchable totem; an enchantment's attack power (Windfury, the totem and the weapon) counts only as extra attacks; the Mana Tide Totem, a talent, is not imported; the defaults by role stay (Searing is the best fire alone; Windfury then Grace of Air grouped; no air alone); only `damageTakenFlat` reductions are active so that Stoneskin matters, and the monsters' vulnerabilities to totems are displayed only (superseded on 13 Nov 2026, issue #13: they are played, see `## Decided` below).
  3 Nov 2026 (v71).
  Decided in the session, for the owner to review; Peau de pierre and the healing totem already worked in the simulated fight from v70, only the analytic route estimate ignored them.
- Shred and the druid's back-of-target rule: Shred (Lambeau) joins the druid's spells and, as in Classic, is cast from behind the target, which the game reads as « the target is fighting someone else »: alone the druid plays Claw, behind a tank Shred, and energy waits for it; the cat gets its own default bar rather than removing a spell from the ten-line list; Backstab follows the same rule for everybody.
  5-6 Nov 2026 (v98-v103).
  « Yes as like a normal player, same behaviour »; Lambeau: « YEs ».
  A bug found by the measurement: while waiting for 60 energy the druid let Tiger's Fury take everything (one Shred in 30 s, 4 to 8 % less damage); the tests only checked that the spell came out once.
- Real talent trees replace the fixed per-level share, so the player is more involved and shapes their hero: Classic's 27 trees and 432 talents, a point a level from 10, with the talent spells (Aimed Shot, Mortal Strike, Bloodthirst, Shield Slam, Mana Tide Totem: #57).
  10 Nov 2026 (issue #1); designed and built on 13 Nov 2026.
  « Yes it needs to be added, so we have player more involved and a better sense of customization. »
- The fixed share is removed with nothing in its place: no compensating multiplier, on the hero or on the monsters. A talented hero deals what Classic's trees give (less than the old +45 % at 60 for most builds), and what that does to the high-level game is measured, then decided by the owner (the measurements in the pull request of the talents' version).
  13 Nov 2026. The cardinal rule: Classic's rules, no invented gates or multipliers.
- A talent whose mechanic the game lacks (movement speed, a range, a spell that is not in the game) stays in its tree, can be picked, and its tooltip says « Sans effet dans ce jeu » with the reason; the importer holds the explicit list and fails on anything it cannot classify. Nothing is approximated by another effect.
  Spell pushback was one of them until issue #579 gave it its mechanic (below).
  13 Nov 2026 (the owner chose it over building every missing mechanic first and over locking those talents).
- A script that lays an aura of its own value (Improved Scorpid Sting's Stamina cut, Deep Wounds' bleed) does it through `fight.layAura` after a landed spell (`onLand`), never through a second cast: the aura draws no random number, and a fight without the talent replays bit for bit. Deep Wounds' bleed no longer rolls to hit (Classic's cannot miss), and Improved Counterspell and Improved Kick silence only after a landed interrupt, on their own proc event.
  14 Nov 2026 (issue #123, built). CMaNGOS is the reference for the Stamina cut (SpellAuras.cpp, `HandleAuraModStat`) and for the bleed's trigger (UnitAuraProcHandler.cpp); the source tree here lacks `Unit::SpellHitResult`, so the rule that a damage-class-none trigger never rolls is applied to the bleed alone, not generalised to every spell of that class.
- A talent's modifier reaches the spell its mask names, not the line that lays it, and nothing else: a weapon enchant's talents (Elemental Weapons, Improved Weapon Totems) change the enchant's own numbers through the companion spell the dump names (`weaponEnchant.reach`), a cast time modifier meets only spells that have a cast time (Improved Slam does not name Concussion Blow), a weapon list names the weapons the spell asks for (Lethal Shots: bow, gun, crossbow, never the melee dagger a thrown weapon shared its kind with; since #137 a thrown weapon is its own kind and the dump's list holds it), Mortal Shots reaches the white Auto Shot (the dump's spell 75 wears a bit of its mask), and Judgement of the Crusader is cast when Seal of the Crusader is up (a seal is the aura of a spell that names its judgement). Where the dump's mask is the shaman's own imbues' and the source (`EffectEnchantHeldItem`) says the totems' enchant reads the talent's amounts, Improved Weapon Totems follows the source and the talent's text: the totems', not the imbues'. What the sources do not settle stays as it was: Shatter's wand (below).
  14 Nov 2026 (issues #126 and #128, a pass over the reach of every modifier of the nine classes).
- Improved Weapon Totems stays on the totems, as built; thrown weapons get their own item kind (`thrown`) instead of sharing the dagger's, with Classic's proficiencies (warrior, rogue, hunter) and their tooltip name, and Lethal Shots then reads the ranged kinds without its hand-written list. Elemental Weapons' Flametongue effect waits for the Flametongue and Frostbrand Weapon lines (#125).
  14 Nov 2026 (issue #137, built 15 Nov 2026). The owner confirmed the totems' reading and chose the real kind over keeping 4 items as daggers.
  Built: Lethal Shots reads [bow, gun, thrown, crossbow] from the dump's mask; only the hunter shoots, so a thrown weapon in a rogue's or a warrior's ranged slot stays a stat stick, and it no longer turns on the melee dagger's talents (Dagger Specialization) as the old `dagger` kind did.
- The class spells the talents improve and the game lacks come in when an idle fight uses them, each as Classic's trainer spell with the dump's data, turning their talents on: Deadly Poison; Drain Soul, Drain Mana, Soul Fire, Healthstone, Health Funnel, Firestone and Spellstone; Hamstring, Disarm and Berserker Rage; Fire Ward, Frost Ward, Mana Shield, Amplify and Dampen Magic; Blessing of Protection and Righteous Fury; Mana Burn; Tranquility; Flametongue and Frostbrand Weapon.
  Movement, stealth and crowd control stay marked « Sans effet dans ce jeu » (Sprint, Vanish, Blind, Sap, the hunter's traps, Wing Clip, Eyes of the Beast, Intercept, Blessing of Freedom, Enslave Demon, Seduction, Concentration Aura's pushback part: the aura is still no line of the game, though pushback itself is played since issue #579); Revive Pet, Fel Domination and Demonic Sacrifice are weighed one by one in the plan.
  14 Nov 2026 (issue #125, built 15 Nov 2026). Over adding every missing spell and over leaving the 42 talents marked.
  Settled in the plan (15 Nov 2026, « OK with the recommendations »):
  - Revive Pet, Fel Domination and Demonic Sacrifice stay marked: none is a fight cast (the pet comes back after a won fight; the summon Fel Domination speeds is cast between fights on the zone's cast bar; Demonic Sacrifice gives the demon posture up).
  - Where the new lines sit on the automatic bar: a damage line by its Classic priority where the bar has room, a defensive or utility line at the end of each list, so no line of today's ten falls off; Righteous Fury first on the paladin tank's bar and Blessing of Protection after Lay on Hands. The lines a Classic priority would have pushed off are listed in the version's notes for #135, the per-line rule.
  - Firestone and Spellstone are real conjured items: the warlock conjures one into the bag out of a fight, the upgrade rule decides whether it is held in the off hand (the Firestone's spell power and fire proc on the main hand's blows), the Spellstone and the Healthstone are used from the bag in a fight with their own cooldown category (Classic's one of each at a time, the dump's `maxcount`).
  - Deadly Poison is the off hand's automatic poison from 30 (Instant Poison the main hand's), Classic's usual pair.
  - Moonkin Form (issue #122, built 15 Nov 2026) follows the dump's form bits as CMaNGOS reads them (`GetErrorAtShapeshiftedCast`): a spell whose `StancesNot` holds Moonkin's bit is refused in the form (Rebirth, the heals, Mark of the Wild, Innervate, Insect Swarm), one that needs it is also cast out of form when it carries « allowed while not shapeshifted » (Wrath, Moonfire, Starfire, Faerie Fire, Thorns, Nature's Grasp, Omen of Clarity). The shift lays the passive the core casts on it (Moonkin Form (Passive), +360 % of the items' armor: `HandleShapeshiftBoosts`) and the form's Moonkin Aura on the party; a Moonkin keeps its mana, fights at range, has no bar of its own (Classic's `BonusActionBar` 0) and leaves the form to drink. The passive goes through the same mechanism as the bear's and the cat's (the raid walls, v141): the shapeshift effect's `passives`.
  - What the dump and the core say, followed as they are: Mana Shield absorbs physical damage only (its mask is 1); Frostbrand Weapon procs at 9 a minute at rank 1 and at the core's default weapon chance (1.8 % a second of the weapon's speed) at ranks 2-5, which the dump's `spell_proc_item_enchant` leaves without a row; Blessing of Protection lays Forbearance (`Spell.cpp` `AddPrecastSpell(25771)`); a pacify (aura 25, read as a silence until now) stops melee and the spells of `PreventionType` 2.
- The role (tank, healer, damage) stays a separate choice: the finder's seat and the loot's weights. Points go freely over the three trees and the spec shown is the tree with the most; the class trainer's paid action is the talents' reset (Classic's ladder, 1 po to 50 po) and changing role is free.
  13 Nov 2026 (over a role derived from the trees, and over a role change that resets the talents).
  (A hybrid's default solo role becomes its damage role on 14 Nov 2026, issue #129, in `xp-and-pace.md`.)
- The hero's points are spent by hand only: nothing spends them automatically, and nothing while the player is away (the offline catch-up leaves them). Partners, guild members, strangers, raid seats and enemy players hold a build of their class and role (`base.json` `builds`, the variant their name gives): the same rules for everyone. The headless pilot, which stands for a player, spends along a build.
  13 Nov 2026 (an automatic build as an option was rejected with « Manual only »).
- Talent names are Classic's, in the game's language since issue #23 (28 Dec 2026; they stayed English until then, the dump and the client export having no French); a talent's description is generated in French from the effect the sim applies, so the text cannot disagree with the game.
  13 Nov 2026 (over 432 French names typed by hand with no source to check them, and over the client's English text).
- The small gaps the trees left are closed the way the dump and CMaNGOS say, an untalented unit's spells included: Shield Block holds its one charge (spent by a blocked blow) and Hemorrhage's extra damage is played with its 30 (a vulnerability with no charges stays shown only) (superseded 29 Nov 2026, issue #13: vulnerabilities are played); Setup's resist half, Healing Way's own cast not reading its stack, threat by school, Arcane Resilience on the total Intellect, the frame's life in a form and the level-up lines with the talents in them.
  14 Nov 2026 (issue #131, the cardinal rule: align with Classic, invent no gate). The two raid fights of the no-talent pins moved with Shield Block's charge, and a warrior tank's block is as short as Classic's.
- Frost Armor's chill is not given to Frostbite: the dump's Frostbite proc is family 3 flags 544 (Frostbolt, Cone of Cold) and Frost Armor's Chilled is flag 1048576, so Classic's data does not feed it either. `heroSheet` stays without talents where the meals and the drinks are measured against the hero's life and mana (road.ts, buffs.ts): reading the talents there would change the rest's length (a hunter's life +10 %, a shaman's mana +5 %, a druid's +16 %), a balance call left open (#131).
  14 Nov 2026.
  (Reversed the same day by issue #136, see below: meals and drinks read the talents.)
- Meals and drinks are measured against the hero's life and mana with their talents (`supplyPoints` in road.ts, `eat` in buffs.ts), as the fight unit, the player frame and the level-up lines already are.
  14 Nov 2026 (issue #136, to build). The consistent reading; a balance change, so the climb is A/B'd per seed before it ships, and adjusted only if a seed goes broke (the 50s' margin is thin).
- A creature's own `MechanicImmuneMask` (`CreatureDef.mechImmune`) refuses the auras of its mechanics as Classic does, for every creature (bosses, elites, rares and normals alike), through the immunity auras' check (`refusesAura`); the rotation does not cast a stun, fear or root at a target immune to it, as `cc` already skips an immune Polymorph target.
  14 Nov 2026 (issue #134, to build). Over honouring it for bosses only, or for fear and root only. Then measure the `dungeons` and `bosses` blocks and the raid walls (#14): stuns stop working on about half the bosses, so tank damage and interrupts move.
- The immunity checks follow `Unit.cpp` and `Creature.cpp` (issue #138, the source completed in `local/`): a refused spell-level `Mechanic` refuses the whole spell, its damage too (Gouge on a creature immune to knockout), a refused `EffectMechanic` only that effect (Frostbolt's damage lands on a creature immune to snares, Kick's interrupt does not on one immune to interrupts); the mask covers every mechanic it holds, interrupts and knockouts included, not only stuns, fears and roots.
  A school immunity spares a helpful spell only when the immunity aura is itself helpful (no heal on a party member under a creature's Banish), and a damage immunity (aura 40) refuses the damage only, not the auras.
  14 Nov 2026 (the owner, on the plan of the Immunities feature: « OK » to the whole-spell refusal, to interrupt and knockout immunity through the mask, and to the world's regeneration for the spell's own mechanic).
- A creature's `SchoolImmuneMask` (`creature_template`, 117 creatures of the world: the elementals immune to their own school, a few dragons and bosses) refuses the spells of those schools and the white blows of them, as `Creature::IsImmuneToSpell` and `IsImmuneToDamage` do.
  14 Nov 2026 (the owner, on the same plan: « Build SchoolImmuneMask now », over a separate decision issue). Fire spells do nothing to a fire elemental, Molten Core's included.
- A spell's hit roll follows `Unit::SpellHitResult`: a spell of `DmgClass` none never rolls (Kick's silence lands with the interrupt; Counterspell's, of class magic, can still be resisted), a spell marked `NO_AVOIDANCE` (Fire Nova, Magma Totem) skips the roll, one marked `ALWAYS_HIT` (the Judgements of the Crusader and of Command) has no miss chance. Shatter adds its crit only to the mage spells its `spell_affect` mask covers: a wand's shot, generic, gets none.
  14 Nov 2026 (issue #138). The source answers what the talent fixes (#123, #128) had left narrow.
- A unit stops casting into a foe's immunity (issue #139): a hostile spell is not cast at a target that would refuse it whole, or every enemy effect of it; with another living foe that would not, the spell goes to that one, else the unit holds. A creature's own masks are known at once (the data, as Polymorph's target filter); an immunity aura is noticed `reactMs` after it lands (each character's mastery), and its end wakes the other side. The same rule for the hero, the partners and enemy players; white blows go on.
  A spell is judged on what it is cast for: an interrupt on its interrupt (or silence), a stun, fear, root or polymorph with no damage of its own on that aura, anything else on all its enemy effects (Frostbolt is still cast at a creature immune to snares). An area spell is held only when no foe it would reach takes it, and is not turned elsewhere; a chain spell is judged on its first target.
  14 Nov 2026 (issue #139, decided as a task by the owner).
- A talent line no suggested build lists may push a line off a full automatic bar only if `base.json` marks it so: damage lines and cooldowns (Whirlwind, Aimed Shot, Preparation, Cold Snap, Shadowform, Cold Blood…) may, defensives and utility (Ice Block, Piercing Howl…) take only the room the other lines leave.
  14 Nov 2026 (issue #29, built). The mark applies to the role's default rotation alone (`rotationOf`), not to a build's rotation or a form's bar. Over keeping today's rule (any such line pushes the tenth off) and over « room only » for every talent line.
- Druids resurrect out of combat like the other healers, without spending the battle rez charge.
  Death punishes more: the way back to the body is slower (issue #68), and a healer who survives the fight resurrects the dead in place instead, at Classic's price: a 10 s cast a body, one at a time (Resurrection, Redemption and Ancestral Spirit; it was 1.5 s for all at once), `rezAt` 50 %, flat (no mana, no mastery). The druid's out-of-combat rez is the owner's difference with Classic, kept. No cap (`min(rezCastMs, ghostRunMs)` would be an invented gate) and no ×1.25 ghost speed (#68 decided the walking pace).
  11 Nov 2026 (issue #20 of the earlier repository, #6 here), built 30 Nov 2026 (the Game Designer on autopilot approved the plan).
  « having to play with a Healer would be nice because instead of releasing comming back to your body, you can just be resurected in place if the healer survives ».
- **The rez after a won fight is the spell** (issue #618, the owner's answers to the spec's four questions; built 26 Dec 2026), in place of the flat free 10 s and 50 % above, in the zone and in dungeons and raids, the same for the hero, partners and strangers:
  - the body rises with Classic's fixed life and mana by rank, not a percentage;
  - the druid's out-of-combat rez costs the mana of the highest Rebirth rank known and casts in 10 s;
  - a rezzer short of mana drinks first;
  - in a dungeon several rezzers cast in parallel.
  Plan choices approved with it: the mana is paid at the end of the cast; natural regeneration bounds the wait, so no limit was added; any living member who knows the line raises, not only a healer by role; a target with no mana pool rises with a full bar.
  Kept departure: pets and demons are still revived free after the fight.
- The death waits on the player: a release-spirit popup, then the ghost run (issue #224, the owner, 2026-12-04: « add more time to your death animation, instead of just respawning as a ghost instantly, have the popup asking to release spirit … with proper timer so the user can click on the button or check the death recap »; the Game Designer on autopilot approved the plan).
  - The hero lies dead 2 s, then a 15 s game-time countdown runs and the spirit is released by itself at its end. Classic's is about 6 min: a departure, for an idle game's pace (the countdown keeps running while the recap is open).
  - The death recap (the last 10 hits: who, which spell, how much, life left) is retail's feature, asked by the owner; Classic has none, so it carries no invented data: it is read from the fight's own records.
  - A dungeon or raid wipe uses the same single beat (`deadMs` retired): one ghost for the group, so the group waits on the hero's release.
  - A healer raising the hero shows its cast and never releases by itself; « Libérer l'esprit » still works there.
  - A hidden tab releases at once, and so does the autopilot (away, headless, balance): « an idle game never stalls », and the climb pays one tick, not the 17 s a watching player pays.
  - The popup sits in the client's StaticPopup slot (top centre), the recap pane below it, off the quest tracker.
- A fleeing monster may come back with reinforcements, by chance: positions are not modelled, so a roll decides whether it returns with none, one or more monsters.
  A fleer killed before it leaves the visible battlefield rolls nothing: the time it takes to walk off screen is the window to kill it.
  The Warlock's Fear comes after, on top of it.
  It extends the v107 flee (a 10 s run with no call for help, `docs/sim/combat-casts.md`).
  12 Nov 2026 (issue #56, to build), split on 30 Nov 2026 (the owner): the fleeing monster is issue #10, Fear is #139. Built 30 Nov 2026 as an abstraction of Classic's flee-for-assistance, for lack of positions: `escapeMs` 3000 (the window to kill it), `reinforce` [50, 35, 15] (none, one, two, on a `Rng.branch`), the fleer unhittable while away and back at `fleeMs` (10 s) with its own kind at its level, a rare alone, no cap. The wording of the chat line (« revient avec du renfort (n) ») is the planner's.
  « Once this is done, you can easily implement Fear ».
  - **Every fear on a monster makes it run** (2026-11-30, #10's question 3, accepted by the owner): Fear, Psychic Scream and later Intimidating Shout, each feared monster with #10's window and its own roll, for the aura's length, with no `fled`. A fear on the party or an enemy player stays a hold. Issue #139.
  - **When the warlock casts Fear** (2026-11-30, #10's question 4): the `fear` condition, shaped like Polymorph's `cc`: two or more monsters alive, no tank in the party (the owner's choice for the AI, not a Classic rule), on the strongest monster that is not the focus, not feared, not fear-immune; one Fear up at a time; partners and enemy-player warlocks too. Fear 5782, 6213, 6215 (levels 8, 32, 56) come with the batch's re-import.
  - **Fear takes Death Coil's slot** (the Game Designer on autopilot, #10, 2026-11-30): in the warlock's default rotation and each suggested build; Death Coil moves just after Shadow Bolt, still placeable by hand. Below level 8 or before the import Fear is unknown. Imported on 2026-12-02: a suggested build keeps Death Coil as its eleventh line, which the bar of ten cuts, and the default rotation, which the validator holds to ten lines, drops it.
  - **Rejected, left out:** fear-kiting a lone monster under DoTs, and Howl of Terror: each would be its own issue.
- The healing potion can be drunk by hand (a right click on it, the `drinkPotion` command), in a fight or, hurt, out of one; the automatic drink under 20 % stays and the two share the 2 min cooldown.
  13 Nov 2026 (issue #104, built). « To be more involved in the fights »; an idle game must survive without the player, so the automatic drink stays; no balance change, the headless runs never send the command.
- Hands-on fights (issue #483, part of #480; the owner, 2026-12-16: « it realy need more involvment on the player even for an idle »): a click on a foe's cast bar makes the hero interrupt it now, instead of after its Maîtrise reaction (`reactMs`), and the emergency cooldowns (Lay on Hands, Shield Wall, Evasion, Ice Block, Innervate…) glow on the action bar and are cast by a click. Each is a journaled command. The automatic play stays when nobody clicks, the emergency cooldowns at a later threshold than an alert player would pick, so a present player comes out a bit ahead without an idle one being punished (the vision's « active play rewarded without punishing idle »).
  16 Dec 2026 (issue #483, to build).
  Decisions of the build (issue #483, 2026-12-18): the click is earlier and the automatic thresholds stay. Only the present player's hero skips `reactMs`, because the player is there: mates, pets and enemy players keep their Maîtrise. A click on a cooldown is refused with a red line, never queued. Spell names stay English (« Clic : Kick »), as the game names spells as the dump does. Battlegrounds are out, as for the potion. The emergency list is the rotation's own `defensive`, `protect` and `manaGift` lines, with no second table; the glow is a cue, not a gate (a click before the glow still casts).
- The hunter pet's and the demons' missing abilities come from the dump, in this order: Bite and Claw for the hunter's pet by family (the `petSpells` path), Feign Death for the hunter at 30 (a threat drop; the pet or the tank takes the monster back), then the warlock's demons' Sacrifice (Voidwalker) and Devour Magic (Felhunter).
  The pet shows in Town and at the inn, hidden in flight and back on landing; Travel Form uses the client's display id (918; 632 in 1.12's DBC is the same model).
  13 Nov 2026 (issue #53, to build).
  Nothing invented: all from the dump's data.
  Settled in the plan (16 Nov 2026, « OK with all recommendations »):
  - Bite goes to all five starter beasts and Claw to the bear, the cat and the raptor (the client's `SkillLineAbility`: the wolf and tallstrider lines have no Claw); a rank is the highest the owner's level allows, as Growl's (the dump has no pet-trainer rows past Growl 2).
  - Feign Death was already built (8 Nov 2026, `dropThreat`); it is only checked with the pet taking the monster back.
  - An idle Voidwalker presses Sacrifice (a player's button: the dump flags it `NO_AUTOCAST_AI`) when its warlock is under the Power Word: Shield threshold and a monster is hitting the warlock, never while it still holds every monster; it dies and is summoned again after the fight.
  - Devour Magic plays as CMaNGOS's pet AI autocasts it: on the Felhunter's victim, one magic buff off the enemy, then the core's companion heal on the Felhunter; rank 1 (no teach spell in the dump) is pinned.
  - Every pet shows in Town and at the inn (the hunter's beast, the demon, the partners' pets) and comes along on the hearthstone.
- The hunter pet's invented built-in taunt (every 5 s, `closeMs` 2 s) goes: Growl plays as the dump has it, threat only; the route estimate gives a tank pet its share of a monster's blows instead of the hero taking them all.
  13 Nov 2026 (issue #54, to build).
  Measure the hunter's climb before and after (monsters hit by Multi-Shot come to the hunter more often).
- The leftovers of v57's stances and utilities follow Classic: Berserker Stance from 30 is a DPS warrior's group default (Battle Stance stays the solo default); Ambush needs a dagger in the main hand; form changes on the road pay their mana and global cooldown; utilities (conjuring, Life Tap) are also played between dungeon pulls; the warlock's estimate 50 % off is a bug to fix; a stance cast pending at a reload is re-queued at load.
  The corrupted hunter pet model is a bug; the hunter is re-measured after #53 and #54 before any tuning; the summon target stays the restock count.
  13 Nov 2026 (issue #55, to build).
  Settled in the plan (16 Nov 2026, « OK with all recommendations »):
  - Battle Stance solo for a DPS warrior too (the code had Berserker as its solo default); Berserker from 30 in a group.
  - The dagger: every class spell whose dump weapon mask is the dagger (Ambush, Backstab) is skipped without one in the main hand, for everyone, as Shield Bash is without a shield.
  - The road shifts: at each walk a druid casts Travel Form and a hunter Aspect of the Cheetah, paid (mana, 1.5 s global cooldown), and the fight posture is cast again on arrival, paid; a shift the mana could not follow with the re-cast is skipped (nobody drinks to travel); partners walk at the group's pace and do not shift.
    Then only when it pays (16 Nov 2026, the owner, « Only when it pays », issue #55): a shift is cast only when the walk it shortens saves more than the global cooldowns it costs, as a player would judge it; on a 40-yard step a druid in a form and a hunter with an aspect walk on foot (3 s of cooldowns for 1.6 or 1.3 s saved), a druid with no form shifts.
  - The utilities at a dungeon's breaks are the hero's (partners have none).
  - The reload saves the posture in effect and a fallen demon in the outing; a differing wanted posture is queued again at load, with no chat line.
  - The warlock's estimate 50 % off was already fixed (7 Nov 2026; within about 12 % of the engine's time to kill); the low-level Imp's share of the blows is #62's.
- The rogue's other poisons (Crippling, Mind-numbing, Wound) join the « Poisons » tab as trainer spells; Polymorph against a player follows Classic (15 s at most, diminishing returns per category: full, ½, ¼, immune, reset after 15 s without one); area spells hold while a monster of the fight is polymorphed.
  The talent-tied spells (Aimed Shot, Mortal Strike, Bloodthirst, Shield Slam, Mana Tide Totem) and the « Talents » button wait for Classic's talent trees (#1).
  13 Nov 2026 (issue #57, to build).
  Built (issue #11): only Polymorph's category is registered for diminishing returns (stuns, fears and roots keep their durations); a player's pets are not sheep targets in PvP; a running channel is stopped before a tick that would reach a sheep, and the sheep avoids a fire totem's reach (a player cannot hold a totem's pulse); the cast speed below zero multiplies the cast time as CMaNGOS does (×(1+|n|/100)).
- Class balance at 60: Classic fixes now, pure number tuning waits for #1's talent trees (which re-tune every class).
  The warrior's DPS rotation gets Rend and Whirlwind (in Berserker Stance); the DPS shaman fights in melee with a weapon imbue and shocks; the warlock solo opens with curses, Corruption and Drain Life before Shadow Bolt (Shadow Bolt first in a group, as now); procedural wands each get a school from their base.
  The rogue's +26-31 % from poison is kept until #1; mage and shaman are reviewed with #1's re-tune.
  13 Nov 2026 (issue #58).
  Built (issue #12, 2026-11-30): the warrior's DPS builds cast Rend (Cleave drops to the 11th line); a solo warlock channels Drain Life; a procedural wand's school comes from its name's hash; the DPS shaman fights in melee as « Amélioration », with Flame Shock and Earth Shock (damage when no foe casts, an interrupt first) and one Enhancement build with melee weights (the owner accepted these four recommendations on 2026-11-30). Not built: the rogue's poison and the mage and shaman review, which wait for #1's talent trees; the Elemental build is gone until then.
- The DPS shaman pulls with Lightning Bolt: it is the second line of his bar from level 1, cast at a foe no blow has reached yet and never once the melee has begun, for the hero, the partners and the enemy players alike (the healer's bolt stays a filler).
  The owner asked « Why doesn't the Shaman start with Lightning Bolt ? » and chose « Pull only » over a plain last-line filler (level 1 +54 %, but -3 to -7 % in a group from level 10 and Stormstrike cast half as often, which is why #12 took the bolt off) and over a filler for levels 1-3 alone (an invented gate).
  A bolt a player places by hand on a DPS shaman's bar follows the same rule.
  18 Dec 2026 (issue #492, built).
- Totems and vulnerabilities: the `damageTakenFlat` vulnerabilities (Mark of Flames, Flame Buffet, Judgement of the Crusader…) are activated, A/B'd on the dungeons and raids, and the creatures whose effects stay display-only are listed; Fire Nova Totem follows the dump's spell (one explosion, its threat); a monster hitting Stoneclaw Totem walks to it; the water totem's placement behind the shaman is fixed; a dungeon e2e spec checks the totems on screen.
  Two shamans' same-totem auras do not stack (Classic's rule: the stronger applies, and a blocked weaker one comes back when the stronger totem goes).
  Built 29 Nov 2026 (issue #13).
  Origin: 13 Nov 2026 (issue #59 of the earlier repository, now #13).
- A partner casts their form or stance for real when they join (the hero's cast: its time, its mana, the global cooldown) and keeps it after, as the hero does.
  13 Nov 2026 (issue #61, to build).
  Settled in the plan (16 Nov 2026, « OK with all recommendations »): in a zone the join cast is a real cast phase (the group waits, the cast pose shows; a warlock partner's first demon is a real 10 s summon); in a dungeon it plays during the partner's arrival; the dungeon's free floor before a pull (90 % life and mana) is #63's and stays.
  « a non player should act as a player, with same costs and no non player specific rules ».
- Reaction times from Maîtrise stay as they are (≈ 950 ms at 1, 600 ms at 50, ≈ 310 ms at 90, floor 250 ms); the party's area spells skip foes standing at range around the caster and hit them once they come into melee, as in Classic; the low-level warlock's estimate gives a rough share of the monster's blows to the Imp (consistent with #54 and #55).
  Dropped from the list: other creatures' EventAI (done on 7 Nov, after a check that no creature with EventAI casts is left out), `spellK` (1 since 7 Nov), more distinct miner and crafting rows (untraceable).
  13 Nov 2026 (issue #62, to build).
- Combat details from v56 and v84: the crit curve per level is replaced by the client's own crit/agility tables; the mage has Fireball rank 1 from level 1 (a bug); the render shows a cast ending or breaking and the turn to a new target; the rez after a won fight costs its mana and cast time; a partner eats and drinks from their own stock (at no cost to the player) and a heal between fights costs its mana.
  13 Nov 2026 (issue #63, to build).
  Two of them follow #61's rule: « a non player should act as a player, with same costs and no non player specific rules ».
- Battle rez details: a druid holding a monster's threat does not cast Rebirth (an off-tank or a druid without aggro still does); the 50 % thresholds are gone (already, with the Tank > Healer > DPS order); the 30 min cooldown and Soulstone duration stay the dump's; a stranger met in the finder arrives with their battle rez ready, as a Classic pick-up player.
  13 Nov 2026 (issue #64, built).
  Reverses the uniform draw over the cooldown (« Yes make it randomized », 4 Nov 2026); measure the dungeons' wipes and rezzes before and after.
- The fight follows what the server does where the raid walls' diagnosis found it differs (issue #14), for every fight, not only raids:
  - the forms and stances apply their passive spells as CMaNGOS casts them (`HandleShapeshiftBoosts`: Dire Bear's +360 % item armor, +1,240 life and +180 attack power, Cat Form's attack power, the stances' threat), in place of the hand-written stance numbers;
  - a creature's melee is its dump damage (`MinMeleeDmg`/`MaxMeleeDmg` already hold its attack power over its swing time) × its multiplier, its attack power counted once;
  - a cone reaches by its `spell_cone` angle: in front, the victim and the tanks holding the caster; behind (a negative angle: Tail Sweep, Tail Lash), the melee but the victim; an area around a creature reaches the ranged only from 30 yd (they stand at their spells' range);
  - an off-tank taunts only a foe that is loose on someone who is no tank;
  - a periodic trigger is cast from the aura's holder, its hostility the original caster's (`Aura::TriggerSpell`);
  - EventAI's set-mana line and the power drain and burn effects are played (the Obsidian Eradicator and Nullifier start empty and fill by draining);
  - a raid boss fight ends on deaths or the boss's own berserk, not at the dungeon's 5-minute cut;
  - Tranquilizing Shot (taught to raiding hunters by a Molten Core book) removes a foe's Enrage;
  - a cast capped at N targets picks them at random;
  - in a raid a party effect (Prayer of Healing, shouts, auras, totems) reaches the caster's group of five, the raid's own groups (issue #156).
  The healers' behaviour (seeing incoming heals, no damage filler in a raid) is left as it is: measured to change little.
  15 Nov 2026 (issues #14, #156; built in the raid walls feature).
  « OK with the recommendations, but create an issue on Party effects in raid, but fix it in this branch ».
- The boss casts of issue #111: the disarms (Lash 6608, Dropped Weapon 23365) as the `disarm` aura, the creatures' summons (Frost Spectres, Shardlings, Ouro's Mounds) as adds that join the fight, Hate to Zero (threat to 0) and Net Guard (threat halved) as their scripts say, Baron Geddon's Inferno with its eight ticks (500 to 5,000); Heated Blade DND 22904 (an object) is not played.
  15 Nov 2026 (issue #111, built in the raid walls feature).
- A damage dealer minds its threat, as Classic's players did with a threat meter, the hero and every partner alike: at the pull it waits for the tank before its first blow, for a delay its Maîtrise sets (the better the player, the longer it lets the tank build threat; no roll, a pure function of Maîtrise), and after it eases off when its threat on the tank's foe nears the tank's, keeping under a cap of the tank's threat that is tighter the higher its Maîtrise, so a poor player still pulls a boss now and then.
  It applies wherever a living tank (a tank partner or a tank pet) is in the party with the damage dealer, a damage pet minding with its owner's Maîtrise; never in PvP or on the training dummy, and never to a healer or a tank.
  Until then a damage dealer never held back (only Feint and Feign Death shed threat): the tank opened at 1 threat, and bosses walked off the tank onto damage dealers and healers (Gehennas's melee: 28-36k on damage dealers against 8-10k on tanks; a warrior tank losing the boss lost his rage too), the main wall of Gehennas, Shazzrah, The Beast, Drakkisath, Anub'Rekhan.
  24 Nov 2026 (the boss walls investigation, in session).
  « Wait + cap, by Maîtrise ».
  A tank pet counts as that tank only against an elite or a rare (they hit harder: the hunter lets the beast build threat first); against an ordinary monster the pet classes' solo play is unchanged (with it counted everywhere a lone hunter or warlock killed 25-45 % slower, held back by their own pet).
  « tankPets off, or maybe just enabled on solo vs Elites/Rares since they pack more punch ».
  A tank also keeps casting the spells that carry flat threat (Sunder Armor) as its filler once the debuff is full, as Classic's tanks did, and a damage dealer holds back only on a foe that is attacking a tank: measured, the cap alone starved the groups' damage (the tank used ~10 of ~20 global cooldowns in 30 s, its Sunder waiting for its 5 stacks to run down).
- **A root holds for real** (issue #246, 2026-11-26, plan approved by the owner): a monster or a party member under a `root` aura does not walk.
  It strikes (white blows and melee spells) only a unit already at it, and goes on casting, as Classic's rooted mobs did: a rooted caster out of reach of its victim stays at range and casts, a rooted melee mob cannot reach a caster standing back.
  Damage breaks a root only when the spell carries the dump's flag (`AuraInterruptFlags & 2`, `breaksOnDamage`: Miring Mud alone among the world's 72); Frost Nova (122) and Entangling Roots (339) hold their full duration, with no chance roll (CMaNGOS `Unit::DealDamage` removes the flagged auras only).
  Same rule for the party (a netted hero cannot reach a thrower; a root stops movement only, so a rooted unit strikes whoever stands in its melee reach: the party's side reads « any foe in melee mode that has closed on the party », a monster's, which swings only at its own victim, « its victim, if the victim stands at it »; a foe in ranged mode or still walking to a victim at range (`walkInMs`) is out of reach: the owner, 2026-11-26).
  A rooted monster whose victim is out of reach strikes the living party unit at it with the most threat (`reachTarget`), as CMaNGOS's target selection does (issue #42, spec approved by the owner 2026-11-27, plan approved by the Game Designer (autopilot) 2026-11-29, option A): the victim is kept and the turned blow is only a swing target, so a root does not undo the tank's threat work; its melee spells follow the same target, and with nobody at it the monster idles.
  The druid learns Entangling Roots (« Sarments »); Nature's Grasp's French name, which held Entangling Roots', is « Emprise de la nature ».
  Measured on the climb: no move beyond the noise on pace, the warrior (-12.6 % kills at 29) and druid (-4.6 %) pay the Net of the Bluegill Raiders, the Classic rule working.

- A battleground's fights are real engine fights under `versus`, for both sides (#240, plan of 2026-12-05): targeting by the enemy players' rule, threat tallied both ways, no battle rez, Soulstone or threat-shed. Why: spike 2 measured the party side winning 62-68 % of even 5 against 5 fights, the hero always on it (a hidden presence bonus, rejected); with `versus` 44-50 %. Off outside a match, so the road's PvP and the climb do not move. Open: Classic gives both sides battle rez and Soulstone; unmeasured, it could tip the fights.
- **Hunter pets: Classic's taming and stable** (2026-12-08, issue #225): the Game Designer on the owner's behalf (autopilot), confirmed by the owner (« The autopilot's answers (Classic's taming, the stable) override the spec's menu pick »). A hunter from level 10 tames any `tame` creature of his zone at or below his level (a 20 s channel out of a fight), the 17 families bring their lines and modifiers from the world, a tamed pet earns kill XP at 0.05 of the hero's rate and never passes him, a 2-slot stable (5 s, then 5 g) sits in the existing « Écuries » tab with no eleventh tab, existing hunters keep their race beast, and partners' and enemies' pets are the name's hash over their zone's tameables at their own level. Nothing is tuned; the balance is measured (`docs/design/balance.md`).

- **Spell pushback** (issue #579): a hit taken while casting delays a player's cast and shortens their channel, as in Classic, with CMaNGOS's numbers; the resist talents and auras work (owner, 22 Dec 2026: « when a mob is fighting you it's not decasting your spell casting bar as it should »).
  Players only (the hero, mates, enemy players), never monsters, pets or totems: the issue's « casting monsters » is read as Classic does it (`Spell::Delayed` returns for any other caster). A wish for pushable monsters is a new `decision` issue. (Game Designer, autopilot, #579)
  The numbers (issue #604, read in CMaNGOS's source, which wins over #579's recalled 500 ms and 25 %): 1000, 800, 600, 400, 200 ms for a cast's or a channel's 1st to 5th pushback, then 200 ms; the resist is a chance to ignore the hit, rolled on a side stream of the fight.
  A delayed cast never has more left than its full time (`until` ≤ now + full, the core's `m_timer` ≤ `m_casttime`); no cap on the number of hits, no mastery. (Game Designer, autopilot, #579)

## Rejected

- Shatter on a wand blow: left as it is (spells only, the table asks for no spell for a wand's shot). The server's script (`ShatterMage`, `OnCritChanceCalculate`) is on disk but the code that calls it (`Unit.cpp`) is not, so whether the wand's shot, a spell of the dump, reads the +crit against a frozen target cannot be told from the source; nothing is invented. 14 Nov 2026 (issue #128). (Reversed by issue #138: `Unit.cpp` is on disk now, and the aura reaches only the spells of its `spell_affect` mask: a wand's shot, family 0, gets nothing, as the game already had it.)
- Improved Weapon Totems on the shaman's own Windfury and Flametongue Weapons (the dump's masks 8388608 and 2097152 are theirs, so the server's data would apply it): the talent says totems, the source's explicit code is for the totems' enchant, and Elemental Weapons already has the imbues. 14 Nov 2026 (issue #126).
- A Flametongue Weapon or Frostbrand Weapon line, to give Elemental Weapons' third effect a spell: the class has Rockbiter and Windfury Weapon in this game, and a line is a feature of its own. 14 Nov 2026 (issue #126).

- A "Rotation" list with arrows, or drag and drop, to order the spells.
  Why: the bar is the rotation. 31 Oct 2026.
- Fighting with melee only at first, with monsters not casting.
  31 Oct 2026.
- A "Compétences" tab on the character sheet or a separate information window for K.
  Why: the existing spellbook on K and P, reworked. 1 Nov 2026.
- Instant stance-taking with a chat line.
  Why: the owner wants the real incantation, the hero stopped on the cast bar. 1 Nov 2026.
- Per-spell condition thresholds adjustable in the spellbook.
  Why: conditions are built in and shown, the bar stays the only lever. 1 Nov 2026.
- Importing only the pet's Firebolt rank 1.
  Why: the real abilities by rank are imported. 1 Nov 2026.
- Totems chosen on the bar, free totems, real casts at the start of the fight, fragile totems, importing more totems later, and exporting by the file path cited in the request.
  Rejected 3 Nov 2026.
- A resurrection cast by any healer, one battle rez per fight, and real-time cooldowns.
  Rejected 3-4 Nov 2026.
- A hunter pet that is only drawn, the hunter's life standing for both.
  Why: the owner chose a real tank in the simulation. 31 Oct 2026.
- A rule by numbers for the fights away from the hero in a battleground (the kill-draws rule), a class × level table, or a flat side constant.
  Why: spike 1 (#240): the kill-draws rule named the engine's winner in 67 % of skirmishes (76 % with a side fudge), under the 80 % bar; the table is ≈ 500 invented numbers; a 5 against 5 engine fight costs only 8-15 ms. Every fight is a real engine fight, at most 5 a side. 5 Dec 2026 (issue #240).
