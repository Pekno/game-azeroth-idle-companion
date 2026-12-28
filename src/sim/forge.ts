import { tr } from '../i18n/index.ts';
import { CONFIG } from './config.ts';
import { stat } from './stats.ts';
import { HERO_ID } from './combat-party.ts';
import type { Unit } from './combat/index.ts';
import type { Game } from './game.ts';
import { priceK } from './rep.ts';
import { durPoints, hasDurability, itemRepairCost } from './scale.ts';
import { joinSegs, money, msg, type Seg } from './text.ts';
import type { Item, SlotKey } from './types.ts';

/*
 * Durability and the Forge (CONFIG.wear, CONFIG.repair): Classic's, as CMaNGOS mangos-classic has it. What blows and deaths take
 * from the hero's worn items, in points, and what the blacksmith asks to give them back at the Town: each night with
 * « Réparer automatiquement » (zone.ts openShop), or « Réparer tout » in the Town window. The only draws are blowWear's, from
 * the `wear` stream (game.ts), never the fight's own.
 */

/**
 * Classic's 19 equipment slots in its own order (the order the Forge repairs them in, and the one Player::DurabilityLossByDamage
 * draws from with urand(0, 18)): the shirt and the tabard are worn but have no durability (hasDurability: the dump gives them none), so a hit to either wears nothing.
 */
export const CLASSIC_SLOTS: readonly SlotKey[] = [
  'head', 'neck', 'shoulders', 'shirt', 'chest', 'waist', 'legs', 'feet', 'wrist', 'hands',
  'ring', 'ring2', 'trinket', 'trinket2', 'back', 'weapon', 'offhand', 'ranged', 'tabard',
];

/** Sets an item's durability in points, 0..maxDur; whole again, the field goes (as new). */
function setDur(it: Item, points: number): void {
  const max = it.maxDur ?? 0;
  const v = Math.min(max, Math.max(0, Math.trunc(points)));
  if (v >= max) delete it.dur;
  else it.dur = v;
}

/** The hero's worn items that have durability (the dump decides: not the cloaks, rings, necks or most held off-hands), in Classic's slot order. */
export function wornItems(g: Game): Array<[SlotKey, Item]> {
  const out: Array<[SlotKey, Item]> = [];
  for (const k of CLASSIC_SLOTS) {
    const it = k && g.player.equipment[k];
    if (k && it && hasDurability(it)) out.push([k, it]);
  }
  return out;
}

/** What the Forge asks the hero to repair one item: Classic's price (scale.ts itemRepairCost) with their reputation rank's discount (rep.ts priceK). */
export const repairPrice = (g: Game, it: Item): number => itemRepairCost(g.content, it, priceK(g));

/** The items in the bag that have durability (they keep what they had when they were taken off). */
export const bagWorn = (g: Game): Item[] => g.player.bag.filter((it) => hasDurability(it));

/** What the Forge asks the hero to repair everything, the worn items and the bag's, at their rank's price (the HUD, the Town, the trip home). */
export function repairBill(g: Game): number {
  let sum = 0;
  for (const [, it] of wornItems(g)) sum += repairPrice(g, it);
  for (const it of bagWorn(g)) sum += repairPrice(g, it);
  return sum;
}

/** The worn items the Forge has something to do on. */
export const damagedItems = (g: Game): Array<[SlotKey, Item]> => wornItems(g).filter(([, it]) => durPoints(it) < it.maxDur!);

/** Takes `points` off one item (the chat says when it breaks); returns what it adds to the Forge's bill, in copper. */
function wearItem(g: Game, it: Item, points: number): number {
  const before = repairPrice(g, it);
  const was = durPoints(it);
  setDur(it, was - points);
  if (durPoints(it) <= 0 && was > 0) g.say(msg`Objet cassé : ${it}. Il ne compte plus tant que le forgeron ne l’a pas réparé.`, 'red');
  return repairPrice(g, it) - before;
}

/**
 * One blow of the hero's, or at them, that did damage and left its victim alive (Unit::HandleDamageDealt): with
 * CONFIG.wear.hitChance, one of Classic's 19 slots is drawn (the `wear` stream) and its item, if it has durability, loses 1
 * point. Returns what it adds to the Forge's bill, in copper (0 nearly always: the roll misses, or the slot has nothing to wear).
 * The item's stats leave the fight's units only from the next fight (they are built at its start).
 */
