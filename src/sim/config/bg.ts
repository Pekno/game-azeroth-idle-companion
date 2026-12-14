/**
 * Battlegrounds (sim/bg/, issue #240): one engine, a rule module per battleground; Arathi Basin first.
 *
 * WARNING: the numbers marked « Classic » are the spec's reading of CMaNGOS `BattleGroundAB` and of the client's brackets,
 * NOT re-read from the core's source, except Warsong Gulch's numbers, which are marked « re-read » (#272). The numbers marked « invented » are departures of this game, each with
 * its reason in docs/sim/battlegrounds.md. A number is corrected in this one file.
 *
 * - `brackets` (Classic): the levels a match is played in, [from, to]; a hero plays in his own. 10-19 is Warsong Gulch's first.
 * - `prepMs` (Classic): the preparation, the two sides held at their start before the gates open.
 * - `stepMs` (invented): the map's step; the fights seated advance on the game's own ticks.
 * - `waveMs` (Classic): the graveyards raise their dead together, every 30 s from the gates' opening.
 * - `fight` (invented): `max` players a side in one fight at a place (a real engine fight costs 8-15 ms of CPU at 5 against 5),
 *   the others wait and come in as a slot opens; `maxMs` breaks off a fight that does not end (two healers) as a draw.
 * - `restPctS` (invented): life and mana a player out of a fight regains, % a second.
 * - `travel` (invented): yards × `roadK` ÷ speed; `footYdS` yards a second on foot, times the `mount` rows [from level, k] (a mount from 40, the epic one at 60).
 * - `pick.everyMs` (invented): the least time between two choices of objective for one player.
 * - `stranger`: `healer` the odds a stranger heals; `levelWeight` [bottom, top] of a bracket (invented), rising linearly; `rankGs` the
 *   gear score a rank 14 adds at 60 (invented).
 * - `twink` (spec): at 20-49 a stranger slot, on both sides, is a twink at the bracket's top level and `gs` times a green doll's, by bracket's `share`.
 * - The 10-19 twink share (0.15) reuses the 20-29 bracket's number (invented, reused).
 * - `warsong`: `win` (3, `BG_WS_MAX_TEAM_SCORE`), `dropMs` (`BG_WS_FLAG_DROP_TIME`), `respawnMs` (`BG_WS_FLAG_RESPAWN_TIME`), `captureKills` (kills' honor of a capture) and `winKills` (`BG_WS_NORMAL_WIN_KILLS`: kills' honor of the win, paid by `BattleGround::EndBattleGround` through `RewardHonorToTeam(GetBonusHonorFromKill(m_honorWinKills), winner)`): Classic, re-read from mangos-classic `BattleGroundWS.h` / `.cpp` (#272);
 *   `capMs` (invented): the match's safety cap, 2 h, more captures wins, equal is a draw; `longMs` (invented): the UI's « long match » cue; `nearWin`, `escorts`, `defenders` (invented): the score warning, the escorts and defenders the picks want.
 * - `queue.waitMs` (invented): the wait, uniform [least, most], game time; `proposalMs` (invented): the proposal's length, that of this game's dungeon proposal (`CONFIG.queue.proposalMs`), not Classic's invitation.
 * - `deserterMs` (Classic): 15 min without queueing for a battleground after leaving one.
 * - `honor` (spec): every `everyScore` resources of a side pay the hero a kill's honor; a victim killed again in the match pays `sameVictimK` of the last.
 * - `marks` (Classic, recalled, #243): the Marks of Honor of a match's end, `win` for the winners and `loss` for the losers (CMaNGOS `BattleGround::EndBattleGround`).
 * - `rep` (Classic, recalled, #243): `arathi` pays `value` reputation with the hero's side's faction every `everyScore` resources
 *   (`BattleGroundAB` reputation ticks, `RewardReputationToTeam(509, 510, 10, team)`; the holiday weekend's rates are not played);
 *   `capture` the reputation of a flag captured (Warsong Gulch, 35, called by #242): Classic, re-read from `BattleGroundWS.h` (#272): `BG_WS_NORMAL_FLAG_CAPTURE_REPUTATION`.
 * - `officers` (the world, #243): where each Arathi Basin faction's goods are sold, the zone (« Arathi Highlands ») whose emissary holds them.
 *   `marks` and `rep.arathi` above are the planner's recall of mangos-classic, NOT re-read from its source.
 * - `arathi` (Classic): `captureMs` alone at a base to assault it, `contestMs` for it to be held; the first side to `win`
 *   resources wins; `nearWin` (the spec's reading, not re-read from the core): the score at which `bgNear` warns that a side is close; `hold` (invented, #275, the owner: « Holders: start at 2 »): the players of a side who stay at a base it holds or assaults while no more than that many stand there; `tick` by bases held, 1 to 5: [ms between two ticks, resources a tick].
 * - `av` (Alterac Valley, #236): `bracket` (Classic: 51-60, one bracket, no twink); the honor (in kills' honor, `*Kills`) and reputation (`*Rep`) of the core, re-read from mangos-classic `BattleGroundAV.h` / `.cpp`
 *   (docs/content/content-zones-quests.md, « Alterac Valley: the numbers read from the core »): `burnMs` (`BG_AV_CAPTIME`, 4 min, a tower's and a graveyard's clock), a tower destroyed (`towerKills`, `towerRep`), a captain (`captainKills`, `captainRep`),
 *   the general (`generalKills`, `generalRep`), and at the match's end each tower still held (`endTowerKills`, `endTowerRep`), each graveyard held (`endGraveyardRep`: the core's loop counts towers too, so a tower pays twice) and a captain alive (`endCaptainKills`, `endCaptainRep`);
 *   `bossSeats` (invented, the owner: « 10+ checked by a spike »; 15, the spike's first value where the general's life stops deciding the match's length): the players of a side seated against a captain or a general;
 *   `crowd` (invented, the spike's): a good move skips an objective that already has that many of the player's side at it or walking to it (without it the picks stall for ever);
 *   `hold` (invented, as `arathi.hold`): the players of a side who stay at a place it is assaulting; `rushMarshals` (invented): the enemy general's place is skipped while he has more marshals than that;
 *   `longMs` (invented): the UI's « match long » cue, which ends nothing (only a general's death does).
 */
