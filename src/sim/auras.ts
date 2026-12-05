import type { SpellDef } from '../content/types.ts';
import { barsKey } from './bar.ts';
import { buffsFor } from './buffs.ts';
import { newFight, type Aura, type Fight, type Unit } from './combat/index.ts';
import { crowdOf } from './combat/auras.ts';
import { buildParty, HERO_ID } from './combat-party.ts';
import type { Game } from './game.ts';
import { petsOf } from './pet.ts';
import { Rng } from './rng.ts';
import type { Mate } from './types.ts';

/*
 * The auras the screen shows (the buff frame, the target's row, the party frames' rows): read from the engine's units while a
 * fight is on, and, out of a fight, the group's standing set, the long buffs and the posture the next pull starts with (fight.ts
 * prebuff), found by building the party and a foe-less fight that puts them on and plays nothing.
 */

/** One aura as the screen reads it. */
export interface AuraView {
  spell: SpellDef;
  /** Ms left, or null for a permanent aura (and for every aura of the standing set). */
  left: number | null;
  /** A harmful aura: its caster is on the other side. */
  debuff: boolean;
  /** The caster's display name. */
  by: string;
  stacks: number;
}

/** The fight in progress whose units show the hero's auras, or null. */
export function liveFight(g: Game): Fight | null {
  if (g.mode === 'zone') {
    const f = g.zone.fight;
    return f && (g.zone.phase === 'fight' || g.zone.phase === 'die') ? f.combat : null;
  }
  return g.run?.fight?.combat ?? null;
}

function viewOf(g: Game, fight: Fight, a: Aura, mine: 'party' | 'foe'): AuraView {
  const caster = fight.units.get(a.by);
  const left = Number.isFinite(a.until) ? Math.max(0, a.until - fight.now) : null;
  return {
    spell: a.spell, left, debuff: !!caster && caster.side !== mine, stacks: a.stacks,
    by: g.combat.names.get(a.by) ?? caster?.name ?? '',
  };
}

/** The auras of a unit as views: a spell with several effects (Demon Skin: armor and regeneration) is one aura on the screen, its longest. */
function viewsOf(g: Game, fight: Fight, auras: readonly Aura[], mine: 'party' | 'foe'): AuraView[] {
  const out: AuraView[] = [];
  const seen = new Map<string, number>();
  for (const a of auras) {
    const k = `${a.id}|${a.by}`;
    const v = viewOf(g, fight, a, mine);
    const at = seen.get(k);
    if (at === undefined) { seen.set(k, out.length); out.push(v); continue; }
    const cur = out[at];
    if (cur.left !== null && (v.left === null || v.left > cur.left)) cur.left = v.left;
    cur.stacks = Math.max(cur.stacks, v.stacks);
  }
  return out;
}

/** The members the party frames stand for, by frame index (ui/hud.ts renderParty): the run's in a dungeon, none in a match (its frames are the scene's, without auras), else the zone's group. */
export const frameMates = (g: Game): readonly Mate[] => (g.mode === 'dungeon' ? (g.run?.mates ?? []) : g.mode === 'bg' ? [] : g.group);

/** Who is there for the next pull: a run's arrived members who haven't left (the hero always), else the zone's group. */
function standingRoster(g: Game): readonly Mate[] {
  const r = g.mode === 'dungeon' ? g.run : null;
  return r ? r.mates.filter((m, i) => m.me || (i < r.arrived && !m.gone)) : g.group;
}

/** The standing set, the hero's and each partner's (by name). */
interface Standing {
  key: string;
  hero: AuraView[];
  mates: Map<string, AuraView[]>;
}

const standing = new WeakMap<Game, Standing>();

/** What the standing set depends on: the hero's level, role, spells, bar and posture, the mode, who is there and the pets. */
function standingKey(g: Game, roster: readonly Mate[]): string {
  const p = g.player;
  // (A partner who has not cast their posture yet stands without its aura: pet.ts queueMateCast.)
  const group = roster.map((m) => `${m.name}:${m.level ?? ''}:${m.role}${g.unposed.has(m.name) ? ':u' : ''}`).join(',');
  const pets = petsOf(g).map((m) => `${m.owner}:${m.creature ?? m.race}`).join(',');
  // (The timed buffs by aura: their timers are read live in heroAuras, so a tick does not rebuild the set.)
  return [p.level, g.hero.role, p.spells.length, barsKey(p), g.zone.posture ?? '', g.mode, group, pets, p.buffs.map((b) => b.spell).join('+')].join(';');
}

