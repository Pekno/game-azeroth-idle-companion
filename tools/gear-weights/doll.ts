import type { Content } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { armorCap, armorRank, canWear, fitSlots, itemLevelOf } from '../../src/sim/items.ts';
import { STAT_OF } from '../../src/sim/scale.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { Rng } from '../../src/sim/rng.ts';
import { SLOTS, type ClassId, type Item, type Player, type Role, type SlotKey } from '../../src/sim/types.ts';

/*
 * The representative gear the weights are measured in (tools/gear-weights): for a class in a role at a level, the world's own pieces,
 * one a slot, the highest item level among the blues and under that the spec's base.json `specs` stats ask for. It is the OLD rule
 * (item level x the share of stat points the spec weighs) on purpose: the table this tool writes is what the game then chooses by,
 * and measuring in a doll that table picked would make the tool's answer move with its own last answer.
 */

type Equipment = Player['equipment'];

const RANK = { white: 1, green: 2, blue: 3 } as const;

/** The hands the class's most common setup holds (CONFIG.gear.mate.setups). */
function setupOf(cls: ClassId, role: Role): 'two' | 'shield' | 'held' | 'dual' {
  const list = (CONFIG.gear.mate.setups as Record<string, Partial<Record<string, ReadonlyArray<readonly [string, number]>>>>)[cls]?.[role] ?? [['held', 1]];
  return [...list].sort((a, b) => b[1] - a[1])[0][0] as 'two' | 'shield' | 'held' | 'dual';
}

/** A doll of the world's blues and under, by the old rule, for the class in the role at the level. Deterministic. */
export function representativeDoll(content: Content, cls: ClassId, role: Role, level: number): Equipment {
  const spec = content.classes[cls]?.hero?.specs?.[role];
  const rng = new Rng(7);
  const cands = Object.entries(content.items).filter(([, it]) =>
    it.slot && it.quality in RANK && it.quality !== 'gray' && RANK[it.quality as keyof typeof RANK] !== undefined && (it.req ?? 0) <= level && it.level <= level + 6 && canWear(it, content, cls, level) && !it.only);
  const share = (it: Item): number => {
    const total = it.stats.reduce((n, s) => n + s.v, 0);
    if (!spec || total <= 0) return 1;
    return it.stats.reduce((n, s) => n + s.v * (spec.stats[STAT_OF[s.stat]] ?? 0), 0) / total;
  };
  const cap = armorCap(content, cls, level);
  const armorFit = (it: Item): number => {
    const r = armorRank(it.type);
    return r >= 0 ? 1 - (spec?.armor ?? 0) * 0.15 * Math.max(0, cap - r) : 1;
  };
  const rank = (it: Item): number => itemLevelOf(it) * Math.max(0.05, share(it)) ** 3 * armorFit(it) * (0.6 + 0.2 * (RANK[it.quality as keyof typeof RANK] ?? 1));
  const best = (pred: (it: Item) => boolean, n = 1, not: string[] = []): string[] =>
    cands.filter(([id, it]) => pred(it) && !not.includes(id)).sort((a, b) => rank(b[1]) - rank(a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([id]) => id);
  const out: Equipment = {};
  const put = (slot: SlotKey, id: string | undefined): void => {
    if (!id) return;
    const it = instantiate(content, id, rng);
    if (it) out[slot] = it;
  };
  for (const slot of SLOTS) {
    if (slot === 'weapon' || slot === 'offhand' || slot === 'ring2' || slot === 'trinket2') continue;
    if (slot === 'ring' || slot === 'trinket') {
      const two = best((it) => it.slot === slot || it.slot === `${slot}2`, 2);
      put(slot, two[0]);
      put(`${slot}2` as SlotKey, two[1]);
      continue;
    }
    put(slot, best((it) => it.slot === slot && (slot !== 'ranged' || cls !== 'Chasseur' || ['bow', 'gun', 'crossbow'].includes(it.kind)))[0]);
  }
  const setup = setupOf(cls, role);
  const hands = (it: Item) => fitSlots(it, content, cls, level).includes('weapon');
  const weapon = best((it) => it.slot === 'weapon' && hands(it) && (setup === 'two' ? it.hand === 'two' : it.hand !== 'two'))[0] ?? best((it) => it.slot === 'weapon' && hands(it))[0];
  put('weapon', weapon);
  if (out.weapon && out.weapon.hand !== 'two') {
    const second =
      setup === 'shield' ? best((it) => it.slot === 'offhand' && it.kind === 'shield')[0]
      : setup === 'dual' ? best((it) => it.slot === 'weapon' && it.hand !== 'two' && it.hand !== 'main' && fitSlots(it, content, cls, level).includes('offhand'), 1, [weapon ?? ''])[0]
      : best((it) => it.slot === 'offhand' && it.kind !== 'shield')[0];
    put('offhand', second);
  }
  return out;
}
