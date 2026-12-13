import { loadContent } from './lib/content.ts';
import { climbSeed, makeCtx } from './balance/lib.ts';
import { statOf } from '../src/sim/stats.ts';
import { basePace, inTown, questWorkMs } from '../src/sim/zone/plan.ts';
import { questXp } from '../src/sim/zone/quests.ts';
import { fightable } from '../src/sim/zone/danger.ts';
import { townStop, tripTo } from '../src/sim/zone/route.ts';
import { questPlaces } from '../src/sim/zone/places.ts';
import { enderZones } from '../src/sim/zone/where.ts';
import type { Game } from '../src/sim/game.ts';
import type { ZoneTask } from '../src/sim/zone/types.ts';

/*
 * What the hero does, decision by decision (issue #339, step 3): `node tools/zone-trace.ts --seed 3 --from 20 --to 40 [--class Mage] [--quiet]` plays the climb's seed (the report's own hero:
 * `climbSeed`) and prints, between hours `from` and `to`, every decision of the planner (time, level, where he stands, the top five candidates with their worth, trip, work estimate and score,
 * the choice and why) and a summary of each outing (steps, quests handed in, XP, the zone, how it ended); at the end the estimate of a quest's work against the time it took. `--quiet`
 * prints the summaries of the end only. Read-only: it changes nothing in the game.
 */

