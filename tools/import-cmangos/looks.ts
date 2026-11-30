import type { Cols } from './cols.ts';
import type { Value } from './sql.ts';

/** What a creature template says of its look: its first model, every model, and its weapons. */
export interface LookFields {
  display: number;
  /** The distinct non-zero ModelId1-4 in order; left out when there is only one. */
  displays?: number[];
  /** [equipentry1, equipentry2] of its creature_equip_template; left out when both are 0. */
  equip?: [number, number];
}

/**
 * The look fields of a creature_template row. `equips` maps an equipment template id to its [main hand, off hand] items;
 * `invisible` lists displays the client draws as nothing, which are not looks.
 */
export function lookFields(row: Value[], equips: ReadonlyMap<number, readonly [number, number]>, ct: Cols, invisible: readonly number[] = []): LookFields {
  const all = [1, 2, 3, 4].map((i) => ct.num(row, `ModelId${i}`)).filter((d) => d > 0);
  const display = all[0] ?? 0;
  // A first model that is invisible stays `display` (as before), but then `displays` is left out: the visible ones are not offered as looks.
  const distinct = [...new Set(all)].filter((d) => !invisible.includes(d));
  const eq = equips.get(ct.num(row, 'EquipmentTemplateId'));
  return {
    display,
    ...(distinct.length > 1 && distinct[0] === display ? { displays: distinct } : {}),
    ...(eq && (eq[0] > 0 || eq[1] > 0) ? { equip: [Math.max(0, eq[0]), Math.max(0, eq[1])] as [number, number] } : {}),
  };
}

/** creature_equip_template as entry → [main hand, off hand]. Throws when the dump lacks the table. */
export function equipsOf(t: Cols | undefined): Map<number, [number, number]> {
  if (!t || !t.has('equipentry1')) throw new Error('the dump has no creature_equip_template');
  const out = new Map<number, [number, number]>();
  for (const r of t.rows) out.set(t.num(r, 'entry'), [Math.max(0, t.num(r, 'equipentry1')), Math.max(0, t.num(r, 'equipentry2'))]);
  return out;
}
