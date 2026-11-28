import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/**
 * The bug trio, Silithid Royalty (boss_bug_trio.cpp, temple_of_ahnqiraj.cpp 237-256): Consume and the death abilities.
 *
 * CMaNGOS keeps each of the first two from dying (SetDeathPrevention, BT:92) and the instance script tells the living ones (temple_of_ahnqiraj.cpp
 * 237-256, `AI_EVENT_CUSTOM_A`): they stop fighting, run to the body at 45/7 times the run speed (BT:179, sniffed: 45 yards a second), Full Heal
 * themselves on arrival (BT:157, spell 17683) and fight again 2 s later (ROYALTY_DEVOUR_DELAY, BT:67, 158, 162-167). The consumed one casts its death
 * ability (BT:134-141, DoDummyConsume), with no loot (SetNoLoot, BT:136: the run's loot rule `last`, CONFIG.raid.encounters). The third dies for real
 * and casts it too (BT:123-131, JustDied). The sim lets the first two fall, and the script plays what the others do about it.
 *
 * Left out (the owner, 2026-11-16): Lord Kri's death ability, Summon Poison Cloud (BT:207, 26590): the cloud is a persistent area creature
 * (npc:15933) the fight cannot play yet, so his fall casts nothing.
 */

/** Spells of the script (BT:30-60), defined by the boss lists' `scripted` spells: Summon Yauj Brood and Vengeance. (Full Heal, 17683, is `setLife` to the maximum.) */
const SUMMON_BROOD = 25789;
const VENGEANCE = 25790;

/** The creatures of the trio whose death ability the script plays. */
const YAUJ = 'npc:15543';
const VEM = 'npc:15544';

/** The run to the body: at 45 yards a second (BT:179) the few yards between two bugs of one fight take half a second (a 20-yard walk: 0.44 s). */
const WALK_MS = 500;
/** The wait after the Full Heal, with no melee, no cast and no move (BT:67, 158, 162-167). */
const DEVOUR_MS = 2000;

/** Timer key: a survivor reaches the body and heals (BT:152-158). */
const ARRIVE = 1;

export const TRIO: Record<string, BossScript> = {
  trio: {
    onTimer(fight: Fight, key: number, unit: Unit): void {
      // The Full Heal on arrival (BT:157). A blow dealt during the devour delay that follows counts, as it does in the client.
      if (key === ARRIVE && unit.alive) fight.setLife(unit, unit.stats.hpMax, null);
    },

    onDeath(fight: Fight, u: Unit): void {
      const enc = fight.encounter;
      if (!enc || !enc.bosses.includes(u)) return;
      // Consume: each of the others still standing goes to the body, heals there and waits (BT:170-183: no melee, no move until the delay ends).
      // `hold` stops it for the walk and the delay; it looks at its bar again after.
      for (const other of enc.bosses) {
        if (other === u || !other.alive) continue;
        fight.hold(other, fight.now + WALK_MS + DEVOUR_MS);
        fight.encounterAt(fight.now + WALK_MS, ARRIVE, other);
      }
      // The death ability, cast by the one that falls, the last one too (BT:146).
      const id = u.creature?.id;
      if (id === YAUJ) {
        // Yauj's Brood: the spell's own count and creature. The brood joins the foes (the fight is not won while it stands) and takes the fight's
        // ordinary victim: CMaNGOS's 1,000,000 threat (BT:319-330) is added to Yauj herself (`m_creature->AddThreat`), not to the brood, which only
        // joins the combat with the zone (SetInCombatWithZone), so no random raider is picked for it.
        const e = fight.content.spells[SUMMON_BROOD]?.effects.find((x) => x.kind === 'summon');
        if (!e || e.kind !== 'summon') throw new Error(`Spell ${SUMMON_BROOD} (Summon Yauj Brood) has no summon effect: the boss list's scripted spells are missing from the world`);
        fight.summon(u, e.creature, e.n ?? 1);
      } else if (id === VEM) {
        // Vem's Vengeance on the bugs still standing, at the spell's own points (its targets read as the caster's enemies, so each is laid by hand).
        const v = fight.content.spells[VENGEANCE];
        if (!v) throw new Error(`Spell ${VENGEANCE} (Vengeance) is missing from the world`);
        for (const other of enc.bosses) if (other !== u && other.alive) fight.layAuras(u, v, other);
      }
      // Lord Kri (npc:15511): Summon Poison Cloud, left out (see above).
    },
  },
};
