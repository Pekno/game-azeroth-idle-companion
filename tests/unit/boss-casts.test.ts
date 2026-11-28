import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { loadBossLists, type BossCtx } from '../../tools/import-cmangos/boss-lists.ts';
import { eventAiCasts, eventAiModes, eventAiStartPhases } from '../../tools/import-cmangos/eventai.ts';
import type { SpellDef } from '../../src/content/types.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';

/*
 * The importer's two new sources of a boss's casts, on synthetic rows: EventAI (creature_ai_scripts) event by event, and the
 * written lists (tools/import-cmangos/bosses/*.json) with every check their loader makes.
 */

const AI_COLUMNS = ['id', 'creature_id', 'event_type', 'event_inverse_phase_mask', 'event_chance', 'event_flags', 'event_param1', 'event_param2', 'event_param3', 'event_param4', 'event_param5', 'event_param6',
  'action1_type', 'action1_param1', 'action1_param2', 'action1_param3', 'action2_type', 'action2_param1', 'action2_param2', 'action2_param3', 'action3_type', 'action3_param1', 'action3_param2', 'action3_param3', 'comment'];

interface Row {
  id?: number;
  type: number;
  flags?: number;
  chance?: number;
  mask?: number;
  p?: number[];
  cast?: [spell: number, target?: number, flags?: number];
  cast2?: [spell: number, target?: number, flags?: number];
  /** A non-cast action in the first slot: [type, param1, param2]. */
  act?: [type: number, p1: number, p2?: number];
  /** The creature the row belongs to. */
  who?: number;
}
let nextId = 1;
const aiTable = (rows: Row[]): Cols =>
  new Cols({
    columns: AI_COLUMNS,
    rows: rows.map((r): Value[] => {
      const p = r.p ?? [];
      const a = (c?: [number, number?, number?]): Value[] => (c ? [11, c[0], c[1] ?? 0, c[2] ?? 0] : [0, 0, 0, 0]);
      return [r.id ?? nextId++, r.who ?? 1000, r.type, r.mask ?? 0, r.chance ?? 100, r.flags ?? 0, p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 0, p[4] ?? 0, p[5] ?? 0, ...(r.act ? [r.act[0], r.act[1], r.act[2] ?? 0, 0] : a(r.cast)), ...a(r.cast2), 0, 0, 0, 0, ''];
    }),
  });

const def = (id: number, effect: 'aura' | 'damage', target = 'self'): SpellDef =>
  ({ id, name: `s${id}`, effects: [effect === 'aura' ? { kind: 'aura', aura: 'stat', target, min: 1, max: 1, perLevel: 0 } : { kind: 'damage', school: 'fire', min: 1, max: 1, perLevel: 0 }] }) as unknown as SpellDef;
const SPELLS: Record<number, SpellDef | null> = { 1: def(1, 'damage'), 2: def(2, 'damage'), 3: def(3, 'aura'), 4: def(4, 'aura', 'enemy'), 5: null };
const lookup = (id: number) => (id in SPELLS ? SPELLS[id] : undefined);
const run = (rows: Row[], startPhase?: (entry: number) => number | null | undefined) => eventAiCasts(aiTable(rows), new Set([1000]), lookup, startPhase).get(1000)!;