const arg = (name: string, d: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const seed = Number(arg('seed', '1'));
const from = Number(arg('from', '0'));
const to = Number(arg('to', '300'));
const quiet = process.argv.includes('--quiet');
/** `--horizons 30,60,120,240`: for each of the first `--decisions n` decisions of the window, what the choice would be at each horizon (minutes), and the hand-ins' XP it would go and collect. */
const horizons = arg('horizons', '').split(',').filter(Boolean).map(Number);
const maxDecisions = Number(arg('decisions', '10'));
let shown = 0;
const tally: Record<number, { go: number; xp: number; hands: number }> = {};
const H = 3_600_000;

const ctx = makeCtx(loadContent(), arg('class', '') ? { class: arg('class', '') } : {});
const hh = (g: Game): string => (g.time / H).toFixed(2).padStart(7);
const money = (c: number): string => `${Math.floor(c / 10000)}p${Math.floor((c % 10000) / 100)}s`;

let lastPlan: object | null = null;
let lastTrack: object | null = null;
let lastZone = '';
let outing = { t: 0, q: 0, xp: 0, kills: 0, zone: '', steps: 0 };
const stat = (g: Game, id: string): number => statOf(g, id as never);
const xpOf = (g: Game): number => g.player.level * 1e6 + g.player.xp * 1e5;

/** The estimate of a quest's work when it was taken, and the seconds the hero worked it, by quest. */
const est = new Map<ZoneTask, { est: number; worked: number; at: number; level: number }>();
const rows: Array<{ level: number; est: number; worked: number; elapsed: number }> = [];
const idle: Record<number, number> = {};
let lastXpGain = 0;
let xpMark = -1;

/** Per ten levels: hours, deaths, quests handed in, zone changes, hours of the zone he stood in while not fightable. */
const bracket: Record<number, { ms: number; deaths: number; quests: number; changes: number }> = {};
const phases: Record<string, number> = {};
let lastT = 0;
let lastDeaths = 0;
let lastQuests = 0;
let lastZoneId = '';

function watch(g: Game): void {
  const z = g.zone;
  {
    const b = (bracket[Math.floor((g.player.level - 1) / 10)] ??= { ms: 0, deaths: 0, quests: 0, changes: 0 });
    b.ms += g.time - lastT;
    phases[z.phase] = (phases[z.phase] ?? 0) + g.time - lastT;
    b.deaths += stat(g, 'deaths') - lastDeaths;
    b.quests += stat(g, 'questsDone') - lastQuests;
    if (lastZoneId && g.player.zone !== lastZoneId) b.changes++;
    lastT = g.time;
    lastDeaths = stat(g, 'deaths');
    lastQuests = stat(g, 'questsDone');
    lastZoneId = g.player.zone;
  }
  // Quests: the estimate when they enter the log, the seconds worked, a row when they are handed in.
  for (const t of z.log) if (!est.has(t)) est.set(t, { est: questWorkMs(g, t.plan.def), worked: 0, at: g.time, level: g.player.level });
  if (z.task && est.has(z.task)) est.get(z.task)!.worked += 1000;
  for (const [t, e] of est) {
    if (!z.log.includes(t)) {
      if (t.done) rows.push({ level: e.level, est: e.est, worked: e.worked, elapsed: g.time - e.at });
      est.delete(t);
    }
  }
  const x = xpOf(g);
  if (xpMark < 0 || x > xpMark + 1) lastXpGain = g.time;
  xpMark = Math.max(xpMark, x);
  const L = g.player.level;
  if (g.time - lastXpGain > 20 * 60_000) idle[L] = (idle[L] ?? 0) + 1;
  const inWin = g.time >= from * H && g.time <= to * H;
  if (z.lastPlan && z.lastPlan !== lastPlan) {
    lastPlan = z.lastPlan;
    if (inWin && !quiet) {
      const p = z.lastPlan;
      console.log(`${hh(g)} h  L${L}  at ${g.zoneDef().name}  decision: ${p.why} -> ${p.zone.name}   log ${z.log.length} (${z.log.filter((t) => t.done).length} done)  gold ${money(g.player.gold)}`);
      if (p.why === 'none' || z.log.filter((t) => t.done).length >= 4) {
        for (const t of z.log) {
          const ends = enderZones(g, t.plan.def, t.zone).map((id) => g.content.zones.find((x) => x.id === id)?.name ?? id).join('/');
          const why = t.done ? enderZones(g, t.plan.def, t.zone).map((id) => { const zd = g.content.zones.find((x) => x.id === id)!; const trip = tripTo(g, zd); return `${zd.name}: fightable ${fightable(g, zd)} town ${inTown(g, zd, t)} d ${(() => { const at = townStop(g, zd)?.place.at; return at ? Math.min(...questPlaces(g.content, t.plan.def).ender.at.flatMap((p) => p.spots.map((s) => Math.round(Math.hypot(s[0] - at[0], s[1] - at[1]))))) : 'x'; })()} trip ${trip ? (trip.ms / 60000).toFixed(1) + 'min' : 'none'}`; }).join('; ') : '';
          console.log(`            log: ${t.done ? 'DONE' : 'held'} L${t.plan.def.level ?? '?'} ${t.plan.name.slice(0, 40)} (listed ${g.content.zones.find((x) => x.id === t.zone)?.name}) ender ${ends} [${why}]`);
        }
      }
      if (p.why === 'none') console.log('          band: ' + g.content.zones.filter((x) => x.minLevel <= L && L <= x.maxLevel + 10).map((x) => `${x.name}${fightable(g, x) ? '' : ' (lost or above)'}`).join(', '));
      if (horizons.length) {
        shown++;
        const here = p.ranked.find((c) => c.zone.id === g.zoneDef().id);
        const line = horizons.map((h) => {
          const H2 = h * 60_000;
          const gainAt = (c: (typeof p.ranked)[number]): number => {
            const left = Math.max(0, H2 - (c.zone.id === g.zoneDef().id ? 0 : c.tripMs));
            const earned = c.workMs > 0 ? c.worth * (Math.min(c.workMs, left) / c.workMs) : 0;
            const town = !g.content.zones.some((z) => z.id === c.zone.id) || !fightable(g, c.zone);
            return earned + (town ? 0 : basePace(g, c.zone) * left);
          };
          const sorted = [...p.ranked].sort((x, y) => gainAt(y) - gainAt(x));
          const best = sorted[0];
          const goes = !!best && !!here && best !== here && gainAt(best) > gainAt(here) * 1.1;
          const t = (tally[h] ??= { go: 0, xp: 0, hands: 0 });
          if (goes) {
            t.go++;
            for (const q of g.zone.log) if (q.done && enderZones(g, q.plan.def, q.zone).includes(best.zone.id)) { t.hands++; t.xp += questXp(g, q.plan); }
          }
          return `${h}: ${goes ? `GO ${best.zone.name} (trip ${(best.tripMs / 60000).toFixed(0)}, work ${(best.workMs / 60000).toFixed(0)}, worth ${Math.round(best.worth)}, ${best.hands} hands)` : 'stay'}`;
        }).join(' | ');
        if (shown % 12 === 1 && shown <= maxDecisions * 12) console.log('          at H (min): ' + line);
      }
      for (const c of p.ranked.slice(0, 5)) {
        console.log(`          ${c.zone.name.padEnd(24)} worth ${String(Math.round(c.worth)).padStart(6)} xp  hands ${c.hands} held ${c.held} offers ${c.offers}  trip ${(c.tripMs / 60000).toFixed(1)} min  work ${(c.workMs / 60000).toFixed(1)} min  score ${Math.round(c.score)} xp/h${c.zone.id === g.zoneDef().id ? '  <- here' : ''}`);
      }
    }
  }
  if (z.track !== lastTrack) {
    if (lastTrack && inWin && !quiet && outing.zone) {
      console.log(`${hh(g)} h  outing in ${outing.zone}: ${((g.time - outing.t) / 60000).toFixed(0)} min, ${stat(g, 'questsDone') - outing.q} quests handed in, ${(xpOf(g) - outing.xp).toFixed(0)} xp-units, ${stat(g, 'kills') - outing.kills} kills`);
    }
    lastTrack = z.track;
    outing = { t: g.time, q: stat(g, 'questsDone'), xp: xpOf(g), kills: stat(g, 'kills'), zone: g.zoneDef().name, steps: z.track.length };
  }
  if (g.zoneDef().name !== lastZone) {
    if (inWin && !quiet && lastZone) console.log(`${hh(g)} h  >> now in ${g.zoneDef().name} (was ${lastZone}), L${L}`);
    lastZone = g.zoneDef().name;
  }
}

const r = climbSeed(ctx, seed, to, false, { watch });
for (const [h, t] of Object.entries(tally)) console.log(`H ${h} min: goes at ${t.go} of ${shown} decisions go; the met quests of the zones chosen: ${t.hands} hand-ins, ${Math.round(t.xp)} xp at their present value`);
console.log(`\nseed ${seed}: level ${r.reached} at ${r.hours.toFixed(1)} h, stuck ${r.stuck}`);
const by: Record<number, { n: number; est: number; worked: number; elapsed: number }> = {};
for (const x of rows) {
  const b = (by[Math.floor((x.level - 1) / 10)] ??= { n: 0, est: 0, worked: 0, elapsed: 0 });
  b.n++;
  b.est += x.est;
  b.worked += x.worked;
  b.elapsed += x.elapsed;
}
console.log('quest work estimate against play, by ten levels (minutes a quest): estimate | seconds spent on its objective steps | taken to handed in');
for (const [k, b] of Object.entries(by)) console.log(`  ${Number(k) * 10 + 1}-${Number(k) * 10 + 10}: ${b.n} quests  ${(b.est / b.n / 60000).toFixed(1)} | ${(b.worked / b.n / 60000).toFixed(1)} | ${(b.elapsed / b.n / 60000).toFixed(1)}`);
console.log('by ten levels: hours | quests an hour | deaths an hour | zone changes');
for (const [k, b] of Object.entries(bracket)) console.log(`  ${Number(k) * 10 + 1}-${Number(k) * 10 + 10}: ${(b.ms / H).toFixed(1)} h | ${(b.quests / (b.ms / H)).toFixed(1)} | ${(b.deaths / (b.ms / H)).toFixed(1)} | ${b.changes}`);
const total = Object.values(phases).reduce((a, b) => a + b, 0) || 1;
console.log(`time by phase: ${Object.entries(phases).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / total).toFixed(0)}%`).join(' · ')}`);
const idleH = Object.entries(idle).map(([l, s]) => `${l}:${(s / 3600).toFixed(1)}h`).join(' ');
console.log(`hours with no XP for 20 minutes, by level: ${idleH || 'none'}`);
