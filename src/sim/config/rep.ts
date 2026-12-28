/**
 * Reputation, 0..100 (a new hero starts at player.startRep). It drifts back toward `restAt` by `decayPerHour` per hour
 * of game time (never across it, rep.ts), so a rank is kept by behaviour. The vision's five ranks, from `min` up
 * (rep.ts repRank), each with its perks:
 * - `roll`: added to the hero's own Need and Greed rolls when a stranger rolls against them (« on te le laisse »);
 * - `price`: × what the hero pays the innkeeper and the Forge (the genre's reputation discounts);
 * - `needIfUsable`: the strangers' Need chance on an item they can use (null: loot.npc.needIfUsable), × `needK` when the
 *   hero has already chosen Need on it;
 * - `incidents`: incident slots a run gets on top of the one every run has (dungeon.incidentPerRun);
 * - `patience`: the group's patience at the start of a run (null: loot.patience.start);
 * - `goodTraits`: a stranger's chance to have a good trait (pro, généreux, fiable; a booster in the zone);
 * - `loyalty`: how the guild's members' loyalty drifts per hour of game time (guild.ts guildStep):
 *   the hero's name reaches them, a bad one makes them leave (under guild.leaveBelowLoyalty, at a natural moment).
 * The queue wait (queue.repFactor) and the strangers' ninja chance (traits.ninja) follow the reputation itself.
 */
import { tr } from '../../i18n/index.ts';
export const rep = {
  restAt: 60,
  /** 3 points an hour (1 at first: a rank, once earned, was kept for days without a dungeon). */
  decayPerHour: 3,
  ranks: [
    { id: 'ninja', min: 0, name: tr('Ninja notoire'), roll: 0, price: 1.4, needIfUsable: 1, needK: 1, incidents: 1, patience: 80, goodTraits: 0.02, loyalty: -6 },
    { id: 'douteux', min: 20, name: tr('Douteux'), roll: 0, price: 1.2, needIfUsable: 0.9, needK: 1, incidents: 1, patience: 90, goodTraits: 0.05, loyalty: -3 },
    { id: 'correct', min: 40, name: tr('Correct'), roll: 0, price: 1, needIfUsable: null, needK: 1, incidents: 0, patience: null, goodTraits: 0.1, loyalty: 0 },
    { id: 'fiable', min: 70, name: tr('Fiable'), roll: 10, price: 0.9, needIfUsable: null, needK: 0.85, incidents: 0, patience: null, goodTraits: 0.18, loyalty: 1 },
    { id: 'exemplaire', min: 90, name: tr('Exemplaire'), roll: 20, price: 0.8, needIfUsable: null, needK: 0.7, incidents: 0, patience: null, goodTraits: 0.25, loyalty: 2 },
  ],
} as const;
