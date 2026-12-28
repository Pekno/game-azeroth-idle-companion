import { tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import { checkAch } from './achievements.ts';
import { highestKnown } from './combat/spells.ts';
import type { Game } from './game.ts';
import { factionOf, raceById } from './hero.ts';
import { knownSpell } from './known.ts';
import { pricedFor } from './rep.ts';
import { factionOfZone, ofName, reached } from './reputation.ts';
import { money } from './text.ts';
import { legMs } from './zone/path.ts';
import type { MountTier } from './types.ts';
import type { Content, FlyerNames, WorldFlyer, ZoneDef } from '../content/index.ts';
import type { SpellDef } from '../content/types.ts';

/*
 * The mounts, at the Town's stables (the endgame's fourth pillar, CONFIG.mount): the first at level 40, the epic one at
 * 60, the big gold goals; a mount speeds the road (the walk between two steps, the flight to another zone, the walk back
 * from the inn, the ghost runs), not the fights. The sim's durations follow mountK, and the views read them. The flight
 * itself is on the flyer the zone's flight master gives the hero's side (flyerOf).
 */

const M = CONFIG.mount;
const Z = CONFIG.zone;

/**
 * What someone who is not the hero goes along the road on, at their level: the mount of its level (they had the gold, CONFIG.mount.level), or
 * a druid's Travel Form while no mount of theirs is faster. For the eye: the group walks at the hero's pace (roadK).
 */
export function roadByLevel(content: Content, cls: string, level: number): { tier: 0 | MountTier; travel: boolean } {
  const tier = level >= M.level[1] ? 2 : level >= M.level[0] ? 1 : 0;
  const f = M.roadSpells['Travel Form'];
  const travel = !!f && f > (tier ? M.speed[tier - 1] : 1) && !!content.classSpells[cls]?.lines.some((l) => l.line === 'Travel Form') && !!highestKnown(content, cls, 'Travel Form', null, level);
  return { tier, travel };
}

/** How much faster the hero goes on the road: 1 on foot, 1.6 on the first mount, 2 on the epic one. */
export const mountK = (g: Game): number => (g.player.mount ? M.speed[g.player.mount - 1] : 1);

/**
 * The road shift the hero has taken for this walk (zone.ts `shift`): the road spell they cast (Travel Form, Aspect of the Cheetah), its speed
 * (CONFIG.mount.roadSpells), and whether the walk is over and the fight posture cast again (`arrived`). Runtime: a walk lost to a reload is walked on at the normal pace.
 */
export interface RoadShift {
  line: string;
  k: number;
  arrived: boolean;
}

/**
 * The road spell the hero would shift into for a walk: the fastest they know (Travel Form 1.4, Aspect of the Cheetah 1.3: CONFIG.mount.roadSpells),
 * when it beats their mount (a mount faster than the shift: none); null when they know none.
 */
export function roadShiftOf(g: Game): { line: string; k: number; spell: SpellDef } | null {
  let best: { line: string; k: number; spell: SpellDef } | null = null;
  const floor = mountK(g);
  for (const [line, f] of Object.entries(M.roadSpells)) {
    if (f <= Math.max(floor, best?.k ?? 0)) continue;
    const spell = knownSpell(g, line);
    if (spell) best = { line, k: f, spell };
  }
  return best;
}

/**
 * How fast the hero walks the road: the mount's factor, or the road shift they have taken for this walk (Travel Form 1.4, Aspect of the
 * Cheetah 1.3: CONFIG.mount.roadSpells) when it is faster; 1 on foot. A shift is a cast, paid in mana and its global cooldown, made at the
 * walk's start and followed on arrival by the fight posture cast again (zone.ts queueShift, queueArrival): one not taken (no mana left for both,
 * a mount faster) leaves the walk at the normal pace. Only the walks use it (stepWaitMs, homeWalkMs, walkBackMs), not the flight, the ghost run or the fights.
 */
export function roadK(g: Game): number {
  const k = mountK(g);
  // (While the zone is being made there is no shift: the track is rolled on foot or on the mount.)
  const s = (g.zone as Game['zone'] | undefined)?.shift;
  return s && s.k > k ? s.k : k;
}

/**
 * The walk between two pulls of an outing, on the hero's mount or with a road spell (zone.pace.waitMs: 40 yards at Classic's run speed,
 * ≈ 5.7 s on foot, 3.6 s on the first mount, 2.9 s on the epic one; / roadK).
 */
export const stepWaitMs = (g: Game): number => {
  // The walk under way (sim/zone/walk.ts, issue #285): its yards at Classic's run speed; none planned yet, the step with no spot (40 yards).
  const leg = (g.zone as Game['zone'] | undefined)?.leg;
  // (A step with no spot keeps its rounded `waitMs`; a walk the group skips is 0 yards.)
  return (leg && !(leg.flat && leg.yd === Z.pace.walkYards) ? legMs(leg, roadK(g)) : Z.pace.waitMs / roadK(g)) + (leg?.aroundMs ?? 0);
};

/**
 * The walk home along the road with the Hearthstone on its cooldown (#42): the road walked out (zone.ts `walked`, in ms on foot) at the
 * hero's pace now, so a mount bought on the way shortens it; at least 1 ms (a leg of its own).
 */
export const homeWalkMs = (g: Game): number => Math.max(1, Math.round(g.zone.walked / roadK(g)));

/** The flight to another zone (zone.travelMs / mountK): the flight itself, between the two Towns. */
export const travelMsOf = (g: Game): number => Z.travelMs / mountK(g);

/** The walk back out of the inn after the night (zone.inn.walkMs / roadK). */
export const walkBackMs = (g: Game): number => Z.inn.walkMs / roadK(g);

/**
 * The flyer the flight master of the hero's zone gives the hero's side (Classic's: the gryphon at Stormwind, the hippogryph
 * at Darnassus, the wind rider at Orgrimmar, the bat at the Undercity): the world's `flyers` entry, with its model.
 */
export function flyerOf(g: Game): WorldFlyer {
  return flyerAt(g, g.zoneDef());
}

/** The flyer the flight master of this zone gives the hero's side. */
export function flyerAt(g: Game, zone: ZoneDef): WorldFlyer {
  const side = factionOf(g.content, g.hero.race)?.id === 'alliance' ? 'alliance' : 'horde';
  const id = zone.flyers[side];
  const f = g.content.flyers.find((x) => x.id === id);
  if (!f) throw new Error(`The flyer "${id}" of ${zone.id} is not one of the world's flyers`);
  return f;
}

/** The base's French words for a flyer (name and masters); a flyer without them is an error (the validation checks each). */
export function flyerNamesOf(content: Content, flyerId: string): FlyerNames {
  const n = content.flyerNames[flyerId];
  if (!n) throw new Error(`The flyer "${flyerId}" has no entry in the base's flyerNames`);
  return n;
}

/** The flyer's name in the chat, as WoW's French client says them (« à dos de gryphon », « de hippogriffe »). */
export const flyerName = (g: Game): string => flyerNamesOf(g.content, flyerOf(g).id).name;

/** The word of the flight master's title (« gryphons », « coursiers du vent »): « Maître des <masters> ». */
export const flyerMasters = (g: Game): string => flyerNamesOf(g.content, flyerOf(g).id).masters;

/** A mount's name: the hero's race's (the base's `mounts`), else « Monture » and « Monture épique ». */
export function mountName(g: Game, tier: 1 | 2): string {
  const own = raceById(g.content, g.player.race)?.mounts?.[tier - 1];
  return own ?? (tier === 1 ? tr('Monture') : tr('Monture épique'));
}

/** The epic mount's discount here: the Town's faction (the zone's) holds the hero Exalté (CONFIG.reputation.goods.discount). */
export const mountDiscount = (g: Game): boolean => {
  const f = factionOfZone(g);
  return !!f && reached(g, f.id, CONFIG.reputation.goods.discount);
};

/** A mount's price as the hero pays it here: the epic one −20 % at an Exalté faction's Town, all at their reputation rank's rate. */
export const mountPrice = (g: Game, tier: 1 | 2): number => pricedFor(g, Math.round(M.price[tier - 1] * (tier === 2 && mountDiscount(g) ? 1 - M.discount : 1)));

/** The stables are at the Town: their purchases only happen while the Town window is open, like the innkeeper's. */
const TOWN = tr('Les écuries sont en ville : passe la nuit à l’auberge.');

/** Why a mount can't be bought now (null: it can): the level, one as fast or faster already, the gold, the Town. */
export function mountBlock(g: Game, tier: 1 | 2): string | null {
  const p = g.player;
  if (p.level < M.level[tier - 1]) return tr`Il faut être niveau ${M.level[tier - 1]}.`;
  if (p.mount >= tier) return p.mount === tier ? tr('Tu as déjà cette monture.') : tr('Tu as déjà une monture plus rapide.');
  const price = mountPrice(g, tier);
  if (p.gold < price) return tr`Il te faut ${money(price)}.`;
  if (!g.zone.shop) return TOWN;
  return null;
}

/** « Acheter » at the stables (the `buyMount` command, at the Town). */
export function buyMount(g: Game, tier: 1 | 2): boolean {
  const why = mountBlock(g, tier);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const price = mountPrice(g, tier);
  const f = factionOfZone(g);
  p.gold -= price;
  p.mount = tier as MountTier;
  checkAch(g, 'mount');
  const off = tier === 2 && mountDiscount(g) && f ? tr` (−${Math.round(M.discount * 100)} %, Exalté auprès ${ofName(f.name)})` : '';
  g.say(tr`Tu achètes ta monture : ${mountName(g, tier)}, ${money(price)}${off}. +${Math.round((M.speed[tier - 1] - 1) * 100)} % de vitesse sur la route !`, 'gold', 'loot');
  g.touch('inventory', 'hud', 'save', 'shop', 'tracker');
  return true;
}

/**
 * What the stables have new for the hero tonight, once a session each (zone.ts openShop opens the Town window on its tab
 * for it): the next mount once the level and the gold are there. Null: nothing.
 */
export function stablesNews(g: Game): string | null {
  for (const tier of [2, 1] as const) {
    if (g.player.mount < tier && g.player.level >= M.level[tier - 1] && g.player.gold >= mountPrice(g, tier)) return `mount:${tier}`;
  }
  return null;
}
