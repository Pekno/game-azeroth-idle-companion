import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { artisanTick, craftSkillOf, initCrafts, paceWord, personCrafts, personSpec } from '../../src/sim/artisans.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { levelCap, levelSkill, mateProfessions } from '../../src/sim/professions.ts';
import { playerName } from '../../src/sim/names.ts';
import { fnv1a, Rng } from '../../src/sim/rng.ts';
import type { MemberSave } from '../../src/sim/types.ts';

/* Guild crafters (issue #2), step 2: a person's crafts from their name, the saved skill and its rise. */

const VETERAN = veteranSave(CONTENT);
const NAMES = Array.from({ length: 2000 }, (_, i) => playerName(CONTENT, i, i % 2 ? 'horde' : 'alliance'));
const withCraft = NAMES.filter((n) => personCrafts(n).length > 0);
const withoutCraft = NAMES.filter((n) => personCrafts(n).length === 0 && mateProfessions(n).length === 0);

const save = (name: string, level: number, over: Partial<MemberSave> = {}): MemberSave => ({
  name, cls: 'warrior', role: 'tank', level, loyalty: 60, gs: 150, xp: 0, traits: [], dkp: 0, pace: 1, ...over,
});

/** A founded guild of these members, everyone online, nobody toggling. */
function guildOf(members: MemberSave[], seed = 1): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...VETERAN, companion: null, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, members } } });
  g.settings.invitePolicy = 'none';
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
}

/** Plays `total` ms in calls of `chunk` ms (one call plays 500 ticks at most). */
const run = (g: Game, total: number, chunk: number): void => {
  for (let t = 0; t < total; t += chunk) g.advance(chunk);
};

describe('a person’s crafts', () => {
  it('leave the gathering draw as it was, and nobody has more than two professions in all', () => {
    for (const n of NAMES) {
      // The gathering draw, as `mateProfessions` itself computes it from its own hash.
      const r = new Rng(fnv1a(`prof:${n}`));
      const x = r.next();
      expect(mateProfessions(n).length).toBe(x < 0.4 ? 0 : x < 0.8 ? 1 : 2);
      expect(mateProfessions(n).length + personCrafts(n).length).toBeLessThanOrEqual(CONFIG.professions.max);
      expect(new Set(personCrafts(n)).size).toBe(personCrafts(n).length);
    }
  });

  it('give about half of people (45-58 %) at least one craft, never Smelting, and come from the name alone', () => {
    const share = withCraft.length / NAMES.length;
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.58);
    for (const n of NAMES.slice(0, 200)) {
      expect(personCrafts(n)).toEqual(personCrafts(n));
      expect(personCrafts(n)).not.toContain('smelting' as never);
    }
  });
});

