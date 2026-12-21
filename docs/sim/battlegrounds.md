# Battlegrounds: the engine and Arathi Basin

Part of the simulation's docs (docs/sim.md). Issue #240 (part of #1, honor and battlegrounds). `src/sim/bg/`, `src/sim/config/bg.ts` (`CONFIG.bg`). The windows are #241's (`docs/ui/battleground.md`): the finder's tab, the proposal, the map with its order, the score lines and the score board; the simulation says no chat line, the UI writes them from the events. The Marks of Honor and the battlegrounds' reputation are #243's (« Marks and reputation » below); Warsong Gulch (#242) is the second rule set (its section below); Alterac Valley (#236) is later.

## The shape

The engine (`engine.ts`, `map.ts`, `fights.ts`, `roster.ts`, `honor.ts`, `hero.ts`, `queue.ts`) knows no battleground. A battleground is one `BgRules` (`types.ts`: `places`, `setup`, `step`, `goodMove`, `winner`, `graveyardSide`, the counters' ids `feats`, `paid`, `canOrder`, `orderDone`, and optionally `route`, `locate`, `forced`, `onFoot`) registered in `rules.ts` (`RULES: { 'bg:3': arathi }`, Arathi Basin's id in the world's `pvp.battlegrounds`); a battleground with no entry cannot be queued for. A second rule set is one module and a row of `CONFIG.bg`. The rules name the two per-player counters (`BgPlayer.feats`, ids: Arathi's `assaults` and `defends`; the board's heads come from `bgScoreHeads`), pay the score (`paid`, called each tick), say which orders they take (`canOrder`, with `orderDone` dropping one; the `bgOrder` command carries a `flag` side for an aim that moves) and may end a match as a `'draw'` (`winner`), which pays the loser's one Mark.

- `Game.match: Match | null` beside `g.run`; `Game.mode` is `'zone' | 'dungeon' | 'bg'` (the UI treats `'bg'` as the zone: no UI behaviour is added). `Game.bgQueue: { bg, left } | null`.
- The match has its own stream (`match.rng = new Rng(seed)`, the seed drawn on `g.rng.bg`, forked **last**, after `rivals`, so the older streams' draws are unchanged). A match never advances `g.rng.zone` or any other stream.
- `Game.step`: in mode `'bg'`, `bgStep` (`hero.ts`) runs `matchStep` instead of `zoneStep` (the outing is suspended as a dungeon suspends it). `Player.bg.deserterMs` counts down only while no match is under way.

## The map

`placesOf(def)`: the five `nodes` (bases) and the two `start` spots as `BgPlace`; every graveyard of the data goes to its nearest place (a graveyard with a `side` is that side's for good, the others follow their base's holder). `travelMs(a, b, level)` = the straight distance in yards × `travel.roadK` ÷ speed: 7 yd/s on foot, × 1.6 from level 40, × 2 at 60. Travel is symmetric; a level 60 crosses in half a level 20's time.

## The clock and the picks

`matchStep(g, match, dt)` accumulates time and runs `mapStep` every `stepMs` (1 s): the preparation at the starts until `prepMs` (120 s, nobody leaves), then `bgGates`; arrivals; the fights; the graveyards' waves; the rules' step; then every idle player without an objective picks one (when raised, when arrived with nothing to do, when his fight ends, when a base changes state, at most once every `pick.everyMs`, 15 s).

A pick is by the person's own PvP Maîtrise (#238: the hero's `player.pvpMastery`, a guild member's `matePvpMastery`, a stranger's `pvpMasteryOf(name)`): with chance `mastery / 100` the rules' `goodMove`, else the naive move (the nearest place where both sides stand, else the base most of his side walks to). **No flat presence bonus**: the hero is a player like another (the owner: « Yes, no flat presence bonus. We don't need this. »). The hero's `bgOrder` replaces his own pick.

## The teams

`rollTeams(g, r, def, guildMates)` (`roster.ts`): the hero's side is the hero (`me`), the guildmates who come, then strangers up to `def.maxPlayers` (15); the other side is strangers. A side with no healer turns one stranger into one; no name twice. A stranger is rolled as the road's PvP enemy is (`rollPvp`'s `make`: the side's classes and races, `canPlay`, `pickName`), a healer at `stranger.healer` (20 %), a level in the hero's bracket weighted linearly from 1 at the bottom to 4 at the top, a gear score `CONFIG.pvp.gs` (+ `rankGs` × `personRank` at 60, capped at `CONFIG.gear.mate.kMax`).

