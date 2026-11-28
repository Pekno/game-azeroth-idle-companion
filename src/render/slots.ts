import { foeBox } from './monsters.ts';
import { GZ } from './scene.ts';
import { PARTY_HOME } from './stage.ts';
import { isCasterPet, petsOf } from '../sim/pet.ts';
import type { Content } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import type { Mate } from '../sim/types.ts';
import type { Fight, Unit } from '../sim/combat/types.ts';

/* Where the party stands in the zone and the arena's scenes (DOM-free: the tests read it). */

/** Party slots (middles), leader first: the leader stands closest to the monsters, the others a little behind or in front. */
export { PARTY_HOME as HOME };
export const FEET = [GZ + 20, GZ + 16, GZ + 22];
const isTank = (m: Mate) => Number(m.role === 'tank' && !m.me);

/** The group in slot order: a partner tank leads, then the hero, then the others. */
export function groupOrder(game: Game): Mate[] {
  return [...game.group].sort((a, b) => isTank(b) - isTank(a) || Number(!!b.me) - Number(!!a.me));
}

/**
 * The scene's party in slot order: the group's, and each hunter's pet (outside the group) in front of its owner, behind
 * a partner tank. The hunter stands back from the monsters the pet holds, and shoots from there.
 */
export function partyOrder(game: Game): Mate[] {
  const order = groupOrder(game);
  for (const pet of petsOf(game)) {
    const at = order.findIndex((m) => m.name === pet.owner);
    if (at >= 0) order.splice(at, 0, pet);
  }
  return order;
}


/** Slot `k`'s middle and feet. */
export const slotAt = (k: number): readonly [number, number] => [PARTY_HOME[k] ?? PARTY_HOME[PARTY_HOME.length - 1] - 26 * (k - PARTY_HOME.length + 1), FEET[k] ?? GZ + 18];

/** How far from its owner a pet stands: half a slot (in the gap to the next member), a melee pet in front of them, a caster pet behind. */
const PET_AHEAD = 13;
/** The pets' line: in front of every member's feet (FEET), so a full group never stands over them. */
const PET_FEET = GZ + 25;

/** Where a pet stands beside its owner (middle x at `ownerX`, `j` pets already placed): a caster behind them, a melee pet in front. */
export const petSpot = (ownerX: number, caster: boolean, j = 0): readonly [number, number] => [ownerX + (caster ? -PET_AHEAD : PET_AHEAD), PET_FEET - 2 * j];

/**
 * Slot `k`'s middle and feet in `order` (the party with its pets): the members in their group's slots, a hunter as far
 * back as any ranged; a pet beside its owner on a line of its own, in the gap between two members' slots and nearer the
 * eye than any of them (a pet on a line behind the members stood hidden behind the next one in a full group), a melee pet
 * in front of them (it runs to the monster when the fight opens) and a caster pet behind them (it casts from there).
 * Nobody leads: the monsters walk to whoever holds them (render/combat.ts).
 */
export const slotsOf = (game: Game, order: readonly Mate[]) => {
  const members = order.filter((m) => !m.pet);
  const pets = order.filter((m) => m.pet);
  return (k: number): readonly [number, number] => {
    const m = order[k];
    if (!m) return slotAt(k);
    if (!m.pet) return slotAt(members.indexOf(m));
    const owner = members.find((o) => o.name === m.owner);
    const x = owner ? slotAt(members.indexOf(owner))[0] : slotAt(k)[0];
    return petSpot(x, !!m.creature && isCasterPet(game.content, m.creature), pets.indexOf(m));
  };
};


/** Where a caster pet's bolt leaves and its charge gathers: its head (undefined for anyone else, or while its sheet loads). */
export function handOf(game: Game, m: Mate): readonly [number, number] | undefined {
  if (!m.pet || !m.creature) return undefined;
  return petHand(game.content, m.creature);
}

/** A caster pet's head, from its creature: where its bolt leaves (undefined for a pet that swings, or while its sheet loads). */
export function petHand(content: Content, creature: string): readonly [number, number] | undefined {
  if (!isCasterPet(content, creature)) return undefined;
  const box = foeBox({ display: content.creatures[creature].display });
  return box ? [Math.round(box.front), -box.ay] : undefined;
}

