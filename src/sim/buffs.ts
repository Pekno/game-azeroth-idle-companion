import { percent, tr } from '../i18n/index.ts';
import type { BuffDef, Content, SpellDef, SpellEffectDef, StatKey } from '../content/types.ts';
import { refresh, removeAura } from './combat/auras.ts';
import type { FightOptions } from './combat/types.ts';
import { CONFIG } from './config.ts';
import { enchantOf, enchantText, mantleOf, putEnchant } from './enchant.ts';
import type { Game } from './game.ts';
import { expectedDrops, instantiate, rollLoot } from './loot-table.ts';
import { heroLooter } from './loot-conditions.ts';
import { addBag, addLoot, countOf, itemCount, ME, removeItems } from './player.ts';
import { bagRoom, supplyPoints } from './road.ts';
import { STAT_NAME } from './scale.ts';
import { commaSegs, durationText, msg, type Seg } from './text.ts';
import type { ClassId, Item, Player, Role } from './types.ts';

/*
 * The timed buffs (the owner 2026-11-08: the elixirs, the flasks, the potions of a duration and Argent Dawn's food are real). A consumable of
 * World.buffs lays the aura its use spell names, for the aura's own duration, on the hero: `Player.buffs` is the list, {aura spell, game ms
 * left}, ticked down by Game.step wherever the hero is, saved. Every fight puts them on the hero's unit with what is left (FightOptions.buffs →
 * combat/fight.ts buffsOn), so the stat is real in the road's fights, the PvP, the dungeons and the raids, and a fight that begins with a minute
 * left lasts a minute of it. They are used by hand (« Utiliser », the `useItem` command, anywhere out of a fight) or by themselves as a dungeon or a
 * raid starts (`drinkAtStart`, beside the faction's potion), when the character sheet's « Boire les élixirs en donjon » is on (the default).
 * Stacking is CMaNGOS's (SpellStacker): the same spell refreshes; the « Well Fed » group (Blessed Sunfruit and its Juice) and the « Flask Elixir »
 * group hold one at a time (the new one takes the old one off); the potion family (an elixir or a flask against another spell) stacks, whatever
 * the stat; any other buff keeps one per aura kind and misc value, the strongest (CONFIG.buffs).
 *
 * The same « Utiliser » carries Argent Dawn's mantles (World.factionGoods entries with an `enchant`, bought at the emissary under « Biens »): by hand only, for
 * every class and with no profession, one is spent to enchant the shoulders the hero wears with its real enchantment (+5 to one resistance, or to all of them).
 * It needs a shoulder piece; replacing an enchantment is the player's word (`replace`), never taken for them.
 */

const K = CONFIG.buffs;
const FIT = CONFIG.gear.fit;

/** The aura kinds a stat misc value stands for (the dump's: 0 Force … 4 Esprit, -1 all). */
const STAT_BY_MISC: readonly StatKey[] = ['str', 'agi', 'sta', 'int', 'spi'];

/* ---------- the world's buffs, indexed ---------- */

const BY_AURA = new WeakMap<Content, Map<number, string>>();

/** The item whose aura spell this is (the first, by id), if any: how a saved buff finds its name's item. */
export function buffItemOfAura(content: Content, aura: number): string | undefined {
  let map = BY_AURA.get(content);
  if (!map) {
    map = new Map();
    for (const id of Object.keys(content.buffs).sort()) {
      const a = content.buffs[id].aura;
      if (content.spells[a] && !map.has(a)) map.set(a, id);
    }
    BY_AURA.set(content, map);
  }
  return map.get(aura);
}

/** An item's buff def (undefined: it lays none). */
export const buffOf = (content: Content, itemId: string | undefined): BuffDef | undefined => (itemId ? content.buffs[itemId] : undefined);

/** The aura spell of a buff def. */
export const auraSpell = (content: Content, def: BuffDef): SpellDef => content.spells[def.aura];

/** The exclusive group an aura belongs to (CMaNGOS spell_group), or null. */
export function buffGroup(aura: number): 'wellFed' | 'flask' | null {
  if (K.groups.wellFed.includes(aura)) return 'wellFed';
  if (K.groups.flask.includes(aura)) return 'flask';
  return null;
}

