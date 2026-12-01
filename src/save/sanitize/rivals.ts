import { CONFIG } from '../../sim/config.ts';
import type { Content } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import { isObj, num } from './shared.ts';

/* The guild's rivals' life: the founding week, the raid firsts and the courtship. */

type GuildRivals = Pick<NonNullable<SaveV4['guild']>, 'foundedWeek' | 'raidFirsts' | 'poachIn' | 'courtship'>;

const weekId = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : null);

/**
 * The fields of `guild` that came with the rivals' life (no version bump), spread by `sanitizeGuild` (not an entry of the
 * ordered list: a second sanitizer returning `guild` would overwrite the first). `foundedWeek`: a week id; `raidFirsts`:
 * `raidId:ref` → the week it first fell (a raid the content has, when it is given); `poachIn`: game ms to the next
 * courtship; `courtship`: the member being courted, by whom, the ms left to decide, and whether the hero talked to them.
 */
export function guildRivalsV4(g: Record<string, unknown>, names: readonly string[], content?: Content): GuildRivals {
  const P = CONFIG.rivals.poach;
  const founded = weekId(g.foundedWeek);
  const raidFirsts: Record<string, string> = {};
  if (isObj(g.raidFirsts)) {
    for (const [k, v] of Object.entries(g.raidFirsts).slice(0, 1000)) {
      const w = weekId(v);
      const cut = k.lastIndexOf(':');
      if (!w || cut <= 0 || cut === k.length - 1) continue;
      if (content && !content.raids.some((r) => r.id === k.slice(0, cut))) continue;
      raidFirsts[k] = w;
    }
  }
  const c = g.courtship;
  const courtship = isObj(c) && typeof c.name === 'string' && names.includes(c.name) && typeof c.by === 'string' && c.by.length > 0 && c.by.length <= 24
    && typeof c.left === 'number' && Number.isFinite(c.left) && Math.round(c.left) >= 1 && Math.round(c.left) <= P.decideMs
    ? { name: c.name, by: c.by, left: Math.round(c.left), ...(c.talked === true ? { talked: true as const } : {}) }
    : null;
  return {
    ...(founded ? { foundedWeek: founded } : {}),
    ...(Object.keys(raidFirsts).length ? { raidFirsts } : {}),
    poachIn: Math.round(num(g.poachIn, 0, 0, P.everyMs)),
    ...(courtship ? { courtship } : {}),
  };
}
