import type { PvpSide } from '../../content/types.ts';
import { newFight } from '../combat/index.ts';
import type { Unit } from '../combat/index.ts';
import { buildParty, enemyUnits, HERO_ID, syncMates } from '../combat-party.ts';
import { buffsFor } from '../buffs.ts';
import { guildMate, meMate } from '../members.ts';
import { potionPocket } from '../road.ts';
import { stonePockets } from '../stones.ts';
import type { Mate } from '../types.ts';
import { pullRecords } from '../combat-log.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { heroSeated, killPaid } from './honor.ts';
import { travelMs } from './map.ts';
import type { BgFight, BgPlace, BgPlayer, BgScene, Match } from './types.ts';

/*
 * The fights of a match: one real engine fight at each place where both sides stand (the hero's team as the party side, the other as the foes,
 * `versus`), up to `fight.max` a side, the others waiting at the place and coming in as a seat opens. A fight is advanced with the map, never
 * run to its end. A fall is a death: the player is raised at full life by the next wave of one of his side's graveyards.
 */

const B = CONFIG.bg;

const at = (match: Match, place: string, side: PvpSide): BgPlayer[] => match.players.filter((p) => p.place === place && p.state === 'idle' && p.team === side);
const placeById = (match: Match, id: string): BgPlace => match.places.find((p) => p.id === id)!;

/** A player the rules put first (a flag carrier). */
const firstOf = (match: Match, p: BgPlayer): boolean => !!match.rules.first?.(match, p);

/** The rules' first player, then the hero, then healers, then by seat. */
const byNeed = (match: Match) => (a: BgPlayer, b: BgPlayer): number => Number(firstOf(match, b)) - Number(firstOf(match, a)) || Number(!!b.me) - Number(!!a.me) || Number(b.role === 'heal') - Number(a.role === 'heal') || a.slot - b.slot;

/** The hero's or a guild member's own Mate (their real gear, bar and pet), or null for a stranger (and a guild seat the roster does not know). */
function mateOf(g: Game, p: BgPlayer): Mate | null {
  if (p.me) return meMate(g, g.hero.role);
  const m = p.guild ? g.member(p.name) : undefined;
  return m ? guildMate(m, false) : null;
}

/** Units for `players` on their side, ids unique in the match; their life and mana as the players carry them. */
function unitsOf(g: Game, match: Match, bf: BgFight, players: readonly BgPlayer[]): Unit[] {
  const side = players[0]!.team === match.hero ? 'party' : 'foe';
  const base = bf.made;
  const own = players.flatMap((p) => { const m = mateOf(g, p); return m ? [{ p, m }] : []; });
  const strangers = players.filter((p) => !own.some((o) => o.p === p)).sort((a, b) => Number(b.role === 'heal') - Number(a.role === 'heal'));
  const units: Unit[] = [];
  const seat = (u: Unit, p: BgPlayer): void => {
    bf.seats.set(u.id, p);
    u.hp = Math.max(1, (u.stats.hpMax * p.hp) / 100);
    if (u.manaMax > 0) u.mana = (u.manaMax * p.mana) / 100;
    p.state = 'fight';
  };
  if (own.length) {
    const built = buildParty(g, null, { mates: own.map((o) => o.m), pvp: true });
    // (The units come in the roster's order, each pet after them all.)
    const mates = own.map((o) => o.m);
    for (const u of built.party) {
      units.push(u);
      if (side === 'party') bf.mates.set(u.id, built.units.get(u.id)!);
      if (u.kind !== 'pet') seat(u, own[mates.indexOf(built.units.get(u.id)!)]!.p);
    }
  }
  if (strangers.length) {
    const made = enemyUnits(g, strangers, { side, idOf: (i) => `bg${bf.no}:${side}${base + i}` });
    made.forEach((u, i) => {
      if (u.kind === 'pet') return;
      const p = strangers[i]!;
      seat(u, p);
      // (A stranger on the hero's side is drawn from a Mate made from his player; his pet and the enemies' are not drawn.)
      if (side === 'party') bf.mates.set(u.id, { name: p.name, cls: p.cls, race: p.race, gender: p.gender, role: p.role, level: p.level, traits: [], known: [], hp: p.hp, mana: p.mana, temp: true });
    });
    units.push(...made);
    bf.made += made.length;
  }
  return units;
}

const ownerOf = (bf: BgFight, u: Unit): BgPlayer | undefined => bf.seats.get(u.kind === 'pet' && u.owner ? u.owner : u.id);

