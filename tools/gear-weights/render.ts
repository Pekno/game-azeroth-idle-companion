import type { Cell } from './measure.ts';
import type { Job } from './index.ts';

/** Stamina's floor for a damage dealer or a healer (see item-value.ts): the survival the fights' meters cannot see. */
const STA_FLOOR = 0.1;

/** A weight as the table prints it: two decimals, three under 0.1 (so a small one stays a number), nothing below 0.005. */
const num = (v: number): string => (v < 0.005 ? '0' : v < 0.1 ? String(Math.round(v * 1000) / 1000) : String(Math.round(v * 100) / 100));

/** src/sim/config/weights.ts from the measured cells (jobs in order: class, role, level). */
export function renderTable(rows: Array<{ job: Job; cell: Cell }>, o: { seeds: number; levels: number[]; seconds: number; jobs: number }): string {
  const specs = new Map<string, Array<{ job: Job; cell: Cell }>>();
  for (const r of rows) {
    const k = `${r.job.cls}:${r.job.role}`;
    if (!specs.has(k)) specs.set(k, []);
    specs.get(k)!.push(r);
  }
  const lines: string[] = [];
  lines.push(`/**
 * What one more of a stat is worth to each class in each role, by level bracket (src/sim/item-value.ts reads it; the game never measures).
 * MADE BY \`npm run gear:weights\` (tools/gear-weights, docs/commands/gear-weights.md); do not edit by hand, run it again when the combat engine,
 * a class's kit or the world's items change a lot.
 *
 * How: the way Classic's players make a Pawn scale, by simulation. For a class in a role at a level, in a representative gear doll (the world's own
 * blues and under, chosen by the old item level x spec rule), the game's engine fights a fixed target: the training dummy at the level (a
 * level-63 raid boss's hit, glancing and crit suppression at 60) for damage dealers (damage a second, 120 s, so a caster's mana runs low),
 * an ally held at 55 % life for healers (effective healing a second, 150 s: Intellect, Spirit and mp5 count as the casts they pay for) and a boss-level
 * foe that swings for 4 % of the tank's life for tanks (the square root of threat a second times the seconds its life lasts). It fights again with 1x and
 * 2x a small step of ONE stat added and the gain of the measure per point (its log, so every class's gain is a share) over the same for the spec's
 * main stat (the highest in base.json \`specs\`; when the measure hardly sees it, the strongest of the stats a piece is mostly made of: each cell's \`main\`) is the weight: the main stat is 1. Hit and spell hit are fitted as a line that stops at a cap
 * (a + b x up to c, flat after) over 0 to 14 %, so \`hit\` / \`spellHit\` hold the cap, the percent of GEAR hit past which nothing is gained, and their
 * weight is the slope below it. A weight under 0.005 is 0 (and a negative one, noise, is 0). \`sp<school>\` is the weight of spell power of that school
 * alone (the generic \`sp\` is every school's), measured for the schools the class casts.
 * Run: ${o.seeds} seeds a fight, levels ${o.levels.join(', ')}, ${rows.length} cells in ${o.seconds} s on ${o.jobs} workers.
 */
export const weights = {
  brackets: [${o.levels.join(', ')}],
  /** The one weight that is not measured: Stamina's floor (of the main stat's 1) for the roles whose meter does not die (damage dealers, healers); see src/sim/item-value.ts. */
  staFloor: ${STA_FLOOR},`);
  lines.push('  specs: {');
  for (const [key, list] of specs) {
    lines.push(`    '${key}': {`);
    for (const { job, cell } of list) {
      const w = Object.entries(cell.w).filter(([, v]) => v >= 0.005).sort((a, b) => (b[1] === a[1] ? 0 : b[1] - a[1])).map(([k, v]) => `${k}: ${num(v)}`).join(', ');
      lines.push(`      ${job.level}: { main: '${cell.main}', hit: ${cell.cap.hit}, spellHit: ${cell.cap.spellHit}, w: { ${w} } },`);
    }
    lines.push('    },');
  }
  lines.push('  },\n} as const;\n');
  return lines.join('\n');
}