describe('EventAI casts of a boss', () => {
  it('turns a timer in combat into a timed cast, repeating with the flag, once without', () => {
    expect(run([{ type: 0, flags: 1, p: [5000, 10000, 20000, 25000], cast: [1, 1] }]).casts).toEqual([{ spell: 1, initial: [5000, 10000], repeat: [20000, 25000], weight: 0, target: 'victim' }]);
    expect(run([{ type: 0, flags: 0, p: [5000, 10000, 20000, 25000], cast: [1, 1] }]).casts).toEqual([{ spell: 1, initial: [5000, 10000], repeat: [0, 0], weight: 0, target: 'victim', once: true }]);
  });

  it('turns a target-in-range event with MinDist 0 into a timed cast from the pull (near when MaxDist is short), and keeps one with a minimum distance as a cast at range', () => {
    const r = run([{ type: 9, flags: 1, p: [0, 5, 6000, 9000], cast: [1, 1] }, { type: 9, flags: 1, p: [8, 40, 6000, 9000], cast: [2, 1] }, { type: 9, flags: 1, p: [0, 40, 6000, 9000], cast: [1, 1] }]);
    expect(r.casts).toEqual([
      { spell: 1, initial: [0, 0], repeat: [6000, 9000], weight: 0, target: 'victim', near: true },
      { spell: 2, initial: [0, 0], repeat: [6000, 9000], weight: 0, target: 'victim', mode: 'ranged' },
      { spell: 1, initial: [0, 0], repeat: [6000, 9000], weight: 0, target: 'victim' },
    ]);
    expect(r.left).toEqual([]);
  });

  it('reads the event flags 0x100 and 0x200 as the stance, the cast flags 0x02 and 0x04 as free, and 0x100 as the main spell', () => {
    const r = run([
      { type: 0, flags: 1 | 0x100, p: [0, 0, 3600, 4800], cast: [1, 1, 0x100] },
      { type: 0, flags: 1 | 0x200, p: [0, 0, 5000, 10000], cast: [1, 1] },
      { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [2, 1, 0x02] },
      { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [2, 1, 0x04] },
      { type: 4, cast: [1, 1, 0x100 | 0x02] },
    ]);
    expect(r.casts.map((c) => [c.spell, c.mode, c.free])).toEqual([[1, 'ranged', undefined], [1, 'melee', undefined], [2, undefined, true], [2, undefined, true], [1, undefined, true]]);
    expect(r.main).toEqual([1]);
    expect(r.mainLost).toEqual([]);
  });

  it('reports a main spell it cannot keep', () => {
    const r = run([{ type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [99, 1, 0x100] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [5, 1, 0x100] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [5, 1] }]);
    expect(r.main).toEqual([]);
    expect(r.mainLost).toEqual([99, 5]);
  });

  it('turns a life range into a cast with hp [min, max]', () => {
    expect(run([{ type: 2, flags: 1, p: [20, 0, 10000, 10000], cast: [1, 0] }]).casts).toEqual([{ spell: 1, initial: [0, 0], repeat: [10000, 10000], weight: 0, target: 'self', hp: [0, 20] }]);
  });

  it('turns the aggro into a cast once, at the pull, on the one who pulled', () => {
    expect(run([{ type: 4, cast: [1, 6] }]).casts).toEqual([{ spell: 1, initial: [0, 0], repeat: [0, 0], weight: 0, target: 'victim', once: true }]);
  });

  it('keeps a spawn or out-of-combat event only for a buff on itself', () => {
    const r = run([{ type: 11, cast: [3, 0] }, { type: 1, flags: 1, p: [1000, 2000, 5000, 5000], cast: [3, 0] }, { type: 11, cast: [1, 0] }, { type: 11, cast: [4, 0] }]);
    expect(r.casts).toEqual([
      { spell: 3, initial: [0, 0], repeat: [0, 0], weight: 0, target: 'self', once: true },
      { spell: 3, initial: [0, 0], repeat: [0, 0], weight: 0, target: 'self', once: true },
    ]);
    expect(r.left).toEqual([{ reason: 'event 11 that is not a buff on itself', type: 11 }, { reason: 'event 11 that is not a buff on itself', type: 11 }]);
  });

  it('counts the other events by type, and a spell that models nothing', () => {
    const r = run([{ type: 6, cast: [1, 1] }, { type: 5, cast: [1, 1] }, { type: 6, cast: [2, 1] }, { type: 0, flags: 1, p: [0, 0, 1, 1], cast: [5, 1] }, { type: 0, flags: 1, p: [0, 0, 1, 1], cast: [99, 1] }]);
    expect(r.casts).toEqual([]);
    expect(r.left.map((l) => [l.type, l.reason])).toEqual([[6, 'event 6'], [5, 'event 5'], [6, 'event 6'], [0, 'a spell that models nothing the fight plays'], [0, 'a spell the dump lacks']]);
  });

  it('reads the cast flags and targets: aura missing, a random target, the second on threat, and a cast target the game lacks', () => {
    const r = run([{ type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 4, 32] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 2] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 7] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 1, 16] }]);
    expect(r.casts.map((c) => [c.target, c.ifMissing])).toEqual([['random', true], ['other', undefined], ['self', undefined]]);
    expect(r.left).toEqual([{ reason: 'cast target 7', type: 0 }]);
  });

  it('turns a chance into availability for a once event, and into a chance per firing (`fire`) on a repeating one', () => {
    const r = run([{ type: 4, chance: 40, cast: [1, 1] }, { type: 0, flags: 1, chance: 40, p: [0, 0, 5000, 5000], cast: [1, 1] }, { type: 0, flags: 0, chance: 30, p: [0, 0, 5000, 5000], cast: [1, 1] }]);
    expect(r.casts).toEqual([
      { spell: 1, initial: [0, 0], repeat: [0, 0], weight: 0, availability: 40, target: 'victim', once: true },
      { spell: 1, initial: [0, 0], repeat: [5000, 5000], weight: 0, fire: 40, target: 'victim' },
      { spell: 1, initial: [0, 0], repeat: [0, 0], weight: 0, availability: 30, target: 'victim', once: true },
    ]);
    expect(r.left).toEqual([]);
  });

  it('reads the victim’s and its own life and mana: events 3, 12 (an execute) and 13 (the victim casting)', () => {
    const r = run([
      { type: 3, flags: 1, p: [30, 0, 8000, 9000], cast: [1, 0] },
      { type: 12, flags: 1, p: [20, 0, 5000, 6000], cast: [1, 1] },
      { type: 13, flags: 1, p: [11000, 15000], cast: [2, 1] },
    ]);
    expect(r.casts).toEqual([
      { spell: 1, initial: [0, 0], repeat: [8000, 9000], weight: 0, target: 'self', mana: [0, 30] },
      { spell: 1, initial: [0, 0], repeat: [5000, 6000], weight: 0, target: 'victim', targetHp: [0, 20] },
      { spell: 2, initial: [0, 0], repeat: [11000, 15000], weight: 0, target: 'victim', whenCasting: true },
    ]);
    expect(r.kept).toEqual([3, 12, 13]);
  });

  it('reads a hurt friend (event 14, points or percent; the event’s target 12 is the friend) and a friend without a buff (event 16)', () => {
    const r = run([
      { type: 14, flags: 1, p: [500, 30, 4000, 8000, 0], cast: [1, 12] },
      { type: 14, flags: 1, p: [40, 30, 4000, 8000, 1], cast: [2, 6] },
      { type: 16, flags: 1, p: [3, 30, 10000, 20000, 0], cast: [3, 12] },
      { type: 16, flags: 1, p: [3, 30, 10000, 20000, 2], cast: [3, 12] },
      { type: 16, flags: 1, p: [4, 30, 10000, 20000, 0], cast: [3, 12] },
    ]);
    expect(r.casts).toEqual([
      { spell: 1, initial: [0, 0], repeat: [4000, 8000], weight: 0, target: 'ally', allyHurt: { missing: 500 } },
      { spell: 2, initial: [0, 0], repeat: [4000, 8000], weight: 0, target: 'ally', allyHurt: { missing: 40, percent: true } },
      { spell: 3, initial: [0, 0], repeat: [10000, 20000], weight: 0, target: 'ally', ifMissing: true },
    ]);
    expect(r.left.map((l) => l.reason)).toEqual(["a friend's buff checked out of combat only", 'event 16 checks the aura of another spell']);
  });

  it('keeps an aura missing on itself (event 27) when it is the cast’s own, the facing event only in front, and leaves the dispel out', () => {
    const r = run([
      { type: 27, flags: 1, p: [3, 1, 15000, 30000], cast: [3, 0] },
      { type: 27, flags: 1, p: [4, 1, 15000, 30000], cast: [3, 0] },
      { type: 33, flags: 1, p: [1, 0, 13000, 24000], cast: [1, 1] },
      { type: 33, flags: 1, p: [0, 0, 5000, 9000], cast: [1, 1] },
      { type: 15, flags: 1, p: [0, 30, 0, 0], cast: [1, 12] },
    ]);
    expect(r.casts).toEqual([
      { spell: 3, initial: [0, 0], repeat: [15000, 30000], weight: 0, target: 'self', ifMissing: true },
      { spell: 1, initial: [0, 0], repeat: [13000, 24000], weight: 0, target: 'victim' },
    ]);
    expect(r.left.map((l) => [l.type, l.reason])).toEqual([[27, 'event 27 checks the aura of another spell'], [33, 'behind the victim (the party faces its foe)'], [15, 'a friend to dispel (creatures carry no dispellable crowd control in the fight)']]);
  });

  it('leaves a row masked in the phase the creature starts in out, when a phase is given (a boss is read in any phase)', () => {
    const rows: Row[] = [{ type: 0, flags: 1, mask: 1, p: [0, 0, 5000, 5000], cast: [1, 1] }, { type: 0, flags: 1, mask: 2, p: [0, 0, 5000, 5000], cast: [2, 1] }];
    expect(run(rows).casts.map((c) => c.spell)).toEqual([1, 2]);
    expect(run(rows, () => 0).casts.map((c) => c.spell)).toEqual([2]);
    expect(run(rows, () => 1).casts.map((c) => c.spell)).toEqual([1]);
    expect(run(rows, () => null).casts.map((c) => c.spell)).toEqual([1, 2]);
    expect(run(rows, () => 0).left).toEqual([{ reason: 'masked in the first phase (waits for a phase change)', type: 0 }]);
  });

  it('knows the phase a creature starts in: a SET_PHASE on its aggro or spawn, none when random or stepped', () => {
    const t = aiTable([
      { who: 1, type: 4, act: [22, 2] },
      { who: 2, type: 11, act: [30, 1] },
      { who: 3, type: 4, act: [23, 1] },
      { who: 4, type: 0, act: [22, 2] },
    ]);
    const m = eventAiStartPhases(t, new Set([1, 2, 3, 4, 5]));
    expect([m.get(1), m.get(2), m.get(3), m.get(4), m.get(5)]).toEqual([2, null, null, undefined, undefined]);
  });

  it('leaves a cast flag the fight cannot play out: the target casts it on the caster (0x80), only a casting target (0x800)', () => {
    const r = run([{ type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 1, 0x800] }, { type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 1, 0x80] }]);
    expect(r.casts).toEqual([]);
    expect(r.left.map((l) => l.type)).toEqual([-1, -1]);
  });

  it('gives one cast per action, a group when the event runs one of them, and flags a phase mask', () => {
    const r = run([{ type: 0, flags: 1 | 0x20, mask: 6, id: 77, p: [0, 0, 5000, 5000], cast: [1, 1], cast2: [2, 1] }]);
    expect(r.casts.map((c) => [c.spell, c.pick])).toEqual([[1, 'event77'], [2, 'event77']]);
    expect(r.phaseMask).toBe(true);
    expect(run([{ type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 1], cast2: [2, 1] }]).casts.map((c) => c.pick)).toEqual([undefined, undefined]);
  });
});

