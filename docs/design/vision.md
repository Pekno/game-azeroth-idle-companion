# Vision and target design

Part of the design docs (docs/design.md).

This page is the game's target design, system by system, with what is already built.
The notes it comes from are intent; the repo's feature docs (`docs/game/`, `docs/sim/`) are the truth for what exists.
Each system below is marked **built**, **partly** or **target**.

## The pitch

An idle MMO that replays the journey of WoW Classic, and nothing else.
The hero quests alone in a zone, strangers invite them into groups, the dungeon finder sends them into dungeons with random teammates of uneven reliability, and the good ones are recruited into a guild.
The guild finally forms a raid of 40.
The chaos of random groups fades as the guild grows: that is the progression.

The dopamine comes from two places.
The coloured loot and the Need / Greed rolls.
The stories of a group: the leeroy who pulls two packs, the ninja, the tank who leaves after a wipe, the healer who is « brb ».

The tone is group-chat humour (« brb », « besoin pour revendre lol », « on peut kick le tank ? ») and PUG nostalgia.
The universe is Classic's, only (the owner, 2026-10-24: « This game IS ONLY for WoW »): see `docs/design/data-and-rights.md`.

## Pillars

- **Three tiers that each keep a reason to exist.**
  The owner's rule: « XP → zones d'XP, quêtes, loot… / Donjon → loot ++ / Raid → loot +++++++ ».
  If a tier stops being worth doing, everyone rushes to wherever the loot is best.
- **The genre's rules over invented gates.**
  Classic's XP, gray monsters, lockouts and the dump's own spell casts are the reference; no invented multiplier or gate.
  The balance consequences are in `docs/design/balance.md`.
- **Idle pace with a live side.**
  Zones and some dungeons run while the player is away; raids and the guild's weekly night are played live.
- **Strangers are people.**
  Every character, the hero, a partner or an enemy player, follows the same rules and looks (`docs/game/road-and-people.md`).
- **The group chaos is the content.**
  Social friction (patience, reputation, traits) is simulated, not scripted flavour.
- **Few guild actions.**
  Invite, kick, officer, loot rule, and a suggested composition; otherwise it turns into a spreadsheet.

## The three tiers