/** The buff is up on the hero. */
export const buffUp = (p: Player, aura: number): boolean => p.buffs.some((b) => b.spell === aura);

/** The buffs on the hero as the fights take them (the unit they are laid on; undefined with none). */
export const buffsFor = (g: Game, unit: string): FightOptions['buffs'] => (g.player.buffs.length ? g.player.buffs.map((b) => ({ unit, spell: b.spell, left: b.left })) : undefined);

/** The hero's unit id in a fight (combat-party.ts HERO_ID; a test holds the two together). */
export const HERO_UNIT = 'hero';

/**
 * The timers run down in game time, wherever the hero is (Game.step); a buff at 0 is gone, and so is its aura on the hero's unit in a fight on: the fight's
 * clock starts later than the buff's (the monster's approach, the loot and the walk are game time that the engine does not play), so the player's timer,
 * not the engine's, ends it.
 */
export function stepBuffs(g: Game, dt: number): void {
  const p = g.player;
  if (!p.buffs.length) return;
  const gone: number[] = [];
  for (const b of p.buffs) {
    b.left -= dt;
    if (b.left <= 0) gone.push(b.spell);
  }
  if (!gone.length) return;
  p.buffs = p.buffs.filter((b) => b.left > 0);
  const u = (g.mode === 'zone' ? g.zone.fight?.combat : g.run?.fight?.combat)?.units.get(HERO_UNIT);
  if (!u) return;
  for (const a of u.auras.filter((x) => gone.includes(x.id) && x.by === u.id)) removeAura(u, a);
  refresh(u);
}

/* ---------- stacking ---------- */

/** An aura's strength for the fallback rule: its first aura effect's points, by size. */
const strength = (s: SpellDef): number => Math.abs((s.effects.find((e) => e.kind === 'aura') as { min?: number } | undefined)?.min ?? 0);

/** The kind and misc value of an aura's first effect: two buffs with the same pair compete (the fallback rule). */
function signature(s: SpellDef): string {
  const e = s.effects.find((x) => x.kind === 'aura') as Extract<SpellEffectDef, { kind: 'aura' }> | undefined;
  return e ? `${e.aura}|${e.misc ?? ''}` : '';
}

/** A potion-family spell (an elixir, a flask, a potion): it stacks with any other spell. */
const isPotion = (s: SpellDef): boolean => s.family === K.family;

/**
 * What laying `aura` on the hero would do: the buffs it would take off (the same spell, its exclusive group's other one, a weaker one of its
 * stat when neither is a potion), or `refused` when a stronger buff of the fallback rule's holds the place.
 */
export function stackPlan(g: Game, aura: number): { drop: number[]; refused: boolean } {
  const s = g.content.spells[aura];
  const group = buffGroup(aura);
  const drop: number[] = [];
  let refused = false;
  for (const b of g.player.buffs) {
    if (b.spell === aura) {
      drop.push(b.spell);
      continue;
    }
    const o = g.content.spells[b.spell];
    if (!o) continue;
    if (group && buffGroup(b.spell) === group) {
      drop.push(b.spell);
      continue;
    }
    if (isPotion(s) || isPotion(o) || buffGroup(b.spell) || group) continue;
    if (signature(s) && signature(s) === signature(o)) {
      if (strength(o) > strength(s)) refused = true;
      else drop.push(b.spell);
    }
  }
  return { drop, refused };
}

/** Lays a buff on the hero by the stacking rule: true when it is on (a stronger one of its stat, under the fallback rule, refuses it). */
export function addBuff(g: Game, def: BuffDef): boolean {
  const plan = stackPlan(g, def.aura);
  if (plan.refused) return false;
  const p = g.player;
  p.buffs = p.buffs.filter((b) => !plan.drop.includes(b.spell));
  p.buffs.push({ spell: def.aura, left: def.durationMs });
  g.touch('hud', 'save', 'inventory');
  return true;
}

/* ---------- who a buff suits ---------- */

