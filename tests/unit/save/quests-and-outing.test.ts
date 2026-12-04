import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from '../helpers/content.ts';
import { dollOf } from '../helpers/gear.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { petOf, revivePet } from '../../../src/sim/pet.ts';
import { outingSave } from '../../../src/sim/resume.ts';
import type { ClassId } from '../../../src/sim/types.ts';
import { DEFAULTS } from './shared.ts';

describe('the outing’s states in the save', () => {
  it('knows every state, fallen included, and falls back to the road for the rest', () => {
    const state = (v: string) => sanitizeV4({ outing: { zone: 'zone:12', plans: [], track: [{ kind: 'fight' }], at: 0, state: v } }, DEFAULTS).outing!.state;
    for (const s of ['road', 'rest', 'dead', 'inn', 'travel', 'loot', 'fallen', 'mourn']) expect(state(s)).toBe(s);
    expect(state('asleep')).toBe('road');
  });
});

describe('the death recap and the release in the outing (2026-12-04, no bump)', () => {
  const outing = (extra: object) => ({ zone: 'zone:12', plans: [], track: [{ kind: 'fight' }], at: 0, state: 'mourn', ...extra });
  const read = (extra: object) => sanitizeV4({ outing: outing(extra) }, DEFAULTS).outing!;
  const hit = { ago: 120.4, by: 'Loup', spell: 'Morsure', amount: 30, over: 2, left: 0 };

  it('keeps a good recap and a true released, whole numbers, names cut', () => {
    expect(read({ released: true }).released).toBe(true);
    expect(read({ released: 'yes' }).released).toBeUndefined();
    expect(read({ recap: { max: 100, hits: [hit, { ...hit, by: 'x'.repeat(200) }] } }).recap).toEqual({ max: 100, hits: [{ ...hit, ago: 120 }, { ...hit, ago: 120, by: 'x'.repeat(80) }] });
    const many = Array.from({ length: 40 }, () => hit);
    expect(read({ recap: { max: 100, hits: many } }).recap!.hits).toHaveLength(CONFIG.zone.death.recapMax);
  });

  it('drops a bad one', () => {
    for (const recap of [null, 3, {}, { max: 0, hits: [] }, { max: NaN, hits: [] }, { max: 'x', hits: [] }, { max: 100, hits: 'x' }]) expect(read({ recap }).recap).toBeUndefined();
  });
});

describe('the quests done and given up (v120, no version bump)', () => {
  it('round-trip; whole entries once each, the done ones sorted, the given up in order and never done too; garbage dropped', () => {
    expect(DEFAULTS.questsDone).toEqual([]);
    expect(DEFAULTS.questsGiven).toEqual([]);
    const s = sanitizeV4({ ...DEFAULTS, questsDone: [783, 5, 8, 5, -1, 2.5, 'x', null, 0, 1e9], questsGiven: [9, 8, 7, 9, 'y', 3.5, -2] }, DEFAULTS);
    expect(s.questsDone).toEqual([5, 8, 783]);
    expect(s.questsGiven).toEqual([9, 7]);
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    expect(g.player.questsDone).toEqual([5, 8, 783]);
    expect(g.player.questsGiven).toEqual([9, 7]);
    const back = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(back.questsDone).toEqual([5, 8, 783]);
    expect(back.questsGiven).toEqual([9, 7]);
    // Not lists: empty.
    const bad = sanitizeV4({ ...DEFAULTS, questsDone: 'a', questsGiven: { 0: 1 } }, DEFAULTS);
    expect([bad.questsDone, bad.questsGiven]).toEqual([[], []]);
    // The lists are bounded.
    const many = Array.from({ length: 30_000 }, (_, i) => i + 1);
    expect(sanitizeV4({ ...DEFAULTS, questsDone: many }, DEFAULTS).questsDone.length).toBeLessThanOrEqual(20_000);
    // An older v4 save, with the zones' pointers instead (nothing was live): they are dropped, the quests start over.
    const old: Record<string, unknown> = { ...DEFAULTS, zoneQuests: { 'zone:14': 5 }, zoneFailed: { 'zone:14': [1] } };
    delete old.questsDone;
    delete old.questsGiven;
    const loaded = sanitizeV4(old, DEFAULTS);
    expect([loaded.questsDone, loaded.questsGiven]).toEqual([[], []]);
    expect('zoneQuests' in loaded).toBe(false);
  });
});

