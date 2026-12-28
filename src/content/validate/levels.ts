import { enOf } from '../names.ts';
import { STAT_KEYS } from '../types.ts';
import { isObj, isStr, nonNeg } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const levelTables: Validator = (ctx) => {
  const { err, p, playable, creatures, spells, cs, demons } = ctx;
  // The level tables: 60 levels of base life and mana per class, the races' stats per class they play, the pets'.
  const sixty = (v: unknown, keys: string[]): boolean => Array.isArray(v) && v.length === 60 && v.every((x) => isObj(x) && keys.every((k) => nonNeg(x[k])));
  const cl: Obj = isObj(p.classLevels) ? p.classLevels : (err('classLevels', 'expected { class: [60 × { hp, mana }] }'), {});
  for (const id of playable) if (!sixty(cl[id], ['hp', 'mana'])) err(`classLevels.${id}`, 'expected 60 levels of { hp, mana }');
  const rs: Obj = isObj(p.raceStats) ? p.raceStats : (err('raceStats', 'expected { race: { class: [60 × stats] } }'), {});
  const racePets: Array<{ race: string; name: string; display: unknown }> = [];
  if (Array.isArray(p.races)) {
    for (const r of p.races.filter(isObj)) {
      if (!isStr(r.id)) continue;
      const mine = isObj(rs[r.id]) ? (rs[r.id] as Obj) : {};
      if (!isObj(rs[r.id])) err(`raceStats.${r.id}`, 'expected the race’s stats per class');
      for (const c of Array.isArray(r.classes) ? (r.classes as string[]) : [...playable]) {
        if (!sixty(mine[c], [...STAT_KEYS])) err(`raceStats.${r.id}.${c}`, `expected 60 levels of { ${STAT_KEYS.join(', ')} }`);
      }
      if (isObj(r.pet) && isStr(r.pet.name)) racePets.push({ race: r.id, name: r.pet.name, display: r.pet.display });
    }
  }
  const ps: Obj = isObj(p.petStats) ? p.petStats : (err('petStats', 'expected { creature: [60 × { hp, mana, armor, stats }] }'), {});
  const needPets = new Set<string>();
  for (const { race, name, display } of racePets) {
    const hit = Object.values(creatures).filter((c) => isObj(c) && enOf(c as never) === name && c.display === display);
    if (hit.length !== 1) err(`creatures`, `the ${race} pet "${name}" must be one creature of the world (found ${hit.length})`);
    else needPets.add((hit[0] as Obj).id as string);
  }
  for (const c of Object.values(cs)) {
    if (!isObj(c) || !Array.isArray(c.lines)) continue;
    for (const l of c.lines as unknown[]) for (const r of (isObj(l) && Array.isArray(l.ranks) ? l.ranks : []) as unknown[]) {
      const s = isObj(r) ? spells[String(r.id)] : undefined;
      if (isObj(s) && Array.isArray(s.effects)) for (const e of s.effects) if (isObj(e) && e.kind === 'summon' && e.what !== 'totem' && isStr(e.creature)) needPets.add(e.creature);
    }
  }
  // The French names of the minions a class summons as pets.
  const minionNames: Obj = isObj(p.minionNames) ? p.minionNames : (err('minionNames', 'expected { npc id: French name }'), {});
  for (const [id, n] of Object.entries(minionNames)) if (!(id in creatures) || !isStr(n) || !n) err(`minionNames.${id}`, 'expected the French name of a creature of the world');
  for (const c of Object.values(cs)) {
    if (!isObj(c) || !Array.isArray(c.lines)) continue;
    for (const l of c.lines as unknown[]) for (const r of (isObj(l) && Array.isArray(l.ranks) ? l.ranks : []) as unknown[]) {
      const s = isObj(r) ? spells[String(r.id)] : undefined;
      if (isObj(s) && Array.isArray(s.effects)) {
        for (const e of s.effects) {
          if (!isObj(e) || e.kind !== 'summon' || e.what !== 'pet' || !isStr(e.creature)) continue;
          if (!(e.creature in minionNames)) err(`minionNames.${e.creature}`, `${e.creature} is summoned as a pet by ${String(s.name)} and has no French name`);
          if (!(e.creature in demons)) err(`petSpells.${e.creature}`, `${e.creature} is summoned as a pet by ${String(s.name)} and has no ability lines`);
        }
      }
    }
  }
  for (const id of needPets) if (!sixty(ps[id], ['hp', 'mana', 'armor', ...STAT_KEYS])) err(`petStats.${id}`, 'expected 60 levels of { hp, mana, armor, str, agi, sta, int, spi }');
};
