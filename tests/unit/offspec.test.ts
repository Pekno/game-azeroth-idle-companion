import { describe, expect, it } from 'vitest';
import { CONTENT, dj, saveWith } from './helpers/content.ts';
import { fill } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { heroUnitOf } from '../../src/sim/combat-party.ts';
import { Rng } from '../../src/sim/rng.ts';
import { active, createRun, inspect, inspectChance, type Run } from '../../src/sim/run.ts';
import { crushRun } from './helpers/fight.ts';
import { setRole } from '../../src/sim/talents.ts';
import { respecPrice, roleBlock } from '../../src/sim/trainer.ts';
import type { Role } from '../../src/sim/types.ts';

/*
 * Playing off-spec (the finder lets a hero tick any role of their class; their stuff and their talents suit the spec)
 * and the class trainer's role change (free; the talent reset is Classic's ladder in gold, talent-state.test.ts).
 */

const OS = CONFIG.offSpec;
const MIN = 60_000;
const DEADMINES = dj('dungeon:36');

/** A level-18 Paladin in Westfall with the given spec (Sacré = heal, Vindicte = dps). */
const paladin = (role: Role, seed = 1, over = {}) => new Game({ content: CONTENT, seed, save: saveWith({ cls: 'Paladin', race: 'humain', role, level: 18, zone: 'zone:40', ...over }) });

/** A run of the Deadmines with the hero in `seat` and four clean strangers (no traits, so two runs compare). */
function inRun(seat: Role, role: Role = 'heal', seed = 1, opts: { level?: number; guild?: boolean } = {}): { g: Game; r: Run } {
  const g = paladin(role, seed, opts.level ? { level: opts.level } : {});
  const mates = [meMate(g, seat), ...(['tank', 'heal', 'dps', 'dps'] as const).map((x) => newMember(g, g.rng.queue, x, true))];
  for (const m of mates) m.traits = [];
  if (opts.guild) for (const m of mates) if (!m.me) m.guild = true;
  g.run = createRun(g, DEADMINES, 777, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.join('')] : []));

/** Steps until `done` holds, failing after 3 game minutes. */
function runUntil(g: Game, done: () => boolean): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > 3 * MIN) throw new Error(`still waiting (run ${g.run?.mode})`);
    g.step();
  }
}

/**
 * Plays the run to its first pull with the inspection certain (its roll, once a run), then plays the inspection there
 * rather than at the pack or boss it drew (the route is long): nothing when nobody's roll hit.
 */
function inspectNow(g: Game, r: Run): void {
  certain(() => {
    r.mode = 'move';
    runUntil(g, () => r.mode === 'fight');
  });
  if (r.inspectAt !== null && r.inspectAt >= 0 && !r.inspected) {
    r.inspectAt = r.i;
    inspect(g, r, active(r));
  }
}

/** Runs `fn` with the inspection certain, whatever the seed. */
function certain<T>(fn: () => T): T {
  const o = OS.inspect as { perRun: number; min: number };
  const was = { perRun: o.perRun, min: o.min };
  o.perRun = 1e9;
  o.min = 1;
  try {
    return fn();
  } finally {
    o.perRun = was.perRun;
    o.min = was.min;
  }
}

describe('the finder seats the hero in their spec first', () => {
  const seat = (g: Game, roles: Role[]): Role => {
    g.dispatch({ type: 'startQueue', roles, random: false, dungeons: [DEADMINES.id] });
    return g.queue!.slots.find((s) => s.who?.me)!.role;
  };

  it('a Paladin in Vindicte ticking heal and dps sits DPS; ticking heal only, he sits heal (off-spec)', () => {
    expect(seat(paladin('dps'), ['heal', 'dps'])).toBe('dps');
    expect(seat(paladin('dps'), ['tank', 'heal', 'dps'])).toBe('dps');
    expect(seat(paladin('dps'), ['heal'])).toBe('heal');
    expect(seat(paladin('heal'), ['tank', 'dps', 'heal'])).toBe('heal');
    // The spec not ticked: the first ticked role in finder order.
    expect(seat(paladin('heal'), ['dps', 'tank'])).toBe('tank');
  });

  it('a request of off-spec roles only still queues; the run then plays off-spec', () => {
    const g = paladin('dps');
    g.settings.autoAccept = true;
    g.dispatch({ type: 'startQueue', roles: ['heal'], random: false, dungeons: [DEADMINES.id] });
    expect(g.queue).not.toBeNull();
    for (let t = 0; t < 3 * MIN && g.mode === 'zone'; t += 1000) simulate(g, 1000, { queue: null });
    expect(g.mode).toBe('dungeon');
    expect(g.run!.mates.find((m) => m.me)!.role).toBe('heal');
    expect(g.run!.offSpec).toBe(true);
    expect(g.run!.blame).not.toBeNull();
  });

  it('the strangers’ gear refusal reads the seat’s score, × offSpec.gearK off-spec', () => {
    const g = paladin('dps');
    expect(g.seatGearScore('dps')).toBe(g.gearScore());
    expect(g.seatGearScore('heal')).toBe(Math.round(g.gearScore('heal') * OS.gearK));
  });
});

