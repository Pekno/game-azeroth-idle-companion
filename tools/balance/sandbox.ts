/*
 * The sandbox: one custom simulation of the balance kit, a hero you describe (class, race, level, gear, role) in a zone or
 * in random dungeons, over a few seeds on the same worker pool as the report (run.ts), saved as a snapshot (kind
 * `sandbox`, one block `sandbox`) the dashboard lists and compares.
 *
 *   node tools/balance/sandbox.ts --index                       (what the form needs, as JSON: classes with their roles and races, races, zones, dungeons)
 *   node tools/balance/sandbox.ts --mode zone --cls Mage --level 30 --gear blue --json out.json
 *   node tools/balance/sandbox.ts --mode dungeon --cls Prêtre --role heal --level 18 --rolls aggressive --minutes 30
 *
 * Options: --mode zone|dungeon (zone), --cls (the base's default), --race (the base's default when it plays the class,
 * else the first that does), --level (20), --zone <id>|auto (auto: the zone that suits such a hero; a dungeon run waits
 * there between runs of the random queue), --gear none|white|green|blue|purple (green; none: the starter kit), --role
 * tank|heal|dps (a zone run: the class's solo style; a dungeon run: the seat the hero queues in, dps), --steps and --restock (an outing's
 * length and the supplies restocked each night, zone), --invites none|friends|all (none, zone), --rolls fair|aggressive
 * (fair, dungeon), --minutes (10), --seeds (6), --jobs (the cores less one, at most one a seed), --json <file>, --label.
 */
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadContent } from '../lib/content.ts';
import { canPlay, classRoles, playableClasses, racesFor } from '../../src/sim/hero.ts';
import type { BlockDef } from './blocks.ts';
import { avg, itemsAll, itemsText, n, pct, perHour, range, repText, sinksText, type DungeonResult, type SandboxResult, type ZoneResult } from './lib.ts';
import { aggregate } from './measures.ts';
import { buildSnapshot, runBlocks } from './run.ts';
import { money } from '../../src/sim/text.ts';

const OPTIONS = ['mode', 'cls', 'race', 'level', 'zone', 'gear', 'role', 'steps', 'restock', 'invites', 'rolls', 'minutes', 'seeds', 'jobs', 'json', 'label'] as const;

const parsed = parseArgs({
  options: { index: { type: 'boolean' }, ...Object.fromEntries(OPTIONS.map((o) => [o, { type: 'string' as const }])) },
});
const v = parsed.values as Record<string, string | boolean | undefined>;
const arg = (k: string): string | undefined => (typeof v[k] === 'string' && v[k] !== '' ? (v[k] as string) : undefined);
const fail = (msg: string): never => {
  console.error(`sandbox: ${msg}`);
  process.exit(1);
};

const content = loadContent();

if (v.index) {
  console.log(
    JSON.stringify({
      classes: playableClasses(content).map((id) => ({ id, roles: classRoles(content, id), races: racesFor(content, id).map((r) => r.id) })),
      races: content.races.map((r) => ({ id: r.id, name: r.name, faction: r.faction })),
      zones: content.zones.map((z) => ({ id: z.id, name: z.name, minLevel: z.minLevel, maxLevel: z.maxLevel })),
      dungeons: content.dungeons.map((d) => ({ id: d.id, name: d.name, minLevel: d.minLevel, maxLevel: d.maxLevel, ...(d.zone ? { zone: d.zone } : {}) })),
      raids: content.raids.map((r) => ({ id: r.id, name: r.name, size: r.size, minLevel: r.minLevel, maxLevel: r.maxLevel })),
      defaults: { cls: content.hero.defaultClass, race: content.hero.defaultRace },
    }),
  );
  process.exit(0);
}

