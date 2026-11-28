import type { PowerKind, SpellDef } from '../content/types.ts';
import { castBlock, cost, type CastBlock } from './combat/spells.ts';
import type { Fight, Unit } from './combat/types.ts';
import { castCostPct } from './uses.ts';
import type { Game } from './game.ts';

/*
 * What a shown cell of the action bar looks like at this moment, apart from its sweep: the client dims a button whose spell
 * cannot be used for now (no power, no points, out of range) and leaves it in place. Pure, so the bar (ui/menubar.ts) and the
 * tests read the same rule. A form that does not allow the spell never reaches the bar (barCells hides it), so `form` is left undimmed.
 */

/** The class a cell wears, written on the slot: out of power (blue), dim (desaturated), too far or too close (red); '' undimmed. */
export type SlotLook = '' | 'oom' | 'dim' | 'far';

/** The look of a block: `power` is blue, `range` red, `combo`, `health`, `lock`, `gear` (a shield spell with no shield) and `reactive` (Overpower and Revenge before their proc) dim; `form` and `swing` (already queued, the client lights it) leave the cell alone. */
export function slotLook(block: CastBlock | null): SlotLook {
  switch (block) {
    case 'power': return 'oom';
    case 'combo': case 'health': case 'lock': case 'reactive': case 'gear': return 'dim';
    case 'range': return 'far';
    default: return '';
  }
}

/** In a fight: the hero unit's block for the spell, its finisher's points read on the foe it targets (null: the unit's own count, as `canCast` reads it). */
export function fightBlock(hero: Unit, spell: SpellDef, fight: Fight): CastBlock | null {
  const foe = hero.target ? (fight.units.get(hero.target) ?? null) : undefined;
  return castBlock(hero, spell, fight, false, foe);
}

/** The hero's power out of a fight: its kind and how full it is (0..100 for rage and energy; mana's is `mana`, a percent). */
export interface IdlePower {
  kind: PowerKind;
  pct: number | null;
  mana: number;
}

/**
 * Out of a fight: a finisher has no points, a reactive spell has no proc, and a spell costs more than the hero holds of its power (a warrior's rage is down,
 * a mage's mana is low). A spell of another power than the hero's now (a form's) is left alone.
 */
export function idleBlock(g: Game, spell: SpellDef, p: IdlePower): CastBlock | null {
  if (spell.comboReq) return 'combo';
  // (Overpower and Revenge wait for their proc: out of a fight there is none, the client greys them.)
  if (spell.reactive) return 'reactive';
  if (spell.healthCost) return null;
  if (spell.power === 'mana') return p.kind === 'mana' && castCostPct(g, spell) > p.mana ? 'power' : null;
  if (spell.power !== p.kind || p.pct === null) return null;
  const c = cost({ level: g.player.level, baseMana: 0 }, spell);
  return c > 0 && p.pct < c ? 'power' : null;
}
