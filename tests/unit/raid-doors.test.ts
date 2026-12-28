import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors, trainedSave } from './helpers/content.ts';
import { doorBlock, doorProgress, doorSteps, questDoorOf } from '../../src/sim/attunement.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { nextGoals } from '../../src/sim/goals.ts';
import { nextRaid, raidBlock } from '../../src/sim/raid.ts';
import { bossDown } from '../../src/sim/stats.ts';
import type { GuildMember } from '../../src/sim/types.ts';

/*
 * The raids' quest doors (CONFIG.reputation.questDoors, sim/attunement.ts): Molten Core, Blackwing Lair and Onyxia's Lair open on the
 * hero's boss kills, by side. Zul'Gurub and Ahn'Qiraj have no door; Naxxramas keeps its attunement.
 */

const WK = '2026-W45';
const MC = 'raid:409';
const BWL = 'raid:469';
const ONY = 'raid:249';
const ZG = 'raid:309';
const NAXX = 'raid:533';
const BRD = 'dungeon:230';
const LBRS = 'dungeon:229:1';
const UBRS = 'dungeon:229:2';

const hero = (race: 'nain' | 'orc'): Game =>
  new Game({ content: CONTENT, seed: 5, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, gender: 'm', cls: race === 'nain' ? 'Guerrier' : 'Chaman' }), level: 60 } });

/** The hero founds a guild and brings 39 members online. */
function withGuild(g: Game): Game {
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) {
    const m: GuildMember = {
      name: `M${i}`, cls: 'Mage', race: 'humain', gender: 'm', role: i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps', level: 60, loyalty: 60, gs: 500, xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
    };
    g.player.guild.members.push(m);
  }
  return g;
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** What run.ts does when a dungeon boss falls. */
function kill(g: Game, inst: string, bossId: string): void {
  const at = CONTENT.dungeons.find((d) => d.id === inst)!.bosses.findIndex((b) => b.id === bossId);
  bossDown(g, inst, at, false);
  doorProgress(g, inst, at);
}

