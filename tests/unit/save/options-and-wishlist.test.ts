import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { loadSave, sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { LEGACY_KEYS } from '../../../src/save/schema.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer, defaultSave, newSave } from '../../../src/sim/player.ts';
import { DEFAULT_SETTINGS } from '../../../src/sim/types.ts';
import { DEFAULTS, NOW } from './shared.ts';

describe('the options in the save', () => {
  it('round-trip: set by commands, saved, loaded into the next game', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: newSave(CONTENT, { name: 'Brudin', race: 'nain', cls: 'Guerrier' }) });
    expect(g.settings).toEqual(DEFAULT_SETTINGS);
    g.takeChanges();
    g.dispatch({ type: 'setRollPolicy', policy: 'aggressive' });
    g.dispatch({ type: 'setAutoAccept', on: true });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setRecruitPolicy', policy: 'good' });
    g.dispatch({ type: 'setInnShop', on: true });
    g.dispatch({ type: 'setAutoTravel', on: true });
    g.dispatch({ type: 'setWishFirst', on: true });
    g.dispatch({ type: 'setLootPolicy', policy: 'manual' });
    g.dispatch({ type: 'setHideOffline', on: true });
    expect(g.takeChanges().has('save')).toBe(true);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.settings).toEqual({ autoAccept: true, rollPolicy: 'aggressive', invitePolicy: 'none', recruitPolicy: 'good', innShop: true, autoTravel: true, wishFirst: true, lootPolicy: 'manual', autoTrain: true, awayDungeons: true, hideOffline: true });
    const next = new Game({ content: CONTENT, seed: 2, save: sanitizeV4(saved, DEFAULTS) });
    expect(next.settings).toEqual(saved.settings);
    // The game's options are the player's: a change shows in the next save.
    next.settings.rollPolicy = 'fair';
    expect(toSave(next.player).settings.rollPolicy).toBe('fair');
  });
});

describe('the wishlist in the save', () => {
  /** Two items of the world: the Wildheart Cowl and the Wildheart Boots. */
  const A = 'item:16720';
  const B = 'item:16715';
  const ring = structuredClone(CONTENT.items[A]);
  const content = CONTENT;

  it('round-trips with « Préférer ma liste de souhaits », set by commands', () => {
    const g = new Game({ seed: 1, content: content, save: defaultSave(content) });
    expect(g.player.wishlist).toEqual([]);
    g.dispatch({ type: 'wish', item: B });
    g.dispatch({ type: 'wish', item: A });
    g.dispatch({ type: 'setWishFirst', on: true });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.wishlist).toEqual([B, A]);
    expect(saved.settings.wishFirst).toBe(true);
    const back = sanitizeV4(saved, DEFAULTS, content);
    expect(back.wishlist).toEqual([B, A]);
    const next = new Game({ seed: 2, content: content, save: back });
    expect(next.player.wishlist).toEqual([B, A]);
    expect(next.settings.wishFirst).toBe(true);
    // An item's set is kept with it.
    expect(sanitizeV4({ ...saved, bag: [{ ...ring, set: 'set:9' }] }, DEFAULTS).bag[0].set).toBe('set:9');
  });

  it('drops the ids the world doesn’t know, repeats and bad values, and keeps CONFIG.wishlist.max at most', () => {
    expect(sanitizeV4({ wishlist: [A, 'item:gone', 7, null, A, B] }, DEFAULTS, content).wishlist).toEqual([A, B]);
    // Without the content, only the shape is checked (createPlayer drops the unknown ids then).
    expect(sanitizeV4({ wishlist: ['item:gone', ''] }, DEFAULTS).wishlist).toEqual(['item:gone']);
    expect(createPlayer(content, sanitizeV4({ wishlist: ['item:gone', A] }, DEFAULTS)).wishlist).toEqual([A]);
    for (const junk of [undefined, null, A, {}]) expect(sanitizeV4({ wishlist: junk }, DEFAULTS, content).wishlist, String(junk)).toEqual([]);
    const many = Array.from({ length: 20 }, (_, i) => `item:${8000 + i}`);
    expect(sanitizeV4({ wishlist: many }, DEFAULTS).wishlist).toHaveLength(CONFIG.wishlist.max);
    // An older v4 save, without one; loadSave passes the content along.
    const { wishlist: _, ...old } = DEFAULTS;
    expect(sanitizeV4(old, DEFAULTS).wishlist).toEqual([]);
    const read = (k: string) => (k === LEGACY_KEYS.v4 ? JSON.stringify({ ...DEFAULTS, wishlist: [A, 'item:gone'] }) : null);
    expect(loadSave(read, NOW, DEFAULTS, content).save?.wishlist).toEqual([A]);
  });
});