Brackets: 20-29, 30-39, 40-49, 50-59, 60 (`bracketOf`). **Twinks** (the owner: « same as encountering twinks that dominate the battleground »): a stranger slot, on both sides, is a twink at the bracket's share (15 % / 10 % / 5 % at 20-29 / 30-39 / 40-49, none at 50-59 and 60): the bracket's top level, gear score ×2. The numbers are not raised to be felt: one such player hardly decides a fight (spike 1).

## The fights and `versus`

A place where both sides have living players after the gates gets one `BgFight` (`fights.ts`): **a real engine fight**, the hero's team as the party side and the other as the foes (one rule for the whole match, so a fight is the same with or without the hero), at most `fight.max` (5) a side, healers first then by seat (the hero first), the others waiting at the place and coming in (`addParty` / `addFoe`) as a seat opens (a fall, or the fight's end). Units come from `enemyUnits` (strangers; with `{ side, idOf }`) and `buildParty(g, null, { mates, pvp: true })` (the hero's and the guildmates' real gear, bar and pet), at the life and mana their `BgPlayer` carries. The fight is advanced with the map (`combat.advance`): the one the living hero is seated in every 20 ms tick, the others every map step. When it is over, the survivors' life and mana go back to their players; if both sides still stand there, a new fight starts. A fight older than `fight.maxMs` (180 s: two healers) is broken off as a draw and counted in `match.stalemates`. Out of a fight, life and mana rise `restPctS` (3 %) a second.

**`versus`** (`FightOptions.versus`, `src/sim/combat/`; off everywhere but a match): the engine used to favour its party side in an even PvP fight (spike 2: 62-68 % wins for the party side of an even 5 against 5, the hero always on it: a hidden presence bonus). Under `versus`: (a) `versusFoe` (`rotation.ts`): a party unit chooses its target by the enemy players' rule (the foe's healer standing, else the foe who dealt it the most damage, else the first standing; a pet follows its owner); (b) a foe's damage on a party unit is tallied with `noteDamage` as the other way is; (c) the rotation's `rez`, `stone` and `shed` return null for both sides, `prebuff` lays no Soulstone and `carried.stones` are not applied. With it the party side wins 44-50 % of even fights (spike 2) and `tests/unit/bg/versus.test.ts` holds the swapped fights to 40-60 % at 5 against 5. The road's PvP and the climb are byte for byte unchanged.

## Death