/** The aura effects of a buff's spell. */
const auraEffects = (s: SpellDef): Array<Extract<SpellEffectDef, { kind: 'aura' }>> => s.effects.filter((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura');

/** How much a class playing a role wants an effect, 0..1: the weight of the stat it raises in the spec (base.json `specs`), the way gear's fit reads it. */
function effectWeight(g: { content: Content; player: { cls: ClassId } }, e: Extract<SpellEffectDef, { kind: 'aura' }>, role: Role, cls: ClassId = g.player.cls): number {
  const w = g.content.classes[cls]?.hero?.specs?.[role]?.stats;
  if (!w) return 1;
  const of = (k: StatKey): number => w[k] ?? 0;
  switch (e.aura) {
    case 'stat': case 'statPct': {
      const m = e.misc ?? 0;
      if (m >= 0 && m < 5) return of(STAT_BY_MISC[m]);
      return STAT_BY_MISC.reduce((n, k) => n + of(k), 0) / STAT_BY_MISC.length;
    }
    case 'hp': case 'armor': return of('sta');
    case 'powMax': case 'spellPower': case 'healing': case 'spellCrit': return of('int');
    case 'crit': case 'ap': return Math.max(of('agi'), of('str'));
    case 'resist': case 'absorb': return 1;
    default: return 0;
  }
}

/**
 * A buff consumable suits the hero's class and role (items.ts' fit thresholds): its aura lasts `autoMinMs` or more, is only of the kinds the engine
 * plays and the auto-use takes, has a stat the spec weighs (a mage does not drink Elixir of Giants), and the resistances and absorbs (a raid's
 * walls) only in a raid (`raid`).
 */
export function buffSuits(g: { content: Content; player: { cls: ClassId } }, def: BuffDef, role: Role, raid: boolean, cls: ClassId = g.player.cls): boolean {
  const s = g.content.spells[def.aura];
  if (!s || !def.playable || def.durationMs < K.autoMinMs) return false;
  const effects = auraEffects(s);
  if (!effects.length || effects.some((e) => !K.autoKinds.includes(e.aura))) return false;
  if (!raid && effects.some((e) => K.raidKinds.includes(e.aura))) return false;
  return Math.max(...effects.map((e) => effectWeight(g, e, role, cls))) >= FIT.need * FIT.full;
}

/** The consumables of the bag that lay a buff, one entry per item (the biggest level first, then by id): what a run's start considers. */
function carried(g: Game): Array<{ id: string; def: BuffDef; item: Item }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; def: BuffDef; item: Item }> = [];
  for (const it of g.player.bag) {
    const def = buffOf(g.content, it.id);
    if (!def || seen.has(it.id!)) continue;
    seen.add(it.id!);
    out.push({ id: it.id!, def, item: it });
  }
  return out.sort((a, b) => (g.content.items[b.id]?.level ?? 0) - (g.content.items[a.id]?.level ?? 0) || (a.id < b.id ? -1 : 1));
}

/** The level an item asks (its `req`). */
const reqOf = (g: Game, id: string): number => g.content.items[id]?.req ?? 0;

/**
 * A buff consumable kept from the nightly sale, the loot rule and a full bag's clearing (player.ts isJunk): one that suits the hero's class and role
 * (a raid's included), that their level lets them use, when « Boire les élixirs en donjon » is on; the first `keepStacks` stacks of them. A hero
 * with none, or with the rule off, keeps nothing (isJunk is as it was).
 */
export function keptBuff(g: Game, it: Item): boolean {
  const def = buffOf(g.content, it.id);
  if (!def || !g.player.autoBuffs) return false;
  const mine = (x: Item): boolean => {
    const d = buffOf(g.content, x.id);
    return !!d && reqOf(g, x.id!) <= g.player.level && buffSuits(g, d, g.hero.role, true);
  };
  if (!mine(it)) return false;
  const stacks = g.player.bag.filter(mine);
  const at = stacks.indexOf(it);
  return at >= 0 ? at < K.keepStacks : stacks.length < K.keepStacks;
}

/* ---------- using them ---------- */

