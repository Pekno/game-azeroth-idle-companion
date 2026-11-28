import { describe, expect, it } from 'vitest';
import { CONTENT, openDoors } from './helpers/content.ts';
import { avoided, castTimes, fightIn, landed, party5, playTo } from './helpers/area.ts';
import { easyDungeon } from './helpers/fight.ts';
import { assertContent } from '../../src/content/index.ts';
import type { Content, PackDef } from '../../src/content/types.ts';
import type { RaidDef } from '../../src/content/types.ts';
import { creatureUnit } from '../../src/sim/combat/index.ts';
import { foeOf } from '../../src/sim/combat/rotation.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { wants, worth } from '../../src/sim/items.ts';
import type { RouteNode } from '../../src/sim/map.ts';
import { defaultSave, ME } from '../../src/sim/player.ts';
import { dkpCost, gameWeek, lockedOut, nextRaid, raidBlock, raidBossDown, raidGroups, raidItem, raidMates, raidReadiness, raidRec, raidSeats, raidTally, resumeAt, shadowSeatWanted } from '../../src/sim/raid.ts';
import { compLine, readinessLines } from '../../src/ui/raid.ts';
import { newMember } from '../../src/sim/members.ts';
import { Rng } from '../../src/sim/rng.ts';
import { packCount, raidPullMax } from '../../src/sim/run.ts';
import type { ClassId, GuildMember, Item, Role } from '../../src/sim/types.ts';

/*
 * The weekly raid (the endgame's third pillar): readiness from the online roster, the raid run (the hero's group of five
 * in front, the other seats behind them), its real trash, pull after pull, the weekly lockout with the week from the command, the tries, DKP and the master
 * looter, the scoreboard, and replay. On the world's Molten Core (nine bosses, eighteen packs, its stored map and tables);
 * the two epics below are handed to raidItem directly.
 */

const MIN = 60_000;
const WEEK = 3 * 60 * MIN;
const HELM: Item = { id: 'item:9501', name: 'Heaume du test', quality: 'purple', kind: 'helm', slot: 'head', type: 'Cuir', use: ['Druide', 'Voleur'], level: 66, req: 60, price: 40_000, armor: 150, stats: [{ stat: 'Agilité', v: 40 }, { stat: 'Force', v: 25 }, { stat: 'Endurance', v: 30 }], combat: { ap: 40, crit: 1 } };
const ROBE: Item = { id: 'item:9502', name: 'Robe du test', quality: 'purple', kind: 'chest', slot: 'chest', type: 'Tissu', use: ['Mage', 'Prêtre'], level: 66, req: 60, price: 40_000, armor: 80, stats: [{ stat: 'Intelligence', v: 20 }] };
/** Molten Core: Lucifron (boss 0) first, Ragnaros (boss 8) last. */
const RAID = 'raid:409';
const raidDef = (): RaidDef => CONTENT.raids.find((x) => x.id === RAID)!;
/** Where boss `ref` stands on the raid's route. */
const bossAt = (ref: number): number => raidDef().layout!.route.findIndex((n) => n.t === 'boss' && n.ref === ref);

const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12, ...over,
});

