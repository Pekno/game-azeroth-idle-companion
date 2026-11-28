import type { SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import { withoutArea, type BossScript } from './index.ts';

/*
 * Loatheb (boss_loatheb.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS »):
 * - Poison Aura (the boss list's cast) and Inevitable Doom (29204, the raid, a shadow blow ten seconds later): first at 120 s, then every 30 s (SPELLSET_LOATHEB);
 *   at 5 minutes (LOATHEB_SOFT_ENRAGE) the list is swapped for the second (SPELLSET_LOATHEB_P2) and Doom comes at once, then every 15 s: the script casts it.
 * - Summon Spore (29234, the list's: first at 12 s, then every 12 s) brings out a Spore (16286, 763 life, level 60) that attacks Loatheb (JustSummoned: AttackStart(Loatheb)):
 *   it harms nobody of the raid (no blow of its own here). When it dies it casts Fungal Bloom (29232, EventAI 1628601 on death): 90 s of +50 % critical strike,
 *   +60 % spell critical and no threat on the five players nearest it (`MaxAffectedTargets` 5). The fight has no positions: the raid kills its spores in groups of five,
 *   the next group of five in order each time (the players that are no tank, in the raid's order, round and round): decided. The party kills a spore before anything else.
 * - Corrupted Mind (29201, first at 4 s, then every 60 s): every priest, paladin, shaman and druid of the raid gets a proc aura (29185 / 29194 / 29196 / 29198, 120 s) that
 *   on its next spell casts 29184 (60 s, OVERRIDE_SPELLS 4327: the action bar emptied). So a healer casts one heal a minute: decided, the first healing spell (a heal or a
 *   heal over time) a corrupted player casts silences them for 60 s (`silencedUntil`: every spell but the melee ones), and the next Corrupted Mind arms them again.
 * - Left out: Decurse (30281, a dispel of the curses on him).
 *
 * A fight with no spores in the dump (a world without them) fails loudly: the script needs the spell 29234 and the creature it names.
 */

const DOOM = 29204;
const SUMMON_SPORE = 29234;
const FUNGAL_BLOOM = 29232;
const SPORE_LEVEL = 60;

/** Timer keys. */
const SPORE = 1;
const CORRUPT = 2;
const DOOM_AT = 3;
const SOFT_ENRAGE = 4;

const SPORE_FIRST_MS = 12_000;
const SPORE_EVERY_MS = 12_000;
const CORRUPT_FIRST_MS = 4_000;
const CORRUPT_EVERY_MS = 60_000;
/** Corrupted Mind's lock: 29184's 60 s. */
const LOCK_MS = 60_000;
const DOOM_FIRST_MS = 120_000;
const DOOM_EVERY_MS = 30_000;
const SOFT_ENRAGE_MS = 300_000;
const DOOM_ENRAGED_EVERY_MS = 15_000;
/** The spores' group: Fungal Bloom's MaxAffectedTargets. */
const GROUP = 5;
/** The classes Corrupted Mind picks (CorruptedMind: the paladin, priest, shaman and druid). */
const HEALER_CLASSES: ReadonlySet<string> = new Set(['Paladin', 'Prêtre', 'Chaman', 'Druide']);
const RETRY_MS = 250;

interface State {
  /** Where the next group of five starts, in the raid's order of the players who are no tank. */
  next: number;
  /** The players Corrupted Mind has armed, by unit id: their next heal locks them. */
  corrupted: Record<string, boolean>;
  /** The 5-minute list swap has come: Doom every 15 s. */
  enraged: boolean;
  /** The generation of the Doom chain: the swap starts a new one, the old timer fades. */
  doomGen: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Loatheb's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
  return s;
}

/** The creature Summon Spore names. */
function sporeOf(fight: Fight): string {
  const e = spellOf(fight, SUMMON_SPORE).effects.find((x) => x.kind === 'summon');
  if (!e || e.kind !== 'summon') throw new Error('Loatheb needs the Summon Spore spell to summon a creature');
  return e.creature;
}

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

/** Whether the spell heals: a heal, or an aura that heals over time. */
const heals = (spell: SpellDef): boolean => spell.effects.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot'));

export const LOATHEB: Record<string, BossScript> = {
  loatheb: {
    /** The party kills a spore before anything else (it has 763 life: the raid's groups of five are on them). */
    focusRank: (fight, u) => (u.creature?.id === sporeOf(fight) ? -1 : 0),

    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.next = 0;
      s.corrupted = {};
      s.enraged = false;
      s.doomGen = 0;
      fight.encounterAt(fight.now + SPORE_FIRST_MS, SPORE, boss);
      fight.encounterAt(fight.now + CORRUPT_FIRST_MS, CORRUPT, boss);
      fight.encounterAt(fight.now + DOOM_FIRST_MS, DOOM_AT, boss);
      fight.encounterAt(fight.now + SOFT_ENRAGE_MS, SOFT_ENRAGE, boss);
    },

    onDeath(fight, u) {
      const boss = fight.encounter?.bosses[0];
      if (!boss?.alive || u.creature?.id !== sporeOf(fight)) return;
      // Fungal Bloom on the five of the next group: the players that are no tank, in the raid's order.
      const s = stateOf(fight);
      const pool = players(fight).filter((p) => p.role !== 'tank');
      if (!pool.length) return;
      const bloom = spellOf(fight, FUNGAL_BLOOM);
      const n = Math.min(GROUP, pool.length);
      for (let i = 0; i < n; i++) fight.layAuras(boss, bloom, pool[(s.next + i) % pool.length]);
      s.next = (s.next + n) % pool.length;
    },

    onCast(fight, u, spell) {
      const s = stateOf(fight);
      if (!s.corrupted?.[u.id] || !heals(spell)) return;
      // Corrupted Mind: the first heal after it costs the player their spells for a minute.
      delete s.corrupted[u.id];
      u.silencedUntil = Math.max(u.silencedUntil ?? 0, fight.now + LOCK_MS);
    },

    onTimer(fight, key, boss) {
      if (!boss.alive) return;
      const s = stateOf(fight);
      if (key === SPORE) {
        // Summon Spore: a Spore at level 60 that goes for Loatheb, harming nobody of the raid.
        const before = new Set(fight.foes);
        fight.summon(boss, sporeOf(fight), 1, SPORE_LEVEL);
        for (const u of fight.foes) if (!before.has(u)) fight.meleeOff(u);
        return fight.encounterAt(fight.now + SPORE_EVERY_MS, SPORE, boss);
      }
      if (key === CORRUPT) {
        for (const u of players(fight)) if (u.cls && HEALER_CLASSES.has(u.cls)) s.corrupted[u.id] = true;
        return fight.encounterAt(fight.now + CORRUPT_EVERY_MS, CORRUPT, boss);
      }
      if (key === SOFT_ENRAGE) {
        // The second list: Doom comes at once and every 15 s from there; the first chain's pending timer is dead.
        s.enraged = true;
        s.doomGen++;
        return fight.encounterAt(fight.now, DOOM_AT + 100 * s.doomGen, boss);
      }
      if (key % 100 !== DOOM_AT || Math.floor(key / 100) !== s.doomGen) return;
      if (boss.casting || boss.stunnedUntil > fight.now) return fight.encounterAt(fight.now + RETRY_MS, key, boss);
      // The Doom on every player (nobody steps out of it), the shadow blow ten seconds later.
      const doom = withoutArea(spellOf(fight, DOOM));
      const e = doom.effects.find((x) => x.kind === 'aura')!;
      for (const u of players(fight)) fight.layAura(boss, doom, u, e.min);
      fight.encounterAt(fight.now + (s.enraged ? DOOM_ENRAGED_EVERY_MS : DOOM_EVERY_MS), key, boss);
    },
  },
};
