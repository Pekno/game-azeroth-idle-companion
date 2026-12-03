import { describe, expect, it, vi } from 'vitest';

// The panel's icons are the client's pixels, drawn in a browser: the views' text is what these tests read.
vi.mock('../../src/assets/index.ts', () => ({ itemIcon: () => 'icon.png' }));
vi.mock('../../src/ui/frame.ts', () => ({ scrollWell: (_part: string, html: string) => `<div class="qscroll csrows">${html}</div>` }));
import { CONTENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import { needCost, policyChoice } from '../../src/sim/loot.ts';
import { addBag, defaultSave, isJunk } from '../../src/sim/player.ts';
import { gameSet, gameWish, heroSet, keptPiece, lacksPiece, ownedPieces, setCount, setOf, showsSet, wishCount, wishItems } from '../../src/sim/sets.ts';
import { setBlock, tipSetLines } from '../../src/ui/wishlist.ts';
import { nextGoals } from '../../src/sim/goals.ts';
import { wanted } from '../../src/sim/loot.ts';
import type { Item } from '../../src/sim/types.ts';
import { dropsOf, isWished, runChance, runTables, wishedIn } from '../../src/sim/wishlist.ts';

/*
 * The wishlist and the Dungeon Set on the world's dungeons: the default hero (a druid) at 60, whose Dungeon Set is
 * Wildheart (eight pieces off the 55-60 dungeons' tables), and the random queue's eight dungeons of that level.
 */

const item = (id: string): Item => structuredClone(CONTENT.items[id]);
/** Off Darkmaster Gandling (Scholomance) only. */
const HELM = item('item:16720');
/** Off Blackrock Spire's lower part only. */
const BOOTS = item('item:16715');
/** Off Stratholme, and the packs of Blackrock Spire (the lower and the upper part). */
const GLOVES = item('item:16717');
/** A green ring of the 55-60 dungeons' tables. */
const RING = item('item:11991');
/** Cruel Barb, off Edwin VanCleef: no 55-60 dungeon drops it. */
const BARB = 'item:5191';
/** Spares to fill a wishlist with: items of the world, none of the above. */
const SPARES: string[] = Object.keys(CONTENT.items).filter((id) => ![HELM.id, BOOTS.id, GLOVES.id, RING.id].includes(id)).slice(0, 12);

const SCHOLOMANCE = 'dungeon:289';
const LBRS = 'dungeon:229:1';
const UBRS = 'dungeon:229:2';
const STRAT = 'dungeon:329';

/** The default hero (a druid) at 60 in the Eastern Plaguelands, where the random queue picks among eight dungeons. */
const game = (seed = 1, more: Partial<ReturnType<typeof defaultSave>> = {}) =>
  new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60, zone: 'zone:139', ...more } });
const dj = (id: string) => CONTENT.dungeons.find((d) => d.id === id)!;
const chatLines = (g: Game) => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [{ text: e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join(''), tone: e.tone }] : []));

