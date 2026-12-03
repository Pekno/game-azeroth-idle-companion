import type { SpellDef } from '../../../content/types.ts';
import { CONFIG } from '../../config.ts';
import type { Fight, Unit } from '../types.ts';
import { atRange } from '../range.ts';
import type { BossScript } from './index.ts';

/*
 * Onyxia (boss_onyxia.cpp, CMaNGOS ScriptDevAI; the `left` notes of tools/import-cmangos/bosses/onyxias-lair.json; decided 2026-11-30, issue #32):
 * - Phase 1, from the pull to 65 % of her life: the boss list's ground casts (Flame Breath, Cleave, Tail Sweep, Wing Buffet).
 * - Phase 2, from 65 % to 40 %: she lifts off and makes no melee blow (`Fight.meleeOff`); the list's Fireball (hp band 40-65 %) plays by itself.
 *   Only the raid's ranged fighters and healers can act on her (`reachable`): decided, a stand-in for the raid's positioning, not a rule of the script.
 * - The Breath in the air (SPELL_DEEP_BREATH chains 18351 -> 18352 -> 18353 and 18564 -> 18565 -> 18566): the first draw 25 s after lift-off; each draw is 1 in 3 for a breath
 *   (the next draw 25 s later), else she flies to another point (the next draw in 15-25 s). The breath lands after its cast time, and every living player rolls
 *   `CONFIG.raid.onyxia.breathFail` by Maitrise (a stand-in for being in the breath's line: the fight has no positions); who fails takes the three blows of the chain.
 * - Phase 3, under 40 %: she lands, her melee is back (`Fight.meleeOn`) and the list's phase 3 casts follow her life by themselves. A blow that crosses
 *   both thresholds goes straight to phase 3.
 * - The Onyxian Whelps (npc:11262, the config's `scriptSummons`; the `left` note of tools/import-cmangos/bosses/onyxias-lair.json, decided 2026-11-30, issue #200):
 *   from lift-off a first wave of 20, summoned two at a time every 1-2.5 s; then waves of 4-10 (n), each beginning 90 s - 3 s x n after the last whelp of the wave before,
 *   in pairs the same way. The waves stop when she lands (a whelp not yet summoned never comes; those out keep fighting). The counts are the note's reading, not
 *   boss_onyxia.cpp's literals. A world with no whelp plays none.
 * - Left out: the directional breaths (not in the world: tools/import-cmangos/bosses/onyxias-lair.json), Fireball's threat clear, Heated Ground,
 *   the out-of-room Breath and the yells.
 */

const UP_AT = 0.65;
const DOWN_AT = 0.4;

const BREATHS: readonly number[] = [18351, 18564];
const FIRST_MS = 25_000;
const BREATH_EVERY_MS = 25_000;
const MOVE_MS: readonly [number, number] = [15_000, 25_000];
const DRAW = 1;
const LAND = 2;
const WHELP = 3;
const WAVE = 4;

const WHELP_ID = 'npc:11262';
const FIRST_WAVE = 20;
const WAVE_SIZE: readonly [number, number] = [4, 10];
const WAVE_EVERY_MS = 90_000;
const WAVE_LESS_MS = 3_000;
const PAIR_MS: readonly [number, number] = [1_000, 2_500];

interface State {
  /** The chain (first spell id) in flight. */
  chain: number;
  /** 1 on the ground, 2 in the air, 3 landed. */
  phase: 1 | 2 | 3;
  /** The whelps left to summon in the current wave. */
  whelpsLeft?: number;
  /** The size of the next wave, drawn when the current one is out. */
  nextWave?: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Onyxia's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/onyxias-lair.json)`);
  return s;
}

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

const between = (fight: Fight, [lo, hi]: readonly [number, number]): number => lo + fight.procRng.int(hi - lo + 1);

/** A person's chance, scaled by mastery: `base` at 0, nothing at 100 (50 for a unit with none). */
const share = (base: number, u: Unit): number => base * (1 - (u.mastery ?? 50) / 100);

function blowOf(fight: Fight, spell: SpellDef): number {
  const e = spell.effects.find((x) => x.kind === 'damage');
  if (!e || e.kind !== 'damage') throw new Error(`Onyxia's script needs ${spell.name} (${spell.id}) to deal damage`);
  return e.min + fight.procRng.int(Math.max(0, e.max - e.min) + 1);
}

export const ONYXIA: Record<string, BossScript> = {
  onyxia: {
    onPull(fight) {
      stateOf(fight).phase = 1;
    },

    onDamaged(fight, to) {
      const boss = fight.encounter?.bosses[0];
      if (!boss || to !== boss || !boss.alive) return;
      const s = stateOf(fight);
      const hpShare = boss.hp / boss.stats.hpMax;
      if (s.phase === 1 && hpShare <= UP_AT) {
        s.phase = 2;
        fight.meleeOff(boss);
        fight.encounterAt(fight.now + FIRST_MS, DRAW, boss);
        if (fight.content.creatures[WHELP_ID]) {
          s.whelpsLeft = FIRST_WAVE;
          fight.encounterAt(fight.now + between(fight, PAIR_MS), WHELP, boss);
        }
      }
      if (s.phase === 2 && hpShare <= DOWN_AT) {
        s.phase = 3;
        fight.meleeOn(boss);
      }
    },

    onTimer(fight, key, boss) {
      const s = stateOf(fight);
      if (!boss.alive || s.phase !== 2) return;
      if (key === WAVE) {
        s.whelpsLeft = s.nextWave ?? 0;
        return fight.encounterAt(fight.now, WHELP, boss);
      }
      if (key === WHELP) {
        const left = s.whelpsLeft ?? 0;
        if (left <= 0) return;
        const n = Math.min(2, left);
        fight.summon(boss, WHELP_ID, n, fight.content.creatures[WHELP_ID].level[0]);
        s.whelpsLeft = left - n;
        if (s.whelpsLeft > 0) return fight.encounterAt(fight.now + between(fight, PAIR_MS), WHELP, boss);
        const size = between(fight, WAVE_SIZE);
        s.nextWave = size;
        return fight.encounterAt(fight.now + WAVE_EVERY_MS - WAVE_LESS_MS * size, WAVE, boss);
      }
      if (key === DRAW) {
        if (fight.procRng.int(3) !== 0) return fight.encounterAt(fight.now + between(fight, MOVE_MS), DRAW, boss);
        s.chain = BREATHS[fight.procRng.int(BREATHS.length)];
        fight.encounterAt(fight.now + spellOf(fight, s.chain).castMs, LAND, boss);
        return fight.encounterAt(fight.now + BREATH_EVERY_MS, DRAW, boss);
      }
      if (key === LAND) {
        // The chain's spells: the cast, then each trigger's spell.
        const chain: SpellDef[] = [];
        for (let id: number | undefined = s.chain; id !== undefined; ) {
          const sp = spellOf(fight, id);
          chain.push(sp);
          id = sp.effects.find((e) => e.kind === 'trigger')?.spell;
        }
        for (const u of players(fight)) {
          if (fight.procRng.next() >= share(CONFIG.raid.onyxia.breathFail, u)) continue;
          for (const sp of chain) if (u.alive) fight.scriptBlow(boss, u, blowOf(fight, sp), 'fire', sp.id);
        }
      }
    },

    reachable(fight, unit, foe) {
      return stateOf(fight).phase !== 2 || foe !== fight.encounter?.bosses[0] || atRange(fight, unit);
    },
  },
};