/**
 * The loose ring a shaman's totems are planted on, as (dx, dy) from their feet (the monsters come from the right): the first
 * a little in front and nearer the eye, the next behind them, then two further back, a shade higher on the screen (their
 * feet draw behind the shaman's: a back one stands at least 8 px to one side, so its body is never fully hidden). One list per count, so a pair
 * is not a half row and four are not a line.
 */
const TOTEM_RING: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [],
  [[16, 5]],
  [[16, 5], [-15, 3]],
  [[17, 5], [-17, 3], [8, -8]],
  [[17, 5], [-17, 3], [9, -8], [-9, -8]],
];

/**
 * Where the `i`-th of `n` totems of a shaman standing at (`ownerX`, `ownerFeet`) is planted: on a loose ring about their feet
 * (TOTEM_RING), some in front of them and some behind, at slightly different depths, so the depth sort places them among the
 * group and the monsters without hiding the shaman. The ring is ordered by element by the caller; more than four reuse the last
 * place pushed out by a few px.
 */
export function totemSpot(ownerX: number, ownerFeet: number, i: number, n: number): readonly [number, number] {
  const ring = TOTEM_RING[Math.min(n, TOTEM_RING.length - 1)];
  const [dx, dy] = ring[Math.min(i, ring.length - 1)] ?? [15, 5];
  const extra = Math.max(0, i - (ring.length - 1));
  return [ownerX + dx + extra * 6, ownerFeet + dy];
}

/** The element order of a totem row: earth, fire, water, air (by the totem's id suffix). */
const TOTEM_ORDER = ['earth', 'fire', 'water', 'air'];

/** A totem unit of the fight, as the scenes need it: its id, owner and element. */
export interface TotemLike {
  id: string;
  owner?: string;
  totemElement?: string;
}

/**
 * Where each totem of a fight stands (by unit id), given where each owner stood at the pull (`homes`, by unit id). A totem whose
 * owner has no home (a raid seat that isn't drawn) is left out. Every totem the fight has had is placed, standing or not: a record
 * of one that has just ended still needs its spot.
 */
export function totemSpots(totems: Iterable<TotemLike>, homes: ReadonlyMap<string, readonly [number, number]>): Map<string, readonly [number, number]> {
  const byOwner = new Map<string, TotemLike[]>();
  for (const t of totems) {
    if (!t.owner || !homes.has(t.owner)) continue;
    const row = byOwner.get(t.owner) ?? [];
    row.push(t);
    byOwner.set(t.owner, row);
  }
  const out = new Map<string, readonly [number, number]>();
  for (const [owner, row] of byOwner) {
    row.sort((a, b) => TOTEM_ORDER.indexOf(a.totemElement ?? '') - TOTEM_ORDER.indexOf(b.totemElement ?? ''));
    const [x, feet] = homes.get(owner)!;
    row.forEach((t, i) => out.set(t.id, totemSpot(x, feet, i, row.length)));
  }
  return out;
}

/**
 * The totems of a fight: where each one stands (every one it has had, by unit id) and the ones standing now. A totem is
 * planted where its shaman stood at the pull (their home slot; an enemy shaman's, where they stand: `foes`, by unit id), and stays there
 * whatever the shaman's choreography does.
 */
export function fightTotems(combat: Fight, units: ReadonlyMap<string, Mate>, party: ReadonlyArray<{ mate: Mate; home: number; feet: number }>, foes?: ReadonlyMap<string, readonly [number, number]>): { spots: Map<string, readonly [number, number]>; standing: Unit[] } {
  const homes = new Map<string, readonly [number, number]>(foes ?? []);
  for (const [id, mate] of units) {
    const p = party.find((q) => q.mate === mate);
    if (p) homes.set(id, [p.home, p.feet]);
  }
  const all = [...combat.units.values()].filter((u) => u.kind === 'totem');
  return { spots: totemSpots(all, homes), standing: combat.totems };
}
