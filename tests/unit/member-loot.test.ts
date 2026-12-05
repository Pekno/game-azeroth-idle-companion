import { describe, expect, it } from 'vitest';
import { CONTENT, dj, game, openDoors } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { buildParty } from '../../src/sim/combat-party.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { findChance, guildStep, joinGuild, memberGain, offlineMembers } from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { fitScore, wants } from '../../src/sim/items.ts';
import { rollsStep, spawnRoll } from '../../src/sim/loot.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { ensureGear, generateGear, gearScoreOf, itemOf, memberGear, memberStanding, personUnit, wornItems } from '../../src/sim/mate-gear.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { mateMastery } from '../../src/sim/mastery.ts';
import { createPlayer, defaultSave } from '../../src/sim/player.ts';
import { raidItem } from '../../src/sim/raid.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import type { ClassId, GuildMember, Item, Role } from '../../src/sim/types.ts';

/*
 * The members are saved, tracked people (CONFIG.guild.gear): they keep the items they wear, loot real ones on the road, in their
 * own dungeons and with the hero, stay on the item level curve of their level, and never wear an epic the raid did not give.
 */

const MIN = 60_000;
const H = 3_600_000;
const G = CONFIG.guild;
const VETERAN = veteranSave(CONTENT);

const member = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 18, loyalty: 80, gs: 0, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** A member with gear made for their level at the par stranger's share (what they are when they join), their score derived. */
const dressedMember = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => {
  const m = member(name, role, cls, over);
  m.gear = generateGear(CONTENT, m, over.gs ? over.gs / 100 : 1);
  m.gs = gearScoreOf(CONTENT, m, m.gear);
  return m;
};

/** The ratio of a member's average item level to their curve's target. */
const ratio = (m: GuildMember): number => {
  const st = memberStanding(CONTENT, m);
  return st.avg / st.target;
};

/** A game with a founded guild and no hero to play: the members' own life driven by guildStep alone. */
function guildOnly(members: GuildMember[], seed = 5): Game {
  const save = { ...defaultSave(CONTENT), companion: null, guild: { ...defaultSave(CONTENT).guild, founded: true, tier: 3, places: 4, members } };
  const g = new Game({ content: CONTENT, seed, save });
  g.settings.invitePolicy = 'none';
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
}

/** Plays the guild's life alone for `ms` of game time in steps of a second (guild.ts guildStep), calling `each` after every step. */
function live(g: Game, ms: number, each?: () => void): void {
  for (let t = 0; t < ms; t += 1000) {
    g.time += 1000;
    guildStep(g, 1000);
    g.takeEvents();
    g.takeChanges();
    each?.();
    // Their sessions are not the point here: everyone stays online.
    for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  }
}

