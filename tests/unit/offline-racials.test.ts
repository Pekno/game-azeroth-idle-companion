import { describe, expect, it } from 'vitest';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import type { RacialDef, SpellDef } from '../../src/content/types.ts';
import { Game } from '../../src/sim/game.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { WORLD } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { rankOf } from './helpers/combat.ts';

/* An orc hero's catch-up (sim/offline.ts) plays Blood Fury through the same engine as live play: in a boss fight of a dungeon in absence, never in zone play, and the away summary lists no racial. */

const H = 3_600_000;
const world = WORLD as { spells: Record<number, SpellDef> };
const { purgesImmune: _purges, ...rage } = rankOf('Guerrier', 'Berserker Rage');
const FURY: SpellDef = { ...structuredClone(rage), id: 9_100_001, name: 'Blood Fury', line: 'Blood Fury', rank: 1, racial: true, stances: 0, gcdMs: 0, cooldownMs: 120_000, durationMs: 15_000, effects: [{ kind: 'aura', aura: 'ap', target: 'self', min: 100, max: 100, perLevel: 0 }] };
const racials: Record<string, RacialDef[]> = { orc: [{ id: 1, name: 'Blood Fury', icon: 'x', kind: 'active', spells: [FURY.id] }] };
const content = buildContent(BASE, { ...(WORLD as object), spells: { ...world.spells, [FURY.id]: FURY }, racials }) as Content;

const hero = (awayDungeons: boolean) => ({
  ...defaultSave(content), cls: 'Guerrier' as const, race: 'orc', role: 'tank' as const, level: 45, zone: 'zone:33',
  equipment: dollOf(content, 'Guerrier', 45, 'green'), autoEquip: false, outingSteps: 20,
  settings: { ...defaultSave(content).settings, awayDungeons },
});

/** Plays the catch-up and returns the chat lines that name Blood Fury, with the report. */
function play(awayDungeons: boolean, seed: number, ms: number): { lines: string[]; json: string } {
  const g = new Game({ content, seed, save: hero(awayDungeons) });
  const lines: string[] = [];
  const say = g.say.bind(g);
  g.say = (text, ...rest) => {
    const first = typeof text === 'string' ? text : text.map((s) => (typeof s === 'string' ? s : s.item.name)).join('');
    if (first.includes('Blood Fury')) lines.push(first);
    say(text, ...rest);
  };
  const r = catchUp(g, ms)!;
  return { lines, json: JSON.stringify(r) };
}

describe('the racials offline', () => {
  it('Blood Fury fires in a boss fight of a dungeon in absence', () => {
    const r = play(true, 12, 3 * H);
    expect(r.lines.length).toBeGreaterThan(0);
    expect(r.lines.every((l) => l.endsWith('utilise Blood Fury.'))).toBe(true);
    // The away summary lists no racial.
    expect(r.json).not.toContain('Blood Fury');
  }, 60_000);

  it('zone play alone fires none', () => {
    const r = play(false, 12, 3 * H);
    expect(r.lines).toEqual([]);
    expect(r.json).not.toContain('Blood Fury');
  }, 60_000);
});
