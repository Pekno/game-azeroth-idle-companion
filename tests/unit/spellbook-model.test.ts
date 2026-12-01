import { describe, expect, it } from 'vitest';
import { barCells, BOOK_GRID, bookCells, bookFoot, bookRows, bookTabs, cellRect, dropAction, highestRank, linesFor, PAGE_CELLS, pages, poisonLayout, poisonPages, poisonRows, totemPages, totemRows, type PoisonRow } from '../../src/ui/spellbook-model.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { lineOf } from '../../src/content/index.ts';
import { barViewOf } from '../../src/sim/bar-cells.ts';
import { knownSet } from '../../src/sim/known.ts';
import { Game } from '../../src/sim/game.ts';
import { withTalents } from './helpers/talents.ts';
import { NO_TOTEM, setTotem } from '../../src/sim/totems.ts';

/*
 * The action bar's cells and the spellbook's pages as data (ui/spellbook-model.ts): a line at the highest rank known, a
 * greyed one with its level, the rows in level order, twelve to a page, and where each sits on the bar.
 */

const lines = linesFor(CONTENT, 'Mage');

/** Every rank id of the named lines of a class: the hero knows them all. */
const allOf = (cls: string, names: string[]) => new Set(linesFor(CONTENT, cls).filter((l) => names.includes(l.line)).flatMap((l) => l.ranks.map((r) => r.id)));

describe('the bar’s cells', () => {
  it('shows only the learned lines, compacted to the left, each at its highest rank, with its real slot', () => {
    const fireball = lines.find((l) => l.line === 'Fireball')!;
    const known = new Set([fireball.ranks[0].id, fireball.ranks[1].id]);
    const { cells, free } = barCells(CONTENT, 'Mage', known, ['Fireball', 'Frostbolt', null, 'Fireball']);
    // Frostbolt is not learned: hidden. The second Fireball name stays a separate cell of the same line.
    expect(cells.map((c) => c.slot)).toEqual([0, 3]);
    expect(cells[0].spell.id).toBe(fireball.ranks[1].id);
    expect(cells[0].line).toBe(fireball);
    // The free slots: after the last shown cell first, then the earlier holes.
    expect(free).toEqual([4, 5, 6, 7, 8, 9, 1, 2]);
    // A name the class doesn't have is a hole too.
    expect(barCells(CONTENT, 'Mage', known, ['Heroic Strike']).cells).toHaveLength(0);
  });

  it('never shows a posture line or a road line, learned or not', () => {
    const known = allOf('Druide', ['Bear Form', 'Cat Form', 'Travel Form', 'Wrath']);
    const { cells, free } = barCells(CONTENT, 'Druide', known, ['Bear Form', 'Travel Form', 'Wrath'], 'none');
    expect(cells.map((c) => c.line.line)).toEqual(['Wrath']);
    expect(free[0]).toBe(3);
    expect(free).toContain(0);
    const mage = allOf('Mage', ['Frost Armor', 'Fireball']);
    expect(barCells(CONTENT, 'Mage', mage, ['Frost Armor', 'Fireball']).cells.map((c) => c.line.line)).toEqual(['Fireball']);
  });

  it('hides a stance-gated line in another stance', () => {
    const known = allOf('Guerrier', ['Charge', 'Heroic Strike', 'Whirlwind']);
    const bar = ['Charge', 'Heroic Strike', 'Whirlwind'];
    const names = (form: 'battle' | 'defensive' | 'berserker') => barCells(CONTENT, 'Guerrier', known, bar, form).cells.map((c) => c.line.line);
    expect(names('battle')).toEqual(['Charge', 'Heroic Strike']);
    expect(names('defensive')).toEqual(['Heroic Strike']);
    expect(names('berserker')).toEqual(['Heroic Strike', 'Whirlwind']);
  });

  it('shows a stealth opener only with the Stealth posture', () => {
    const known = allOf('Voleur', ['Garrote', 'Sinister Strike']);
    const bar = ['Garrote', 'Sinister Strike'];
    expect(barCells(CONTENT, 'Voleur', known, bar, 'none').cells.map((c) => c.line.line)).toEqual(['Sinister Strike']);
    expect(barCells(CONTENT, 'Voleur', known, bar, 'stealth').cells.map((c) => c.line.line)).toEqual(['Garrote', 'Sinister Strike']);
  });

  it('knows the highest rank of a line', () => {
    const l = lines.find((x) => x.line === 'Fireball')!;
    expect(highestRank(l, new Set())).toBeNull();
    expect(highestRank(l, new Set([l.ranks[0].id, l.ranks[2].id]))).toBe(l.ranks[2]);
  });
});

