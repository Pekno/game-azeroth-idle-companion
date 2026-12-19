import { describe, expect, it } from 'vitest';
import { newFight, type StoneOptions, type Unit } from '../../src/sim/combat/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { Rng } from '../../src/sim/rng.ts';
import { conjureStone, holdsItem, stonePockets } from '../../src/sim/stones.ts';
import { knownSpell } from '../../src/sim/known.ts';
import { isJunk } from '../../src/sim/player.ts';
import { nextUtility, usesOf, UTILITIES, utilityOf } from '../../src/sim/uses.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { dummy, hero, mate, rankOf } from './helpers/combat.ts';
import { talentsByName } from './helpers/talents.ts';

/*
 * The warlock's stones (sim/stones.ts): Create Healthstone, Firestone and Spellstone are utilities played out of fights that put the world's item in the bag, one of each at a time; the
 * hero uses a Healthstone and a Spellstone in a fight, once each (the dump's single-use items), on the item category's own cooldown.
 */

const MIN = 60_000;

function warlock(level: number, over: object = {}): Game {
  const g = new Game({ content: CONTENT, seed: 31, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Démoniste' as ClassId }), level, equipment: dollOf(CONTENT, 'Démoniste', level, 'blue'), ...over } });
  g.settings.invitePolicy = 'none';
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
  g.takeEvents();
  return g;
}

function until(g: Game, done: () => boolean, max = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

describe('the stone-making lines', () => {
  it('are utilities, never on the bar; the fight lines of the class are', () => {
    for (const line of ['Create Healthstone', 'Create Firestone', 'Create Spellstone']) {
      expect([...usesOf(CONTENT, 'Démoniste', line)]).toEqual(['utility']);
      expect(utilityOf(rankOf('Démoniste', line))).toBe('conjureItem');
    }
    for (const line of ['Drain Soul', 'Drain Mana', 'Soul Fire', 'Health Funnel']) expect([...usesOf(CONTENT, 'Démoniste', line)]).toEqual(['rotation']);
  });

  it('are made out of fights into the bag, once: a stone already held is not made again', () => {
    const g = warlock(40);
    const spell = knownSpell(g, 'Create Healthstone')!;
    expect(UTILITIES.conjureItem.holds(g, spell)).toBe(true);
    // The rest of the rest runs: the hero makes the stone when the mana is there.
    until(g, () => g.zone.phase === 'die');
    g.group[0].mana = 100;
    until(g, () => g.player.bag.some((it) => it.cast), 4 * MIN);
    const stone = g.player.bag.find((it) => it.cast)!;
    expect(stone.kind).toBe('potion');
    expect(stone.id).toBeTruthy();
    expect(holdsItem(g, stone.id!)).toBe(true);
    expect(UTILITIES.conjureItem.holds(g, spell)).toBe(false);
    expect(g.player.bag.filter((it) => it.id === stone.id)).toHaveLength(1);
  });

  it('makes the item that heals more for a warlock with Improved Healthstone', () => {
    const g = warlock(40);
    g.player.talents = talentsByName('Démoniste', { 'Improved Healthstone': 2 });
    const it = conjureStone(g, rankOf('Démoniste', 'Create Healthstone'))!;
    expect(it.cast?.pct).toBe(20);
    const plain = warlock(40);
    expect(conjureStone(plain, rankOf('Démoniste', 'Create Healthstone'))!.cast?.pct).toBeUndefined();
  });

  it('are kept from one outing to the next: never junk for the inn, worn or not', () => {
    const g = warlock(40);
    for (const id of ['item:5510', 'item:13700', 'item:5522']) {
      const it = instantiate(CONTENT, id)!;
      g.player.bag.push(it);
      expect(isJunk(g, it), id).toBe(false);
    }
  });

  it('wait for nothing the hero does not know: no stone at level 3', () => {
    expect(nextUtility(warlock(3))).toBeNull();
  });
});

/** A fight of the hero (a unit named « hero ») with the stones of the pocket, against a foe that hits. */
function duel(hp: number, stones: StoneOptions[], foe: Unit, seed = 7) {
  const u = hero('Guerrier', 60, 'tank', []);
  u.hp = hp * u.stats.hpMax;
  const f = newFight({ content: CONTENT, rng: new Rng(seed), party: [u], foes: [foe], log: true, logMax: 100_000, stones });
  return { f, u };
}

function stoneOf(g: Game, id: string): Pick<StoneOptions, 'spell'> & { item: ReturnType<typeof instantiate> } {
  const item = instantiate(CONTENT, id)!;
  g.player.bag.push(item);
  return { spell: item.cast!.spell, item };
}

describe('a Healthstone in a fight', () => {
  it('is eaten once under the potion’s threshold, off the bag, with its own cooldown', () => {
    const g = warlock(40);
    stoneOf(g, 'item:5512');
    const pockets = stonePockets(g)!;
    expect(pockets).toHaveLength(1);
    expect(pockets[0]).toMatchObject({ kind: 'heal', spell: 6262, cooldownMs: 120_000, below: CONFIG.potion.below });
    // A hero of the pocket’s id, at 18 % of its life, hit by a foe that wins.
    const foe = mate('Guerrier', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'foe' });
    const u = hero('Guerrier', 60, 'tank', [], 'hero');
    u.hp = 0.18 * u.stats.hpMax;
    const f = newFight({ content: CONTENT, rng: new Rng(3), party: [u], foes: [foe], log: true, logMax: 100_000, stones: pockets });
    f.advance(f.now + 20_000);
    const heals = f.log.filter((r) => r.kind === 'heal' && r.spell === 6262);
    expect(heals).toHaveLength(1);
    expect(heals[0].amount! + (heals[0].over ?? 0)).toBe(100);
    // Used up: gone from the bag, and its category (shared by every Healthstone) is cooling down for the next fight.
    expect(g.player.bag.some((it) => it.id === 'item:5512')).toBe(false);
    stoneOf(g, 'item:5511');
    const next = stonePockets(g)!;
    expect(next[0].spell).toBe(6263);
    expect(next[0].readyIn).toBe(120_000);
  });

  it('heals more when made by a warlock with the talent', () => {
    const g = warlock(40);
    g.player.talents = talentsByName('Démoniste', { 'Improved Healthstone': 2 });
    const it = conjureStone(g, rankOf('Démoniste', 'Create Healthstone'))!;
    const pockets = stonePockets(g)!;
    expect(pockets[0].pct).toBe(20);
    const foe = mate('Guerrier', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'foe' });
    const u = hero('Guerrier', 60, 'tank', [], 'hero');
    u.hp = 0.15 * u.stats.hpMax;
    const f = newFight({ content: CONTENT, rng: new Rng(3), party: [u], foes: [foe], log: true, logMax: 100_000, stones: pockets });
    f.advance(f.now + 20_000);
    const heal = f.log.find((r) => r.kind === 'heal' && r.spell === it.cast!.spell)!;
    const base = CONTENT.spells[it.cast!.spell].effects.find((e) => e.kind === 'heal');
    expect(heal.amount! + (heal.over ?? 0)).toBe(Math.round((base?.kind === 'heal' ? base.min : 0) * 1.2));
  });

  it('is left alone while the hero is winning or healthy', () => {
    const g = warlock(40);
    stoneOf(g, 'item:5512');
    const pockets = stonePockets(g)!;
    const u = hero('Guerrier', 60, 'tank', [], 'hero');
    const f = newFight({ content: CONTENT, rng: new Rng(3), party: [u], foes: [dummy(60)], log: true, logMax: 100_000, stones: pockets });
    f.advance(f.now + 20_000);
    expect(f.log.some((r) => r.kind === 'heal')).toBe(false);
  });
});

describe('a Spellstone in a fight', () => {
  it('is used by a wounded holder who takes magic damage: 400 points of magic absorbed, once', () => {
    const g = warlock(40);
    stoneOf(g, 'item:5522');
    const pockets = stonePockets(g)!;
    expect(pockets[0]).toMatchObject({ kind: 'absorb', spell: 128, cooldownMs: 180_000 });
    const foe = mate('Mage', 60, 'dps', 'Foe', null, [], { side: 'foe', id: 'foe' });
    foe.base.spellHit = 100;
    foe.dirty = true;
    const u = hero('Guerrier', 60, 'tank', [], 'hero');
    u.hp = 0.5 * u.stats.hpMax;
    const f = newFight({ content: CONTENT, rng: new Rng(3), party: [u], foes: [foe], log: true, logMax: 100_000, stones: pockets });
    f.advance(f.now + 8000);
    expect(f.log.filter((r) => r.kind === 'cast' && r.spell === 128 && r.by === 'hero')).toHaveLength(1);
    expect(f.log.some((r) => r.kind === 'absorb' && r.to === 'hero')).toBe(true);
    expect(g.player.bag.some((it) => it.id === 'item:5522')).toBe(false);
  });
});

void duel;
