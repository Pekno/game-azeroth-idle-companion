import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import type { BossDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { Fight, Unit } from '../../src/sim/combat/types.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { startFight } from '../../src/sim/run.ts';
import type { GuildMember, Role } from '../../src/sim/types.ts';
import { inert } from './helpers/area.ts';

/*
 * Sapphiron (boss_sapphiron.cpp; src/sim/combat/boss-scripts/sapphiron.ts): his Frost Aura on the raid every 2 s, his air phase at 46 s (six Ice Bolts 3 s apart that encase
 * their victims, Frost Breath 7 s after the sixth that kills whoever is behind no block, the landing 10 s after the breath began) and Blizzard.
 */

const NAXX = 'raid:533';
const SAPPHIRON = 'npc:15989';
const FROST_AURA = 28531;
const ICEBOLT = 28522;
const ICE_BLOCK = 31800;
const BREATH = 28524;

const member = (name: string, role: Role): GuildMember => ({
  name, cls: role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage', race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12,
});

/** A raid of Naxxramas on Sapphiron's node, the fight built (the script's onPull run), the raid's hands still and its life out of reach, his ground blows for nobody. */
function sapphironFight(mastery?: number, seed = 1): { f: Fight; boss: Unit; players: Unit[] } {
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
  const node = g.run!.map.route.find((n) => n.t === 'boss' && (n.def as BossDef).id === SAPPHIRON)!;
  startFight(g, node);
  const f = g.run!.fight!.combat;
  const players: Unit[] = [];
  for (const u of f.party) {
    inert(u);
    if (u.kind === 'pet' || u.kind === 'totem') continue;
    u.base.hpMax = u.stats.hpMax = u.hp = 1e9;
    if (mastery !== undefined) u.mastery = mastery;
    players.push(u);
  }
  const boss = f.encounter!.bosses[0];
  f.meleeOff(boss);
  return { f, boss, players };
}

const has = (u: Unit, spell: number) => u.auras.some((a) => a.id === spell);

/** Advances to `to` ms in steps, noting who Frost Breath and the Ice Bolts hit (the log keeps the last records only). */
function track(f: Fight, to: number, breath: Set<string>, bolts: Set<string>): void {
  while (f.now < to && !f.over) {
    f.advance(Math.min(to, f.now + 1_000));
    for (const r of f.log) {
      if (r.spell === BREATH && r.kind === 'hit') breath.add(r.to);
      if (r.spell === ICEBOLT && r.kind === 'hit') bolts.add(r.to);
    }
  }
}

describe('Sapphiron', () => {
  it('is an encounter of his own, his spells in the world', () => {
    const { f, boss } = sapphironFight();
    expect(f.encounter!.id).toBe('sapphiron');
    expect(boss.creature!.id).toBe(SAPPHIRON);
    for (const id of [FROST_AURA, ICEBOLT, ICE_BLOCK, BREATH, 28547]) expect(CONTENT.spells[id], `spell ${id}`).toBeDefined();
    expect(CONTENT.spells[ICE_BLOCK].effects[0]).toMatchObject({ kind: 'aura', aura: 'immuneSchool' });
    expect(CONTENT.spells[BREATH].effects[0]).toMatchObject({ kind: 'damage', school: 'frost', min: 75000, max: 125000 });
  });

  it('lays his Frost Aura on every player every 2 s', () => {
    const { f, players } = sapphironFight();
    f.advance(2_100);
    for (const u of players) expect(has(u, FROST_AURA)).toBe(true);
    // It hurts: a tick of 600 frost each time the next one lays it again (the engine's refresh restarts the aura's tick), so 600 every 2 s.
    const before = players[5].meter.taken + players[5].meter.absorbed;
    f.advance(7_100);
    // (A tick the gear's and the auras' resistance cut, or a Protection Potion soaked, still counts: the blow is 600 either way, less its resisted share.)
    expect(players[5].meter.taken + players[5].meter.absorbed - before).toBeGreaterThanOrEqual(1_000);
  });

  it('lifts off at 46 s and acts on nobody until 75 s: six Ice Bolts 3 s apart from 2 s in encase six players, immune to every school', () => {
    const { f, boss, players } = sapphironFight(100);
    const breath = new Set<string>();
    const bolts = new Set<string>();
    track(f, 45_900, breath, bolts);
    expect(boss.stunnedUntil).toBeLessThan(f.now);
    track(f, 46_100, breath, bolts);
    expect(boss.stunnedUntil).toBeGreaterThan(70_000);
    expect(players.filter((u) => has(u, ICE_BLOCK))).toHaveLength(0);
    track(f, 48_100, breath, bolts);
    expect(players.filter((u) => has(u, ICE_BLOCK))).toHaveLength(1);
    track(f, 51_100, breath, bolts);
    expect(players.filter((u) => has(u, ICE_BLOCK))).toHaveLength(2);
    track(f, 63_100, breath, bolts);
    const encased = players.filter((u) => has(u, ICE_BLOCK));
    expect(encased).toHaveLength(6);
    for (const u of encased) expect(has(u, ICEBOLT)).toBe(true);
    expect(bolts.size).toBe(6);
    // Frost Breath 7 s after the sixth: the blocks break, and with Maitrise 100 everybody hid.
    track(f, 70_500, breath, bolts);
    expect(players.filter((u) => has(u, ICE_BLOCK))).toHaveLength(0);
    expect(breath.size).toBe(0);
  });

  it('kills with Frost Breath the players that are behind no block, a share of the raid at Maitrise 0', () => {
    const { f, players } = sapphironFight(0);
    const breath = new Set<string>();
    track(f, 70_500, breath, new Set());
    expect(breath.size).toBeGreaterThan(0);
    // About a fifth of the thirty-odd players that were not in a block, not most of them.
    expect(breath.size).toBeLessThan(players.length / 2);
    // The ones in a block were never hit.
    expect(players.filter((u) => has(u, ICE_BLOCK))).toHaveLength(0);
  });

  it('is down to the ground list again at 75 s, and lifts off again 46 s later', () => {
    const { f, boss } = sapphironFight(100);
    const none = new Set<string>();
    track(f, 74_900, none, none);
    expect(boss.stunnedUntil).toBeGreaterThan(f.now);
    track(f, 75_200, none, none);
    expect(boss.stunnedUntil).toBeLessThan(f.now);
    track(f, 121_500, none, none);
    expect(boss.stunnedUntil).toBeGreaterThan(f.now);
  });

  it('never lifts off under 10 % of his life', () => {
    const { f, boss } = sapphironFight(100);
    boss.hp = boss.stats.hpMax * 0.09;
    const none = new Set<string>();
    track(f, 60_000, none, none);
    expect(boss.stunnedUntil).toBeLessThan(f.now);
  });
});
