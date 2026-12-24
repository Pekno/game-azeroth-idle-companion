import { onTestFinished } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';
import type { Content } from '../../../src/content/types.ts';
import type { Game } from '../../../src/sim/game.ts';
import type { RouteNode } from '../../../src/sim/map.ts';
import { startFight } from '../../../src/sim/run.ts';
import type { Mate } from '../../../src/sim/types.ts';

/*
 * The zone fight's life lives on the engine's units (the Mates' percents are written from them every tick): a test that
 * wants someone nearly dead in the middle of a fight has to say so to their unit.
 */

/** The fight's unit of a Mate, while the zone fight is on (null otherwise). */
export function unitOf(g: Game, m: Mate) {
  const f = g.zone.fight;
  if (!f) return null;
  for (const [id, x] of f.units) if (x === m) return f.combat.units.get(id) ?? null;
  return null;
}

/** Sets a Mate's life to `hp` percent: on their unit too when a fight is on (so the next tick keeps it). */
export function hurt(g: Game, m: Mate, hp: number): void {
  m.hp = hp;
  const u = g.zone.phase === 'fight' ? unitOf(g, m) : null;
  if (!u?.alive) return;
  u.hp = Math.max(1e-6, (u.stats.hpMax * hp) / 100);
  // A hair of life is a kill for the next blow, and no heal saves them first (a healer heals themself): the blow is mortal.
  if (hp < 0.1) {
    u.base.damageTaken.all = 1e6;
    u.stats.damageTaken.all = 1e6;
    u.base.dodge = u.base.parry = u.base.block = u.stats.dodge = u.stats.parry = u.stats.block = 0;
  }
}

/**
 * Has a Mate fall in the fight under way, the next blow: their unit is a hair from death and every monster has them at the
 * top of its threat (the others go on fighting). Outside a fight, their life goes to the hair.
 */
export function fell(g: Game, m: Mate): void {
  hurt(g, m, 1e-4);
  const u = g.zone.phase === 'fight' ? unitOf(g, m) : null;
  if (!u?.alive) return;
  for (const id of g.zone.fight!.foeIds) {
    const foe = g.zone.fight!.combat.units.get(id);
    if (!foe?.alive) continue;
    foe.threat.set(u.id, 1e9);
    foe.target = u.id;
  }
}

/** Makes the dungeon fight under way a wipe: every creature swings a million a blow, twice a second, so the next blows fell the group. */
export function crushRun(g: Game): void {
  const f = g.run?.fight;
  if (!f) throw new Error('no fight in the run');
  const blow = { min: 1e6, max: 1e6, speedMs: 500 };
  for (const id of f.foeIds) {
    const u = f.combat.units.get(id);
    if (!u) continue;
    u.base.mainHand = blow;
    u.stats.mainHand = blow;
    u.base.crit = u.stats.crit = 0;
    u.swingAt = f.combat.now;
  }
  for (const u of f.combat.party) {
    u.base.dodge = u.base.parry = u.base.block = u.stats.dodge = u.stats.parry = u.stats.block = 0;
  }
}

/** Pulls a node of the run now, its creatures a blow from death: the group wins it in a few seconds (a test of what follows a win). */
export function easyFight(g: Game, node: RouteNode): void {
  startFight(g, node);
  const f = g.run!.fight!;
  for (const id of f.foeIds) f.combat.units.get(id)!.hp = 1;
}

/**
 * The content with a dungeon's (or a raid's) creatures (its packs', its bosses' and their adds') one blow from death and harmless: its fights last a few
 * seconds and nobody dies, so a test of what the run does around its fights (incidents, rolls, loot, the prime) plays it
 * through. A copy; the shared content is never touched.
 */
export function easyDungeon(content: Content, dungeonId: string): Content {
  const out = structuredClone(content);
  const dj = [...out.dungeons, ...out.raids].find((d) => d.id === dungeonId)!;
  const ids = new Set([...dj.packs.flatMap((p) => p.mobs.map((m) => m.id)), ...dj.bosses.map((b) => b.id), ...dj.bosses.flatMap((b) => (b.adds ?? []).map((m) => m.id))]);
  for (const id of ids) {
    const c = out.creatures[id];
    c.hp = [5, 5];
    c.dmg = [1, 2];
    c.ap = 0;
    c.casts = [];
    delete c.ranged;
    delete c.flee;
  }
  return out;
}

/**
 * Has the test's party stand and fight to the end, for a test that stages a death or a wipe (#573): with the retreat on, a member a hair
 * from death, or the survivors of a wipe, break off the lost fight instead of dying. Put back when the test ends.
 */
export function noRetreat(): void {
  const R = CONFIG.zone.retreat as unknown as { life: number; cost: number };
  if (R.cost === Infinity) return;
  const was = { life: R.life, cost: R.cost };
  R.life = 0;
  R.cost = Infinity;
  onTestFinished(() => {
    Object.assign(R, was);
  });
}