/** A level-60 druid in his DPS spec (feral cat; the default spec is Restoration) with a founded guild of `n` members: 4 tanks, 10 healers, the rest DPS, at the recommended gear. */
function raidGame(n = 39, seed = 1, gs = raidRec(), content: Content = CONTENT): Game {
  const g = new Game({ seed, content, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < n; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps', { gs }));
  g.settings.invitePolicy = 'none';
  return openDoors(g);
}

/** Runs the game until its raid run has ended (its summary), at most `ms`; no pilot (it would leave the summary). */
function untilSummary(g: Game, ms = 3 * 60 * MIN): void {
  for (let t = 0; t < ms && g.run && !g.run.summary; t += 1000) simulate(g, 1000);
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('readiness', () => {
  it('seats the online roster by role, best gear first; a spare tank takes a DPS seat; strangers fill the rest', () => {
    const g = raidGame(0);
    const p = g.player;
    p.guild.members.push(
      ...['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((n, i) => member(n, 'tank', { gs: 1000 + i })),
      ...Array.from({ length: 6 }, (_, i) => member(`H${i}`, 'heal')),
      ...Array.from({ length: 12 }, (_, i) => member(`D${i}`, 'dps')),
      member('Absent', 'heal', { online: false }),
      member('Petit', 'dps', { level: 55 }),
    );
    const rd = raidReadiness(g, raidDef());
    expect(rd.need).toEqual(raidSeats(40));
    expect(raidSeats(40)).toEqual({ tank: 6, heal: 10, dps: 24 });
    expect(raidSeats(20)).toEqual({ tank: 3, heal: 5, dps: 12 });
    // The hero (a druid) takes the role the raid lacks most: DPS (24 wanted, 12 online; healers 10 and 6).
    expect(rd.heroRole).toBe('dps');
    // The six best tanks tank, the seventh (the lowest gear) takes a DPS seat; offline and level-55 members don't come.
    expect(rd.seats.filter((s) => s.role === 'tank').map((s) => s.name)).toEqual(['T7', 'T6', 'T5', 'T4', 'T3', 'T2']);
    expect(rd.seats.find((s) => s.name === 'T1')?.role).toBe('dps');
    expect(rd.seats.some((s) => s.name === 'Absent' || s.name === 'Petit')).toBe(false);
    expect(rd.have).toEqual({ tank: 6, heal: 6, dps: 14 });
    expect(rd.guild).toBe(26);
    expect(rd.strangers).toBe(14);
    expect(rd.missing).toEqual({ tank: 0, heal: 4, dps: 10 });
    expect(rd.min).toBe(20);
    expect(rd.score).toBeGreaterThan(0.4);
    expect(rd.score).toBeLessThan(0.7);
  });

  it('is 1 with a full guild at the recommended gear, lower with less gear; the gear over it counts apart', () => {
    const full = raidReadiness(raidGame(39, 1, raidRec()), raidDef());
    expect(full.strangers).toBe(0);
    // The hero's own starting gear is under the recommended: almost 1.
    expect(full.score).toBeGreaterThan(0.97);
    const geared = raidGame(39, 1, Math.round(raidRec() * 1.3));
    const over = raidReadiness(geared, raidDef());
    expect(over.over).toBeGreaterThan(0.2);
    expect(over.score).toBeGreaterThanOrEqual(full.score);
    const poor = raidReadiness(raidGame(39, 1, Math.round(raidRec() * 0.5)), raidDef());
    expect(poor.score).toBeLessThan(0.6);
    expect(poor.over).toBe(0);
  });

  it('the class caps seat a warlock before an eighth mage, even at lower gear; with seats to spare everyone is seated', () => {
    const g = raidGame(0);
    const p = g.player;
    const add = (pre: string, cls: ClassId, n: number, gs: number) => p.guild.members.push(...Array.from({ length: n }, (_, i) => member(`${pre}${i}`, 'dps', { cls, gs })));
    p.guild.members.push(...Array.from({ length: 6 }, (_, i) => member(`T${i}`, 'tank')), ...Array.from({ length: 10 }, (_, i) => member(`H${i}`, 'heal')));
    add('Ma', 'Mage', 9, 1300);
    add('Wa', 'Guerrier', 7, 1200);
    add('Vo', 'Voleur', 6, 1200);
    add('Ch', 'Chasseur', 2, 1200);
    add('De', 'Démoniste', 4, 1000);
    const rd = raidReadiness(g, raidDef());
    const dps = rd.seats.filter((s) => s.role === 'dps' && !s.me);
    expect(dps).toHaveLength(23);
    expect(dps.filter((s) => s.cls === 'Mage')).toHaveLength(6);
    expect(dps.filter((s) => s.cls === 'Démoniste')).toHaveLength(4);
    expect(dps.some((s) => s.name === 'Ma8')).toBe(false);
    // With seats to spare, every guild member is seated whatever their class: the caps never bench one for a stranger.
    const h = raidGame(0);
    h.player.guild.members.push(...Array.from({ length: 6 }, (_, i) => member(`T${i}`, 'tank')), ...Array.from({ length: 10 }, (_, i) => member(`H${i}`, 'heal')), ...Array.from({ length: 20 }, (_, i) => member(`Ma${i}`, 'dps', { cls: 'Mage' })));
    const full = raidReadiness(h, raidDef());
    expect(full.guild).toBe(37);
    expect(full.strangers).toBe(3);
  });

  it('the companion is seated first whatever their class', () => {
    const g = raidGame(0);
    const p = g.player;
    p.guild.members.push(...Array.from({ length: 12 }, (_, i) => member(`Ma${i}`, 'dps', { cls: 'Mage', gs: 1500 })), member('Zed', 'dps', { cls: 'Chasseur', gs: 10 }));
    p.companion = 'Zed';
    expect(raidReadiness(g, raidDef()).seats.some((s) => s.name === 'Zed')).toBe(true);
  });

  it('the strangers’ classes (fill) bring a half-empty guild within the template: no shaman for the Alliance, no paladin for the Horde', () => {
    const MAX = { Prêtre: 5, Paladin: 5, Chaman: 5, Druide: 2 } as Record<string, number>;
    for (const [race, absent] of [['humain', 'Chaman'], ['orc', 'Paladin']] as const) {
      const g = raidGame(0);
      g.player.race = race;
      g.player.guild.members.push(...Array.from({ length: 3 }, (_, i) => member(`T${i}`, 'tank')), ...Array.from({ length: 3 }, (_, i) => member(`H${i}`, 'heal')), ...Array.from({ length: 8 }, (_, i) => member(`D${i}`, 'dps')));
      const rd = raidReadiness(g, raidDef());
      for (const role of ['tank', 'heal', 'dps'] as const) expect(rd.fill[role]).toHaveLength(rd.missing[role]);
      expect(rd.fill.heal).not.toContain(absent);
      expect(rd.fill.heal.length).toBeGreaterThan(0);
      const heal = [...rd.fill.heal, ...rd.seats.filter((s) => s.role === 'heal').map((s) => s.cls)];
      for (const c of new Set(heal)) expect(heal.filter((x) => x === c).length, `${race} ${c}`).toBeLessThanOrEqual(MAX[c] ?? 0);
    }
  });

  it('opens with half the seats from the guild, at 60, with a guild; every raid of the world has its bosses on its map', () => {
    const wk = '2026-W43';
    expect(CONTENT.raids.length).toBe(7);
    expect(CONTENT.raids.every((r) => r.bosses.length > 0 && r.layout.route.some((n) => n.t === 'boss'))).toBe(true);
    expect(raidBlock(raidGame(19), raidDef(), wk)).toBeNull();
    expect(raidBlock(raidGame(18), raidDef(), wk)).toMatch(/au moins 20 membres.*19\/20/);
    const low = raidGame(39);
    low.player.level = 59;
    expect(raidBlock(low, raidDef(), wk)).toBe('Il faut être niveau 60.');
    const alone = raidGame(0);
    alone.player.guild.founded = false;
    expect(raidBlock(alone, raidDef(), wk)).toMatch(/fonde-la/);
    // The first raid not locked out this week: Onyxia's Lair, the world's first, then Molten Core.
    const g = raidGame(39);
    expect(nextRaid(g, wk)?.id).toBe('raid:249');
    g.player.raidLocks['raid:249'] = { weekId: wk, down: [0], ended: true };
    expect(nextRaid(g, wk)?.id).toBe(RAID);
  });
});

describe('the raid run', () => {
  it('fills the seats from the roster first, strangers the rest; the hero’s group of five is the one drawn', () => {
    const g = raidGame(29);
    g.player.companion = 'M20';
    expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' })).toBe(true);
    const r = g.run!;
    expect(g.mode).toBe('dungeon');
    expect(r.raid).not.toBeNull();
    const rr = r.raid!;
    expect(r.mates).toHaveLength(5);
    expect(r.mates[0].me).toBe(true);
    expect(r.mates.some((m) => m.name === 'M20' && m.comp)).toBe(true);
    expect(r.mates.map((m) => m.role).sort()).toEqual(['dps', 'dps', 'dps', 'heal', 'tank']);
    expect(r.mates.length + rr.others.length).toBe(40);
    expect(rr.members).toHaveLength(29);
    expect(rr.strangers).toBe(10);
    expect(rr.others.filter((m) => !m.guild)).toHaveLength(10);
    // Everyone has their own name.
    const names = [...r.mates, ...rr.others].map((m) => m.name);
    expect(new Set(names).size).toBe(40);
    // A stranger's seat in the wipe chance; the incident budget has a slot more per ten strangers.
    expect(rr.readiness.strangers).toBe(10);
  });

  it('the forty hold the guild’s seats plus exactly the readiness’s fill, by role and class; the same seed seats the same people', () => {
    const tally = (g: Game) => {
      const t = new Map<string, number>();
      for (const m of raidMates(g.run!)) t.set(`${m.role}:${m.cls}`, (t.get(`${m.role}:${m.cls}`) ?? 0) + 1);
      return t;
    };
    const start = () => {
      const g = raidGame(29);
      expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' })).toBe(true);
      return g;
    };
    const g = start();
    const rd = g.run!.raid!.readiness;
    const want = new Map<string, number>();
    const bump = (k: string) => want.set(k, (want.get(k) ?? 0) + 1);
    for (const s of rd.seats) bump(`${s.role}:${s.cls}`);
    // The raid's Shadow priest (#247) takes the place of the last damage stranger's class.
    const fillDps = [...rd.fill.dps];
    if (shadowSeatWanted(g, g.content.raids.find((r) => r.id === RAID)!, rd)) fillDps.splice(fillDps.length - 1, 1, 'Prêtre');
    for (const role of ['tank', 'heal', 'dps'] as const) for (const c of role === 'dps' ? fillDps : rd.fill[role]) bump(`${role}:${c}`);
    expect(raidMates(g.run!)).toHaveLength(40);
    expect(tally(g)).toEqual(want);
    // The card's « Inconnus » line names the same classes, the Shadow priest included.
    const raid = g.content.raids.find((r) => r.id === RAID)!;
    const strangerLine = readinessLines(g, raid).match(/Inconnus : (.*?)<\/div>/)![1];
    expect(strangerLine).toBe(compLine(g.content, [...rd.fill.tank, ...rd.fill.heal, ...fillDps]));
    const again = start();
    expect(raidMates(again.run!).map((m) => `${m.name}:${m.cls}:${m.role}`)).toEqual(raidMates(g.run!).map((m) => `${m.name}:${m.cls}:${m.role}`));
  });

  it('newMember takes the class it is given, and draws it otherwise', () => {
    const g = raidGame(0);
    const a = newMember(g, new Rng(5), 'heal', false, false, undefined, false, { cls: 'Paladin' });
    expect(a.cls).toBe('Paladin');
    const b = newMember(g, new Rng(5), 'heal', false, false);
    expect(CONTENT.roleClasses.heal).toContain(b.cls);
  });

  it('members in a dungeon of their own count in the readiness, and the raid night takes them out of it', () => {
    const g = raidGame(29);
    const busy = { until: 1e12, what: 'Les Mines' };
    for (const m of g.members.slice(0, 10)) m.busy = busy;
    expect(raidReadiness(g, raidDef()).guild).toBe(30);
    expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' })).toBe(true);
    expect(g.run!.raid!.members).toHaveLength(29);
    expect(g.members.some((m) => m.busy)).toBe(false);
    // Seated, they stay online until it ends, whatever their sessions say.
    for (const m of g.members) m.nextToggle = 0;
    simulate(g, 5000);
    expect(g.members.every((m) => m.online)).toBe(true);
  });

  it('a boss stays down for the week; the chest ends the week; the same week is locked, the next one is free', () => {
    // (The raid's creatures fall in a blow here: the fights are the engine's, the first of the raid's tests below; this one is about the week.)
    const g = raidGame(39, 1, Math.round(raidRec() * 1.4), assertContent(easyDungeon(CONTENT, RAID)));
    g.dispatch({ type: 'setRollPolicy', policy: 'fair' });
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    untilSummary(g);
    const r = g.run!;
    expect(r.raid!.ended).toBe('clear');
    // (Ten since the raids' bosses are the client's encounters: Majordomo Executus.)
    expect(g.player.raidLocks[RAID]).toEqual({ weekId: 'w1', down: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], ended: true });
    expect(lockedOut(g, raidDef(), 'w1')).toBe(true);
    const t = raidTally(r)!;
    expect(t).toMatchObject({ down: 10, bosses: 10, killed: 10, locked: true });
    // The epics given out (those some seat's class and role wants: a roll of each boss's table, and the packs'): under DKP, a member with more
    // points or the hero bidding.
    expect(t.epics).toBeGreaterThan(5);
    g.dispatch({ type: 'backToZone' });
    expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' })).toBe(false);
    expect(chat(g).some((l) => /Verrouillé jusqu’à la semaine prochaine/.test(l))).toBe(true);
    expect(g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w2' })).toBe(true);
    expect(g.run!.raid!.down).toEqual([]);
  });

  it('the forty fight on the engine: the hero’s five and the other seats are the party’s units; the raid runs and ends', () => {
    const g = raidGame(39, 1);
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    const r = g.run!;
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('fight');
    const f = r.fight!;
    // The forty, none of them a hunter's pet: one unit each, every seat's Mate behind it.
    expect(f.combat.party).toHaveLength(40);
    expect(new Set(f.units.values()).size).toBe(40);
    expect(f.units.get('hero')!.me).toBe(true);
    // A raid's trash comes in pulls of up to CONFIG.raid.pull.max (the authored route's first pack is one Lava Annihilator): the forty fight the real pack, pull after pull.
    expect(f.foeIds.length).toBeGreaterThanOrEqual(1);
    expect(f.foeIds.length).toBeLessThanOrEqual(CONFIG.raid.pull.max[40]);
    untilSummary(g, 3 * 60 * MIN);
    expect(r.summary).toBe('done');
    // (How far the forty get is the balance report's raid block, not a test: the bosses cast and the numbers are tuned there.)
    expect(['tries', 'done', 'clear']).toContain(r.raid!.ended);
    // The meters carry the whole raid: the hero's five by name, the other seats summed on the meter's last line.
    expect(r.meters.size).toBeGreaterThanOrEqual(30);
    expect([...r.meters.values()].reduce((s, m) => s + m.dealt, 0)).toBeGreaterThan(0);
  }, 20_000);

  it('a hunter’s pet fights in the clump of the hero’s five, where a creature’s area reaches it, not behind the forty', () => {
    const g = raidGame(39, 1);
    Object.assign(g.player, { cls: 'Chasseur', race: 'nain' });
    g.refreshHero();
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    const r = g.run!;
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    const ids = r.fight!.combat.party.map((u) => u.id);
    // The forty and the pet: the pet right after the drawn five, before the other seats.
    expect(ids).toHaveLength(41);
    expect(ids.indexOf('pet:Toi')).toBe(r.mates.length);
  });

  it('resumes after the last boss down when the week’s attempt was cut short', () => {
    const g = raidGame(39);
    g.player.raidLocks[RAID] = { weekId: 'w1', down: [0] };
    expect(raidBlock(g, raidDef(), 'w1')).toBeNull();
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    const r = g.run!;
    // From Lucifron, after five packs.
    const at = bossAt(0);
    expect(r.i).toBe(at);
    expect(r.map.route.slice(0, at + 1).every((n) => n.cleared)).toBe(true);
    expect(r.map.route[at + 1].cleared).toBeFalsy();
    expect(r.raid!.resumed).toBe(1);
    expect(r.incidents.every((x) => x.at > at)).toBe(true);
    // An old week's lock is no lock.
    expect(lockedOut(g, raidDef(), 'w9')).toBe(false);
    const map = { ...r.map, route: r.map.route.map((n) => ({ ...n, cleared: false })) };
    expect(resumeAt(map, [])).toBe(-1);
    expect(resumeAt(map, [0, 1])).toBe(bossAt(1));
  });

  it('a boss is pulled rested, buffs on: Bloodlord Mandokir meets a guild at full life and mana', () => {
    const ZG = 'raid:309';
    const MANDOKIR = 1;
    for (const seed of [1, 2, 3]) {
      const g = raidGame(0, seed);
      for (let i = 0; i < 19; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 2 ? 'tank' : i < 7 ? 'heal' : 'dps'));
      g.player.raidLocks[ZG] = { weekId: 'w1', down: [0] };
      g.dispatch({ type: 'startRaid', raidId: ZG, weekId: 'w1' });
      const r = g.run!;
      for (let t = 0; t < 60 * MIN && !(r.mode === 'fight' && r.fight!.boss); t += CONFIG.tickMs) g.step();
      const f = r.fight!;
      expect(f.node.ref).toBe(MANDOKIR);
      // Fight.prebuff raised the pools (Fortitude, Arcane Intellect): full is of those. The boss's first blow may already have landed.
      const healers = f.combat.party.filter((u) => u.role === 'heal');
      expect(healers.length).toBeGreaterThan(0);
      for (const u of healers) expect(u.mana).toBeGreaterThan(0.95 * u.stats.manaMax);
      for (const u of f.combat.party) expect(u.hp).toBeGreaterThan(0.6 * u.stats.hpMax);
      expect(f.combat.party.filter((u) => u.hp >= u.stats.hpMax).length).toBeGreaterThan(15);
    }
  }, 60_000);

  it('three wipes on a boss stop the raid for the week, its bosses down kept', () => {
    // Twenty members far under the recommended gear and twenty strangers: the bosses wipe them.
    let stopped: Game | null = null;
    for (let s = 1; s <= 30 && !stopped; s++) {
      const g = raidGame(19, s, Math.round(raidRec() * 0.3));
      g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
      untilSummary(g);
      if (g.run?.raid?.ended === 'tries') stopped = g;
    }
    expect(stopped).not.toBeNull();
    const g = stopped!;
    const r = g.run!;
    expect(r.att).toBe(CONFIG.raid.tries);
    expect(r.fight!.node.t).toBe('boss');
    const lock = g.player.raidLocks[RAID];
    expect(lock.ended).toBe(true);
    expect(lock.down).toEqual(r.raid!.down);
    expect(raidTally(r)!.locked).toBe(true);
    expect(chat(g).some((l) => /Le raid s’arrête là pour cette semaine/.test(l))).toBe(true);
    g.dispatch({ type: 'backToZone' });
    expect(raidBlock(g, raidDef(), 'w1')).toMatch(/Verrouillé/);
  }, 20_000);
});

describe('the raid’s trash', () => {
  /**
   * The route's first pack, and the run up to its first fight. The authored packs hold one to three monsters: grow makes the first one a
   * pack of that many of its first kind (a test-built pack, set before the run walks to it), for the tests of pulls that need several.
   */
  const firstPull = (g: Game, grow?: number) => {
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    const r = g.run!;
    const node = r.map.route.find((n) => n.t === 'pack')!;
    if (grow) node.def = { ...(node.def as PackDef), mobs: [{ ...(node.def as PackDef).mobs[0], n: grow }] };
    for (let t = 0; t < 5 * MIN && r.mode !== 'fight'; t += CONFIG.tickMs) g.step();
    return { r, node, f: r.fight! };
  };

  it('fights every monster of a pack node, pull after pull, each dropping and counting as it falls', () => {
    const g = raidGame(39, 1, raidRec(), assertContent(easyDungeon(CONTENT, RAID)));
    const kills = g.player.stats.kills ?? 0;
    const { r, node } = firstPull(g, 7);
    const total = (node.def as PackDef).mobs.reduce((s, m) => s + m.n, 0);
    expect(total).toBeGreaterThan(CONFIG.raid.pull.max[40]);
    const pulls = new Set<NonNullable<typeof r.fight>>();
    let between = 0;
    for (let t = 0; t < 10 * MIN && !node.cleared; t += CONFIG.tickMs) {
      if (r.fight?.node === node) pulls.add(r.fight);
      if (r.mode === 'wait' && !node.cleared) between++;
      g.step();
    }
    expect(node.cleared).toBe(true);
    expect(pulls.size).toBeGreaterThan(1);
    expect(between).toBeGreaterThan(0);
    expect([...pulls].reduce((s, f) => s + f.pulled, 0)).toBe(total);
    for (const f of pulls) expect(f.pulled).toBeLessThanOrEqual(CONFIG.raid.pull.max[40]);
    expect(packCount(node)).toBe(0);
    expect(g.player.stats.kills).toBe(kills + total);
  });

  it('a pull is what the raid’s size and the monsters’ life allow: one of the mightiest, fewer in a raid of twenty', () => {
    const g = raidGame(39, 1);
    const nodeOf = (id: string, name: string) => {
      const raid = CONTENT.raids.find((x) => x.id === id)!;
      // (The authored packs hold one to four monsters: each kind is grown to five here, so the pull is what the rule caps, not what the pack holds.)
      const pack = raid.packs.find((p) => p.name === name)!;
      return { t: 'pack', x: 0, y: 0, def: { ...pack, mobs: pack.mobs.map((m) => ({ ...m, n: 5 })) } } as never;
    };
    // The pack holding the Anubisath Warders (300 000 life each, with Obsidian Nullifiers: the authored routes at their entry radius (2026-11-24) name it after its first monster, and the Defenders (486 000) are no longer in the world) is pulled one at a time; Razzashi Serpents (15 000) as many as the twenty pull.
    expect(raidPullMax(g, nodeOf('raid:531', 'Obsidian Nullifier'), 40, 0)).toBe(1);
    expect(raidPullMax(g, nodeOf('raid:309', 'Razzashi Serpent'), 20, 0)).toBe(CONFIG.raid.pull.max[20]);
    expect(raidPullMax(g, nodeOf('raid:409', 'Lava Annihilator'), 40, 0)).toBeGreaterThan(1);
    expect(raidPullMax(g, nodeOf('raid:409', 'Lava Annihilator'), 40, 2)).toBeLessThan(raidPullMax(g, nodeOf('raid:409', 'Lava Annihilator'), 40, 0));
  });

  it('a wipe keeps the fallen down, and the next try on the node pulls fewer', () => {
    const g = raidGame(39, 1);
    const { r, node, f } = firstPull(g, 7);
    const first = f.pulled;
    const left = packCount(node);
    (f.combat as { over: unknown }).over = 'wipe';
    g.step();
    expect(r.mode).toBe('dead');
    expect(r.att).toBe(1);
    for (let t = 0; t < 10 * MIN && (r.mode !== 'fight' || r.fight === f); t += CONFIG.tickMs) g.step();
    expect(r.fight!.node).toBe(node);
    expect(packCount(node)).toBe(left);
    expect(r.fight!.pulled).toBeLessThan(first);
  });

  it('after a wipe the whole raid sits down: the hero eats from their bag, every seat rests to full before the next pull', () => {
    const g = raidGame(39, 1);
    g.player.supplies.food = 5;
    const { r, f } = firstPull(g);
    (f.combat as { over: unknown }).over = 'wipe';
    g.step();
    g.takeEvents();
    for (let t = 0; t < 10 * MIN && r.mode !== 'rest'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('rest');
    expect(g.player.supplies.food).toBeLessThan(5);
    expect(chat(g).some((l) => l.startsWith('Le raid se repose : '))).toBe(true);
    const seats = raidGroups(r).flat();
    expect(seats.length).toBe(r.raid!.size);
    for (const m of seats) expect(m.hp, m.name).toBe(CONFIG.dungeon.rezAt);
    for (let t = 0; t < 5 * MIN && r.mode === 'rest'; t += CONFIG.tickMs) g.step();
    expect(r.mode).toBe('fight');
    for (const m of seats) expect(m.hp, m.name).toBeGreaterThanOrEqual(99.5);
  });

  it('the tanks share a pull, a monster each, and one whose monster has fallen picks up a loose one', () => {
    const g = raidGame(39, 1, raidRec(), assertContent(easyDungeon(CONTENT, RAID)));
    const { f } = firstPull(g, 7);
    const foes = f.foeIds.map((id) => f.combat.units.get(id)!);
    expect(foes.length).toBeGreaterThan(2);
    // (These fall in a blow: back on their feet, for whom each unit would fight.)
    for (const u of foes) u.alive = true;
    const victims = foes.map((u) => f.combat.units.get(u.target!)!);
    for (const v of victims) expect(v.role).toBe('tank');
    // (The tanks share the pull before anyone first reads a bar, so a tank's first area blow may already have taken a monster from another: each monster is held by a tank all the same.)
    const holders = f.combat.party.filter((u) => u.holds);
    expect(new Set(holders.map((u) => u.holds)).size).toBe(Math.min(foes.length, 6));
    const tank = holders.find((u) => u.holds === foes[1].id)!;
    expect(foeOf(tank, f.combat)).toBe(foes[1]);
    // Their monster dead, another on a healer: they go for it. The others fight the focus.
    foes[1].alive = false;
    const healer = f.combat.party.find((u) => u.role === 'heal')!;
    const loose = foes.find((u) => u !== foes[1] && u !== foes[0])!;
    loose.target = healer.id;
    expect(foeOf(tank, f.combat)).toBe(loose);
    expect(foeOf(healer, f.combat)).toBe(foes[0]);
  });

  it('the raid’s frames: every seat once, in groups of five, the hero’s first, each group its share of the healers', () => {
    const g = raidGame(39, 1);
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    const r = g.run!;
    const groups = raidGroups(r);
    expect(groups).toHaveLength(8);
    expect(groups[0]).toBe(r.mates);
    for (const list of groups) expect(list.length).toBeLessThanOrEqual(5);
    const all = groups.flat();
    expect(all).toHaveLength(40);
    expect(new Set(all).size).toBe(40);
    for (const list of groups.slice(1)) expect(list.some((m) => m.role === 'heal')).toBe(true);
  });
});

describe('the raid’s loot', () => {
  /** A raid run under way with the given rule, the roll policy manual (the hero's calls are commands). */
  function lootGame(rule: 'dkp' | 'master') {
    const g = raidGame(39);
    g.player.guild.lootRule = rule;
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    return g;
  }

  it('DKP: a boss down gives everyone there their points; the most bids win and pay half', () => {
    const g = lootGame('dkp');
    const r = g.run!;
    untilSummary(g, 4 * MIN);
    for (let t = 0; t < 20 * MIN && !r.raid!.killed.length; t += 1000) simulate(g, 1000);
    expect(r.raid!.killed.length).toBeGreaterThanOrEqual(1);
    const k = r.raid!.killed.length;
    expect(g.player.dkp).toBe(k * CONFIG.raid.dkp.perBoss);
    expect(r.raid!.dkp).toBe(g.player.dkp);
    // A member's points: earned, less what they paid for what they won.
    expect(g.members.every((m) => m.dkp >= 0)).toBe(true);
    expect(dkpCost(50)).toBe(25);
    expect(dkpCost(12)).toBe(10);
    expect(dkpCost(4)).toBe(4);
    // The hero with more points bids and takes it, paying half; a rogue with fewer is outbid.
    const first = g.members.find((m) => m.cls === 'Voleur')!;
    for (const m of g.members) m.dkp = m === first ? 30 : 0;
    g.player.dkp = 80;
    g.rolls = [];
    raidItem(g, { ...HELM });
    const roll = g.rolls[0];
    expect(roll.raid).toMatchObject({ rule: 'dkp', toDkp: 30, can: true, take: null });
    const rogue = g.member(roll.raid!.to!)!;
    expect(rogue.cls).toBe('Voleur');
    g.dispatch({ type: 'raidLoot', rollId: roll.id, take: true });
    expect(roll.winner).toBe(ME);
    expect(g.player.dkp).toBe(40);
    expect(rogue.dkp).toBe(30);
    // Under the rogue's points the hero is outbid: the item and the price are the rogue's, and they wear it.
    g.player.dkp = 10;
    raidItem(g, { ...HELM });
    const again = g.rolls[g.rolls.length - 1];
    g.dispatch({ type: 'raidLoot', rollId: again.id, take: true });
    expect(again.winner).toBe(rogue.name);
    expect(rogue.dkp).toBe(15);
    expect(rogue.gear!.head).toBe(HELM.id);
    expect(g.player.dkp).toBe(10);
    // An item the hero can't wear goes at once to the eligible member with the most points, no frame.
    const n = g.rolls.length;
    raidItem(g, { ...ROBE });
    expect(g.rolls).toHaveLength(n);
  });

  it('DKP, manual: the timer leaves it; the fair policy bids on an upgrade', () => {
    const g = lootGame('dkp');
    g.rolls = [];
    raidItem(g, { ...HELM });
    const roll = g.rolls[0];
    simulate(g, CONFIG.loot.rollMs + 200);
    expect(roll.raid!.take).toBe(false);
    expect(roll.winner).not.toBe(ME);
    g.dispatch({ type: 'setRollPolicy', policy: 'fair' });
    g.player.dkp = 999;
    raidItem(g, { ...HELM });
    const fair = g.rolls[g.rolls.length - 1];
    simulate(g, CONFIG.loot.autoRollMs + 200);
    expect(fair.raid!.take).toBe(true);
    expect(fair.winner).toBe(ME);
  });

  it('master looter: keeping what a member needed costs their loyalty and the raid’s patience; giving raises it', () => {
    const g = lootGame('master');
    const r = g.run!;
    g.rolls = [];
    raidItem(g, { ...HELM });
    const keep = g.rolls[0];
    expect(keep.raid!.rule).toBe('master');
    const who = g.member(keep.raid!.to!)!;
    expect(who.cls).toBe('Voleur');
    const loyal = who.loyalty;
    const patience = r.patience;
    g.dispatch({ type: 'raidLoot', rollId: keep.id, take: true });
    expect(keep.winner).toBe(ME);
    expect(who.loyalty).toBe(loyal + CONFIG.loot.loyalty.tookNeeded);
    expect(r.patience).toBe(patience + CONFIG.raid.master.keepPatience);
    raidItem(g, { ...HELM });
    const give = g.rolls[g.rolls.length - 1];
    const to = g.member(give.raid!.to!)!;
    const l2 = to.loyalty;
    g.dispatch({ type: 'raidLoot', rollId: give.id, take: false });
    expect(give.winner).toBe(to.name);
    expect(to.loyalty).toBe(l2 + CONFIG.raid.master.giveLoyalty);
    // The timer gives it away.
    raidItem(g, { ...HELM });
    const timed = g.rolls[g.rolls.length - 1];
    simulate(g, CONFIG.loot.rollMs + 200);
    expect(timed.raid!.take).toBe(false);
    expect(timed.winner).toBe(timed.raid!.to);
  });

  it('nobody gets a second one: the master looter’s and DKP’s next pick is another seat, and two copies at once go to two', () => {
    for (const rule of ['master', 'dkp'] as const) {
      const g = lootGame(rule);
      g.rolls = [];
      for (const m of g.members) m.dkp = 50;
      raidItem(g, { ...HELM });
      const give = g.rolls[0];
      const to = give.raid!.to!;
      g.dispatch({ type: 'raidLoot', rollId: give.id, take: false });
      expect(give.winner).toBe(to);
      expect(g.member(to)!.got).toEqual([HELM.id]);
      raidItem(g, { ...HELM });
      const next = g.rolls[g.rolls.length - 1];
      expect(next.raid!.to).toBeTruthy();
      expect(next.raid!.to).not.toBe(to);
    }
    const g = lootGame('master');
    g.rolls = [];
    raidItem(g, { ...HELM });
    raidItem(g, { ...HELM });
    expect(g.rolls[0].raid!.to).not.toBe(g.rolls[1].raid!.to);
  });

  const rogueScore = (it: Item): number => worth(it, 'Voleur', 'dps', 60);
  /** The world's epics a rogue wants in that slot, weakest first (what a member won is looked up by id). */
  const rogueItems = (slot: string): Item[] =>
    Object.values(CONTENT.items)
      .filter((it) => it.slot === slot && it.quality === 'purple' && wants(it, CONTENT, 'Voleur', 'dps', 60))
      .sort((x, y) => rogueScore(x) - rogueScore(y));
  /** The rogue gets this item, or a frame names them for it. */
  function aimedAt(g: Game, rogue: GuildMember, it: Item): boolean {
    g.rolls = [];
    rogue.dkp = 105;
    const had = rogue.got?.length ?? 0;
    raidItem(g, { ...it });
    return g.rolls[0]?.raid?.to === rogue.name || (rogue.got?.length ?? 0) > had;
  }

  /** The lowest weapon a rogue can wield: a set of that and nothing else leaves every slot open. */
  const WEAKLING = Object.entries(CONTENT.items)
    .filter(([, it]) => it.slot === 'weapon' && it.use.includes('Voleur') && it.quality !== 'gray')
    .sort((a, b) => a[1].level - b[1].level)[0][0];

  /** The game with one rogue holding all the points, gear low enough for anything to be an upgrade. */
  function richRogue() {
    const g = lootGame('dkp');
    g.rolls = [];
    const rogue = g.members.find((m) => m.cls === 'Voleur')!;
    for (const m of g.members) m.dkp = m === rogue ? 105 : 0;
    rogue.gear = { weapon: WEAKLING };
    return { g, rogue };
  }

  it('a bid is the points the member has now: three frames at once don’t spend the same 105 three times', () => {
    const { g, rogue } = richRogue();
    const items = ['head', 'hands', 'feet'].map((slot, i): Item => ({ ...HELM, id: `item:95${10 + i}`, slot: slot as Item['slot'] }));
    for (const it of items) raidItem(g, it);
    const [a, b, c] = g.rolls;
    expect([a, b, c].map((x) => x.raid!.toDkp)).toEqual([105, 105, 105]);
    g.takeEvents();
    // The first goes to the rogue, who pays half: the other two frames see what is left, at once.
    g.dispatch({ type: 'raidLoot', rollId: a.id, take: false });
    expect(a.winner).toBe(rogue.name);
    expect(rogue.dkp).toBe(52);
    expect([b, c].map((x) => x.raid!.toDkp)).toEqual([52, 52]);
    g.dispatch({ type: 'raidLoot', rollId: b.id, take: false });
    expect(rogue.dkp).toBe(26);
    expect(c.raid!.toDkp).toBe(26);
    // The chat says each real bid and price, and the ledger adds up.
    g.dispatch({ type: 'raidLoot', rollId: c.id, take: false });
    expect(rogue.dkp).toBe(13);
    const lines = chat(g).filter((l) => /remporte/.test(l));
    expect(lines.map((l) => /\((\d+) DKP, il en paie (\d+)\)/.exec(l)!.slice(1).map(Number))).toEqual([[105, 53], [52, 26], [26, 13]]);
  });

  it('a boss down while a frame waits raises the bid it shows', () => {
    const { g, rogue } = richRogue();
    raidItem(g, { ...HELM });
    const roll = g.rolls[0];
    expect(roll.raid!.toDkp).toBe(105);
    raidBossDown(g, { t: 'boss', ref: 0, name: 'Lucifron' } as RouteNode);
    expect(rogue.dkp).toBe(105 + CONFIG.raid.dkp.perBoss);
    expect(roll.raid!.toDkp).toBe(rogue.dkp);
  });

  it('no points, no bid for the hero; a member at 0 still comes before a stranger and pays nothing (issue #79)', () => {
    const g = lootGame('dkp');
    g.rolls = [];
    for (const m of g.members) m.dkp = 0;
    g.player.dkp = 0;
    raidItem(g, { ...HELM });
    const roll = g.rolls[0];
    expect(roll.raid!.toMember).toBe(true);
    expect(roll.raid!.toDkp).toBe(0);
    const to = roll.raid!.to!;
    expect(g.member(to)).toBeTruthy();
    g.dispatch({ type: 'raidLoot', rollId: roll.id, take: true });
    expect(roll.raid!.take).toBe(false);
    expect(roll.winner).toBe(to);
    expect(g.members.every((m) => m.dkp === 0)).toBe(true);
  });

  it('nobody bids on what they don’t need: not a weaker piece than the one they wear in that slot (a member’s gear is known piece by piece)', () => {
    const necks = rogueItems('neck');
    const [weak, strong] = [necks[0], necks[necks.length - 1]];
    expect(rogueScore(strong)).toBeGreaterThan(rogueScore(weak));
    const { g, rogue } = richRogue();
    rogue.gear = { neck: strong.id! };
    expect(aimedAt(g, rogue, weak)).toBe(false);
    rogue.gear = { neck: weak.id! };
    expect(aimedAt(g, rogue, strong)).toBe(true);
    // An empty slot takes anything that suits.
    rogue.gear = { weapon: WEAKLING };
    expect(aimedAt(g, rogue, weak)).toBe(true);
    // Their head already past it (the best epic of the world for the spec): no bid on a weaker one.
    const heads = rogueItems('head');
    rogue.gear = { head: heads[heads.length - 1].id! };
    expect(aimedAt(g, rogue, heads[0])).toBe(false);
  });

  it('a member’s bid ignores what they won with the hero: only the gear they wear counts', () => {
    const necks = rogueItems('neck');
    const [weak, strong] = [necks[0], necks[necks.length - 1]];
    const { g, rogue } = richRogue();
    // They wear nothing in the slot: what they won (rogue.got) plays no part in their bid.
    rogue.got = [strong.id!];
    expect(aimedAt(g, rogue, weak)).toBe(true);
  });

  it('a pair’s second slot is free: a second ring is an upgrade, a third weaker than both isn’t', () => {
    const rings = rogueItems('ring');
    const [weak, mid, strong] = [rings[0], rings[Math.floor(rings.length / 2)], rings[rings.length - 1]];
    expect(rogueScore(mid)).toBeGreaterThan(rogueScore(weak));
    const { g, rogue } = richRogue();
    rogue.gear = { ring: strong.id! };
    expect(aimedAt(g, rogue, weak)).toBe(true);
    rogue.gear = { ring: strong.id!, ring2: mid.id! };
    expect(aimedAt(g, rogue, weak)).toBe(false);
  });

  it('the loot rule is the guild’s, saved, and doesn’t change during a raid', () => {
    const g = raidGame(39);
    g.dispatch({ type: 'setLootRule', rule: 'master' });
    expect(g.player.guild.lootRule).toBe('master');
    g.dispatch({ type: 'startRaid', raidId: RAID, weekId: 'w1' });
    g.dispatch({ type: 'setLootRule', rule: 'dkp' });
    expect(g.player.guild.lootRule).toBe('master');
  });
});

describe('the week', () => {
  it('headless, the week is the game time’s; the pilot raids once a week', () => {
    expect(gameWeek(0, WEEK)).toBe('0');
    expect(gameWeek(WEEK - 1, WEEK)).toBe('0');
    expect(gameWeek(WEEK, WEEK)).toBe('1');
    expect(gameWeek(CONFIG.raid.weekMs * 2.5)).toBe('2');
    const g = raidGame(39, 4, Math.round(raidRec() * 1.4));
    // Up to the second week's raid: the first week played whole (its raid, then the zone to its end), the second's raid
    // started, not played (it was half of the test's time and asserted nothing).
    const starts = () => g.journal.filter((j) => j.cmd.type === 'startRaid');
    for (let t = 0; t < 2 * WEEK && starts().length < 2; t += MIN) simulate(g, MIN, { raid: { id: RAID, weekMs: WEEK }, rolls: 'fair' });
    expect(starts().map((j) => (j.cmd as { weekId: string }).weekId)).toEqual(['0', '1']);
  }, 40_000);
});

describe('determinism with the raid', () => {
  it('a session with startRaid (its week in the journal) and the hero’s loot calls replays exactly', () => {
    // A saved guild of 39 (its presence rolled on load, each at their pace's share: about 23 online at pace 1, enough to
    // open; then sessions, own runs and climbs as the raid weeks go), the master looter.
    const members = Array.from({ length: 39 }, (_, i) => {
      const { name, cls, role, level, loyalty, gs, xp, traits, dkp, pace } = member(`M${String(i).padStart(2, '0')}`, i < 6 ? 'tank' : i < 16 ? 'heal' : 'dps');
      return { name, cls, role, level, loyalty, gs, xp, traits, dkp, pace };
    });
    const bossKills = openDoors(new Game({ seed: 9, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } })).player.bossKills;
    const save = { ...defaultSave(CONTENT), level: 60, bossKills, guild: { name: 'Les Testeurs', founded: true, tier: 3, places: 1, members, lootRule: 'master' as const, renown: 0, contacts: [], applicants: [], applicantsIn: 0 } };
    const live = new Game({ seed: 9, content: CONTENT, save });
    for (let t = 0; t < 70 * MIN; t += 1000) {
      simulate(live, 1000, { raid: { id: RAID, weekMs: WEEK } });
      // The hero's calls, as a player would make them: keep every other item.
      for (const roll of live.rolls) if (roll.raid && roll.raid.take === null && roll.t > 1500) live.dispatch({ type: 'raidLoot', rollId: roll.id, take: roll.id % 2 === 0 });
    }
    expect(live.journal.some((j) => j.cmd.type === 'startRaid')).toBe(true);
    expect(live.journal.some((j) => j.cmd.type === 'raidLoot')).toBe(true);
    const again = replay({ seed: 9, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(fingerprint(live)).toMatch(/"raids":/);
    expect(live.player.raidLocks[RAID]?.weekId).toBe('0');
    // (A 70-minute raid session played twice: with the creatures' spells at Classic's damage (`spellK` 1, 2026-11-07) the guild gets further and the session takes ≈ 6 s, not 4.5.
    // In the full suite it took 16 s with a worker a core, 26 s with one a thread: the limit is for a hang, issue #141.)
  }, 60_000);
});

describe('the raid bosses cast for real', () => {
  const bossOf = (name: string) => Object.values(CONTENT.creatures).find((c) => c.name === name && c.rank === 'elite' && c.level[0] >= 60)!;
  /** One real boss against the five of party5, who cannot fall (their life is huge) and the boss cannot either: its casts are all there is to see. */
  function fightBoss(name: string, seed: number, ms: number) {
    const p = party5();
    for (const u of p.all) u.hp = u.stats.hpMax = u.base.hpMax = 1e9;
    const b = creatureUnit(CONTENT, bossOf(name), 63, { id: 'boss' });
    b.hp = b.stats.hpMax = b.base.hpMax = 1e12;
    const f = fightIn(CONTENT, p.all, [b], seed);
    playTo(f, ms);
    return { f, p };
  }
  const WHIRLWIND = 13736;
  const MORTAL_STRIKE = 16856;
  const SHOUT = 19134;
  const INFERNO_TICK = 19698;

  it('Bloodlord Mandokir casts Whirlwind, Mortal Strike and his Shout', () => {
    const { f } = fightBoss('Bloodlord Mandokir', 1, 120_000);
    for (const id of [WHIRLWIND, MORTAL_STRIKE, SHOUT]) expect(castTimes(f, 'boss', id).length, `spell ${id}`).toBeGreaterThanOrEqual(1);
  });

  it('his Shout fears those in melee and not the ranged', () => {
    const touched = new Set<string>();
    for (const seed of [1, 2, 3, 4]) {
      const { f, p } = fightBoss('Bloodlord Mandokir', seed, 120_000);
      const reached = [...landed(f, SHOUT), ...avoided(f, SHOUT)];
      expect(reached.length).toBeGreaterThan(0);
      for (const id of reached) touched.add(id);
      expect(reached).not.toContain(p.mage.id);
      expect(reached).not.toContain(p.priest.id);
    }
    expect(touched).toContain('Tank');
  });

  it('someone of the party moves out of his Whirlwind, over a few seeds', () => {
    let moved = 0;
    let hit = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { f } = fightBoss('Bloodlord Mandokir', seed, 120_000);
      const ww = new Set([WHIRLWIND, 15589]);
      moved += f.log.filter((r) => r.kind === 'avoid' && r.by === 'boss' && ww.has(r.spell as number)).length;
      hit += f.log.filter((r) => ['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance'].includes(r.kind) && r.by === 'boss' && ww.has(r.spell as number)).length;
    }
    expect(hit).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);
  });

  it('Patchwerk’s first cast is not his Berserk', () => {
    for (const seed of [1, 2, 3]) {
      const { f } = fightBoss('Patchwerk', seed, 60_000);
      const first = f.log.find((r) => r.kind === 'cast' && r.by === 'boss');
      expect(first, `seed ${seed}`).toBeTruthy();
      expect(first!.spell).not.toBe(26662);
    }
  });

  it('Baron Geddon’s Inferno (20 yards) hurts the melee and never reaches the ranged, who stand at their spells’ range', () => {
    const hit = new Map<string, number>();
    const moved = new Map<string, number>();
    const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    let ids = { tank: '', pet: '', mage: '', priest: '' };
    for (let seed = 1; seed <= 6; seed++) {
      const { f, p } = fightBoss('Baron Geddon', seed, 120_000);
      expect(castTimes(f, 'boss', 19695).length).toBeGreaterThanOrEqual(1);
      ids = { tank: p.tank.id, pet: p.pet.id, mage: p.mage.id, priest: p.priest.id };
      for (const r of f.log) {
        if (r.spell !== INFERNO_TICK) continue;
        if (['hit', 'crit', 'periodic'].includes(r.kind)) bump(hit, r.to);
        else if (r.kind === 'avoid') bump(moved, r.to);
      }
    }
    const n = (m: Map<string, number>, id: string) => m.get(id) ?? 0;
    for (const melee of [ids.tank, ids.pet]) {
      expect(n(hit, melee)).toBeGreaterThan(0);
    }
    // (An area around its caster under 30 yd reaches the ranged not at all, so they have nothing to move out of.)
    for (const far of [ids.mage, ids.priest]) { expect(n(hit, far)).toBe(0); expect(n(moved, far)).toBe(0); }
    expect(n(moved, ids.tank)).toBe(0);
  });
});

describe('the optional bosses', () => {
  const AQ = 'raid:531';
  /** The raid on `bossId`'s node: the route before it cleared, the group at the node, its fight under way. */
  const atBoss = (bossId: string) => {
    const g = raidGame(39, 1);
    g.dispatch({ type: 'startRaid', raidId: AQ, weekId: 'w1' });
    const r = g.run!;
    const i = r.map.route.findIndex((n) => n.t === 'boss' && (n.def as { id: string }).id === bossId);
    for (let k = 0; k < i; k++) r.map.route[k].cleared = true;
    r.i = i;
    r.mode = 'wait';
    r.t = 1e9;
    for (let t = 0; t < MIN && (r.mode as string) !== 'fight'; t += CONFIG.tickMs) g.step();
    return { g, r, node: r.map.route[i] };
  };
  /** A wipe of the fight under way, then the time for the group to rest and try again (or move on). */
  const wipeIt = (g: Game, r: NonNullable<Game['run']>): void => {
    const f = r.fight!;
    (f.combat as { over: unknown }).over = 'wipe';
    g.step();
    for (let t = 0; t < 20 * MIN && ((r.mode as string) !== 'fight' || r.fight === f) && (r.mode as string) !== 'move' && !r.raid!.ended; t += CONFIG.tickMs) g.step();
  };

  it('wipes on an optional boss do not stop the week: after optionalTries the raid walks past it, still up', () => {
    const { g, r, node } = atBoss('npc:15299');
    expect(CONFIG.raid.optional).toContain('npc:15299');
    for (let k = 1; k < CONFIG.raid.optionalTries; k++) {
      wipeIt(g, r);
      expect(r.att).toBe(k);
      expect(node.cleared).toBeFalsy();
      expect(r.raid!.ended).toBeNull();
    }
    wipeIt(g, r);
    expect(r.raid!.ended).toBeNull();
    expect(r.att).toBe(0);
    expect(node.cleared).toBe(true);
    // The route moves on: the rest ends in a walk to the next node, not a new pull of the same boss.
    const at = r.i;
    for (let t = 0; t < 5 * MIN && r.i === at && !r.raid!.ended; t += CONFIG.tickMs) g.step();
    expect(r.i).toBeGreaterThan(at);
    // Viscidus is not down: the lock does not hold him.
    expect(r.raid!.down).not.toContain(node.ref);
    expect(g.player.raidLocks[AQ]?.down ?? []).not.toContain(node.ref);
  }, 30_000);

  it('a boss that is not optional still stops the raid after the tries', () => {
    const { g, r } = atBoss('npc:15509');
    expect(CONFIG.raid.optional).not.toContain('npc:15509');
    for (let k = 0; k < CONFIG.raid.tries; k++) wipeIt(g, r);
    expect(r.raid!.ended).toBe('tries');
  }, 30_000);
});

describe('the optional bosses list (#189, the owner)', () => {
  it('names bosses of AQ40, AQ20 and Zul\'Gurub only, each in its raid, and none of MC, BWL or Naxx', () => {
    const owner = new Map<string, string>();
    for (const r of CONTENT.raids) for (const b of r.bosses) owner.set(b.id, r.id);
    expect(CONFIG.raid.optional.length).toBe(11);
    for (const id of CONFIG.raid.optional) expect(['raid:531', 'raid:509', 'raid:309']).toContain(owner.get(id));
    expect(CONFIG.raid.optional.filter((id) => owner.get(id) === 'raid:531').length).toBe(5);
    expect(CONFIG.raid.optional.filter((id) => owner.get(id) === 'raid:509').length).toBe(3);
    expect(CONFIG.raid.optional.filter((id) => owner.get(id) === 'raid:309').length).toBe(3);
  });
});

describe('the raid card classes line', () => {
  it('lists the classes with the most numerous first', () => {
    const html = compLine(CONTENT, ['Guerrier', 'Mage', 'Guerrier', 'Guerrier']);
    expect(html.replace(/<[^>]+>/g, '')).toBe('Guerrier 3 · Mage 1');
  });
});
