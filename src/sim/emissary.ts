import { tr } from '../i18n/index.ts';
import type { Person, ReputationDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { factionById, factionClosed } from './reputation.ts';
import { buildTowns, nearestAmong, quartermastersAmong, usableTown, zoneFactionWithoutQuartermaster, type Town } from './towns.ts';
import { heroAt, nightTown } from './zone/walk.ts';

/*
 * The « Émissaire » page is the faction quartermaster's (issue #516, the owner, 2026-12-21): it holds what the quartermaster standing where the hero stands sells (`Person.sells`: the faction's goods,
 * recipes, food, mantles) and takes (`Person.takes`: its turn-ins, exchanges, raid doors, the tabard). Three places hold it: a town (the night's, or the one a town order walked to), the outpost of a
 * quartermaster who stands in none (a town order the player gives from the zone map, never made by itself) and a run's place (CONFIG.towns.quartermasterStops: once the group has walked to his node,
 * until the run ends). The zone's own faction (`factionOfZone`) is another thing: whose reputation this zone's play pays, and the tracker's.
 */

/** The run's node a quartermaster stands at, as its index on the run's route (the importer's frame `[x, y, f]`, CONFIG.towns.quartermasterStops), or -1: not on this run's route. */
function stopIndex(g: Game, p: Person): number {
  const r = g.run;
  const at = r ? CONFIG.towns.quartermasterStops[r.dungeon.id]?.[p.entry] : undefined;
  return r && at ? r.map.route.findIndex((n) => n.x === at[0] && n.y === at[1] && n.f === at[2]) : -1;
}

/** The people of the instance the hero's run is in, who serve a faction open to him, the group has walked to. */
function reachedInRun(g: Game): Person[] {
  const r = g.run;
  if (g.mode !== 'dungeon' || !r || r.mode === 'done') return [];
  return quartermastersAmong(g, r.dungeon.people ?? []).filter((p) => {
    const i = stopIndex(g, p);
    return i >= 0 && r.i >= i;
  });
}

/** The quartermasters whose page is open where the hero stands: in a run, the ones reached; in the zone, the night's town's (or the order's: `ZoneState.town`). */
export function quartermastersHere(g: Game): Person[] {
  if (g.mode === 'dungeon') return reachedInRun(g);
  if (g.mode !== 'zone') return [];
  const town = nightTown(g);
  return town ? quartermastersAmong(g, town.people) : [];
}

/** The page can be used now: the Town window is open (zone), or the run stands at a quartermaster. */
export const pageOpen = (g: Game): boolean => (g.mode === 'dungeon' ? reachedInRun(g).length > 0 : !!g.zone.shop);

const factionsOf = (g: Game, ids: Iterable<string>): ReputationDef[] => {
  const out: ReputationDef[] = [];
  for (const id of new Set(ids)) {
    const f = factionById(g, id);
    if (f && !factionClosed(g, id)) out.push(f);
  }
  return out;
};

/** The factions whose goods a quartermaster here sells (the world's order of the quartermasters). */
export const sellingHere = (g: Game): ReputationDef[] => factionsOf(g, quartermastersHere(g).flatMap((p) => p.sells ?? []));
/** The factions whose turn-ins a quartermaster here takes. */
export const takingHere = (g: Game): ReputationDef[] => factionsOf(g, quartermastersHere(g).flatMap((p) => p.takes ?? []));
/** Every faction the page here serves: sold first, then taken (the tabard, the exchanges and the raid doors are the quartermaster's of either). */
export const factionsHere = (g: Game): ReputationDef[] => factionsOf(g, [...quartermastersHere(g).flatMap((p) => [...(p.sells ?? []), ...(p.takes ?? [])]), ...legacyHere(g)]);

/** The zone town's own faction that no quartermaster serves (the capitals' reputations): the tabard stays on the page of its zone's towns, as before. */
function legacyHere(g: Game): string[] {
  const town = g.mode === 'zone' ? nightTown(g) : null;
  const f = town ? zoneFactionWithoutQuartermaster(g, town.zone) : null;
  return f ? [f.id] : [];
}

/** The faction is served here (sells or takes). */
export const servedHere = (g: Game, factionId: string): boolean => factionsHere(g).some((f) => f.id === factionId);

/** Said once as the group walks to a quartermaster's node on a run (run.ts, one node at a time): his page is open on the tracker until the run ends. */
export function arrivedAtQuartermaster(g: Game): void {
  const r = g.run;
  if (!r) return;
  for (const p of quartermastersAmong(g, r.dungeon.people ?? [])) {
    if (stopIndex(g, p) !== r.i) continue;
    g.say(tr`${p.name} se tient là : sa page (Émissaire) s’ouvre depuis le suivi du donjon, jusqu’à la fin de la sortie.`, 'gold');
    g.touch('shop', 'tracker');
  }
}

/**
 * The town (an outpost too) the hero's side may use whose quartermaster serves the faction, nearest first (the zone, then the continent, then anywhere): where a goal sends the hero (the player's click gives the order).
 * `what`: the goods he sells, the turn-ins he takes, or either. Null: none stands in a town (Lokhtos stands in a dungeon).
 */
export function quartermasterTown(g: Game, factionId: string, what: 'sells' | 'takes' | 'any'): Town | null {
  const serves = (p: Person): boolean => (what !== 'takes' && !!p.sells?.includes(factionId)) || (what !== 'sells' && !!p.takes?.includes(factionId));
  const pool = buildTowns(g.content).filter((t) => usableTown(g, t) && quartermastersAmong(g, t.people).some(serves));
  return nearestAmong(g, heroAt(g), g.player.zone, pool);
}

/** « Lokhtos Darkbargainer » or « Gorn One Eye et Meilosh »: who holds the page, for a title or a chat line. */
export const quartermasterNames = (g: Game): string => quartermastersHere(g).map((p) => p.name).join(' · ');