describe('the raids’ quest doors', () => {
  it('every step is a boss of a dungeon of the world, with the names the plan gives', () => {
    for (const [raid, sides] of Object.entries(CONFIG.reputation.questDoors)) {
      expect(CONTENT.raids.some((r) => r.id === raid)).toBe(true);
      for (const [side, door] of Object.entries(sides)) {
        expect(['alliance', 'horde']).toContain(side);
        expect(door.steps.length).toBeGreaterThan(0);
        for (const s of door.steps) {
          const d = CONTENT.dungeons.find((x) => x.id === s.inst);
          expect(d, `${raid} ${side}: ${s.inst}`).toBeDefined();
          expect(d!.bosses.some((b) => b.id === s.boss), `${raid} ${side}: ${s.boss} in ${s.inst}`).toBe(true);
        }
      }
    }
    const names = (g: Game, raid: string): string[] => doorSteps(g, raid).map((s) => s.name);
    const ally = hero('nain');
    const horde = hero('orc');
    expect(names(ally, MC)).toEqual(['Ambassador Flamelash']);
    expect(names(horde, MC)).toEqual(['Ambassador Flamelash']);
    expect(names(ally, BWL)).toEqual(['General Drakkisath']);
    expect(names(ally, ONY)).toEqual(['General Angerforge', 'Golem Lord Argelmach', 'General Drakkisath']);
    expect(names(horde, ONY)).toEqual(['Highlord Omokk', 'War Master Voone', 'Overlord Wyrmthalak', 'Warchief Rend Blackhand', 'General Drakkisath']);
    expect(doorSteps(ally, MC)[0]).toMatchObject({ inst: BRD, dungeon: 'Blackrock Depths', done: false });
  });

  it('Zul’Gurub and Ahn’Qiraj have no quest door; Naxxramas keeps its attunement', () => {
    const g = withGuild(hero('nain'));
    for (const id of [ZG, 'raid:509', 'raid:531']) {
      expect(questDoorOf(g, id)).toBeNull();
      expect(doorBlock(g, id)).toBeNull();
    }
    expect(questDoorOf(g, NAXX)).toBeNull();
    expect(doorBlock(g, NAXX)).toMatch(/Argent Dawn/);
    expect(raidBlock(g, CONTENT.raids.find((r) => r.id === ZG), WK)).toBeNull();
  });

  it('each door is shut until its kills, naming what is left, per side', () => {
    const g = withGuild(hero('nain'));
    const raid = (id: string) => CONTENT.raids.find((r) => r.id === id);
    expect(raidBlock(g, raid(MC), WK)).toBe('Molten Core : Harmonisation avec le Cœur du Magma, tue encore Ambassador Flamelash (Blackrock Depths).');
    expect(raidBlock(g, raid(BWL), WK)).toMatch(/^Blackwing Lair : Les instructions de Main-noire, tue encore General Drakkisath \(Blackrock Spire – Upper\)\.$/);
    expect(doorBlock(g, ONY)).toMatch(/Amulette drakefeu, tue encore General Angerforge \(Blackrock Depths\), Golem Lord Argelmach \(Blackrock Depths\), General Drakkisath/);
    kill(g, BRD, 'npc:9156');
    expect(doorBlock(g, MC)).toBeNull();
    expect(raidBlock(g, raid(MC), WK)).toBeNull();
    expect(doorBlock(g, BWL)).not.toBeNull();
    // The Horde's Onyxia asks other bosses: the Alliance's three do not open it for them.
    const horde = withGuild(hero('orc'));
    kill(horde, BRD, 'npc:9033');
    kill(horde, BRD, 'npc:8983');
    kill(horde, UBRS, 'npc:10363');
    expect(doorSteps(horde, ONY).filter((s) => s.done).map((s) => s.name)).toEqual(['General Drakkisath']);
    expect(doorBlock(horde, ONY)).toMatch(/Le sang du champion des dragons noirs, tue encore Highlord Omokk .*War Master Voone .*Overlord Wyrmthalak .*Warchief Rend Blackhand/);
    kill(horde, LBRS, 'npc:9196');
    kill(horde, LBRS, 'npc:9237');
    kill(horde, LBRS, 'npc:9568');
    kill(horde, UBRS, 'npc:10429');
    expect(doorBlock(horde, ONY)).toBeNull();
    // The Alliance's, on the other hand, opens at its own three.
    kill(g, BRD, 'npc:9033');
    kill(g, BRD, 'npc:8983');
    expect(doorBlock(g, ONY)).toMatch(/tue encore General Drakkisath/);
    kill(g, UBRS, 'npc:10363');
    expect(doorBlock(g, ONY)).toBeNull();
  });

  it('nextRaid skips a shut door, then falls back as before', () => {
    const g = withGuild(hero('nain'));
    expect(nextRaid(g, WK)?.id).toBe(ZG);
    openDoors(g);
    expect(nextRaid(g, WK)?.id).toBe(ONY);
    // Every open raid locked out: the first not locked out, even behind its door.
    const shut = withGuild(hero('nain'));
    shut.player.raidLocks[ZG] = { weekId: WK, down: [0], ended: true };
    for (const id of ['raid:509', 'raid:531']) shut.player.raidLocks[id] = { weekId: WK, down: [0], ended: true };
    expect(nextRaid(shut, WK)?.id).toBe(ONY);
  });

  it('says one line a step on its first kill only, and the gold line on the last', () => {
    const g = withGuild(hero('nain'));
    g.takeEvents();
    kill(g, BRD, 'npc:9033');
    expect(chat(g)).toEqual(["Harmonisation de Onyxia's Lair : 1/3."]);
    kill(g, BRD, 'npc:9033');
    expect(chat(g)).toEqual([]);
    kill(g, BRD, 'npc:8983');
    expect(chat(g)).toEqual(["Harmonisation de Onyxia's Lair : 2/3."]);
    // Drakkisath is a step of both Onyxia's and Blackwing Lair's doors.
    kill(g, UBRS, 'npc:10363');
    expect(chat(g)).toEqual(["Tu es harmonisé à Onyxia's Lair.", 'Tu es harmonisé à Blackwing Lair.']);
    // A boss no door asks says nothing.
    kill(g, BRD, 'npc:9018');
    expect(chat(g)).toEqual([]);
  });

  it('shows the closest door as a goal at 60 with a guild, to the finder', () => {
    const g = hero('nain');
    const door = () => nextGoals(g, WK).find((x) => x.id === 'door');
    expect(door()).toBeUndefined();
    withGuild(g);
    expect(door()).toMatchObject({
      text: 'Harmonisation : Molten Core, il te reste Ambassador Flamelash à Blackrock Depths.',
      label: 'Ouvrir la recherche',
      to: { kind: 'finder' },
    });
    kill(g, BRD, 'npc:9156');
    expect(door()!.text).toBe('Harmonisation : Blackwing Lair, il te reste General Drakkisath à Blackrock Spire – Upper.');
    openDoors(g);
    expect(door()).toBeUndefined();
    const low = withGuild(hero('nain'));
    low.player.level = 59;
    expect(nextGoals(low, WK).find((x) => x.id === 'door')).toBeUndefined();
  });
});