describe('a member keeps what they wear', () => {
  it('the gear survives a save and a reload, ids and the stats their suffixes roll', () => {
    const suffixed = Object.entries(CONTENT.items).find(([, it]) => it.suffixPool && it.slot === 'chest' && it.use.includes('Guerrier') && it.level <= 20)![0];
    const m = dressedMember('Bouclidur', 'tank', 'Guerrier', { gs: 120 });
    m.gear!.chest = suffixed;
    const g = guildOnly([m]);
    const gm = g.member('Bouclidur')!;
    live(g, 3 * H);
    const before = wornItems(CONTENT, gm, gm.gear!);
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT), CONTENT);
    expect(s.guild.members[0].gear).toEqual(gm.gear);
    const back = createPlayer(CONTENT, s).guild.members[0];
    expect(back.gear).toEqual(gm.gear);
    expect(back.gs).toBe(gm.gs);
    // The suffix is rolled from the name and the id: the same item with the same name and stats after the trip.
    expect(wornItems(CONTENT, back, back.gear!)).toEqual(before);
    if (gm.gear!.chest === suffixed) {
      expect(before.chest!.suffixPool).toBeUndefined();
      expect(before.chest!.name).not.toBe(CONTENT.items[suffixed].name);
    }
    // And the first trip is the only one that makes gear: a second keeps it as it is.
    expect(toSave(createPlayer(CONTENT, s)).guild.members[0].gear).toEqual(gm.gear);
  });

  it('recruiting keeps the gear and the level they had: a unique person comes as they are', () => {
    const g = game(11, { ...VETERAN });
    g.player.guild.founded = true;
    const stranger = newMember(g, new Rng(3), 'dps', true);
    stranger.level = 12;
    const gear = { ...ensureGear(g, stranger) };
    expect(Object.keys(gear).length).toBeGreaterThan(3);
    expect(joinGuild(g, stranger, false)).toBe(true);
    const gm = g.member(stranger.name)!;
    expect(gm.level).toBe(12);
    expect(gm.gear).toEqual(gear);
    expect(gm.gs).toBe(gearScoreOf(CONTENT, gm, gear));
    // One who never fought gets his gear made at the join, from his name and level: the same as a fight would have made.
    const quiet = newMember(g, new Rng(4), 'tank', true);
    expect(quiet.gear).toBeUndefined();
    expect(joinGuild(g, quiet, false)).toBe(true);
    expect(g.member(quiet.name)!.level).toBe(g.player.level);
    expect(g.member(quiet.name)!.gear).toEqual(generateGear(CONTENT, { name: quiet.name, cls: quiet.cls, role: quiet.role, level: g.player.level, mastery: mateMastery(g, quiet), traits: quiet.traits }, 1));
  });

  it('a win on a Need is worn, and the score follows the gear and the level', () => {
    const helm = Object.entries(CONTENT.items)
      .filter(([, x]) => x.slot === 'hands' && x.quality !== 'gray' && wants(x, CONTENT, 'Guerrier', 'tank', 18) && x.level <= 18)
      .sort((a, b) => b[1].level - a[1].level)[0];
    const g = game(2, { ...VETERAN });
    g.player.guild.founded = true;
    const gm = member('Bouclidur', 'tank', 'Guerrier', { gear: { weapon: Object.entries(CONTENT.items).find(([, x]) => x.slot === 'weapon' && x.use.includes('Guerrier'))![0] } });
    g.player.guild.members.push(gm);
    g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'dps'), guildMate(gm, false)], false);
    g.mode = 'dungeon';
    const it: Item = { ...instantiate(CONTENT, helm[0])!, id: helm[0] };
    spawnRoll(g, it);
    const roll = g.rolls[0];
    roll.plan.find((p) => p.name === 'Bouclidur')!.u = 0;
    g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    for (let t = 0; t < 20_000 && !roll.done; t += CONFIG.tickMs) rollsStep(g, CONFIG.tickMs);
    expect(roll.winner).toBe('Bouclidur');
    expect(gm.gear!.hands).toBe(helm[0]);
    expect(g.run!.mates.find((m) => m.name === 'Bouclidur')!.gear!.hands).toBe(helm[0]);
    expect(gm.gs).toBe(gearScoreOf(CONTENT, gm, gm.gear!));
    // A level changes the score where the armor they can wear changes with it (a hunter's mail from 40).
    const hunter = dressedMember('Flèchevive', 'dps', 'Chasseur', { level: 39, gs: 150 });
    g.player.guild.members.push(hunter);
    memberGain(hunter, 1, CONTENT);
    expect(hunter.level).toBe(40);
    expect(hunter.gs).toBe(gearScoreOf(CONTENT, hunter, hunter.gear!));
  });

  it('a member’s unit in a fight wears exactly their saved items', () => {
    const m = dressedMember('Bouclidur', 'tank', 'Guerrier', { gs: 130 });
    const g = guildOnly([m]);
    const gm = g.member('Bouclidur')!;
    g.group = [meMate(g, 'dps'), guildMate(gm, false)];
    const party = buildParty(g, null);
    const unit = party.party.find((u) => u.id === 'm:Bouclidur')!;
    expect(unit.base.hpMax).toBe(personUnit(CONTENT, { name: gm.name, cls: gm.cls, race: gm.race, role: gm.role, level: gm.level, rotation: [] }, gm.gear!).base.hpMax);
    // A different set of items is a different unit.
    const other = { ...gm.gear };
    for (const slot of ['chest', 'legs', 'feet', 'hands'] as const) delete other[slot];
    expect(other).not.toEqual(gm.gear);
    gm.gear = other;
    g.group = [meMate(g, 'dps'), guildMate(gm, false)];
    const again = buildParty(g, null).party.find((u) => u.id === 'm:Bouclidur')!;
    expect(again.base.hpMax).not.toBe(unit.base.hpMax);
  });
});