describe('the wishlist', () => {
  it('holds the world’s items, once each, CONFIG.wishlist.max at most; unwish takes one off', () => {
    const g = game();
    expect(g.player.wishlist).toEqual([]);
    expect(g.dispatch({ type: 'wish', item: 'item:nope' })).toBe(false);
    expect(g.dispatch({ type: 'wish', item: HELM.id! })).toBe(true);
    expect(g.dispatch({ type: 'wish', item: HELM.id! })).toBe(false);
    for (const s of SPARES) g.dispatch({ type: 'wish', item: s });
    expect(g.player.wishlist).toHaveLength(CONFIG.wishlist.max);
    expect(g.player.wishlist[0]).toBe(HELM.id);
    expect(chatLines(g).some((l) => /liste de souhaits est pleine/.test(l.text))).toBe(true);
    expect(g.dispatch({ type: 'unwish', item: HELM.id! })).toBe(true);
    expect(g.dispatch({ type: 'unwish', item: HELM.id! })).toBe(false);
    expect(g.player.wishlist).not.toContain(HELM.id);
    expect(isWished(g, { id: SPARES[0] })).toBe(true);
  });

  it('replays: the commands are journaled, the fingerprint has the list and the switch', () => {
    const g = game(5);
    simulate(g, 2000);
    g.dispatch({ type: 'wish', item: HELM.id! });
    g.dispatch({ type: 'wish', item: RING.id! });
    simulate(g, 2000);
    g.dispatch({ type: 'unwish', item: RING.id! });
    g.dispatch({ type: 'setWishFirst', on: true });
    simulate(g, 2000);
    const again = replay({ seed: 5, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60, zone: 'zone:139' } }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(fingerprint(g)).toContain(`"wishlist":["${HELM.id}"]`);
    expect(fingerprint(g)).toContain('"wishFirst":true');
  });

  it('gives each dungeon its chance per run: each table’s expected drops × its rolls, summed over the route', () => {
    const scholo = dj(SCHOLOMANCE);
    // Its stored map: each pack's kinds once per monster (n rolls of each table), each boss's table once.
    const own = [...scholo.packs.flatMap((p) => p.mobs.map((m) => ({ loot: m.loot, rolls: m.n }))), ...scholo.bosses.map((b) => ({ loot: b.loot, rolls: 1 }))];
    const tables = runTables(scholo);
    expect(tables.slice(0, own.length)).toEqual(own);
    // Its patrols' kinds follow, each weighted by the chance the run meets it (under one: at most one patrol joins a fight).
    expect(tables.length).toBeGreaterThan(own.length);
    for (const t of tables.slice(own.length)) expect(t.rolls).toBeLessThan(1);
    const route = scholo.layout.route;
    expect(scholo.bosses).toHaveLength(route.filter((n) => n.t === 'boss').length);
    expect(scholo.packs).toHaveLength(route.filter((n) => n.t === 'pack').length);
    // The cowl: one roll in nine of Darkmaster Gandling's table, rolled once.
    const gandling = scholo.bosses.find((b) => b.name === 'Darkmaster Gandling')!;
    expect(gandling.name).toBe('Darkmaster Gandling');
    expect(expectedDrops(CONTENT, gandling.loot).get(HELM.id!)).toBeCloseTo(1 / 9, 5);
    expect(runChance(CONTENT, scholo, HELM.id!)).toBeCloseTo(1 / 9, 5);
    // The belt: off a boss and a pack, summed.
    const belt = 'item:16716';
    const sum = runTables(scholo).reduce((s, t) => s + (expectedDrops(CONTENT, t.loot, () => true).get(belt) ?? 0) * t.rolls, 0);
    expect(sum).toBeGreaterThan(0.1);
    expect(runChance(CONTENT, scholo, belt)).toBeCloseTo(sum, 9);
    expect(runChance(CONTENT, dj('dungeon:36'), HELM.id!)).toBe(0);
    // Every dungeon that drops the gloves, the likeliest first.
    expect(dropsOf(CONTENT, GLOVES.id!).map((x) => x.dungeon.id)).toEqual([UBRS, LBRS, STRAT]);
    // A pack rolls its kinds once per monster: the gloves are likelier in Blackrock's two halves than off Stratholme (0.2 a kill). The authored routes (issue #231) dropped the trash no step reaches, so the two Blackrock chances are lower than the automatic layouts' (0.899, 0.8022); the routes at their entry radius (2026-11-24) then trimmed lowered the lower half's again (0.5204 to 0.4334), so the upper half (0.4966) now comes first.
    expect(dropsOf(CONTENT, GLOVES.id!).map((x) => x.chance)).toEqual([expect.closeTo(0.4239, 3), expect.closeTo(0.4151, 3), expect.closeTo(0.2, 4)]); // (0.4966 and 0.4334 until the 2026-12-02 re-import: Blackrock's two halves lost 2 and 4 packs to their real patrols, issue #37, whose drops the chance now counts, each patrol weighted by the chance a run meets it: 0.4202 and 0.4124 without them)
    const g = game();
    g.dispatch({ type: 'wish', item: BOOTS.id! });
    g.dispatch({ type: 'wish', item: HELM.id! });
    g.dispatch({ type: 'wish', item: GLOVES.id! });
    expect(wishedIn(g, scholo).map((x) => x.id)).toEqual([HELM.id]);
    expect(wishedIn(g, dj(LBRS)).map((x) => x.id)).toEqual([GLOVES.id, BOOTS.id]);
    expect(wishedIn(g, dj(UBRS)).map((x) => x.id)).toEqual([GLOVES.id]);
    expect(wishedIn(g, dj('dungeon:36'))).toEqual([]);
  });

  it('« Préférer ma liste de souhaits »: the random dungeon is one that drops a wished item, when there is one', () => {
    const picks = (wishFirst: boolean, wish: string[]) => {
      const out = new Set<string>();
      for (let s = 1; s <= 16; s++) {
        const g = game(s);
        g.settings.wishFirst = wishFirst;
        g.settings.invitePolicy = 'none';
        g.player.wishlist.push(...wish);
        g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
        for (let t = 0; t < 120_000 && !g.queue?.final; t += CONFIG.tickMs) g.step();
        out.add(g.queue!.final!.dungeon.id);
      }
      return out;
    };
    expect(picks(true, [HELM.id!])).toEqual(new Set([SCHOLOMANCE]));
    expect(picks(true, [HELM.id!, BOOTS.id!])).toEqual(new Set([SCHOLOMANCE, LBRS]));
    // Off, or with nothing wished that drops in the pool, the random queue picks among the eight as before.
    expect(dropsOf(CONTENT, BARB).every((x) => x.dungeon.maxLevel < 55)).toBe(true);
    expect(picks(false, [HELM.id!]).size).toBeGreaterThan(2);
    expect(picks(true, [BARB]).size).toBeGreaterThan(2);
  });

  it('Needs a wished item whatever its score, at no patience cost, with the fair policy too', () => {
    const better: Item = { ...RING, id: undefined, name: 'Anneau meilleur', level: 80 };
    const g = game(2, { role: 'heal', equipment: { ring: better, ring2: { ...better } } });
    const ring = { ...RING };
    expect(policyChoice(g, ring, 'fair')).toBe('greed');
    expect(needCost(g, ring).patience).toBe(CONFIG.loot.patience.needNotUpgrade);
    g.dispatch({ type: 'wish', item: RING.id! });
    expect(policyChoice(g, ring, 'fair')).toBe('need');
    expect(policyChoice(g, ring, 'aggressive')).toBe('need');
    expect(needCost(g, ring)).toEqual({ patience: 0, rep: 0 });
    // A piece of the hero's Dungeon Set they lack is wanted too, wished or not (the set is collected); once owned, no more.
    const helm = { ...HELM };
    const g2 = game(2, { role: 'heal', equipment: { head: { ...HELM, id: undefined, name: 'Casque meilleur', level: 80, set: undefined } } });
    expect(policyChoice(g2, helm, 'fair')).toBe('need');
    expect(needCost(g2, helm).patience).toBe(0);
    g2.player.bag.push({ ...HELM });
    expect(policyChoice(g2, helm, 'fair')).toBe('greed');
    // What the class can't use stays a costly Need, wished or not.
    const cloth = { ...RING, id: undefined, name: 'Anneau de mage', use: ['Mage'] };
    expect(policyChoice(g, cloth, 'fair')).toBe('greed');
  });

  it('a wished item the hero gets leaves the list, in a gold line', () => {
    const g = game();
    g.dispatch({ type: 'wish', item: HELM.id! });
    g.dispatch({ type: 'wish', item: RING.id! });
    g.takeEvents();
    addBag(g, { ...HELM });
    expect(g.player.wishlist).toEqual([RING.id]);
    const line = chatLines(g).find((l) => l.text === `Ta liste de souhaits : ${HELM.name} obtenu !`);
    expect(line?.tone).toBe('gold');
    // Something not on the list says nothing of it.
    addBag(g, { ...BOOTS });
    expect(chatLines(g).some((l) => /liste de souhaits/.test(l.text))).toBe(false);
  });

  it('saves and loads the list, the world’s items only', () => {
    const next = new Game({ seed: 2, content: CONTENT, save: { ...defaultSave(CONTENT), wishlist: [HELM.id!, 'item:gone', HELM.id!] } });
    expect(next.player.wishlist).toEqual([HELM.id]);
  });
});

