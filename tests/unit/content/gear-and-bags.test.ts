import { describe, expect, it } from 'vitest';
import { CLIENT, CONTENT } from '../helpers/content.ts';
import { BAG_SIZES, bagFrameId } from '../../../src/assets/frames.ts';
import { validateContent } from '../../../src/content/index.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { classRoles, playableClasses } from '../../../src/sim/hero.ts';
import { heroSet, setFit } from '../../../src/sim/sets.ts';
import { bossShare } from '../../../src/sim/draws.ts';
import { runChance } from '../../../src/sim/wishlist.ts';
import { loose, type Loose } from './shared.ts';

describe('the world’s item sets', () => {
  it('validate, with sets whose pieces say so and drop where they say', () => {
    const sets = Object.values(CONTENT.sets);
    // (21 since the dungeons' bosses are the client's encounters: Postmaster Malown drops The Postmaster, the Ring of Law Savage Gladiator Chain.)
    expect(sets).toHaveLength(21);
    for (const s of sets) {
      expect(s.pieces.some((p) => p.from.length), s.id).toBe(true);
      for (const p of s.pieces) {
        expect(CONTENT.items[p.item].set, p.item).toBe(s.id);
        // Each source's table does drop it: the run's chance there is at least that source's per kill (a drawn boss's, in the runs that fight it: issue #233).
        for (const src of p.from) {
          const d = CONTENT.dungeons.find((x) => x.id === src.dungeon)!;
          expect(runChance(CONTENT, d, p.item), `${p.item} in ${src.dungeon}`).toBeGreaterThanOrEqual(src.chance * (src.boss != null ? bossShare(d, src.boss) : 1) - 1e-5);
        }
      }
    }
  });

  it('give every spec of every class a Dungeon Set it Needs, dropping in the 55-60 dungeons: the class’s eight pieces but for the feral druid', () => {
    for (const c of playableClasses(CONTENT)) {
      for (const r of classRoles(CONTENT, c)) {
        const s = heroSet(CONTENT, c, r);
        const at = `${c} ${r}`;
        expect(s, at).not.toBeNull();
        expect(setFit(CONTENT, s!, c, r), at).toBeGreaterThanOrEqual(CONFIG.gear.fit.need);
        expect(s!.pieces.filter((p) => p.from.length).length, at).toBeGreaterThanOrEqual(5);
        for (const p of s!.pieces) for (const src of p.from) expect(CONTENT.dungeons.find((d) => d.id === src.dungeon)!.maxLevel, `${at}: ${p.item}`).toBeGreaterThanOrEqual(58);
        if (c === 'Druide' && r !== 'heal') continue;
        // The melee « Amélioration » shaman (#12) has no set of his own: Elements is the caster's and healer's, so he wears the Savage Gladiator set, shared with the warrior, paladin and hunter (5 pieces).
        if (c === 'Chaman' && r === 'dps') {
          expect(s!.name, at).toBe('Savage Gladiator');
          expect(s!.cls, at).toEqual(['Guerrier', 'Paladin', 'Chasseur', 'Chaman']);
          expect(s!.pieces, at).toHaveLength(5);
          continue;
        }
        expect(s!.cls, at).toEqual([c]);
        expect(s!.pieces, at).toHaveLength(8);
      }
    }
  });
});