const mode = arg('mode') ?? 'zone';
if (mode !== 'zone' && mode !== 'dungeon') fail(`--mode is zone or dungeon, not ${mode}`);
const cls = arg('cls') ?? content.hero.defaultClass;
// Without a race: the default one when it can play the class, else the first that can (the report's raceFor).
const race = arg('race') ?? (canPlay(content, content.hero.defaultRace, cls) ? content.hero.defaultRace : (racesFor(content, cls)[0]?.id ?? content.hero.defaultRace));
if (!playableClasses(content).includes(cls)) fail(`unknown class ${cls}`);
if (!content.races.some((r) => r.id === race)) fail(`unknown race ${race}`);
if (!canPlay(content, race, cls)) fail(`${race} can't play ${cls}`);
const gear = arg('gear') ?? 'green';
if (!['none', 'white', 'green', 'blue', 'purple'].includes(gear)) fail(`--gear is none, white, green, blue or purple, not ${gear}`);
const role = arg('role');
if (role && !['tank', 'heal', 'dps'].includes(role)) fail(`--role is tank, heal or dps, not ${role}`);
const rolls = arg('rolls') ?? 'fair';
if (rolls !== 'fair' && rolls !== 'aggressive') fail(`--rolls is fair or aggressive, not ${rolls}`);
const zone = arg('zone') ?? 'auto';
if (zone !== 'auto' && !content.zones.some((z) => z.id === zone)) fail(`unknown zone ${zone}`);
const level = Number(arg('level') ?? 20);
const minutes = Number(arg('minutes') ?? 10);
const seeds = Number(arg('seeds') ?? 6);
if (!(level >= 1) || !(minutes > 0) || !(seeds >= 1)) fail('--level, --minutes and --seeds must be positive numbers');
const jobs = Math.max(1, Math.min(seeds, Math.floor(arg('jobs') ? Number(arg('jobs')) : availableParallelism() - 1)));

/** A row or category of the sandbox's result that is none of the game's things. */
const otherRef = (id: string, label: string) => ({ kind: 'other' as const, id, label });

/** The sandbox's options as the args the measure reads (`sb.*`), and as the snapshot keeps them. */
const given: Record<string, string> = {
  mode, cls, race, level: String(level), zone, gear, minutes: String(minutes), seeds: String(seeds),
  ...(role ? { role } : {}),
  ...(arg('steps') ? { steps: arg('steps')! } : {}),
  ...(arg('restock') ? { restock: arg('restock')! } : {}),
  invites: arg('invites') ?? 'none',
  rolls,
};
const args = { ...Object.fromEntries(Object.entries(given).map(([k, x]) => [`sb.${k}`, x])), seeds: String(seeds) };