/* ---------- the written lists ---------- */

const SPELL_NAMES: Record<number, string> = { 19702: 'Impending Doom', 19703: "Lucifron's Curse", 12345: 'Nothing' };
const ctx: BossCtx = {
  isBoss: (e) => e === 12118 || e === 11982,
  creatureName: (e) => ({ 12118: 'Lucifron', 11982: 'Magmadar' })[e],
  spellName: (id) => SPELL_NAMES[id],
  fights: (id) => id !== 12345,
};
const cast = (o: Record<string, unknown> = {}) => ({ spell: 19702, name: 'Impending Doom', initial: [5000, 10000], repeat: [20000, 25000], target: 'self', ...o });
const boss = (o: Record<string, unknown> = {}) => ({ entry: 12118, name: 'Lucifron', source: 'x', casts: [cast()], left: [], ...o });
const file = (name: string, ...bosses: unknown[]) => ({ file: name, data: { instance: 'Molten Core', bosses } });
const fails = (...files: ReturnType<typeof file>[]): string[] => {
  const out: string[] = [];
  loadBossLists(files, ctx, (m) => out.push(m));
  return out;
};

describe('the written boss lists', () => {
  it('load a boss with its defaults: weight 0, availability absent, the repeat of a once cast zero', () => {
    const m = loadBossLists([file('mc.json', boss({ casts: [cast(), cast({ spell: 19703, name: "Lucifron's Curse", once: true, repeat: undefined, weight: 2, availability: 50, hp: [0, 20], pick: 'a', ifMissing: true })] }))], ctx, (e) => { throw new Error(e); });
    expect(m.get(12118)!.casts).toEqual([
      { spell: 19702, initial: [5000, 10000], repeat: [20000, 25000], weight: 0, target: 'self' },
      { spell: 19703, initial: [5000, 10000], repeat: [0, 0], weight: 2, availability: 50, target: 'self', pick: 'a', hp: [0, 20], once: true, ifMissing: true },
    ]);
  });

  it('load a silent boss with its reason', () => {
    const m = loadBossLists([file('mc.json', boss({ casts: undefined, silent: 'he only melees' }))], ctx, (e) => { throw new Error(e); });
    expect(m.get(12118)).toMatchObject({ casts: null, silent: 'he only melees' });
  });

  it('name the file, the boss and the cast in every error', () => {
    expect(fails(file('a.json', boss({ entry: 999 })))).toEqual(['a.json: boss 999 Lucifron: not a boss of a dungeon or a raid of the world']);
    expect(fails(file('a.json', boss({ name: 'Lucifer' })))).toEqual(['a.json: boss 12118 Lucifer: the creature\'s name in the dump is "Lucifron"']);
    expect(fails(file('a.json', boss({ casts: [cast({ spell: 424242 })] })))).toEqual(['a.json: boss 12118 Lucifron: cast 424242 Impending Doom: the spell is not in spell_template']);
    expect(fails(file('a.json', boss({ casts: [cast({ name: 'Impending Dooom' })] })))).toEqual(['a.json: boss 12118 Lucifron: cast 19702 Impending Dooom: its name is "Impending Dooom", the dump\'s is "Impending Doom"']);
    expect(fails(file('a.json', boss({ casts: [cast({ spell: 12345, name: 'Nothing' })] })))).toEqual(['a.json: boss 12118 Lucifron: cast 12345 Nothing: the spell parses to no effect the fight plays: move it to "left"']);
  });

  it('refuse an entry in two files, and report every failure of every file in one pass', () => {
    const out = fails(file('a.json', boss(), boss({ entry: 11982, name: 'Magmadar', casts: [cast({ target: 'nobody' }), cast({ repeat: undefined })] })), file('b.json', boss()));
    expect(out).toHaveLength(3);
    expect(out[0]).toMatch(/^a\.json: boss 11982 Magmadar: cast 19702 Impending Doom: unknown target "nobody"/);
    expect(out[1]).toMatch(/^a\.json: boss 11982 Magmadar: cast 19702 Impending Doom: expected repeat/);
    expect(out[2]).toBe('b.json: boss 12118 Lucifron: already listed in a.json');
  });

  it('check ranges, weights, availability, hp and the cast / silent choice', () => {
    const bad = (o: Record<string, unknown>) => fails(file('a.json', boss({ casts: [cast(o)] })))[0] ?? '';
    expect(bad({ initial: [10, 5] })).toMatch(/expected initial/);
    expect(bad({ weight: -1 })).toMatch(/weight/);
    expect(bad({ availability: 0 })).toMatch(/availability/);
    expect(bad({ hp: [0, 120] })).toMatch(/hp/);
    expect(bad({ pick: '' })).toMatch(/pick/);
    expect(fails(file('a.json', boss({ casts: [] })))[0]).toMatch(/non-empty list/);
    expect(fails(file('a.json', boss({ silent: 'why' })))[0]).toMatch(/either "casts" \(non-empty\) or "silent"/);
  });

  it('throw at the first failure when the callback does, and drop only the failing cast when it does not', () => {
    expect(() => loadBossLists([file('a.json', boss({ casts: [cast({ spell: 424242 }), cast()] }))], ctx, (m) => { throw new Error(m); })).toThrow(/cast 424242/);
    const m = loadBossLists([file('a.json', boss({ casts: [cast({ spell: 424242 }), cast()] }))], ctx, () => {});
    expect(m.get(12118)!.casts).toHaveLength(1);
  });
});

