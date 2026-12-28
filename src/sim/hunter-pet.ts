import { enOf } from '../content/names.ts';
import { tr } from '../i18n/index.ts';
import type { Content, CreatureDef, HunterPetFamily } from '../content/types.ts';
import { CONFIG } from './config.ts';
import { raceById } from './hero.ts';
import { fnv1a } from './rng.ts';
import type { Game } from './game.ts';
import type { Mate } from './types.ts';
import { xpToLevel } from './scale.ts';
import { money } from './text.ts';

/*
 * The hunter's pets (issue #225): one builder for the hero, the partners and the enemy players. A hunter's pet is a creature with
 * `tame` (a family of the world's `hunterPets`): the hero's is the one they tamed (`Player.hunterPet`), or the race's beast at their
 * own level when they tamed none; a partner's or an enemy's is a tameable creature of the zone picked by their name's hash, at their level.
 */

/** Classic's Tame Beast, the spell the channel is. */
export const TAME_SPELL = 1515;

const beasts = new WeakMap<Content, Map<string, string>>();

/** The creature a hunter's pet is by default: its race's beast, found by name in the world (every hunter race's beast has its stats there). */
export function raceBeast(content: Content, race: string): string | null {
  let by = beasts.get(content);
  if (!by) beasts.set(content, (by = new Map()));
  const name = raceById(content, race)?.pet?.name;
  if (!name) return null;
  let id = by.get(name);
  if (id === undefined) {
    id = Object.values(content.creatures).find((c) => enOf(c) === name && content.petStats[c.id])?.id ?? Object.values(content.creatures).find((c) => enOf(c) === name)?.id ?? '';
    by.set(name, id);
  }
  return id || null;
}

/** The family of a tameable creature (the world's `hunterPets`), or undefined for any other. */
export function familyOf(content: Content, creatureId: string): HunterPetFamily | undefined {
  const tame = content.creatures[creatureId]?.tame;
  return tame ? content.hunterPets?.families[String(tame.family)] : undefined;
}

/**
 * The creatures of a zone a hunter can tame at `maxLevel`: its mobs that carry `tame`, whose lowest level is at most `maxLevel`, never a
 * rare (the 7 tameable rares have no baked sheet). One per creature, by family then name.
 */