/** The seated, living players of a side. */
const seated = (bf: BgFight, side: 'party' | 'foe'): number => (side === 'party' ? bf.combat.party : bf.combat.foes).filter((u) => u.alive && u.kind !== 'pet').length;

/**
 * The scene of the hero's fight, made again (a new `key`) when he is seated in `bf` and null otherwise. The names the records show are the ones of
 * the fight's units; when the hero is seated in a fight already under way the records are pulled from where it is.
 */
function rescene(g: Game, bf: BgFight): void {
  if (!heroSeated(bf)) {
    bf.scene = null;
    return;
  }
  if (!bf.scene) bf.seq = bf.combat.seq;
  const units = new Map<string, Mate>();
  for (const u of bf.combat.party) {
    const m = bf.mates.get(u.id);
    if (u.alive && m) units.set(u.id, m);
  }
  const pvp: BgPlayer[] = [];
  const foeIds: string[] = [];
  for (const u of bf.combat.foes) {
    const p = u.alive && u.kind !== 'pet' ? bf.seats.get(u.id) : undefined;
    if (!p) continue;
    pvp.push(p);
    foeIds.push(u.id);
  }
  bf.scene = { key: {}, units, pvp, foeIds } satisfies BgScene;
  const names = g.combat.names;
  names.clear();
  for (const u of [...bf.combat.party, ...bf.combat.foes, ...bf.combat.totems]) names.set(u.id, bf.mates.get(u.id)?.name ?? u.name);
}

/** Marks each seated unit `prey` when the rules put its player first (a flag picked up mid-fight marks its new carrier). */
function markPrey(match: Match, bf: BgFight): void {
  if (!match.rules.first) return;
  for (const [id, p] of bf.seats) {
    const u = bf.combat.units.get(id);
    if (u) u.prey = firstOf(match, p);
  }
}

/** A waiting player of `side` comes in, healers first; false when none waits. */
function seatNext(g: Game, match: Match, bf: BgFight, side: PvpSide): boolean {
  const next = at(match, bf.place, side).sort(byNeed(match))[0];
  if (!next) return false;
  const units = unitsOf(g, match, bf, [next]);
  for (const u of units) (side === match.hero ? bf.combat.addParty(u) : bf.combat.addFoe(u));
  if (heroSeated(bf)) rescene(g, bf);
  return true;
}

function die(g: Game, match: Match, p: BgPlayer): void {
  p.deaths++;
  p.state = 'dead';
  p.hp = 0;
  p.mana = 0;
  p.to = null;
  p.path = [];
  p.target = null;
  g.emit({ type: 'bgDeath', bg: match.def.id, name: p.name, me: !!p.me });
}

/** A fight's end: the survivors' life and mana go back to their players, who stand at the place again. */
function end(match: Match, bf: BgFight): void {
  for (const u of bf.combat.units.values()) {
    const p = u.kind === 'pet' ? undefined : bf.seats.get(u.id);
    if (!p || p.state !== 'fight') continue;
    p.hp = u.alive ? Math.max(1, (100 * u.hp) / u.stats.hpMax) : 0;
    p.mana = u.manaMax > 0 ? (100 * u.mana) / u.manaMax : 100;
    p.state = 'idle';
    p.target = null;
  }
  match.fights = match.fights.filter((f) => f !== bf);
}

function begin(g: Game, match: Match, place: string): void {
  const bf: BgFight = { place, combat: undefined as never, t: 0, seats: new Map(), made: 0, no: match.fightsMade++, at: match.time, mates: new Map(), scene: null, seq: 0 };
  const pick = (side: PvpSide) => at(match, place, side).sort(byNeed(match)).slice(0, B.fight.max);
  const mine = unitsOf(g, match, bf, pick(match.hero));
  const theirs = unitsOf(g, match, bf, pick(match.hero === 'alliance' ? 'horde' : 'alliance'));
  const early: BgPlayer[] = [];
  let live = false;
  const fell = (u: Unit, by?: Unit | null): void => {
    if (u.kind === 'pet') return;
    const p = ownerOf(bf, u);
    if (!p) return;
    const killer = by ? ownerOf(bf, by) : undefined;
    // A kill of a teammate (a charmed player, a reflected blow) is no kill.
    if (killer && killer.team !== p.team) killer.kills++;
    die(g, match, p);
    killPaid(g, match, bf, p);
    if (!live) early.push(p);
    else {
      seatNext(g, match, bf, p.team);
      // (Whether or not a waiting player came in, the scene is made again: it is null once the hero himself has fallen.)
      if (bf.scene || heroSeated(bf)) rescene(g, bf);
    }
  };
  // The hero's own fight carries what he brings to the road's (potions, stones, elixirs), and neither the gear's wear nor a battle rez.
  const hero = mine.some((u) => u.id === HERO_ID)
    ? { potion: potionPocket(g), manaPotion: potionPocket(g, 'mana'), stones: stonePockets(g), buffs: buffsFor(g, HERO_ID) }
    : {};
  // The log is the game's (off in a headless game, so the balance blocks keep nothing), as the zone's fights make it.
  bf.combat = newFight({ content: g.content, rng: match.rng.fork(), party: mine, foes: theirs, versus: true, minding: false, ...hero, log: g.combat.logOn, logMax: CONFIG.combat.logMax, onFall: fell, onKill: fell });
  live = true;
  markPrey(match, bf);
  for (const p of early) seatNext(g, match, bf, p.team);
  rescene(g, bf);
  match.fights.push(bf);
}

