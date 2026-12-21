import { describe, expect, it } from 'vitest';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';
import type { Content } from '../../src/content/types.ts';
import { targetSpeed, newWalk } from '../../src/render/walk.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import type { SaveV4 } from '../../src/save/schema.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { lootSave, openLoot, settleLoot, type LootRow } from '../../src/sim/loot-window.ts';
import { regenRates } from '../../src/sim/regen.ts';
import { meMate } from '../../src/sim/members.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { ME, defaultSave } from '../../src/sim/player.ts';
import { outingSave } from '../../src/sim/resume.ts';
import { bagRoom } from '../../src/sim/road.ts';
import { money } from '../../src/sim/text.ts';
import { createRun } from '../../src/sim/run.ts';
import { easyFight } from './helpers/fight.ts';
import type { ClassId, Item } from '../../src/sim/types.ts';
import type { QuestPlan } from '../../src/sim/zone.ts';
import { killPlan, taskOf } from './helpers/quests.ts';

/*
 * The loot window (« Butin », sim/loot-window.ts): after a fight won or a road chest, the group stands at the corpse
 * while the coins and the hero's drops wait to be clicked; when the time is up, the player's rule takes what is left.
 */

const MIN = 60_000;
const WIN = CONFIG.loot.window.ms;

/** Every monster carries coins (the world's beasts carry none), so every kill opens a window. */
const COINED: Content = { ...CONTENT, zones: CONTENT.zones.map((z) => ({ ...z, mobs: z.mobs.map((m) => ({ ...m, gold: [100, 100] as [number, number] })) })) };

