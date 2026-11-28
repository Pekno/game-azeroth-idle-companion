import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { buildLine, personBuild } from '../../src/ui/inspect-build.ts';
import { nodeState } from '../../src/ui/talent-tree.ts';
import { npcTalents } from '../../src/sim/talents.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint } from '../../src/sim/headless.ts';
import { averageItemLevel, ensureGear, generateGear, gearScoreOf, memberGear, peekGear, peekMemberGear } from '../../src/sim/mate-gear.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import type { GuildMember, Mate } from '../../src/sim/types.ts';

/*
 * The inspect window reads a person's gear without making it (sim/mate-gear.ts peekGear): nobody's `gear`, no stream and
 * no fingerprint moves by looking, and the gear read is the one a fight would make; the average item level is a plain mean.
 */

const member = (name: string, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Guerrier', race: 'humain', gender: 'm', role: 'tank', level: 30, loyalty: 80, gs: 40, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

describe('peekGear', () => {
  it('reads a stranger who has not fought without storing anything, and is what ensureGear then makes', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const stranger = newMember(g, new Rng(3), 'dps', true);
    g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'dps'), stranger], false);
    const before = fingerprint(g);
    const streams = Object.values(g.rng).filter((r) => r && typeof (r as Rng).next === 'function') as Rng[];
    const states = streams.map((r) => r.state);
    expect(stranger.gear).toBeUndefined();
    const seen = peekGear(g, stranger);
    expect(Object.keys(seen).length).toBeGreaterThan(5);
    expect(stranger.gear).toBeUndefined();
    expect(fingerprint(g)).toBe(before);
    expect(streams.map((r) => r.state)).toEqual(states);
    // The level a queue sets later changes what is made, not what was read: the read is the one made at that moment.
    expect(ensureGear(g, stranger)).toEqual(seen);
  });

  it('follows the level the stranger has now', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const m: Mate = { ...g.group[0], me: undefined, name: 'Tardif', cls: 'Guerrier', race: 'humain', role: 'tank', level: 12 };
    const low = peekGear(g, m);
    m.level = 40;
    expect(peekGear(g, m)).not.toEqual(low);
    expect(m.gear).toBeUndefined();
  });

  it('returns the gear a mate already has', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: veteranSave(CONTENT) });
    const m: Mate = { ...g.group[0], me: undefined, name: 'Calm', cls: 'Mage', race: 'humain', role: 'dps', level: 30 };
    const own = ensureGear(g, m);
    expect(peekGear(g, m)).toBe(own);
  });

  it('reads a guild member’s saved gear', () => {
    const saved = member('Brogan');
    saved.gear = generateGear(CONTENT, saved, 1);
    saved.gs = gearScoreOf(CONTENT, saved, saved.gear);
    const save = { ...defaultSave(CONTENT), companion: null, guild: { ...defaultSave(CONTENT).guild, founded: true, tier: 3, places: 4, members: [saved] } };
    const g = new Game({ content: CONTENT, seed: 5, save });
    const before = fingerprint(g);
    const gm = g.member('Brogan')!;
    expect(peekGear(g, guildMate(gm, false))).toEqual(gm.gear);
    expect(peekMemberGear(CONTENT, gm)).toBe(gm.gear);
    expect(fingerprint(g)).toBe(before);
  });

  it('makes what memberGear would for a member with no gear, leaving the member as it is', () => {
    const bare = member('Ysmeril', { cls: 'Mage', role: 'dps' });
    const gs = bare.gs;
    const read = peekMemberGear(CONTENT, bare);
    expect(Object.keys(read).length).toBeGreaterThan(3);
    expect(bare.gear).toBeUndefined();
    expect(bare.gs).toBe(gs);
    expect(memberGear(CONTENT, bare)).toEqual(read);
  });
});

describe('averageItemLevel', () => {
  const item = (level: number, over: object = {}) => ({ ...Object.values(CONTENT.items).find((x) => x.slot === 'head')!, level, ...over });

  it('is the mean of the worn items’ levels, 0 for nobody', () => {
    const content = { ...CONTENT, items: { ...CONTENT.items, a: item(20), b: item(30), c: item(40, { slot: 'weapon', hand: 'two' }) } };
    expect(averageItemLevel(content, {})).toBe(0);
    expect(averageItemLevel(content, { head: 'a' })).toBe(20);
    expect(averageItemLevel(content, { head: 'a', chest: 'b' })).toBe(25);
    // A two-hander counts for both hands.
    expect(averageItemLevel(content, { head: 'a', weapon: 'c' })).toBeCloseTo((20 + 40 + 40) / 3);
    // An id the world lacks counts for nothing.
    expect(averageItemLevel(content, { head: 'a', neck: 'zzz' })).toBe(20);
  });

  it('rises with the level of a generated set', () => {
    const at = (level: number) => averageItemLevel(CONTENT, generateGear(CONTENT, { name: 'Thalorik', cls: 'Guerrier', role: 'tank', level }, 1));
    expect(at(10)).toBeGreaterThan(0);
    expect(at(50)).toBeGreaterThan(at(10) * 2);
  });
});

describe('the inspect window’s Talents tab', () => {
  const who = { name: 'Odagorien', cls: 'Guerrier' as const, role: 'tank' as const, level: 40 };

  it('reads the build a fight plays, the tree with the most points first', () => {
    const b = personBuild(CONTENT, who);
    expect(b.have).toEqual(npcTalents(CONTENT, who.cls, who.role, who.name, who.level));
    expect(b.tabs).toHaveLength(3);
    expect(b.split.reduce((a, n) => a + n, 0)).toBeGreaterThan(0);
    const most = Math.max(...b.split);
    expect(b.split[b.tabs.indexOf(b.first!)]).toBe(most);
    expect(b.spec).toBe(b.first);
  });

  it('sums the build up in one line, and shows the trees all the same under level 10', () => {
    const b = personBuild(CONTENT, who);
    expect(buildLine(b)).toBe(`${b.spec!.name} ${b.split.join(' / ')}`);
    const low = personBuild(CONTENT, { ...who, level: 5 });
    expect(low.tabs).toHaveLength(3);
    expect(low.split).toEqual([0, 0, 0]);
    expect(low.spec).toBeNull();
    expect(low.first).toBe(low.tabs[0]);
    expect(buildLine(low)).toBe('0 / 0 / 0');
  });

  it('plays the same build for the same person', () => {
    expect(personBuild(CONTENT, who).have).toEqual(personBuild(CONTENT, who).have);
  });

  it('shows a talent gold when it holds points and locked otherwise, never green', () => {
    const b = personBuild(CONTENT, who);
    const states = new Set(Object.values(CONTENT.talents).filter((d) => d.tab === b.first!.id).map((d) => nodeState(CONTENT, who.cls, who.level, d, b.have, 'view')));
    expect(states.has('go' as never)).toBe(false);
    for (const d of Object.values(CONTENT.talents).filter((x) => x.tab === b.first!.id)) {
      const r = b.have[d.id] ?? 0;
      const st = nodeState(CONTENT, who.cls, who.level, d, b.have, 'view');
      expect(st).toBe(r >= d.ranks.length ? 'max' : r > 0 ? 'hold' : 'locked');
    }
  });
});