describe('a member’s skill', () => {
  it('starts at what the level gives, under the rank cap: 60 at level 12, 300 at level 60', () => {
    const n = withCraft[0];
    const craft = personCrafts(n)[0];
    const a: { name: string; level: number; crafts?: Partial<Record<typeof craft, number>> } = { name: n, level: 12 };
    initCrafts(a);
    expect(a.crafts?.[craft]).toBe(60);
    const b: typeof a = { name: n, level: 60 };
    initCrafts(b);
    expect(b.crafts?.[craft]).toBe(300);
    expect(craftSkillOf({ name: n, level: 12 }, craft)).toBe(60);
    expect(craftSkillOf({ name: withoutCraft[0], level: 60 }, craft)).toBe(0);
  });

  it('drops a saved craft that is not theirs and keeps one that is', () => {
    const n = withCraft[0];
    const mine = personCrafts(n)[0];
    const other = (['alchemy', 'tailoring', 'enchanting', 'blacksmithing', 'leatherworking'] as const).find((c) => !personCrafts(n).includes(c))!;
    const m = { name: n, level: 30, crafts: { [mine]: 111, [other]: 99 } };
    initCrafts(m);
    expect(m.crafts).toEqual({ [mine]: 111 });
  });

  it('rises by 4 an hour online at pace 1 and 2.4 at pace 0.6, nothing offline, nothing past the level’s cap', () => {
    const n = withCraft[0];
    const craft = personCrafts(n)[0];
    const g = guildOf([save(n, 30, { pace: 1, crafts: { [craft]: 100 } }), save(withCraft[1], 30, { pace: 0.6 }), save(withCraft[2], 30, { pace: 1 })]);
    const [a, b, off] = g.members;
    initCrafts(b);
    initCrafts(off);
    b.crafts = Object.fromEntries(Object.keys(b.crafts!).map((k) => [k, 100]));
    off.crafts = Object.fromEntries(Object.keys(off.crafts!).map((k) => [k, 100]));
    off.online = false;
    artisanTick(g, 60);
    expect(a.crafts![craft]).toBe(104);
    for (const v of Object.values(b.crafts!)) expect(v).toBe(102.4);
    for (const v of Object.values(off.crafts!)) expect(v).toBe(100);
    // At the cap their level allows (level 30: rank 3 → 225) nothing more.
    a.crafts![craft] = levelCap(30);
    artisanTick(g, 600);
    expect(a.crafts![craft]).toBe(levelCap(30));
  });

  it('rises the same in one call of 2 h and in 20 ms steps', () => {
    const names = withCraft.slice(0, 6);
    const roster = names.map((n) => save(n, 20, { pace: 1.1 }));
    const a = guildOf(roster, 5);
    const b = guildOf(roster, 5);
    for (const m of [...a.members, ...b.members]) m.crafts = Object.fromEntries(Object.keys(m.crafts ?? {}).map((k) => [k, 50]));
    run(a, 2 * 3_600_000, 10_000);
    run(b, 2 * 3_600_000, 20);
    expect(a.members.map((m) => m.crafts)).toEqual(b.members.map((m) => m.crafts));
    expect(a.members.some((m) => Object.values(m.crafts ?? {}).some((v) => v > 50))).toBe(true);
  });

  it('draws nothing on the guild stream: a roster with crafts and one without end on the same state', () => {
    const mk = (names: string[]) => guildOf(names.map((n) => save(n, 20, { pace: 1 })), 9);
    const a = mk(withCraft.slice(0, 4));
    const b = mk(withoutCraft.slice(0, 4));
    for (const g of [a, b]) for (const m of g.members) Object.assign(m, { nextToggle: 1e12 });
    run(a, 2 * 3_600_000, 10_000);
    run(b, 2 * 3_600_000, 10_000);
    expect(a.rng.guild.state).toBe(b.rng.guild.state);
    expect(a.members.some((m) => Object.values(m.crafts ?? {}).some((v) => v > levelSkill(20)))).toBe(true);
  });
});

describe('the pace word and the specialization', () => {
  it('reads the pace from its cuts, and nothing without one', () => {
    expect(paceWord({ pace: 1.3 })).toBe('vite');
    expect(paceWord({ pace: 1 })).toBe('normalement');
    expect(paceWord({ pace: 0.7 })).toBe('lentement');
    expect(paceWord({})).toBeNull();
  });

  it('is held only once the skill and the level are met, and is a spec of the craft', () => {
    const smith = NAMES.find((n) => personCrafts(n).includes('blacksmithing'))!;
    expect(personSpec(CONTENT, { name: smith, level: 20 }, 'blacksmithing')).toBeNull();
    const spec = personSpec(CONTENT, { name: smith, level: 60 }, 'blacksmithing');
    expect(spec).not.toBeNull();
    expect(CONTENT.crafting.professions.find((c) => c.id === 'blacksmithing')!.specs.map((s) => s.spell)).toContain(spec);
    expect(personSpec(CONTENT, { name: smith, level: 60 }, 'smelting')).toBeNull();
  });
});

