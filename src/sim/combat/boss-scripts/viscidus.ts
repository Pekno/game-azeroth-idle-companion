import type { SpellDef } from '../../../content/types.ts';
import { knownRanks } from '../spells.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Viscidus (boss_viscidus.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Viscidus plays CMaNGOS's boss_viscidus.cpp »):
 * - Death prevention (SetDeathPrevention): blows leave him at 1 life; only the script kills him (Viscidus Suicide).
 * - Membrane of Viscidus (25994: -50 % damage taken, every school) at the pull and again each time he is back to normal (Aggro, SetPhase NORMAL); his own casts
 *   (Poison Shock, Poison Bolt Volley) are the boss list's.
 * - Viscidus Frost Weakness (25926) counts the frost-school spells that hit him: 100 slow him (26034, SetPhase SLOWED), 150 slow him more (26036), 200 freeze him
 *   (25937: a stun of 15 s, HITCOUNT_*, IncreaseHitCount). The count restarts only with the normal phase and the freeze.
 * - Frozen, the count starts again from 0 with the melee blows that hit him (the Freeze aura's proc: the main and off hand): 150 make him explode (PHASE_EXPLODED).
 *   The 15 s of the freeze lapsing before that puts him back to normal with the count at 0 (ViscidusFreeze OnApply).
 * - The explosion (HandleExplode, ViscidusSummonGlobs, ViscidusShrinks): under 10 % of his life Viscidus Suicide kills him; otherwise he is out of the fight (invisible,
 *   stunned), without his Membrane, and Globs of Viscidus (15667, passive) stand where he was, one for each 5 % of his life (the percent over 5, floored, at most 20),
 *   each one taking 5 % of his maximum life off his own. A glob has 5 % of his maximum life (the dump's own health is a normal creature's: the glob is his body).
 * - The globs walk back to him: decided, they rejoin 30 s after the shatter (the fight has no distances). The ones that rejoin heal him 5 % of his maximum life each
 *   once they are all in (ViscidusGrows, REJOIN); each one the raid killed is 5 % of his life gone for good. With no glob left standing, Viscidus Suicide kills
 *   him: the fight is won; with some left he is back to normal (Membrane, his threat table emptied: SPELL_HATE_TO_ZERO).
 * - The raid freezes him on purpose (decided, 2026-11-25): until he is frozen (the normal and slowed phases) a dps mage casts the lowest rank of Frostbolt it knows
 *   at him (the fastest and cheapest cast: Classic's rank-1 spam) and a dps shaman Frost Shock; once he is frozen, shattered or reformed they play their bars (the melee
 *   shatter him). A unit that wands keeps wanding, and a unit with no frost spell is unchanged (`preferCast`).
 * - Left out (the boss list's `left`): Toxin and the toxic slime (Summon Toxic Slime, a creature of the room that the world lacks), the Weakness' dummy aura itself (the
 *   script reads the blows), the leash, the emotes. The counts are the blows the engine tells a script of: a frost spell is a blow of the frost school with a spell
 *   (a periodic tick counts too), a melee blow a physical one with none (a ranged white blow, the hunter's, counts with them).
 */

const MEMBRANE = 25994;
const SLOWED = 26034;
const SLOWED_MORE = 26036;
const FREEZE = 25937;
/** Summon Glob of Viscidus (25865-25884, one each): the creature the shatter brings out. */
const SUMMON_GLOB = 25865;

const SLOW_AT = 100;
const SLOW_MORE_AT = 150;
const FREEZE_AT = 200;
/** The melee blows of the frozen phase that make him explode (HITCOUNT_EXPLODE). */
const EXPLODE_AT = 150;
/** The freeze (25937: 15 s). */
const FREEZE_MS = 15_000;
/** The globs rejoin this long after the shatter (decided, 2026-11-25). */
const REJOIN_MS = 30_000;
/** Under this share of his life the shatter kills him (GetHealthPercent() <= 10). */
const SUICIDE_BELOW = 0.1;
/** The share of his life each glob is, and takes (5 %, at most 20 globs). */
const GLOB_SHARE = 0.05;
const MAX_GLOBS = 20;

/** The frost spell of each class's damage dealers that hurts him: the class's line (the lowest rank known is cast). */
const FROST_LINE: Readonly<Record<string, string>> = { Mage: 'Frostbolt', Chaman: 'Frost Shock' };

const FREEZE_END = 1;
const REJOIN = 2;

type Phase = 'normal' | 'slowed' | 'slowedMore' | 'frozen' | 'shattered';

interface State {
  phase: Phase;
  hits: number;
  /** The fight ms the freeze began: its end timer is checked against it. */
  frozenAt: number;
  /** The globs of the shatter. */
  globs: Unit[];
  /** The globs are walking in: their falling is no kill. */
  joining: boolean;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Viscidus's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/temple-of-ahnqiraj.json "scripted")`);
  return s;
}

/** The creature the shatter's summon spell names. */
function globOf(fight: Fight): string {
  const e = spellOf(fight, SUMMON_GLOB).effects.find((x) => x.kind === 'summon');
  if (!e || e.kind !== 'summon') throw new Error('Viscidus needs the Summon Glob of Viscidus spell to summon a creature');
  return e.creature;
}

/** SetPhase's own clean-up: no slow and no freeze on him. */
function clear(fight: Fight, boss: Unit): void {
  for (const id of [SLOWED, SLOWED_MORE, FREEZE]) fight.removeAura(boss, id);
}

/** SetPhase(PHASE_NORMAL): the counts start over and the Membrane is back. */
function normal(fight: Fight, boss: Unit): void {
  const s = stateOf(fight);
  clear(fight, boss);
  s.phase = 'normal';
  s.hits = 0;
  if (!boss.auras.some((a) => a.id === MEMBRANE)) fight.layAuras(boss, spellOf(fight, MEMBRANE), boss);
}

function enter(fight: Fight, boss: Unit, phase: Phase): void {
  const s = stateOf(fight);
  clear(fight, boss);
  s.phase = phase;
  if (phase === 'slowed') fight.layAuras(boss, spellOf(fight, SLOWED), boss);
  else if (phase === 'slowedMore') fight.layAuras(boss, spellOf(fight, SLOWED_MORE), boss);
  else if (phase === 'frozen') {
    s.hits = 0;
    s.frozenAt = fight.now;
    fight.layAuras(boss, spellOf(fight, FREEZE), boss);
    fight.encounterAt(fight.now + FREEZE_MS, FREEZE_END, boss);
  }
}

/** PHASE_EXPLODED: he dies under 10 %, else he bursts into globs and is out of the fight until they rejoin or fall. */
function explode(fight: Fight, boss: Unit, by: Unit): void {
  const s = stateOf(fight);
  clear(fight, boss);
  if (boss.hp <= boss.stats.hpMax * SUICIDE_BELOW) return fight.setLife(boss, 0, by);
  s.phase = 'shattered';
  s.hits = 0;
  fight.removeAura(boss, MEMBRANE);
  const max = boss.stats.hpMax;
  const n = Math.min(MAX_GLOBS, Math.floor((100 * boss.hp) / max / 5));
  const id = globOf(fight);
  const before = new Set(fight.foes);
  fight.summon(boss, id, n, fight.content.creatures[id].level[0]);
  s.globs = fight.foes.filter((u) => !before.has(u) && u.creature?.id === id);
  for (const g of s.globs) {
    // Each glob is 5 % of his life (the shrink takes it off his own, never to the last point: ViscidusShrinks).
    g.stats.hpMax = Math.round(max * GLOB_SHARE);
    g.hp = g.stats.hpMax;
    fight.meleeOff(g);
    if (boss.hp > 1 + max * GLOB_SHARE) boss.hp -= max * GLOB_SHARE;
  }
  fight.keepAway(boss);
  fight.encounterAt(fight.now + REJOIN_MS, REJOIN, boss);
}

/** The globs are all in (rejoined or dead): the survivors heal him, no survivor and he dies; a standing Viscidus is the normal phase again. */
function rejoin(fight: Fight, boss: Unit, survivors: number, by: Unit | null): void {
  const s = stateOf(fight);
  if (s.phase !== 'shattered' || !boss.alive) return;
  s.globs = [];
  if (!survivors) return fight.setLife(boss, 0, by);
  fight.setLife(boss, boss.hp + survivors * GLOB_SHARE * boss.stats.hpMax, null);
  fight.bringIn(boss);
  normal(fight, boss);
  fight.wipeThreat(boss);
}

export const VISCIDUS: Record<string, BossScript> = {
  viscidus: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.phase = 'normal';
      s.hits = 0;
      s.frozenAt = 0;
      s.globs = [];
      s.joining = false;
      fight.layAuras(boss, spellOf(fight, MEMBRANE), boss);
    },

    preferCast(fight, u) {
      const s = stateOf(fight);
      const line = u.cls && FROST_LINE[u.cls];
      if (!line || u.role !== 'dps' || (s.phase !== 'normal' && s.phase !== 'slowed' && s.phase !== 'slowedMore')) return null;
      return knownRanks(fight.content, u.cls!, line, null, u.level)[0] ?? null;
    },

    onDamaged(fight, to, by, _taken, school, spellId) {
      const s = stateOf(fight);
      // Death prevention: whatever the blow, he is left at 1 life.
      if (to.hp < 1) fight.setLife(to, 1, null);
      if (!to.alive) return;
      if (s.phase === 'frozen') {
        if (school === 'physical' && spellId === 0 && ++s.hits >= EXPLODE_AT) explode(fight, to, by);
        return;
      }
      if (s.phase === 'shattered' || school !== 'frost' || spellId === 0) return;
      s.hits++;
      if (s.phase === 'normal' && s.hits >= SLOW_AT) enter(fight, to, 'slowed');
      else if (s.phase === 'slowed' && s.hits >= SLOW_MORE_AT) enter(fight, to, 'slowedMore');
      else if (s.phase === 'slowedMore' && s.hits >= FREEZE_AT) enter(fight, to, 'frozen');
    },

    onDeath(fight, u, by) {
      const boss = fight.encounter?.bosses[0];
      const s = stateOf(fight);
      if (!boss?.alive || s.joining || s.phase !== 'shattered' || !s.globs.includes(u)) return;
      // The last glob the raid kills, with none walking home: he has no survivor to grow from.
      if (!s.globs.some((g) => g.alive)) rejoin(fight, boss, 0, by);
    },

    onTimer(fight, key, boss) {
      const s = stateOf(fight);
      if (!boss.alive) return;
      if (key === FREEZE_END) {
        // The freeze lapsed before the shatter: normal again, the count at 0.
        if (s.phase === 'frozen' && fight.now >= s.frozenAt + FREEZE_MS) normal(fight, boss);
      } else if (key === REJOIN && s.phase === 'shattered') {
        // The globs still standing reach him: each heals him 5 %.
        const home = s.globs.filter((g) => g.alive);
        s.joining = true;
        for (const g of home) fight.setLife(g, 0, null);
        s.joining = false;
        rejoin(fight, boss, home.length, null);
      }
    },
  },
};