const sandbox: BlockDef = {
  id: 'sandbox',
  title: 'Sandbox',
  flags: ['mode', 'cls', 'race', 'level', 'zone', 'gear', 'role', 'steps', 'restock', 'invites', 'rolls', 'minutes', 'seeds'],
  needs: () => ['sandbox'],
  render(c, raws, out) {
    const r = aggregate<SandboxResult>(c, 'sandbox', raws);
    const h = r.hero;
    const who = `${h.cls} (${h.race}) at level ${h.level}${h.role ? ` as ${h.role}` : ''}, ${h.gear === 'none' ? 'the starter kit' : `a full doll of ${h.gear}s`}`;
    if (r.zone) {
      const z = r.zone as ZoneResult;
      const mins = Number(given.minutes);
      out.line(`Sandbox, zone: ${who}, in ${h.z.name} (${h.z.minLevel}-${h.z.maxLevel}), ${mins} min, ${seeds} seeds, ${given.invites === 'none' ? 'solo' : `invitations: ${given.invites}`}${given.steps ? `, ${given.steps}-step outings` : ''}`);
      out.line(`  XP per minute      ${range(z.rates, pct)} of a level · ${n(avg(z.points))} XP`);
      out.line(`  average group size ${range(z.sizes, n)}`);
      out.line(`  supplies + repairs ${sinksText(z)} of ${perHour(z.goldH)} earned · per 10 min: ${z.deaths.toFixed(1)} deaths, ${z.failed.toFixed(1)} quests given up, ${z.out.toFixed(1)} outings cut short, ${z.left.toFixed(1)} loot left by a full bag, ${money(Math.round(z.repairs10))} of repairs`);
      out.line(`  an ordinary fight pays ${money(Math.round(z.fightGold))} · a meal takes ${z.mealS.toFixed(1)} s, ${z.meals10.toFixed(1)} per 10 min`);
      out.group('Pace', () => {
        out.metric('sandbox.levelPerMin', 'Level per minute', z.rates, { unit: 'level/min', col: 'level/min', headline: true });
        out.metric('sandbox.xpMin', 'XP per minute', z.points, { unit: 'XP/min', col: 'XP/min', headline: true });
        out.metric('sandbox.groupSize', 'Average group size', z.sizes, { col: 'group size' });
      });
      out.group('Gold', () => {
        out.metric('sandbox.goldH', 'Gold earned per hour', z.gross.map((g) => g / (mins / 60)), { unit: 'copper/h', col: 'gold earned/h', headline: true });
        out.metric('sandbox.sinks', 'Supplies + repairs, share of the gold earned', z.sinks, { unit: 'share', col: 'sinks share', headline: true });
        out.metric('sandbox.repairs10', 'Copper of repairs per 10 min', z.repairs10, { unit: 'copper/10 min', col: 'repairs /10 min' });
        out.metric('sandbox.fightGold', 'What an ordinary fight pays', z.fightGold, { unit: 'copper', col: 'an ordinary fight' });
      });
      out.group('Road', () => {
        out.metric('sandbox.deaths10', 'Deaths per 10 min', z.deaths, { unit: '/10 min', col: 'deaths /10 min' });
        out.metric('sandbox.failed10', 'Quests given up per 10 min', z.failed, { unit: '/10 min', col: 'quests given up /10 min' });
        out.metric('sandbox.out10', 'Outings cut short per 10 min', z.out, { unit: '/10 min', col: 'outings cut short /10 min' });
      });
    } else {
      const d = r.dj as DungeonResult;
      out.line(`Sandbox, dungeon: ${who}, queued as ${h.role ?? 'dps'}, ${rolls} rolls, ${Number(given.minutes)} min, ${seeds} seeds`);
      out.line(`  runs completed     ${range(d.runs, n)} an hour`);
      out.line(`  wipes per run      ${range(d.wipes, (x) => x.toFixed(2))}`);
      out.line(`  levels per hour    ${range(d.xp, (x) => x.toFixed(2))} · ${n(avg(d.points) / 60)} XP/min`);
      out.line(`  gold per hour      ${perHour(avg(d.gold))}, repairs counted as spent · repairs per run ${money(Math.round(d.repairs))}`);
      out.line(`  items won per hour ${itemsText(d.won)}`);
      out.line(`  kicked from group  ${range(d.kicks, n)} · votes against the hero ${range(d.votes, n)}`);
      out.line(`  incidents per run  ${d.incidents.toFixed(2)} · prime on ${pct(d.prime)} of runs · patience at the end ${d.patience.toFixed(1)}`);
      out.line(`  reputation         ${repText(d)}`);
      out.group('Pace', () => {
        out.metric('sandbox.runsH', 'Runs completed per hour', d.runs, { unit: 'runs/h', col: 'runs/h', headline: true });
        out.metric('sandbox.wipesPerRun', 'Wipes per run', d.wipes, { unit: 'wipes/run', col: 'wipes/run', headline: true });
        out.metric('sandbox.xpMin', 'XP per minute', d.points.map((x) => x / 60), { unit: 'XP/min', col: 'XP/min', headline: true });
        out.metric('sandbox.levelsH', 'Levels per hour', d.xp, { unit: 'level/h', col: 'levels/h' });
      });
      out.group('Gold', () => {
        out.metric('sandbox.goldH', 'Gold per hour, repairs counted as spent', d.gold, { unit: 'copper/h', col: 'gold/h', headline: true });
        out.metric('sandbox.repairsPerRun', 'Repairs per run', d.repairs, { unit: 'copper', col: 'repairs/run' });
      });
      out.group('Loot', () => {
        for (const q of ['white', 'green', 'blue', 'purple'] as const) out.row({ kind: 'quality', id: q }, () => out.metric(`sandbox.items.${q}`, `Items won per hour: ${q}`, d.won[q], { unit: 'items/h', col: 'items/h' }));
        out.row(otherRef('all', 'All but gray'), () => out.metric('sandbox.itemsH', 'Items won per hour (not gray)', itemsAll(d.won), { unit: 'items/h', col: 'items/h', headline: true }));
      });
      out.group('The group', () => {
        out.metric('sandbox.kicks', 'Kicked from the group', d.kicks, { col: 'kicked' });
        out.metric('sandbox.votes', 'Votes against the hero', d.votes, { col: 'votes against' });
        out.metric('sandbox.incidents', 'Incidents per run', d.incidents, { col: 'incidents/run' });
        out.metric('sandbox.prime', "Runs with the group's bonus", d.prime, { unit: 'share', col: 'bonus runs' });
        out.metric('sandbox.repEnd', 'Reputation at the end', d.repEnd, { col: 'reputation' });
      });
    }
  },
};

const start = new Date();
const err = (line: string) => process.stderr.write(`${line}\n`);
const json = arg('json');
try {
  const result = await runBlocks([sandbox], {
    args,
    jobs,
    onLine: (text) => console.log(text),
    progress: json
      ? {
          units: (total) => err(`::units ${total}`),
          unit: (measure, key, ms) => err(`::unit ${measure} ${key} ${Math.round(ms)}`),
          block: (id, ms) => err(`::block ${id} ${Math.round(ms)}`),
        }
      : undefined,
    hintsFile: null,
  });
  console.log(`\n(${(result.wallMs / 1000).toFixed(1)} s of compute)\n`);
  if (json) writeFileSync(json, JSON.stringify(buildSnapshot('sandbox', start, given, jobs, arg('label'), result)));
} catch (e) {
  console.error(`sandbox: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  process.exit(1);
}