describe('the spellbook’s rows and pages', () => {
  it('lists every line of the class in level order, with the rank known, the next to learn and the bar slot', () => {
    const fireball = lines.find((l) => l.line === 'Fireball')!;
    const rows = bookRows(CONTENT, 'Mage', new Set([fireball.ranks[0].id]), [null, 'Fireball']);
    expect(rows).toHaveLength(lines.length);
    for (let i = 1; i < rows.length; i++) expect(rows[i].first.level).toBeGreaterThanOrEqual(rows[i - 1].first.level);
    const row = rows.find((r) => r.line === fireball)!;
    expect(row.known?.id).toBe(fireball.ranks[0].id);
    expect(row.next).toBe(fireball.ranks[1]);
    expect(row.slot).toBe(1);
    const other = rows.find((r) => r.line.line === 'Frostbolt')!;
    // Nothing known: the first rank is the next to learn.
    expect(other).toMatchObject({ known: null, slot: null });
    expect(other.next).toBe(other.line.ranks[0]);
    expect(other.first).toBe(other.line.ranks[0]);
  });

  it('puts twelve cells on a page, and an empty class still has one page', () => {
    const rows = Array.from({ length: 30 }, (_, i) => i);
    const p = pages(rows);
    expect(p.map((x) => x.length)).toEqual([PAGE_CELLS, PAGE_CELLS, 6]);
    expect(pages([])).toEqual([[]]);
    expect(pages(rows, 10)).toHaveLength(3);
  });
});

describe('the totems tab', () => {
  const shaman = (level: number) => new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Chaman' }), level, role: 'dps' } });

  it('lists per element « Par défaut », the lines and « Aucun », with the automatic pick as the chosen row', () => {
    const rows = totemRows(shaman(40));
    const els = rows.filter((r) => r.kind === 'auto');
    // One « Par défaut » per element the class has lines of, in the order earth, fire, water, air.
    expect(els.map((r) => r.element)).toEqual(['earth', 'fire', 'water', 'air'].filter((e) => rows.some((r) => r.element === e)));
    expect(els.length).toBeGreaterThanOrEqual(3);
    expect(rows.filter((r) => r.chosen).map((r) => r.kind)).toEqual(els.map(() => 'auto'));
    expect(rows.find((r) => r.kind === 'auto' && r.element === 'fire')!.rank).toBe(rows.find((r) => r.line === 'Searing Totem')!.name);
  });

  it('cuts the tab into one page per element, each « Par défaut », its lines and « Aucun », at most a page long', () => {
    const g = shaman(40);
    const rows = totemRows(g);
    const all = totemPages(g);
    const elements = [...new Set(rows.map((r) => r.element))];
    // An element with no lines is skipped; each other one has a page of its own (more than a page of lines would run on to another).
    expect(all.length).toBeGreaterThanOrEqual(elements.length);
    expect(all.flat()).toEqual(rows);
    for (const page of all) {
      expect(page.length).toBeLessThanOrEqual(PAGE_CELLS);
      expect(new Set(page.map((r) => r.element)).size).toBe(1);
    }
    // Every element's first page opens on « Par défaut » and its last closes on « Aucun ».
    for (const el of elements) {
      const mine = all.filter((p) => p[0].element === el);
      expect(mine[0][0].kind).toBe('auto');
      expect(mine[mine.length - 1].at(-1)!.kind).toBe('none');
    }
    // The pages follow the elements' order.
    expect(all.map((p) => p[0].element)).toEqual(elements.flatMap((el) => all.filter((p) => p[0].element === el).map(() => el)));
  });

  it('moves « Choisi » to the pinned line or to « Aucun », and greys the lines not learned', () => {
    const g = shaman(40);
    expect(setTotem(g, 'earth', 'Stoneskin Totem')).toBe(true);
    expect(setTotem(g, 'fire', NO_TOTEM)).toBe(true);
    const rows = totemRows(g);
    const chosen = rows.filter((r) => r.chosen).map((r) => r.line ?? r.kind);
    expect(chosen.slice(0, 2)).toEqual(['Stoneskin Totem', 'none']);
    expect(chosen.slice(2).every((c) => c === 'auto')).toBe(true);
    const low = totemRows(shaman(1));
    expect(low.find((r) => r.kind === 'auto' && r.element === 'fire')!.rank).toBe('aucun');
  });

  it('holds no locked row, and at most twelve rows a page; a held Mana Tide keeps its reserve row', () => {
    const g = shaman(1);
    expect(totemRows(g).filter((r) => r.kind === 'line')).toEqual([]);
    for (const page of totemPages(g)) expect(page.length).toBeLessThanOrEqual(PAGE_CELLS);
    const hi = shaman(60);
    const tide = lineOf(CONTENT, 'Chaman', 'Mana Tide Totem');
    if (tide.talent !== undefined) hi.player.talents[tide.talent] = 1;
    expect(totemRows(hi).some((r) => r.kind === 'reserve' && r.line === 'Mana Tide Totem')).toBe(true);
  });
});

