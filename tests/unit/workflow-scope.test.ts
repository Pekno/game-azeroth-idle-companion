import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BLOCKS } from '../../tools/balance/blocks.ts';
import type { Metric, Snapshot } from '../../tools/balance/report.ts';
import { compareToRefs, loadRefs, readSnapshot, refWith, type RefFile } from '../../tools/workflow/compare.ts';
import { ownCodeChanged } from '../../tools/workflow/lib.ts';
import { DEFAULT_SIM_BLOCKS, globToRegExp, HEAVY_BLOCKS, planFor, planLines, SCOPE, scopeOf } from '../../tools/workflow/scope.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const E2E = join(ROOT, 'tests', 'e2e');
const BLOCK_IDS = BLOCKS.map((b) => b.id);

/** Specs the table may name before they exist in every branch (a split under way). Empty otherwise: a wrong name fails here. */
const EXPECTED_SOON: string[] = ['quartermaster']; // #243 step 7 writes the spec

const specsOnDisk = readdirSync(E2E).filter((f) => f.endsWith('.spec.ts')).map((f) => f.replace(/\.spec\.ts$/, ''));
const namedSpecs = new Set(SCOPE.flatMap((r) => (Array.isArray(r.e2e) ? (r.e2e as string[]) : [])));

/** The tracked files, for the « every pattern still matches something » check. */
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split(/\r?\n/).filter(Boolean);

