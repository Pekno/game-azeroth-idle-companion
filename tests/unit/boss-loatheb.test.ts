import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { BOSS_SCRIPTS } from '../../src/sim/combat/boss-scripts/index.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/*
 * Loatheb (boss_loatheb.cpp; src/sim/combat/boss-scripts/loatheb.ts): a Spore every 12 s whose death gives Fungal Bloom (+50 % critical) to the next five players,
 * Corrupted Mind (the first heal a priest, paladin, shaman or druid casts costs them their spells for a minute), Inevitable Doom every 30 s then every 15 s from 5 minutes.
 */

const NAXX = 'raid:533';
const LOATHEB = 'npc:16011';
const SPORE = 'npc:16286';
const BLOOM = 29232;
const DOOM = 29204;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Naxxramas on Loatheb's node, the fight built (the script's onPull run), the raid's hands still; his blows are for nobody. */
function loathebFight(seed = 1): { f: Fight; boss: Unit; players: Unit[] } {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 }, combatLog: true });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
  p.guild.lootRule = 'dkp';
  g.settings.invitePolicy = 'none';
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: NAXX, weekId: 'w1' })).toBe(true);
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === LOATHEB)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  for (const u of f.party) inert(u);
  const boss = f.encounter!.bosses[0];
  f.meleeOff(boss);
  return { f, boss, players: f.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem') };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);
const spores = (f: Fight): Unit[] => f.foes.filter((u) => u.creature?.id === SPORE);
const heal = Object.values(CONTENT.spells).filter((s) => s.name === 'Flash Heal').sort((a, b) => b.rank - a.rank)[0];
const smite = Object.values(CONTENT.spells).filter((s) => s.name === 'Smite').sort((a, b) => b.rank - a.rank)[0];

describe('Loatheb', () => {
  it('is an encounter of his own, with the spore and its spells in the world', () => {
    const { f, boss } = loathebFight();
    expect(f.encounter!.id).toBe('loatheb');
    expect(boss.creature!.id).toBe(LOATHEB);
    expect(CONTENT.creatures[SPORE].name).toBe('Spore');
    expect(CONTENT.spells[29234].effects[0]).toMatchObject({ kind: 'summon', creature: SPORE });
    expect(CONTENT.spells[BLOOM].effects.map((e) => (e.kind === 'aura' ? e.aura : e.kind))).toEqual(['threatPct', 'crit', 'spellCrit']);
    // Doom is the script's: the boss list no longer casts it.
    expect(CONTENT.creatures[LOATHEB].casts!.some((c) => c.spell === DOOM)).toBe(false);
  });

  it('summons a Spore every 12 s, which harms nobody, and the party kills it before anything else', () => {
    const { f, boss } = loathebFight();
    expect(spores(f)).toHaveLength(0);
    f.advance(f.now + 12_100);
    expect(spores(f)).toHaveLength(1);
    expect(spores(f)[0].level).toBe(60);
    f.advance(f.now + 12_000);
    expect(spores(f)).toHaveLength(2);
    const rank = BOSS_SCRIPTS.loatheb.focusRank!;
    expect(rank(f, spores(f)[0])).toBeLessThan(rank(f, boss));
  });

  it('gives Fungal Bloom to five players that are no tank when a spore dies, the next five each time', () => {
    const { f, players } = loathebFight();
    f.advance(f.now + 12_100);
    f.setLife(spores(f)[0], 0, players[0]);
    const blessed = (): Unit[] => players.filter((u) => has(u, BLOOM));
    expect(blessed()).toHaveLength(5);
    expect(blessed().every((u) => u.role !== 'tank')).toBe(true);
    const first = new Set(blessed());
    f.advance(f.now + 12_000);
    f.setLife(spores(f).find((u) => u.alive)!, 0, players[0]);
    expect(blessed()).toHaveLength(10);
    expect([...first].every((u) => has(u, BLOOM))).toBe(true);
  });

  it('corrupts the healer classes every 60 s: the first heal they cast silences them for a minute, a damage spell does not', () => {
    const { f, players } = loathebFight();
    const priest = players.find((u) => u.cls === 'Prêtre')!;
    const mage = players.find((u) => u.cls === 'Mage')!;
    const script = BOSS_SCRIPTS.loatheb;
    // Before the first Corrupted Mind (4 s): nothing.
    script.onCast!(f, priest, heal);
    expect(priest.silencedUntil ?? 0).toBe(0);
    f.advance(f.now + 4_100);
    script.onCast!(f, mage, heal);
    expect(mage.silencedUntil ?? 0).toBe(0);
    script.onCast!(f, priest, smite);
    expect(priest.silencedUntil ?? 0).toBe(0);
    script.onCast!(f, priest, heal);
    expect(priest.silencedUntil).toBeCloseTo(f.now + 60_000, -2);
    // Once only: the second heal of the same minute finds them silenced already (the engine never lets it be cast).
    const until = priest.silencedUntil!;
    f.advance(f.now + 30_000);
    script.onCast!(f, priest, heal);
    expect(priest.silencedUntil).toBe(until);
    // The next Corrupted Mind (60 s after the first) arms them again.
    f.advance(f.now + 31_000);
    script.onCast!(f, priest, heal);
    expect(priest.silencedUntil).toBeGreaterThan(until);
  });

  it('casts Inevitable Doom at 120 s then every 30 s, and from 5 minutes at once then every 15 s', () => {
    const { f, players } = loathebFight();
    for (const u of players) u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    // Each Doom is an aura on every player for ten seconds: the casts are the times it appears on one of them.
    const watched = players[20];
    let on = false;
    let n = 0;
    const dooms = (): number => n;
    const advance = (to: number): void => {
      while (f.now < to && !f.over) {
        f.advance(Math.min(to, f.now + 1_000));
        const now = has(watched, DOOM);
        if (now && !on) n++;
        on = now;
      }
    };
    advance(119_000);
    expect(dooms()).toBe(0);
    advance(121_000);
    expect(dooms()).toBe(1);
    expect(players.every((u) => has(u, DOOM))).toBe(true);
    // 120, 150, 180, 210, 240, 270.
    advance(271_000);
    expect(dooms()).toBe(6);
    // 300: the second list, at once.
    advance(301_000);
    expect(dooms()).toBe(7);
    // 315, 330.
    advance(332_000);
    expect(dooms()).toBe(9);
  });
});
