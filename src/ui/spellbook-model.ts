import { enOf } from '../content/names.ts';
import { tr } from '../i18n/index.ts';
import { lineOf, racialsOf, spellById } from '../content/index.ts';
import type { ClassSpellLine, ClassSpellRank, Content, SpellDef, TotemElement } from '../content/types.ts';
import type { Form } from '../sim/combat/types.ts';
import { classTabs } from '../sim/talents.ts';
import { ROTATION_SLOTS } from '../sim/bar.ts';
import { raceById } from '../sim/hero.ts';
import type { Game } from '../sim/game.ts';
import { knownSet, knownSpell } from '../sim/known.ts';
import { HAND_FR, NO_POISON, poisonHands, poisonLines, poisonsDef, poisonIsAuto, poisonOptions, resolvePoison, type PoisonHand } from '../sim/poisons.ts';
import { CONFIG } from '../sim/config.ts';
import { ELEMENT_FR, elementOf, NO_TOTEM, resolveTotem, totemElements, totemIsAuto, totemLines, totemOptions, totemsDef } from '../sim/totems.ts';
import { ROLE_LABEL } from '../sim/text.ts';
import { usesOf, type SpellUse } from '../sim/uses.ts';
import type { ClassId } from '../sim/types.ts';
import { barCells } from '../sim/bar-cells.ts';
import type { Rect } from '../assets/types.ts';
import type { Command } from '../sim/commands.ts';

/*
 * The action bar and the spellbook as plain data (no DOM): the bar's cells (the lines the hero can cast, at the highest rank
 * they know) and the spellbook's rows, in pages of twelve cells. The UI draws them; the tests read them.
 */

/** The bar's shown cells (sim/bar-cells.ts: only what the hero can cast now, left to right). */
export { barCells, type BarCell, type BarView } from '../sim/bar-cells.ts';

/** The class's lines (the world's `classSpells`), or none for a class without. */
export const linesFor = (content: Content, cls: string): readonly ClassSpellLine[] => content.classSpells[cls]?.lines ?? [];

/** The highest rank of a line the hero knows (null: none). */
export function highestRank(line: ClassSpellLine, known: ReadonlySet<number>): ClassSpellRank | null {
  let best: ClassSpellRank | null = null;
  for (const r of line.ranks) if (known.has(r.id)) best = r;
  return best;
}

/** A tab of the book: « Général », a talent tree (`TalentTab.id`), the totems, the poisons or the professions. */
export type BookTab = 'general' | number | 'totems' | 'poisons' | 'professions';

/** The tab a line is filed under: its tree, else « Général ». */
export const tabOfLine = (line: ClassSpellLine): BookTab => line.tree ?? 'general';

/** The book's tabs in order: « Général », the class's trees that hold a learned line (never an empty one), the totems, the poisons, the professions. */
export function bookTabs(content: Content, cls: ClassId, race: string, known: ReadonlySet<number>): BookTab[] {
  const totems = new Set(totemLines(content, cls));
  const poisons = new Set(poisonLines(content, cls));
  const filed = new Set<BookTab>();
  for (const line of linesFor(content, cls)) {
    if (totems.has(line.line) || poisons.has(line.line)) continue;
    if (line.races && !line.races.includes(race)) continue;
    if (highestRank(line, known)) filed.add(tabOfLine(line));
  }
  const out: BookTab[] = ['general'];
  for (const t of classTabs(content, cls)) if (filed.has(t.id)) out.push(t.id);
  if (totemsDef(content, cls)) out.push('totems');
  if (poisonsDef(content, cls)) out.push('poisons');
  out.push('professions');
  return out;
}

/** A row of the spellbook: a line, what the hero knows of it, what waits at the trainer, and its place on the bar. */
export interface BookRow {
  line: ClassSpellLine;
  /** The highest known rank's spell (null: the line is not learned yet). */
  known: SpellDef | null;
  /** The rank shown when none is known: the first. */
  first: ClassSpellRank;
  /** The next rank to learn (null: the line is complete). Its level may be above the hero's. */
  next: ClassSpellRank | null;
  /** The bar slot (0-based) the line sits on, or null. */
  slot: number | null;
  /** What the line is for (sim/uses.ts): the rotation, a posture, the road, a utility out of fights. */
  uses: ReadonlySet<SpellUse>;
}