/** Advances a fight to the match time `to` (the hero's every tick, the others every map step: what is done is not done twice). */
function advanceTo(bf: BgFight, to: number): void {
  if (to <= bf.at || bf.combat.over) return;
  bf.t += to - bf.at;
  bf.at = to;
  bf.combat.advance(bf.t);
}

/** The fight the living hero is seated in moves every tick, with the time the map has not yet counted. */
export function heroFightStep(g: Game, match: Match): void {
  for (const bf of match.fights) {
    if (!heroSeated(bf)) continue;
    const had = bf.scene;
    advanceTo(bf, match.time + match.acc);
    // (A fall in this advance may have taken the scene: the records and the Mates of what it showed are still read.)
    const shown = bf.scene ?? had;
    if (!shown) continue;
    bf.seq = pullRecords(g.combat, bf.combat, bf.seq, (t) => g.say(t, 'dim'));
    syncMates(shown.units, bf.combat);
  }
}

/** One step of every fight and the places where a new one begins; the rest of the players recover. */
export function fightsStep(g: Game, match: Match): void {
  for (const bf of [...match.fights]) {
    // Arrivals fill a seat that is free.
    for (const side of ['alliance', 'horde'] as const) {
      for (let n = seated(bf, side === match.hero ? 'party' : 'foe'); n < B.fight.max && at(match, bf.place, side).length; n++) seatNext(g, match, bf, side);
    }
    // A player the rules put first is seated at once, in one extra seat.
    for (const side of ['alliance', 'horde'] as const) {
      for (let n = at(match, bf.place, side).filter((p) => firstOf(match, p)).length; n > 0; n--) seatNext(g, match, bf, side);
    }
    markPrey(match, bf);
    advanceTo(bf, match.time);
    if (bf.combat.over) end(match, bf);
    else if (bf.t >= B.fight.maxMs) {
      match.stalemates++;
      end(match, bf);
    }
  }
  for (const pl of match.places) {
    if (match.fights.some((f) => f.place === pl.id)) continue;
    if (at(match, pl.id, 'alliance').length && at(match, pl.id, 'horde').length) begin(g, match, pl.id);
  }
  const rest = B.restPctS * (B.stepMs / 1000);
  for (const p of match.players) {
    if (p.state !== 'idle' && p.state !== 'walk') continue;
    p.hp = Math.min(100, p.hp + rest);
    p.mana = Math.min(100, p.mana + rest);
  }
}

/** The graveyard a dead player is raised at: the nearest his side holds, else his start's. */
export function graveyardFor(match: Match, p: BgPlayer): BgPlace {
  const from = placeById(match, p.place);
  const own = match.places.filter((pl) => pl.graveyard && match.rules.graveyardSide(match, pl) === p.team);
  const start = placeById(match, `start:${p.team}`);
  return [...own, start].reduce((a, b) => (travelMs(from, b, p.level) < travelMs(from, a, p.level) ? b : a));
}

/** The graveyards raise their dead together, every `waveMs` from the gates' opening. */
export function wavesStep(g: Game, match: Match): void {
  const since = match.time - match.openedAt;
  if (since <= 0 || since % B.waveMs !== 0) return;
  g.emit({ type: 'bgWave', bg: match.def.id });
  for (const p of match.players) {
    if (p.state !== 'dead') continue;
    p.place = graveyardFor(match, p).id;
    p.state = 'idle';
    p.hp = 100;
    p.mana = 100;
    p.target = null;
    p.pickedAt = 0;
  }
}