describe('the poisons tab', () => {
  it('holds learned lines only, with each hand’s heading on an even cell', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 30, role: 'dps' } });
    const rows = poisonRows(g);
    expect(rows.filter((r) => r.kind === 'head').length).toBeGreaterThan(0);
    for (const page of poisonPages(g)) {
      const at = poisonLayout(page);
      page.forEach((r, i) => { if (r.kind === 'head') expect(at[i] % 2).toBe(0); });
      expect(poisonLayout(page.slice(-1)).length).toBe(1);
      expect(at[at.length - 1] + 1).toBeLessThanOrEqual(PAGE_CELLS);
    }
    // A heading after an odd run is pushed to the next grid row.
    const head = { hand: 'main', kind: 'head' } as PoisonRow;
    const row = { hand: 'main', kind: 'line' } as PoisonRow;
    expect(poisonLayout([row, head, row])).toEqual([0, 2, 4]);
  });
});

describe('the book’s tabs', () => {
  const learned = (cls: string, names: string[]) => allOf(cls, names);

  it('has only « Général » and the trades on the real world, plus a shaman’s totems and a rogue’s poisons, and no tree', () => {
    const mage = bookTabs(CONTENT, 'Mage', 'humain', learned('Mage', ['Frostbolt']));
    expect(mage).toEqual(['general', 'professions']);
    expect(bookTabs(CONTENT, 'Chaman', 'orc', new Set())).toContain('totems');
    expect(bookTabs(CONTENT, 'Voleur', 'humain', new Set())).toContain('poisons');
    for (const [cls, race] of [['Mage', 'humain'], ['Chaman', 'orc'], ['Voleur', 'humain']] as const) {
      expect(bookTabs(CONTENT, cls, race, new Set()).some((t) => typeof t === 'number')).toBe(false);
    }
  });

  it('shows a tree tab after « Général » once a learned line is filed under it, and not for a hero who does not know it', () => {
    const c = withTalents();
    const tab = c.talentTabs.find((t) => t.cls === 'Mage')!.id;
    linesFor(c, 'Mage').find((l) => l.line === 'Frostbolt')!.tree = tab;
    expect(bookTabs(c, 'Mage', 'humain', learned('Mage', ['Frostbolt']))).toEqual(['general', tab, 'professions']);
    expect(bookTabs(c, 'Mage', 'humain', learned('Mage', ['Fireball']))).toEqual(['general', 'professions']);
  });
});

