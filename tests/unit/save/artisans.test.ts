import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { personCrafts } from '../../../src/sim/artisans.ts';
import { playerName } from '../../../src/sim/names.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { DEFAULTS } from './shared.ts';

/* Guild crafters' save fields (issue #2, no version bump). */

const member = (name: string, extra: Record<string, unknown> = {}) => ({ name, cls: 'warrior', role: 'tank', level: 40, loyalty: 60, xp: 0, traits: [], dkp: 0, pace: 1, ...extra });
const withGuild = (members: unknown[], extra: Record<string, unknown> = {}): SaveV4 => ({ ...DEFAULTS, guild: { ...DEFAULTS.guild, members }, ...extra }) as SaveV4;
const order = (over: Record<string, unknown> = {}) => ({ seq: 1, member: 'Ana', recipe: 'recipe:2663', reagents: [{ item: 'item:2840', count: 3 }], t: 500, state: 'cast', ...over });

describe('the guild crafters’ fields', () => {
  it('a new hero has no order; an old save’s member has none of the fields and loads', () => {
    expect([DEFAULTS.craftOrders, DEFAULTS.orderWants, DEFAULTS.orderSeq]).toEqual([[], [], 0]);
    const s = sanitizeV4(withGuild([member('Ana')]), DEFAULTS, CONTENT);
    const m = s.guild.members[0];
    expect([m.crafts, m.recipes, m.craftCds]).toEqual([undefined, undefined, undefined]);
    expect(Object.keys(m)).not.toContain('crafts');
    expect(createPlayer(CONTENT, s).guild.members[0].name).toBe('Ana');
  });

  it('garbage in each member field is coerced', () => {
    const raw = member('Ana', {
      crafts: { blacksmithing: 999.456, tailoring: 'x', smelting: 80, leatherworking: 50, enchanting: 60 },
      recipes: ['recipe:1', 'recipe:1', 'nope', 7, ...Array.from({ length: 300 }, (_, i) => `recipe:${i + 10}`)],
      craftCds: { 'recipe:1': 0.2, 'recipe:2': 5e9, 'recipe:3': 1500.4, bad: 9 },
    });
    const m = sanitizeV4(withGuild([raw]), DEFAULTS, CONTENT).guild.members[0];
    // Blacksmithing capped at 300, leatherworking kept, the rest cut (two professions at most; smelting is Mining's, a string is no skill).
    expect(Object.keys(m.crafts!).length).toBeLessThanOrEqual(CONFIG.professions.max);
    expect(m.crafts).toEqual({ blacksmithing: 300, leatherworking: 50 });
    expect(m.recipes!.length).toBe(CONFIG.artisans.recipesMax);
    expect(new Set(m.recipes).size).toBe(m.recipes!.length);
    expect(m.craftCds).toEqual({ 'recipe:2': CONFIG.artisans.orders.cdMaxMs, 'recipe:3': 1500 });
    const none = sanitizeV4(withGuild([member('Bob', { crafts: {}, recipes: [], craftCds: {} })]), DEFAULTS, CONTENT).guild.members[0];
    expect(Object.keys(none)).not.toContain('crafts');
  });

  it('garbage in the hero’s fields is coerced', () => {
    const raw = withGuild([member('Ana'), member('Bob')], {
      craftOrders: [
        order({ reagents: [{ item: 'item:1', count: 0 }, { item: 'bad', count: 2 }, { item: 'item:5', count: 99999 }, { item: 'item:6', count: 4.4 }], slot: 'nope', t: -5 }),
        order({ seq: 2, state: 'weird' }),
        order({ seq: 3, recipe: 'x' }),
        order({ seq: 4, state: 'ready', slot: 'chest', replace: true }),
        order({ seq: 5, member: 'Bob', why: 'failed' }),
      ],
      orderWants: ['recipe:1', 'recipe:1', 'x', 'recipe:2', 'recipe:3', 'recipe:4', 'recipe:5', 'recipe:6'],
      orderSeq: 2,
    });
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    expect(s.craftOrders.map((o) => o.seq)).toEqual([1, 4, 5]);
    expect(s.craftOrders[0]).toEqual({ seq: 1, member: 'Ana', recipe: 'recipe:2663', reagents: [{ item: 'item:6', count: 4 }], t: 0, state: 'cast' });
    // A second order under way for Ana is not dropped: its reagents go back.
    expect(s.craftOrders[1]).toMatchObject({ seq: 4, state: 'back', why: 'cancel', slot: 'chest', replace: true });
    expect(s.craftOrders[2]).toMatchObject({ seq: 5, state: 'cast', why: 'failed' });
    expect(s.orderWants).toEqual(['recipe:1', 'recipe:2', 'recipe:3', 'recipe:4', 'recipe:5']);
    expect(s.orderSeq).toBe(5);
    const many = sanitizeV4(withGuild([member('Ana')], { craftOrders: Array.from({ length: 14 }, (_, i) => order({ seq: i + 1, state: 'done' })) }), DEFAULTS, CONTENT);
    expect(many.craftOrders).toHaveLength(CONFIG.artisans.orders.max);
    // Past the cap the delivered ones go first, then the newest rows are cut.
    const mixed = sanitizeV4(withGuild([member('Ana')], { craftOrders: [...Array.from({ length: 10 }, (_, i) => order({ seq: i + 1, state: 'back' })), order({ seq: 11, state: 'done' }), order({ seq: 12, state: 'back' })] }), DEFAULTS, CONTENT);
    expect(mixed.craftOrders.map((o) => o.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(sanitizeV4({ ...DEFAULTS, craftOrders: 'x', orderWants: 3, orderSeq: 'y' } as never, DEFAULTS, CONTENT).orderSeq).toBe(0);
  });

  it('an order on a member who is gone becomes `back` and keeps its reagents', () => {
    const s = sanitizeV4(withGuild([member('Bob')], { craftOrders: [order({ state: 'cast' }), order({ seq: 2, member: 'Ghost', state: 'ready' }), order({ seq: 3, member: 'Ghost', state: 'done' })] }), DEFAULTS, CONTENT);
    expect(s.craftOrders[0]).toMatchObject({ state: 'back', why: 'gone', reagents: [{ item: 'item:2840', count: 3 }] });
    expect(s.craftOrders[1]).toMatchObject({ state: 'back', why: 'gone' });
    expect(s.craftOrders[2]).toMatchObject({ state: 'done' });
  });

  it('a valid order and a member’s crafts round-trip through the runtime and the save', () => {
    // A name whose own hash gives Alchemy (the sim drops a saved craft that is not theirs).
    const ana = Array.from({ length: 500 }, (_, i) => playerName(CONTENT, i, 'alliance')).find((n) => personCrafts(n).includes('alchemy'))!;
    const raw = withGuild(
      [member(ana, { crafts: { alchemy: 120.25 }, recipes: ['recipe:2663'], craftCds: { 'recipe:2663': 4000 } })],
      { craftOrders: [order({ member: ana, state: 'ready', slot: 'chest', replace: true })], orderWants: ['recipe:2663'], orderSeq: 1 },
    );
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    const back = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), DEFAULTS, CONTENT);
    expect(back.craftOrders).toEqual(s.craftOrders);
    expect([back.orderWants, back.orderSeq]).toEqual([['recipe:2663'], 1]);
    expect(back.guild.members[0]).toMatchObject({ crafts: { alchemy: 120.25 }, recipes: ['recipe:2663'], craftCds: { 'recipe:2663': 4000 } });
  });
});
