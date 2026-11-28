import type { Content, DungeonDef, PackDef, RaidDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Game } from '../../src/sim/game.ts';
import { gameWeek } from '../../src/sim/raid.ts';
import { createRun, packCount, type Run } from '../../src/sim/run.ts';
import { dpsSpec, dungeonGroup, heroGame, makeCtx, memo, raidGame, veteranDoll, type Ctx } from '../balance/lib.ts';
import { NAXX_ID, NAXX_LAST } from '../balance/tier-gear.ts';

/*
 * A dungeon's or raid's route played headless (the workshop's Dungeons tab, « Simulate »; `npm run dungeon-sim`): a few runs of
 * the instance by the balance report's own group (a dungeon's: the default hero as DPS in a green doll of the level, a tank, a
 * healer and two DPS strangers of the level at mastery 50, no traits; a raid's: the raid block's guild of 40), with no incident
 * planned, so what the numbers show is the route itself. Per run: how it ended, its wipes and its game time; per stop: the
 * monsters it pulls, the fights, the wipes and the runs given up there, and a fight's mean length. A route too hard for its
 * groups shows as a stop where they wipe, or give up (CONFIG.dungeon.tries wipes in a row), and is trimmed in the route.
 */

export interface SimOptions {
  /** Runs to play (each its own seed). */
  runs: number;
  /** The group's level (a dungeon's; a raid is played at 60): default, the middle of the instance's levels, rounded up. */
  level?: number;
  /** The first run's seed. */
  seed?: number;
  /** A dungeon hero's doll: green (default, what a dungeon of the level recommends) or blue (a hero geared by the dungeons). */
  gear?: 'green' | 'blue';
  /** A raid's guild plays at this mastery (default 50, the average guild; the balance report also plays 80, the skilled one). */
  mastery?: number;
}

export interface StopStat {
  /** The stop's index in the run's route. */
  i: number;
  t: 'pack' | 'boss';
  /** A pack's « Name × n » or a boss's name. */
  name: string;
  /** The monsters it pulls (a boss and its adds). */
  size: number;
  f: number;
  x: number;
  y: number;
  /** Over all the runs: the fights (pulls, tries), the wipes and the runs given up there, a fight's mean length in seconds. */
  fights: number;
  wipes: number;
  gaveUp: number;
  fightS: number;
}

export interface SimResult {
  id: string;
  name: string;
  level: number;
  runs: number;
  /** How the runs ended: cleared, given up (too many wipes on a stop; a raid stopped for the week), the hero kicked, or still going at the cutoff. */
  done: number;
  gaveUp: number;
  kicked: number;
  unfinished: number;
  /** Per run, on average: the wipes, and the game minutes from the start to the end. */
  wipes: number;
  minutes: number;
  stops: StopStat[];
  /** A raid's guild mastery when it is not the average one (the report's skilled guild). */
  mastery?: number;
}

/** How long a run may last before it is counted unfinished, in game minutes (a raid's night is longer). */
const CUTOFF_MIN = { dungeon: 180, raid: 600 };

/** The middle of an instance's levels, rounded up: the group's default level. */
export const simLevel = (d: Pick<DungeonDef, 'minLevel' | 'maxLevel'>): number => Math.min(CONFIG.levels.max, Math.ceil((d.minLevel + d.maxLevel) / 2));

