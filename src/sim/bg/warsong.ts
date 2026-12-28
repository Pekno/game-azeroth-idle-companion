import { tr } from '../../i18n/index.ts';
import type { BattlegroundDef, PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { capturePaid, winPaid } from './honor.ts';
import { startsOf, travelMs, withGraveyards } from './map.ts';
import { captureRep } from './rewards.ts';
import type { BgFlag, BgPlace, BgPlayer, BgRules, Match } from './types.ts';

/*
 * Warsong Gulch's rules: two flags, one in each side's room; a player takes the enemy's, carries it on foot to his own room and
 * captures it while his own flag is at home; the first side to `warsong.win` captures wins (the cap at `capMs` gives the leader, or a
 * draw); the win pays one kill's honor at the end (`won`). The map is three places in a line between the starts: the two rooms and a middle that is computed, not in the data.
 * Numbers: CONFIG.bg.warsong. Part 1: the map and the flags; the picks, the order and the pay are part 2.
 */

const W = CONFIG.bg.warsong;
const SIDES: PvpSide[] = ['alliance', 'horde'];
const other = (s: PvpSide): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');
const roomId = (s: PvpSide): string => `room:${s}`;
/** The line of the map, from one start to the other. */
const LINE = ['start:alliance', 'room:alliance', 'mid', 'room:horde', 'start:horde'];

const ROOMS: Record<PvpSide, string> = { alliance: tr('Fort d’Aile-argent'), horde: tr('Scierie des Chanteguerres') };

function places(def: BattlegroundDef): BgPlace[] {
  if (!def.flags) throw new Error(`bg: ${def.id} has no flags`);
  const f = def.flags;
  const room = (s: PvpSide): BgPlace => ({ id: roomId(s), name: ROOMS[s], at: f[s].at, kind: 'flag', graveyard: null, map: f[s].map });
  const mid: BgPlace = {
    id: 'mid', name: tr('Middle'), kind: 'mid', graveyard: null,
    at: [(f.alliance.at[0] + f.horde.at[0]) / 2, (f.alliance.at[1] + f.horde.at[1]) / 2],
    map: [(f.alliance.map[0] + f.horde.map[0]) / 2, (f.alliance.map[1] + f.horde.map[1]) / 2],
  };
  return withGraveyards([room('alliance'), room('horde'), mid, ...startsOf(def)], def);
}

/** The side whose flag `p` carries (the enemy's), or null. */
const carriedBy = (match: Match, p: BgPlayer): PvpSide | null =>
  SIDES.find((s) => match.flags![s].state === 'carried' && match.flags![s].carrier === p.name) ?? null;

const byName = (match: Match, name: string | null): BgPlayer | undefined => (name === null ? undefined : match.players.find((p) => p.name === name));
/** The lowest seat first. */
const lowest = (list: BgPlayer[]): BgPlayer | undefined => list.reduce<BgPlayer | undefined>((a, b) => (!a || b.slot < a.slot ? b : a), undefined);

function take(g: Game, match: Match, side: PvpSide, p: BgPlayer): void {
  const f = match.flags![side];
  Object.assign(f, { state: 'carried', carrier: p.name, place: p.place, left: 0, deaths: p.deaths } satisfies BgFlag);
  match.dirty = true;
  g.emit({ type: 'bgFlagTaken', bg: match.def.id, flag: side, by: p.name });
}

function home(g: Game, match: Match, side: PvpSide, by: BgPlayer | null): void {
  Object.assign(match.flags![side], { state: 'home', carrier: null, place: roomId(side), left: 0, deaths: 0 } satisfies BgFlag);
  match.dirty = true;
  if (by) by.feats[1]++;
  g.emit({ type: 'bgFlagReturned', bg: match.def.id, flag: side, by: by?.name ?? null });
}

/** A fallen carrier drops the flag where he fell; a fight still on there decides who gets it. */
function dropStep(g: Game, match: Match, side: PvpSide): void {
  const f = match.flags![side];
  if (f.state !== 'carried') return;
  const c = byName(match, f.carrier);
  if (c && c.state !== 'dead' && c.deaths === f.deaths) {
    f.place = c.place; // where he stands, kept for the drop if the next wave raises him in the step he falls
    return;
  }
  const by = f.carrier!;
  Object.assign(f, { state: 'dropped', carrier: null, left: W.dropMs } satisfies Partial<BgFlag>);
  match.dirty = true;
  g.emit({ type: 'bgFlagDropped', bg: match.def.id, flag: side, by });
  const fighting = (s: PvpSide) => match.players.filter((p) => p.team === s && p.state === 'fight' && p.place === f.place);
  const own = fighting(side), foe = fighting(other(side));
  if (!own.length || !foe.length) return;
  if (match.rng.chance(own.length / (own.length + foe.length))) home(g, match, side, lowest(own)!);
  else take(g, match, side, lowest(foe)!);
}

/** The idle player at a dropped flag: its side's first, then the lowest seat; his side's returns it, the other's takes it. */
function groundStep(g: Game, match: Match, side: PvpSide): void {
  const f = match.flags![side];
  if (f.state !== 'dropped') return;
  const idle = match.players.filter((p) => p.state === 'idle' && p.place === f.place);
  const own = lowest(idle.filter((p) => p.team === side));
  if (own) return home(g, match, side, own);
  const foe = lowest(idle.filter((p) => p.team !== side));
  if (foe) take(g, match, side, foe);
}

/** The place `p` should go to (the spec's four rules, in order): the own flag, an escort, the room, the enemy's flag. */
function good(match: Match, p: BgPlayer): string {
  const me = p.team, foe = other(me);
  const own = match.flags![me], theirs = match.flags![foe];
  const places = match.places;
  const at = (id: string) => places.find((x) => x.id === id)!;
  // 1. Take back the own flag: carried by the enemy, or on the ground and reached before it goes home.
  if (own.state === 'carried') return `flag:${me}`;
  if (own.state === 'dropped' && travelMs(at(p.place), at(own.place), p.level) < own.left) return `flag:${me}`;
  const mates = match.players.filter((o) => o !== p && o.team === me && o.state !== 'dead');
  // 2. Escort his side's carrier: a healer whenever his side carries, others while fewer than `escorts` aim at him.
  if (theirs.state === 'carried' && theirs.carrier !== p.name) {
    const escorts = mates.filter((o) => o.target === `flag:${foe}` && o.name !== theirs.carrier).length;
    if (p.role === 'heal' || escorts < W.escorts) return `flag:${foe}`;
  }
  // 3. Defend the own room while fewer than `defenders` of his side stand in or walk to it.
  const room = roomId(me);
  const guarding = mates.filter((o) => (o.state === 'walk' ? (o.path[o.path.length - 1] ?? o.to) === room : o.place === room)).length;
  if (guarding < W.defenders) return room;
  // 4. Go for the enemy's flag.
  return `flag:${foe}`;
}

export const warsong: BgRules = {
  places,
  // `BattleGround::EndBattleGround` rewards the winner's team with `BG_WS_NORMAL_WIN_KILLS` kills' honor.
  won: winPaid,
  route(_match, from, to) {
    const a = LINE.indexOf(from), b = LINE.indexOf(to);
    if (a < 0 || b < 0 || a === b) return [to];
    return a < b ? LINE.slice(a + 1, b + 1) : LINE.slice(b, a).reverse();
  },
  locate(match, _p, aim) {
    if (!aim.startsWith('flag:')) return null;
    const f = match.flags![aim.slice(5) as PvpSide];
    if (f.state === 'carried') {
      const c = byName(match, f.carrier);
      return c ? (c.to ?? c.place) : f.place;
    }
    return f.place;
  },
  forced: (match, p) => (carriedBy(match, p) ? roomId(p.team) : null),
  onFoot: (match, p) => carriedBy(match, p) !== null,
  first: (match, p) => carriedBy(match, p) !== null,
  setup(match) {
    const flag = (s: PvpSide): BgFlag => ({ state: 'home', carrier: null, place: roomId(s), left: 0, deaths: 0 });
    match.flags = { alliance: flag('alliance'), horde: flag('horde') };
  },
  step(g, match, dt) {
    const flags = match.flags!;
    // The clocks: a flag left on the ground goes home, a captured one comes back.
    for (const s of SIDES) {
      const f = flags[s];
      if (f.state !== 'dropped' && f.state !== 'back') continue;
      f.left -= dt;
      if (f.left > 0) continue;
      if (f.state === 'dropped') home(g, match, s, null);
      else Object.assign(f, { state: 'home', left: 0 } satisfies Partial<BgFlag>);
      match.dirty = true;
    }
    for (const s of SIDES) dropStep(g, match, s);
    for (const s of SIDES) groundStep(g, match, s);
    // A flag at home with an idle enemy in its room.
    for (const s of SIDES) {
      if (flags[s].state !== 'home') continue;
      const p = lowest(match.players.filter((o) => o.team !== s && o.state === 'idle' && o.place === roomId(s)));
      if (p) take(g, match, s, p);
    }
    // A carrier in his own room with his own flag at home captures.
    for (const s of SIDES) {
      const foe = other(s);
      if (flags[foe].state !== 'carried' || flags[s].state !== 'home') continue;
      const c = byName(match, flags[foe].carrier);
      if (!c || c.team !== s || c.state !== 'idle' || c.place !== roomId(s)) continue;
      match.score[s]++;
      c.feats[0]++;
      Object.assign(flags[foe], { state: 'back', carrier: null, place: roomId(foe), left: W.respawnMs, deaths: 0 } satisfies BgFlag);
      match.dirty = true;
      g.emit({ type: 'bgCapture', bg: match.def.id, flag: foe, side: s, by: c.name });
    }
    for (const s of SIDES) {
      if (match.near[s] || match.score[s] < W.nearWin) continue;
      match.near[s] = true;
      g.emit({ type: 'bgNear', bg: match.def.id, side: s });
    }
  },
  goodMove: good,
  feats: ['captures', 'returns'],
  paid(g, match) {
    // Each capture of the hero's side, once: the flag's reputation and two kills' honor (`match.bonus` counts the ones paid).
    while (match.score[match.hero] > match.bonus) {
      match.bonus++;
      captureRep(g, match);
      capturePaid(g, match);
    }
  },
  canOrder: (_match, aim) => (aim === 'flag:alliance' || aim === 'flag:horde' ? { attack: aim === `flag:${other(_match.hero)}` } : aim === 'mid' ? { attack: false } : null),
  orderDone: () => false, // an order stays until cancelled or replaced
  winner(match) {
    const [a, h] = [match.score.alliance, match.score.horde];
    if (a >= W.win || h >= W.win) return a > h ? 'alliance' : h > a ? 'horde' : 'draw';
    if (match.time < W.capMs) return null;
    return a > h ? 'alliance' : h > a ? 'horde' : 'draw';
  },
  graveyardSide(_match, place) {
    if (place.graveyard?.side) return place.graveyard.side;
    return SIDES.find((s) => place.id.endsWith(`:${s}`)) ?? null;
  },
};
