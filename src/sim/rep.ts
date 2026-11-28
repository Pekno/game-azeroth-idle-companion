import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import type { Player } from './types.ts';

/*
 * Reputation's ranks and what they bring (CONFIG.rep): the vision's five, from Ninja notoire to Exemplaire. One source
 * for the sim (rolls, prices, strangers, incidents, patience) and the UI (the character window, the HUD, the summary).
 * The decay toward CONFIG.rep.restAt is a pure function of game time: nothing here draws from a random stream.
 */

export type RepRank = (typeof CONFIG.rep.ranks)[number];
export type RepRankId = RepRank['id'];

/** The rank a reputation reads as: the highest whose `min` it reaches. */
export function repRank(rep: number): RepRank {
  const R = CONFIG.rep.ranks;
  let out: RepRank = R[0];
  for (const r of R) if (rep >= r.min) out = r;
  return out;
}

/** The hero's rank. */
export const heroRank = (g: Game): RepRank => repRank(g.player.rep);

/** × what the hero pays the innkeeper and the Forge (Fiable 0.9 … Ninja notoire 1.4). */
export const priceK = (g: Game): number => heroRank(g).price;

/** A price in copper as the hero pays it, by their rank (never under 1 for something that costs). */
export const pricedFor = (g: Game, copper: number): number => (copper > 0 ? Math.max(1, Math.round(copper * priceK(g))) : 0);

/** What the hero's rank adds to their own Need and Greed rolls against a stranger. */
export const rollBonus = (g: Game): number => heroRank(g).roll;

/**
 * A stranger's chance to Need an item they can use, by the hero's rank: more for a bad rank, less (× needK) on an item
 * the hero has already chosen Need on, for a good one.
 */
export function strangerNeed(g: Game, heroNeeds: boolean): number {
  const r = heroRank(g);
  return (r.needIfUsable ?? CONFIG.loot.npc.needIfUsable) * (heroNeeds ? r.needK : 1);
}

/** Incident slots a run gets: one, and the bad ranks' extra. */
export const incidentSlots = (g: Game): number => 1 + heroRank(g).incidents;

/** The group's patience when a run starts, by the hero's rank. */
export const startPatience = (g: Game): number => heroRank(g).patience ?? CONFIG.loot.patience.start;

/**
 * Reputation drifts back toward CONFIG.rep.restAt by decayPerHour per hour of game time, never across it: a rank is
 * kept by behaviour. Silent (no chat line).
 */
export function decayRep(p: Player, dt: number): void {
  const R = CONFIG.rep;
  const d = (R.decayPerHour * dt) / 3_600_000;
  if (p.rep > R.restAt) p.rep = Math.max(R.restAt, p.rep - d);
  else if (p.rep < R.restAt) p.rep = Math.min(R.restAt, p.rep + d);
}