| | XP zones | Dungeons | Raids |
|---|---|---|---|
| Role | fastest XP, gold, materials | blue gear, targeted loot | epics, prestige |
| Group | the hero alone, encounters, a companion | 5 (finder and guild) | 40 (the guild's roster) |
| Limit | none | unlocked by level, replayable | weekly lockout |
| Offline | full yield | reduced | never (a planned raid night is played, #235) |

**Built.**
Zones, 25 dungeons and 7 raids come from the CMaNGOS import; the weekly lockout, the raid doors and the offline rules are in (`docs/sim/dungeons.md`, `docs/sim/endgame.md`, `docs/sim/offline.md`).
Three rules hold the tiers together:

1. **XP against gear.**
   Dungeons give XP, but less per hour than zones; at 60 the zones become gold, materials and reputation farming.
   Built, with Classic's real XP since v121 (the dungeon pays the monsters killed).
2. **Raids live only.**
   Built: one attempt a week; never in absence, except a raid night planned on the calendar, which the simulation plays alone with a report (issue #235, the owner, 2026-12-04).
3. **Parallel activities.**
   The main group runs a dungeon while the other available members level in zone (« expeditions »).
   **Partly**: guild members already play on their own in sessions, level, gear up and run dungeons among themselves (`docs/sim/guild.md`), but the player does not send them on expeditions.

## The nested loops

### Seconds: the fight (built)

Role-based simulation where each role has a breaking point: the tank soaks, the healer compensates with mana, the DPS shorten the fight.
Since v56 it is a real discrete-event combat engine on Classic's spells, ranks and monster casts (`docs/sim/combat-engine.md`).
Classic downtime (drink and eat between fights) is in, with the Spirit stat, consumables and healers reducing it.
A wipe means a ghost run from the graveyard and repair costs, never lost progression.
**Pull size** (1, 2 or 3 monsters) is the dungeon lever for XP per minute against wipe risk, and a tank is needed to pull several: **partly**, as `CONFIG.dungeon.pull.max` and the estimate, not a player setting.

### Minutes to hours: levelling and dungeons

- **Each zone is a chapter** and each outing a sequence of steps (fights, quest givers and their objectives, chests, adventurers who invite), built since v10 (`docs/game/hero-and-zones.md`).
- **The pace**: the first levels go fast and slow down sharply toward 50 to 60, as in Poke'Catch (10 minutes a chapter at first, 400 at the end).
  Built; the current climb numbers are in `docs/design/balance.md`.
- **Loot**: automatic equipping of upgrades, gray items sold, and a purple or a legendary triggers the big effect (the « shiny »).
  Built except the big effect: the boss-chest sequence is **target** (see `docs/design/pokecatch.md`).
- **The wishlist**: mark an item and the group farms the dungeon on a loop until it drops, showing the rate.
  **Built** (`docs/sim/endgame.md`).

### Days to weeks: raids and the guild

- Access by quest chains (the key to Onyxia): **built** as the raid doors, played from the hero's boss kills (`docs/game/gear-and-endgame.md`).
- Gear checks by resistance (fire, nature, frost per raid), which would tie raids to professions: **partly**.
  Resistance consumables and enchants exist (`docs/game/crafting.md`), but no raid is gated by a resistance test.
- The weekly lockout, a natural appointment: **built**.
- Raid loot distribution by master looter or DKP: **built**, with the hero choosing the rule (`docs/sim/endgame.md`).

## The start: one hero, not five

Faction, race, class and name at creation; the faction gives two routes through the zones.
The first minutes are solo, with quests, a first guaranteed green and a class trainer who introduces gold.
The group forms little by little: a first companion who covers a weakness, talents at 10, an elite quest with three, a first dungeon around 15 to 18.
The reasons: one system learned at a time, a hero who keeps a strong identity, and each recruit being a small event.

**Built**, with changes: the hero starts at level 1 in their race's real starting zone, and since v75 the player can hold a roster of up to 10 heroes (the « alts » once rejected came back on 2026-11-03, with a shared guild, friends and finder reputation per faction).
Talents are built: Classic's 27 trees, a point a level from 10, spent by hand in the talent window (13 Nov 2026, issue #1); everyone else holds a build.
Zones are not split by faction as routes (issue #22 closed with the quest side rules of v120; the note's two parcours became « a hero sees only their side's quests »).

## The finder and its teammates

- **The dungeon finder** is anachronistic on purpose (it came with WotLK): role choice, random dungeon or specific ones, a proposal to accept, a teleport.
  **Built** (`docs/sim/hero-and-finder.md`); the bonus on the random dungeon is not.
- **Strangers have hidden traits** found by playing: the leeroy who pulls the next pack, the under-geared tank, the AFK healer, the ninja who Needs everything, a disconnection mid-boss, the tank who leaves after a wipe, and positive twists (a 60 who carries, a boss that drops two items).
  **Built** and extended: a hidden Maîtrise per person, 26 tags with rules, renown (`docs/game/road-and-people.md`).
- **Dosing**: one notable incident every two or three runs.
  Built (an incident budget per run; about 0.45 per slot).
- **What the player can do**: vote a kick (it costs time), wait for a replacement, lower the pull size, and in active play use emergency cooldowns to save a wipe.
  **Partly**: kicks, votes and mid-run replacements exist; the pull size is not a player choice, and the emergency cooldowns by hand (a glowing button on the action bar, a click casts it; the interrupt by a click on the foe's cast) are **done** (issue #483).

## Loot and its morals

The problem: as such, Need costs nothing, so Classic's social price has to be recreated.

- **Rules per group**: a random group rolls Need freely, as in Classic; a guild group Needs only what the character can use; a raid uses the master looter or DKP.
  **Built** for the random group (strangers may ninja) and the raid.
  **Partly** for the guild group: members Need what they can use and the hero's roll policy applies, but the docs know no separate « guild rule » setting (`docs/sim/loot-and-wear.md`).
- **Group patience during a run**: a Need on an unusable item drops it hard (ninja), on a non-upgrade moderately, a Need when you already won two items says « you ask too much », leaving an item to someone who needs it raises it.
  Below a threshold the group votes you out and you take a deserter penalty.
  **Built**, with the numbers in `docs/sim/loot-and-wear.md`.
- **Reputation follows you.**
  Ranks: Ninja notoire, Douteux, Correct, Fiable, Exemplaire; it acts on the finder wait, the quality of random groups and recruit acceptance.
  **Built** (ranks with roll, price, incident and patience perks).
- **Punishing back**: a kick vote against a ninja, then a blacklist so they never appear again.
  **Partly**: the vote is built; the blacklist is **target** (no blacklist exists in `docs/`).
- **In idle**, automatic roll preferences become a strategy choice: the aggressive mode loots faster but wrecks reputation, the same risk / reward as pull size.
  **Built** (`rollPolicy`: manual, fair, aggressive).
- **With the guild**, the roll gives way to distribution; a loot council suggests the biggest upgrade.
  **Partly**: the master looter's pick and DKP are built; the council's suggestion is not a separate feature.

## The guild, collection and thread

- **Two ways to recruit**: in zone (frequent, low stakes, a trial of a few quests) and in a dungeon (rarer, you see people under pressure).
  **Built**, with a trial (« À l'essai ») for every recruit since v106.
- **Roles in zone** rest on a resource (life / mana and rest): DPS fights more per minute, a healer pauses less, a tank pulls 2 or 3 and makes elite quests safe.
  Built.
  Note: the vision note says monster XP is shared and quest XP is not (and gains 25 % per partner, v10); that is old, v121 pays Classic's XP with no share (`docs/sim/zone-fights.md`).
- **Each member has** a class, role, level, traits found by playing, a **loyalty** (up with shared runs and fair sharing, down with abuses), and hours of presence.
  Built.
- **The guild lives without you**: members level and gear up while the player is away.
  **Built**: members play in sessions in play (v30), and the offline catch-up gives each friend and member `guild.offline.levelPerHour` of a level (`docs/sim/offline.md`).
- **In dungeons the guild fills the slots first**: fewer strangers, fewer incidents, a cohesion bonus.
  Built.
- **Guardrail**: few actions and a suggested auto-composition.
  The 40-man roster screen and the automatic composition are issue #21.

## Support systems

- **Professions in real time**: gathering during quests, crafting potions, flasks, food and resistance gear.
  **Built** (v61, v110: `docs/game/gear-and-endgame.md`, `docs/game/crafting.md`).
  An auction house, which would give the materials their value, is **target** (online, see `docs/design/architecture.md`; issues #10, #36).
- **Economy**: sources are loot, quests and resale; sinks are repairs, trainer spells and mounts.
  Mounts (+60 % at 40, +100 % epic at 60) are a speed multiplier and big gold goals.
  **Built**; more sinks are issue #27.
- **Talents**, one point per level from 10: **built** (Classic's trees, 13 Nov 2026; issue #1).
- **Active play rewarded without punishing idle**: emergency cooldowns.
  **Partly done**: decided 16 Dec 2026 (issue #480): emergency cooldowns and interrupts by hand are done (#483); road moments on a timer (#482), outing goals (#481).

## Multiplayer (Supabase)

All **target**; none of it exists in `src/` (no `net/`).
See `docs/design/architecture.md` for the backend design.

- an auction house between players;
- a community world boss with a server-side shared health bar;
- a « Général » channel with other players' notable loots;
- weekly leaderboards of raid clears;
- sharing and replaying a run from its seed.

Parked on 14 Nov 2026 (closed as not planned, to reopen with the Supabase step or, for the addons, after the auction house #10): real players as guildmates (#36), stats and tracking (#37), the addons bought with IdleCoin, a currency bought with gold (#38).

## Extensions

- **Classic first**: level 60, from Ragefire Chasm at 13 to Stratholme and Scholomance, and the raids Molten Core, Onyxia, Blackwing Lair, Ahn'Qiraj and Naxxramas.
  **Built.**
- **BC unlocked after the last raid**: Outland, level 70, heroics and badges, a flying mount.
  **Target**, and a different import, not a pack: another dump and another client export, like Poke'Catch's regions.
  The nod that cannot be left out: the first green of the Ramparts replaces the raid epic.
- No extension is started; the importer and the content are built for one world at a time (`docs/design/data-and-rights.md`).

## What was rejected (do not bring back without flagging)

Starting with five characters; premade groups in the finder; a full-screen « En recherche… » view; two characters levelling in zone from the start.
The full list of rejected ideas is in `docs/design/decisions.md`.
