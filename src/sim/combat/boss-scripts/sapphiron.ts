import type { SpellDef } from '../../../content/types.ts';
import { CONFIG } from '../../config.ts';
import { reactMs } from '../lock.ts';
import type { Fight, Unit } from '../types.ts';
import { withoutArea, type BossScript } from './index.ts';

/*
 * Sapphiron (boss_sapphiron.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS »):
 * - Ground, from the pull: the boss list's casts (Cleave, Tail Sweep, Life Drain, Berserk at 15 min) and, laid by the script, his Frost Aura (28529 triggers 28531 on every
 *   player every 2 s: 600 frost damage a second for 5 s, refreshed by the next).
 * - Blizzard (Summon Blizzard 28560, first at 15 s then every 10-30 s): a Blizzard (16474) stands at a random player and casts Chill (28547, 3063-3937 frost every 2 s) on
 *   whoever stays in it. The fight has no positions and the creature no body here: decided, the player it falls on takes the Chill's tick if they stay in it
 *   (`CONFIG.raid.naxx.sapphiron.blizzardFail`, by Maitrise), one tick for each 2 s of their reaction time.
 * - The air phase (SAPPHIRON_AIR_PHASE, 46 s in, then 46 s after each landing, never under 10 % of his life): he lifts off and acts on nobody until he lands
 *   (the ground list is suspended); 2 s later and every 3 s the Icebolt list casts Icebolt (28526: 28522 on a random player that has none, 2625-3375 frost damage and
 *   25 s encased in ice: stunned, immune to everything: 31800); the sixth Icebolt (m_iceboltCount >= 5) is followed by Frost Breath (28524, cast time 7 s: 75000 to
 *   125000 frost on everyone in range, and Despawn Ice Block 30132 breaks each block and ends the immunity); he lands 10 s after the breath begins and the ground
 *   list starts again 2 s later (HandleLandingPhase, HandleGroundPhase). The raid hides behind the ice blocks: the fight has no positions, so every player who is not encased
 *   is behind a block unless they fail it by Maitrise (`CONFIG.raid.naxx.sapphiron.hideFail`, a roll of the fight's own stream), and a player who failed dies of the breath.
 * - Left out: the lift-off keeps him hittable by the whole raid (the melee cannot reach him in Classic), the Blizzard creature, frost resistance (a gear's resistance is
 *   only text in the world's items: the engine reads none), the Wing Buffet and the emotes.
 */

const FROST_AURA = 28531;
const ICEBOLT = 28522;
const ICE_BLOCK = 31800;
const FROST_BREATH = 28524;
const CHILL = 28547;

/** The frost aura's trigger period (28529's amplitude). */
const AURA_EVERY_MS = 2_000;
/** Blizzard: first at 15 s, then every 10-30 s (the list's row). */
const BLIZZARD_FIRST_MS = 15_000;
const BLIZZARD_EVERY_MS: readonly [number, number] = [10_000, 30_000];
/** Chill's period: one tick of its damage each 2 s. */
const CHILL_PERIOD_MS = 2_000;
/** The air phase: the first at 46 s, then 46 s after each landing; under this share of his life it never comes (GetHealthPercent() > 10). */
const AIR_EVERY_MS = 46_000;
const AIR_ABOVE = 0.1;
/** The Icebolt list: the first at 2 s, then every 3 s; the sixth ends in Frost Breath. */
const BOLT_FIRST_MS = 2_000;
const BOLT_EVERY_MS = 3_000;
const BOLTS = 6;
/** Frost Breath's cast time (the client's 7 s) and the landing: 10 s after the breath begins, the ground list 2 s after that. */
const BREATH_MS = 7_000;
const LAND_MS = 10_000;
const GROUND_MS = 2_000;

/** Timer keys. */
const AURA = 1;
const BLIZZARD = 2;
const AIR = 3;
const BOLT = 4;
const BREATH = 5;

interface State {
  /** The players in a block (Icebolt's victims) of this air phase. */
  encased: Unit[];
  /** The Icebolts cast in this air phase. */
  bolts: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Sapphiron's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
  return s;
}

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

const between = (fight: Fight, [lo, hi]: readonly [number, number]): number => lo + fight.procRng.int(hi - lo + 1);

/** A person's chance, scaled by mastery: `base` at 0, nothing at 100 (50 for a unit with none). */
const share = (base: number, u: Unit): number => base * (1 - (u.mastery ?? 50) / 100);

/** A spell's direct damage between its bounds (a damage over time's tick, for Chill). */
function blowOf(fight: Fight, spell: SpellDef): number {
  const e = spell.effects.find((x) => x.kind === 'damage' || (x.kind === 'aura' && x.aura === 'dot'));
  if (!e || (e.kind !== 'damage' && e.kind !== 'aura')) throw new Error(`Sapphiron's script needs ${spell.name} (${spell.id}) to deal damage`);
  return e.min + fight.procRng.int(Math.max(0, e.max - e.min) + 1);
}

