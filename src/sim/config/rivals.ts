/**
 * The world's other guilds' own life (sim/rivals.ts, sim/guild.ts): the weekly ranking of the faction's guilds and their
 * poaching of the hero's members. These numbers are invented, with no Classic source (a departure: Classic has no ranking
 * and no courting of a guild's members).
 * `shown`: rivals listed in « Classement »; `pace`: bosses a week for the top guild, rate(i) = top / (1 + i / mid), with a
 * ±jitter from the name's hash; `poach`: a rival courts one free member under `below` loyalty every `everyMs`, who decides
 * within `decideMs` (leaving under `leaveBelow`), « Lui parler » gives `talkLoyalty` for `talkCost` copper, `awayMax`
 * courtships at most per catch-up.
 */
export const rivals = {
  shown: 10,
  pace: { top: 1, jitter: 0.15 },
  poach: { everyMs: 6 * 3_600_000, below: 40, decideMs: 3_600_000, leaveBelow: 30, talkLoyalty: 10, talkCost: 50_000, awayMax: 1 },
} as const;