describe('the Dungeon Set', () => {
  it('is the class’s set, counted worn or in the bag', () => {
    const g = game(3, { role: 'heal', equipment: { head: { ...HELM } }, bag: [{ ...BOOTS }] });
    expect(gameSet(g)?.id).toBe('set:185');
    expect(gameSet(g)?.name).toBe('Wildheart');
    expect(heroSet(CONTENT, 'Mage', 'dps')?.id).toBe('set:181');
    expect(setOf(CONTENT, { ...GLOVES, set: undefined })?.id).toBe('set:185');
    expect([...ownedPieces(g.player, gameSet(g)!)].sort()).toEqual([BOOTS.id, HELM.id].sort());
    expect(setCount(g.player, gameSet(g)!)).toEqual([2, 8]);
  });

  it('is the spec’s: a feral druid chases Scholomance’s leather, a healer Wildheart, a respec switching them', () => {
    expect(heroSet(CONTENT, 'Druide', 'heal')?.name).toBe('Wildheart');
    expect(heroSet(CONTENT, 'Druide', 'tank')?.name).toBe('Cadaverous');
    expect(heroSet(CONTENT, 'Druide', 'dps')?.name).toBe('Cadaverous');
    // Where the class's own set suits every spec, it stays theirs: the warrior's Valor, tank or DPS.
    expect(heroSet(CONTENT, 'Guerrier', 'tank')?.name).toBe('Valor');
    expect(heroSet(CONTENT, 'Guerrier', 'dps')?.name).toBe('Valor');
    const g = game(3, { role: 'tank' });
    expect(gameSet(g)?.name).toBe('Cadaverous');
    // The wishlist's Dungeon Set follows the spec: Wildheart's helm is no feral piece to keep or Need.
    g.player.bag.push({ ...HELM });
    expect(keptPiece(g, g.player.bag[g.player.bag.length - 1])).toBe(false);
  });

  it('keeps a piece in the bag even when it is no upgrade, but not a second copy', () => {
    const better: Item = { ...BOOTS, id: undefined, name: 'Bottes meilleures', level: 80, set: undefined };
    const g = game(4, { role: 'heal', equipment: { feet: better }, bag: [{ ...BOOTS }, { ...BOOTS }] });
    const [first, second] = g.player.bag;
    expect(keptPiece(g, first)).toBe(true);
    expect(isJunk(g, first)).toBe(false);
    expect(isJunk(g, second)).toBe(true);
    // Worn, the bag's copy is a spare.
    const worn = game(4, { role: 'heal', equipment: { feet: { ...BOOTS } }, bag: [{ ...BOOTS }] });
    expect(isJunk(worn, worn.player.bag[0])).toBe(true);
  });
});