export function zoneTameables(content: Content, zoneId: string, maxLevel: number): CreatureDef[] {
  const zone = content.zones.find((z) => z.id === zoneId);
  if (!zone || !content.hunterPets) return [];
  const seen = new Set<string>();
  const out: CreatureDef[] = [];
  for (const m of zone.mobs) {
    const c = content.creatures[m.id.replace(/@.*$/, '')];
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    if (!c.tame || c.rank === 'rare' || c.rank === 'rareElite' || m.rank === 'rare' || m.rank === 'rareElite') continue;
    if (m.level[0] > maxLevel || !content.hunterPets.families[String(c.tame.family)]) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.tame!.family - b.tame!.family || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** A pet's creature and level. */
export interface Beast {
  creature: string;
  level: number;
}

/** The hero's beast: the one tamed, else the race's at the hero's level (an old save's, or a hunter who tamed none). Null for a race without one. */
export function heroBeast(g: Game): Beast | null {
  const t = g.player.hunterPet;
  if (t && g.content.creatures[t.creature]) return { creature: t.creature, level: Math.min(t.level, g.player.level) };
  const creature = raceBeast(g.content, g.player.race);
  return creature ? { creature, level: g.player.level } : null;
}

/**
 * A partner's or an enemy player's beast: a tameable creature of the zone at their level, chosen by the hash of their name (no stream is
 * drawn, so it holds across a reload in the same zone at the same level); the race's beast when the zone offers none (a city).
 */
export function strangerBeast(content: Content, name: string, race: string, zoneId: string, level: number): Beast | null {
  const list = zoneTameables(content, zoneId, level);
  if (list.length) return { creature: list[fnv1a(`pet:${name}`) % list.length].id, level };
  const creature = raceBeast(content, race);
  return creature ? { creature, level } : null;
}

/** A hunter's pet Mate's level: its beast's (the hero's tamed one keeps its own, a stranger's is their owner's). */
export function petLevelOf(g: Game, pet: Mate): number {
  const owner = pet.owner === g.group[0].name ? null : (g.run ? g.run.mates : g.group).find((m) => m.name === pet.owner);
  if (!owner) return heroBeast(g)?.level ?? g.player.level;
  return owner.level ?? g.player.level;
}

/** Why the hero can't tame `creature` now, in French for the chat and the window, or null: the command and the UI read it. */
export function tameBlock(g: Game, creature: string): string | null {
  const p = g.player;
  const z = g.zone;
  if (p.cls !== 'Chasseur') return tr('Seul le chasseur apprivoise les bêtes.');
  if (p.level < CONFIG.pet.level) return tr`Il faut être niveau ${CONFIG.pet.level} pour apprivoiser une bête.`;
  if (g.mode !== 'zone' || g.run) return tr('Tu ne peux apprivoiser qu’en zone, entre deux combats.');
  if (z.phase === 'fight' || z.phase === 'come' || z.phase === 'die') return tr('Tu ne peux pas apprivoiser en plein combat.');
  if (z.phase === 'dead' || z.phase === 'mourn' || z.phase === 'fallen') return tr('Tu ne peux pas apprivoiser : tu es mort.');
  if (!zoneTameables(g.content, p.zone, p.level).some((c) => c.id === creature)) return tr('Cette bête n’est pas apprivoisable ici, à ton niveau.');
  if (z.cast) return tr('Tu es déjà en train de lancer un sort.');
  return null;
}

/** The `tame` command: the channel is queued as a zone cast and plays when the group next walks (zone/cast.ts); refused with a red line. */
export function tame(g: Game, creature: string): void {
  const why = tameBlock(g, creature);
  if (why) return void g.say(why, 'red');
  g.zone.cast = { line: null, spell: TAME_SPELL, ms: CONFIG.pet.tame.ms, why: 'tame', from: 0, tame: creature };
  g.touch('hud', 'party');
}

/** The channel ends: the hero's pet is the creature, at the mob's top level capped at the hero's, with no XP; it stands at full life. */
export function finishTame(g: Game, creature: string): void {
  const p = g.player;
  const zone = g.content.zones.find((x) => x.id === p.zone);
  const top = Math.max(1, ...(zone?.mobs ?? []).filter((m) => m.id.replace(/@.*$/, '') === creature).map((m) => m.level[1]));
  p.hunterPet = { creature, level: Math.min(top, p.level), xp: 0 };
  g.pets.delete(g.group[0].name);
  g.say(tr`Vous apprivoisez ${g.content.creatures[creature].name}.`, 'gold');
  g.touch('party', 'hud', 'save');
}

/** The families the hero keeps: the active pet's and each stabled pet's (`tame.family` ids). */
export function heldFamilies(g: Game): Set<number> {
  const held = new Set<number>();
  const have = heroBeast(g);
  const ids = [have?.creature, ...g.player.stable.pets.map((s) => s?.creature)];
  for (const id of ids) {
    const f = id ? g.content.creatures[id]?.tame?.family : undefined;
    if (f !== undefined) held.add(f);
  }
  return held;
}

/** The zone offers a family the hero neither has active nor stabled (the pet frame's dot and the window's « Nouvelle famille ici »). */
export function newFamilyHere(g: Game): boolean {
  const p = g.player;
  if (p.cls !== 'Chasseur' || p.level < CONFIG.pet.level || g.mode !== 'zone') return false;
  const held = heldFamilies(g);
  return zoneTameables(g.content, p.zone, p.level).some((c) => !held.has(c.tame!.family));
}

/**
 * A kill's XP for the hero's tamed pet (Classic's Pet::GivePetXP: from kills only, never quests): the same points as the hero's, a level costing
 * `CONFIG.pet.xpFactor` of the genre's. It stops at the hero's level, where nothing is kept. The race beast (no `hunterPet`) has none; a pet that fell gets none.
 */
export function petGainXP(g: Game, points: number): void {
  const t = g.player.hunterPet;
  if (!t || points <= 0) return;
  const pet = g.pets.get(g.group[0].name);
  if (pet && pet.hp <= 0) return;
  if (g.group[0].hp <= 0) return;
  const cap = Math.min(g.player.level, CONFIG.levels.max);
  let left = points;
  while (left > 0 && t.level < cap) {
    const need = CONFIG.pet.xpFactor * xpToLevel(t.level);
    const room = (1 - t.xp) * need;
    if (left < room) {
      t.xp += left / need;
      left = 0;
      break;
    }
    left -= room;
    t.xp = 0;
    t.level++;
    g.say(tr`Ton familier atteint le niveau ${t.level}.`, 'gold');
    g.emit({ type: 'petLevel', level: t.level });
    g.touch('party', 'save');
  }
  if (t.level >= cap) t.xp = 0;
  g.touch('save');
}

const TOWN = tr('Les écuries sont en ville : passe la nuit à l’auberge.');

/** Why the hero can't deal with the stable now (the Town's window open, out of a fight and a run), or null. */
function stableGate(g: Game): string | null {
  if (g.player.cls !== 'Chasseur') return tr('Seul le chasseur a des familiers à l’écurie.');
  if (g.mode !== 'zone' || g.run) return tr('L’écurie n’est ouverte qu’en ville, hors d’un donjon.');
  if (!g.zone.shop) return TOWN;
  if (g.zone.phase === 'fight' || g.zone.phase === 'come' || g.zone.phase === 'die') return tr('Tu ne peux pas aller aux écuries en plein combat.');
  return null;
}

/** The price of the next stable slot in copper, or null when every slot is bought. */
export function stableSlotPrice(g: Game): number | null {
  return CONFIG.pet.stable.prices[g.player.stable.slots] ?? null;
}

/** Why the next slot can't be bought, in French for the Town's button, or null. */
export function buyStableSlotBlock(g: Game): string | null {
  const gate = stableGate(g);
  if (gate) return gate;
  const price = stableSlotPrice(g);
  if (price === null || g.player.stable.slots >= CONFIG.pet.stable.slots) return tr('Tous les emplacements sont achetés.');
  if (g.player.gold < price) return tr`Il te faut ${money(price)}.`;
  return null;
}

/** The `buyStableSlot` command: pays the next slot's price. */
export function buyStableSlot(g: Game): boolean {
  const why = buyStableSlotBlock(g);
  if (why) return g.say(why, 'red'), false;
  const p = g.player;
  const price = stableSlotPrice(g)!;
  p.gold -= price;
  p.stable.slots++;
  g.say(tr`Tu loues un emplacement à l’écurie : ${money(price)}.`, 'gold', 'loot');
  g.touch('inventory', 'hud', 'party', 'save', 'shop');
  return true;
}

/** Why the active pet can't be swapped with slot `slot`, or null. */
export function stableBlock(g: Game, slot: number): string | null {
  const gate = stableGate(g);
  if (gate) return gate;
  const st = g.player.stable;
  if (!Number.isInteger(slot) || slot < 0 || slot >= st.slots) return tr('Cet emplacement n’est pas acheté.');
  if (!st.pets[slot] && !g.player.hunterPet) return tr('Tu n’as pas de familier apprivoisé à mettre à l’écurie.');
  return null;
}

/**
 * The `stablePet` command: the active pet and the slot's swap places, each keeping its level and XP; an empty slot takes the active pet and leaves
 * the race's beast active. The hero's pet is rebuilt, so it stands at full life.
 */
export function stablePet(g: Game, slot: number): boolean {
  const why = stableBlock(g, slot);
  if (why) return g.say(why, 'red'), false;
  const p = g.player;
  const st = p.stable;
  const kept = st.pets[slot] ?? null;
  const active = p.hunterPet;
  // `pets` is dense (the filled slots first, in order): an empty slot takes the pet at the end, never leaving a hole.
  if (kept && active) st.pets[slot] = active;
  else if (kept) st.pets.splice(slot, 1);
  else if (active) st.pets.push(active);
  p.hunterPet = kept;
  g.pets.delete(g.group[0].name);
  g.say(kept ? tr('Tu échanges ton familier avec celui de l’écurie.') : tr('Tu laisses ton familier à l’écurie.'), 'gold');
  g.touch('party', 'hud', 'save', 'shop');
  return true;
}
