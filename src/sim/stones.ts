import type { Content, SpellDef } from '../content/types.ts';
import type { StoneOptions } from './combat/types.ts';
import { talentSetOf } from './combat/mods.ts';
import { HERO_ID } from './combat-party.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { instantiate } from './loot-table.ts';
import { carriedItems, heldCount } from './loot-conditions.ts';
import { bagPut } from './player.ts';
import { msg } from './text.ts';
import type { Item } from './types.ts';

/*
 * The warlock's conjured stones (Create Healthstone, Create Firestone, Create Spellstone: the `conjureItem` effect). They are made out of fights, as the mage's food and drink are (uses.ts
 * UTILITIES), into the bag, one of each item at a time (the dump's `maxcount` 1 on the Healthstones, the Lesser Firestone and the Spellstone; Spell.cpp:5319-5337 refuses
 * the conjuring with « too many of item » when the item cannot be stored), and used from there:
 * - a Healthstone is eaten in a fight like a healing potion (the hero only: a partner carries no potion either), under the potion's threshold and when losing the race, and on its own
 *   cooldown (the item's spell category, 120 s or 180 s: the potion keeps its own, so both can go off in one fight);
 * - a Spellstone is used by a holder under `conditions.shieldBelow` of life who takes magic damage, its 400 to 900 magic damage absorbed, its own 180 s;
 * - a Firestone is worn (the off hand): the fight reads its held proc (stats.ts `Unit.held`). Whether the hero wears one is the gear rules' (sim/mate-gear.ts, items.ts); the conjuring only puts
 *   it in the bag.
 * All of them are single use (the dump's spellcharges −1: the item goes when used) except the Firestone.
 */

/** The world item a stone-making spell creates (`conjureItem`), or null for a spell that makes none. */
export function conjuredItemOf(spell: SpellDef): string | null {
  const e = spell.effects.find((x) => x.kind === 'conjureItem');
  return e && e.kind === 'conjureItem' ? e.item : null;
}

/** Every item the hero carries or wears: the bag, the equipment, the bags worn (an item is never in two places). */
const carried = (g: Game): Item[] => carriedItems(g.player);

/** Whether the hero holds all the world item lets them (in the bag or worn): the core's `maxcount` check, the template's `unique` (the stones' is 1, the default). */
export const holdsItem = (g: Game, id: string): boolean => heldCount(g.player, id) >= (g.content.items[id]?.unique ?? 1);

/** The percent more life the hero's Healthstones give (Improved Healthstone, the talent's script `v`: 10 or 20), 0 without the talent. */
export function healthstonePct(g: Game): number {
  const set = talentSetOf(g.content, g.player.cls, g.player.talents);
  return set.scripts.find((s) => s.id === 'warlock.improvedHealthstone')?.v ?? 0;
}

/**
 * Makes the stone a spell creates: the world's item, in the bag. A Healthstone made by a warlock with Improved Healthstone is the item that heals more (ClassScripts/Warlock.cpp:120-170: the
 * core makes the items 19004 to 19013 in its place; here the percent rides on the item's use, `Item.cast.pct`). Returns the item, or null when the bag took none of it.
 */
export function conjureStone(g: Game, spell: SpellDef): Item | null {
  const id = conjuredItemOf(spell);
  const it = id ? instantiate(g.content, id) : null;
  if (!it) return null;
  const pct = it.cast && it.kind === 'potion' ? healthstonePct(g) : 0;
  if (pct > 0 && it.cast) it.cast = { ...it.cast, pct };
  if (bagPut(g, it, 1, true) > 0) return null;
  return it;
}

/** The game time (ms) each stone cooldown category is ready again at, by the item's category (or its spell, for an item with none). Runtime: a reload gives the stones back ready. */
const readyAt = new WeakMap<Game, Map<number, number>>();

/** What using the item casts: its own (a stone just made), else its template's (a save that kept the id but not the field: the world is the truth). */
const castOf = (content: Content, it: Item): Item['cast'] => it.cast ?? (it.id ? content.items[it.id]?.cast : undefined);

/** The heal of a Healthstone's spell (a world spell with a `heal` effect), or 0. */
function healOf(content: Content, it: Item): number {
  const c = castOf(content, it);
  const e = c ? content.spells[c.spell]?.effects.find((x) => x.kind === 'heal') : undefined;
  return e && e.kind === 'heal' ? e.min * (1 + (c?.pct ?? 0) / 100) : 0;
}

/** Whether the item's spell lays an absorb on its user (a Spellstone). */
const absorbs = (content: Content, it: Item): boolean => {
  const c = castOf(content, it);
  return !!c && !!content.spells[c.spell]?.effects.some((e) => e.kind === 'aura' && e.aura === 'absorb');
};

/** Takes an item out of the bag or the doll once it is used. */
function consume(g: Game, it: Item): void {
  const p = g.player;
  const i = p.bag.indexOf(it);
  if (i >= 0) p.bag.splice(i, 1);
  else for (const [slot, w] of Object.entries(p.equipment)) if (w === it) delete p.equipment[slot as keyof typeof p.equipment];
  g.touch('inventory', 'save', 'hud', 'party');
}

/**
 * The hero's stones for a fight: the best Healthstone of the bag (the one that heals most), and a Spellstone (in the bag or worn). Each carries the cooldown left of its category
 * and, once used, takes the item out and starts the cooldown. Undefined list entries are left out; an empty list is no stone at all.
 */
export function stonePockets(g: Game): StoneOptions[] | undefined {
  const out: StoneOptions[] = [];
  const cds = readyAt.get(g) ?? new Map<number, number>();
  readyAt.set(g, cds);
  const items = carried(g).filter((it) => castOf(g.content, it));
  const food = items.filter((it) => it.kind === 'potion' && healOf(g.content, it) > 0).sort((a, b) => healOf(g.content, b) - healOf(g.content, a))[0];
  const stone = items.find((it) => it.kind === 'offhand' && absorbs(g.content, it));
  for (const it of [food, stone]) {
    const cast = it ? castOf(g.content, it) : undefined;
    if (!it || !cast) continue;
    const cat = cast.category ?? -cast.spell;
    const cooldownMs = cast.categoryMs ?? cast.cooldownMs ?? 0;
    out.push({
      unit: HERO_ID,
      kind: it === food ? 'heal' : 'absorb',
      spell: cast.spell,
      below: CONFIG.potion.below,
      cooldownMs,
      readyIn: Math.max(0, (cds.get(cat) ?? 0) - g.time),
      ...(cast.pct ? { pct: cast.pct } : {}),
      onUse: (healed) => {
        cds.set(cat, g.time + cooldownMs);
        g.say(healed > 0 ? msg`Tu utilises ${it} : +${Math.round(healed)} points de vie.` : msg`Tu utilises ${it}.`, 'orange');
        consume(g, it);
      },
    });
  }
  return out.length ? out : undefined;
}
