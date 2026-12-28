import { tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { ZoneDef } from '../content/types.ts';
import { nodeById } from '../sim/flights.ts';
import type { Game } from '../sim/game.ts';
import { money } from '../sim/text.ts';
import { flightMarksOf, routeNow, travelLegOf, travelRoute, tripTo, type RouteLeg } from '../sim/zone.ts';

/*
 * What the zone change's route is doing now, in words (issue #339, step 2): the flight, the walk between zones, the wait at the dock with its countdown, the crossing.
 * Null off the route's own stretch (the hearthstone, the Town's street, the landing) or with no route (the flat flight).
 */

/** Glues a figure to its unit with non-breaking spaces (« 2 min 06 s », « 11 pa 90 pc »), so a narrow tracker never leaves a number alone at a line's end. */
export const glue = (text: string): string => text.replace(/ /g, ' ');

const secs = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return glue(s >= 60 ? tr`${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);
};

export function routeLine(g: Game): string | null {
  const r = routeNow(g);
  if (!r) return null;
  const { leg, into } = r;
  const left = leg.ms - into;
  if (leg.kind === 'fly') return tr`En vol : ${leg.from} → ${leg.to} (${secs(left)})`;
  if (leg.kind === 'wait') return tr`Au quai de ${leg.from} : ${leg.by === 'zeppelin' ? tr('zeppelin') : tr('bateau')} pour ${leg.to} dans ${secs(left)}`;
  if (leg.kind === 'ride') return tr`${leg.by === 'zeppelin' ? tr('En zeppelin') : tr('En bateau')} : ${leg.from} → ${leg.to} (${secs(left)})`;
  return tr`À pied : ${leg.from} → ${leg.to} (${secs(left)})`;
}

/** A short state for the map's button line: « En vol… », « Au quai… », « En mer… », « À pied… »; null when the route has no say. */
export function routeState(g: Game): string | null {
  if (travelLegOf(g).leg !== 'fly') return null;
  const r = routeNow(g);
  if (!r) return null;
  const k = r.leg.kind;
  return k === 'fly' ? tr('En vol…') : k === 'wait' ? tr('Au quai…') : k === 'ride' ? (r.leg.by === 'zeppelin' ? tr('En zeppelin…') : tr('En mer…')) : tr('À pied…');
}

/* ---------- the whole trip, stage by stage (issue #339, step 4) ---------- */

/** One stage of a trip as the screens show it: a stretch of the route (consecutive flights are one stage, the masters flown through its stops), or the lead before it and the arrival after. */
export interface Stage {
  kind: 'lead' | 'walk' | 'fly' | 'wait' | 'ride' | 'arrive';
  /** The stage in French (« Vol : Orgrimmar → Crossroads → Ratchet »). */
  text: string;
  /** Its short label for the bar's segment (« Vol », « À pied », « Quai », « Bateau », « Zeppelin », « Départ », « Arrivée »). */
  label: string;
  ms: number;
  /** The flight masters learned on it (ids from `stagesOfLegs`, names in a `TripView`). */
  learn: string[];
  /** `done` behind the group, `now` under way, `next` to come. */
  state: 'done' | 'now' | 'next';
  /** Where it stands in ms of the trip's clock (`ZoneState.t`), for the progress of the stage under way. */
  from: number;
}

/** The stages a route's legs make: consecutive flights merged (a flight through several lines is one stage, the masters between its stops). */
export function stagesOfLegs(legs: readonly RouteLeg[]): Omit<Stage, 'state' | 'from'>[] {
  const out: Omit<Stage, 'state' | 'from'>[] = [];
  for (const l of legs) {
    const prev = out[out.length - 1];
    const learn = [...(l.learn ?? [])];
    if (l.kind === 'fly' && prev?.kind === 'fly') {
      const stops = prev.text.replace(/^Vol : /, '').split(' → ');
      stops.push(l.to);
      prev.text = tr`Vol : ${stops.join(' → ')}`;
      prev.ms += l.ms;
      prev.learn.push(...learn);
      continue;
    }
    const boat = l.by === 'zeppelin' ? tr('zeppelin') : tr('bateau');
    switch (l.kind) {
      case 'fly': out.push({ kind: 'fly', text: tr`Vol : ${l.from} → ${l.to}`, label: tr('Vol'), ms: l.ms, learn }); break;
      case 'wait': out.push({ kind: 'wait', text: tr`Au quai de ${l.from} : ${boat} pour ${l.to}`, label: tr('Quai'), ms: l.ms, learn }); break;
      case 'ride': out.push({ kind: 'ride', text: tr`En ${boat} : ${l.from} → ${l.to}`, label: l.by === 'zeppelin' ? tr('Zeppelin') : tr('Bateau'), ms: l.ms, learn }); break;
      default: out.push({ kind: 'walk', text: tr`À pied : ${l.from} → ${l.to}`, label: tr('À pied'), ms: l.ms, learn });
    }
  }
  return out;
}

/** The trip under way as a list of stages with the clock's mark on them, and what it costs. Null with no trip under way (phase 'travel'). */
export interface TripView {
  to: string;
  stages: Stage[];
  /** The index of the stage under way. */
  now: number;
  /** The whole trip's length and what is left, ms. */
  ms: number;
  left: number;
  /** The fare in copper, and whether it is paid; `broke`: the purse could not pay the flights, the group walks. */
  fare: number;
  paid: boolean;
  broke: boolean;
}

/** The trip under way (phase 'travel'), stage by stage: the lead (the hearthstone or the walk home, the Town's street), the route's legs, the arrival. */
export function tripView(g: Game): TripView | null {
  const z = g.zone;
  const to = z.travel ? zoneById(g.content, z.travel.to) : undefined;
  if (z.phase !== 'travel' || !z.travel || !to) return null;
  const M = flightMarksOf(g);
  const route = travelRoute(g);
  const raw: Omit<Stage, 'state' | 'from'>[] = [
    { kind: 'lead', text: z.walk > 0 ? tr('Retour à pied jusqu’à la ville') : tr('Pierre de foyer : retour en ville'), label: z.walk > 0 ? tr('À pied') : tr('Foyer'), ms: M.town, learn: [] },
    ...(M.fly > M.town ? [{ kind: 'lead' as const, text: tr('Au maître de vol'), label: tr('Départ'), ms: M.fly - M.town, learn: [] }] : []),
    ...(route ? stagesOfLegs(route.legs).map((s) => ({ ...s, learn: s.learn.map((id) => nodeById(g.content, id)?.name ?? id) })) : [{ kind: 'fly' as const, text: tr`Vol : ${g.zoneDef().name} → ${to.name}`, label: tr('Vol'), ms: M.land - M.fly, learn: [] }]),
    { kind: 'arrive', text: tr`Arrivée à ${to.name}`, label: tr('Arrivée'), ms: M.end - M.land, learn: [] },
  ];
  let at = 0;
  const stages = raw.map((s): Stage => {
    const st: Stage = { ...s, from: at, state: z.t >= at + s.ms ? 'done' : z.t >= at ? 'now' : 'next' };
    at += s.ms;
    return st;
  });
  const now = Math.max(0, stages.findIndex((s) => s.state === 'now'));
  return { to: to.name, stages, now, ms: at, left: Math.max(0, at - z.t), fare: route?.fare ?? 0, paid: !!route?.paid, broke: route?.walkedFor === 'money' };
}

/** The fare in words, or '' when the trip is free. */
export const fareText = (t: Pick<TripView, 'fare' | 'paid'>): string => (t.fare > 0 ? tr`${t.paid ? tr('Payé') : tr('Tarif')} : ${glue(money(t.fare))}` : '');

/** « 3 min 10 s » for a stage's length (the same wording as the live line). */
export const stageTime = (ms: number): string => secs(ms);

/** What the planner's last answer says the hero will do once the work here is done: the zone, and the stages of the way (priced as `tripTo` prices them); null when he stays or the planner has no word. */
export interface NextTrip {
  to: string;
  ms: number;
  fare: number;
  stages: string[];
  hearth: boolean;
  broke: boolean;
}

/** The trip to a zone from where the hero stands, as `tripTo` prices it (the stages by their short labels: « foyer → vol → bateau »). Null when no way is known or the world has no positions. */
export function tripSummary(g: Game, zone: ZoneDef): NextTrip | null {
  const trip = tripTo(g, zone);
  if (!trip) return null;
  return {
    to: zone.name,
    ms: trip.ms,
    fare: trip.fare,
    hearth: trip.hearth,
    broke: trip.walkedFor === 'money',
    stages: stagesOfLegs(trip.legs).map((s) => (s.label === tr('À pied') ? tr('à pied') : s.label.toLowerCase())),
  };
}

/** « foyer → vol → bateau » / « à pied → vol »: the way, from the lead (a walk that follows the lead's is said once, not « à pied → à pied »). */
export const wayText = (n: NextTrip): string => [n.hearth ? tr('foyer') : tr('à pied'), ...n.stages].filter((s, i, all) => s !== all[i - 1]).join(' → ');

const nextMemo = new WeakMap<Game, { plan: unknown; bucket: number; v: NextTrip | null }>();

/** The trip the planner chose, as `tripTo` prices it from where the hero stands (kept for a minute of game time per answer). */
export function nextTrip(g: Game): NextTrip | null {
  const z = g.zone;
  const plan = z.lastPlan;
  if (!plan || z.travel || plan.zone.id === g.player.zone || plan.why === 'stay' || !g.settings.autoTravel || g.mode !== 'zone') return null;
  const bucket = Math.floor(g.time / 60_000);
  const hit = nextMemo.get(g);
  if (hit && hit.plan === plan && hit.bucket === bucket) return hit.v;
  const v = tripSummary(g, plan.zone);
  nextMemo.set(g, { plan, bucket, v });
  return v;
}