describe('the curve of a member’s item level', () => {
  const group = (): GuildMember[] => [
    dressedMember('Lente', 'dps', 'Mage', { level: 10, pace: 0.6 }),
    dressedMember('Moyen', 'dps', 'Mage', { level: 10, pace: 1 }),
    dressedMember('Vive', 'dps', 'Mage', { level: 10, pace: 1.4 }),
    dressedMember('Bouclier', 'tank', 'Guerrier', { level: 10, pace: 1 }),
    dressedMember('Soigneur', 'heal', 'Prêtre', { level: 10, pace: 1 }),
    dressedMember('Lame', 'dps', 'Voleur', { level: 10, pace: 1 }),
  ];

  it('they stay near the curve of their level through a long run, and never far over it', () => {
    const g = guildOnly(group());
    const ratios: number[] = [];
    let n = 0;
    live(g, 120 * H, () => {
      // Every ten hours, after the first ten (the start is a stranger's gear at level 10).
      if (++n % 36_000 !== 0 || n < 72_000) return;
      for (const m of g.members) ratios.push(ratio(m));
    });
    expect(ratios.length).toBeGreaterThan(20);
    expect(Math.min(...ratios)).toBeGreaterThan(0.75);
    expect(Math.max(...ratios)).toBeLessThan(1.3);
    // They really climbed: the fast one is at the cap, the slow one past 50.
    const [slow, , fast] = g.members;
    expect(fast.level).toBe(CONFIG.levels.max);
    expect(slow.level).toBeGreaterThan(50);
    // And they hold real items: more than the dozen slots a doll fills, none of them an epic.
    for (const m of g.members) {
      expect(Object.keys(m.gear!).length).toBeGreaterThan(8);
      expect(Object.values(m.gear!).every((id) => CONTENT.items[id!].quality !== 'purple')).toBe(true);
    }
  });

  it('a member who levels fast catches up, and a night away is caught up too', () => {
    const g = guildOnly([dressedMember('Bond', 'dps', 'Voleur', { level: 30 }), dressedMember('Absent', 'dps', 'Mage', { level: 30 })], 6); // (seed 6 since the PvP gear joined the peers, #243; seed 9 since the 2026-12-02 re-import, whose 39 more items moved the draws: at 7 and 8 the absent one was already ahead of the curve; seed 7 before: the v120 world's quest gear moved the draws, and the authored dungeon routes' items (issue #231) again; at 5 and 6 the absent one was already ahead of the curve)
    const [a, b] = [g.member('Bond')!, g.member('Absent')!];
    live(g, 4 * H);
    expect(ratio(a)).toBeGreaterThan(0.8);
    // Fifteen levels at once: far behind the curve of the new level, and the rate rises with it (and is nothing once ahead).
    const lv = a.level;
    memberGain(a, 15, CONTENT);
    memberGain(b, 15, CONTENT);
    expect(a.level).toBe(Math.min(CONFIG.levels.max, lv + 15));
    const low = ratio(a);
    expect(low).toBeLessThan(0.8);
    expect(findChance(g, a)).toBeGreaterThan(G.gear.find.rate * a.pace * 0.9);
    expect(findChance(g, a)).toBeGreaterThan(findChance(g, { ...a, gear: generateGear(CONTENT, a, 1.6) }));
    live(g, 6 * H);
    expect(ratio(a)).toBeGreaterThan(low + 0.1);
    expect(ratio(a)).toBeGreaterThan(0.8);
    // The other one is away: the absence's hours (the 8 h cap) play the road finds quietly.
    const lowB = ratio(b);
    g.takeEvents();
    offlineMembers(g, 8);
    expect(ratio(b)).toBeGreaterThan(lowB);
    expect(g.takeEvents().filter((e) => e.type === 'chat')).toEqual([]);
  });

  it('a member ahead of the curve finds nothing: nobody climbs past it just by idling', () => {
    const m = dressedMember('Riche', 'dps', 'Mage', { level: 40, gs: 190 });
    const g = guildOnly([m]);
    const gm = g.member('Riche')!;
    expect(ratio(gm)).toBeGreaterThan(1);
    expect(findChance(g, gm)).toBe(0);
    const was = JSON.stringify(gm.gear);
    live(g, 1 * H, () => {
      gm.level = 40;
      gm.xp = 0;
    });
    expect(JSON.stringify(gm.gear)).toBe(was);
  });

  it('a higher pace finds more over a long run', () => {
    const finds = (pace: number): number => {
      const g = guildOnly(Array.from({ length: 6 }, (_, i) => dressedMember(`P${i}`, 'dps', 'Mage', { level: 30, pace, gs: 60 })), 9);
      let n = 0;
      const seen = new Map(g.members.map((m) => [m.name, JSON.stringify(m.gear)]));
      live(g, 12 * H, () => {
        for (const m of g.members) {
          const s = JSON.stringify(m.gear);
          if (s !== seen.get(m.name)) {
            n++;
            seen.set(m.name, s);
          }
        }
      });
      return n;
    };
    const slow = finds(0.6);
    const fast = finds(1.4);
    expect(fast).toBeGreaterThan(slow);
  });
});