/** A fight is on (the zone's or the run's): nothing is used mid-fight. */
const fighting = (g: Game): boolean => (g.mode === 'zone' ? !!g.zone.fight && (g.zone.phase === 'fight' || g.zone.phase === 'die') : !!g.run?.fight);

/** Why the item of that bag cell can't be used now (null: it can): it lays a buff the game plays, the level it asks, no fight, not weaker than the buff in place. */
export function useBlock(g: Game, index: number): string | null {
  const it = g.player.bag[index];
  if (!it) return tr('Il n’y a rien là.');
  if (openOf(g.content, it.id)) return openBlock(g, it);
  const mantle = mantleOf(g.content, it.id);
  if (mantle) {
    if (fighting(g)) return tr('Pas en plein combat.');
    const worn = g.player.equipment.shoulders;
    if (!worn) return tr('Il te faut des épaulières équipées.');
    if (enchantOf(g.content, worn)?.id === mantle.enchant.id) return tr('Tes épaulières portent déjà cet enchantement.');
    return null;
  }
  const def = buffOf(g.content, it.id);
  if (!def) return tr('Cet objet ne s’utilise pas.');
  if (!def.playable) return tr('Son effet n’existe pas dans ce jeu.');
  const need = reqOf(g, it.id!);
  if (g.player.level < need) return tr`Dès le niveau ${need}.`;
  if (fighting(g)) return tr('Pas en plein combat.');
  if (stackPlan(g, def.aura).refused) return tr('Un effet plus fort est déjà actif.');
  return null;
}

/** The loot table an item opens into (World.openables: clams, sacks of gems, bags), or undefined. */
export const openOf = (content: Content, itemId: string | undefined): string | undefined => (itemId ? content.openables[itemId] : undefined);

/** The items a thing that opens can give (every row of its table, the references followed). */
const OPENS = new WeakMap<Content, Map<string, string[]>>();
export function opensInto(content: Content, itemId: string): string[] {
  let map = OPENS.get(content);
  if (!map) OPENS.set(content, (map = new Map()));
  let out = map.get(itemId);
  if (!out) {
    const table = openOf(content, itemId);
    map.set(itemId, (out = table ? [...expectedDrops(content, table).keys()] : []));
  }
  return out;
}

/** Why the thing of that bag cell can't be opened now (null: it can): out of a fight, and room for what comes out (a lone one frees its own cell). */
function openBlock(g: Game, it: Item): string | null {
  if (fighting(g)) return tr('Pas en plein combat.');
  if (countOf(it) <= 1 || g.player.bag.length < bagRoom(g)) return null;
  return tr('Ton sac est plein.');
}

/** « Ouvrir » (the `useItem` command on a clam or a sack): one is opened, its table rolled once on `rng.craft` (no loot stream moves), the contents into the bag. */
function openItem(g: Game, it: Item): boolean {
  const p = g.player;
  const id = it.id!;
  removeItems(p, id, 1);
  const got: Item[] = [];
  for (const d of rollLoot(g.rng.craft, g.content, openOf(g.content, id)!, heroLooter(g))) {
    const piece = instantiate(g.content, d.id, g.rng.craft);
    if (!piece) continue;
    if (d.count > 1) piece.count = d.count;
    got.push(piece);
  }
  g.say(msg`Tu ouvres ${g.content.items[id]}${got.length ? '.' : tr(' : il est vide.')}`, 'green', 'loot');
  for (const piece of got) {
    addBag(g, piece);
    addLoot(g, piece, ME, tr('Ouvert'));
    g.say(msg`Tu reçois ${piece}${countOf(piece) > 1 ? ` ×${countOf(piece)}` : ''}.`, 'dim', 'loot');
  }
  g.touch('inventory', 'hud', 'save');
  return true;
}

/** A food that only restores (the Manna Biscuit: its aura is the eating's own, laid by its use spell), not a buff. */
export const isFoodOnly = (def: BuffDef): boolean => def.spell !== def.aura && def.kinds.every((k) => k === 'hpRegen' || k === 'manaRegen');

