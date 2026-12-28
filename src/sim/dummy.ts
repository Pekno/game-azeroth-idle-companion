import { tr } from '../i18n/index.ts';
import type { Content, CreatureDef } from '../content/types.ts';
import { creatureUnit, newFight, type Fight, type Meter } from './combat/index.ts';
import { newMeter } from './combat/stats.ts';
import { pullRecords } from './combat-log.ts';
import { buffsFor } from './buffs.ts';
import { buildParty, clearPower, foeId, HERO_ID } from './combat-party.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { blowHook } from './forge.ts';
import type { Mate, Role } from './types.ts';

export type { DummyTry } from './types.ts';

/*
 * The Town's training dummy (2026-11-10): while the Town window is open, a play button makes the hero (and their standing pet or demon) fight
 * « Combat Dummy » (the dump's creature 1921) and a stop button ends it; the fight's meters are the dungeon DPS meter's, kept over every start and
 * stop since the last reset. It plays like the Town's crafting cast (crafting.ts craftStep): `dummyStep` runs from zoneStep while the window is
 * open and the window's countdown waits (`z.shop.t = 0`). Nothing is earned or spent: no XP, loot, gold, stats or achievements, no potion, no
 * rez; the dummy never swings or casts and never dies, so the hero takes no damage. Two rules are the game's own (issue #69, 2026-11-13: « same
 * rules for everything »): each blow the hero lands rolls the durability of their gear as against a monster (forge.ts blowHook: CMaNGOS's HIT DONE,
 * one of the 19 slots at CONFIG.wear.hitChance), and the archived tries are the hero's, saved (Player.dummyTries).
 *
 * `Meter.bySpell` keys (the engine's, fight.ts strike / healUnit): spell id 0 is every white blow (the main hand, the off hand, the hunter's shots,
 * the wand) of the hero AND of the pet or the demon folded into the hero's row (`petDealt` is the part of `dealt` the owned units did); a spell's
 * id is its damage or its healing (periodic ticks and procs under the spell's id); a totem's blows are its owner's.
 */

/** The dummy at the hero's level (`same`) or `CONFIG.dummy.bossLevels` above (`boss`: Classic's skull level). */
export type DummyLevel = 'same' | 'boss';

/** The setup a try was begun with: a try mixes nothing else (a change archives it, see `sync`). */
interface Setup {
  level: number;
  boss: boolean;
  role: Role;
  spec: string;
  gs: number;
}

export interface DummyState {
  level: DummyLevel;
  /** The engine fight under way (hero, pet, dummy), null while stopped. */
  fight: Fight | null;
  /** The fight's unit id → Mate (the hero's and their pet's), for the render; empty while stopped. */
  units: Map<string, Mate>;
  /** The dummy's unit id in the fight. */
  foeId: string;
  /** The fight's clock (game ms since it began). */
  t: number;
  /** The combat log ring's cursor into the fight's records (combat-log.ts pullRecords). */
  seq: number;
  /** Countdown to the next look at the hero's setup (CONFIG.dummy.syncMs). */
  syncIn: number;
  /** The meter of the try under way over its stopped fights (the running one is added by dummyMeter): the hero's row, the owned units folded in. */
  acc: Meter;
  /** The part of `acc.dealt` done by the hero's pet, demon or totems. */
  petDealt: number;
  /** The setup the try under way began with; null while the try is empty. */
  at: Setup | null;
}

export const newDummy = (): DummyState => ({
  level: 'same', fight: null, units: new Map(), foeId: foeId(0), t: 0, seq: 0, syncIn: 0, acc: newMeter(), petDealt: 0, at: null,
});

const D = CONFIG.dummy;

/* ---------- the dummy ---------- */

const ARMOR = new WeakMap<Content, Map<number, number>>();

/**
 * The median armor of the world's creatures whose level range contains `level` (critters and totems left out); where none does, of the nearest level that
 * has some. A genre-faithful target: what a monster of that level wears, not a number made up.
 */
export function dummyArmor(content: Content, level: number): number {
  let byLevel = ARMOR.get(content);
  if (!byLevel) {
    const lists = new Map<number, number[]>();
    for (const c of Object.values(content.creatures)) {
      if (c.ctype === 8 || c.ctype === 11) continue;
      for (let l = c.level[0]; l <= c.level[1]; l++) (lists.get(l) ?? lists.set(l, []).get(l)!).push(c.armor);
    }
    byLevel = new Map();
    for (const [l, list] of lists) {
      list.sort((a, b) => a - b);
      byLevel.set(l, list.length % 2 ? list[(list.length - 1) / 2] : Math.round((list[list.length / 2 - 1] + list[list.length / 2]) / 2));
    }
    ARMOR.set(content, byLevel);
  }
  const hit = byLevel.get(level);
  if (hit !== undefined) return hit;
  let best = -1;
  for (const l of byLevel.keys()) if (best < 0 || Math.abs(l - level) < Math.abs(best - level) || (Math.abs(l - level) === Math.abs(best - level) && l < best)) best = l;
  return best < 0 ? 0 : byLevel.get(best)!;
}