const heroGame = (seed: number, cls: ClassId = 'Guerrier', over: Partial<SaveV4> = {}, content: Content = COINED): Game => {
  const g = new Game({ seed, content, save: { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls }), ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 5 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

const ticks = (g: Game, ms: number) => {
  for (let t = 0; t < ms; t += CONFIG.tickMs) g.step();
};

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/**
 * The world's vendor trash: a gray template that stacks (Prowler Teeth…), one of its own for each name a
 * test gives (two names never share a stack), its price set by the test.
 */
const GRAYS = Object.values(CONTENT.items).filter((it) => it.quality === 'gray' && !it.slot && (it.stack ?? 1) >= 10).map((it) => it.id!);
const grayOf = new Map<string, string>();
const trash = (name: string, price = 10): Item => {
  if (!grayOf.has(name)) grayOf.set(name, GRAYS[grayOf.size]);
  return { ...structuredClone(CONTENT.items[grayOf.get(name)!]), name, price };
};
/** A ring for a later level (kept), a weapon upgrade for a warrior. */
const keeper = (name = 'Anneau du futur'): Item => ({ name, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price: 50, stats: [{ stat: 'Force', v: 14 }, { stat: 'Endurance', v: 10 }] });
const blade = (over: Partial<Item> = {}): Item => ({ name: 'Lame bleue', quality: 'blue', kind: 'sword', slot: 'weapon', hand: 'one', use: ['Guerrier'], level: 10, price: 300, stats: [{ stat: 'Force', v: 4 }], dmg: { min: 9, max: 17, speed: 2.2 }, ...over });

/** A pile put on the corpse by hand, the zone standing at it. */
function pileOf(g: Game, rows: LootRow[], name = 'Loup des bois'): void {
  g.loot = { id: g.nextId(), name, src: 'kill', rows, t: 0, dur: WIN };
  g.zone.phase = 'loot';
  g.zone.t = 0;
  g.takeEvents();
  g.takeChanges();
}

/** Up to a real kill whose window holds its coins and at least one drop (the step's state before the kill too). */
function toLoot(g: Game, minRows = 2): { gold: number; bag: number; xp: number; level: number; outing: number } {
  for (let k = 0; k < 40; k++) {
    runUntil(g, () => g.zone.phase === 'die');
    const before = { gold: g.player.gold, bag: g.player.bag.length, xp: g.player.xp, level: g.player.level, outing: g.zone.outing };
    runUntil(g, () => g.zone.phase !== 'die');
    if (g.zone.phase === 'loot' && g.loot && g.loot.rows.length >= minRows) return before;
    runUntil(g, () => g.zone.phase !== 'loot');
  }
  throw new Error('no kill with a drop');
}

describe('the pile and the pause', () => {
  it('a kill opens a window named after the monster, its coins first: the zone stands still, the XP and the step at once', () => {
    const g = heroGame(1);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    const before = toLoot(g);
    const pile = g.loot!;
    expect(pile.name).toBe(g.zone.fight!.name);
    expect(pile.src).toBe('kill');
    expect(pile.rows[0]).toEqual({ kind: 'coins', copper: 100 * g.zone.fight!.mobs });
    expect(pile.rows.slice(1).every((r) => r.kind === 'item')).toBe(true);
    // Nothing taken yet; the kill's XP and the step counted at once.
    expect(g.player.gold).toBe(before.gold);
    expect(g.player.bag.length).toBe(before.bag);
    expect(g.player.level > before.level || g.player.xp > before.xp).toBe(true);
    expect(g.zone.outing).toBe(before.outing + 1);
    expect(g.zone.track[before.outing].done).toBe(true);
    // The road stands still while the window is open, for its time at most.
    expect(targetSpeed(g, newWalk())).toBe(0);
    ticks(g, WIN - 2 * CONFIG.tickMs);
    expect(g.zone.phase).toBe('loot');
    ticks(g, 3 * CONFIG.tickMs);
    expect(g.loot).toBeNull();
    expect(g.zone.phase).not.toBe('loot');
  });

  it('identical items that are not won are one row, counts summed; a won piece keeps its own', () => {
    const g = new Game({ seed: 1, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), zone: 'zone:12', level: 10 } });
    const a = trash('Peau de loup');
    const b = trash('Lin');
    const gear = blade();
    const rows = (): LootRow[] => g.loot!.rows;
    expect(openLoot(g, 'Butin', 'run', 0, [{ it: a, count: 1 }, { it: b, count: 2 }, { it: a, count: 3 }, { it: gear, count: 1, won: true }, { it: gear, count: 1, won: true }, { it: b, count: 1 }])).toBe(true);
    expect(rows().map((r) => (r.kind === 'item' ? [r.it.name, r.count, !!r.won] : ['coins']))).toEqual([['Peau de loup', 4, false], ['Lin', 3, false], ['Lame bleue', 1, true], ['Lame bleue', 1, true]]);
  });

  it('a click takes its row: the coins into the purse, an item onto its stack; the last row taken ends the pause', () => {
    const g = heroGame(2);
    g.player.bag.push({ ...trash('Croc ébréché'), count: 2 });
    const gold = g.player.gold;
    pileOf(g, [{ kind: 'coins', copper: 37 }, { kind: 'item', it: trash('Croc ébréché'), count: 3 }]);
    expect(g.dispatch({ type: 'loot', i: 1 })).toBe(true);
    expect(g.player.bag.find((it) => it.name === 'Croc ébréché')?.count).toBe(5);
    expect(chat(g)).toEqual(['Tu ramasses Croc ébréché ×3.']);
    expect(g.takeChanges().has('inventory')).toBe(true);
    expect(g.loot!.rows).toEqual([{ kind: 'coins', copper: 37 }]);
    g.dispatch({ type: 'loot', i: 0 });
    expect(g.player.gold).toBe(gold + 37);
    expect(chat(g)).toEqual(['Tu ramasses 37 pc.']);
    expect(g.loot).toBeNull();
    g.step();
    expect(g.zone.phase).not.toBe('loot');
    // A row that isn't there: nothing.
    expect(g.dispatch({ type: 'loot', i: 0 })).toBe(false);
  });

  it('« Tout ramasser » takes everything in one line; the walk to the next step is skipped for the time stood there', () => {
    const g = heroGame(3);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    toLoot(g);
    g.group[0].hp = 100;
    const rows = g.loot!.rows.length;
    const first = g.loot!.rows[0];
    const copper = first.kind === 'coins' ? first.copper : 0;
    const gold = g.player.gold;
    ticks(g, 1000);
    chat(g);
    g.dispatch({ type: 'lootAll' });
    const lines = chat(g).filter((l) => l.startsWith('Tu ramasses'));
    expect(lines).toHaveLength(1);
    expect(lines[0].endsWith(` et ${money(copper)}.`)).toBe(true);
    expect(g.player.gold).toBe(gold + copper);
    expect(rows).toBeGreaterThanOrEqual(2);
    expect(g.loot).toBeNull();
    g.step();
    expect(g.zone.phase).toBe('wait');
    // The walk to the next step goes on from the time stood at the corpse (zone.ts walkSkipped): about 1 s of its 5.7 s.
    const stood = g.zone.t;
    expect(stood).toBeGreaterThanOrEqual(1000);
    expect(stood).toBeLessThan(stepWaitMs(g));
    let walked = 0;
    for (; g.zone.phase === 'wait'; walked += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('come');
    expect(walked).toBeCloseTo(stepWaitMs(g) - stood, -2);
    // The hearthstone asked meanwhile still comes first: the stone's check runs before the next step.
    const h = heroGame(3);
    h.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    toLoot(h);
    h.dispatch({ type: 'hearth' });
    expect(chat(h)).toContain('Tu utiliseras ta pierre de foyer dans un instant.');
    h.dispatch({ type: 'lootAll' });
    h.step();
    h.step();
    expect(h.zone.phase).toBe('inn');
  });

  it('the time stood at the loot window regenerates once, and the walk regenerates only what it still walks', () => {
    const g = heroGame(3);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    toLoot(g);
    const me = g.group[0];
    me.hp = 60;
    const rate = regenRates(g, me).hp;
    const hp0 = me.hp;
    ticks(g, 1000);
    g.dispatch({ type: 'lootAll' });
    g.step();
    expect(g.zone.phase).toBe('wait');
    const stood = g.zone.t;
    expect(me.hp - hp0).toBeCloseTo(Math.min(100 - hp0, (rate * stood) / 1000), 3);
    for (; g.zone.phase === 'wait'; ) g.step();
    // Stood + walk is the walk's length at the rate (capped at full life): no millisecond counts twice.
    expect(me.hp).toBeCloseTo(Math.min(100, hp0 + (rate * stepWaitMs(g)) / 1000), 3);
  });

  it('when the time is up, the rule: everything, the coins and the useful, or nothing', () => {
    const run = (rule: 'all' | 'keep' | 'manual') => {
      const g = heroGame(4);
      g.dispatch({ type: 'setLootPolicy', policy: rule });
      const gold = g.player.gold;
      pileOf(g, [{ kind: 'coins', copper: 50 }, { kind: 'item', it: trash('Croc ébréché'), count: 2 }, { kind: 'item', it: keeper(), count: 1 }]);
      ticks(g, WIN);
      expect(g.loot).toBeNull();
      const names = g.player.bag.map((it) => it.name);
      return { g, gold: g.player.gold - gold, names, lines: chat(g) };
    };
    const all = run('all');
    expect(all.gold).toBe(50);
    expect(all.names).toEqual(expect.arrayContaining(['Croc ébréché', 'Anneau du futur']));
    expect(all.lines).toContain('Tu ramasses Croc ébréché ×2, Anneau du futur et 50 pc.');
    const keep = run('keep');
    expect(keep.gold).toBe(50);
    expect(keep.names).toContain('Anneau du futur');
    expect(keep.names).not.toContain('Croc ébréché');
    expect(keep.lines).toEqual(expect.arrayContaining(['Tu ramasses Anneau du futur et 50 pc.', 'Tu laisses Croc ébréché ×2.']));
    const manual = run('manual');
    expect(manual.gold).toBe(0);
    expect(manual.names).not.toEqual(expect.arrayContaining(['Croc ébréché']));
    expect(manual.names).not.toContain('Anneau du futur');
    expect(manual.lines).toContain('Tu laisses Croc ébréché ×2, Anneau du futur et 50 pc.');
    // An unknown rule is « Tout ramasser ».
    manual.g.dispatch({ type: 'setLootPolicy', policy: 'grab' as 'all' });
    expect(manual.g.settings.lootPolicy).toBe('all');
  });

  it('a full bag: the row stays « Sac plein », the rule leaves it, then « Rentrer quand le sac est plein » takes the group home', () => {
    const g = heroGame(5, 'Guerrier', { hearthWhenFull: true });
    g.player.bag = Array.from({ length: bagRoom(g) }, (_, k) => trash(`Gemme ${k}`, 500));
    pileOf(g, [{ kind: 'item', it: trash('Croc ébréché', 1), count: 1 }]);
    g.dispatch({ type: 'loot', i: 0 });
    expect(chat(g)).toEqual(['Ton sac est plein.']);
    expect(g.loot!.rows[0]).toMatchObject({ kind: 'item', full: true, count: 1 });
    ticks(g, WIN);
    const lines = chat(g);
    expect(lines).toContain('Sac plein : tu laisses Croc ébréché.');
    ticks(g, 2 * CONFIG.tickMs);
    expect(g.zone.phase).toBe('inn');
    expect(chat(g).some((l) => l.startsWith('Sac plein : tu utilises ta pierre de foyer'))).toBe(true);
  });
});

describe('what comes after the window', () => {
  const planOf = (g: Game, need: number): QuestPlan => killPlan(g, g.zoneDef().mobs[0].id, need);

  it('an objective not done goes on to the next pull at once, unless the hero is under what it costs (the meal’s floor); the last step goes to the inn; a chest’s window, then on', () => {
    const waves = heroGame(6);
    waves.zone.task = taskOf(planOf(waves, 3), [1]);
    waves.group[0].hp = 100;
    waves.group[0].mana = 100;
    pileOf(waves, [{ kind: 'coins', copper: 5 }]);
    waves.dispatch({ type: 'lootAll' });
    waves.step();
    expect(waves.zone.phase).toBe('wait');
    const hurt = heroGame(6);
    hurt.zone.task = taskOf(planOf(hurt, 3), [1]);
    hurt.group[0].hp = 30;
    pileOf(hurt, [{ kind: 'coins', copper: 5 }]);
    hurt.dispatch({ type: 'lootAll' });
    hurt.step();
    expect(hurt.zone.phase).toBe('rest');
    const collect = heroGame(6);
    collect.zone.task = taskOf(planOf(collect, 3), [1]);
    collect.group[0].hp = 30;
    pileOf(collect, [{ kind: 'coins', copper: 5 }]);
    collect.dispatch({ type: 'lootAll' });
    collect.step();
    expect(collect.zone.phase).toBe('rest');
    const last = heroGame(6);
    last.zone.outing = last.zone.track.length;
    pileOf(last, [{ kind: 'coins', copper: 5 }]);
    ticks(last, WIN + CONFIG.tickMs);
    expect(last.zone.phase).toBe('inn');
    // A real chest (#545): its own table's items and its own coins in a window of its own, named for it, the step counted, then the road.
    const def = CONTENT.zones.find((z) => z.id === 'zone:12')!.chests!.find((c) => c.name === 'Solid Chest')!;
    const chest = heroGame(7);
    chest.zone.track = chest.zone.track.map((_, i) => (i === 0 ? { kind: 'chest' as const, chest: def } : { kind: 'fight' as const }));
    runUntil(chest, () => chest.zone.phase === 'loot');
    expect(chest.loot).toMatchObject({ name: 'Solid Chest', src: 'chest' });
    expect(chest.loot!.rows.some((r) => r.kind === 'item')).toBe(true);
    const paid = chest.loot!.rows.find((r) => r.kind === 'coins')!;
    expect(paid.kind === 'coins' && paid.copper >= def.coins![0] && paid.copper <= def.coins![1]).toBe(true);
    expect(chest.zone.outing).toBe(1);
    expect(chest.zone.track[0].done).toBe(true);
    expect(chat(chest)).toContain('Tu ouvres : Solid Chest.');
    runUntil(chest, () => chest.zone.phase !== 'loot');
    expect(chest.zone.outing).toBe(1);
    expect(chat(chest).some((l) => l.startsWith('Tu ramasses'))).toBe(true);
  });

  it('the hero’s share of usable gear: worn at loot time, « Ramassé » in the loot log; a wished item leaves the list then', () => {
    const g = heroGame(8);
    const it = blade({ id: 'item:lame' });
    g.player.wishlist = ['item:lame'];
    pileOf(g, [{ kind: 'item', it, count: 1, won: true }]);
    expect(g.lootLog).toHaveLength(0);
    // Worn where it gains the most (a warrior's off hand, empty, before the main hand's blade).
    const worn = () => Object.values(g.player.equipment).includes(it);
    expect(worn()).toBe(false);
    g.dispatch({ type: 'loot', i: 0 });
    expect(worn()).toBe(true);
    expect(g.lootLog[0]).toMatchObject({ item: it, who: ME, how: 'Ramassé' });
    expect(g.player.wishlist).toEqual([]);
    const lines = chat(g);
    expect(lines).toContain('Tu reçois Lame bleue.');
    expect(lines).toContain('Ta liste de souhaits : Lame bleue obtenu !');
  });
});

describe('leaving the corpse, and the dungeons', () => {
  /** A level-18 hero in Westfall, queued and accepted: the teleport is next. */
  function queued(seed: number): Game {
    const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    runUntil(g, () => {
      if (g.queue?.phase === 'prop' && !g.queue.meReady) g.dispatch({ type: 'acceptProposal' });
      return g.queue?.phase === 'go';
    }, 30 * MIN);
    return g;
  }

  it('entering a dungeon settles the road’s window by the rule; leaving the run settles the run’s', () => {
    for (const rule of ['all', 'manual'] as const) {
      const g = queued(9);
      g.dispatch({ type: 'setLootPolicy', policy: rule });
      const gold = g.player.gold;
      pileOf(g, [{ kind: 'coins', copper: 25 }]);
      g.dispatch({ type: 'enterDungeon' });
      expect(g.mode).toBe('dungeon');
      expect(g.loot).toBeNull();
      expect(g.player.gold).toBe(gold + (rule === 'all' ? 25 : 0));
      expect(chat(g)).toContain(rule === 'all' ? 'Tu ramasses 25 pc.' : 'Tu laisses 25 pc.');
    }
    // Out of the run with its window open (a summary, a kick): the rule takes it, the run's items won counted.
    const g = queued(10);
    g.dispatch({ type: 'enterDungeon' });
    const r = g.run!;
    const it = blade({ name: 'Lame du donjon', level: 1, quality: 'white' });
    g.loot = { id: g.nextId(), name: 'Gardien', src: 'run', rows: [{ kind: 'item', it, count: 1, won: true }], t: 0, dur: WIN };
    r.summary = 'done';
    g.dispatch({ type: 'backToZone' });
    expect(g.loot).toBeNull();
    expect(r.won).toContain(it);
    expect(g.lootLog[0]).toMatchObject({ item: it, how: 'Ramassé' });
    expect(g.zone.phase).toBe('wait');
  });

  it('a pack’s pick-up of the hero’s opens a window the run waits for; its gear counts among the run’s items won', () => {
    let seen = false;
    for (let seed = 1; seed <= 40 && !seen; seed++) {
      const g = new Game({ content: CONTENT, seed, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
      // The hero alone: every pick-up is theirs.
      const r = (g.run = createRun(g, dj('dungeon:36'), 300 + seed, [meMate(g, 'dps')], false));
      g.mode = 'dungeon';
      for (let i = 1; i < r.map.route.length && !seen; i++) {
        const node = r.map.route[i];
        if (node.t !== 'pack') continue;
        r.i = i;
        easyFight(g, node);
        runUntil(g, () => r.mode !== 'fight', MIN);
        if (!g.loot) {
          // (Off the loot the group goes on: the way, or, a node being cleared pull after pull, a break or a breath before the next pull.)
          expect(['move', 'rest', 'wait']).toContain(r.mode);
          continue;
        }
        expect(g.loot.src).toBe('run');
        expect(r.mode).toBe('loot');
        ticks(g, WIN / 2);
        expect(r.mode).toBe('loot');
        const won = g.loot.rows.find((x) => x.kind === 'item' && x.won);
        g.dispatch({ type: 'lootAll' });
        g.step();
        // (Off the loot the group goes on: the way, or, a node being cleared pull after pull, a break or a breath before the next pull.)
        expect(['move', 'rest', 'wait']).toContain(r.mode);
        if (won?.kind === 'item') {
          expect(r.won).toContain(won.it);
          seen = true;
        }
      }
    }
    expect(seen).toBe(true);
  });

  it('a boss’s window and its rolls: the run waits for both', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
    const r = (g.run = createRun(g, dj('dungeon:36'), 303, [meMate(g, 'dps')], false));
    g.mode = 'dungeon';
    const i = r.map.route.findIndex((n) => n.t === 'boss');
    r.i = i;
    easyFight(g, r.map.route[i]);
    runUntil(g, () => r.mode !== 'fight', MIN);
    expect(r.mode).toBe('loot');
    expect(g.rolls.length).toBeGreaterThan(0);
    // A window of its own (put there by hand if the boss left the hero nothing to pick up), taken: the rolls still hold the group.
    g.loot ??= { id: g.nextId(), name: 'Boss', src: 'run', rows: [{ kind: 'coins', copper: 1 }], t: 0, dur: WIN };
    g.dispatch({ type: 'lootAll' });
    g.step();
    expect(r.mode).toBe('loot');
    for (const roll of g.rolls) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    runUntil(g, () => r.mode !== 'loot', MIN);
    // (Off the loot the group goes on: the way, or, a node being cleared pull after pull, a break or a breath before the next pull.)
    expect(['move', 'rest', 'wait']).toContain(r.mode);
  });
});

describe('the pace, the replay, the save and the pilot', () => {
  it('a fight nobody loots costs the window less the walk it skips (nothing, now that the walk is longer than the window)', () => {
    const until = (pilot: 'wait' | 'take') => {
      const g = heroGame(11);
      g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
      runUntil(g, () => g.zone.phase === 'die');
      g.group[0].hp = 100;
      g.group[0].mana = 100;
      let t = 0;
      for (; g.zone.phase !== 'come'; t += CONFIG.tickMs) {
        autopilot(g, { loot: pilot });
        g.step();
      }
      return t;
    };
    expect(until('wait') - until('take')).toBe(Math.max(0, WIN - CONFIG.zone.pace.waitMs));
  });

  it('replays the clicks, « Tout ramasser » and the rule from the journal', () => {
    const init = { seed: 12, content: COINED, save: trainedSave(COINED, { name: 'Testeur', race: 'humain', cls: 'Guerrier' as ClassId }) };
    const g = new Game(init);
    let piles = 0;
    let last = 0;
    for (let t = 0; t < 4 * MIN; t += CONFIG.tickMs) {
      if (g.loot && g.loot.id !== last) {
        last = g.loot.id;
        piles++;
        if (piles === 1) g.dispatch({ type: 'loot', i: 0 });
        if (piles === 2) g.dispatch({ type: 'lootAll' });
        if (piles === 3) g.dispatch({ type: 'setLootPolicy', policy: 'manual' });
      }
      g.step();
    }
    expect(piles).toBeGreaterThan(3);
    const types = g.journal.map((j) => j.cmd.type);
    expect(types).toEqual(expect.arrayContaining(['loot', 'lootAll', 'setLootPolicy']));
    expect(fingerprint(replay(init, g.journal, g.tick))).toBe(fingerprint(g));
  });

  it('the save keeps the window and the group at the corpse; a reload goes on from there; a broken one is the road', () => {
    const g = heroGame(13);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    toLoot(g);
    ticks(g, 500);
    g.dispatch({ type: 'setLootPolicy', policy: 'keep' });
    const pile = g.loot!;
    const raw = JSON.parse(JSON.stringify(toSave(g.player, outingSave(g))));
    const s = sanitizeV4(raw, defaultSave(COINED), COINED);
    expect(s.outing).toMatchObject({ state: 'loot', t: pile.t, at: g.zone.outing });
    expect(s.outing!.loot!.rows).toHaveLength(pile.rows.length);
    expect(s.settings.lootPolicy).toBe('keep');
    const h = new Game({ seed: 99, content: COINED, save: s });
    expect(h.zone.phase).toBe('loot');
    // A template's stack size isn't saved: it is looked up by its id.
    expect(h.loot!.rows).toEqual(pile.rows.map((r) => (r.kind === 'item' ? { ...r, it: { ...r.it, stack: undefined } } : r)));
    expect([h.loot!.name, h.loot!.t, h.loot!.dur]).toEqual([pile.name, pile.t, WIN]);
    expect(h.zone.outing).toBe(g.zone.outing);
    expect(h.settings.lootPolicy).toBe('keep');
    // Its time runs on from there.
    ticks(h, WIN - pile.t + CONFIG.tickMs);
    expect(h.loot).toBeNull();
    expect(h.zone.phase).not.toBe('loot');
    // A broken window: none, and the group walks on (the step was counted).
    for (const loot of [{ name: 3 }, { name: 'Loup', rows: [{ kind: 'item', it: { quality: 'blue' } }, { kind: 'coins', copper: -4 }] }, 'x']) {
      const bad = sanitizeV4({ ...raw, outing: { ...raw.outing, loot } }, defaultSave(COINED), COINED);
      expect(bad.outing!.loot, JSON.stringify(loot)).toBeNull();
      expect(new Game({ seed: 99, content: COINED, save: bad }).zone.phase).toBe('wait');
    }
    // Its rows sanitized: whole copper, counts in range, at most 16.
    const many = { name: 'Coffre', src: 'chest', rows: [{ kind: 'coins', copper: 12.6 }, ...Array.from({ length: 30 }, () => ({ kind: 'item', it: trash('Croc'), count: 1e9, won: 'yes' }))] };
    const ok = sanitizeV4({ ...raw, outing: { ...raw.outing, loot: many } }, defaultSave(COINED), COINED).outing!.loot!;
    expect(ok.rows).toHaveLength(16);
    expect(ok.rows[0]).toEqual({ kind: 'coins', copper: 13 });
    expect(ok.rows[1]).toMatchObject({ kind: 'item', count: CONFIG.bag.maxCount });
    expect('won' in ok.rows[1]).toBe(false);
    expect(ok.src).toBe('chest');
  });

  it('the pilot: « Tout ramasser » the tick a window opens (take), else its time runs out under the rule (the default)', () => {
    const take = heroGame(14);
    runUntil(take, () => !!take.loot);
    simulate(take, CONFIG.tickMs, { loot: 'take' });
    expect(take.loot).toBeNull();
    expect(take.journal.at(-1)?.cmd).toEqual({ type: 'lootAll' });
    const idle = heroGame(14);
    runUntil(idle, () => !!idle.loot);
    simulate(idle, WIN - 2 * CONFIG.tickMs, {});
    expect(idle.loot).not.toBeNull();
    simulate(idle, 3 * CONFIG.tickMs, {});
    expect(idle.loot).toBeNull();
    expect(idle.journal.some((j) => j.cmd.type === 'lootAll')).toBe(false);
  });
});

describe('the materials of the professions', () => {
  const ore = (): Item => ({ ...CONTENT.items['item:2770'], id: 'item:2770' }) as Item;

  it('« Seulement l’utile » keeps a node’s or a skinned corpse’s pile whole, and leaves the same junk on a kill', () => {
    for (const [src, kept] of [['node', true], ['skin', true], ['kill', false]] as const) {
      const g = heroGame(1, 'Guerrier');
      g.settings.lootPolicy = 'keep';
      expect(openLoot(g, 'Copper Vein', src, 0, [{ it: ore(), count: 3 }])).toBe(true);
      settleLoot(g);
      expect(g.player.bag.some((i) => i.name === 'Copper Ore'), src).toBe(kept);
      expect(g.loot).toBeNull();
    }
  });

  it('the pile’s source is kept in the save', () => {
    const g = heroGame(1, 'Guerrier');
    openLoot(g, 'Copper Vein', 'node', 0, [{ it: ore(), count: 3 }]);
    expect(lootSave(g.loot!)).toMatchObject({ name: 'Copper Vein', src: 'node' });
    g.loot!.src = 'skin';
    expect(lootSave(g.loot!).src).toBe('skin');
  });
});
