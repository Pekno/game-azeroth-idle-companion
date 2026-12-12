import type { PvpSide } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import { scorePaid } from './honor.ts';
import { placeOf, standing } from './engine.ts';
import { placesOf, travelMs } from './map.ts';
import { repPaid } from './rewards.ts';
import type { BgBase, BgPlayer, BgRules, Match } from './types.ts';

/*
 * Arathi Basin's rules: five bases, each neutral, assaulted by a side or held; resources by bases held; the first side to
 * `arathi.win` wins. Numbers: CONFIG.bg.arathi (the spec's reading of Classic, see config/bg.ts).
 */

const A = CONFIG.bg.arathi;
const other = (s: PvpSide): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');
const SIDES: PvpSide[] = ['alliance', 'horde'];

const baseIds = (match: Match): string[] => match.places.filter((p) => p.kind === 'base').map((p) => p.id);
const heldBy = (match: Match, side: PvpSide): string[] => baseIds(match).filter((id) => match.bases[id]!.holder === side);

/** One base's step: the assault runs on its clock whoever stands there; presence starts, stops and answers it. */
function baseStep(g: Game, match: Match, id: string, b: BgBase, dt: number): void {
  const bg = match.def.id;
  if (b.assault) {
    b.left -= dt;
    if (b.left <= 0) {
      const side = b.assault;
      b.holder = side;
      b.assault = null;
      b.left = 0;
      b.alone = 0;
      match.dirty = true;
      g.emit({ type: 'bgTaken', bg, place: id, side });
    }
  }
  const here = SIDES.filter((s) => standing(match, id, s).length > 0);
  if (here.length !== 1) {
    b.alone = 0;
    b.aloneBy = null;
    return;
  }
  const side = here[0]!;
  if (b.aloneBy !== side) {
    b.aloneBy = side;
    b.alone = 0;
  }
  b.alone += dt;
  if (b.alone < A.captureMs) return;
  if (b.holder === side && b.assault) {
    b.assault = null;
    b.left = 0;
    b.alone = 0;
    match.dirty = true;
    for (const p of standing(match, id, side)) p.feats[1]++;
    g.emit({ type: 'bgDefended', bg, place: id, side });
  } else if (b.holder !== side && b.assault !== side) {
    b.assault = side;
    b.left = A.contestMs;
    b.alone = 0;
    match.dirty = true;
    for (const p of standing(match, id, side)) p.feats[0]++;
    g.emit({ type: 'bgAssault', bg, place: id, side });
  }
}

/** The resources a side's bases earn: the `tick` row of the bases it holds. */
function scoreStep(match: Match, dt: number): void {
  for (const side of SIDES) {
    const n = heldBy(match, side).length;
    if (n === 0) continue;
    const [every, amount] = A.tick[Math.min(n, A.tick.length) - 1]!;
    match.ticks[side] += dt;
    while (match.ticks[side] >= every) {
      match.ticks[side] -= every;
      match.score[side] += amount;
    }
  }
}

/** The place `p` should go to: defend, keep a base manned, attack, or hold (the spec's order). */
function good(match: Match, p: BgPlayer): string {
  const bases = baseIds(match);
  const from = placeOf(match, p.place);
  const near = (id: string) => travelMs(from, placeOf(match, id), p.level);
  const foe = other(p.team);
  const byNear = (ids: string[]) => ids.reduce((a, b) => (near(b) < near(a) ? b : a));
  // 1. Defend an own base assaulted by the enemy, reached inside what is left of its contest.
  const lost = bases.filter((id) => {
    const b = match.bases[id]!;
    return b.holder === p.team && b.assault === foe && near(id) < b.left;
  });
  if (lost.length) return byNear(lost);
  // 2. Never leave an own base (held or being assaulted by his side) empty: the last `hold` (2) standing there stay (else a side of one mind assaults and holds nothing).
  const here = match.bases[p.place];
  if (here && (here.holder === p.team || here.assault === p.team) && standing(match, p.place, p.team).length <= A.hold) return p.place;
  // 3. Attack the base with the fewest defenders while his side holds fewer than 3.
  if (heldBy(match, p.team).length < 3) {
    const targets = bases.filter((id) => match.bases[id]!.holder !== p.team && match.bases[id]!.assault !== p.team);
    if (targets.length) {
      const bound = (id: string) => match.players.filter((o) => o !== p && o.team === p.team && o.state !== 'dead' && (o.to ?? o.place) === id).length;
      const rank = (id: string): [number, number, number] => [standing(match, id, foe).length, bound(id), near(id)];
      return targets.reduce((a, b) => {
        const ra = rank(a), rb = rank(b);
        for (let i = 0; i < 3; i++) if (ra[i] !== rb[i]) return rb[i]! < ra[i]! ? b : a;
        return a;
      });
    }
  }
  // 4. Stay on, or go to, his side's base with the fewest defenders.
  const own = heldBy(match, p.team);
  if (own.length) {
    const defenders = (id: string) => standing(match, id, p.team).filter((o) => o !== p).length;
    return own.reduce((a, b) => (defenders(b) < defenders(a) || (defenders(b) === defenders(a) && near(b) < near(a)) ? b : a));
  }
  return byNear(bases);
}

export const arathi: BgRules = {
  places: placesOf,
  setup(match) {
    for (const id of baseIds(match)) match.bases[id] = { holder: null, assault: null, left: 0, alone: 0, aloneBy: null };
  },
  step(g, match, dt) {
    for (const id of baseIds(match)) baseStep(g, match, id, match.bases[id]!, dt);
    scoreStep(match, dt);
    for (const side of SIDES) {
      if (match.near[side] || match.score[side] < A.nearWin) continue;
      match.near[side] = true;
      g.emit({ type: 'bgNear', bg: match.def.id, side });
    }
  },
  goodMove: good,
  feats: ['assaults', 'defends'],
  paid(g, match) {
    scorePaid(g, match);
    repPaid(g, match);
  },
  canOrder: (match, aim) => (match.bases[aim] ? { attack: match.bases[aim]!.holder !== match.hero } : null),
  orderDone: (match, order) => order.attack && match.bases[order.place]?.holder === match.hero,
  winner(match) {
    const [a, h] = [match.score.alliance, match.score.horde];
    if (a < A.win && h < A.win) return null;
    return a >= h ? 'alliance' : 'horde';
  },
  graveyardSide(match, place) {
    if (place.graveyard?.side) return place.graveyard.side;
    if (place.kind === 'start') return place.id === 'start:horde' ? 'horde' : 'alliance';
    return match.bases[place.id]?.holder ?? null;
  },
};
