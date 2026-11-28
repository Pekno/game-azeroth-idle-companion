import { parseArgs } from 'node:util';
import { loadContent } from '../lib/content.ts';
import { simulateInstance, type SimResult } from './simulate.ts';

/*
 * `npm run dungeon-sim -- <id,id…|dungeons|raids|all> [--runs 5] [--level n] [--gear green|blue] [--all-stops]`: plays each instance's route headless
 * (simulate.ts) and prints how its runs end and the stops where its groups wipe or give up (every stop with --all-stops).
 */

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { runs: { type: 'string' }, level: { type: 'string' }, gear: { type: 'string' }, 'all-stops': { type: 'boolean', default: false } },
});
const content = loadContent();
const which = positionals[0] ?? 'dungeons';
const ids =
  which === 'all' ? [...content.dungeons, ...content.raids].map((d) => d.id)
  : which === 'dungeons' ? content.dungeons.map((d) => d.id)
  : which === 'raids' ? content.raids.map((d) => d.id)
  : which.split(',');

const line = (r: SimResult): string =>
  `${r.name} (${r.id}, level ${r.level}, ${r.runs} runs): ${r.done} cleared, ${r.gaveUp} given up, ${r.kicked} kicked, ${r.unfinished} unfinished; ` +
  `${r.wipes.toFixed(1)} wipes and ${r.minutes.toFixed(0)} min a run`;

for (const id of ids) {
  const raid = id.startsWith('raid:');
  const t0 = Date.now();
  const r = simulateInstance(content, id, { runs: Number(values.runs ?? (raid ? 1 : 5)), level: values.level ? Number(values.level) : undefined, gear: values.gear === 'blue' ? 'blue' : 'green' });
  console.log(`${line(r)} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const s of r.stops) {
    if (!values['all-stops'] && !s.wipes && !s.gaveUp) continue;
    console.log(`  #${s.i} ${s.t} ${s.name}: ${s.fights} fights, ${s.wipes} wipes, ${s.gaveUp} given up, ${s.fightS} s a fight`);
  }
}