describe('the book’s cells', () => {
  const known = (cls: string, names: string[]) => allOf(cls, names);
  const bookOf = (cls: string, race: string, k: Set<number>, bar: (string | null)[] = []) => bookCells(CONTENT, cls, race, k, bar, 'general');

  it('lists only the learned lines, each at its highest rank', () => {
    const fb = lines.find((l) => l.line === 'Fireball')!;
    // The « Général » tab also lists the hero's race's racials (Classic's, from the world), whatever the class has learned: they are not lines of the class.
    const own = (cells: ReturnType<typeof bookOf>) => cells.filter((c) => !c.racial);
    expect(own(bookOf('Mage', 'humain', new Set()))).toEqual([]);
    expect(bookOf('Mage', 'humain', new Set()).length).toBeGreaterThan(0);
    const cells = own(bookOf('Mage', 'humain', new Set([fb.ranks[0].id, fb.ranks[1].id])));
    expect(cells.map((c) => c.line.line)).toEqual(['Fireball']);
    expect(cells[0].spell.id).toBe(fb.ranks[1].id);
    expect(cells[0].sub).toBe('Rang 2');
  });

  it('tells a rotation line, a posture and a utility apart, with the slot on the bar', () => {
    const cells = bookOf('Mage', 'humain', known('Mage', ['Fireball', 'Frost Armor', 'Conjure Water']), ['Fireball']);
    const by = (n: string) => cells.find((c) => c.line.line === n);
    expect(by('Fireball')).toMatchObject({ kind: 'rotation', slot: 0 });
    expect(by('Frost Armor')).toMatchObject({ kind: 'posture', slot: null });
    const conj = cells.find((c) => c.kind === 'utility');
    expect(conj?.sub.startsWith('Hors combat')).toBe(true);
  });

  it('numbers a stance-gated line on the bar when the hero is in that stance', () => {
    const known = allOf('Guerrier', ['Charge', 'Heroic Strike', 'Whirlwind']);
    const bar = ['Charge', 'Heroic Strike', 'Whirlwind'];
    const slotOf = (form: 'battle' | 'berserker') => bookCells(CONTENT, 'Guerrier', 'humain', known, bar, 'general', form).find((c) => c.line.line === 'Whirlwind')?.slot ?? null;
    expect(slotOf('berserker')).toBe(2);
    expect(slotOf('battle')).toBeNull();
  });

  it('covers every learned non-totem non-poison line of a level-20 mage exactly once over the tabs', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' });
    const g = new Game({ content: CONTENT, seed: 5, save: { ...save, level: 20 } });
    const kn = knownSet(g.player);
    const tabs = bookTabs(CONTENT, 'Mage', g.player.race, kn).filter((t) => t !== 'professions');
    const got = tabs.flatMap((t) => bookCells(CONTENT, 'Mage', g.player.race, kn, [], t).filter((c) => !c.racial).map((c) => c.line.line));
    // (The racials are cells of « Général » too, but not lines of the class: left out of the count.)
    const want = linesFor(CONTENT, 'Mage').filter((l) => highestRank(l, kn) && (!l.races || l.races.includes(g.player.race))).map((l) => l.line);
    expect([...got].sort()).toEqual([...want].sort());
    expect(new Set(got).size).toBe(got.length);
  });

  it('puts twelve cells on a page and the last one inside the frame’s page area', () => {
    expect(BOOK_GRID.cols * BOOK_GRID.rows).toBe(PAGE_CELLS);
    const [x, y, w, h] = cellRect(PAGE_CELLS - 1);
    expect(x).toBeGreaterThanOrEqual(24);
    expect(y).toBeGreaterThanOrEqual(80);
    expect(x + w).toBeLessThanOrEqual(24 + 312);
    expect(y + h).toBeLessThanOrEqual(80 + 340);
  });
});

describe('dropAction', () => {
  it('places a line on a slot or on the first free one, swaps two slots, removes a slot dragged off', () => {
    expect(dropAction({ line: 'Fireball' }, { slot: 3 }, [4])).toEqual({ type: 'placeSpell', line: 'Fireball', slot: 3 });
    expect(dropAction({ line: 'Fireball' }, 'bar', [4, 5])).toEqual({ type: 'placeSpell', line: 'Fireball', slot: 4 });
    expect(dropAction({ line: 'Fireball' }, 'bar', [])).toBeNull();
    expect(dropAction({ slot: 1 }, { slot: 2 }, [])).toEqual({ type: 'swapSlots', a: 1, b: 2 });
    expect(dropAction({ slot: 1 }, { slot: 1 }, [])).toBeNull();
    expect(dropAction({ slot: 1 }, 'off', [])).toEqual({ type: 'removeSlot', slot: 1 });
    expect(dropAction({ line: 'Fireball' }, 'off', [])).toBeNull();
  });
});

describe('the foot strip’s priority', () => {
  it('a picked spell first, then « Barre vide » for a bar arranged to nothing, else the hint', () => {
    const g = new Game({ seed: 1, content: CONTENT, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Mage' }) });
    expect(bookFoot(false, barViewOf(g).cells.length)).toBe('hint');
    for (let i = 0; i < 10; i++) g.dispatch({ type: 'removeSlot', slot: i });
    expect(g.player.bar?.every((n) => n === null)).toBe(true);
    expect(barViewOf(g).cells).toEqual([]);
    expect(bookFoot(false, barViewOf(g).cells.length)).toBe('empty');
    expect(bookFoot(true, 0)).toBe('pick');
  });
});
