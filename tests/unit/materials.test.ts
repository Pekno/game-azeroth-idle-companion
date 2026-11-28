import { describe, expect, it, vi } from 'vitest';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';
import { easyDungeon } from './helpers/fight.ts';
import { assertContent } from '../../src/content/index.ts';
import { opensInto } from '../../src/sim/buffs.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, simulate } from '../../src/sim/headless.ts';
import { expectedDrops, instantiate } from '../../src/sim/loot-table.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { bagPut, innSale, isJunk, itemCount } from '../../src/sim/player.ts';
import { createRun } from '../../src/sim/run.ts';

/* The skinning of dungeon and raid corpses and the clams (2026-11-09). */

vi.setConfig({ testTimeout: 120_000 });

const MIN = 60_000;
const RAGEFIRE = 'dungeon:389';
const CLAM = 'item:5523';
const BIG_CLAM = 'item:7973';
const CORE_LEATHER = 'item:17012';

const lines = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A hero at 60 who clears Ragefire Chasm (its creatures fall in a blow), with Skinning at `skill` (none: without it). */
function clear(skill: number | null, content = assertContent(easyDungeon(CONTENT, RAGEFIRE))) {
  const save = { ...trainedSave(content, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: 'zone:12', ...(skill ? { professions: { skinning: { skill, max: Math.max(75, skill) } } } : {}) };
  const init = { content, seed: 11, save };
  const g = new Game(init);
  const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, dj(RAGEFIRE), 700, mates, false);
  g.mode = 'dungeon';
  const r = g.run;
  for (let t = 0; t < 40 * MIN && !r.summary; t += 1000) simulate(g, 1000, { kickNinjas: true });
  expect(r.summary).toBe('done');
  return { g, init };
}

describe('skinning in dungeons and raids', () => {
  it('Core Leather is on a skinning table of Molten Core', () => {
    const tables = [...CONTENT.dungeons, ...CONTENT.raids].filter((d) => [...d.bosses.map((b) => b.skin), ...d.packs.flatMap((p) => p.mobs.map((m) => m.skin))].some((t) => t && expectedDrops(CONTENT, t).has(CORE_LEATHER)));
    expect(tables.map((d) => d.id)).toContain('raid:409');
  });

  it('a hero with Skinning skins the corpses of a won fight (one line a fight); a hero without it draws nothing and plays as if the tables were not there', () => {
    const { g } = clear(300);
    const skinned = lines(g).filter((l) => /^Tu dépèces \d+ corps\.$/.test(l));
    expect(skinned.length).toBeGreaterThan(0);
    const bare = clear(null);
    const stripped = structuredClone(assertContent(easyDungeon(CONTENT, RAGEFIRE)));
    for (const d of [...stripped.dungeons, ...stripped.raids]) {
      for (const b of d.bosses) delete b.skin;
      for (const p of d.packs) for (const m of p.mobs) delete m.skin;
    }
    const a = fingerprint(bare.g);
    expect(fingerprint(clear(null, assertContent(stripped)).g)).toBe(a);
    expect(fingerprint(g)).not.toBe(a);
  });

  it('a skill under what the creatures ask skins nothing, and says so', () => {
    const { g } = clear(1);
    const said = lines(g);
    expect(said.some((l) => /^Tu dépèces/.test(l))).toBe(false);
    expect(said.some((l) => /pour dépecer/.test(l))).toBe(true);
  });

  it('a session with skinning wins plays identical from the same seed (the run is set up by hand here, so there is no journal to replay)', () => {
    expect(fingerprint(clear(300).g)).toBe(fingerprint(clear(300).g));
  });
});

describe('opening a clam', () => {
  const hero = () => new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, zone: 'zone:12' } });

  it('« Ouvrir » consumes one clam, rolls its table on rng.craft (the loot stream stays where it was) and puts the contents in the bag', () => {
    const g = hero();
    const twin = hero();
    bagPut(g, instantiate(CONTENT, BIG_CLAM)!, 3);
    const into = opensInto(CONTENT, BIG_CLAM);
    expect(into.length).toBeGreaterThan(1);
    g.dispatch({ type: 'useItem', bagIndex: g.player.bag.findIndex((b) => b.id === BIG_CLAM) });
    expect(itemCount(g.player, BIG_CLAM)).toBe(2);
    expect(g.player.bag.some((b) => b.id && into.includes(b.id))).toBe(true);
    expect(g.rng.loot.next()).toBe(twin.rng.loot.next());
  });

  it('is junk unless the hero knows a recipe asking what it opens into', () => {
    const g = hero();
    bagPut(g, instantiate(CONTENT, CLAM)!, 1);
    const clam = g.player.bag.find((b) => b.id === CLAM)!;
    expect(isJunk(g, clam)).toBe(true);
    g.player.crafts.blacksmithing = { skill: 110, max: 150, spec: null };
    g.player.recipes.push('recipe:6517');
    expect(isJunk(g, clam)).toBe(false);
    expect(innSale(g).n).toBe(0);
    expect(itemCount(g.player, CLAM)).toBe(1);
  });
});