export const bg = {
  brackets: [[10, 19], [20, 29], [30, 39], [40, 49], [50, 59], [60, 60]] as ReadonlyArray<readonly [number, number]>,
  prepMs: 120_000,
  stepMs: 1000,
  waveMs: 30_000,
  fight: { max: 5, maxMs: 180_000 },
  restPctS: 3,
  travel: { roadK: 1.2, footYdS: 7, mount: [[40, 1.6], [60, 2]] as ReadonlyArray<readonly [number, number]> },
  pick: { everyMs: 15_000 },
  stranger: { healer: 0.2, levelWeight: [1, 4] as readonly [number, number], rankGs: 0.05 },
  twink: { gs: 2, share: [0.15, 0.15, 0.1, 0.05, 0, 0] as readonly number[] },
  queue: { waitMs: [60_000, 300_000] as readonly [number, number], proposalMs: 12_000 },
  deserterMs: 900_000,
  honor: { everyScore: 330, sameVictimK: 0.9 },
  marks: { win: 3, loss: 1 },
  rep: { arathi: { everyScore: 200, value: 10 }, capture: 35 },
  officers: { 'faction:509': 'zone:45', 'faction:510': 'zone:45', 'faction:729': 'zone:36', 'faction:730': 'zone:36' } as Readonly<Record<string, string>>,
  warsong: { win: 3, nearWin: 2, dropMs: 10_000, respawnMs: 23_000, capMs: 7_200_000, longMs: 1_800_000, captureKills: 2, winKills: 1, escorts: 2, defenders: 3 },
  av: {
    bracket: [51, 60] as readonly [number, number],
    burnMs: 240_000,
    towerKills: 3, towerRep: 12,
    captainKills: 3, captainRep: 125,
    generalKills: 4, generalRep: 350,
    endTowerKills: 2, endTowerRep: 12,
    endGraveyardRep: 12,
    endCaptainKills: 2, endCaptainRep: 125,
    bossSeats: 15,
    crowd: 10,
    hold: 2,
    rushMarshals: 2,
    longMs: 1_800_000,
  },
  arathi: {
    captureMs: 10_000,
    contestMs: 60_000,
    win: 2000,
    nearWin: 1800,
    hold: 2,
    tick: [[12_000, 10], [9000, 10], [6000, 10], [3000, 10], [1000, 30]] as ReadonlyArray<readonly [number, number]>,
  },
} as const;
