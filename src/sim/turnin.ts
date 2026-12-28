import { tr } from '../i18n/index.ts';
import type { Content, TurnInDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { diplomacyK } from './racial-world.ts';
import { factionById, factionClosed, factionPoints, gainReputation, ofName } from './reputation.ts';
import { factionsHere, pageOpen, takingHere } from './emissary.ts';
import { itemCount, removeItems } from './player.ts';
import { thousands } from './text.ts';
import type { Item } from './types.ts';

/*
 * The repeatable quests' turn-ins (World.turnIns): items for reputation, handed to the zone faction's emissary at the Town as often as
 * the bags hold them (Dark Iron Ore for the Thorium Brotherhood, Scourgestones for the Argent Dawn). At the level cap the materials a
 * turn-in asks for are kept (not sold by the innkeeper, not thrown out, not counted by « Sac plein »), a few stacks of each.
 */

const R = CONFIG.reputation;

/** The hero's side can hand this one in (a quest for the other side's races, or paying only the other side's cities, can't). */
function usable(g: Game, t: TurnInDef): boolean {
  if (t.side && t.side !== g.hero.race.faction) return false;
  return t.rep.some((r) => !!factionById(g, r.faction) && !factionClosed(g, r.faction));
}

/** The same offer twice in the dump (a quest per race or per camp): one key. */
const sameOffer = (t: TurnInDef): string => JSON.stringify([t.rep, t.items, t.minRep ?? null, t.maxRep ?? null]);

/**
 * The turn-ins an emissary takes, in the dump's order: those that pay the faction, that the hero's side can use, the dump's copies of
 * one offer (a quest per race) as one.
 */
export function turnInsOf(g: Game, factionId: string): TurnInDef[] {
  const seen = new Set<string>();
  const out: TurnInDef[] = [];
  for (const t of g.content.turnIns) {
    if (!t.rep.some((r) => r.faction === factionId) || !usable(g, t)) continue;
    const key = sameOffer(t);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

/** The standing the quest asks is held: at least `minRep` and under `maxRep` (raw points of the faction). */
export function turnInOffered(g: Game, t: TurnInDef): boolean {
  if (t.minRep && factionPoints(g, t.minRep.faction) < t.minRep.value) return false;
  if (t.maxRep && factionPoints(g, t.maxRep.faction) >= t.maxRep.value) return false;
  return true;
}

/** What one hand-in pays, by faction (the kept, open ones): the quest's value × Diplomacy. */
export function turnInPays(g: Game, t: TurnInDef): Array<{ faction: string; points: number }> {
  const k = diplomacyK(g);
  return t.rep.flatMap((r) => (factionById(g, r.faction) && !factionClosed(g, r.faction) ? [{ faction: r.faction, points: Math.round(r.value * k) }] : []));
}

/** How many times the bags hold what the turn-in asks. */
export const turnInHeld = (g: Game, t: TurnInDef): number => Math.min(...t.items.map((i) => Math.floor(itemCount(g.player, i.item) / i.count)));

const itemName = (g: Game, id: string): string => g.content.items[id]?.name ?? id;

/** « 10 × Dark Iron Ore » (a turn-in's asking). */
export const turnInAsk = (g: Game, t: TurnInDef): string => t.items.map((i) => `${i.count} × ${itemName(g, i.item)}`).join(', ');

/** Why a hand-in can't be done now (null: it can), in French: the emissary, the Town, the standing, the items, the faction already Exalté. */
export function turnInBlock(g: Game, id: string): string | null {
  const t = g.content.turnIns.find((x) => x.id === id);
  if (!t || !usable(g, t)) return tr('Cet émissaire ne prend pas cela.');
  const here = takingHere(g);
  if (!here.length) return factionsHere(g).length ? tr('L’émissaire d’ici ne prend aucune remise.') : tr('Aucune faction n’a d’émissaire ici.');
  if (!t.rep.some((r) => here.some((f) => f.id === r.faction))) return tr('L’émissaire d’ici ne prend pas cela.');
  if (!pageOpen(g)) return tr('L’émissaire de la faction est en ville : passe la nuit à l’auberge.');
  return turnInNeed(g, t);
}

/** What a hand-in still asks, the Town and the emissary aside (null: nothing): the standing, the items, the faction already Exalté. */
export function turnInNeed(g: Game, t: TurnInDef): string | null {
  if (t.minRep && factionPoints(g, t.minRep.faction) < t.minRep.value) {
    const fm = factionById(g, t.minRep.faction);
    return tr`Il faut plus de réputation auprès ${fm ? ofName(fm.name) : tr('de la faction')} (${thousands(t.minRep.value)}).`;
  }
  if (t.maxRep && factionPoints(g, t.maxRep.faction) >= t.maxRep.value) return tr('Ta réputation est trop haute pour cette remise.');
  if (turnInPays(g, t).every((p) => factionPoints(g, p.faction) >= R.max)) return tr('Tu es déjà Exalté : rien à gagner ici.');
  if (turnInHeld(g, t) < 1) return tr`Il te manque : ${turnInAsk(g, t)}.`;
  return null;
}

/**
 * « Remettre » (the `turnIn` command, at the Town): `n` times the turn-in, as far as the bags hold the items (a whole number of
 * times), its reputation to each faction it pays (× Diplomacy), one chat line. Returns how many times it was handed in.
 */
export function turnIn(g: Game, id: string, n = 1): number {
  const why = turnInBlock(g, id);
  if (why) {
    g.say(why, 'red');
    return 0;
  }
  const t = g.content.turnIns.find((x) => x.id === id)!;
  const times = Math.max(1, Math.min(Math.floor(Number.isFinite(n) ? n : 1), turnInHeld(g, t)));
  for (const i of t.items) removeItems(g.player, i.item, i.count * times);
  const got = turnInPays(g, t)
    .map((p) => ({ faction: p.faction, got: gainReputation(g, p.faction, p.points * times) }))
    .filter((x) => x.got > 0);
  const asked = t.items.map((i) => `${i.count * times} × ${itemName(g, i.item)}`).join(', ');
  const text = got.map((x) => tr`+${thousands(x.got)} réputation auprès ${ofName(factionById(g, x.faction)!.name)}`).join(', ');
  g.say(tr`Tu remets ${asked} à l’émissaire${text ? tr` : ${text}` : ''}.`, 'gold', 'loot');
  g.touch('inventory', 'hud', 'save', 'shop');
  return times;
}

/** « Mettre de côté » (the `keepFor` command): the materials of this faction's turn-ins are kept from the sale at the cap (on) or sold again (off). */
export function setKeepFor(g: Game, faction: string, on: boolean): void {
  const p = g.player;
  if (!g.content.reputations[faction]) return;
  if (on && !p.keepFor.includes(faction)) p.keepFor.push(faction);
  else if (!on) p.keepFor = p.keepFor.filter((f) => f !== faction);
  g.touch('inventory', 'save', 'shop');
}

/* ---------- what is kept at the cap ---------- */

/** By content, then by side: item id → the turn-ins that ask it (the side's, the open ones). */
const ASKED = new WeakMap<Content, Map<string, Map<string, TurnInDef[]>>>();

function askedBy(g: Game): Map<string, TurnInDef[]> {
  let bySide = ASKED.get(g.content);
  if (!bySide) ASKED.set(g.content, (bySide = new Map()));
  const side = g.hero.race.faction;
  let map = bySide.get(side);
  if (!map) {
    map = new Map();
    for (const t of g.content.turnIns) {
      if (!usable(g, t)) continue;
      for (const i of t.items) map.set(i.item, [...(map.get(i.item) ?? []), t]);
    }
    bySide.set(side, map);
  }
  return map;
}

/**
 * A material a turn-in of a faction on the hero's `keepFor` list asks, kept at the level cap (the opt-in: a hero who sets none aside sells everything as before): never junk for the innkeeper, a full bag or the loot rule, while some faction it pays
 * isn't Exalté. Below the cap nothing is kept. Only the first `keepStacks` stacks of an item are kept, so a bag of Runecloth can't fill it.
 */
export function keptMaterial(g: Game, it: Item): boolean {
  if (g.player.level < CONFIG.levels.max || !it.id || !g.player.keepFor.length) return false;
  const asking = askedBy(g).get(it.id);
  if (!asking || !asking.some((t) => turnInPays(g, t).some((p) => g.player.keepFor.includes(p.faction) && factionPoints(g, p.faction) < R.max))) return false;
  const same = g.player.bag.filter((x) => x.id === it.id);
  const at = same.indexOf(it);
  return at >= 0 ? at < R.turnIn.keepStacks : same.length < R.turnIn.keepStacks;
}