export function blowWear(g: Game): number {
  const rng = g.rng.wear;
  if (!rng.chance(CONFIG.wear.hitChance)) return 0;
  const k = CLASSIC_SLOTS[rng.int(CONFIG.wear.slots)];
  const it = k && g.player.equipment[k];
  if (!it || !hasDurability(it) || durPoints(it) <= 0) return 0;
  const cost = wearItem(g, it, 1);
  g.touch('inventory', 'save', 'hud');
  return cost;
}

/**
 * The hero's death (Unit::Kill → DurabilityLossAll 0.10), in the zone or in a dungeon, wiped or not: each worn item that has
 * durability loses CONFIG.wear.death of its points (at least 1), and the chat says what it will cost at the Forge. Once per death.
 */
export function deathWear(g: Game): number {
  const worn = wornItems(g);
  if (!worn.length) return 0;
  let cost = 0;
  for (const [, it] of worn) cost += wearItem(g, it, Math.max(1, Math.trunc(it.maxDur! * CONFIG.wear.death)));
  g.touch('inventory', 'save', 'hud');
  g.say(tr`Ton équipement a souffert : −${Math.round(CONFIG.wear.death * 100)} % de durabilité${cost ? tr` (réparations : ${money(cost)})` : ''}.`, 'orange');
  return cost;
}

/**
 * The engine's `onBlow` for a fight the hero is in (zone.ts, run.ts): a blow the hero deals rolls blowWear once, and a blow
 * they take rolls it once (both, if the hero is both: a damage shield). Nobody else's gear is modeled, and a pet's blows
 * are not the owner's. `bill` hears what it adds to the Forge's bill (a run's `repairs`).
 */
export const blowHook = (g: Game, bill?: (copper: number) => void) => (by: Unit, to: Unit): void => {
  let cost = 0;
  if (by.id === HERO_ID) cost += blowWear(g);
  if (to.id === HERO_ID) cost += blowWear(g);
  if (cost) bill?.(cost);
};

export interface RepairResult {
  /** Copper paid. */
  spent: number;
  /** Some item waited: not enough gold to repair all of it. */
  short: boolean;
}

/**
 * The Forge (Player::DurabilityRepairAll): repairs every worn item in Classic's slot order, then the bag's, each in full at the
 * hero's price (repairPrice: their reputation rank's discount or surcharge) when the gold covers all of it, and skips it
 * when not (no repair in part), going on to the next; one chat line. `auto`: the night's repair at the Town (zone.ts
 * openShop, after the supplies); else « Réparer tout » in the Town window, only while it is open.
 */
export function repairGear(g: Game, auto = false): RepairResult | false {
  const p = g.player;
  if (!auto && !g.zone.shop) {
    g.say(tr('Le forgeron n’est pas là : on répare son équipement à la forge, en ville.'), 'red');
    return false;
  }
  const todo = [...wornItems(g).map(([, it]) => it), ...bagWorn(g)].filter((it) => durPoints(it) < it.maxDur!);
  if (!todo.length) {
    if (!auto) g.say(tr('Ton équipement n’a pas besoin de réparation.'), 'faint');
    return { spent: 0, short: false };
  }
  const bill = repairBill(g);
  let spent = 0;
  // What the chat names: the items made whole, then the ones that waited for lack of gold.
  const fixed: Seg[][] = [];
  const waiting: Seg[][] = [];
  for (const it of todo) {
    const cost = repairPrice(g, it);
    if (cost > p.gold) {
      waiting.push([{ item: it }]);
      continue;
    }
    p.gold -= cost;
    spent += cost;
    setDur(it, it.maxDur!);
    fixed.push([{ item: it }]);
  }
  const short = waiting.length > 0;
  g.zone.repaired += spent;
  stat(g, 'goldRepairs', spent);
  if (short) {
    g.say(
      fixed.length
        ? [tr('Pas assez d’argent pour tout réparer : le forgeron répare '), ...joinSegs(fixed), tr` (${money(spent)} sur ${money(bill)}). En attente, faute d’or : `, ...joinSegs(waiting), '.']
        : tr`Pas assez d’argent pour réparer ton équipement (${money(bill)}).`,
      fixed.length ? 'orange' : 'red',
      'loot',
    );
  } else if (spent || !auto) g.say([tr('Le forgeron répare ton équipement : '), ...joinSegs(fixed), spent ? ` (${money(spent)}).` : '.'], 'dim', 'loot');
  g.touch('inventory', 'hud', 'save', 'tracker', 'shop');
  return { spent, short };
}

/** « Réparer automatiquement chaque nuit » (the Forge tab, the stone's box). */
export function setAutoRepair(g: Game, on: boolean): void {
  g.player.autoRepair = on;
  g.touch('save', 'inventory', 'shop');
}
