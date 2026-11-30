import type { SpellDef, SpellEffectDef } from '../../../content/types.ts';
import type { TalentScript } from './index.ts';

/*
 * The priest's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Prêtre.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only: add entries to the map, nothing else changes.
 *
 * - `priest.wandSpecialization` (Wand Specialization, v: percent): the wand's own shots do more, not the priest's spells (the dump's aura is a
 *   school-wide damage done, which would have been every spell): `onDamage` on a white blow of a unit shooting a wand.
 * - `priest.inspiration` (Inspiration, v: the rank's spell, the armor buff): a Heal, Greater Heal, Flash Heal or Prayer of Healing that crits
 *   puts the buff on the one it healed (a proc casts on its holder: the healed one is the script's `to`).
 * - `priest.spiritualGuidanceDamage` / `priest.spiritualGuidanceHealing` (v: percent): spell damage and healing power of a share of the final Spirit.
 * - `priest.mentalStrength` (v: percent): the final mana pool, more.
 * - `priest.blessedRecovery` (v: percent, 8 / 16 / 25): when a melee or ranged blow crits the priest, a heal over time of that share of its damage
 *   (CMaNGOS: `damage × points / 100 / 3` a tick, three ticks of the rank's own spell, 27813 / 27817 / 27818).
 */

/** Heal, Greater Heal, Flash Heal and Prayer of Healing of the priest (family 6): the family flags the dump's Inspiration listens to. */
const INSPIRING = 17448312320n;

/** The rank's heal over time by its percent (the core's own switch on the talent's rank spell). */
const RECOVERY: Readonly<Record<number, number>> = { 8: 27813, 16: 27817, 25: 27818 };

export const SCRIPTS_PRIEST: Record<string, TalentScript> = {
  // A marker with no hook: the fight's `fall` reads it (a priest who falls stays CONFIG.combat.spiritOfRedemptionMs as a spirit that heals for no mana).
  'priest.spiritOfRedemption': {},

  'priest.wandSpecialization': {
    onDamage(by, _to, spell, v) {
      return spell === undefined && !!by.stats.ranged?.wand && !by.autoMelee ? 1 + v / 100 : 1;
    },
  },

  'priest.inspiration': {
    onEvent(fight, by, to, ev, spell, crit, v) {
      if (ev !== 'healCrit' || !crit || !spell || spell.family !== 6 || (BigInt(spell.familyFlags || '0') & INSPIRING) === 0n) return;
      const buff = fight.content.spells[v];
      if (buff && to.alive) fight.trigger(by, buff, to);
    },
  },

  'priest.spiritualGuidanceDamage': {
    after(s, _u, v) {
      s.sp += (s.spi * v) / 100;
    },
  },

  'priest.spiritualGuidanceHealing': {
    after(s, _u, v) {
      s.healing += (s.spi * v) / 100;
    },
  },

  'priest.mentalStrength': {
    after(s, _u, v) {
      if (s.manaMax > 0) s.manaMax *= 1 + v / 100;
    },
  },

  'priest.blessedRecovery': {
    onEvent(fight, by, _to, ev, spell, crit, v) {
      if (ev !== 'hitTaken' || !crit) return;
      // A melee or ranged blow (a white one, or a spell of the melee or ranged class): a spell of the magic schools does not trigger it.
      if (spell && spell.dmgClass !== 'melee' && spell.dmgClass !== 'ranged') return;
      const hot = fight.content.spells[RECOVERY[v] ?? 0];
      if (!hot || fight.lastTaken <= 0) return;
      // The core hands the spell its points: the share of the blow over three ticks. Its own spell power share is left out, the points are the heal.
      const per = (fight.lastTaken * v) / 100 / 3;
      const effects = hot.effects.map((e): SpellEffectDef => (e.kind === 'aura' && e.aura === 'hot' ? { ...e, min: per, max: per, perLevel: 0, coef: 0 } : e));
      const own: SpellDef = { ...hot, effects };
      fight.trigger(by, own, by);
    },
  },
};
