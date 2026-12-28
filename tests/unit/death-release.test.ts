import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { hurt, noRetreat } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { heroGhost, mourning, releaseSpirit } from '../../src/sim/zone.ts';
import { zoneRez } from '../../src/sim/zone/trip.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { createRun } from '../../src/sim/run.ts';
import { fell } from './helpers/fight.ts';

const D = CONFIG.zone.death;

/** A level-18 mage in a zone, dead in its first fight (no pilot: nobody releases). */
function wiped(seed = 5): Game {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
  const g = new Game({ seed, content: CONTENT, save: { ...save, zone: 'zone:40', level: 18, equipment: dollOf(CONTENT, 'Mage', 18, 'blue') } });
  g.settings.invitePolicy = 'none';
  // (Staging: a mage a hair from death would break off with Frost Nova, #573; these tests are about the mourn of a death.)
  noRetreat();
  for (let i = 0; g.zone.phase !== 'fight'; i++) {
    if (i > 20000) throw new Error('no fight');
    g.step();
  }
  // (The monsters outlast the opener, which would kill one before its blow.)
  for (const u of g.zone.fight!.combat.foes) u.hp = u.base.hpMax = u.stats.hpMax = 1e7;
  hurt(g, g.group[0], 0.001);
  for (let i = 0; !mourning(g); i++) {
    if (i > 5000) throw new Error(`no mourn (${g.zone.phase})`);
    g.step();
  }
  return g;
}

describe('the zone mourn and the release', () => {
  it('a wipe holds in mourn through the countdown, then the ghost run starts', () => {
    const g = wiped();
    expect(g.group.every((m) => m.hp <= 0)).toBe(true);
    const total = D.lieMs + D.releaseMs;
    while (g.zone.t < total - CONFIG.tickMs * 2) g.step();
    expect(g.zone.phase).toBe('mourn');
    expect((mourning(g) as { leftMs: number }).leftMs).toBeGreaterThan(0);
    while (g.zone.phase === 'mourn') g.step();
    expect(g.zone.phase).toBe('dead');
    expect(g.zone.t).toBeLessThan(CONFIG.tickMs * 3);
  });

  it('the command releases at once, and only in mourn', () => {
    const g = wiped();
    expect(releaseSpirit(g)).toBe(true);
    expect(g.zone.phase).toBe('dead');
    expect(releaseSpirit(g)).toBe(false);
    expect(mourning(g)).toBeNull();
    const h = wiped(6);
    h.dispatch({ type: 'releaseSpirit' });
    expect(h.zone.phase).toBe('dead');
    const fresh = new Game({ seed: 1, content: CONTENT });
    expect(releaseSpirit(fresh)).toBe(false);
  });

  it('the autopilot leaves the mourn on the first tick', () => {
    const g = wiped();
    simulate(g, CONFIG.tickMs, {});
    expect(g.zone.phase).not.toBe('mourn');
    expect(g.journal.some((j) => j.cmd.type === 'releaseSpirit')).toBe(true);
  });

  it('a session with deaths replays to the same state', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
    const init = { seed: 3, content: CONTENT, save: { ...save, zone: 'zone:40', level: 10 } };
    const live = simulate(new Game(init), 10 * 60_000, {});
    expect(live.player.stats?.deaths ?? 0).toBeGreaterThan(0);
    expect(fingerprint(replay(init, live.journal, live.tick))).toBe(fingerprint(live));
  }, 30_000);
});

/** A won fight with the hero down and a partner healer alive: the hero lies in phase 'fallen', a rezzer casting on them. */
function healed(seed = 21): Game {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' });
  const g = new Game({ seed, content: CONTENT, save });
  g.settings.invitePolicy = 'none';
  g.group.push({ ...newMember(g, g.rng.zone, 'heal', true), name: 'Soigneur', gender: 'm' as const, cls: 'Prêtre', level: 12, temp: true, questsLeft: 9, traits: [], hp: 100 });
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  for (let i = 0; g.zone.phase !== 'fight'; i++) {
    if (i > 20000) throw new Error('no fight');
    g.step();
  }
  // (Staging: the monsters live long enough to walk in and fell the hero, who does not break off, #573; then they may die.)
  noRetreat();
  const foes = g.zone.fight!.combat.foes;
  for (const u of foes) u.hp = u.base.hpMax = u.stats.hpMax = 1e7;
  fell(g, g.group[0]);
  for (let i = 0; g.group[0].hp > 0; i++) {
    if (i > 20000) throw new Error('the hero stands');
    g.step();
  }
  for (const u of foes) u.hp = 1;
  for (let i = 0; (g.zone.phase as string) !== 'fallen'; i++) {
    if (i > 20000) throw new Error(`no fallen (${g.zone.phase})`);
    g.step();
  }
  return g;
}