function dungeonGame(c: Ctx, d: DungeonDef, level: number, seed: number, gear: 'green' | 'blue'): { g: Game; r: Run } {
  const save = memo(c, `simHero:${level}:${gear}`, () => veteranDoll(c, level, gear));
  const g = heroGame({ seed: 9100 + seed, content: c.content, save: save() });
  dpsSpec(g);
  const { mates, others } = dungeonGroup(g, d, level);
  g.run = createRun(g, d, 31 + seed, mates, false, null, others);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

function raidRun(c: Ctx, d: RaidDef, seed: number, mastery = 50): { g: Game; r: Run } {
  const g = raidGame(c, false, 'dkp', 900 + seed, mastery, { raidId: d.id, bossId: d.id === NAXX_ID ? NAXX_LAST : d.bosses.at(-1)!.id });
  if (!g.dispatch({ type: 'startRaid', raidId: d.id, weekId: gameWeek(g.time, c.raidWeekMs) }) || !g.run) throw new Error(`${d.id}: the raid did not start`);
  return { g, r: g.run };
}

/** Plays `o.runs` runs of the instance `id` of `content` and gathers what each stop costs the group. */
export function simulateInstance(content: Content, id: string, o: SimOptions): SimResult {
  return simulateWith(makeCtx(content, {}), id, o);
}

/** The same on a balance Ctx (the report's `routes` measure plays one run a unit on its workers, with the Ctx it holds). */
export function simulateWith(c: Ctx, id: string, o: SimOptions): SimResult {
  const content = c.content;
  const dungeon = content.dungeons.find((x) => x.id === id);
  const raid = content.raids.find((x) => x.id === id);
  const d = dungeon ?? raid;
  if (!d) throw new Error(`${id}: no such dungeon or raid in the world`);
  const level = raid ? CONFIG.levels.max : (o.level ?? simLevel(dungeon!));
  const res: SimResult = { id, name: d.name, level, runs: o.runs, done: 0, gaveUp: 0, kicked: 0, unfinished: 0, wipes: 0, minutes: 0, stops: [] };
  const stops = new Map<number, StopStat & { ms: number }>();
  const cutoff = (raid ? CUTOFF_MIN.raid : CUTOFF_MIN.dungeon) * 60_000;
  for (let k = 0; k < o.runs; k++) {
    const seed = (o.seed ?? 1) + k;
    const { g, r } = raid ? raidRun(c, raid, seed, o.mastery) : dungeonGame(c, dungeon!, level, seed, o.gear ?? 'green');
    // The route alone: no incident (an AFK, a Leeroy, a patrol) on top of it.
    r.incidents = [];
    for (const n of r.map.route) {
      if (n.t !== 'pack' && n.t !== 'boss') continue;
      const i = r.map.route.indexOf(n);
      if (stops.has(i)) continue;
      const def = n.def as PackDef & { name?: string; adds?: Array<{ n: number }> };
      const size = n.t === 'pack' ? packCount(n) : 1 + (def.adds ?? []).reduce((s, m) => s + m.n, 0);
      const name = n.t === 'pack' ? `${def.name} × ${size}` : (content.creatures[(n.def as { id: string }).id]?.name ?? '?') + (size > 1 ? ` + ${size - 1}` : '');
      stops.set(i, { i, t: n.t, name, size, f: n.f, x: n.x, y: n.y, fights: 0, wipes: 0, gaveUp: 0, fightS: 0, ms: 0 });
    }
    // (A fight is the run's `fight` mode: the run keeps its last fight for the view after it ends.)
    let fighting = false;
    let at = -1;
    let wipes = r.wipes;
    let ms = 0;
    for (; ms < cutoff && g.run === r && r.summary === null; ms += CONFIG.tickMs) {
      g.step();
      const now = r.mode === 'fight' && !!r.fight;
      if (now && !fighting) {
        at = r.map.route.indexOf(r.fight!.node);
        const s = stops.get(at);
        if (s) s.fights++;
      }
      fighting = now;
      if (fighting) {
        const s = stops.get(at);
        if (s) s.ms += CONFIG.tickMs;
      }
      if (r.wipes !== wipes) {
        const s = stops.get(at);
        if (s) s.wipes += r.wipes - wipes;
        wipes = r.wipes;
      }
    }
    res.wipes += r.wipes;
    res.minutes += ms / 60_000;
    // A raid stopped for the week (CONFIG.raid.tries wipes on a boss) ends as « done » too: only its last chest clears it.
    const stopped = r.raid?.ended === 'tries';
    if (r.summary === 'done' && !stopped) res.done++;
    else if (r.summary === 'kick') res.kicked++;
    else if (r.summary === 'gaveUp' || stopped) {
      res.gaveUp++;
      const s = stops.get(at);
      if (s) s.gaveUp++;
    } else res.unfinished++;
  }
  res.wipes /= o.runs;
  res.minutes /= o.runs;
  res.stops = [...stops.values()]
    .sort((a, b) => a.i - b.i)
    .map(({ ms, ...s }) => ({ ...s, fightS: s.fights ? Math.round(ms / s.fights / 100) / 10 : 0 }));
  return res;
}
