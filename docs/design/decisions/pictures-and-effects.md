# Pictures and effects

Part of the design docs (docs/design.md).

## Decided

- Item icons come from the owner's own client (`interface/icons` exported with wow.export), sorted and pixelized automatically, never picked one by one.
  21 Oct 2026.
  (The private "pack" mechanism itself was replaced on 24 Oct: one world and one look.)
- The backgrounds change with the zone: colours from the thumbnails, biomes (trees, firs, dead trees, palms, rocks and mesas, dunes, meadow) and decor (snow, embers, mist, fireflies).
  22 Oct 2026.
- The road draws the zone under the hero's place in the world, not the zone the sim keeps the hero in: « nothing would be tied directly to zeplin or flight. it would just draw "dynamicaly" based on the player zone's position ».
  Two zones blend at a border, « by changing progressively the assets used and the terain colors »: the border enters from the right and goes by with the road, the two zones dithered in a band; a jump of the place dithers the whole scene over a second.
  The sea and the capitals keep the zone drawn last.
  The minimap's title names the zone the road draws (the owner, asked whether it should follow: « Yes »).
  The minimap's picture and arrow follow it too, and crossing a border on foot plays the zone's title card, as in WoW (the owner, asked both: « Yes for both »); a trip's destination keeps its card at the arrival.
  16 Dec 2026 (issue #475, to build).
- Rule for staging: nothing is changed in the simulation, its draws, its pace or the save to make the fights readable; hits and numbers are staged from the fight clock and the real life lost.
  22-23 Oct 2026.
- The group walks on the road: the scenery scrolls in layers (sky fixed, far x0.25, trees and rocks x0.6, ground in three bands), at the monster's approach speed, so a monster advancing at that speed stays still on the ground; the group stops about 50 px from the fight and the monster charges the rest, like a WoW pull; bodies, quest giver and chest stay behind and fade.
  23 Oct 2026.
  The pace does not change, everything is in the drawing.
  « un pull de WoW ».
- Floating damage numbers use the client's Skurri font as text laid over the scene (sharp at every screen size, outlined in black); sparks stay on the canvas.
  25 Oct 2026.
  Claude had first left them as canvas pixel numbers; the owner: « Didn't you miss the floating damage text ? ».
- When a group member leaves, he salutes, casts his hearthstone and disappears; a stranger who joins walks to his place from where he waited on the road.
  27 Oct 2026 (v43).
- Characters and creatures are the client's 3D models baked offline into pixel sheets, not rendered live: `npm run bake:models` (three.js in headless Chromium, software render, byte-identical bakes, an orthographic camera with a common scale so a murloc stays small beside a troll, one pixelizer pass per sheet).
  28-30 Oct 2026 (v51).
  Why: live three.js would have reversed "no WebGL" and shipped raw models for the same pixels at this size.
  Choices: a trial of three models first; the hero keeps the look in `heroes.json` with the class's starting weapon baked in hand; creatures are baked at the client's `CreatureModelScale` (about 12 px per unit, a human about 26 px, the scene's size of before, not 64 px characters); elites and bosses at their client size, the skull, the elite frame and the names say the rank; models too large are shrunk to fit 192 px (Onyxia 20 %); one display per creature, the first of the dump.
  « Yes, then replace the assets by the new baked ones ».
- Sheets are committed as indexed PNGs in `src/assets/sheets/` (the rule "only the two JSON files are versioned" changes); a hero of a pair Classic lacks (an old save) stays painted, and a creature whose sheet is still loading is skipped rather than drawn with a stand-in.
  30 Oct 2026.
- The bake is driven from the repo: wow.export 0.2.19 is cloned into `local/wow.export/` and run on the NW.js SDK with its own profile, driven by an injected script (`npm run bake:export`); the workshop's bake panel (dev only) edits a hero's look and re-exports or re-bakes sheets; monsters are chosen among the game's own creatures.
  30 Oct 2026.
  The owner chose to clone wow.export from GitHub rather than copy the installed app, and the workshop to trigger exports and bakes.
- The druid's forms, the mounts and the flight masters' flyers are baked too, and the hero is baked on his mount (one sheet per hero and mount): the form in combat, the hero in the saddle on the road, the mount at the stable, the flyer on the perch, in flight and over the map.
  The flyer is the real beast of each flight master, from the client's `TaxiNodes` (gryphon and hippogryph for the Alliance, wind rider and bat for the Horde); a zone without a flight master of the hero's side takes the nearest of the same continent; the rider's weapons are stowed.
  31 Oct 2026 (v52).
- The town's people, the quest giver and the escortee are baked as generic characters per role x race x sex in a tenue of the client's items, the race drawn from the real people of the zone (the import counts the dump's service NPCs by race per zone and side), neutral towns in goblins (ninth NPC race), the quest giver with his real race when the dump gives it.
  31 Oct 2026 (v54).
  The owner chose generic baked characters rather than the real NPCs of each town (Farley, Grosk…), which meant more import and about 400 sheets and no registrar or emissary outside the capitals.
  Troll rule for any generated look: hairstyle >= 2 and tusks >= 6 (the first hairstyle leaves a troll without the top of the skull).
- The Town's people, their looks and their trainer (2026-11-30, the owner, #8): the outfits (`tools/bake-models/npc-outfits.ts`) are kept as they are; the female troll look is settled by `LOOK_RULES[16]` (`tools/bake-models/looks.ts`), the heads being complete (spike 1);
  the class trainer takes the zone's race (`zoneRace`, key `<zone>:trainer`) when that race plays the hero's class, else today's `mateLook` pick (`trainerLook` in `render/inn-scene.ts`, a picture choice only: no sim path, no balance block).
- Animations play at the client's real rhythm: the bake reads each clip's duration and speed (`timing.json`), legs follow the road with the real stride; the hero runs on the road (WoW's run is about 6 m/s) while creatures keep their walk; heroes are baked at their race's client scale (tauren x1.35, taurène x1.25, gnomes x1.15).
  31 Oct 2026.
  « some animations (mostly moving) are run too fast ».
  A "Stonelash Pincer bigger than the troll" was the client's own size (x1.6 scorpid), not an error; the game resizes nothing.
- Spell effects are drawn by family x school plus the spell's icon, never one effect per spell: a family (bolt, shot, strike, lightning, sky, afflict, drain, stream, rain, nova, heal, ward, buff, slash, proc) read from the damage class, the effects, the channel and the missile speed, one drawing per family in the school's six tones, and the spell's 12x12 icon that springs from the hand (and lands on the target for a debuff).
  A spell has a missile if `spell_template.Speed` says so (imported as `SpellDef.speed`), otherwise it strikes in place.
  1 Nov 2026.
  « Frankly I feel like one effect per skill would be too much of a hastle and not worth the effort, Famillies x schools + icon is better I think let's implement it ».
- The effects are pixelfx's (the pixel-art effect library), replacing every drawing of `spell-art.ts`, the level-up, the hearthstone and the resurrection; the rule families x schools + icon stays, with one by-line exception (the Judgement hammer, dropped on 24 Nov 2026: see the paladin's spells below); direct heals lose their beam since Classic has none.
  2 Nov 2026 (v64).
  « The new effects are perfect ! Could you implement them and do the rest of the other effects ? »
  Effects live in real time at min(speed, 2).
- The level-up is the client's LevelUp effect redrawn in pixels (a column of golden light, the ring, spirals, stars), a « Tu as atteint le / Niveau N » card with the gains, the XP bar flash, and the client's system lines (« Tu gagnes X points de vie et Y points de mana »).
  1 Nov 2026 (v60).
- A dungeon pull shows each monster with its own creature's model; the target frame shows the monster in front, never « Mangy Wolf (x3) »; a creature that is only a weapon on an invisible stalker model (Naxxramas' Unholy Axe) is baked with its weapon hung on the model's attachment.
  1 Nov 2026.
  « display 3 times the mobs or proper variants of packs if dungeon ».
- The town is built from the client's WMO buildings and doodads (stall, tent, well, cart, lamps, perch, and the shop signs), baked from the side, the face with the door, seen from street level with roofs cut by the top of the image; the style follows the race that serves the hero's side in the zone (`townRaces[side]`); buildings at 0.6 x the heroes' scale (the client's doors are too large for its people) while handled furniture (anvil, well, cart, fence, lamp, posts) stays at scale; the anvil is the client's.
  2-3 Nov 2026 (v69).
  « Can you do side on, and use proper scale not a smaller version »; « It looks like you can fit 3 undead in the Inn's doorway ».
  No drawn façade remains.
- The backdrop vegetation is the zone's own doodads from the client (trees, bushes, rocks, cacti, grass from `world/nodxt/detail` by zone prefix), each baked under 3 angles, trees at 3 sizes, a tint per zone over all of it, grass tufts at the road's edge, and the foreground sorted by feet with characters and totems.
  3 Nov 2026 (v73-v74). 38 sets for 40 zones; sky, far hills, ground and animated decor remain painted.
  « you should respect the Z index, as some stone are being covered by totems or player ».
- The login screen has a real portal: a green swirling void in the Dark Portal's arch (pixelfx `arcane/void-gate`, synced into the game), covering the view on the mountains.
  3 Nov 2026.
- Creation uses the same race scene as the character select (`GlueScene`), the client's buttons, panels and tooltip border; the drawn clearing is removed.
  3 Nov 2026 (v80).
  « can you use the same background asset as on the character selection one for concistancy ».
- Dungeon and raid fights happen in their own decor: the interior instances (no sky, no trees) use the client's real wall and floor textures as pixelized tiles with the instance's props, a decor per instance (a wing each for Scarlet Monastery, Dire Maul, Blackrock Spire; Maraudon, one dungeon since 2026-11-23, in its inner wing's), pieces chosen by hand from what each map really places.
  4 Nov 2026 (v89).
  « for dungeon and raid import the proper elements to really recognise where the fights are happening ».
  Foreground props too (barrels, carts, stone spikes) and small animated details (glowing lava puddles, drips).
- Floors use the Adventure road's painter style for every interior, in the colours of the real floor texture, « for consistency with Adventure ».
  4 Nov 2026.
  What is lost: Dire Maul's marble, Blackwing Lair's slabs; the wall and props carry the place's identity.
- Mining uses a real pickaxe (the client's `miningpick_spellobject.m2` in the right hand during `EmoteWork`); gathering and opening a chest are on the knee (`KneelLoop`).
  7 Nov 2026.
- The fight is centred and arrivals come with the ground from past the right edge: monsters, enemy players, the quest giver and the ender, a stranger and the dungeon patrol stand on the road out of sight and the road brings them in whole at its own pace; the monster charges its last steps as before, the giver waits without moving; the adventurer who invites strolls in at half the road's pace; what the group leaves behind (giver, open chest, node, a stranger who walks off) stays on the ground and goes out past the left edge, never faded inside the view.
  10 Nov 2026 (v119), amended 26 Nov 2026 (issue #252).
  v119: « the fight don't happen in the middle of the screen but in the side […] sprinting to come into view, which feels weird »; the owner: « déjà sur la route ».
  #252, the owner, 2026-11-25: « some mobs, quest givers, nodes, are appearing and disappearing IN the screenview ? they should come from the side and not appear/disappear in plain sight ».
  Why: v119's fade-in was meant to happen off screen; at 21:9 (504 px) the pack's start (`mobStartX` 396), the giver's spot and a node's look-ahead are inside the view, so it happened in plain sight.
  The sprint stays rejected (a pack never covers ground faster than the road).
  How: the sim forecasts the pack and the stranger without a draw (`foreseePack`, `foreseeStranger` on a copy of the zone stream), so the render places them on the ground before the walk that leads to them; the turn-in walks the group to the ender (render only).
  What keeps a fade: something already in view on the first frame (page opened, tab restored, a guess that jumped), a walk skipped by a long loot window, an ambush on a group standing still, a pack whose forecast missed (the group changed during the walk).
  Corpses keep their timed despawn (Classic's do).
  Rejected: moving `mobStartX` past the widest view (option 2): it lengthens every pull's approach by about 2 s and moves the climb.
- An enemy player who hides (a rogue in Stealth, a druid in Prowl) is not drawn until their opener: no body, shadow, plate, target frame or combo points; the party's own stealthers stay see-through.
  26 Nov 2026 (issue #253).
  2026-11-25, the owner: « PvP rogue from another faction should come hidden to the player at first since they are invisible ».
  Classic: your party sees you stealthed, half transparent; an enemy doesn't.
  « Same rules for everyone » is about how they fight, not about what the hero's side sees.
  They appear where the choreography stands them at their first `cast` or blow, with no unstealth effect (pixelfx has none that fits: `fade.js` is the priest's Fade), as in the client.
- The level-up keeps the pixelfx effect and Classic's title popup, and announces the new spells the trainer now teaches, with their icons, a « new » mark and a tooltip on hover.
  12 Nov 2026 (issue #88, built).
  « Announce the master's new spells in it with the Icons, and "new" mention, make them hoverable ».
- One sheet per distinct **look** (display + main hand + off hand), not per display: each creature carries all its client models (`displays`, ModelId1–4) and its weapons (`equip`, `creature_equip_template`) in `world.json`, and the scene shows each foe in one of its looks.
  A look with no weapon keeps the sheet `<display>`, one with weapons is `<display>.<mh>.<oh>` (0 for an empty hand).
  Every model is shown, picked on screen from a hash of the encounter and the foe's slot (no `Rng` stream, sim and save untouched); no ranged weapon (`equipentry3`); the sheets may grow, and the local count stops above 4,500 monster sheets (2× today) for the owner.
  Only the template's equipment is read, not a spawn's own `creature.equipment_id`.
  The owner accepted the four recommendations, 30 Nov 2026 (issue #19, built but for the local import and bake).
  « support more variety in mobs (color, skins, weapon, ect...) ».
- A distant landscape baked from a WMO behind a zone's trees, Zul'Gurub's ziggurat first.
  12 Nov 2026 (issue #86).
  « Yes let's add it ».
  Made precise on 16 Nov 2026 (issue #86, built), « OK with all recommendations »: the instances' scenes only, not the zone's road (Stranglethorn's road would show the ziggurat from every quest);
  the three outdoor instances with a landmark, Zul'Gurub (`zulgurub_ziggurat.wmo`, side-on, about 96 px), the Scarlet Monastery's Graveyard (`monestary_cathedral.wmo` with its pines, about 90 px) and the Ruins of Ahn'Qiraj (`ahn_qiraj_facade.wmo`, the Temple's dome, about 50 px; on the screenshots the whole façade, its dome on its walls, 90 px, once its lower half was no longer cut away), not Zul'Farrak (its pyramid is terrain);
  on the far layer behind the trees, with no clearing cut in them; a `far` piece of the instance's flora set, not a new folder.
- Lasting marks on the body for DoTs and HoTs (Rejuvenation…) and for visible spells such as Hunter's Mark or Fear, from the aura's gain to its fade.
  12 Nov 2026 (issue #87, built).
  « Add lasting marks of DoTs and HoTs on the body, Rejuvenation, ... also visible skill like Hunter's Mark, Fear, ect... ».
  Built as the landing's effect played again for as long as the aura holds, on the debuffs on enemies and the heals over time; a buff or an absorb keeps its one-shot.
  Since issue #113, a loop of its own held on the body from the gain to the fade.
- The lasting marks' loops are authored in pixelfx's `classic/` family, one beside each one-shot (dot, hot, mark, curse, stun, bleed), not taken from the library's `status/*` loops; a loop starts at the aura's gain, under the landing's flare (later, about 0.4 s, only if a pop shows).
  The weather effects take a `w` option and are laid once as wide as the view.
  The checkout's work for the game is committed on a local branch `azeroth` of `../pixelfx` (the uncommitted work found there as its base), not pushed, no repo of its own; the unused `arcane/gateway` draft found there is deleted.
  16 Nov 2026 (issue #113, built).
  « Delete it » (the gateway draft); the rest as recommended.
- The plates and the dungeon map wear the client's marks, not a drawn skull: an elite's plate ends in Classic's nameplate dragon (`Tooltips/EliteNameplateIcon`), a boss or a « ?? » has the target frame's skull in the level's place, the map's bosses that skull and its wipes the minimap's red skull. A rare's plate (rare or rare elite) ends in the client's silver nameplate dragon (`Tooltips/RareEliteNameplateIcon`) in the gold one's place, and the drawn silver star over its head is gone (the owner, #152: « you could use interface/tooltips/rareelitenameplateicon and add it to the side of the nameplate »).
  14 Nov 2026 (issue #116, built). A rare's silver star over its head is still drawn: issue #152.
- The dungeon and raid map is the client's real map of the instance, floor by floor (`Interface/WorldMap/<Instance>/`, exported from the Classic Era client), not a floor plan drawn from rooms and a theme; the floor pictures are not pixelized (they follow the native UI of #83) and are committed as lossy WebP at their source 1002×668, only the floors a route uses.
  Classic Era's tables place no dungeon map, so each floor is placed with **retail's** UiMap tables (`UiMapAssignment`: its yard box and the WMO groups it covers), read from Blizzard's CDN by wow.export's remote mode: the coordinates only, the pictures stay Classic's; a spawn's floor is found as the client finds the player's (its WMO group).
  The owner: « Instead of using fake map of dungeon, would you be able to import the real dungeon map as assets ? », « I don't want to pixelize each floor following this change: #83. So just build the maps », and, between retail's tables and calibrating each floor by eye, « Retail tables ».
  22 Nov 2026 (issue #226, built).
  A route is authored by hand in the workshop's Dungeons tab (issues #227, #231): its steps pull the trash around them, `tools/import-cmangos/routes.json` holds the entries and the importer builds from them (`docs/content/importer.md` « Authored instances »; 22 Nov 2026, issue #231, built).
  A floor whose client picture lacks a part takes a committed override in the same frame (`tools/dungeon-maps/overrides/<UiMap>.png`): Wailing Caverns' 279, the Classic picture having no Winding Chasm nor Crag of the Everliving where a third of its spawns stand. The owner: « Could you replace the wailing cavern asset map with this one as it's missing a part » (23 Nov 2026, built).
  Scholomance's four floors (306 to 309) too: the client's `scholomance1`–`4` are another drawing (its upper two turned a quarter, Jandice's hall, the Great Ossuary and the Laboratory missing), and the Classic maps the owner took from Wowpedia place every spawn in a room on retail's boxes. The owner: « Maybe you could use it to export proper Classic Maps to prevent this issue? » (23 Nov 2026, built). Rejected on the way: keeping the client's pictures with a quarter turn and moving WMO groups to another floor, which left Jandice's hall stacked under the Chamber of Summoning and the Laboratory in no picture.
- The windows' marks are the client's pictures, never drawn glyphs: « Butin des boss » is the blue loot satchel (`INV_Misc_Bag_10_Blue`), the stars the raid target star, the finder's lock, tick and eye its own, the map's « tu es ici » the world map's arrow, the guild's companion its party dot.
  14 Nov 2026 (issue #117, built; « Blue loot satchel » over the loot frame's skull and crossbones). The nine glyphs base.json's class and rest icons named, shown nowhere, were deleted with `DRAWN.ui`, `hero.icon` and `restAbility.icon` (issue #30): the game draws no UI glyph.
- A spell's effect is read off the client's own spell models (their particle emitters, ribbons and bones: the colours, rates, lives, speeds and spins) and recreated in pixelfx, near enough or with the same vibe: Cone of Cold is a quick frost tornado from the hand (the client's snow spins on its bones; faster here so it reads), Frostbolt a spinning ice shard trailing mist and snow, bursting in a cyan star. The owner: « the end goal is to use it to re-create nearly identical or at least have the same "vibe" of the real skill through pixel fx », and on the first cone, « the effect should be more like a sort of realy quick tornado comming out, like a cone ».
  A cone runs its own length (`CONE_REACH`), not to the target: « a spell like cone of cold has a fixed distance, and doesn't reach a mob if his far away ».
  Arcane Missiles departs from the client on purpose: the client looses one violet missile a second, the game three a tick, the middle one straight and the outer two bowing out near the hand and closing in on it to land together. The owner: « it should send 3 purple ish projectiles the middle one straight and the other 2 should go further at the start close to the sender and get close to the middle one at the end ».
  A channel gathers no precast at the hand (every channel, and Arcane Missiles' ticks): « There shouldn't be no cast hand since this spell is a channeling spell ».
  24 Nov 2026 (built).
- A missile's flight follows its distance at its spell's real speed, as in Classic, on the screen only: the sim deals the blow when it always did, the screen lands it (its number, the bar's step, a kill) when the missile arrives. The screen counts the party-to-pack gap (52 px) as 15 yd, half a caster's range; a won fight's last missile still in the air when the sim's fall ends is drawn on until it lands, the sim walking on.
  The owner's three choices: « make flight time follow distance like Classic », then « Screen only », « Half of it » (over the caster's 30 yd and the bodies' scale) and « Screen waits for it » (over a longer `die` phase in the sim or a cap on the flight in the zone).
  24 Nov 2026 (built).
- The warlock's spells are drawn from the client's own models too (the same method, rules from the data before names): Curse of Agony a red horned skull on the target, Curse of Weakness the purple skull and crossbones, Death Coil a dark greenish skull with a green trail, Drain Life green; the curses play as a landing one-shot over the head and the lasting aura stays the generic curse smoke (the client's curses are one-shots); every shadow cast wears the client's green smoke and green and violet rings at the hand. The summons and the conjured stones are authored but not shown: the game never shows those casts, and a summoning circle when the demon arrives would be a new moment (the owner's call).
  24 Nov 2026 (built, for the owner to look at).
- The druid's spells are drawn from the client's own models too, by the same method (rules from the data before names, by line for the rest, `docs/ui/fx-and-scenes.md` says who each catches): the nature school's hand is the client's green ribbons (so the shaman's nature casts wear it too), a nature heal Healing Touch's butterflies, a nature heal over time Rejuvenation's helix, Wrath its lightning ball (by line: a nature spit keeps the orb), Moonfire a flame cone and Starfire a ring at the target's feet, the forms' puff, Prowl's fade, Rebirth, Clearcasting, Nature's Grasp's roots and Feral Charge's trail authored but not shown (no moment in the fight's records for them).
  24 Nov 2026 (built, for the owner to look at).
- The paladin's Judgement is the client's low holy star (`holy_impactdd_low_chest`) on the target's chest and a smaller one on the paladin's chest as it is released, and today's hammer of light is dropped; Judgement only (by line): Smite, Exorcism, Holy Fire and the monsters' holy strikes keep what they play. The paladin's other spells are drawn from the client's own models too (the same method, rules from the data before names; `docs/ui/fx-and-scenes.md` says who each rule catches).
  24 Nov 2026 (built, for the owner to look at).
- Hammer of Wrath is the client's blue-white lightning hammer (`holy_hammer_missile`, in its own colours, not the holy gold), landing the client's uber holy impact on the chest.
  24 Nov 2026 (built, for the owner to look at).
- Every stun gets the client's stun swirl (`stunswirl_state_head`: school-neutral, its own cyan), for all stuns (mech 12 and mech-less), players' and monsters'; a stun has no landing pop (the client has none). Sleeps, transforms and incapacitates keep their own looks (Repentance gets the client's befuddle ring).
  24 Nov 2026 (built, for the owner to look at).
- The gold hand glow (`holy-hand`: low by default, medium for the blessings, seals and Righteous Fury, high for Consecration) is the paladin's only, keyed on the caster being a paladin; priests and holy monsters keep today's sparkle.
  24 Nov 2026 (built, for the owner to look at).
- The priest's spells too, all 24, from the client's own models (rules from the data before names, `FX_BY_LINE` last, `docs/ui/fx-and-scenes.md` says who each rule catches): holy casts gather gold ribbons at the hand (a ring at the feet for Holy Nova and Power Infusion, flames for Holy Fire, violet rings for Inner Focus and Fade), the four direct heals are four tiers of one effect, Power Word: Shield and Renew are held while they last, Psychic Scream's rings and a skull over each feared head (every fear spell of the shadow and weapon schools wears it), Mind Flay the funnel's blue rope. Power Infusion keeps the client's model, Arcane Power's blue; Mind Flay keeps the client's blue. Shadowform's violet body (#270042) and Fade's half-transparent one are drawn on the body by the scenes, not by pixelfx, on the screen only: no sim change.
  25 Nov 2026 (built, for the owner to look at). The priest's gold hands go past the paladin's « the gold hand is the paladin's only » of 24 Nov (which kept the priests' sparkle): kept as the priest lane built them when the class lanes were merged, for the owner to confirm.
- **One lasting mark per root kind** (issue #246, 2026-11-26): every `root` aura on an enemy holds a mark on its body from the aura's gain to its fade, whatever the spell's family (a damage nova, a shot, a procced root), on monsters and on the party.
  Frost's is the client's ice at the feet (`frozen`); nature's (Entangling Roots, Entangle) the roots round the legs (`slow-root-loop`); the physical ones (webs, nets, Counterattack, Hooked Net) a web at the feet (`web-root`); any other school's (Soul Drain) a shackle in the school's colours (`school-root`).
  Feral Charge keeps its own `charge` look, and a spell that only triggers a root (Nature's Grasp) is marked by the triggered spell's own record.

- **The Town's baked pieces (the owner, 2026-11-30, #22; carried out by the Game Designer's autopilot in the batch `town-art`):**
  - the merchants' tents and the Alliance flight perches are fixed by a per-piece `scale` (1.67, about the heroes' own scale), the marks following it (`scaleMarks`); a tent's door is at least 32 px high;
  - each Horde style (orc, tauren, goblin) gets its own client model for its wind rider perch, and the undead bat roost is reworked; where the client has no better model, today's piece stays and nothing is drawn;
  - the night elf trainer is re-angled or swapped for a building with a door; the orc inn is kept as it is;
  - the wide buildings (dwarf, dwarfWet and tauren trainers, the tauren registrar) are swapped for smaller client buildings, never scaled down, each at most one screen (504 px) wide;
  - there is no stable sign: the client has none, and nothing is drawn.
- **The casting hand's point (issue #575):** the owner asked to set it from the workshop (2026-12-22: « through the workshop add a way for me to set a specific point on the casting sprite of each race so it's easy to configure / tweak »). One point per race × gender and pose (cast, heal), shared by the classes, in a committed table (`src/render/hand-points.json`) read by the precast, seeded with the precast's previous values so that nothing moves until a point is tuned; the staff and shield offsets stay in code, on top of the table. (Game Designer, autopilot, #575)
  The fixed offsets were then dropped (the owner, 2026-12-25, trying the gnome: « the gnome anchor point cast as a default offset even when I try to move it »): a staff in the cast pose and a shield in the channeling pose each get their own point per race × gender, set on the sprite in the workshop, so the effect plays where the click is; the workshop's poses read « cast » and « channeling » (« it's cast and channeling »).

- **A dead night elf is a wisp** (the owner, 2026-12-22, issue #574: « Import the elf's wisp for when they are dead »).
  It is played by pixelfx's `arcane/spirit-wisp`, not baked: the client turns the ghost into creature display 1825, whose wisp is particle emitters, which the bake does not draw (tried on the owner's PC, 2026-12-23: a dark square, or a 3-pixel dot).
  All night elves are wisps, mates included, found by Wisp Spirit's racial (Game Designer, autopilot, #574).
  Only the road draws a ghost body, so only the road changes (`docs/ui/fx-and-scenes.md`).

## Rejected

- Personal names for the Town's people (2026-11-30, the owner, #8: « Names: no. Keep the titles »).
  Why: a generated name would be invented content, and the dump has no French sub-titles.
- Baking the night elf's wisp ghost (creature display 1825) into a sheet.
  Why: the wisp the player sees is the model's particles, which the bake does not draw; the game's `arcane/spirit-wisp` effect has the look. 23 Dec 2026 (issue #574).
- Browsing Wowhead's ~33,000 icons to download them, or hotlinking its pictures.
  Why: the client gives the same files offline at 64x64, and a pixelized Blizzard icon is still derived from Blizzard. 21 Oct 2026.
- Lengthening the wait between two steps (0.7 s to about 1.5 s) to show more road: costs about 7 % of XP per minute in solo.
  Why: the owner keeps the pace, walking goes through the monster's approach. 23 Oct 2026.
- Monster and group walking toward each other at a calm pace.
  Why: the owner prefers the WoW pull. 23 Oct 2026.
- Live 3D rendering with a pixelizing shader, shipping the raw models with the build.
  Why: bake offline instead; same pixels, no raw Blizzard models served. 28 Oct 2026.
- Hand-drawn 64x64 sheets for each new character, monster and animation (a hunter, a mage, a troll...).
  Why: replaced by the baked models the same week; the drawn sheets were put on pause on 28 Oct and later dropped. 28 Oct 2026.
- A live 3D stage (`stage.html`, three.js lit scene with 100-200 px characters, as in Spires of Azeroth), and hosting trimmed glb models or loading them on demand from thewowdb.com.
  Tried on 30 Oct 2026 as a local spike and removed on 31 Oct 2026 at the owner's request; nothing was committed.
  Reasons on record: thewowdb.com is a fan site with no API or terms (the "hotlink" idea rejected on 21 Oct); self-hosting trimmed models is about 550 MB for the whole world against 22 MB of sheets, with a zone loading 3 / 15 / 33 MB (min / median / max) against 0.1 / 1.1 / 1.0 MB, and serves Blizzard's raw models from our domain; baking is the cheap part (8 GB to 22 MB), the weight is tooling.
  « "no WebGL" was never a final decision » (30 Oct) was left open and settled de facto for the baked sheets.
  The kept part: the bake tool's split (`three-model.ts`), which the mount bake reused.
- One drawn effect per skill (a table per line: head, tones, trail, pose).
  Tried on the warlock on 1 Nov 2026 beside families x schools; rejected by the owner: « too much of a hastle and not worth the effort ».
- Shrinking the buildings to the drawn street's slots (about 116 px for the inn), true scale (a façade wider than the screen), and the three-quarter view.
  Rejected 2-3 Nov 2026.
- A view of the real room cut from the WMO (most faithful, untested, every room chosen by hand) and the painted wall kept.
  Rejected 4 Nov 2026.
- The client's floors as tiles.
  Why: bad seams and the fighters read less well on them. 4 Nov 2026.
- Entering from the edge at a normal pace by lengthening each fight by about 1.2 s (the climb would slow a few percent), and keeping the fight on the right.
  Rejected 10 Nov 2026.
- Raw counted ADT shares of a zone's doodads used as the flora pieces' weights (2026-12-23) (Game Designer, autopilot, #578).
  Why: a spike drew Elwynn Forest and Durotar from the counts, and they did not read more like themselves than with today's hand-set weights (one reading of its pictures, medium confidence).
  A counted share treats every small rock or palm like a large one, and one scene holds only 5-13 trees, so a model at 7 % of the spike's tree weight (Durotar's `tree01`) disappears.
  Folding the missing models into the existing pieces removes signature pieces (`cactus01`).
  Palms take 80 % of the tree weight the spike gave Durotar's pieces (810 of 1,012), probably from the coast.
  The large rock pieces (60-90 px) change the picture far more than their share suggests.
  The kept part: draw cost is not an obstacle, and the counts can guide hand tuning (a floor for signature pieces, counting by sub-area or away from the coast, weighting by visible size).
  Only the raw shares as weights are rejected, not the zone's real doodads in its scene: baking the top models that have no piece is the lever left untested (the atlases cover 13.1 % of Elwynn's placements and 6.4 % of Durotar's), and new evidence can reopen this.
