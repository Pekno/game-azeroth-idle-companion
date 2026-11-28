import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { validateContent, buildContent, BASE } from '../../src/content/index.ts';
import { sanitizeV4 } from '../../src/save/migrate.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { World } from '../../src/content/types.ts';
import type { Item } from '../../src/sim/types.ts';
import { SpellBook, type SpellCols } from '../../tools/import-cmangos/effects.ts';

/*
 * Gear's spells and random suffixes (2026-10-30): the importer turns an item's equip/use/proc spells into French tooltip
 * lines and its RandomProperty into the suffixes it rolls on a drop (« of the Monkey »); `instantiate` rolls one from the loot
 * stream. Display only: none of it feeds the score.
 */

const withSuffixes = Object.values(CONTENT.items).filter((it) => it.suffixPool);
/** A template's pool, resolved: its suffixes with their weights. */
const poolOf = (it: Item) => CONTENT.suffixPools[it.suffixPool!].map(([id, w]) => ({ ...CONTENT.suffixes[id], w }));

describe('the imported suffixes and effects', () => {
  it('the world has them: a ring of the Monkey type item rolls, a trinket has its lines', () => {
    expect(withSuffixes.length).toBeGreaterThan(1500);
    // Stored once: far fewer pools than items.
    expect(Object.keys(CONTENT.suffixPools).length).toBeLessThan(withSuffixes.length / 2);
    expect(Object.values(CONTENT.items).filter((it) => it.effects).length).toBeGreaterThan(1000);
    const justice = CONTENT.items['item:11815'];
    expect(justice.name).toBe('Hand of Justice');
    expect(justice.effects).toContain('Équipé : +20 à la puissance d’attaque.');
    expect(justice.effects?.some((l) => l.startsWith('Chances quand vous touchez : '))).toBe(true);
  });

  it('every suffix has a name, a weight, known stats or effect lines', () => {
    for (const it of withSuffixes) {
      for (const s of poolOf(it)) {
        expect(s.name.trim(), it.id).not.toBe('');
        expect(s.w, it.id).toBeGreaterThan(0);
        expect(s.stats.length + (s.effects?.length ?? 0), `${it.id} ${s.name}`).toBeGreaterThan(0);
      }
    }
  });

  it('the validation refuses a bad suffix or an empty effect line', () => {
    const bad = structuredClone(CONTENT) as unknown as { items: Record<string, Item> };
    const id = withSuffixes[0].id!;
    const w = bad as unknown as World;
    const poolId = bad.items[id].suffixPool!;
    const pool = w.suffixPools[poolId];
    pool[0][1] = 0;
    pool.push(['suffix:nope', 1]);
    w.suffixes[pool[1][0]].stats = [{ stat: 'Chance', v: 3 }];
    bad.items['item:11815'].effects = [' '];
    bad.items[withSuffixes[1].id!].suffixPool = 'pool:nope';
    const errors = validateContent(buildContent(BASE, bad as never)).join('\n');
    expect(errors).toContain(`suffixPools.${poolId}[0]`);
    expect(errors).toContain('unknown suffix "suffix:nope"');
    expect(errors).toContain(`suffixes.${pool[1][0]}.stats[0]`);
    expect(errors).toContain('unknown suffix pool "pool:nope"');
    expect(errors).toMatch(/item:11815.effects/);
  });
});

describe('instantiate', () => {
  const tpl = withSuffixes.find((it) => it.slot === 'ring' && poolOf(it).length > 5)!;
  const rolls = (seed: number, n: number): Item[] => {
    const rng = new Rng(seed);
    return Array.from({ length: n }, () => instantiate(CONTENT, tpl.id!, rng)!);
  };

  it('rolls a suffix from the stream: same seed, same items; a different suffix over many drops', () => {
    expect(rolls(5, 12)).toEqual(rolls(5, 12));
    expect(new Set(rolls(5, 60).map((it) => it.name)).size).toBeGreaterThan(3);
  });

  it('names and fills the item, and never leaves the suffixes on an instance', () => {
    for (const it of rolls(9, 30)) {
      expect(it.suffixPool).toBeUndefined();
      expect(it.id).toBe(tpl.id);
      const same = poolOf(tpl).filter((x) => it.name === `${tpl.name} ${x.name}`);
      expect(same.length, it.name).toBeGreaterThan(0);
      // Suffixes of one name differ by their values (one per item level band): one of them gives exactly these stats.
      const sum = (s: Item['stats'], stat: string) => s.find((x) => x.stat === stat)?.v ?? 0;
      expect(same.some((s) => s.stats.every((b) => sum(it.stats, b.stat) === b.v + sum(tpl.stats, b.stat))), it.name).toBe(true);
    }
    // The template itself is untouched.
    expect(CONTENT.items[tpl.id!].name).toBe(tpl.name);
  });

  it('without an Rng the template stays unrolled (a preview), and an item without suffixes draws nothing', () => {
    expect(instantiate(CONTENT, tpl.id!)).toMatchObject({ name: tpl.name, suffixPool: tpl.suffixPool });
    const plain = Object.values(CONTENT.items).find((it) => it.slot && !it.suffixPool)!;
    const a = new Rng(1);
    const b = new Rng(1);
    instantiate(CONTENT, plain.id!, a);
    expect(a.next()).toBe(b.next());
  });
});

