import { spellById } from '../content/index.ts';
import type { ClassSpellLine, Content, SpellDef } from '../content/types.ts';
import { ROTATION_SLOTS } from './bar.ts';
import { formAllowsSpell } from './combat/spells.ts';
import type { Form } from './combat/types.ts';
import type { Game } from './game.ts';
import { knownSet } from './known.ts';
import { heroForm, playedBar } from './trainer.ts';
import { onBar } from './uses.ts';
import type { ClassId } from './types.ts';

/*
 * What the action bar shows: only what the hero can cast now, left to right. Pure, so the UI (ui/menubar.ts) and the scenes
 * (render/zone-scene.ts, render/arena.ts: which slot a blow of the records presses) read the same cells.
 */

/** A shown slot of the bar: the real slot (0-9) the line sits on, the line, and the spell it plays now (the highest rank known). */
export interface BarCell {
  slot: number;
  line: ClassSpellLine;
  spell: SpellDef;
}

/** The cells in order (they are drawn at wells 0..n−1) and the real slots that are free to drop a line on. */
export interface BarView {
  cells: BarCell[];
  /** The real slots that are empty or hold a line that is hidden now: after the last shown cell first, then the earlier holes. */
  free: number[];
}

/**
 * The bar's cells for the line names of the bar (null: an empty slot) and the hero's form. A line is shown when the hero has
 * learned a rank of it, it has a rotation use (never a posture, a road spell or a utility alone: uses.ts) and the form lets
 * it be cast (a stance-gated line only in its stance, a stealth opener only in stealth, a beast's claws only in its form).
 */
export function barCells(content: Content, cls: ClassId, known: ReadonlySet<number>, bar: ReadonlyArray<string | null>, form: Form = 'none'): BarView {
  const lines = content.classSpells[cls]?.lines ?? [];
  const cells: BarCell[] = [];
  const hidden: number[] = [];
  for (let slot = 0; slot < ROTATION_SLOTS; slot++) {
    const name = bar[slot];
    const own = name ? lines.find((l) => l.line === name) : undefined;
    // (A racial active is on the bar from the start: its one rank is known.)
    const line = own ?? (name ? content.racialLines?.[cls]?.[name] : undefined);
    let best: ClassSpellLine['ranks'][number] | null = null;
    if (line) for (const r of line.ranks) if (known.has(r.id) || !own) best = r;
    const spell = best ? spellById(content, best.id) : null;
    if (line && best && spell && onBar(content, cls, line.line) && formAllowsSpell(form, spell)) cells.push({ slot, line, spell });
    else hidden.push(slot);
  }
  const last = cells.length ? cells[cells.length - 1].slot : -1;
  return { cells, free: [...hidden.filter((s) => s > last), ...hidden.filter((s) => s < last)] };
}

/** The bar as the hero has it now (their bar, known spells and posture in effect). */
export const barViewOf = (g: Game): BarView => barCells(g.content, g.player.cls, knownSet(g.player), playedBar(g), heroForm(g));