/* ---------- the stance and the flight ---------- */

describe('EventAI modes (action 57 and 25)', () => {
  const modes = (rows: Row[]) => eventAiModes(aiTable(rows), new Set([1000])).get(1000);

  it('reads the ranged mode on the aggro or the spawn: the type and the chase distance', () => {
    expect(modes([{ type: 4, act: [57, 2, 35] }])?.ranged).toEqual({ type: 2, chase: 35 });
    expect(modes([{ type: 11, act: [57, 2, 25] }])?.ranged).toEqual({ type: 2, chase: 25 });
    expect(modes([{ type: 0, flags: 0x400, act: [57, 1, 8] }])?.ranged).toEqual({ type: 1, chase: 8 });
  });

  it('reads a (0, 0) on the life event as the life under which it is back in melee for good, wherever the row sits', () => {
    const mode = { type: 4, act: [57, 2, 35] } as Row;
    const back = { type: 2, flags: 1, p: [30, 0, 0, 0], act: [57, 0, 0] } as Row;
    expect(modes([mode, back])?.ranged).toEqual({ type: 2, chase: 35, meleeBelow: 30 });
    expect(modes([back, mode])?.ranged).toEqual({ type: 2, chase: 35, meleeBelow: 30 });
    expect(modes([back])?.ranged).toBeUndefined();
    expect(modes([back])?.left).toEqual(['back to melee with no ranged mode']);
  });

  it('keeps type 3 (never melee) as it is, and reports a second mode row and a (0, 0) outside the life event', () => {
    expect(modes([{ type: 4, act: [57, 3, 20] }])?.ranged).toEqual({ type: 3, chase: 20 });
    const r = modes([{ type: 4, act: [57, 2, 35] }, { type: 0, p: [0, 50, 5500, 5500], act: [57, 1, 35] }, { type: 0, p: [0, 50, 5500, 5500], act: [57, 0, 0] }]);
    expect(r?.ranged).toEqual({ type: 2, chase: 35 });
    expect(r?.left).toEqual(['a second ranged mode', 'back to melee on event 0']);
  });

  it('reads the flee at the life of the life event, and reports a flee on any other event', () => {
    expect(modes([{ type: 2, p: [15, 0, 0, 0], act: [25, 0] }])?.flee).toBe(15);
    expect(modes([{ type: 2, p: [30, 0, 0, 0], act: [25, 0] }, { type: 2, p: [15, 0, 0, 0], act: [25, 0] }])?.flee).toBe(30);
    const r = modes([{ type: 0, p: [4000, 4000, 0, 0], act: [25, 0] }]);
    expect(r?.flee).toBeUndefined();
    expect(r?.left).toEqual(['flee on event 0']);
  });

  it('says nothing of a creature with neither, nor of another creature', () => {
    expect(modes([{ type: 0, flags: 1, p: [0, 0, 5000, 5000], cast: [1, 1] }])).toBeUndefined();
    expect(eventAiModes(aiTable([{ who: 7, type: 4, act: [57, 2, 35] }]), new Set([1000])).size).toBe(0);
  });
});