/** Every line of the class as a row (the posture tab lists the posture lines, the « Sorts » tab the others: `bookRows(…).filter(…)`), the first ranks' levels in order (then the lines' names). */
export function bookRows(content: Content, cls: ClassId, known: ReadonlySet<number>, bar: ReadonlyArray<string | null>): BookRow[] {
  return linesFor(content, cls)
    .map((line): BookRow => {
      const best = highestRank(line, known);
      const at = best ? line.ranks.indexOf(best) : -1;
      const slot = bar.findIndex((n, i) => n === line.line && i < ROTATION_SLOTS);
      return {
        line,
        known: best ? spellById(content, best.id) : null,
        first: line.ranks[0],
        next: line.ranks[at + 1] ?? null,
        slot: slot >= 0 ? slot : null,
        uses: usesOf(content, cls, line.line),
      };
    })
    .sort((a, b) => a.first.level - b.first.level || (a.line.line < b.line.line ? -1 : 1));
}

/** A spellbook page holds this many cells (a grid of 2 columns by 6 rows). */
export const PAGE_CELLS = 12;

/** The cells in pages of `PAGE_CELLS` (an empty class still has one page). */
export function pages<T>(rows: readonly T[], per = PAGE_CELLS): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += per) out.push(rows.slice(i, i + per));
  return out.length ? out : [[]];
}

/** What a cell of the book is for: the rotation (goes on the bar), a posture (a click adopts it), a utility (out of fights, on the road), a passive. */
export type BookCellKind = 'rotation' | 'posture' | 'utility' | 'passive';

/** A cell of a spell tab: a learned line at its highest rank. */
export interface BookCell {
  line: ClassSpellLine;
  spell: SpellDef;
  kind: BookCellKind;
  /** The small line under the name: « Rang N », « Passif », a utility's use; empty on a posture (the UI's badge fills it). */
  sub: string;
  /** The line's index in the shown bar (`barCells`' view), or null. */
  slot: number | null;
  /** A racial of the hero's race (« Général » only): its French line, the tooltip of a passive (an active's goes through `spell-tip.ts`). */
  racial?: { text: string };
}

/** The French line of a racial, by its English name (the base's texts); '' when the base has none. */
export function racialText(content: Content, race: string, name: string): string {
  return raceById(content, race)?.racials.find((r) => r.spell === name)?.text ?? '';
}

/** The use a utility cell shows, by its kind. */
const USE_FR: Record<string, string> = { road: tr('Sur la route'), utility: tr('Hors combat') };

/**
 * The learned lines of a tab as cells, at their highest rank, the first ranks' levels in order (then the names). The totem and poison
 * lines keep their own tabs; a line the race may not have is left out.
 */
export function bookCells(content: Content, cls: ClassId, race: string, known: ReadonlySet<number>, bar: ReadonlyArray<string | null>, tab: BookTab, form: Form = 'none'): BookCell[] {
  const shown = barCells(content, cls, known, bar, form).cells;
  const out: BookCell[] = [];
  for (const line of linesFor(content, cls)) {
    if (tabOfLine(line) !== tab) continue;
    if (line.races && !line.races.includes(race)) continue;
    const best = highestRank(line, known);
    if (!best) continue;
    const uses = usesOf(content, cls, line.line);
    if (uses.has('totem') || uses.has('poison')) continue;
    const kind: BookCellKind = uses.has('rotation') ? 'rotation' : uses.has('posture') ? 'posture' : uses.has('utility') || uses.has('road') ? 'utility' : 'passive';
    const multi = line.ranks.length > 1;
    const use = uses.has('road') ? USE_FR.road : USE_FR.utility;
    const sub = kind === 'rotation' ? (multi ? tr`Rang ${line.ranks.indexOf(best) + 1}` : '')
      : kind === 'passive' ? tr('Passif')
      : kind === 'utility' ? (multi ? tr`${use} · Rang ${line.ranks.indexOf(best) + 1}` : use)
      : '';
    const at = shown.findIndex((c) => c.line === line);
    out.push({ line, spell: spellById(content, best.id), kind, sub, slot: at >= 0 ? shown[at].slot : null });
  }
  out.sort((a, b) => a.line.ranks[0].level - b.line.ranks[0].level || (a.line.line < b.line.line ? -1 : 1));
  return tab === 'general' ? [...out, ...racialCells(content, cls, race, shown)] : out;
}