/** The dummy as a creature of the world at `level`: `base.json` gives its name, display and type, the world its armor; no blow, no cast, a life nothing reaches. */
export function dummyCreature(content: Content, level: number, boss: boolean): CreatureDef {
  const d = content.dummy;
  return {
    id: 'dummy', name: d.name, display: d.display, level: [level, level], rank: boss ? 'elite' : 'normal', cls: 'warrior', hp: [D.hp, D.hp], mana: [0, 0],
    armor: dummyArmor(content, level), dmg: [0, 0], ap: 0, speedMs: 2000, dmgK: 0, run: 1, school: 'physical', resist: {}, casts: [], ctype: d.ctype,
  };
}

/** The dummy's level now: the hero's, plus the boss setting's. */
export const dummyLevel = (g: Game): number => g.player.level + (g.dummy.level === 'boss' ? D.bossLevels : 0);

/* ---------- the meter ---------- */

/** Adds `m` to `to`, spell by spell (the active time only for the hero's own unit: a pet's runs with theirs). */
function addMeter(to: Meter, m: Meter, active: boolean): void {
  to.dealt += m.dealt;
  to.healed += m.healed;
  to.overheal += m.overheal;
  to.taken += m.taken;
  to.absorbed += m.absorbed;
  if (active) to.activeMs += m.activeMs;
  for (const [id, s] of m.bySpell) {
    const x = to.bySpell.get(id);
    if (x) { x.n += s.n; x.amount += s.amount; x.crits += s.crits; } else to.bySpell.set(id, { ...s });
  }
}

/** The hero's row of a fight: the hero's unit and everything it owns (pet, demon, totems) folded in; returns the owned units' damage. */
function foldFight(to: Meter, f: Fight): number {
  let owned = 0;
  for (const [id, u] of f.units) {
    if (u.side !== 'party') continue;
    if (id !== HERO_ID && u.owner !== HERO_ID) continue;
    addMeter(to, u.meter, id === HERO_ID);
    if (id !== HERO_ID) owned += u.meter.dealt;
  }
  return owned;
}

/** The try's meter now: the stopped fights added up, and the one under way as far as it has gone (the DPS meter's row). A new object each call. */
export function dummyMeter(g: Game): Meter {
  const d = g.dummy;
  const out = newMeter();
  addMeter(out, d.acc, true);
  if (d.fight) foldFight(out, d.fight);
  return out;
}

/** The part of the try's damage done by the pet, the demon or the totems (running fight included). */
export function dummyPetDealt(g: Game): number {
  const d = g.dummy;
  return d.petDealt + (d.fight ? foldFight(newMeter(), d.fight) : 0);
}

/** The try's damage per second: dealt over the hero's active time (0 with no time yet). */
export function dummyDps(g: Game): number {
  const m = dummyMeter(g);
  return m.activeMs > 0 ? (m.dealt / m.activeMs) * 1000 : 0;
}

/* ---------- the tries ---------- */

function setupNow(g: Game): Setup {
  return { level: dummyLevel(g), boss: g.dummy.level === 'boss', role: g.hero.role, spec: g.hero.def.specs[g.hero.role]?.name ?? g.hero.role, gs: g.gearScore() };
}

const same = (a: Setup, b: Setup): boolean => a.level === b.level && a.role === b.role && a.gs === b.gs;

/** Folds the running fight into the try and ends it (the hero keeps no rage). */
function endFight(g: Game): void {
  const d = g.dummy;
  if (!d.fight) return;
  d.petDealt += foldFight(d.acc, d.fight);
  clearPower(d.units);
  d.fight = null;
  d.units = new Map();
}

/**
 * The try under way goes into the hero's tries (Player.dummyTries, saved) when it dealt anything, numbered on from the newest one kept, and the meter is
 * cleared either way. The fight must be ended first (endFight): its meters are in `acc`.
 */
function archive(g: Game): void {
  const d = g.dummy;
  if (d.acc.dealt > 0 && d.at) {
    const ms = d.acc.activeMs;
    const tries = g.player.dummyTries;
    const n = (tries[0]?.n ?? 0) + 1;
    tries.unshift({ n, role: d.at.role, spec: d.at.spec, level: d.at.level, boss: d.at.boss, ms, dealt: Math.round(d.acc.dealt), dps: ms > 0 ? d.acc.dealt / ms * 1000 : 0, gs: d.at.gs });
    if (tries.length > D.tries) tries.length = D.tries;
    g.touch('save');
  }
  d.acc = newMeter();
  d.petDealt = 0;
  d.at = null;
}

/* ---------- the fight ---------- */

