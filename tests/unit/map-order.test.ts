import { describe, expect, it } from 'vitest';
import { toSave } from '../../src/save/migrate.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { giveOrder, orderBlock, type MapOrderAsk } from '../../src/sim/zone/order.ts';
import { placeSpots } from '../../src/sim/zone/walk.ts';
import { CONTENT, game, saveWith } from './helpers/content.ts';

/* Issue #500, step 3: the command of the zone map's orders: giving, replacing, cancelling, refusing. */

function giverAsk(g: Game): MapOrderAsk {
  const zd = g.zoneDef();
  for (const q of zd.quests) {
    const spot = placeSpots(g, q.at?.giver, zd.id)[0];
    if (spot && !(q.minLevel && q.minLevel > g.player.level)) return { kind: 'giver', zone: zd.id, at: [spot[0], spot[1]], quest: questEntry(q) };
  }
  throw new Error('no giver');
}
const lines = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : 'text' in s ? String(s.text) : '')).join('')] : []));

describe('giving an order (issue #500)', () => {
  it('is given and saved', () => {
    const g = game(11);
    const ask = giverAsk(g);
    expect(orderBlock(g, ask)).toBeNull();
    expect(g.dispatch({ type: 'mapOrder', order: ask })).toBe(true);
    expect(g.player.mapOrder).toEqual({ ...ask, deaths: 0 });
    expect(lines(g).some((l) => l.startsWith('Ordre : '))).toBe(true);
    expect(toSave(g.player).mapOrder).toEqual({ ...ask, deaths: 0 });
  });

  it('a second identical click cancels it, a null cancels it', () => {
    const g = game(11);
    const ask = giverAsk(g);
    giveOrder(g, ask);
    expect(giveOrder(g, { ...ask, at: [ask.at[0] + 5, ask.at[1]] })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g).some((l) => l.startsWith('Ordre annulé'))).toBe(true);
    giveOrder(g, ask);
    giveOrder(g, null);
    expect(g.player.mapOrder).toBeNull();
  });

  it('another mark replaces the pending order, with no death', () => {
    const g = game(11);
    const ask = giverAsk(g);
    giveOrder(g, ask);
    g.player.mapOrder!.deaths = 2;
    const camp: MapOrderAsk = { kind: 'camp', zone: g.player.zone, at: [ask.at[0], ask.at[1]], mob: g.zoneDef().mobs[0].id };
    expect(giveOrder(g, camp)).toBe(true);
    expect(g.player.mapOrder).toMatchObject({ kind: 'camp', deaths: 0 });
  });

  it('refuses a quest already taken, a level too high and a dungeon, each with its line', () => {
    const g = game(11);
    const zd = g.zoneDef();
    const ask = giverAsk(g);
    const q = zd.quests.find((x) => questEntry(x) === ask.quest)!;
    // Level too high: some giver of the world stands where only quests above the level 1 hero are offered.
    const reasons = new Set<string>();
    for (const z of CONTENT.zones.slice(0, 40)) {
      const h = game(11, { zone: z.id, level: 1 });
      for (const x of z.quests) {
        if (!x.minLevel || x.minLevel <= 1) continue;
        const sp = placeSpots(h, x.at?.giver, z.id)[0];
        if (sp) reasons.add(orderBlock(h, { kind: 'giver', zone: z.id, at: [sp[0], sp[1]] }) ?? 'ok');
      }
    }
    expect([...reasons].some((r) => /^Niveau \d+ requis\.$/.test(r))).toBe(true);
    // Taken.
    expect(q).toBeTruthy();
    g.player.mapOrder = null;
    // A quest nobody offers there: a ender with nothing ready.
    expect(orderBlock(g, { kind: 'ender', zone: zd.id, at: ask.at })).toBe('Rien à rendre ici.');
    expect(orderBlock(g, { kind: 'objective', zone: zd.id, at: ask.at, quest: questEntry(q) })).toBe('Objectif déjà rempli.');
    expect(giveOrder(g, { kind: 'ender', zone: zd.id, at: ask.at })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g)).toContain('Rien à rendre ici.');
    g.mode = 'dungeon';
    expect(orderBlock(g, ask)).toBe('Termine d’abord ton donjon.');
    expect(giveOrder(g, ask)).toBe(false);
  });

  it('refuses a quest already in the log with « Déjà pris »', () => {
    const g = game(11);
    const ask = giverAsk(g);
    g.advance(2000);
    const zd = g.zoneDef();
    const q = zd.quests.find((x) => questEntry(x) === ask.quest)!;
    g.zone.log.push({ plan: { name: q.name, quest: ask.quest!, def: q, goals: [], names: [], reward: {} as never, level: undefined }, zone: zd.id, got: [], tries: 0, turns: 0, ready: false } as never);
    expect(orderBlock(g, ask)).toBe('Déjà pris.');
  });

  it('rejects a malformed payload of the command', () => {
    const g = game(11);
    expect(g.dispatch({ type: 'mapOrder', order: { kind: 'nope', zone: 1, at: [1] } as never })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
  });

  it('a journal with the command replays to the same state', () => {
    const init = { seed: 5, content: CONTENT, save: saveWith() };
    const a = new Game(init);
    const ask = giverAsk(a);
    a.advance(500);
    a.dispatch({ type: 'mapOrder', order: ask });
    a.advance(2000);
    const b = replay(init, a.journal, a.tick);
    expect(b.player.mapOrder).toEqual(a.player.mapOrder);
    expect(fingerprint(b)).toBe(fingerprint(a));
  });
});