/** The points a food gives back over its aura, in the hero's life (`food`) and mana (`drink`): the aura's amount over its seconds, the importer's tick. */
export function restoration(g: Game, def: BuffDef): { food: number; drink: number } {
  const out = { food: 0, drink: 0 };
  const seen = new Set<number>();
  const read = (id: number): void => {
    const s = g.content.spells[id];
    if (!s || seen.has(id)) return;
    seen.add(id);
    for (const e of s.effects) {
      if (e.kind === 'trigger') read(e.spell);
      else if (e.kind === 'aura' && (e.aura === 'hpRegen' || e.aura === 'manaRegen') && s.durationMs > 0) {
        const pts = Math.floor((e.min * s.durationMs) / K.foodTickMs);
        out[e.aura === 'hpRegen' ? 'food' : 'drink'] += pts;
      }
    }
  };
  if (def.spell !== def.aura) read(def.spell);
  return out;
}

/** The meal a food adds to the camp's rest (zone.ts 'rest' phase bites it): the percent of the hero's life or mana it gives back, and how fast. */
function eat(g: Game, def: BuffDef): boolean {
  const z = g.zone;
  if (g.mode !== 'zone' || z.phase !== 'rest') return false;
  const pts = restoration(g, def);
  let did = false;
  // (Measured against the hero's life and mana as the player frame reads them, talents in: road.ts supplyPoints, issue #136.)
  for (const [k, n] of [['food', pts.food], ['drink', pts.drink]] as const) {
    const base = n > 0 ? supplyPoints(g, k) : null;
    if (n <= 0 || !base || base <= 0) continue;
    const secs = Math.max(1, (g.content.spells[def.spell]?.durationMs || def.durationMs) / 1000);
    const m = z.meal[k];
    const rate = (n / base / secs) * 100 * CONFIG.zone.rest.mealK;
    z.meal[k] = { left: m.left + (n / base) * 100, rate: m.left > 0 ? Math.max(m.rate, rate) : rate };
    did = true;
  }
  return did;
}

/** The buffs a line of chat names: « Elixir of Giants (1 h), Blessed Sunfruit (10 min) ». */
const named = (g: Game, id: string, def: BuffDef): Seg[] => msg`${g.content.items[id]} (${durationText(def.durationMs)})`;

/** « Utiliser » an item of the bag (the `useItem` command, anywhere out of a fight): one is used, its buff laid, a food's points given back at the camp's rest. */
export function useItem(g: Game, index: number, replace = false): boolean {
  const why = useBlock(g, index);
  if (why) {
    g.say(why, 'red');
    return false;
  }
  const p = g.player;
  const it = p.bag[index];
  const id = it.id!;
  if (openOf(g.content, id)) return openItem(g, it);
  const mantle = mantleOf(g.content, id);
  if (mantle) {
    const old = enchantOf(g.content, p.equipment.shoulders);
    if (old && !replace) {
      g.say(tr`Tes épaulières portent déjà ${old.name} : confirme pour le remplacer.`, 'red');
      return false;
    }
    removeItems(p, id, 1);
    const worn = putEnchant(g, 'shoulders', mantle.enchant);
    g.say(msg`Tu utilises ${g.content.items[id]} : ${worn} gagne ${enchantText(mantle.enchant).join(', ')}.`, 'green');
    g.touch('inventory', 'hud', 'save');
    return true;
  }
  const def = buffOf(g.content, id)!;
  const food = restoration(g, def);
  removeItems(p, id, 1);
  // A food that only restores (the Manna Biscuit: its aura is the eating's own) lays no buff; a Troll's Blood potion's regeneration is its buff.
  if (!isFoodOnly(def)) addBuff(g, def);
  const ate = (food.food > 0 || food.drink > 0) && eat(g, def);
  const left = itemCount(p, id);
  const tail = ate ? tr(' Il se restaure.') : food.food > 0 || food.drink > 0 ? tr(' (Il ne se restaure qu’à la pause du camp.)') : '';
  const gives = [food.food ? tr`rend ${food.food} points de vie` : '', food.drink ? tr`${food.food ? tr('et ') : tr('rend ')}${food.drink} mana` : ''].filter(Boolean).join(' ');
  g.say(msg`Tu utilises ${g.content.items[id]} : ${isFoodOnly(def) ? gives : buffText(g.content, def)}${left > 0 ? tr` (encore ${left})` : ''}.${tail}`, 'green');
  g.touch('inventory', 'hud', 'save');
  return true;
}

