import { pl, tr } from '../i18n/index.ts';
import type { MobDef, MobRank, ZoneDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import { stat } from './stats.ts';
import type { Game } from './game.ts';
import { factionOfZone, gainReputation, ofName } from './reputation.ts';
import { questMoney } from './scale.ts';
import { durationText, money, thousands } from './text.ts';
import type { Player } from './types.ts';
import type { Content } from '../content/types.ts';

/*
 * The zones' rares and their collections (the endgame's fifth pillar, CONFIG.rare). A rare the hero kills (a rare step,
 * a rare quest's target, or an ordinary fight that drew it) is away for its respawn: the time left is kept by monster id
 * as the game time it is back (Player.rareBack, read against Game.time: nothing ticks; the save keeps the ms left, `rareDown`, written at toSave). Every
 * rare killed counts in its zone's collection (Player.rares); the last one missing completes it, once per zone: a purse
 * and a gift of reputation with the zone's faction. The world has other players (stepOthers): a rare up may be killed
 * by someone else, which starts the same respawn as the hero's own kill would; that is the only draw here (`rng.world`).
 */

const C = CONFIG.rare;

/** A rare spawn: a rare or a rare elite. */
export const isRareRank = (rank: MobRank | undefined): boolean => rank === 'rare' || rank === 'rareElite';

/** How long a rare stays away once killed: its own timer (MobDef.respawn, seconds of game time; every rare has one). */
export const respawnMs = (m: MobDef): number => m.respawn! * 1000;

/** The game clock a player's rare timers are read against: the Game that owns the player binds itself (an unbound player reads 0). */
const clocks = new WeakMap<object, { time: number }>();
export const bindRareClock = (p: object, g: { time: number }): void => void clocks.set(p, g);
export const rareNow = (p: object): number => clocks.get(p)?.time ?? 0;

/** Where each rare's return was last changed: the travel memo's key reads it (travel-memo.ts). */
const gens = new WeakMap<object, number>();
export const rareGen = (p: object): number => gens.get(p) ?? 0;

let watched: { until: number } | null = null;
/** Runs `fn` and says the earliest game time a down rare it asked about is back (Infinity: none was read down). */
export function watchRares<T>(fn: () => T): { value: T; until: number } {
  const prev = watched;
  const w = { until: Infinity };
  watched = w;
  try {
    const value = fn();
    return { value, until: w.until };
  } finally {
    watched = prev;
    if (prev) prev.until = Math.min(prev.until, w.until);
  }
}

/** Whether a monster can be met now: a rare killed is away for its respawn; every other monster always is. */
export const rareUp = (p: Pick<Player, 'rareBack'>, m: MobDef): boolean => {
  if (!isRareRank(m.rank)) return true;
  const back = p.rareBack[m.id];
  if (!(back > rareNow(p))) return true;
  if (watched && back < watched.until) watched.until = back;
  return false;
};

/** The game ms before a killed rare is back (0: it is up). */
export const rareLeft = (p: Pick<Player, 'rareBack'>, m: MobDef): number => Math.max(0, (p.rareBack[m.id] ?? 0) - rareNow(p));

/**
 * A rare is away for `ms` of game time from now. An entry no longer down is deleted first, so a new kill lands at the end
 * of the map as it did when the countdown deleted the entries it had finished; one still down is overwritten in place.
 */
export function setRareDown(p: Pick<Player, 'rareBack'>, id: string, ms: number): void {
  const now = rareNow(p);
  if (!(p.rareBack[id] > now)) delete p.rareBack[id];
  p.rareBack[id] = now + ms;
  gens.set(p, rareGen(p) + 1);
}

/** The rares still away, by monster id, with the game ms left, in the map's order (the save's `rareDown`, the fingerprint). */
export function rareLeftAll(p: Pick<Player, 'rareBack'>): Record<string, number> {
  const now = rareNow(p);
  const out: Record<string, number> = {};
  for (const id in p.rareBack) if (p.rareBack[id] > now) out[id] = p.rareBack[id] - now;
  return out;
}

/**
 * The share of its time a rare is dead because of other players, by its zone's top level (CONFIG.rare.others.down): the
 * levelling zones are crowded, the endgame's open world thin.
 */
export const othersDown = (zone: ZoneDef): number => {
  const d = C.others.down;
  const t = Math.min(1, Math.max(0, (zone.maxLevel - 1) / (CONFIG.levels.max - 1)));
  return d.low + (d.cap - d.low) * t;
};

/** A rare's chance to be killed by someone else in one check (`everyMs`), for a stationary down share of `down`: rate = down / ((1 - down) × respawn). */
export const othersChance = (m: MobDef, down: number, everyMs: number = C.others.everyMs): number => 1 - Math.exp((-down / (1 - down) / respawnMs(m)) * everyMs);

const othersTable = new WeakMap<Content, Array<{ id: string; mob: MobDef; p: number }>>();

/**
 * The other players of the world (the owner on #31: « act as if other people in the world killed the rare before you came
 * sometime »): every `others.everyMs` of game time, each rare of the world that is up may have been killed by someone
 * else. Its respawn then starts as if killed now, in `rareBack` (it is not met before it is back, and the hero's own count
 * is untouched). The draws are on the `world` stream, one per rare up per check, in the world's order.
 */
export function stepOthers(g: Game, dt: number): void {
  const e = C.others.everyMs;
  if (Math.floor(g.time / e) === Math.floor((g.time - dt) / e)) return;
  let table = othersTable.get(g.content);
  if (!table) {
    table = g.content.zones.flatMap((z) => zoneRares(z).map((mob) => ({ id: mob.id, mob, p: othersChance(mob, othersDown(z)) })));
    othersTable.set(g.content, table);
  }
  const p = g.player;
  for (const r of table) if (!(p.rareBack[r.id] > g.time) && g.rng.world.chance(r.p)) setRareDown(p, r.id, respawnMs(r.mob));
}

/** Every rare (and rare elite) a zone lists, whatever the hero's level: its collection. */
export const zoneRares = (zone: ZoneDef): MobDef[] => zone.mobs.filter((m) => isRareRank(m.rank));

/** A zone's collection: its rares, how many of them the hero has killed, and whether all of them (a zone without one has none). */
export interface Collection {
  total: number;
  got: number;
  done: boolean;
}

export function collectionOf(g: Game, zone: ZoneDef = g.zoneDef()): Collection {
  const all = zoneRares(zone);
  const got = all.filter((m) => (g.player.rares[m.id] ?? 0) > 0).length;
  return { total: all.length, got, done: all.length > 0 && got === all.length };
}

/** A rare the hero has killed: its name is known (the world map shows « ? » for the others). */
export const rareKnown = (g: Game, m: MobDef): boolean => (g.player.rares[m.id] ?? 0) > 0;

/** The zones where the hero has killed a rare, in the world's order (the character window's « Collection »). */
export const collectionZones = (g: Game): ZoneDef[] => g.content.zones.filter((z) => collectionOf(g, z).got > 0);

/** A completed collection's purse: CONFIG.rare.collection.gold quests' money of the zone's top level. */
export const collectionGold = (zone: ZoneDef): number => Math.round(C.collection.gold * questMoney(zone.maxLevel));

/**
 * A rare falls (zone.ts fightEnd): its count, its respawn timer and the chat line that says it; the first kill of each
 * adds it to its zone's collection, and the last one missing completes it (once per zone).
 */
export function rareKilled(g: Game, m: MobDef): void {
  const p = g.player;
  const first = !((p.rares[m.id] ?? 0) > 0);
  p.rares[m.id] = (p.rares[m.id] ?? 0) + 1;
  const ms = respawnMs(m);
  setRareDown(p, m.id, ms);
  g.say(tr`${m.name} ne reviendra pas avant ≈ ${durationText(ms)}.`, 'faint');
  stat(g, 'rares');
  g.touch('save', 'tracker', 'inventory');
  const zone = g.zoneDef();
  if (!first || !zoneRares(zone).some((x) => x.id === m.id)) return;
  const c = collectionOf(g, zone);
  g.say(tr`Collection ${ofName(zone.name)} : ${c.got}/${c.total} rare${pl(c.total)}.`, c.done ? 'gold' : 'dim');
  if (c.done && !p.collections.includes(zone.id)) completeCollection(g, zone);
  // The collection's own achievement (« <Zone> Rares »), and the metas that count them.
  checkAch(g, 'rare', zone.id);
  checkAch(g, 'rares', zone.id);
}

/** Every rare of the zone has fallen: the purse and the faction's gift, once. */
function completeCollection(g: Game, zone: ZoneDef): void {
  const p = g.player;
  p.collections.push(zone.id);
  const gold = collectionGold(zone);
  p.gold += gold;
  const f = factionOfZone(g, zone);
  const rep = f ? gainReputation(g, f.id, C.collection.rep) : 0;
  const gift = [money(gold), rep ? tr`+${thousands(rep)} réputation auprès ${ofName(f!.name)}` : ''].filter(Boolean).join(tr(' et '));
  g.say(tr`Collection complète : tu as abattu tous les rares ${ofName(zone.name)} ! ${gift}.`, 'gold', undefined, 'collection');
  g.touch('save', 'hud', 'inventory');
}
