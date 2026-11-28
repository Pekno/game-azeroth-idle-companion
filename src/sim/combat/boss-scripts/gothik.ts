import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Gothik the Harvester's waves (boss_gothik.cpp and the spells of naxxramas.h, CMaNGOS ScriptDevAI; decided 2026-11-25, « Kel'Thuzad's first phase and Gothik the
 * Harvester's waves are played »). For the first 4 min 34 s (GOTHIK_GROUND_PHASE, the boss list's `awayMs`) Gothik is on his balcony, immune (29230) and acting on
 * nobody, and the raid, split between the two halves of the hall by a gate, fights what he sends:
 * - Aggro starts three timers that lay a periodic summon aura on him: Summon Trainee (28007) at 4 s, Summon Knight (28009) at 49 s and Summon Mounted Knight (28011)
 *   at 104 s. Each aura triggers its summon every 20, 25 and 30 s from its first period (the first Unrelenting Trainees come at 24 s, the Death Knights at 74 s, the
 *   Riders at 134 s) and lasts 230, 180 and 120 s (the spells' durations): 11, 7 and 4 waves, which end on their own.
 * - Each add that falls on the living side rises on the dead side (the To Anchor, Choose Random Skull Pile and To Skull spells 27892-27938 end in Summon Spectral
 *   Trainee 27921, Spectral Knight 27932 or Spectral Rivendare 27939: the Death Knight's spectral twin; the Rider's horse and its Spectral Rider).
 * - At 274 s Gothik comes down (`awayMs` ends, the casts' initial delays already count it). He teleports to the other side every 20 s until four teleports or 30 %
 *   of his life, then the central gate opens and every add attacks the raid.
 *
 * How the fight plays what has no positions (the hall's two sides, the gate, Gothik's teleports):
 * - The raid is standing on both sides of the gate (the real fight needs it: a group for the living side and one for the dead side), so it fights the living
 *   side's adds as they come and the dead side's as they rise; every add of the fight is on the raid. When the gate opens the situation is exactly this one,
 *   so the fight needs nothing more of the script. Gothik is on whichever side the raid needs him: his teleports are not played.
 * - The numbers of adds a wave brings are the summon spells' `n` in the world (the boss list's `scripted` `n`): 3 Unrelenting Trainees, 2 Death Knights and 1 Rider a wave, living side only. Found (2026-11-27, #257): the
 *   script has no literal count (boss_gothik.cpp 173-178 and 243-256 only lay the three periodic auras 28007, 28009 and 28011 on Gothik; naxxramas.h 191-193: they
 *   trigger 27884, 28008 and 28010 every 20, 25 and 30 s), but the aura's targets are the script AoE (22 + 7) and the later classic-db update
 *   Updates/Instances/533_naxxramas.sql 3377-3384 gives `spell_script_target` rows of type 3 (a creature's spawn guid) naming the Gothik Triggers (16137) that summon:
 *   28007 has 3 (guids +635, +1293, +1292), 28009 has 2 (+637, +639), 28011 has 1 (+632), one add per trigger. The committed world was built from the base dump
 *   (ClassicDB_1_12_1_z2815.sql.gz), which has no row for the three auras, so the 3 / 2 / 1 is transcribed from the update into the boss list (naxxramas.json) and imported as the spells' `n`.
 * - Each rise is immediate (the summoned chain of spells takes a few seconds, which nothing in the fight needs).
 * - Gothik's fall ends the event: the adds still standing are gone (the gates open and the room's adds despawn), the raid does not need to kill them.
 */

/** A kind of wave: the living add, its aura's laying time (from the pull), its period, how many waves it lasts, and the spell of the rising twin. */
interface Wave {
  /** The Summon spell of the wave (27884, 28008, 28010): the living creature is its summon effect's. */
  spell: number;
  /** The aura's laying time and period (ms): the first wave is `from + every`. */
  from: number;
  every: number;
  /** How many waves the aura lasts: the spell's duration (230 s, 180 s, 120 s) / its period, inclusive. */
  waves: number;
  /** The Summon Spectral spell of what rises where one of them falls. */
  rises: number;
}

const WAVES: readonly Wave[] = [
  { spell: 27884, from: 4_000, every: 20_000, waves: Math.floor(230_000 / 20_000), rises: 27921 },
  { spell: 28008, from: 49_000, every: 25_000, waves: Math.floor(180_000 / 25_000), rises: 27932 },
  { spell: 28010, from: 104_000, every: 30_000, waves: Math.floor(120_000 / 30_000), rises: 27939 },
];

/** Timer key of a kind of wave (`WAVE` + its index). */
const WAVE = 1;

interface State {
  /** The waves still to come, per kind. */
  left: number[];
  /** Gothik has fallen: the event is over, nothing rises any more. */
  over?: boolean;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

/** The creatures a spell of the script summons (its summon effects: the Spectral Rivendare's horse and rider are two). */
function summonedBy(fight: Fight, spell: number): Array<{ creature: string; n: number }> {
  const s = fight.content.spells[spell];
  const out = (s?.effects ?? []).flatMap((e) => (e.kind === 'summon' ? [{ creature: e.creature, n: e.n ?? 1 }] : []));
  if (!out.length) throw new Error(`Gothik's script needs the spell ${spell} to summon a creature (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
  return out;
}

const levelOf = (fight: Fight, creature: string): number => fight.content.creatures[creature].level[0];

function summon(fight: Fight, by: Unit, creature: string, n: number): void {
  fight.summon(by, creature, n, levelOf(fight, creature));
}

export const GOTHIK: Record<string, BossScript> = {
  gothik: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.left = WAVES.map((w) => w.waves);
      WAVES.forEach((w, i) => fight.encounterAt(fight.now + w.from + w.every, WAVE + i, boss));
    },

    onTimer(fight, key, unit) {
      const s = stateOf(fight);
      const i = key - WAVE;
      if (!unit.alive || s.over || !(i >= 0 && i < WAVES.length) || s.left[i] <= 0) return;
      const w = WAVES[i];
      s.left[i]--;
      const [{ creature, n }] = summonedBy(fight, w.spell);
      summon(fight, unit, creature, n);
      if (s.left[i] > 0) fight.encounterAt(fight.now + w.every, key, unit);
    },

    onDeath(fight, u) {
      const boss = fight.encounter?.bosses[0];
      const s = stateOf(fight);
      if (!boss || s.over) return;
      if (u === boss) {
        // Gothik falls: the room's adds are gone with the event.
        s.over = true;
        for (const f of [...fight.foes]) if (f.alive && f !== boss && f.kind !== 'pet') fight.dismiss(f);
        return;
      }
      // A living add that falls rises on the dead side.
      const at = WAVES.findIndex((w) => summonedBy(fight, w.spell).some((x) => x.creature === u.creature?.id));
      if (at < 0) return;
      for (const { creature } of summonedBy(fight, WAVES[at].rises)) summon(fight, boss, creature, 1);
    },
  },
};