const encasedNow = (u: Unit): boolean => u.auras.some((a) => a.id === ICE_BLOCK);

export const SAPPHIRON: Record<string, BossScript> = {
  sapphiron: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.encased = [];
      s.bolts = 0;
      fight.encounterAt(fight.now + AURA_EVERY_MS, AURA, boss);
      fight.encounterAt(fight.now + BLIZZARD_FIRST_MS, BLIZZARD, boss);
      fight.encounterAt(fight.now + AIR_EVERY_MS, AIR, boss);
    },

    onTimer(fight, key, boss) {
      if (!boss.alive) return;
      const s = stateOf(fight);
      if (key === AURA) {
        // Frost Aura: the trigger spell on every player who is not in a block (immune to every school), every 2 s.
        // (Nobody steps out of a 100-yard aura: the spell with no shape on each player; a player in a block is immune to it.)
        const aura = withoutArea(spellOf(fight, FROST_AURA));
        const tick = aura.effects.find((e) => e.kind === 'aura')!;
        for (const u of players(fight)) if (!encasedNow(u)) fight.layAura(boss, aura, u, tick.min);
        return fight.encounterAt(fight.now + AURA_EVERY_MS, AURA, boss);
      }
      if (key === BLIZZARD) {
        // A Blizzard falls on a random player, who leaves it after their reaction time unless they stay (by Maitrise).
        const list = players(fight).filter((u) => !encasedNow(u));
        const victim = list.length ? list[fight.procRng.int(list.length)] : undefined;
        if (victim && fight.procRng.next() < share(CONFIG.raid.naxx.sapphiron.blizzardFail, victim)) {
          const ticks = Math.max(1, Math.round(reactMs(victim) / CHILL_PERIOD_MS));
          const chill = spellOf(fight, CHILL);
          for (let i = 0; i < ticks && victim.alive; i++) fight.scriptBlow(boss, victim, blowOf(fight, chill), 'frost', CHILL);
        }
        return fight.encounterAt(fight.now + between(fight, BLIZZARD_EVERY_MS), BLIZZARD, boss);
      }
      if (key === AIR) {
        // Not under 10 % of his life: no air phase (the action waits, never again in practice).
        if (boss.hp <= boss.stats.hpMax * AIR_ABOVE) return fight.encounterAt(fight.now + 1_000, AIR, boss);
        s.encased = [];
        s.bolts = 0;
        // He lifts off and acts on nobody until the ground list is back.
        const groundAt = fight.now + BOLT_FIRST_MS + (BOLTS - 1) * BOLT_EVERY_MS + LAND_MS + GROUND_MS;
        fight.hold(boss, groundAt);
        fight.encounterAt(fight.now + BOLT_FIRST_MS, BOLT, boss);
        fight.encounterAt(groundAt + AIR_EVERY_MS, AIR, boss);
        return;
      }
      if (key === BOLT) {
        // Icebolt on a random player that has none: the damage, then the block (stunned 25 s, immune).
        const pool = players(fight).filter((u) => !encasedNow(u));
        const victim = pool.length ? pool[fight.procRng.int(pool.length)] : undefined;
        if (victim) {
          fight.scriptBlow(boss, victim, blowOf(fight, spellOf(fight, ICEBOLT)), 'frost', ICEBOLT);
          if (victim.alive) {
            fight.layAura(boss, spellOf(fight, ICEBOLT), victim, 0);
            fight.layAuras(boss, spellOf(fight, ICE_BLOCK), victim);
            s.encased.push(victim);
          }
        }
        if (++s.bolts < BOLTS) return fight.encounterAt(fight.now + BOLT_EVERY_MS, BOLT, boss);
        // The sixth Icebolt: Frost Breath begins, and ends with its cast time.
        return fight.encounterAt(fight.now + BREATH_MS, BREATH, boss);
      }
      if (key === BREATH) {
        // Frost Breath lands: the players in a block are immune, the ones behind a block are out of its way, the others die. Then the blocks break.
        const breath = spellOf(fight, FROST_BREATH);
        for (const u of players(fight)) {
          if (encasedNow(u)) continue;
          if (fight.procRng.next() < share(CONFIG.raid.naxx.sapphiron.hideFail, u)) fight.scriptBlow(boss, u, blowOf(fight, breath), 'frost', FROST_BREATH);
        }
        for (const u of s.encased) {
          fight.removeAura(u, ICE_BLOCK);
          fight.removeAura(u, ICEBOLT);
        }
        s.encased = [];
      }
    },
  },
};