A fall makes the player `dead` (`bgDeath`); he is raised at full life and mana by the next wave of the nearest graveyard his side holds (`rules.graveyardSide`; the start's always), every `waveMs` (30 s) from the gates' opening (`bgWave`). Losing a base moves its graveyard to the next wave of another. **No gear wear and no rest** (as the road's PvP death: no `onBlow` is passed).

## Arathi Basin (`arathi.ts`)

A base is neutral, assaulted by a side or held. A side with a living player at the base and none of the enemy there for `captureMs` (10 s) assaults it (`bgAssault`); after `contestMs` (60 s) it holds it (`bgTaken`); the side that held it and stands alone there for `captureMs` while it is contested holds it again at once (`bgDefended`). Every change lets the players pick again. Resources by bases held, `arathi.tick` (10 every 12 s / 9 s / 6 s / 3 s for 1 to 4 bases, 30 every second at five); the first side to 2,000 wins. The tests check the spec's reading: 3 bases against 2 ends in 19-21 min, 4 against 1 in 9-11 min.

`goodMove`, in the spec's order: defend an own base that is assaulted and that he reaches inside what is left of its 60 s; the last `arathi.hold` (2, the owner's « Holders: start at 2 ») standing at a base his side holds or is assaulting stay there (#275: a side of one mind, a JcJ guild, used to leave every base it was taking and held none: 30 % wins against 43 % for strangers in the issue's 8 seeds × 12 matches, a different measure from the `bg` block's rows (4 seeds × 3 matches); the branch's `bg` block rows play a guild of 20 at 60 of each kind, JcE, hybrid, JcJ, 3 matches a seed); attack the enemy base with the fewest defenders while his side holds fewer than 3; else stay on or go to his side's base with the fewest defenders.

## Honor (`honor.ts`)

Only in the fight the living hero is seated in: a kill of an `honorable` victim pays `killHonor(L, victim.level, personRank, allies seated and alive)` into `honor.kills` / `honor.points` and the statistic `honorKills`, × `sameVictimK` (0.9) for each time the hero's fights already killed that victim in this match (at least 1). Each `everyScore` (330) resources of his side pays `killHonor(L, L, 0, 1)` into `honor.points`. A kill elsewhere on the map pays nothing. See `docs/sim/honor.md`.

## The queue, the deserter and the absence

- `bgQueue { bg }` (`queue.ts`) is refused in a dungeon or a match, when queued, under the battleground's `minLevel`, for a battleground with no rules, or while `player.bg.deserterMs > 0`. The wait is uniform in `queue.waitMs` (1 to 5 min of game time, on `g.rng.bg`) and counts down while the hero quests. `bgLeave` drops it. Both queues (dungeon and battleground) can run; the first to start cancels the other (`enterDungeon` drops `g.bgQueue`).
- When the wait ends the match starts at the first tick the hero is alive with no fight on the road: the loot window is settled, the zone's invitation and offer cleared, the dungeon queue left, the guildmates who are `available` and in the hero's bracket take seats (they count as with the hero until the end, `docs/sim/guild.md`), `rollTeams`, `createMatch`, `deserterMs = 900,000`, mode `'bg'`, `bgStart`. The team is never picked by the player (premade groups stay rejected).
- The end: `bgMatches`, `bgWins`, `bgEnd { won, quit: false, score }`, `deserterMs = 0`, then back to the road as a dungeon's `backToZone` does (`zoneReset`), then, for a match that was not quit, the Marks (`marksPaid`, « Marks and reputation » below).
- **The guild's Renommée** (#244, `bgEnd`): with `CONFIG.guild.renown.bgSeats` (4) or more titularised members (not on trial) of the guild on the hero's team beside him, a win pays `bgWinPer` (0.20) × (the members beside the hero + 1) × the JcJ factor, not rounded (#367, #384: kept to the hundredth, the whole part is shown; 3 at Arathi Basin, 2 at Warsong Gulch; `renownEvent`) (`docs/sim/guild.md`) as `changeRenown(…, 'pvp')`, and a `quit` costs `gaveUp` (−3); a loss costs nothing (as in Classic), and no cadence cap limits the pay (the rate is in the pull request's measures). No draw on any stream.
- `bgQuit`: `bgEnd { won: false, quit: true }`, the kills' honor kept, the 15 min left running (**Classic's deserter**: its own field, the dungeon finder's 45 s is untouched).
- **The save**: `SaveV4.bg = { deserterMs }` (`docs/save.md`). A save written mid-match holds no match and `deserterMs` at 15 min: the match is lost and a reload is a deserter on the road (#241 must show the countdown and « match lost »). The offline catch-up starts no battleground of its own (`offline.ts` never sets the pilot's `bg`) outside a calendar night; the 15 min run down on its road.
- The pilot (`headless.ts`): `PilotOptions.bg?: { id }` queues whenever the hero is on the road, of level, not queued and not a deserter; `fingerprint` holds the match and `player.bg`; `replay` rebuilds a whole match.

## Marks and reputation (`rewards.ts`, #243)

What a match pays besides honor, the numbers in `CONFIG.bg` (`marks`, `rep`, `officers`), recalled from CMaNGOS and **not re-read from its source** (the config's header says so; one line corrects a number), except `rep.capture` (35), re-read from mangos-classic `BattleGroundWS.h` (#272).
Nothing here is the game's own currency (the owner, 2026-12-04: « Classic's three layers, nothing invented, no currency of our own »): the Marks are the world's items, the reputation Classic's, the gold's price the dump's (`docs/sim/honor.md`, « The quartermaster »).

- **The Marks** (`marksPaid(g, match, won)`, called by `bgEnd` after `zoneReset`, never for a `quit`, so a deserter gets none): `CONFIG.bg.marks`, 3 for a win and 1 for a loss (`BattleGround::EndBattleGround`), of the battleground's own `mark` (`BattlegroundDef.mark`), as real bag items (`bagPut`, a stack's size read from the world). The gold line « Tu reçois : Arathi Basin Mark of Honor ×3. »
  A Mark is never junk (`isMark`, `honor.ts`; `isJunk` in `player.ts`): the innkeeper does not buy it back and a full bag does not throw it away, but a full bag of items worth keeping leaves the Marks behind with `bagPut`'s orange « Sac plein » line, and a bag with junk throws the cheapest junk for them (`tests/unit/bg/rewards.test.ts` names both). **Classic mails the Marks a full bag cannot hold, the game has no mail**: a departure, listed in the decisions.
- **Reputation** (`repPaid(g, match)`, called by `bgStep` after `scorePaid`, so a quit keeps what was paid): Arathi Basin's rules only (`match.rules === arathi`); each `rep.arathi.everyScore` (200) resources of the hero's side pay `rep.arathi.value` (10) to the faction of his side of the battleground (`BattlegroundDef.factions`: the League of Arathor or the Defilers), × `diplomacyK` for a human, through `gainReputation`; its own counter `Match.repTicks`, so the pay is by threshold crossed, not by tick. `captureRep(g, match)` pays `rep.capture` (35, Warsong Gulch's flag) the same way: **it has no caller yet**, #242's rules call it where a flag of the hero's side is captured (`RULES` holds `bg:3` only).
  The four battleground factions are in the hero's reputations without being in `content.reputations`: `factionById` falls back to `pvp.factions` (`reputation.ts`, a `ReputationDef` made once per content), `factionClosed` closes the other side's two, `knownFactions` lists the own side's two once they have points (« Arathi Highlands » sells their goods, `docs/sim/endgame.md`). The holiday weekends' better rates are not played.
- **While away**: nothing (the offline catch-up starts no battleground). The `bg` block reads two more metrics, `marksH` and `repH` (`docs/dashboard/report-blocks.md`).

## What the UI reads

`matchView(match)`: a read-only snapshot (`MatchView`: the clock, the gates, the score, the winner, each player's name, team, seat, state, place, destination and target, each base's holder, assault and time left). Events (`src/sim/events.ts`): `bgStart`, `bgGates`, `bgAssault`, `bgTaken`, `bgDefended`, `bgDeath`, `bgWave`, `bgEnd { bg, won, quit, score }`; the change flag `bg`. Commands: `bgQueue`, `bgLeave`, `bgQuit`, `bgOrder { place | null }` (an own base is to defend, another is to attack; it replaces the hero's pick until the base is taken, a new order, or `null`). Statistics `bgMatches`, `bgWins`.

## Departures from Classic and the spec

Classic's numbers (`arathi`, `waveMs`, `prepMs`, `deserterMs`, the brackets) are the spec's reading of CMaNGOS `BattleGroundAB`, **not re-read from the core's source** by the branch; the config's header says so, and one line corrects a number. The invented departures:

- **No rule by numbers for the fights away from the hero** (the spec's preference): spike 1 measured a « kill draws » rule naming the engine's winner in 67 % of skirmishes (76 % with a side fudge), under the 80 % bar, and a 5 against 5 engine fight costs 8-15 ms of CPU. Every fight is a real fight, capped at 5 a side.
- `travel.roadK` (1.2): the road is longer than the straight line; no pathing, no fight on the way, no ground buff (flags, buffs, the Stables' speed).
- Mounts for all from level 40 (× 1.6, × 2 at 60): Classic's mount level is 40, with no riding-skill gate.
- `stranger.levelWeight` [1, 4]: levels rise towards the bracket's top, as a queue's population does.
- `pick.everyMs`: a person does not re-choose every second.
- `restPctS` and `fight.maxMs`: invented (no resting at a graveyard, no spirit healer).
- The capture is « alone for 10 s » (the spec's reading), not Classic's interrupted channel.
- **No battle rez and no Soulstone** in a match (for both sides): Classic's truth gives them to both, but no spike measured it and it could tip the fights the other way; the graveyard's wave is the way back. An open note.
- The same-victim diminishing return is counted by match, not by day (the sim has no day).
- The twinks' shares, `queue.waitMs` and `rankGs` are invented.

## Tests and the block

`tests/unit/bg/` (`config`, `roster`, `versus`, `engine`, `arathi`, `fights`, `hero`, `queue`; #241 extended `engine`, `arathi`, `fights` and `queue`), `tests/unit/save/bg.test.ts` (`docs/commands/test.md`). The `bg` balance block (light) and `bg-full` (heavy): `docs/commands/balance.md`, `docs/dashboard/report-blocks.md`.

- **The calendar night's queue (#245).** `bgNightStep` (`sim/bg/night.ts`) queues the hero for a `bg` event's battleground by itself during its window (`bgQueue` as for a hand queue, then `g.bgQueue.night = <event id>`); the proposal is accepted by itself (`q.accepted = autoAccept || q.night !== undefined`), `Match.night` carries the id, `bgEnd` (and the `bgStart` / `bgEnd` events) say it, and the end of each match writes its result on the event (`nightResult`, same honor, Marks and renown code as a hand-queued match). `bgForfeit` is a command for the catch-up: a match that outlasted the overrun ends lost, counted as a loss, with no deserter wait and no renown cost. `bgQuit` stops the night (`docs/sim/endgame.md`, « A battleground night »).
## What #241 added to the simulation

- **The proposal** (`queue.ts`): when the wait is over and the hero is free, the queue's `phase` turns `'prop'` (`pt` counts up, `accepted` starts at `settings.autoAccept`) and `bgProposal { bg, auto }` is emitted. The match starts at the first tick where it is accepted and the hero is free (the same tick when auto-accepted); the command `bgAccept` (journaled) accepts. At `CONFIG.bg.queue.proposalMs` (40 s, the dungeon proposal's own: Classic's ready check lasts that long; it was 12 s until a playtest of 2026-12-20 lost queues unanswered at ×2) the queue is dropped with `bgDeclined { bg, expired: true }`; `bgLeave` during it emits `bgDeclined { expired: false }`. Neither is a deserter. The pilot sends `bgAccept` at once; no id is drawn.
- **Counters** (`BgPlayer`): `kills` (killing blows: `onFall` of the fight engine gets the credited killer as a second, additive argument, a pet crediting its owner), `deaths` (in `die`), `assaults` and `defends` (every player of that side standing at the base at `bgAssault` / `bgDefended`: the capture is « alone for 10 s », so there is no single capper). None draws on a stream. `Match.honorPts` and `honorKills` add what `honor.ts` pays the hero.
- **`bgNear { bg, side }`**: once a side, the first time its score reaches `CONFIG.bg.arathi.nearWin` (1,800: the spec's reading, not re-read from the core).
- **A fuller `matchView`**: `places` (id, name, kind, `map` fractions), `order`, `prepLeft`, `nextWave`, `honorPts`, `honorKills`, and per player `cls`, `level`, `guild`, the four counters, `pos` (map fractions: the place's, or the point on the line to `to` by the share of `travelMs` done) and `rise` (the place whose graveyard raises a dead player, `graveyardFor`). `bgEnd` carries the final `view`.
- **The hero's fight as the screen reads it** (`fights.ts`, `view.ts`): a match's fights are made with the game's combat log setting (off in a headless game, so the blocks keep nothing). `BgFight.scene` (`{ key, units, pvp, foeIds }`: the living seated units, a stranger of the hero's side as a display Mate; enemy pets and strangers' pets left out) is rebuilt with a new `key` each time a seat changes, and is null for any fight but the hero's; `heroFightStep` pulls the records (`seq`) and syncs the Mates. `bgHero(g)` and `bgHeroLife(g)` are the pure reads. Nothing is written to `g.group` or `g.zone`. The log on or off gives the same `fingerprint`.
- **Not in the match's scene**: the hero's mount, the enemy pets and strangers' pets, the buff row's own set.

## The calendar night's queue (#245)

`bgNightStep` (`sim/bg/night.ts`) queues the hero for a `bg` event's battleground by itself during its window (`bgQueue` as for a hand queue, then `g.bgQueue.night = <event id>`); the proposal is accepted by itself (`q.accepted = autoAccept || q.night !== undefined`), `Match.night` carries the id, the `bgStart` and `bgEnd` events say it, and the end of each match writes its result on the event (`nightResult`: the same honor, Marks and renown code as a hand-queued match, so a night pays what the same matches pay by hand). `bgForfeit` is a command for the catch-up: a match that outlasted the overrun ends lost, counted as a loss, with no deserter wait and no renown cost. The pilot never sends it outside a night. Detail: `docs/sim/endgame.md`, « A battleground night ».

## What #242 added to the engine (Warsong Gulch)

A second rule set (`warsong.ts`, registered as `'bg:2'`) on the same engine, which gained these hooks (Arathi Basin's matches are held byte for byte by `tests/unit/bg/arathi-pin.test.ts`, written before the refactor):

- **`won?(g, match)`**: what a win pays the hero, called once by `bgEnd` for a win only, before the `bgEnd` event (Warsong Gulch: `winPaid`; Arathi Basin has none).
- **Brackets from 10**: `CONFIG.bg.brackets` starts at `[10, 19]` and `twink.share` has six entries (the 10-19 one reuses 20-29's 0.15, invented).
- **`places(def)`** (the rules give the places; `placesOf` is Arathi's, `withGraveyards` the shared nearest-place loop), place kinds `'base' | 'start' | 'flag' | 'mid'`.
- **Routes and walkers**: `route(match, from, to)` names the places walked through, `BgPlayer.path` holds the legs left. A walker stops at a place where living enemies stand (a fight starts there), then resumes his aim; `onFoot` drops the mount's speed.
- **Aims that move**: `locate(match, p, aim)` turns an aim id such as `flag:horde` into the place it stands for now (the flag's room, its carrier's destination, the drop place); a walker re-routes at each place, an idle player with an aim located elsewhere walks at once. The `bgOrder` command carries `flag?: PvpSide` for such an aim.
- **`forced(match, p)`**: a place the player must go to before any pick (no draw is made).
- **`feats`**: the two counters' ids (`assaults`/`defends`, `captures`/`returns`); the UI's heads come from `bgScoreHeads`.
- **`paid(g, match)`**: what the score pays the hero, called each tick; **`canOrder` / `orderDone`**: which orders the rules take and when one is dropped.
- **`winner`** may return `'draw'` (paid as a loss: 1 Mark, `won: false`).
- **`first(match, p)`**: the rules put one player first; his seat is taken before the hero and the healers (one seat past `fight.max`) and `Unit.prey` makes both sides' players target him first in a `versus` fight (nothing sets it outside a match, so every other fight is unchanged).

### Warsong Gulch

10 against 10 (`maxPlayers` of the world's `bg:2`), from level 10, capture the flag, the first to `warsong.win` (3) captures. The map is **three places in a line** between the starts: the two flag rooms (Silverwing Hold, Warsong Lumber Mill, at the data's `flags`) and a middle computed as the midpoint of the rooms (not in the data). Backdrop: Ashenvale.

- **Flags** (`Match.flags`, each `home | carried | dropped | back`): an idle enemy in a flag's room takes it at once (the lowest seat); a carrier idle in his own room with his own flag at home captures (`score++`, his `captures`; the captured flag is `back`, out of play, for `respawnMs` 23 s). A carrier's fall drops it where he fell (`bgFlagDropped`); a drop left alone goes home after `dropMs` 10 s (`bgFlagReturned`, `by: null`); an idle player at a dropped flag returns it (its side first, then the lowest seat) or takes it, instantly.
- **A contested drop**: when living players of both sides are in a fight at the place, one draw on `match.rng` (`own / (own + other)`) returns it to its side (the lowest living seat, his `returns`) or hands it to the other's lowest seat.
- **The carrier** is `forced` home, on foot (`onFoot`: no mount), and `first`: seated before the others and focused first by both sides.
- **The picks** (`goodMove`, the spec's four rules in order): the own flag when it is carried, or dropped and reached inside its `left`; the enemy's flag when his side carries it and fewer than `escorts` (2) teammates aim at it (a healer whenever his side carries); the own room while fewer than `defenders` (3) of his side stand in or walk to it; else the enemy's flag. The naive move is the engine's.
- **The order**: `flag:alliance`, `flag:horde` (the enemy's is an attack) and `mid`; never done on its own (it stays until cancelled or replaced); the hero carrying is moved by `forced` and the order resumes after the capture or his death.
- **The pay** (`paid`): each capture of the hero's side, once: `CONFIG.bg.rep.capture` (35) reputation (`captureRep`) and `captureKills` (2) kills' honor of his level (`capturePaid`). The win pays `winKills` (1) kills' honor of his level, once at the end, through the rules' `won` hook called by `bgEnd` before the event (so the window and the night's report carry it); never for a loss, a draw, a desertion or a forfeit (`BattleGround::EndBattleGround`, `BG_WS_NORMAL_WIN_KILLS`). Arathi Basin's win pays no honor here, because its own numbers (`BattleGroundAB`) are not re-read yet.
- **The end**: three captures; with no timer (patch 1.12), a safety cap at `capMs` (2 h, **invented**): more captures wins, equal is a draw paid as a loss. `bgNear` once at `nearWin` (2).
- **Events**: `bgFlagTaken { bg, flag, by }`, `bgFlagDropped`, `bgFlagReturned { by: string | null }`, `bgCapture { bg, flag, side, by }` (`flag`: whose flag it is). `matchView.flags` adds each flag's position.

Departures (on top of the list above): the three-place line and its computed middle (no real paths, no ground buff, no speed or berserk buffs); the take and the return are instant (no channel); the contested drop is a weighted draw, not a fight's outcome; the carrier walks home whatever his Maîtrise and is focused first (the spec's rule); the 2 h cap and the draw are invented (Classic has no cap); the 10-19 twink share is 20-29's. `win` 3 (`BG_WS_MAX_TEAM_SCORE`), `dropMs` (`BG_WS_FLAG_DROP_TIME`), `respawnMs` (`BG_WS_FLAG_RESPAWN_TIME`), `captureKills` and `winKills` (`BG_WS_NORMAL_WIN_KILLS`) are **re-read from mangos-classic `BattleGroundWS.h` / `.cpp`** (#272, no value moved); `capMs`, `longMs`, `nearWin`, `escorts` and `defenders` are invented. A correction is one line of `config/bg.ts`.

Tests: `tests/unit/bg/warsong.test.ts` (the map, the take, the carrier's walk, the capture and the flag's return, a drop and its clocks, the contested draw, the picks, the orders, the pay, whole matches on three seeds), with `engine`, `fights`, `hero`, `versus`, `roster`, `config` extended and the pin `arathi-pin.test.ts`.

## Alterac Valley's config and bracket (#236, step 3)

`CONFIG.bg.av` (`config/bg.ts`) holds the numbers of Alterac Valley (`bg:1`): its own bracket 51-60 (`bracket`, Classic), the core's clock and pay (`burnMs`, `towerKills`/`towerRep`, `captainKills`/`captainRep`, `generalKills`/`generalRep`, the end pay of each tower, graveyard and captain: re-read from `BattleGroundAV`, `docs/content/content-zones-quests.md`) and the departures (`bossSeats`, `crowd`, `hold`, `rushMarshals`, `longMs`, each with its reason in the file's header).
`bracketFor(def, level)` (`sim/bg/roster.ts`) is the bracket a hero plays a battleground in: `{ lo, hi, twink }`, Alterac Valley's `av.bracket` with no twink, the others the level's row of `brackets` and `twink.share`. `BgPlayer.feats` and `BgRules.feats` are lists (Arathi Basin and Warsong Gulch have two, Alterac Valley four).

## NPCs in the engine (#236, step 4)

A match can hold creatures on its map (`Match.npcs`, `BgNpc`: a guard, a captain, a marshal or a general, its place, its life in percent, `dead`); Arathi Basin's and Warsong Gulch's lists are empty and every hook below is behind that list or an optional rule, so their matches stay byte for byte (`arathi-pin.test.ts`). No battleground uses it yet (Alterac Valley's rules come in a later step); `bg/npcs.test.ts` plays it with a test-only rule set.

- A fight begins at a place where living players of a side stand with living NPCs of the other, even with no enemy player.
- Every living NPC of the place is seated on its side (`creatureUnit` at its top level, its life from `BgNpc.hp`), past `fight.max`; the players' seats count without them.
- The scene reads the hero's own NPCs from `BgFight.npcs` (not `BgScene.npcs`, which keeps the enemy's alone), so the fingerprint is unchanged (#382).
- A side facing a seated NPC seats up to `BgRules.seats(match, bf, side)` (absent: `fight.max`); the NPC's own side keeps `fight.max`.
- No `fight.maxMs` break while an NPC of the fight is alive. A fall of an NPC sets `dead` for good and emits `bgNpcDead`; a fight's end writes the survivors' life back; an NPC with no enemy player at its place is whole again at the next step.
- A walker stops at a place where living enemy NPCs stand, unless `BgRules.blocks(match, place, side)` says he may pass. The hero's scene lists the enemy NPC units (`BgScene.npcs`); the fingerprint reads the NPCs only when the match has some.

## Alterac Valley (`alterac.ts`, #236)

`bg:1`, 40 against 40 from level 51 (own bracket 51-60, no twink), `RULES['bg:1']`. One road of 13 places between the two caves (the Alliance's keep, the graveyards, the eight towers and bunkers, the two captains, the Horde's keep, each end running keep, towers, graveyard, then its bunker, the order walked out of a keep, #399), each place holding objectives (`match.av.objectives`: towers and graveyards) and creatures (`match.npcs`: a tower's guards, a captain, a general and the marshals or warmasters of the towers). The world's `BattlegroundDef.av` gives the objectives and the creatures; the numbers are `CONFIG.bg.av`.

- **Assault.** A side alone at a place for `arathi.captureMs` (10 s) starts the clock of the next enemy objective there (a tower before a graveyard; a tower only once its guards are dead) and it burns for `av.burnMs` (4 min, re-read from `BattleGroundAV`). A tower is then destroyed for good (its guards and its marshal leave the map); a graveyard is taken and can be retaken. Its owner alone at the place for the same 10 s saves it, and a saved tower's guards come back whole.
- **The end.** A general's death ends the match, and nothing else does: no cap, no reinforcement count (Classic 1.12 has none), no draw. Past `av.longMs` the score says so (« Match long »), which ends nothing. A night or an absence that ends first forfeits it as the other battlegrounds do, keeping the honor and reputation already paid.
- **The picks** (`goodMove`): save an own objective that burns and that he reaches in time; the last `av.hold` (2) of a side stay at a place it assaults; else the nearest enemy objective standing, skipping one that already has `av.crowd` (10) of his side at it or walking to it, and the enemy general's place while his side has more than `av.rushMarshals` (2) marshals left. No branch for the hero: he picks by his own PvP Maîtrise. The order is any of the 13 places (`canOrder`, `orderDone`).
- **The pay** (`paid`, to the hero's side once per event, wherever he stands): a tower destroyed, a captain, a general, then at a general's death (`BgRules.ended`, called by `bgEnd` for a match neither quit nor forfeited) the end pay of each standing tower, held graveyard and living captain. Honor in kills of `killHonor`, reputation (Stormpike Guard / Frostwolf Clan) through `rewards.ts` `repGain`, so Diplomacy applies; the Marks are `marksPaid`'s (3 / 1).
- **The view**: `MatchView.av` (the sides' towers, captain and marshals; per place its objectives, its creatures, who stands there and the seats against a boss).

### The engine's NPC hooks (step 4)

Every NPC fight is a real fight, wherever it is on the map (the owner: « All real, as players' »): see « NPCs in the engine » above. `BgRules.seats` gives `av.bossSeats` against a captain or a general, `BgRules.blocks` lets a walker pass a place of enemy NPCs, `BgRules.ended` pays the end.

### Departures from Classic and the spec

- The one road of 13 places and a computed route (no real paths, no ground, no mines, no Irondeep or Coldtooth, no supply or troops, no turn-ins and so no summoned lord: Ivus, Lokholar).
- The 10 s alone to start a clock (`arathi.captureMs`, the engine's) is not Classic's channel.
- NPCs are seated past `fight.max` on their side, and the side facing a captain or a general seats `av.bossSeats` (15, invented, the spike's: the first value where the general's life stops deciding the length; the owner's « 10+ »). The NPC side's own players keep `fight.max` (5).
- `av.crowd` (10) and `av.rushMarshals` (2) are invented stall rules (the pick order of the spec stalled for ever without a crowd limit; since the DPS shaman's pull, #492, the Horde's assault holds a tower without it on two seeds of three, fewer still than with it; since a raised player keeps his new fight, #549, seed 3 is the one that stalls: pinned by `alterac.test.ts`); `av.hold` (2) and `av.longMs` (30 min) are invented.
- Each cave joins the road at its nearest place by straight distance (the dump's starts, unmoved): the Alliance at Stormpike Grave, the Horde at Tower Point. The Horde's way to the middle stays shorter, accepted as Classic's own map (#399).
- Killed guards and marshals stay dead (a tower saved gets its guards back, whole); a captain or a general dead stays dead.
- No bound on the match's length.
- Both sides' sellers have 29 goods: the 15 shared goods the dump gives to Stormpike's standing only are the Frostwolf's too since issue #383 (the importer's rule, `docs/content/content-zones-quests.md`; the rewards read `pvp.factions` as they are).

Tests: `tests/unit/bg/alterac.test.ts` (the road, the assault and the save, the picks one by one, the stall test, the pay, whole matches through the pilot and their replay, the road's ends and the starts' joins (#399)), `npcs.test.ts`, `queue`, `night`, `roster` and `config` extended; the block `bg` measures its rows (`docs/commands/balance.md`).
