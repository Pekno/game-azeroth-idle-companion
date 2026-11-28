import { isObj, isStr, isStrList } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const reputations: Validator = (ctx) => {
  const { err, p } = ctx;
  // The zones' reputation factions: each { id (its key), name, zones }, its zones saying they belong to it (checked with them).
  const reps: Obj = isObj(p.reputations) ? p.reputations : {};
  ctx.reps = reps;
  if (!isObj(p.reputations)) err('reputations', 'expected { faction id: { id, name, zones } }');
  const zoneFaction = new Map<string, string[]>(
    (Array.isArray(p.zones) ? p.zones : []).filter(isObj).filter((z) => isStr(z.id) && isObj(z.factions)).map((z) => [z.id as string, Object.values(z.factions as Obj).map(String)]),
  );
  // The sides' cities: each held by one side at most. The world may not keep them all (the importer keeps the factions its zones' quests reward).
  const heldBy = new Map<string, string>();
  ctx.heldBy = heldBy;
  (Array.isArray(p.factions) ? p.factions : []).filter(isObj).forEach((s, i) => {
    if (!isStrList(s.reputations, 0)) return err(`factions[${i}].reputations`, 'expected a list of reputation factions');
    for (const id of s.reputations) {
      if (heldBy.has(id)) err(`factions[${i}].reputations`, `"${id}" is already ${heldBy.get(id)}'s`);
      heldBy.set(id, String(s.id));
    }
  });
  for (const [id, f] of Object.entries(reps)) {
    const at = `reputations.${id}`;
    if (!isObj(f) || f.id !== id || !isStr(f.name) || !isStrList(f.zones, 0)) {
      err(at, 'expected { id (its key), name, zones: [zone ids] }');
      continue;
    }
    for (const z of f.zones) if (!zoneFaction.get(z)?.includes(id)) err(`${at}.zones`, `zone "${z}" doesn’t say it belongs to it`);
  }
};