describe('epics are the raid’s', () => {
  it('no purple reaches a member on the road or in their own dungeons', () => {
    const g = guildOnly(Array.from({ length: 12 }, (_, i) => dressedMember(`Z${i}`, 'dps', i % 2 ? 'Mage' : 'Voleur', { level: 55, pace: 1 + (i % 3) * 0.2 })), 21);
    live(g, 200 * H);
    const worn = g.members.flatMap((m) => Object.values(m.gear!).map((id) => CONTENT.items[id!]));
    expect(worn.length).toBeGreaterThan(100);
    expect(worn.filter((it) => it.quality === 'purple')).toEqual([]);
  }, 90_000);

  it('a raid win gives a member one', () => {
    const g = new Game({ seed: 1, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
    const p = g.player;
    p.role = 'dps';
    g.refreshHero();
    Object.assign(p.guild, { founded: true, tier: 3, lootRule: 'dkp' });
    const roles: Role[] = [...Array(4).fill('tank'), ...Array(10).fill('heal'), ...Array(25).fill('dps')];
    const classes: Record<Role, ClassId> = { tank: 'Guerrier', heal: 'Prêtre', dps: 'Voleur' };
    roles.forEach((role, i) => p.guild.members.push(dressedMember(`R${String(i).padStart(2, '0')}`, role, classes[role], { level: 60, gs: 150 })));
    g.settings.invitePolicy = 'none';
    openDoors(g);
    expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
    const heads = Object.entries(CONTENT.items)
      .filter(([, x]) => x.slot === 'head' && x.quality === 'purple' && wants(x, CONTENT, 'Voleur', 'dps', 60))
      .sort((a, b) => fitScore(b[1], CONTENT, 'Voleur', 'dps', 60) - fitScore(a[1], CONTENT, 'Voleur', 'dps', 60));
    expect(heads.length).toBeGreaterThan(0);
    const rogue = g.members.find((m) => m.cls === 'Voleur' && g.run!.raid!.members.includes(m.name))!;
    rogue.gear = { weapon: Object.entries(CONTENT.items).find(([, x]) => x.slot === 'weapon' && x.use.includes('Voleur'))![0] };
    for (const m of g.members) m.dkp = m === rogue ? 105 : 0;
    p.dkp = 0;
    g.rolls = [];
    raidItem(g, { ...instantiate(CONTENT, heads[0][0])!, id: heads[0][0] });
    // (A hero who could wear it is asked first: they leave it.)
    for (const roll of g.rolls.filter((x) => x.raid && !x.done)) g.dispatch({ type: 'raidLoot', rollId: roll.id, take: false });
    expect(rogue.gear!.head).toBe(heads[0][0]);
    expect(CONTENT.items[rogue.gear!.head!].quality).toBe('purple');
    expect(rogue.gs).toBe(gearScoreOf(CONTENT, rogue, rogue.gear!));
  });
});

describe('a session replays', () => {
  it('seed + save + journal give the same people with the same gear (the fingerprint holds it)', () => {
    const roles: Array<[Role, ClassId]> = [['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Mage'], ['dps', 'Voleur'], ['dps', 'Chasseur']];
    const members = Array.from({ length: 12 }, (_, i) => member(`Membre${i}`, roles[i % 5][0], roles[i % 5][1], { level: 15 + (i % 10), pace: 0.8 + 0.05 * i, gs: 90 }));
    const save = { ...VETERAN, companion: 'Membre0', guild: { ...VETERAN.guild, founded: true, tier: 1, places: 2, members: members.map(({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace }) => ({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace })) } };
    const first = new Game({ content: CONTENT, seed: 31, save });
    const gear0 = first.members.map((m) => JSON.stringify(m.gear));
    simulate(first, 40 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] }, rolls: 'fair' });
    // They played: items were found, and the fingerprint reads the gear.
    expect(first.members.some((m, i) => JSON.stringify(m.gear) !== gear0[i])).toBe(true);
    expect(fingerprint(first)).toContain(first.members[3].gear!.head ?? first.members[3].gear!.chest!);
    const again = replay({ seed: 31, content: CONTENT, save }, first.journal, first.tick);
    expect(fingerprint(again)).toBe(fingerprint(first));
    expect(again.members.map((m) => m.gear)).toEqual(first.members.map((m) => m.gear));
    // The item behind an id is the same person's every time.
    const [a] = first.members;
    expect(itemOf(CONTENT, a.name, a.gear!.chest!)).toEqual(itemOf(CONTENT, a.name, a.gear!.chest!));
    expect(memberGear(CONTENT, a)).toBe(a.gear);
  });
});