/**
 * The hero's racials as cells, in the race's order, after the class's lines: an active is a rotation cell (draggable, on the bar from the start),
 * a passive an inert one (« Passif », no drag, its text in the tooltip). None while the world has no racials.
 */
function racialCells(content: Content, cls: ClassId, race: string, shown: ReturnType<typeof barCells>['cells']): BookCell[] {
  const out: BookCell[] = [];
  for (const r of racialsOf(content, race)) {
    const text = racialText(content, race, enOf(r));
    if (r.kind === 'active') {
      const line = content.racialLines?.[cls]?.[enOf(r)];
      if (!line) continue;
      const at = shown.findIndex((c) => c.line.line === enOf(r));
      out.push({ line: { ...line, fr: r.name }, spell: spellById(content, line.ranks[0].id), kind: 'rotation', sub: tr('Racial actif'), slot: at >= 0 ? shown[at].slot : null, racial: { text } });
    } else {
      out.push({ line: { line: enOf(r), fr: r.name, ranks: [{ id: r.id, rank: 1, level: 1, price: 0 }] }, spell: { icon: r.icon } as SpellDef, kind: 'passive', sub: tr('Racial passif'), slot: null, racial: { text } });
    }
  }
  return out;
}

/** The grid of a spell page: 2 columns by 6 rows, row-major, inside the frame's `page` area [24, 80, 312, 340]. */
export const BOOK_GRID = { cols: 2, rows: 6, x: [26, 182], y0: 82, dy: 48, w: 152, h: 44 } as const;

/** The i-th cell's rectangle on a page (0 to 11). */
export function cellRect(i: number): Rect {
  const { cols, x, y0, dy, w, h } = BOOK_GRID;
  return [x[i % cols], y0 + dy * Math.floor(i / cols), w, h];
}

/** What the foot strip says first: a picked spell, else an empty bar (`shown`: the bar's cells), else the hint (or the posture). */
export function bookFoot(picked: boolean, shown: number): 'pick' | 'empty' | 'hint' {
  return picked ? 'pick' : shown === 0 ? 'empty' : 'hint';
}

/** The page's foot strip: a left half for text, a right half for buttons. */
export const FOOT_RECT: Rect = [26, 372, 308, 22];

/** What a drag or a click-and-place carries: a line of the book or a slot of the bar. */
export type DropFrom = { line: string } | { slot: number };
/** Where it lands: a slot, the bar (the first free slot) or off the bar. */
export type DropTo = { slot: number } | 'bar' | 'off';

/** The command a drop makes, or null when it does nothing. `free` is the bar's free slots, first to fill first (`barCells`' `free`). */
export function dropAction(from: DropFrom, to: DropTo, free: readonly number[]): Command | null {
  if ('line' in from) {
    if (to === 'off') return null;
    if (to === 'bar') return free.length ? { type: 'placeSpell', line: from.line, slot: free[0] } : null;
    return { type: 'placeSpell', line: from.line, slot: to.slot };
  }
  if (to === 'off') return { type: 'removeSlot', slot: from.slot };
  if (to === 'bar') return null;
  return to.slot === from.slot ? null : { type: 'swapSlots', a: from.slot, b: to.slot };
}

/** A row of the totems tab: an element's « Par défaut », one of its lines (learned or not) or « Aucun ». */
export interface TotemRow {
  element: TotemElement;
  /** What « Choisir » sends: '' for « Par défaut », the line, or NO_TOTEM for « Aucun ». */
  val: string;
  kind: 'auto' | 'line' | 'none' | 'reserve';
  /** The line, for the tooltip; absent on « Par défaut » and « Aucun ». */
  line?: string;
  name: string;
  /** The element's French name, on « Par défaut » only. */
  tag: string;
  /** The small print: the rank, the automatic pick's name, or the level and price while the line is not learned. */
  rank: string;
  locked: boolean;
  /** The spell the icon comes from (the known rank, or the first while locked); null on « Aucun ». */
  spell: SpellDef | null;
  /** The pick now in force for the element. */
  chosen: boolean;
  /** The tooltip of a row that is not a spell. */
  stip?: string;
}

/**
 * The row of a reserve totem (Mana Tide Totem: `TotemsDef.reserve`) for a hero who holds it: no pick, so no button, a line of small print saying
 * when it comes down by itself. Null while the hero does not hold the talent that grants it.
 */
