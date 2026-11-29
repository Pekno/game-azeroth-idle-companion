/*
 * Balance report: runs the pure simulation headless over many seeds and prints
 * the rates the design docs quote (docs/design/balance.md) (XP per minute in zone, dungeon pace, wipes, gold),
 * then each zone of the world at its own level (minutes per level, XP, gold, drops, who you meet),
 * the time to climb from level 1 to 60 that those give, on the genre's XP curve, by bracket of ten
 * levels against the pace the game aims at (TARGET), and a new hero's whole climb, simulated.
 *
 * The work is cut into units (a seed of a measure: tools/balance/measures.ts) played on worker threads, and the
 * blocks (tools/balance/blocks.ts) put them back together in order: the text is the same whatever --jobs.
 *
 *   npm run balance                 (defaults: 12 seeds, 10 zone minutes, 60 dungeon minutes)
 *   npm run balance -- --seeds 40 --zone 20 --dungeon 120
 *   npm run balance -- --only zone:40,zone:44
 *   npm run balance -- --level 30   (each zone with a level-30 hero, held to its band)
 *   npm run balance -- --climb 0    (no simulated climb; its default is 8 seeds, one per race)
 *   npm run balance -- --gear 29,45 (the « by gear » block's hero levels; --gear 0 leaves it out)
 *   npm run balance -- --dungeonLevel 60   (the second dungeon block: a hero of that level in a full green doll of it; 0: none)
 *   npm run balance -- --classLevel 29     (the classes compared at that level in a full green doll; 0: none)
 *   npm run balance -- --guildHours 3      (the guild's economy at the dungeon level over that many hours; 0: none)
 *   npm run balance -- --set 1             (the Dungeon Set at 60, with and without the wishlist; on by default, 0: none)
 *   npm run balance -- --rep 3             (the zone reputation at 60 over that many hours, and the goods' and mounts' prices; 3 by default, 0: none)
 *   npm run balance -- --raid 1            (the weekly raid at 60: a full guild and a half one, --raidWeeks weeks of --raidWeekH h; on by default, 0: none)
 *   npm run balance -- --bosses 1          (every dungeon and raid boss fought once a seed, --bossSeeds of them: casts a minute, area spells avoided, length, wins; on by default, 0: none)
 *   npm run balance -- --tagMin 30         (the traits block's new-tag rows: minutes of dungeons whose strangers all carry the tag)
 *   npm run balance -- --rares 1           (the rares and their collection at 60, over --raresHours h; on by default, 0: none)
 *   npm run balance -- --meals 15,45       (the meals by food tier at those levels: each tier the level allows carried in turn, --mealsMin 30 min a seed; 0: none)
 *   npm run balance -- --offline 1         (the offline catch-up: its throughput, an 8 h catch-up against 8 h of live play, the guild meanwhile; on by default, 0: none)
 *   npm run balance -- --offSpec 1         (a Priest queued as a healer in Sacré against in Ombre, and in Ombre as DPS: wipes and kicks a run; on by default, 0: none)
 *   npm run balance -- --pvp 1            (world PvP on the road: the even fights of each class, the ganker, and the simulated climb's PvP; --pvpSeeds 8; on by default, 0: none)
 *
 * How it runs, and what it leaves:
 *   npm run balance -- --jobs 1            (every unit in this process, one after the other; the default is the cores less one, on worker threads)
 *   npm run balance -- --blocks zone,gear  (only these blocks; --list names them)
 *   npm run balance -- --json out.json     (also writes the run as a snapshot: each block's text, metrics and series, the args,
 *                                           CONFIG, the commit; with it, progress lines `::units N`, `::unit <measure> <key> <ms>`
 *                                           and `::block <id> <ms>` go to stderr)
 *   npm run balance -- --label "my patch"  (a name for the snapshot)
 *   npm run balance -- --list              (prints the blocks and the options as JSON, and stops)
 *   npm run balance -- --no-lock           (run without waiting for the machine's gate lock: tools/workflow/lock.ts)
 *   npm run balance -- --blocks raid --shard 1/3 --raws a.bin    (a run cut across machines: this one plays every third unit and
 *                                           writes their raws; no block is printed)
 *   npm run balance -- --fromRaws a.bin,b.bin,c.bin --json out.json   (plays nothing: renders the shards' blocks as one run)
 */
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BLOCKS } from './balance/blocks.ts';
import { OPTIONS } from './balance/options.ts';
import { buildSnapshot, parseShard, readRaws, runBlocks, writeRaws } from './balance/run.ts';
import { takeGateLock } from './workflow/lock.ts';