describe('workflow scope: the table', () => {
  it('names real balance blocks only, and the heavy list is real too', () => {
    const named = new Set([...SCOPE.flatMap((r) => r.blocks ?? []), ...DEFAULT_SIM_BLOCKS]);
    expect([...named].filter((b) => !BLOCK_IDS.includes(b))).toEqual([]);
    expect(HEAVY_BLOCKS.filter((b) => !BLOCK_IDS.includes(b))).toEqual([]);
    expect(DEFAULT_SIM_BLOCKS.filter((b) => HEAVY_BLOCKS.includes(b))).toEqual([]);
  });

  it('names specs that exist, or that are expected soon', () => {
    const unknown = [...namedSpecs].filter((s) => !specsOnDisk.includes(s) && !EXPECTED_SOON.includes(s));
    expect(unknown).toEqual([]);
  });

  it('reaches every spec on disk from at least one rule', () => {
    const unreachable = specsOnDisk.filter((s) => !namedSpecs.has(s));
    expect(unreachable).toEqual([]);
  });

  it('keeps EXPECTED_SOON honest: no name of it that is already on disk and no name nobody uses', () => {
    expect(EXPECTED_SOON.filter((s) => specsOnDisk.includes(s))).toEqual([]);
    expect(EXPECTED_SOON.filter((s) => !namedSpecs.has(s))).toEqual([]);
  });

  it('has no pattern left matching nothing (a renamed file leaves its rule behind)', () => {
    const dead = SCOPE.flatMap((r) => r.paths.filter((p) => !tracked.some((f) => globToRegExp(p).test(f))));
    // The fragments folder is empty between two releases (release --finish deletes it).
    expect(dead.filter((p) => p !== 'release/next/**')).toEqual([]);
  });

  it('gives every rule a reason', () => {
    expect(SCOPE.filter((r) => r.why.trim() === '')).toEqual([]);
  });

  it('maps every source file to a rule, or lists the ones that fall back', () => {
    const fallback = tracked.filter((f) => /^src\/(ui|render|styles|sim|save|fx)\//.test(f) && !/\/pixelfx\//.test(f) && scopeOf([f]).reasons.some((r) => r.includes('(unmapped)')));
    // Not a failure to add a file: this keeps the list visible. It is empty today; a new file may well be listed here.
    expect(fallback).toEqual([]);
  });
});

describe('workflow scope: globs', () => {
  it('matches exact paths, prefixes and wildcards', () => {
    const m = (p: string, f: string) => globToRegExp(p).test(f);
    expect(m('docs/**', 'docs/a/b.md')).toBe(true);
    expect(m('**/*.md', 'README.md')).toBe(true);
    expect(m('**/*.md', 'a/b/c.md')).toBe(true);
    expect(m('src/ui/town.ts', 'src/ui/town.ts')).toBe(true);
    expect(m('src/ui/town.ts', 'src/ui/town.tsx')).toBe(false);
    expect(m('src/styles/main/town*.css', 'src/styles/main/town-merchant.css')).toBe(true);
    expect(m('src/styles/main/town*.css', 'src/styles/main/a/town.css')).toBe(false);
    expect(m('src/sim/combat/', 'src/sim/combat/ai.ts')).toBe(true);
  });
});

describe('workflow scope: examples', () => {
  it('replays nothing for docs, notes, fragments and refs', () => {
    expect(scopeOf(['docs/commands/workflow.md', 'CLAUDE.md', 'release/next/x/changelog.md', 'balance/refs/122-aef4645-stacking.json'])).toMatchObject({ e2e: [], blocks: [], heavySkipped: [] });
    expect(scopeOf(['tools/workflow/integrate.ts', 'tests/unit/save.test.ts'])).toMatchObject({ e2e: [], blocks: [], heavySkipped: [] });
  });

  it('replays nothing for the design pages and the fragments’ notes', () => {
    expect(scopeOf(['docs/design.md', 'docs/design/decisions/loot.md', 'docs/design/balance.md', 'release/next/flow/notes.md'])).toMatchObject({ e2e: [], blocks: [], heavySkipped: [] });
  });

  it('runs only the guarding unit tests when every changed path is docs, notes, fragments or refs', () => {
    const s = scopeOf(['docs/design/vision.md', 'release/next/x/changelog.md', 'balance/refs/a.json']);
    expect(s.unit).toEqual(['tests/unit/release-fragments.test.ts', 'tests/unit/changelog.test.ts', 'tests/unit/workflow.test.ts', 'tests/unit/workflow-scope.test.ts']);
    expect(scopeOf(['docs/a.md', 'src/sim/zone.ts']).unit).toBe('all');
    expect(scopeOf(['docs/a.md', 'tools/workflow/lib.ts']).unit).toBe('all');
    expect(scopeOf(['src/ui/changelog.ts']).unit).toBe('all');
    expect(scopeOf([]).unit).toBe('all');
  });

  it('plans all the unit tests with --full, and names the choice', () => {
    const all = () => true;
    expect(planFor(['docs/a.md'], {}, all).unit).toHaveLength(4);
    expect(planFor(['docs/a.md'], { full: true }, all).unit).toBe('all');
    expect(planLines(planFor(['docs/a.md'], {}, all), 1).join(String.fromCharCode(10))).toContain('unit tests: 4 files (docs-only change)');
    expect(planLines(planFor(['src/sim/a.ts'], {}, all), 1).join(String.fromCharCode(10))).toContain('unit tests: all');
  });

  it('replays the guild steps and the other guilds for the guild window', () => {
    const s = scopeOf(['src/ui/guild.ts', 'src/styles/main/guild/guild.css']);
    expect(s.e2e).toEqual(['rival-guilds', 'story-guild']);
    expect(s.blocks).toEqual([]);
  });

  it('names the zone parts as zone play (src/sim/zone/**)', () => {
    const s = scopeOf(['src/sim/zone/quests.ts']);
    expect(s.blocks).toEqual(expect.arrayContaining(['climb', 'zone', 'zone-grouped', 'outing-length', 'zones']));
    expect(s.e2e).toEqual(expect.arrayContaining(['story-zone', 'story-town', 'quest-group']));
  });

  it('replays rolls and dungeons for the loot sim', () => {
    const s = scopeOf(['src/sim/config/loot.ts']);
    expect(s.blocks).toEqual(['rolls', 'dungeons', 'climb']);
    expect(s.heavySkipped).toEqual(['set']);
    expect(s.e2e).toContain('story-dungeon');
  });

  it('runs the climb for every sim path that moves XP, gold, loot, fights or zone play (issue #178)', () => {
    expect(HEAVY_BLOCKS).not.toContain('climb');
    const climbs = [
      'src/sim/game.ts', 'src/sim/zone.ts', 'src/sim/player.ts', 'src/content/base.json', 'src/content/world.json', 'src/content/index.ts', 'src/content/talent-rules.ts',
      'src/sim/combat/fight.ts', 'src/sim/config/combat.ts', 'src/sim/loot.ts', 'src/sim/items.ts', 'src/sim/config/repair.ts', 'src/sim/config/supplies.ts',
      'src/sim/run.ts', 'src/sim/queue.ts', 'src/sim/group-kick.ts', 'src/sim/talents.ts', 'src/sim/trainer.ts', 'src/sim/pvp.ts', 'src/sim/rares.ts', 'src/sim/rep.ts',
      'src/sim/mount.ts', 'src/sim/sets.ts', 'src/sim/bags.ts', 'src/sim/pet.ts', 'src/sim/poisons.ts', 'src/sim/mastery.ts',
    ];
    expect(climbs.filter((p) => !scopeOf([p]).blocks.includes('climb'))).toEqual([]);
    // What the climb's hero never plays: the guild, the raid, the absence, the professions, the dummy, what the bar shows.
    const not = ['src/sim/guild.ts', 'src/sim/raid.ts', 'src/sim/offline.ts', 'src/sim/professions.ts', 'src/sim/crafting.ts', 'src/sim/dummy.ts', 'src/sim/bar-cells.ts', 'src/save/migrate.ts', 'src/ui/town.ts', 'tools/balance/lib.ts'];
    expect(not.filter((p) => scopeOf([p]).blocks.includes('climb') || scopeOf([p]).heavySkipped.includes('climb'))).toEqual([]);
  });

  it('replays everything on screen for the shared fixture, the boot and the world', () => {
    expect(scopeOf(['tests/e2e/playthrough/fixture.ts']).e2e).toBe('all');
    expect(scopeOf(['src/main.ts', 'docs/x.md']).e2e).toBe('all');
    expect(scopeOf(['src/content/world.json']).e2e).toBe('all');
  });

  it('replays a changed spec by itself, and a playthrough step as its own story', () => {
    expect(scopeOf(['tests/e2e/raid.spec.ts']).e2e).toEqual(['raid']);
    expect(scopeOf(['tests/e2e/playthrough/steps/15-guild-window.ts']).e2e).toEqual(['story-guild']);
    expect(scopeOf(['tests/e2e/playthrough/steps/01-login-and-creation.ts', 'tests/e2e/playthrough/steps/18-second-hero-and-notes.ts']).e2e).toEqual(['story-creation']);
    expect(scopeOf(['tests/e2e/playthrough/steps/09-hearthstone-forge-and-death.ts']).e2e).toEqual(['story-town']);
    expect(scopeOf(['tests/e2e/trade-window.spec.ts']).e2e).toEqual(['trade-window']);
  });

  it('reports a heavy-only change as skipped and runs no block', () => {
    const s = scopeOf(['src/sim/offline.ts']);
    expect(s.blocks).toEqual([]);
    expect(s.heavySkipped).toEqual(['offline']);
    expect(s.e2e).toEqual(['background-tab', 'offline']);
    expect(scopeOf(['src/sim/pvp.ts']).heavySkipped).toEqual(['pvp']);
    expect(scopeOf(['src/sim/pvp.ts']).blocks).toEqual(['climb']);
  });

  it('falls back to the smoke tests for a file no rule knows', () => {
    const ui = scopeOf(['src/ui/brand-new-window.ts']);
    expect(ui.e2e).toEqual(['story-zone']);
    expect(ui.reasons.join()).toContain('unmapped');
    const sim = scopeOf(['src/sim/brand-new.ts']);
    expect(sim.blocks).toEqual([...DEFAULT_SIM_BLOCKS]);
    expect(sim.e2e).toEqual([]);
  });

  it('runs a light block when the report itself changes', () => {
    expect(scopeOf(['tools/balance/run.ts']).blocks).toEqual(['zone']);
  });
});

describe('workflow scope: the plan', () => {
  const none = () => false;
  const all = () => true;

  it('sets aside the specs that are not on disk, with a warning line', () => {
    const p = planFor(['src/ui/guild.ts'], {}, (s) => s !== 'rival-guilds');
    expect(p.e2e).toEqual(['story-guild']);
    expect(p.missingSpecs).toEqual(['rival-guilds']);
    expect(planLines(p, 1).join('\n')).toContain('rival-guilds.spec.ts does not exist');
    expect(planFor(['src/ui/guild.ts'], {}, none).e2e).toBe('none');
  });

  it('applies the flags over the scope', () => {
    expect(planFor(['docs/a.md'], { full: true }, all)).toMatchObject({ e2e: 'all', blocks: [] });
    expect(planFor(['src/ui/guild.ts'], { e2e: 'none' }, all).e2e).toBe('none');
    expect(planFor(['src/ui/guild.ts'], { e2e: 'raid,wide' }, all).e2e).toEqual(['raid', 'wide']);
    expect(planFor(['docs/a.md'], { blocks: 'climb,zone' }, all)).toMatchObject({ blocks: ['climb', 'zone'], heavySkipped: [] });
    expect(planFor(['src/sim/config/loot.ts'], { blocks: 'none' }, all).blocks).toEqual([]);
    expect(planFor(['src/sim/config/loot.ts'], { full: true }, all)).toMatchObject({ e2e: 'all', blocks: [], heavySkipped: ['set'] });
  });

  it('says what is not run', () => {
    const text = planLines(planFor(['src/sim/offline.ts'], {}, all), 1).join('\n');
    expect(text).toContain('not run (heavy): offline');
    expect(text).toContain('--blocks offline');
  });
});

describe('workflow scope: the comparison with the refs', () => {
  const metric = (key: string, value: number, extra: Partial<Metric> = {}): Metric => ({ key, label: key, value, ...extra });
  const snap = (date: string, blocks: Record<string, Metric[]>, args: Record<string, string> = { seeds: '12' }, config: unknown = { a: 1 }): Snapshot =>
    ({
      schema: 1,
      kind: 'balance',
      id: date,
      meta: { date, git: { sha: 'abc', branch: 'x', dirty: false, changed: [], subject: '' }, version: '1', node: '', jobs: 1, wallMs: 0, unitMs: {} },
      args,
      config,
      contentHash: { base: '', world: '' },
      blocks: Object.entries(blocks).map(([id, metrics]) => ({ id, title: id, lines: [], metrics, series: [], ms: 0 })),
    }) as Snapshot;
  const refs: RefFile[] = [
    { name: 'new-only-combat', snap: snap('2026-11-11', { combat: [metric('combat.x', 10)] }) },
    { name: 'old-full', snap: snap('2026-11-01', { combat: [metric('combat.x', 50)], zone: [metric('zone.xp', 100), metric('zone.gold', 5)] }) },
  ];

  it('picks the newest ref that holds the block', () => {
    expect(refWith('combat', refs)?.name).toBe('new-only-combat');
    expect(refWith('zone', refs)?.name).toBe('old-full');
    expect(refWith('rolls', refs)).toBeUndefined();
  });

  it('lists the metrics that moved beyond the noise, the config diff, and « no ref » as a normal line', () => {
    const now = snap('2026-11-12', { zone: [metric('zone.xp', 130), metric('zone.gold', 5)], combat: [metric('combat.x', 10)], rolls: [metric('rolls.a', 1)] }, { seeds: '12' }, { a: 2 });
    const text = compareToRefs(now, refs).join('\n');
    expect(text).toContain('zone: against old-full (2026-11-01): 2 metrics compared, 1 moved beyond the noise');
    expect(text).toContain('zone.xp: 100 → 130');
    expect(text).toContain('+30.0 %');
    expect(text).toContain('combat: against new-only-combat (2026-11-11): 1 metrics compared, 0 moved');
    expect(text).toContain('rolls: no ref holds this block');
    expect(text).toContain('CONFIG differs from old-full in 1 value: a');
  });

  it('warns when the ref was run with other options', () => {
    const now = snap('2026-11-12', { zone: [metric('zone.xp', 100)] }, { seeds: '3' });
    expect(compareToRefs(now, refs).join('\n')).toContain('seeds 12 → 3');
  });

  // Issue #162: JSON writes a metric no seed reached (NaN) as null; read back unrevived, it crashed the formatter.
  describe('a metric no seed reached (null in the JSON)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'refs-null-'));
    afterAll(() => rmSync(tmp, { recursive: true, force: true }));
    const write = (dir: string, file: string, s: Snapshot): string => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, file), JSON.stringify(s)); // NaN → null, as tools/balance.ts --json writes it
      return join(dir, file);
    };
    const refDir = join(tmp, 'refs');
    write(refDir, 'old.json', snap('2026-11-01', { zone: [metric('zone.xp', NaN, { sd: NaN }), metric('zone.gold', 5)] }));

    it('comes back from a ref as NaN, through loadRefs', () => {
      const [ref] = loadRefs(refDir);
      const raw = JSON.parse(readFileSync(join(refDir, 'old.json'), 'utf8')) as Snapshot;
      expect(raw.blocks[0].metrics[0].value).toBeNull();
      expect(ref.snap.blocks[0].metrics[0].value).toBeNaN();
      expect(ref.snap.blocks[0].metrics[0].sd).toBeNaN();
    });

    it('compares a new snapshot read by readSnapshot without throwing, the missing side as n/a', () => {
      const now = readSnapshot(write(tmp, 'now.json', snap('2026-11-12', { zone: [metric('zone.xp', 120), metric('zone.gold', NaN)] })));
      expect(now.blocks[0].metrics[1].value).toBeNaN();
      const text = compareToRefs(now, loadRefs(refDir)).join('\n');
      expect(text).toContain('zone: against old (2026-11-01): 2 metrics compared, 2 moved beyond the noise');
      expect(text).toContain('zone.xp: n/a → 120');
      expect(text).toContain('zone.gold: 5.00 → n/a');
      expect(text).not.toContain('(from 0)');
    });

    it('does not throw on a snapshot a caller forgot to revive (integrate before v139)', () => {
      const raw = JSON.parse(JSON.stringify(snap('2026-11-12', { zone: [metric('zone.xp', 120), metric('zone.gold', NaN)] }))) as Snapshot;
      expect(raw.blocks[0].metrics[1].value).toBeNull();
      expect(() => compareToRefs(raw, loadRefs(refDir))).not.toThrow();
      expect(compareToRefs(raw, loadRefs(refDir)).join('\n')).toContain('zone.gold: 5.00 → n/a');
    });
  });
});

describe('workflow: integrate notices its own code changed by its rebase', () => {
  it('names the paths of tools/workflow and the report model, nothing else', () => {
    expect(ownCodeChanged(['tools/workflow/compare.ts', 'tools/balance/report.ts', 'tools/balance/blocks.ts', 'src/sim/zone.ts', 'tools/workflowx.ts'])).toEqual([
      'tools/workflow/compare.ts',
      'tools/balance/report.ts',
    ]);
    expect(ownCodeChanged(['docs/commands/workflow.md'])).toEqual([]);
  });
});

describe('workflow scope: the repo', () => {
  it('has the spec files the examples rely on', () => {
    for (const s of ['story-guild', 'raid', 'rival-guilds']) expect(existsSync(join(E2E, `${s}.spec.ts`))).toBe(true);
  });
});