describe('the effect lines', () => {
  /** A spell_template of one spell: its auras as [aura, base points, misc, amplitude]. */
  const book = (auras: Array<[number, number, number?, number?]>, name = 'Test Spell', school = 0): SpellBook => {
    const row: Record<string, number | string> = { Id: 1, SpellName: name, School: school };
    auras.forEach(([aura, bp, misc = 0, amp = 0], i) => Object.assign(row, { [`Effect${i + 1}`]: 6, [`EffectApplyAuraName${i + 1}`]: aura, [`EffectBasePoints${i + 1}`]: bp, [`EffectBaseDice${i + 1}`]: 1, [`EffectMiscValue${i + 1}`]: misc, [`EffectAmplitude${i + 1}`]: amp }));
    const cols: SpellCols = { rows: [[1]], num: (_r, c) => Number(row[c] ?? 0), str: (_r, c) => String(row[c] ?? '') };
    return new SpellBook(cols);
  };
  const lines = (auras: Array<[number, number, number?, number?]>) => book(auras).describe(1, false).lines;

  it('writes the genre\'s lines in French', () => {
    expect(lines([[135, 21, 126]])).toEqual(['Équipé : Augmente les soins prodigués par les sorts et effets de 22 au maximum.']);
    expect(lines([[99, 23], [124, 23]])).toEqual(['Équipé : +24 à la puissance d’attaque.']);
    expect(lines([[85, 3]])).toEqual(['Équipé : Rend 4 points de mana toutes les 5 sec.']);
    expect(lines([[52, 0]])).toEqual(['Équipé : Augmente vos chances d’infliger un coup critique de 1 %.']);
    expect(lines([[30, 6, 95]])).toEqual(['Équipé : Défense augmentée de +7.']);
    expect(lines([[22, 9, 4]])).toEqual(['+10 à la résistance au Feu']);
    expect(lines([[13, 25, 126], [135, 25, 0]])).toEqual(['Équipé : Augmente les dégâts et les soins produits par les sorts et effets magiques de 26 au maximum.']);
    expect(lines([[13, 19, 32]])).toEqual(['Équipé : Augmente les dégâts infligés par les sorts d’Ombre de 20 au maximum.']);
  });

  it('turns a stat aura into a stat bonus for an enchantment, a line otherwise', () => {
    expect(book([[29, 14, 1]]).describe(1, true)).toMatchObject({ stats: [{ stat: 'Agilité', v: 15 }], lines: [] });
    expect(book([[29, 14, 1]]).describe(1, false).lines).toEqual(['Équipé : Augmente votre Agilité de 15.']);
  });

  it('names an aura it has no line for by its spell, and reports it', () => {
    const d = book([[107, 7]], 'Improved Moonfire').describe(1, false);
    expect(d.lines).toEqual(['Équipé : Improved Moonfire.']);
    expect(d.unmapped).toEqual([107]);
  });

  it('writes use and chance-on-hit spells by their English name', () => {
    expect(book([]).itemLines([{ id: 1, trigger: 0 }, { id: 1, trigger: 2 }]).lines).toEqual(['Utiliser : Test Spell', 'Chances quand vous touchez : Test Spell']);
  });
});

describe('the save', () => {
  it('keeps an item\'s effects lines, and drops non-strings', () => {
    const ring = { name: 'Anneau du Singe', quality: 'green', kind: 'ring', slot: 'ring', use: [], level: 20, price: 5, stats: [], effects: ['Équipé : x', '', 3] };
    const s = sanitizeV4({ ...defaultSave(CONTENT), bag: [ring] }, defaultSave(CONTENT));
    expect(s.bag[0].effects).toEqual(['Équipé : x']);
  });
});
