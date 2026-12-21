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

// The pictures are the UI atlas's (a page the unit tests don't decode): the rows' markup is what is read here.
vi.mock('../../src/assets/index.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../src/assets/index.ts')>()), itemIcon: () => 'icon.png', im: () => '<img>', crest: () => null, uiIcon: () => 'icon.png' }));

const { bgSectionHtml, doorStatus, goodCells, innGoods, keepTip, potionText, potionViews, quartermasterHtml } = await import('../../src/ui/town.ts');
const { bgFactionHere, rankShop } = await import('../../src/sim/quartermaster.ts');
const { CONFIG } = await import('../../src/sim/config.ts');
const { instantiate } = await import('../../src/sim/loot-table.ts');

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

/* The quartermaster's tab and the emissary's « Champs de bataille » (issue #243, steps 7 and 8). */

const RANK6 = CONFIG.honor.ranks[5]!.min;
const AB_MARK = 'item:20559';
const HIGHLANDS = CONTENT.zones.find((z) => z.name === 'Arathi Highlands')!.id;
const knight = (rp: number, marks = 0, over: Record<string, unknown> = {}) => {
  const g = game(7, { cls: 'Warrior', race: 'humain', level: 60, gold: 10_000_000, honor: { week: '', kills: 0, points: 0, rp, best: 0, last: null }, ...over } as never);
  g.zone.shop = { t: 0 };
  if (marks) {
    const it = instantiate(CONTENT, AB_MARK)!;
    it.count = marks;
    g.player.bag.push(it);
  }
  return g;
};

describe('the quartermaster’s page', () => {
  it('holds both sections, the hero’s rank and gold, a row a rank good with its pill', () => {
    const g = knight(RANK6, 7);
    const html = quartermasterHtml(g);
    expect(html).toContain('>Équipement de grade<');
    expect(html).toContain('>Marques d’honneur<');
    expect(html).toContain('Ton grade : ');
    expect((html.match(/data-act="buyRank"/g) ?? []).length).toBeGreaterThan(3);
    expect(html).toContain('Grade 2');
    expect(html).toContain('data-act="markTurnIn"');
    expect(html).toContain('(7 en sac)');
  });

  it('greys a row above the rank, with its reason written under it, and leaves the reachable ones open', () => {
    const g = knight(RANK6);
    const shop = rankShop(g);
    const high = shop.find((r) => r.rank > 6)!;
    const low = shop.find((r) => r.rank <= 6)!;
    const row = (id: string) => quartermasterHtml(g).split('<div class="rrow">').find((r) => r.includes(`data-item="${id}"`))!;
    expect(row(high.good.item)).toMatch(/<button class="btn" data-act="buyRank"[^>]*disabled/);
    expect(row(high.good.item)).toMatch(/<div class="snote rwhy">Grade \d+ requis \(/);
    expect(row(low.good.item)).not.toContain('disabled');
  });

  it('says why a hand-in is greyed (no Mark) and says something at rank 0 with no Mark', () => {
    const html = quartermasterHtml(knight(0));
    expect(html).toContain('Aucun grade');
    expect(html).toMatch(/<div class="snote rwhy">Il te manque \d+ marques?\./);
    expect(html).toMatch(/data-act="markTurnIn"[^>]*disabled/);
  });

  it('says « Porté » for a worn piece, with no button', () => {
    const g = knight(RANK6);
    const row = rankShop(g).find((r) => r.rank <= 6)!;
    g.player.equipment[row.item.slot!] = instantiate(CONTENT, row.good.item)!;
    const html = quartermasterHtml(g).split('<div class="rrow">').find((r) => r.includes(`data-mtip="${row.good.item}"`))!;
    expect(html).toContain('Porté');
    expect(html).not.toContain('data-act="buyRank"');
  });

  it('shows the hint for the Arathi Basin goods only once the hero has a standing with its faction', () => {
    const g = knight(RANK6);
    expect(quartermasterHtml(g)).not.toContain('Biens de ');
    g.player.reputations['faction:509'] = 100;
    expect(quartermasterHtml(g)).toContain('Biens de League of Arathor');
  });

  it('is the tenth tab’s door: the rank and the Marks, gold with news', () => {
    const g = knight(RANK6, 3);
    const st = doorStatus(g, 'quartermaster');
    expect(st.lines[1]).toBe('3 marques');
    expect(st.tone).toBe('gold');
  });
});

describe('the emissary’s « Champs de bataille »', () => {
  const at = (zone: string, race = 'humain') => {
    const g = game(7, { cls: 'Warrior', race, level: 60, gold: 10_000_000, zone } as never);
    g.player.reputations[race === 'humain' ? 'faction:509' : 'faction:510'] = CONFIG.reputation.ranks[3]!.min;
    g.zone.shop = { t: 0 };
    return g;
  };

  it('is the League of Arathor’s goods in the Arathi Highlands for the Alliance and the Defilers’ for the Horde', () => {
    for (const [race, id] of [['humain', 'faction:509'], ['orc', 'faction:510']] as const) {
      const g = at(HIGHLANDS, race);
      const f = bgFactionHere(g)!;
      expect(f.id).toBe(id);
      const html = bgSectionHtml(g, f);
      expect(html).toContain('>Champs de bataille<');
      expect(html).toContain('data-act="buyBgGood"');
      expect(html).toMatch(/Dès (Amical|Honoré|Révéré|Exalté)/);
    }
  });

  it('greys a good above the standing with its reason written under it', () => {
    const g = at(HIGHLANDS);
    g.player.reputations['faction:509'] = 0;
    const html = bgSectionHtml(g, bgFactionHere(g)!);
    expect(html).toMatch(/data-act="buyBgGood"[^>]*disabled/);
    expect(html).toMatch(/<div class="snote rwhy">Il faut être /);
  });

  it('is absent from any other zone and for a Warsong faction', () => {
    const other = CONTENT.zones.find((z) => z.id !== HIGHLANDS)!.id;
    expect(bgFactionHere(at(other))).toBeNull();
    expect(Object.keys(CONFIG.bg.officers)).not.toContain('faction:890');
  });

  it('leaves the zone’s own faction at the door where no quartermaster of it stands (#516: his page is his place’s), the section alone on the page', () => {
    const g = at(HIGHLANDS);
    expect(doorStatus(g, 'emissary').lines[0]).toBe('League of Arathor');
  });
});
