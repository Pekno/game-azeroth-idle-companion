import type { DungeonDef, DungeonLayout, RaidDef } from '../content/types.ts';

/*
 * The Dungeons tab's monster dots, pure (no DOM): what the dev endpoint's spawns are to the dungeon's own packs and bosses,
 * and which dots are under a point. A dot is a spawn of the dump on a layout floor (tools/dungeon-routes/spawns.ts).
 */

export interface MobDot {
  guid: number;
  entry: number;
  x: number;
  y: number;
  /** An index into the layout's floors. */
  f: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  /** creature_template.Rank: 0 normal, 1 elite, 2 rare elite, 3 boss, 4 rare. */
  rank: number;
}

type Instance = DungeonDef | RaidDef;

export const npcId = (entry: number): string => `npc:${entry}`;

/** « Elite », « Rare Elite », « Boss », « Rare », or '' for a normal creature. */
export const rankName = (rank: number): string => (rank === 1 ? 'Elite' : rank === 2 ? 'Rare Elite' : rank === 3 ? 'Boss' : rank === 4 ? 'Rare' : '');

/** The entries the dungeon's bosses and its packs' monsters are. */
export function entrySets(def: Instance): { boss: Set<string>; pack: Set<string> } {
  return { boss: new Set(def.bosses.map((b) => b.id)), pack: new Set(def.packs.flatMap((p) => p.mobs.map((m) => m.id))) };
}

/** The entries of the pack or boss at a route node (empty for any other). */
export function entriesAt(def: Instance, L: DungeonLayout, node: number): Set<string> {
  const n = L.route[node];
  if (!n || n.ref === undefined) return new Set();
  if (n.t === 'boss') return new Set(def.bosses[n.ref] ? [def.bosses[n.ref].id] : []);
  if (n.t === 'pack') return new Set((def.packs[n.ref]?.mobs ?? []).map((m) => m.id));
  return new Set();
}

/** Which of the dungeon's packs and bosses use an entry, as « pack at stop 4: Defias Overseer × 7 », in route order. */
export function usesOf(def: Instance, L: DungeonLayout, entry: number): string[] {
  const id = npcId(entry);
  const out: string[] = [];
  let stop = 0;
  for (const n of L.route) {
    if (!n.t) continue;
    stop++;
    if (n.ref === undefined) continue;
    if (n.t === 'boss' && def.bosses[n.ref]?.id === id) out.push(`boss at stop ${stop}: ${def.bosses[n.ref].name}`);
    if (n.t === 'pack') {
      const p = def.packs[n.ref];
      if (p?.mobs.some((m) => m.id === id)) out.push(`pack at stop ${stop}: ${p.name} × ${p.mobs.reduce((a, m) => a + m.n, 0)}`);
    }
  }
  return out;
}

/** The dots of floor `f` within `reach` (in canvas pixels, the frame's units times `scale`) of the point (px, py), nearest first. */
export function dotsNear(dots: readonly MobDot[], f: number, px: number, py: number, scale: number, reach: number): MobDot[] {
  return dots
    .filter((d) => d.f === f)
    .map((d) => ({ d, k: Math.hypot(d.x * scale - px, d.y * scale - py) }))
    .filter((x) => x.k <= reach)
    .sort((a, b) => a.k - b.k || a.d.guid - b.d.guid)
    .map((x) => x.d);
}

/** The tooltip's lines for the dots under the pointer: up to 8, then « +n more ». */
export function tipLines(def: Instance, L: DungeonLayout, near: readonly MobDot[]): string[] {
  const lines = near.slice(0, 8).map((d) => {
    const lv = d.minLevel === d.maxLevel ? `${d.minLevel}` : `${d.minLevel}-${d.maxLevel}`;
    const uses = usesOf(def, L, d.entry);
    return [`${d.name} · level ${lv}`, rankName(d.rank), npcId(d.entry), ...uses].filter(Boolean).join(' · ');
  });
  if (near.length > 8) lines.push(`+${near.length - 8} more`);
  return lines;
}

/** A patrol as the dev endpoint answers it (GET /api/dungeon-spawns): the def's walkers and path, with the dump's guids. */
export interface PatrolView {
  /** The walker's spawn guid, and the guids of every creature of the group (the leader's included). */
  leader: number;
  guids: number[];
  name: string;
  level: number;
  /** creature_template.Rank of the walker. */
  rank: number;
  /** The path on the layout's frame, each point on a floor (an index into the layout's floors). */
  path: Array<{ x: number; y: number; f: number }>;
  /** The fights its path passes within the import's scan: the route node's kind and ref, and the distance in yards. */
  near: Array<{ t: 'pack' | 'boss'; ref: number; yd: number }>;
}

/** The patrols with a segment of their path on floor `f` within `reach` canvas pixels of (px, py) (the frame's units times `scale`), nearest first. */
export function patrolNear(patrols: readonly PatrolView[], f: number, px: number, py: number, scale: number, reach: number): PatrolView[] {
  const out: Array<{ p: PatrolView; k: number }> = [];
  for (const p of patrols) {
    let best = Infinity;
    for (let i = 1; i < p.path.length; i++) {
      const a = p.path[i - 1];
      const b = p.path[i];
      if (a.f !== f || b.f !== f) continue;
      const vx = (b.x - a.x) * scale;
      const vy = (b.y - a.y) * scale;
      const len = vx * vx + vy * vy;
      const t = len ? Math.max(0, Math.min(1, ((px - a.x * scale) * vx + (py - a.y * scale) * vy) / len)) : 0;
      best = Math.min(best, Math.hypot(a.x * scale + vx * t - px, a.y * scale + vy * t - py));
    }
    if (best <= reach) out.push({ p, k: best });
  }
  return out.sort((a, b) => a.k - b.k || a.p.leader - b.p.leader).map((x) => x.p);
}