function reserveRow(g: Game, element: TotemElement, line: string): TotemRow | null {
  const cls = g.player.cls;
  const l = lineOf(g.content, cls, line);
  const held = l.talent === undefined ? !!knownSpell(g, line) : (g.player.talents[l.talent] ?? 0) > 0;
  if (!held) return null;
  const below = Math.round(CONFIG.combat.conditions.evocationBelow * 100);
  return {
    element, val: '', kind: 'reserve', line, name: l.fr, tag: '', rank: tr`Posé tout seul sous ${below} % de mana`, locked: false,
    spell: knownSpell(g, line) ?? spellById(g.content, l.ranks[0].id), chosen: false,
  };
}

/**
 * The totems tab as data: per element the class has lines of (earth, fire, water, air), « Par défaut » (the automatic pick, by name),
 * each line and « Aucun », the elements one after the other (`totemPages` cuts them into the tab's pages).
 */
export function totemRows(g: Game): TotemRow[] {
  const cls = g.player.cls;
  const rows: TotemRow[] = [];
  for (const element of totemElements(g.content, cls)) {
    const auto = resolveTotem(g.content, cls, g.hero.role, element, knownSet(g.player), g.player.level, g.mode !== 'zone' || g.group.length > 1);
    const autoName = auto ? lineOf(g.content, cls, auto).fr : tr('aucun');
    const pick = g.player.totems[element];
    const isAuto = totemIsAuto(g, element);
    // (A reserve line is no pick of its element: its row sits after the lines, with no button.)
    const reserve = (totemsDef(g.content, cls)?.reserve ?? []).filter((x) => elementOf(g.content, cls, x) === element);
    for (const o of totemOptions(g, element)) {
      if (o.kind === 'line' && reserve.includes(o.value!)) continue;
      if (o.kind === 'none') for (const line of reserve) {
        const row = reserveRow(g, element, line);
        if (row) rows.push(row);
      }
      const base = { element, name: o.label, tag: '', rank: '', locked: false, spell: null, val: o.value ?? '' };
      if (o.kind === 'auto') {
        rows.push({
          ...base, kind: 'auto', tag: ELEMENT_FR[element], rank: autoName, spell: auto ? knownSpell(g, auto) : null, chosen: isAuto,
          stip: tr`Le totem de ta spécialité (${ROLE_LABEL[g.hero.role]}) parmi ce que tu as appris : ${autoName}. Il suit l’entraînement.`,
        });
      } else if (o.kind === 'none') {
        rows.push({ ...base, kind: 'none', chosen: pick === NO_TOTEM, stip: tr('Aucun totem de cet élément.') });
      } else {
        // Learned lines only: the ones to come are the trainer's « Plus tard ».
        if (!o.spell) continue;
        const l = lineOf(g.content, cls, o.value!);
        rows.push({
          ...base, kind: 'line', line: o.value!, spell: o.spell,
          rank: l.ranks.length > 1 ? tr`Rang ${o.spell.rank}` : '',
          chosen: !isAuto && pick === o.value,
        });
      }
    }
  }
  return rows;
}

/** A row of the poisons tab: a hand's heading, then its « Par défaut », one of its lines (learned or not) and « Aucun ». */
export interface PoisonRow {
  hand: PoisonHand;
  kind: 'head' | 'auto' | 'line' | 'none';
  /** What « Choisir » sends: '' for « Par défaut », the line, or NO_POISON for « Aucun ». */
  val: string;
  /** The line, for the tooltip; absent on a heading, « Par défaut » and « Aucun ». */
  line?: string;
  name: string;
  /** The small print: the rank, the automatic pick's name, or the level and price while the line is not learned. */
  rank: string;
  locked: boolean;
  /** The spell the icon comes from (the known rank, or the first while locked); null on a heading and « Aucun ». */
  spell: SpellDef | null;
  /** The pick now in force for the hand. */
  chosen: boolean;
  /** The chosen row's cast: queued behind the fight (waiting) or running (casting); none otherwise. */
  cast: 'none' | 'waiting' | 'casting';
  /** The tooltip of a row that is not a spell. */
  stip?: string;
}

/**
 * The poisons tab as data: per hand that holds a weapon (« Main droite », « Main gauche »), its heading, « Par défaut » (the
 * automatic pick, by name), each line and « Aucun ». One row per line, so the tab grows with the class's list.
 */
