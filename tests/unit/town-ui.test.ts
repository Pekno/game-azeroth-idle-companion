import { beforeEach, describe, expect, it, vi } from 'vitest';
import { soldTiers, supplyKinds as realSupplyKinds } from '../../src/sim/road.ts';
import type { SupplyKind } from '../../src/sim/types.ts';
import { CONTENT, game } from './helpers/content.ts';

/*
 * The goods vendor sells the potions, the innkeeper food and drink only (issue #27, ui/town.ts): the innkeeper's grid and restock have
 * no potion, the goods vendor's « Potions » rows are the sold tiers of each potion kind the hero needs (a mana row for a hero with a mana
 * pool: the sim lane's `supplyKinds` adds it, stubbed here), the words say who sells what.
 */

// Until the sim's `supplyKinds` gives a mana pool's hero the mana potion, a test turns it on: the real function, `mana` added.
let withMana = false;
vi.mock('../../src/sim/road.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/road.ts')>();
  return { ...real, supplyKinds: (g: Parameters<typeof real.supplyKinds>[0]): SupplyKind[] => (withMana && !real.supplyKinds(g).includes('mana') ? [...real.supplyKinds(g), 'mana'] : real.supplyKinds(g)) };
});

const { doorStatus, goodCells, innGoods, keepTip, potionText, potionViews } = await import('../../src/ui/town.ts');

beforeEach(() => {
  withMana = false;
});

const mage = (level: number) => game(1, { cls: 'Mage', race: 'humain', level });

describe('the innkeeper: food and drink only', () => {
  it('has no potion in its grid: the food, and for a hero who drinks the drink, in two columns of six', () => {
    const g = mage(30);
    expect(realSupplyKinds(g)).toContain('drink');
    const cells = goodCells(g);
    expect(new Set(cells.map(([v]) => v.kind))).toEqual(new Set(['food', 'drink']));
    expect(cells.filter(([, c]) => c === 0).every(([v]) => v.kind === 'food')).toBe(true);
    expect(cells.filter(([, c]) => c === 1).every(([v]) => v.kind === 'drink')).toBe(true);
    expect(cells).toHaveLength(12);
  });

  it('puts the food alone down the left column for a hero with no mana pool', () => {
    const g = game(1, { cls: 'Guerrier', race: 'humain', level: 30 });
    expect(realSupplyKinds(g)).not.toContain('drink');
    expect(goodCells(g).every(([v, c]) => v.kind === 'food' && c === 0)).toBe(true);
  });

  it('has no potion in its door’s stock line, mana potion or not', () => {
    withMana = true;
    const g = mage(30);
    expect(goodCells(g).some(([v]) => v.kind === 'mana' || v.kind === 'potion')).toBe(false);
    expect(doorStatus(g, 'inn').lines.join(' · ')).toMatch(/^Nourriture \d+\/\d+ · Boisson \d+\/\d+$/);
  });

  it('says « le marchand » where a potion is kept and « l’aubergiste » where a meal is', () => {
    const g = mage(30);
    expect(keepTip(g, 'potion')).toContain('Le marchand te revend');
    expect(keepTip(g, 'mana')).toContain('Le marchand te revend');
    expect(keepTip(g, 'food')).toContain('L’aubergiste te revend');
  });
});

describe('the goods vendor’s potions', () => {
  it('are the sold tiers of the healing potion for a hero with no mana pool, in level order', () => {
    const g = game(1, { cls: 'Guerrier', race: 'humain', level: 30 });
    const views = potionViews(g);
    expect(views.map((v) => `${v.kind}:${v.tier.name}`)).toEqual(['potion:Lesser Healing Potion']);
    expect(views.every((v) => soldTiers(CONTENT, v.kind).some((t) => t.item === v.tier.item))).toBe(true);
  });

  it('add the mana potion for a hero with a mana pool, healing first', () => {
    withMana = true;
    const g = mage(30);
    expect(potionViews(g).map((v) => `${v.kind}:${v.tier.name}:${v.tier.level}`)).toEqual(['potion:Lesser Healing Potion:3', 'mana:Lesser Mana Potion:14']);
  });

  it('are greyed above the hero’s level, with the reason, and bought at their own level', () => {
    withMana = true;
    const g = mage(10);
    const [heal, mana] = potionViews(g);
    expect([heal.reached, mana.reached]).toEqual([true, false]);
    expect(mana.tier.level).toBe(14);
    // (The sim lane's supplyBlock reads its own `supplyKinds`: until it has the mana kind, the mana row's reason is « Tu n’en as pas l’usage. ».)
    expect(mana.block1).toBeTruthy();
    expect(heal.heal).toBe('Rend 140 à 180 points de vie');
    expect(mana.heal).toBe('Rend 280 à 360 points de mana');
  });

  it('count the tier carried only', () => {
    const g = mage(30);
    g.player.supplies.potion = 4;
    const carried = innGoods(g, 'potion').filter((v) => v.isCarried);
    expect(carried).toHaveLength(1);
    expect(carried[0].carried).toBe(4);
    expect(innGoods(g, 'potion').filter((v) => !v.isCarried).every((v) => v.carried === 0)).toBe(true);
  });
});

describe('a potion in words', () => {
  const lesserHealing = CONTENT.supplies.potion.find((t) => t.name === 'Lesser Healing Potion')!;
  const lesserMana = CONTENT.supplies.mana.find((t) => t.name === 'Lesser Mana Potion')!;

  it('says the healing potion’s line as before', () => {
    expect(potionText(lesserHealing)).toBe('Rend 140 à 180 points de vie. Bue d’elle-même sous 20 % de vie, quand le combat tourne mal, ou à la main d’un clic droit (une toutes les 2 min).');
  });

  it('says the mana potion’s: what it restores, when it is drunk, the shared cooldown', () => {
    expect(potionText(lesserMana, 'mana')).toBe('Rend 280 à 360 points de mana. Bue d’elle-même sous 20 % de mana quand elle manquerait avant la fin du combat, ou à la main d’un clic droit (une toutes les 2 min, partagée avec les potions de soins).');
  });
});
