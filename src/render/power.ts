import { DRAWN } from '../assets/drawn.ts';
import type { MobShape, PowerKind } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { activePosture, beastOfRole, formOfSpell, postureSpell } from '../sim/posture.ts';
import { mateTalents } from '../sim/talents.ts';
import { powerOf } from '../sim/scale.ts';
import type { Mate, Role } from '../sim/types.ts';

/*
 * Rage and energy as the bars show them. In a fight, a zone's or a dungeon's, they are the engine's: `Mate.power`, written
 * every tick from the fight's units (sim/combat-party.ts syncMates), is what the bars show. Out of a fight they are drawn
 * from game time, with Classic's rules, touching nothing of the sim: a rage that drains out of combat, an energy that
 * refills to 100, 20 every 2 s. A druid's power follows the form they are in (`shapePower`), in a fight or out of it: a cat
 * keeps an energy bar between fights, a bear a draining rage, and they are back to mana only once out of the form (a drink
 * drops the hero's posture and puts a partner's `drank` mark). A druid shifting in a fight starts its power at 0; one met
 * out of a fight in a form has their energy whole, their rage at 0. The hero's Travel Form of the road is kept by the sim (a
 * paid cast at the walk's start: `ZoneState.shift`): while they walk in it the bar is their mana. Mana stays the sim's.
 */

/** Classic's: 100 rage or energy at most. */
export const POWER_MAX = 100;

export const RAGE = {
  /** Lost a second out of combat (game time). */
  decay: 1.25,
  /** Charge's rage on the pull, by the level its rank is learnt at. */
  charge: [[4, 9], [26, 12], [46, 15]] as ReadonlyArray<readonly [number, number]>,
};

export const ENERGY = {
  /** +20 every 2 s. */
  per: 20,
  tickMs: 2000,
};

/** What a druid's form fights with: the bear rage, the cat energy. */
export const FORM_POWER: Partial<Record<MobShape, PowerKind>> = { bear: 'rage', cat: 'energy' };

/** Charge's rage at a level: its best rank learnt, none before level 4. */
const chargeRage = (level: number): number => RAGE.charge.reduce((v, [at, rage]) => (level >= at ? rage : v), 0);

const clamp = (v: number) => Math.max(0, Math.min(POWER_MAX, v));

/**
 * The power of the form a character fights in (a druid's bear or cat), or null: the hero's is the posture in effect
 * (sim/posture.ts), a partner's their role's at their level (render/actor.ts formOf).
 */
const formPower = (game: Game, m: Mate, role: Role): PowerKind | null => {
  if (!DRAWN.outfits[m.cls]?.forms) return null;
  if (m.me) {
    // In the Travel Form of the walk's shift (sim/zone.ts queueShift) the druid is on their mana until the fight form is cast again on arrival.
    if (game.mode === 'zone' && game.zone.shift) return null;
    const line = activePosture(game);
    const form = line ? formOfSpell(postureSpell(game, line)) : null;
    if (form === 'prowl') return FORM_POWER.cat ?? null;
    return form === 'bear' || form === 'cat' ? FORM_POWER[form] ?? null : null;
  }
  const shape = beastOfRole(game.content, m.cls, role, m.level ?? game.player.level, mateTalents(game, { ...m, role }));
  // Moonkin keeps mana: only a beast's form brings its own power.
  return (shape && shape !== 'moonkin' && FORM_POWER[shape]) || null;
};

/** The power of the form a character is in now, in a fight or out of it, or null (their mana): see `formPower`; a partner who drank at the rest is out of their form until it ends. */
export function shapePower(game: Game, m: Mate): PowerKind | null {
  if (!m.me && m.drank) return null;
  return formPower(game, m, m.role);
}

/** Who is in a fight now (the zone's group, or the run's mates), or null: the engine's `Mate.power` is theirs then. */
function fightOf(game: Game): readonly Mate[] | null {
  const z = game.zone;
  if (game.mode === 'zone' && z.fight && (z.phase === 'fight' || z.phase === 'die')) return game.group;
  const r = game.run;
  if (game.mode === 'dungeon' && r?.fight && r.mode === 'fight') return r.mates;
  return null;
}

/** The power a character fights with now: their form's (a druid's), else their class's. */
export function powerNow(game: Game, m: Mate): PowerKind {
  return shapePower(game, m) ?? powerOf(game.content, m.cls);
}

interface Power {
  kind: PowerKind;
  v: number;
  /** In a fight at the last step: the next one starts with a Charge. */
  fight: boolean;
}

/** Everyone's rage and energy, from one frame to the next (view state): `step` once a frame, `of` for the bars. */
export class PowerBars {
  private state = new Map<string, Power>();
  /** The game time of the last step, or -1. */
  private last = -1;

  step(game: Game): void {
    const now = game.time;
    const from = this.last < 0 || now < this.last ? now : this.last;
    this.last = now;
    const fight = fightOf(game);
    const people = fight ?? (game.mode === 'dungeon' && game.run ? game.run.mates : game.group);
    const levelOf = (m: Mate) => m.level ?? game.player.level;
    // The energy ticks fall together for everyone, on the game's clock.
    const period = ENERGY.tickMs;
    const ticks = Math.max(0, Math.floor(now / period) - Math.floor(from / period));
    const seen = new Set<string>();
    for (const m of people) {
      seen.add(m.name);
      const form = shapePower(game, m);
      // The engine's own rage or energy, in a zone fight.
      const real = fight ? m.power : undefined;
      const kind = real?.kind ?? form ?? powerOf(game.content, m.cls);
      let s = this.state.get(m.name);
      if (!s || s.kind !== kind) {
        // A druid shifting in a fight starts the form's power at 0; met out of a fight, energy is whole (a rogue, a cat), rage 0.
        s = { kind, v: kind === 'energy' && (!form || !fight) ? POWER_MAX : 0, fight: false };
        this.state.set(m.name, s);
      }
      if (real) s.v = real.v;
      else if (kind === 'rage') {
        if (fight && !s.fight && !form) s.v += chargeRage(levelOf(m));
        if (!fight) s.v -= (RAGE.decay * (now - from)) / 1000;
      } else if (kind === 'energy') s.v += ENERGY.per * ticks;
      s.v = clamp(s.v);
      s.fight = !!fight;
    }
    for (const name of [...this.state.keys()]) if (!seen.has(name)) this.state.delete(name);
  }

  /** What a character's power bar shows: its kind and, for rage and energy, how full it is (0..100); mana's is the sim's (null). */
  of(game: Game, m: Mate): { kind: PowerKind; pct: number | null } {
    const kind = powerNow(game, m);
    if (kind === 'mana') return { kind, pct: null };
    const s = this.state.get(m.name);
    if (s && s.kind === kind) return { kind, pct: s.v };
    return { kind, pct: kind === 'energy' ? POWER_MAX : 0 };
  }
}
