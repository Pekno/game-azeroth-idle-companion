/**
 * The creatures a boss's encounter script summons (config `scriptSummons`): entries to build as creatures of the world.
 * A boss that is not in the built world is skipped (as `summonedAdds` only applies to the bosses it finds); for one that is,
 * a creature with no template or no model is an error.
 */
export function scriptSummonEntries(cfg: Record<string, number[]> | undefined, bossEntries: ReadonlySet<number>, hasModel: (entry: number) => boolean): number[] {
  const out: number[] = [];
  for (const [boss, creatures] of Object.entries(cfg ?? {})) {
    if (boss === '//' || !bossEntries.has(Number(boss))) continue;
    for (const c of creatures) {
      if (!hasModel(c)) throw new Error(`config scriptSummons ${boss}: creature ${c} has no template or no model in the dump`);
      out.push(c);
    }
  }
  return out;
}