describe('the Dungeon Set\'s complements', () => {
  const feral = (more: Partial<ReturnType<typeof defaultSave>> = {}) => game(5, { role: 'dps', ...more });
  const extra = () => gameWish(feral()).extras[0].item;

  it('a missing complement is lacked and Needed, and the bag keeps its first copy only', () => {
    const id = extra();
    const g = feral();
    expect(wishItems(gameWish(g))).toContain(id);
    expect(lacksPiece(g, item(id))).toBe(true);
    expect(wanted(g, item(id))).toBe(true);
    const own = feral({ bag: [item(id), item(id)] });
    expect(lacksPiece(own, item(id))).toBe(false);
    const [first, second] = own.player.bag;
    expect(keptPiece(own, first)).toBe(true);
    expect(keptPiece(own, second)).toBe(false);
    expect(wishCount(own.player, gameWish(own)).extras[0]).toBe(1);
  });

  it('showsSet and the Town goal read the complements', () => {
    const w = gameWish(feral());
    const g = feral({ level: 59, bag: [item(extra())] });
    expect(showsSet(g)).toBe(true);
    // (Past the bag's size on purpose: the bag is a plain list.)
    const done = feral();
    done.player.bag.push(...wishItems(w).map(item));
    expect(nextGoals(done, '2026-W1').some((x) => x.id === 'set')).toBe(false);
    const part = feral({ bag: w.kept.map((x) => item(x.item)) });
    const goal = nextGoals(part, '2026-W1').find((x) => x.id === 'set');
    expect(goal?.text).toContain(`compléments 0 sur ${w.extras.length}`);
  });

  it('the pilot wishes the kept pieces first, then the complements, up to the cap', () => {
    const g = feral();
    simulate(g, 2000, { wishSet: true });
    const w = gameWish(g);
    const list = g.player.wishlist;
    expect(list.length).toBe(Math.min(CONFIG.wishlist.max, new Set([...w.kept.filter((x) => x.from.length).map((x) => x.item), ...w.extras.map((x) => x.item)]).size));
    const keptIds = w.kept.filter((x) => x.from.length).map((x) => x.item);
    expect(list.slice(0, Math.min(keptIds.length, list.length))).toEqual(keptIds.slice(0, list.length));
    if (list.length === CONFIG.wishlist.max && keptIds.length < list.length) expect(w.extras.map((x) => x.item)).toContain(list[keptIds.length]);
  });

  it('the panel lists the complements, and says « à chercher » once the kept pieces are owned', () => {
    const w = gameWish(feral());
    const html = setBlock(feral());
    expect(html).toContain('Compléments');
    for (const x of w.extras) expect(html).toContain(`data-pid="${x.item}"`);
    expect(html).not.toContain('à chercher');
    const part = feral({ bag: w.kept.map((x) => item(x.item)) });
    expect(setBlock(part)).toContain('à chercher');
    expect(tipSetLines(part, item(w.extras[0].item))).toContain('Complément de ta tenue de donjon');
  });
});