/** Why Play can't begin, in French, or null: the dummy is in the Town, so the window must be open, and the hero on their feet. */
export function dummyBlock(g: Game): string | null {
  if (g.mode !== 'zone' || !g.zone.shop) return tr('Le mannequin est en ville : ouvre la fenêtre de la ville.');
  const me = g.group.find((m) => m.me);
  if (!me || me.hp <= 0) return tr('Tu es à terre : le mannequin attendra.');
  return null;
}

export const dummyRunning = (g: Game): boolean => g.dummy.fight !== null;

/** A new fight against a new dummy, the hero at full life and mana (a training session starts rested), the pet too. */
function beginFight(g: Game): void {
  const d = g.dummy;
  const me = g.group.find((m) => m.me)!;
  const rested: Mate = { ...me, hp: 100, mana: 100 };
  delete rested.power;
  const { party, units } = buildParty(g, null, { mates: [rested] });
  const level = dummyLevel(g);
  const foe = creatureUnit(g.content, dummyCreature(g.content, level, d.level === 'boss'), level, { id: d.foeId, name: g.content.dummy.name });
  // It never swings (creatureUnit turns the white blows on); `casts: []` gives it no spell either.
  foe.autoMelee = false;
  const fight = newFight({
    content: g.content, rng: g.rng.dummy.fork(), party, foes: [foe], minding: false, log: g.combat.logOn, logMax: CONFIG.combat.logMax, buffs: buffsFor(g, HERO_ID),
    // The hero's blows wear their gear as against a monster (issue #69); the dummy never hits, so nothing wears from blows taken.
    onBlow: blowHook(g),
  });
  // A pet or a demon with an unfinished life or mana starts full too (the Mate it stands for is untouched).
  for (const u of party) {
    u.hp = u.stats.hpMax;
    if (u.manaMax > 0) u.mana = u.manaMax;
  }
  d.fight = fight;
  d.units = units;
  d.t = 0;
  d.seq = fight.seq;
  d.syncIn = D.syncMs;
  const names = g.combat.names;
  names.clear();
  for (const u of [...party, foe, ...fight.totems]) names.set(u.id, units.get(u.id)?.name ?? u.name);
  g.touch('shop');
}

/** Play: the hero fights the dummy until stopped. A try whose setup (level, role, gear score) is not the hero's now is archived first. Returns whether it plays. */
export function startDummy(g: Game): boolean {
  const d = g.dummy;
  if (d.fight) return true;
  const why = dummyBlock(g);
  if (why) {
    g.say(why, 'dim');
    return false;
  }
  const now = setupNow(g);
  if (d.at && !same(d.at, now)) archive(g);
  d.at ??= now;
  beginFight(g);
  return true;
}

/** Stop: the fight ends and its meters join the try's (nothing is lost; Play goes on with the same try). */
export function stopDummy(g: Game): void {
  if (!g.dummy.fight) return;
  endFight(g);
  g.touch('shop');
}

/** Reset: the try under way is archived (when it dealt anything) and the meter starts over; a fight under way goes on, on a fresh dummy and the hero's current setup. */
export function resetDummy(g: Game): void {
  const d = g.dummy;
  const running = d.fight !== null;
  endFight(g);
  archive(g);
  if (running) {
    d.at = setupNow(g);
    beginFight(g);
  }
  g.touch('shop');
}

/** The dummy's level setting: the try is archived (two levels' data never mix) and a fight under way starts over at the new level. */
export function setDummyLevel(g: Game, level: DummyLevel): void {
  const d = g.dummy;
  if (level !== 'same' && level !== 'boss') return;
  if (level === d.level) return;
  const running = d.fight !== null;
  endFight(g);
  archive(g);
  d.level = level;
  if (running) {
    d.at = setupNow(g);
    beginFight(g);
  }
  g.touch('shop');
}

/**
 * One tick of the training, from zoneStep while the Town window is open. True while a fight runs: the window's countdown waits. The fight stops by
 * itself when the window is gone or the hero can't fight, and starts over (the try archived) when the hero's level, role or gear score changed.
 */
export function dummyStep(g: Game, dt: number): boolean {
  const d = g.dummy;
  const f = d.fight;
  if (!f) return false;
  if (dummyBlock(g) || f.over) {
    stopDummy(g);
    return false;
  }
  d.t += dt;
  f.advance(d.t);
  d.seq = pullRecords(g.combat, f, d.seq, (t) => g.say(t, 'dim'));
  // It does not die: a dummy under half its life is whole again.
  const foe = f.units.get(d.foeId);
  if (foe && foe.hp < foe.stats.hpMax / 2) foe.hp = foe.stats.hpMax;
  // (Nothing hits the hero or the pet, but a buff that raises their life leaves them under it: they stay whole.)
  for (const u of f.party) if (u.alive) u.hp = u.stats.hpMax;
  if ((d.syncIn -= dt) <= 0) {
    d.syncIn = D.syncMs;
    if (d.at && !same(d.at, setupNow(g))) {
      endFight(g);
      archive(g);
      d.at = setupNow(g);
      beginFight(g);
    }
  }
  return true;
}