describe('releasing during a resurrection', () => {
  it('a healer casting on the hero: no mourn, no auto release, the hero is raised after the cast', () => {
    const g = healed();
    expect(g.group[0].hp).toBe(0);
    const rez = zoneRez(g)!;
    // Resurrection's own cast.
    expect(rez.ms).toBe(rez.spell.castMs);
    expect(mourning(g)).toMatchObject({ kind: 'rez', who: 'Soigneur', castMs: rez.ms, drinking: false });
    expect(heroGhost(g)).toBe(false);
    simulate(g, 1000, {});
    expect(g.journal.some((j) => j.cmd.type === 'releaseSpirit')).toBe(false);
    while (g.group[0].hp <= 0) {
      expect(g.zone.phase).toBe('fallen');
      g.step();
    }
    // The rank's fixed life, over the hero's own pool.
    expect(g.group[0].hp).toBe(rez.rise.hp);
  });

  it('releasing during the cast starts the hero’s ghost run, and they stand at rezAt after it', () => {
    const g = healed();
    expect(releaseSpirit(g)).toBe(true);
    expect(g.zone.released).toBe(true);
    expect(heroGhost(g)).toBe(true);
    expect(mourning(g)).toBeNull();
    expect(releaseSpirit(g)).toBe(false);
    for (let i = 0; g.group[0].hp <= 0; i++) {
      if (i > 50000) throw new Error('never stood');
      g.step();
    }
    expect(g.group[0].hp).toBe(D.rezAt);
    expect(g.zone.released).toBe(false);
  });

  it('a healer who leaves mid-wait leaves the hero to the mourn popup', () => {
    const g = healed();
    g.group.splice(1, 1);
    g.step();
    expect(g.zone.phase).toBe('mourn');
    expect(g.zone.t).toBe(D.lieMs);
    expect(mourning(g)).toMatchObject({ kind: 'release', leftMs: D.releaseMs });
  });
});

describe('a dungeon wipe holds on the release', () => {
  /** A dungeon run at its first boss, its fight wiped: the run's 'dead' beat. */
  function dungeonWipe(): Game {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
    const mates = [meMate(g, g.hero.role), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
    for (const m of mates) if (!m.me) Object.assign(m, { traits: [], level: 60 });
    g.run = createRun(g, CONTENT.dungeons.find((x) => x.id === 'dungeon:429:2')!, 41, mates, false);
    g.mode = 'dungeon';
    const r = g.run;
    r.incidents = [];
    const i = r.map.route.findIndex((n) => n.t === 'boss');
    for (let k = 0; k < i; k++) r.map.route[k].cleared = true;
    Object.assign(r, { i, x: r.map.route[i].x, y: r.map.route[i].y, f: r.map.route[i].f, arrived: r.mates.length, mode: 'wait', t: 1e9 });
    for (let t = 0; t < 120000 && (r.mode as string) !== 'fight'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('fight');
    (r.fight!.combat as { over: unknown }).over = 'wipe';
    g.step();
    expect(r.mode).toBe('dead');
    return g;
  }

  it('stays dead through the countdown, then the ghost runs', () => {
    const g = dungeonWipe();
    const r = g.run!;
    expect(mourning(g)?.kind).toBe('release');
    while (r.t < D.lieMs + D.releaseMs - CONFIG.tickMs * 2) g.step();
    expect(r.mode).toBe('dead');
    for (let i = 0; (r.mode as string) === 'dead'; i++) {
      if (i > 20) throw new Error('never released');
      g.step();
    }
    expect(r.mode).toBe('ghost');
  });

  it('releaseSpirit turns it to the ghost at once', () => {
    const g = dungeonWipe();
    expect(g.dispatch({ type: 'releaseSpirit' })).toBe(true);
    expect(g.run!.mode).toBe('ghost');
    expect(mourning(g)).toBeNull();
  });
});