const defaultJobs = Math.max(1, availableParallelism() - 1);

const parsed = parseArgs({
  options: {
    ...Object.fromEntries(OPTIONS.map((o) => [o.name, { type: 'string' as const, ...(o.default !== undefined ? { default: o.default } : {}) }])),
    list: { type: 'boolean' },
    'no-lock': { type: 'boolean' },
  },
});
const values = parsed.values as Record<string, string | boolean | undefined>;
const arg = (k: string): string | undefined => values[k] as string | undefined;

if (values.list) {
  const options = OPTIONS.map((o) => ({ name: o.name, default: o.name === 'jobs' ? String(defaultJobs) : (o.default ?? null), help: o.help, group: o.group }));
  console.log(JSON.stringify({ blocks: BLOCKS.map((b) => ({ id: b.id, title: b.title, flags: b.flags })), options }));
  process.exit(0);
}

const jobs = Math.max(1, Math.floor(arg('jobs') ? Number(arg('jobs')) : defaultJobs));
const stop = (msg: string): never => {
  console.error(`balance: ${msg}`);
  process.exit(1);
};
const shard = arg('shard') ? parseShard(arg('shard')) : null;
if (arg('shard') && !shard) stop(`--shard is i/n, from 1/n to n/n (${arg('shard')})`);
if (shard && !arg('raws')) stop('--shard needs --raws <file> for what it played');
if (shard && arg('fromRaws')) stop('--shard plays units, --fromRaws renders them: one or the other');
let given: ReturnType<typeof readRaws> | null = null;
try {
  given = arg('fromRaws') ? readRaws(arg('fromRaws')!.split(',').map((x) => x.trim()).filter(Boolean)) : null;
} catch (e) {
  stop((e as Error).message);
}
// The shards' blocks are the run's: the files say what they hold.
const chosen = given ? given.blocks : arg('blocks') ? arg('blocks')!.split(',').map((x) => x.trim()).filter(Boolean) : null;
const unknown = chosen?.filter((id) => !BLOCKS.some((b) => b.id === id));
if (unknown?.length) {
  console.error(`balance: unknown block ${unknown.join(', ')} (${BLOCKS.map((b) => b.id).join(', ')})`);
  process.exit(1);
}
const blocks = BLOCKS.filter((b) => !chosen || chosen.includes(b.id));
const reportArgs = given ? given.args : Object.fromEntries(OPTIONS.filter((o) => o.group === 'report').map((o) => [o.name, arg(o.name)]));
const json = arg('json');
const err = (line: string) => process.stderr.write(`${line}\n`);

// One heavy job at a time on the machine: a run waits for the gate lock (integrate's own run inherits its holder's).
takeGateLock(`balance${chosen ? ` --blocks ${chosen.join(',')}` : ' (every block)'}`, { skip: values['no-lock'] === true || given !== null });

const start = new Date();
console.log(`\nAzeroth Idle Companion — balance report (${Number(reportArgs.seeds ?? arg('seeds'))} seeds${shard ? `, shard ${shard.index}/${shard.of}: no block is printed` : ''})\n`);
try {
  const result = await runBlocks(blocks, {
    args: reportArgs,
    jobs,
    ...(shard ? { shard } : {}),
    ...(given ? { given } : {}),
    onLine: (text) => console.log(text),
    progress: json
      ? {
          units: (total) => err(`::units ${total}`),
          unit: (measure, key, ms) => err(`::unit ${measure} ${key} ${Math.round(ms)}`),
          block: (id, ms) => err(`::block ${id} ${Math.round(ms)}`),
        }
      : undefined,
  });
  console.log(`\n(${(result.wallMs / 1000).toFixed(1)} s of compute)\n`);
  if (shard) {
    const args = Object.fromEntries(Object.entries(reportArgs).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
    writeRaws(arg('raws')!, { schema: 1, shard: `${shard.index}/${shard.of}`, blocks: blocks.map((b) => b.id), args, raws: result.raws ?? new Map(), unitMs: result.unitMs });
    console.log(`${result.raws?.size ?? 0} units' raws written to ${arg('raws')}.`);
  } else if (json) {
    const args = Object.fromEntries(OPTIONS.filter((o) => o.group === 'report').map((o) => [o.name, String(reportArgs[o.name] ?? '')]));
    if (chosen) args.blocks = chosen.join(',');
    writeFileSync(json, JSON.stringify(buildSnapshot('balance', start, args, jobs, arg('label'), result)));
  }
} catch (e) {
  console.error(`balance: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  process.exit(1);
}