describe('the world’s bags', () => {
  const client = CLIENT as { items: Record<string, string>; art: Record<string, { areas?: Record<string, unknown> }> };
  const bags = Object.entries(CONTENT.items).filter(([, it]) => it.kind === 'bag');

  it('the Town merchant sells Classic’s four brown bags, each a bag of the world with its cells, its price and its icon', () => {
    // The general goods vendors' unlimited bags (npc_vendor): the pouch, the satchel, the heavy bag, the huge sack; copper for one.
    expect(CONTENT.merchant.bags.map((b) => [b.item, CONTENT.items[b.item].name, CONTENT.items[b.item].slots, b.price])).toEqual([
      ['item:4496', 'Small Brown Pouch', 6, 500],
      ['item:4498', 'Brown Leather Satchel', 8, 2500],
      ['item:4497', 'Heavy Brown Bag', 10, 20000],
      ['item:4499', 'Huge Brown Sack', 12, 100000],
    ]);
    for (const b of CONTENT.merchant.bags) {
      expect(CONTENT.items[b.item], b.item).toMatchObject({ kind: 'bag' });
      expect(CONTENT.items[b.item].slot, b.item).toBeUndefined();
      expect(Number.isInteger(b.price) && b.price > 0, b.item).toBe(true);
      expect(client.items[b.item], `the icon of ${b.item}`).toBeTypeOf('string');
    }
  });

  it('every bag of the world holds an even number of cells from 4 to 20, has no slot on the doll, and has a frame of its size with every area', () => {
    // The bags the dungeons, the nodes and the quests give, besides the merchant's: Classic's general containers (the soul, herb and enchanting bags and quivers stay junk).
    expect(bags.length).toBeGreaterThanOrEqual(CONTENT.merchant.bags.length);
    expect(bags.every(([, it]) => it.slot === undefined && it.stats.length === 0)).toBe(true);
    for (const [id, it] of bags) {
      expect(BAG_SIZES, `${id} ${it.name}: ${it.slots} cells`).toContain(it.slots);
      const f = client.art[bagFrameId(it.slots!)];
      expect(f, `the frame of ${id}`).toBeDefined();
      for (const a of ['portrait', 'title', 'close', ...Array.from({ length: it.slots! }, (_, i) => `slot${i + 1}`)]) expect(f.areas?.[a], `${bagFrameId(it.slots!)}.${a}`).toBeDefined();
    }
    // Every item of the other kinds has no cells.
    expect(Object.values(CONTENT.items).filter((it) => it.kind !== 'bag' && it.slots !== undefined)).toEqual([]);
  });

  it('the quests that give a bag name it in a reward the validation accepts (a bag has no slot)', () => {
    const given = CONTENT.zones.flatMap((z) => z.quests.flatMap((q) => [...(q.reward?.items ?? []), ...(q.reward?.choices ?? [])])).filter((id) => CONTENT.items[id].kind === 'bag');
    expect(given.length).toBeGreaterThanOrEqual(1);
  });

  it('are checked: even cells from 4 to 20 on a bag only, no slot, a merchant list of bags with a price, each once', () => {
    const p = loose();
    const [id] = bags[0];
    p.items[id].slots = 5;
    p.items[id].slot = 'chest';
    p.items['item:118'].slots = 6;
    expect(validateContent(p).join(' ')).toMatch(new RegExp(`items\\.${id}\\.slots: a bag expects an even number of cells from 4 to 20`));
    expect(validateContent(p).join(' ')).toMatch(new RegExp(`items\\.${id}\\.slot: a bag has no slot on the doll`));
    expect(validateContent(p).join(' ')).toMatch(/items\.item:118\.slots: only a bag has cells/);
    for (const slots of [2, 22, 30, 7, 0, undefined]) {
      const q = loose();
      q.items[id].slots = slots;
      expect(validateContent(q).join(' '), String(slots)).toMatch(/slots: a bag expects an even number of cells from 4 to 20/);
    }
    const q = loose();
    q.merchant.bags = [{ item: 'item:4496', price: 0 }, { item: 'item:118', price: 5 }, { item: 'item:4498', price: 2.5 }, { item: 'item:4498', price: 10 }, { item: 'item:0', price: 1 }];
    const errors = validateContent(q).join(' ');
    expect(errors).toMatch(/merchant\.bags\[0\]\.price: expected copper/);
    expect(errors).toMatch(/merchant\.bags\[1\]\.item: expected a bag of the world/);
    expect(errors).toMatch(/merchant\.bags\[2\]\.price: expected copper/);
    expect(errors).toMatch(/merchant\.bags: expected each bag once/);
    expect(errors).toMatch(/merchant\.bags\[4\]\.item: expected a bag of the world/);
    const none = loose();
    none.merchant.bags = [];
    expect(validateContent(none).join(' ')).toMatch(/merchant\.bags: expected a non-empty list/);
    const gone = loose();
    delete gone.merchant;
    expect(validateContent(gone).join(' ')).toMatch(/merchant: expected \{ bags: \[\{ item, price \}\] \}/);
    // (A dozen validations of the whole world: over the default 5 s when the workers share the machine.)
  }, 30_000);

  it('checks a base’s schools: magic ones, a non-empty list, a weapon base only', () => {
    const p = loose();
    const wand = p.itemBases.find((b: Loose) => b.kind === 'wand');
    expect(wand.schools.length).toBeGreaterThan(1);
    wand.schools = ['physical'];
    expect(validateContent(p).join('\n')).toMatch(/\.schools: expected a non-empty list of magic schools/);
    wand.schools = [];
    expect(validateContent(p).join('\n')).toMatch(/\.schools: expected a non-empty list of magic schools/);
    const q = loose();
    const armor = q.itemBases.find((b: Loose) => b.armor != null && b.weapon == null);
    armor.schools = ['fire'];
    expect(validateContent(q).join('\n')).toMatch(/\.schools: only a weapon base has schools/);
  }, 30_000);
});
