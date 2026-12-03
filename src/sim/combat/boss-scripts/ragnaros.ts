import { CONFIG } from '../../config.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Ragnaros (boss_ragnaros.cpp, CMaNGOS ScriptDevAI; the `left` notes of tools/import-cmangos/bosses/molten-core.json; decided on #32, 2026-11-30; issue #200):
 * - Submerge: 180 s after the pull, and again 180 s after each emerge, he goes under the lava (Summon Sons of Flame, 21108): he cannot be hit and acts on
 *   nobody (`keepAway`), and eight Sons of Flame (the config's `scriptSummons`, creature 12143) join the fight against the whole raid.
 * - Emerge: 90 s after he submerged, or 1 s after the last Son of Flame of the fight falls, whichever comes first. He is brought in (his list's timers start
 *   over from its `initial`); the Sons still standing keep fighting. A later submerge brings eight more.
 * - Might of Ragnaros (21154): 11 s after the pull, then every 11-30 s while he is up. Played as the decided threat drop (#32): the living player with the
 *   most mana loses his threat on him (CONFIG.raid.ragnaros.mightThreatPct). That is the owner's rule; the script's own pick is a random mana user. His
 *   damage and knockback are not played.
 * A fight whose world has no Son of Flame (the world before the re-import, a test's) never submerges: the same « fight with no adds » rule as Nefarian's.
 *
 * Left out: Lava Burst Randomizer (21908, positional), the yells, Might's own damage and knockback, the 20 s Wrath of Ragnaros after an emerge (his list's
 * 30 s plays: `bringIn` restarts the list from its `initial`, a 10 s difference) and a drawn submerged state (a boss kept away is drawn standing).
 */

const SON = 'npc:12143';
const SONS = 8;

const SUBMERGE_AFTER_MS = 180_000;
const EMERGE_AFTER_MS = 90_000;
const LAST_SON_MS = 1_000;
const MIGHT_FIRST_MS = 11_000;
const MIGHT_EVERY_MS: readonly [number, number] = [11_000, 30_000];
/** How soon he asks again when he is casting. */
const RETRY_MS = 250;

/** Timer keys; a timer's key is its kind + 100 × the generation, so a timer a newer event made stale does nothing. */
const SUBMERGE = 1;
const EMERGE = 2;
const MIGHT = 3;

interface State {
  under: boolean;
  gen: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

const between = (fight: Fight, [lo, hi]: readonly [number, number]): number => lo + fight.procRng.int(hi - lo + 1);

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

const hasSons = (fight: Fight): boolean => !!fight.content.creatures[SON];

export const RAGNAROS: Record<string, BossScript> = {
  ragnaros: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.under = false;
      s.gen = 0;
      if (hasSons(fight)) fight.encounterAt(fight.now + SUBMERGE_AFTER_MS, SUBMERGE, boss);
      fight.encounterAt(fight.now + MIGHT_FIRST_MS, MIGHT, boss);
    },

    onDeath(fight, u) {
      const s = stateOf(fight);
      const boss = fight.encounter?.bosses[0];
      if (!boss || !boss.alive || !s.under || u.creature?.id !== SON) return;
      if (fight.foes.some((x) => x.alive && x.creature?.id === SON)) return;
      // The last Son fell: he emerges 1 s later (a new generation, so the 90 s timer fades).
      s.gen++;
      fight.encounterAt(fight.now + LAST_SON_MS, EMERGE + 100 * s.gen, boss);
    },

    onTimer(fight, key, boss) {
      if (!boss.alive) return;
      const s = stateOf(fight);
      const kind = key % 100;
      // A timer of an older generation is stale (an emerge that was already played, a Might that came under the lava).
      if (Math.floor(key / 100) !== s.gen) return;
      if (kind === MIGHT) {
        if (s.under) return;
        if (boss.casting) return fight.encounterAt(fight.now + RETRY_MS, key, boss);
        let top: Unit | null = null;
        for (const u of players(fight)) if (u.power === 'mana' && (!top || u.mana > top.mana)) top = u;
        if (top) fight.scaleThreat(boss, top, CONFIG.raid.ragnaros.mightThreatPct);
        return fight.encounterAt(fight.now + between(fight, MIGHT_EVERY_MS), key, boss);
      }
      if (kind === SUBMERGE) {
        if (s.under) return;
        if (boss.casting) return fight.encounterAt(fight.now + RETRY_MS, key, boss);
        fight.keepAway(boss);
        for (const u of fight.party) if (u.holds === boss.id) u.holds = null;
        fight.summon(boss, SON, SONS, fight.content.creatures[SON].level[0]);
        s.under = true;
        return fight.encounterAt(fight.now + EMERGE_AFTER_MS, EMERGE + 100 * s.gen, boss);
      }
      if (kind === EMERGE) {
        if (!s.under) return;
        fight.bringIn(boss);
        s.under = false;
        s.gen++;
        fight.encounterAt(fight.now + SUBMERGE_AFTER_MS, SUBMERGE + 100 * s.gen, boss);
        fight.encounterAt(fight.now + between(fight, MIGHT_EVERY_MS), MIGHT + 100 * s.gen, boss);
      }
    },
  },
};