function standingSet(g: Game): Standing {
  const roster = standingRoster(g);
  const key = standingKey(g, roster);
  const hit = standing.get(g);
  if (hit && hit.key === key) return hit;
  const r = g.mode === 'dungeon' ? g.run : null;
  const { party, hero, units } = buildParty(g, null, r ? { mates: roster, seat: r.offSpec ? roster.find((m) => m.me)?.role : undefined, run: true } : {});
  const fight = newFight({ content: g.content, rng: new Rng(1), party, foes: [], prebuffOnly: true, buffs: buffsFor(g, HERO_ID) });
  const views = (u: Unit): AuraView[] => viewsOf(g, fight, u.auras, u.side).map((a) => ({ ...a, left: null }));
  const mates = new Map<string, AuraView[]>();
  for (const [id, m] of units) {
    const u = fight.units.get(id);
    if (u && !m.me && !m.pet && !mates.has(m.name)) mates.set(m.name, views(u));
  }
  const set = { key, hero: views(hero), mates };
  standing.set(g, set);
  return set;
}

/** The hero's auras: the live ones in a fight, else the standing set (no timers, but the timed buffs': their time left, live). */
export function heroAuras(g: Game): AuraView[] {
  const live = liveFight(g);
  const hero = live?.units.get(HERO_ID);
  if (live && hero) return withBuffTimes(g, viewsOf(g, live, hero.auras, hero.side));
  return withBuffTimes(g, standingSet(g).hero);
}

/** The timed buffs' time left is the player's timer, live (the standing set has none, and a fight's clock starts after the buff's: buffs.ts stepBuffs). */
function withBuffTimes(g: Game, views: AuraView[]): AuraView[] {
  const buffs = g.player.buffs;
  if (!buffs.length) return views;
  return views.map((v) => {
    const b = buffs.find((x) => x.spell === v.spell.id);
    return b ? { ...v, left: b.left } : v;
  });
}

/** The unit of a member in the fight in progress, by the fight's own map of them (two members of a name are two units). */
function liveUnit(g: Game, fight: Fight, m: Mate): Unit | undefined {
  const f = g.mode === 'zone' ? g.zone.fight : g.run?.fight;
  for (const [id, x] of f?.units ?? []) if (x === m) return fight.units.get(id);
  return undefined;
}

/** Is the member a spirit of Redemption now (down, but acting for his window): the frames read « Esprit » instead of « Mort ». */
export function isSpirit(g: Game, m: Mate): boolean {
  const live = liveFight(g);
  const unit = live && liveUnit(g, live, m);
  return !!unit && !unit.alive && (unit.spirit ?? 0) > live.now;
}

/** A partner's auras, as the hero's: live in a fight, else the standing set; none for someone down, gone, or out of a wiped run (a spirit of Redemption keeps his buff, with its timer). */
export function mateAuras(g: Game, m: Mate): AuraView[] {
  if (m.me) return heroAuras(g);
  const r = g.mode === 'dungeon' ? g.run : null;
  if (!m.gone && isSpirit(g, m)) {
    const live = liveFight(g)!;
    return viewsOf(g, live, liveUnit(g, live, m)!.auras.filter((a) => a.kind === 'spirit'), 'party');
  }
  if (m.gone || m.hp <= 0 || r?.mode === 'ghost' || r?.mode === 'dead') return [];
  const live = liveFight(g);
  const unit = live && liveUnit(g, live, m);
  if (live && unit) return unit.alive ? viewsOf(g, live, unit.auras, unit.side) : [];
  return standingSet(g).mates.get(m.name) ?? [];
}

/** The front living monster's auras (the zone fight's or the run's, in pull order, a sheep after the others: the party's target is not it): a harmful one is cast by the party. */
export function targetAuras(g: Game): AuraView[] {
  const f = g.mode === 'zone' ? g.zone.fight : g.run?.fight;
  const fight = f?.combat;
  if (!f || !fight) return [];
  const alive = f.foeIds.flatMap((id) => { const u = fight.units.get(id); return u?.alive ? [u] : []; });
  const foe = alive.find((u) => !crowdOf(u)) ?? alive[0];
  return foe ? viewsOf(g, fight, foe.auras, foe.side) : [];
}