describe('an off-spec run', () => {
  it('on-spec: no blame stream, no flag', () => {
    const { r } = inRun('heal', 'heal');
    expect(r.offSpec).toBe(false);
    expect(r.blame).toBeNull();
  });

  it('plays the seat’s default rotation on the gear’s power (offSpec.statK, 1)', () => {
    const pull = (seat: Role) => {
      const { g, r } = inRun(seat, 'heal');
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      return { g, r, hero: r.fight!.combat.units.get('hero')! };
    };
    const on = pull('heal');
    const off = pull('dps');
    expect(on.r.offSpec).toBe(false);
    expect(off.r.offSpec).toBe(true);
    // The fight's unit sits in the seat, with the seat's spells (a healer heals, a damage dealer strikes).
    expect([on.hero.role, off.hero.role]).toEqual(['heal', 'dps']);
    expect(on.hero.healer).toBe(true);
    expect(off.hero.rotation.map((x) => x.line)).not.toEqual(on.hero.rotation.map((x) => x.line));
    // The gear keeps its full power (statK 1): the talents and the gear weights make the seat weaker.
    expect(OS.statK).toBe(1);
    const gear = heroUnitOf(off.g).base;
    expect(off.hero.base.sp).toBeCloseTo(gear.sp * OS.statK, 6);
    expect(off.hero.base.armor).toBeCloseTo(gear.armor * OS.statK, 6);
    expect(off.hero.base.hpMax).toBe(Math.round(gear.hpMax * OS.statK));
    expect(heroUnitOf(on.g).base.sp).toBe(gear.sp);
  });

    it('a stranger inspects the hero once, says so and blames them: patience drops', () => {
    const { g, r } = inRun('heal', 'dps');
    const start = r.patience;
    inspectNow(g, r);
    expect(r.inspected).toBe(true);
    expect(r.patience).toBe(start + OS.patience);
    for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
    const lines = chat(g);
    const strangers = r.mates.filter((m) => !m.me).map((m) => m.name);
    const who = lines.find((l) => /t’inspecte\.$/.test(l))!;
    expect(strangers.some((n) => who === `${n} t’inspecte.`)).toBe(true);
    // The stranger's own line: « Vindicte » is the spec, « soigneur » the seat.
    const says = CONTENT.barks.offSpec.map((b) => fill(b, { spec: 'Vindicte', role: 'soigneur' }));
    expect(lines.some((l) => says.some((s) => strangers.some((n) => l === `[Groupe] ${n} : ${s}`)))).toBe(true);
  });

  it('the first stranger in the group’s order notices when the chance is certain', () => {
    const { g, r } = inRun('heal', 'dps');
    inspectNow(g, r);
    for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
    const first = active(r).find((m) => !m.me && !m.guild)!;
    expect(chat(g)).toContain(`${first.name} t’inspecte.`);
  });

  it('is rolled once, at the first pull: a pack or boss from there on, and nothing at the first pull unless it drew it', () => {
    const { g, r } = inRun('heal', 'dps');
    expect(r.inspectAt).toBeNull();
    certain(() => {
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
    });
    const at = r.inspectAt!;
    expect(at).toBeGreaterThanOrEqual(r.i);
    expect(['pack', 'boss']).toContain(r.map.route[at].t);
    expect(r.inspector).toBe(active(r).find((m) => !m.me && !m.guild)!.name);
    expect(r.inspected).toBe(at === r.i);
    // No second roll: the blame stream stays where the roll left it until the inspection plays.
    const state = r.blame!.state;
    if (at !== r.i) {
      r.inspectAt = at;
      inspect(g, r, active(r));
      expect([r.inspected, r.blame!.state]).toEqual([false, state]);
    }
  });

  it('below level 10 nobody rolls: no inspection and no draw on the blame stream', () => {
    const { g, r } = inRun('heal', 'dps', 1, { level: 9 });
    inspectNow(g, r);
    expect(r.inspected).toBe(false);
    expect(r.inspectAt).toBe(-1);
    expect(r.blame!.state).toBe(new Rng(777 ^ 0x5bd1e995).state);
  });

  it('a guild member never inspects', () => {
    const { g, r } = inRun('heal', 'dps', 1, { guild: true });
    inspectNow(g, r);
    expect(r.inspected).toBe(false);
  });

  it('a wipe off-spec costs offSpec.wipePatience and a stranger’s line; the vote follows below voteBelow', () => {
    const { g, r } = inRun('heal', 'dps');
    r.mode = 'move';
    runUntil(g, () => r.mode === 'fight');
    const before = r.patience;
    crushRun(g);
    chat(g);
    runUntil(g, () => r.mode === 'dead');
    expect(r.patience).toBe(before + OS.wipePatience);
    for (let t = 0; t < 2000; t += CONFIG.tickMs) g.step();
    const says = CONTENT.barks.offSpecWipe.map((b) => fill(b, { spec: 'Vindicte', role: 'soigneur' }));
    const strangers = r.mates.filter((m) => !m.me).map((m) => m.name);
    expect(chat(g).some((l) => says.some((s) => strangers.some((n) => l === `[Groupe] ${n} : ${s}`)))).toBe(true);
  });

  it('low patience: the vote, then the kick, for « mauvais rôle »', () => {
    const { g, r } = inRun('heal', 'dps');
    r.patience = 5;
    inspectNow(g, r);
    expect(r.patience).toBe(0);
    expect(r.voting).toBe(true);
    runUntil(g, () => r.mode === 'over');
    expect(r.summary).toBe('kick');
    expect(chat(g).some((l) => /a lancé un vote pour t’exclure\. Raison : mauvais rôle\./.test(l))).toBe(true);
    expect(g.player.deserterMs).toBeGreaterThan(0);
  });

  it('on-spec runs draw the run’s stream exactly as before: the blame has a stream of its own', () => {
    const fightStart = (seat: Role): number => {
      const { g, r } = inRun(seat, 'heal', 3);
      r.mode = 'move';
      certain(() => runUntil(g, () => r.mode === 'fight'));
      // The wipe's draw is the same single draw whatever its chance: the stream is where it was.
      return r.rng.state;
    };
    expect(fightStart('dps')).toBe(fightStart('heal'));
  });

  it('a raid seats the hero in their spec, never off-spec', async () => {
    const { raidReadiness } = await import('../../src/sim/raid.ts');
    const g = paladin('dps');
    const rd = raidReadiness(g, CONTENT.raids[0]);
    expect(rd.heroRole).toBe('dps');
    const h = paladin('heal');
    expect(raidReadiness(h, CONTENT.raids[0]).heroRole).toBe('heal');
  });
});