export function poisonRows(g: Game): PoisonRow[] {
  const cls = g.player.cls;
  const rows: PoisonRow[] = [];
  const z = g.zone;
  for (const hand of poisonHands(g)) {
    // (Each hand has its own automatic pick: Deadly Poison on the off hand, Instant Poison on the main hand.)
    const auto = resolvePoison(g.content, cls, g.hero.role, knownSet(g.player), g.player.level, undefined, hand);
    const autoName = auto ? lineOf(g.content, cls, auto).fr : tr('aucun');
    const pick = g.player.poisons[hand];
    const isAuto = poisonIsAuto(g, hand);
    const casting = z.cast?.why === 'poison' && z.cast.hand === hand ? (z.phase === 'cast' ? 'casting' : 'waiting') : 'none';
    rows.push({ hand, kind: 'head', val: '', name: HAND_FR[hand], rank: '', locked: false, spell: null, chosen: false, cast: 'none' });
    for (const o of poisonOptions(g, hand)) {
      const base = { hand, name: o.label, rank: '', locked: false, spell: null, val: o.value ?? '', cast: 'none' as const };
      if (o.kind === 'auto') {
        rows.push({
          ...base, kind: 'auto', rank: autoName, spell: auto ? knownSpell(g, auto) : null, chosen: isAuto, cast: isAuto ? casting : 'none',
          stip: tr`Le poison de ta spécialité (${ROLE_LABEL[g.hero.role]}) parmi ce que tu as appris : ${autoName}. Il suit l’entraînement.`,
        });
      } else if (o.kind === 'none') {
        rows.push({ ...base, kind: 'none', chosen: pick === NO_POISON, stip: tr('Aucun poison sur cette arme.') });
      } else {
        if (!o.spell) continue;
        const l = lineOf(g.content, cls, o.value!);
        const chosen = !isAuto && pick === o.value;
        rows.push({
          ...base, kind: 'line', line: o.value!, spell: o.spell,
          rank: l.ranks.length > 1 ? tr`Rang ${o.spell.rank}` : '',
          chosen, cast: chosen ? casting : 'none',
        });
      }
    }
  }
  return rows;
}

/** The cells a poison row takes: a hand's heading is a full row (two cells), the others one. */
const poisonSpan = (r: PoisonRow): number => (r.kind === 'head' ? BOOK_GRID.cols : 1);

/** The cell index of each row of a poisons page: a heading starts a grid row (an even index) and takes both columns. */
export function poisonLayout(rows: readonly PoisonRow[]): number[] {
  const at: number[] = [];
  let c = 0;
  for (const r of rows) {
    if (r.kind === 'head' && c % BOOK_GRID.cols) c++;
    at.push(c);
    c += poisonSpan(r);
  }
  return at;
}

/** The cells a page of poison rows needs (the layout's end). */
function poisonCells(rows: readonly PoisonRow[]): number {
  const at = poisonLayout(rows);
  return rows.length ? at[rows.length - 1] + poisonSpan(rows[rows.length - 1]) : 0;
}

/** Cuts rows into pages of PAGE_CELLS cells, a heading never alone at a page's end. */
function cutPoison(rows: PoisonRow[]): PoisonRow[][] {
  const out: PoisonRow[][] = [];
  let cur: PoisonRow[] = [];
  for (const r of rows) {
    if (poisonCells([...cur, r]) > PAGE_CELLS) {
      out.push(cur);
      cur = [];
    }
    cur.push(r);
  }
  if (cur.length) out.push(cur);
  return out.length ? out : [[]];
}

/** The poisons tab's pages: both hands on one page when they fit, else one page per hand (a hand with more lines than a page holds runs on). */
export function poisonPages(g: Game): PoisonRow[][] {
  const rows = poisonRows(g);
  if (poisonCells(rows) <= PAGE_CELLS) return [rows];
  return poisonHands(g).flatMap((h) => cutPoison(rows.filter((r) => r.hand === h)));
}

/**
 * The totems tab's pages: one per element (earth, fire, water, air; an element with no line is skipped), each « Par défaut », the
 * element's lines and « Aucun », at most PAGE_CELLS rows (an element with more lines than a page holds runs on to a second page).
 */
export function totemPages(g: Game): TotemRow[][] {
  const rows = totemRows(g);
  return totemElements(g.content, g.player.cls).flatMap((el) => pages(rows.filter((r) => r.element === el)));
}
