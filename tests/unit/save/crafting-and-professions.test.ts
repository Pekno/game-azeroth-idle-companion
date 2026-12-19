import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { DEFAULTS } from './shared.ts';

describe('the crafts’ fields (2026-11-09, no version bump)', () => {
  it('a new hero has none; a save keeps the crafts, the recipes, the cooldowns and the queue, within the two main professions, and drops what the world lacks', () => {
    expect([DEFAULTS.crafts, DEFAULTS.recipes, DEFAULTS.craftCds, DEFAULTS.craftQueue]).toEqual([{}, [], {}, []]);
    const raw = {
      ...DEFAULTS,
      professions: { mining: { skill: 12, max: 75 } },
      crafts: { blacksmithing: { skill: 40, max: 75, spec: null }, tailoring: { skill: 9, max: 75, spec: 7 } },
      recipes: ['recipe:2663', 'recipe:2663', 'recipe:nope'],
      craftCds: { 'recipe:2663': 1500.4, 'recipe:1': 5 },
      craftQueue: [{ recipe: 'recipe:2663', n: 3 }, { recipe: 'recipe:nope', n: 1 }],
    };
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    // Mining takes one of the two slots: one craft is left, the first of the world's order.
    expect(Object.keys(s.crafts)).toEqual(['blacksmithing']);
    expect(s.recipes).toEqual(['recipe:2663']);
    expect(s.craftCds).toEqual({ 'recipe:2663': 1500 });
    expect(s.craftQueue).toEqual([{ recipe: 'recipe:2663', n: 3 }]);
    // Through the runtime player and back: the same.
    const back = toSave(createPlayer(CONTENT, s));
    expect([back.crafts, back.recipes, back.craftCds, back.craftQueue]).toEqual([s.crafts, s.recipes, s.craftCds, s.craftQueue]);
  });
});

describe('professions (no version bump)', () => {
  const clean = (professions: unknown) => sanitizeV4({ ...DEFAULTS, professions }, DEFAULTS, CONTENT).professions;

  it('round-trip: the professions learned', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, professions: { mining: { skill: 80, max: 150 }, herbalism: { skill: 3, max: 75 } } } });
    expect(g.player.professions).toEqual({ mining: { skill: 80, max: 150 }, herbalism: { skill: 3, max: 75 } });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.professions).toEqual(g.player.professions);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).professions).toEqual(g.player.professions);
    expect(DEFAULTS.professions).toEqual({});
    // An older v4 save, without them: none.
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.professions;
    expect(sanitizeV4(old, DEFAULTS, CONTENT).professions).toEqual({});
  });

  it('drops bad values: a skill 1..300 whole, a max that is a rank’s cap and holds it, two professions at most, known ids', () => {
    expect(clean({ mining: { skill: 400, max: 300 } })).toEqual({ mining: { skill: 300, max: 300 } });
    expect(clean({ mining: { skill: 0, max: 75 } })).toEqual({ mining: { skill: 1, max: 75 } });
    expect(clean({ mining: { skill: 12.6, max: 75 } })).toEqual({ mining: { skill: 13, max: 75 } });
    // A cap that isn't a rank's, or is under the skill: the smallest cap that holds the skill.
    expect(clean({ mining: { skill: 20, max: 80 } })).toEqual({ mining: { skill: 20, max: 75 } });
    expect(clean({ mining: { skill: 100, max: 75 } })).toEqual({ mining: { skill: 100, max: 150 } });
    expect(Object.keys(clean({ mining: { skill: 1, max: 75 }, herbalism: { skill: 1, max: 75 }, skinning: { skill: 1, max: 75 } }))).toEqual(['mining', 'herbalism']);
    expect(clean({ alchemy: { skill: 10, max: 75 }, skinning: { skill: 5, max: 75 } })).toEqual({ skinning: { skill: 5, max: 75 } });
    expect(clean('mining')).toEqual({});
    expect(clean({ mining: 12 })).toEqual({});
    // createPlayer keeps the known ids and the caps.
    expect(createPlayer(CONTENT, { ...DEFAULTS, professions: { mining: { skill: 80, max: 150 } } }).professions).toEqual({ mining: { skill: 80, max: 150 } });
  });

  it('a node step keeps its node id; a node step without one gives no outing; other kinds drop it', () => {
    const outing = (track: unknown[]) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [], track, at: 0, state: 'road' } }, DEFAULTS).outing;
    expect(outing([{ kind: 'fight' }, { kind: 'node', node: 'node:1731@12' }])!.track[1]).toEqual({ kind: 'node', node: 'node:1731@12' });
    expect(outing([{ kind: 'fight' }, { kind: 'node' }])).toBeNull();
    expect(outing([{ kind: 'fight' }, { kind: 'node', node: 12 }])).toBeNull();
    expect(outing([{ kind: 'fight', node: 'node:1731@12' }])!.track[0]).toEqual({ kind: 'fight' });
  });

  it('a pile of a node or a skinned corpse is kept; another source reads as a kill', () => {
    const rows = [{ kind: 'coins', copper: 5 }];
    const src = (v: unknown) => sanitizeV4({ outing: { zone: 'zone:12', route: true, plans: [], track: [{ kind: 'fight' }], at: 1, state: 'loot', t: 0, loot: { name: 'Copper Vein', src: v, rows } } }, DEFAULTS).outing!.loot!.src;
    expect(src('node')).toBe('node');
    expect(src('skin')).toBe('skin');
    expect(src('chest')).toBe('chest');
    expect(src('run')).toBe('kill');
  });
});

describe('the turn-in materials opt-in (2026-11-09, no version bump)', () => {
  it('a new hero keeps for no faction; a save keeps distinct ids (16 at most), createPlayer drops what the world lacks, and the runtime player round-trips', () => {
    expect(DEFAULTS.keepFor).toEqual([]);
    const raw = { ...DEFAULTS, level: 60, keepFor: ['faction:59', 'faction:59', 'faction:529', '', 7, null, 'faction:0'] };
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    expect(s.keepFor).toEqual(['faction:59', 'faction:529', 'faction:0']);
    const p = createPlayer(CONTENT, s);
    expect(p.keepFor).toEqual(['faction:59', 'faction:529']);
    expect(toSave(p).keepFor).toEqual(['faction:59', 'faction:529']);
    expect(sanitizeV4({ ...DEFAULTS, keepFor: Array.from({ length: 40 }, (_, i) => `faction:${i}`) }, DEFAULTS, CONTENT).keepFor).toHaveLength(16);
    // A save from before has none.
    const old = sanitizeV4({ level: 22 }, DEFAULTS, CONTENT);
    expect(old.keepFor).toEqual([]);
    expect(createPlayer(CONTENT, old).keepFor).toEqual([]);
  });
});