describe('the class trainer', () => {
  const atTown = (g: Game) => {
    g.zone.shop = { t: 0 } as never;
  };

  it('the price climbs 1, 5, 10… po up to 50 po and stays there', () => {
    const g = paladin('dps');
    const po = (n: number) => n * 10_000;
    const want = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 50, 50];
    want.forEach((n, i) => {
      g.player.respecs = i;
      expect(respecPrice(g)).toBe(po(n));
    });
    g.player.respecs = 400;
    expect(respecPrice(g)).toBe(po(50));
  });

  it('each refusal, with its reason', () => {
    const g = paladin('dps');
    g.player.gold = 1_000_000;
    expect(roleBlock(g, 'heal')).toMatch(/en ville/);
    atTown(g);
    expect(roleBlock(g, 'heal')).toBeNull();
    expect(roleBlock(g, 'dps')).toBe('C’est déjà ta spécialisation.');
    const mage = new Game({ content: CONTENT, seed: 1, save: saveWith({ cls: 'Mage', race: 'humain', level: 18, zone: 'zone:40', gold: 1_000_000 }) });
    atTown(mage);
    expect(roleBlock(mage, 'heal')).toBe('Un mage ne peut pas tenir ce rôle.');
    // Changing role is free: no gold needed.
    g.player.gold = 0;
    expect(roleBlock(g, 'heal')).toBeNull();
    g.player.gold = 1_000_000;
    // In a queue, or in a run, nothing is changed.
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [DEADMINES.id] });
    expect(roleBlock(g, 'heal')).toMatch(/en groupe/);
    g.queue = null;
    g.mode = 'dungeon';
    expect(roleBlock(g, 'heal')).toMatch(/en groupe/);
    // A refused role change says why and changes nothing.
    const h = paladin('dps');
    expect(setRole(h, 'heal')).toBe(false);
    expect(h.player.role).toBe('dps');
  });

  it('a role change is free, sets the spec, rebuilds the kit and seats the hero in the zone group', () => {
    const g = paladin('dps');
    g.player.gold = 100_000;
    atTown(g);
    expect(g.hero.style).toBe('dps');
    chat(g);
    expect(setRole(g, 'heal')).toBe(true);
    expect(g.player.gold).toBe(100_000);
    expect(g.player.role).toBe('heal');
    expect(g.player.respecs).toBe(0);
    expect(g.hero.role).toBe('heal');
    expect(g.hero.style).toBe('heal');
    expect(g.group.find((m) => m.me)!.role).toBe('heal');
    const line = chat(g).find((l) => l.startsWith('Te voilà'))!;
    expect(line).toBe('Te voilà Sacré (Soins).');
    // Again, still free, and the reset's ladder has not moved.
    expect(respecPrice(g)).toBe(10_000);
    expect(setRole(g, 'dps')).toBe(true);
    expect(g.player.gold).toBe(100_000);
    expect(g.player.respecs).toBe(0);
    expect(g.hero.style).toBe('dps');
  });

  it('a session with a role change replays to the same state', () => {
    const save = saveWith({ cls: 'Paladin', race: 'humain', role: 'dps', level: 18, zone: 'zone:40', gold: 100_000 });
    const live = new Game({ content: CONTENT, seed: 9, save });
    atTown(live);
    live.dispatch({ type: 'setRole', role: 'heal' });
    for (let i = 0; i < 400; i++) live.step(CONFIG.tickMs);
    expect(live.journal.some((j) => j.cmd.type === 'setRole')).toBe(true);
    // replay(), with the Town window opened the same way at the start.
    const again = new Game({ content: CONTENT, seed: 9, save });
    atTown(again);
    let j = 0;
    for (let t = 0; t < live.tick; t++) {
      while (j < live.journal.length && live.journal[j].tick === again.tick) again.dispatch(live.journal[j++].cmd);
      again.step(CONFIG.tickMs);
    }
    expect(again.player.role).toBe('heal');
    expect(again.player.respecs).toBe(0);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});