/** « Boire les élixirs en donjon » (the `setAutoBuffs` command). */
export function setAutoBuffs(g: Game, on: boolean): void {
  g.player.autoBuffs = on;
  g.touch('save', 'inventory');
}

/**
 * As a dungeon or a raid starts (run.ts createRun, beside the faction's potion), the hero uses each consumable they carry whose aura is not up and that
 * suits their class and role: the strongest of an exclusive group alone (one flask, one Well Fed), nothing refused by the stacking rule. One line of
 * chat names them. The setting off, or no such consumable, does nothing at all.
 */
export function drinkAtStart(g: Game, role: Role, raid: boolean): void {
  const p = g.player;
  if (!p.autoBuffs || !p.bag.length) return;
  const used: Seg[][] = [];
  for (const c of carried(g)) {
    if (reqOf(g, c.id) > p.level || buffUp(p, c.def.aura) || !buffSuits(g, c.def, role, raid)) continue;
    const group = buffGroup(c.def.aura);
    if (group && p.buffs.some((b) => buffGroup(b.spell) === group)) continue;
    if (stackPlan(g, c.def.aura).refused) continue;
    removeItems(p, c.id, 1);
    addBuff(g, c.def);
    used.push(named(g, c.id, c.def));
  }
  if (!used.length) return;
  g.say([tr('Tu bois '), ...commaSegs(used), raid ? tr(' avant le raid.') : tr(' avant le donjon.')], 'green');
  g.touch('inventory', 'save', 'hud');
}

/* ---------- for the windows ---------- */

/** What a buff does, in French: « +25 Force, +2 % critique, pendant 1 h ». */
export function buffText(content: Content, def: BuffDef): string {
  const s = content.spells[def.aura];
  const parts: string[] = [];
  for (const e of s ? auraEffects(s) : []) {
    const n = Math.abs(e.min);
    const pct = e.pct ? percent() : '';
    switch (e.aura) {
      case 'stat': parts.push(`${e.min >= 0 ? '+' : '-'}${n} ${(e.misc ?? 0) >= 0 && (e.misc ?? 0) < 5 ? STAT_NAME[STAT_BY_MISC[e.misc ?? 0]] : tr('à toutes les caractéristiques')}`); break;
      case 'hp': parts.push(tr`+${n} points de vie`); break;
      case 'powMax': parts.push(tr`+${n} points de mana`); break;
      case 'spellPower': parts.push(tr`+${n} puissance des sorts`); break;
      case 'armor': parts.push(tr`+${n} armure`); break;
      case 'crit': parts.push(tr`+${n}${pct} aux critiques`); break;
      case 'resist': parts.push(tr`+${n} résistance`); break;
      case 'absorb': parts.push(tr`absorbe ${n} dégâts`); break;
      case 'hpRegen': parts.push(tr`rend ${n} points de vie toutes les ${K.foodTickMs / 1000} s`); break;
      case 'manaRegen': parts.push(tr`rend ${n} mana toutes les ${K.foodTickMs / 1000} s`); break;
      default: break;
    }
  }
  // (Under a minute, in seconds: a Swiftness Potion lasts 15 s.)
  return tr`${parts.length ? parts.join(', ') : tr('effet')} pendant ${def.durationMs < 60_000 ? `${Math.round(def.durationMs / 1000)} s` : durationText(def.durationMs)}`;
}

/** The share of the hero's gear fit a buff has (for the tests: the weight of its best effect). */
export const buffWeight = (g: Game, def: BuffDef, role: Role): number => {
  const s = g.content.spells[def.aura];
  return s ? Math.max(0, ...auraEffects(s).map((e) => effectWeight(g, e, role))) : 0;
};