describe('the posture in effect and a fallen demon (2026-11-16, no version bump)', () => {
  const hero = (cls: ClassId, level: number, over: Partial<SaveV4> = {}): Game => {
    const g = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls }), level, equipment: dollOf(CONTENT, cls, level, 'blue'), ...over } });
    g.settings.invitePolicy = 'none';
    g.takeEvents();
    return g;
  };
  /** What the page does: the save written, read back (sanitized), and a new session started from it. */
  const reload = (g: Game): Game => {
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), DEFAULTS, CONTENT);
    const back = new Game({ content: CONTENT, seed: 6, save: s });
    return back;
  };
  const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
  const until = (g: Game, done: () => boolean, max = 3 * 60_000): void => {
    for (let t = 0; !done(); t += CONFIG.tickMs) {
      if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
      g.step();
    }
  };
  const outing = (extra: object) => ({ zone: 'zone:12', plans: [], track: [{ kind: 'fight' }], at: 0, state: 'road', ...extra });

  it('are sanitized field by field: a line (or none), a true flag; anything else is missing', () => {
    const read = (extra: object) => sanitizeV4({ outing: outing(extra) }, DEFAULTS).outing!;
    expect(read({ posture: 'Cat Form', demonGone: true })).toMatchObject({ posture: 'Cat Form', demonGone: true });
    expect(read({ posture: null })).toHaveProperty('posture', null);
    for (const bad of [{ posture: 3 }, { posture: '' }, { posture: 'x'.repeat(61) }, { posture: {} }, { demonGone: 'yes' }, { demonGone: false }, {}]) {
      const o = read(bad);
      expect(o.posture).toBeUndefined();
      expect(o.demonGone).toBeUndefined();
    }
  });

  it('the posture in effect is saved, not the wanted one: a stance picked and not cast yet is cast again at load, with no line in the chat', () => {
    const g = hero('Guerrier', 30);
    expect(g.zone.posture).toBe('Battle Stance');
    g.dispatch({ type: 'setPosture', line: 'Defensive Stance' });
    expect(g.zone.cast).toMatchObject({ line: 'Defensive Stance', why: 'pick' });
    const saved = outingSave(g);
    expect(saved.posture).toBe('Battle Stance');
    const back = reload(g);
    expect(back.player.posture).toBe('Defensive Stance');
    // In effect: the one saved; the pick waits as a cast, quietly.
    expect(back.zone.posture).toBe('Battle Stance');
    expect(back.zone.cast).toMatchObject({ line: 'Defensive Stance', why: 'pick' });
    expect(said(back).filter((l) => /Defensive|défensive/i.test(l))).toEqual([]);
    until(back, () => back.zone.posture === 'Defensive Stance');
    expect(back.zone.cast).toBeNull();
  });

  it('a posture with nothing pending is simply in effect again; one pinned to none is none', () => {
    const g = hero('Mage', 40);
    g.player.posture = 'Mage Armor';
    g.zone.posture = 'Mage Armor';
    const back = reload(g);
    expect(back.zone.posture).toBe('Mage Armor');
    expect(back.zone.cast).toBeNull();
    const none = hero('Mage', 40, { posture: 'none' });
    expect(none.zone.posture).toBeNull();
    expect(reload(none).zone.posture).toBeNull();
  });

  it('an old save without the fields loads as before: the wanted posture, in effect at once; a bad one is ignored', () => {
    const g = hero('Guerrier', 20);
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player, outingSave(g)))), DEFAULTS, CONTENT);
    delete s.outing!.posture;
    delete s.outing!.demonGone;
    const old = new Game({ content: CONTENT, seed: 6, save: s });
    expect(old.zone.posture).toBe('Battle Stance');
    expect(old.zone.cast).toBeNull();
    // (A druid's form on a warrior, a stance he has not learned: the wanted one.)
    for (const posture of ['Cat Form', 'Berserker Stance']) {
      const bad = new Game({ content: CONTENT, seed: 6, save: { ...s, outing: { ...s.outing!, posture } } });
      expect(bad.zone.posture).toBe('Battle Stance');
    }
  });

  it('a demon fallen and waiting is saved: no demon at load, its summon cast again with no line in the chat', () => {
    const g = hero('Démoniste', 30);
    const pet = petOf(g)!;
    expect(pet).toBeTruthy();
    pet.hp = 0;
    revivePet(g);
    expect(g.zone.demonGone).toBe(true);
    expect(g.zone.cast).toMatchObject({ why: 'resummon' });
    const saved = outingSave(g);
    expect(saved.demonGone).toBe(true);
    const back = reload(g);
    expect(back.zone.demonGone).toBe(true);
    expect(petOf(back)).toBeNull();
    expect(back.zone.cast).toMatchObject({ why: 'resummon', ms: 10_000 });
    expect(said(back).filter((l) => /démon|invoq/i.test(l))).toEqual([]);
    until(back, () => back.zone.cast === null && back.zone.phase !== 'cast');
    expect(back.zone.demonGone).toBe(false);
    expect(petOf(back)).toMatchObject({ hp: 100 });
  });
});
