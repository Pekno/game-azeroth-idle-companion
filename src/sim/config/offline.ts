/**
 * The offline catch-up (sim/offline.ts; Poke'Catch's, the vision's « Hors-ligne : zones plein rendement »): an absence
 * of `minMs` or more (wall-clock ms, measured by the UI from the save's `savedAt` or the time the tab was hidden; the
 * sim never reads the clock) is played as the zone would have played it, the player's own settings piloting (the
 * roll policy, auto-travel, the invitation and recruit policies (« Je décide » recruits nobody), the inn's window running
 * out its timer, no purchase at the registrar, the emissary, the stables or the goods vendor), up to `capMs` (Poke'Catch's 8 h). A shorter absence is a plain resume.
 * Never a raid. Random dungeons (the vision's « donjons rendement réduit », R4) take a `share` of the absence's time, spread over
 * it (the pilot queues whenever the runs' time is under the share of the time played, and at least `minLeftMs` of the absence is
 * left, so a short absence stays in the zone): the runs are real, at Classic's full XP and loot, no multiplier; the player's own
 * roll policy, recruitment and wishlist apply. A run is not in the save, so one still going at the end plays on up to `overrunMs`,
 * then the group gives up (the `giveUpRun` command). The setting « Donjons en mon absence » (settings.awayDungeons) turns it off.
 * `dungeons.share` is the share of a player with no history; the player's own habit (sim/habit.ts, issue #11: the share of their online
 * play spent in random dungeons) replaces it as they play: the habit blends it in as `habit.priorMs` of play at that share (a hero's
 * first two hours online count as much as the default), and forgets past `habit.windowMs` of play (a day: a few sessions).
 * A run under way when the player left is not caught up (the run waits). The guild's members progress meanwhile (guild.offline).
 */
export const offline = { capMs: 8 * 3_600_000, minMs: 60_000, dungeons: { share: 0.25, minLeftMs: 60 * 60_000, overrunMs: 60 * 60_000 }, habit: { priorMs: 2 * 3_600_000, windowMs: 24 * 3_600_000 } } as const;