describe('the inspection’s chance', () => {
  const I = OS.inspect;
  it('is 0 at levels 1 to 9', () => {
    for (let l = 1; l <= 9; l++) expect(inspectChance(CONTENT, l, 50)).toBe(0);
  });
  it('rises with the level and equals perRun at 60, mastery 50', () => {
    expect(inspectChance(CONTENT, 30, 50)).toBeGreaterThan(0);
    expect(inspectChance(CONTENT, 30, 50)).toBeLessThan(inspectChance(CONTENT, 60, 50));
    expect(inspectChance(CONTENT, 60, 50)).toBeCloseTo(I.perRun, 12);
  });
  it('rises with mastery, between perRun × min and perRun × max', () => {
    expect(inspectChance(CONTENT, 60, 30)).toBeLessThan(inspectChance(CONTENT, 60, 50));
    expect(inspectChance(CONTENT, 60, 50)).toBeLessThan(inspectChance(CONTENT, 60, 70));
    expect(inspectChance(CONTENT, 60, 1)).toBeLessThanOrEqual(I.perRun * I.min + 1e-12);
    expect(inspectChance(CONTENT, 60, 99)).toBeGreaterThanOrEqual(I.perRun * I.max - 1e-12);
  });
  it('never exceeds 1', () => {
    const o = I as { perRun: number };
    const was = o.perRun;
    o.perRun = 1e9;
    try {
      for (const l of [10, 30, 60]) for (const m of [1, 50, 99]) expect(inspectChance(CONTENT, l, m)).toBeLessThanOrEqual(1);
    } finally {
      o.perRun = was;
    }
  });
  it('calibration: about 30 % of runs at 60 with four average strangers, whatever the route (rolled once a run)', () => {
    const run = (level: number): number => 1 - (1 - inspectChance(CONTENT, level, 50)) ** 4;
    expect(run(60)).toBeGreaterThan(0.25);
    expect(run(60)).toBeLessThan(0.35);
    expect(run(18)).toBeLessThan(run(60) / 3);
  });
});
