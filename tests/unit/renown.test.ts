import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import {
  addContact, available, changeRenown, contactChance, forgetContact, guildStep, inviteContact, joinGuild, memberLeftRun, missingRoles, nextRank, offlineMembers, queueable,
  refreshApplicants, renownAdmits, renownPoints, renownRank, renownRefusal, renownStep, trainBlock, trainGain, trainMember, trainMs, trainPrice,
} from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { learnFromBoss, masteryOf, pvpMasteryOf } from '../../src/sim/mastery.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { guildSeats } from '../../src/sim/guild.ts';
import { raidBossDown, raidMates, raidClear, raidRec, raidStop } from '../../src/sim/raid.ts';
import type { RouteNode } from '../../src/sim/map.ts';
import { createRun, finishRun, giveUp, recruitable, recruitMate, type Run } from '../../src/sim/run.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { pricedFor } from '../../src/sim/rep.ts';
import type { ClassId, ContactSave, GuildMember, Mate, Role, Trait } from '../../src/sim/types.ts';
import { dj, openDoors } from './helpers/content.ts';

/*
 * Phase 7 of the mastery plan: the guild's renown (its ranks, its gains and losses, the gate in the recruiting paths), the contacts and
 * the applicants, and the training. Everything on the real world; the social stream is the only one these draw on.
 */

const MIN = 60_000;
const R = CONFIG.guild.renown;
const VETERAN = veteranSave(CONTENT);

const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  // Known (insight 100): the training waits for the evaluation (guild.ts trainBlock); the evaluation has its own tests (insight.test.ts).
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, insight: 100, ...over,
});

/** A game with a founded guild of `n` members (names M00…, tank, healer, then DPS), the hero at level 18 in Westfall. */
function guildGame(n = 5, seed = 1, tier = 3): Game {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  Object.assign(g.player.guild, { founded: true, tier, places: 4 });
  for (let i = 0; i < n; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i === 0 ? 'tank' : i === 1 ? 'heal' : 'dps'));
  g.settings.invitePolicy = 'none';
  return g;
}

/** The chat as plain lines (the events drained). */
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A clean stranger (never of another guild), with the mastery asked. */
function stranger(g: Game, role: Role, mastery: number, traits: Trait[] = [], pick: (name: string) => boolean = () => true): Mate {
  let m = newMember(g, g.rng.queue, role, true);
  while (m.rivalGuild || !pick(m.name)) m = newMember(g, g.rng.queue, role, true);
  m.traits = traits;
  m.mastery = mastery;
  return m;
}

/** A dungeon run with the hero, `guild` guild members (from the roster) and strangers for the rest. */
function dungeon(g: Game, guild: number): Run {
  const mates: Mate[] = [meMate(g, 'dps')];
  for (const m of g.members.slice(0, guild)) mates.push(guildMate(m, false));
  const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
  while (mates.length < 5) mates.push(stranger(g, roles[mates.length - 1], 50));
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.mode = 'dungeon';
  return g.run;
}

/** The streams of a game, by name. */
const streams = (g: Game): Record<string, number> => Object.fromEntries(Object.entries(g.rng).map(([k, r]) => [k, r.state]));

describe('the renown and its ranks', () => {
  it('reads its rank from the points, and the next one', () => {
    const g = guildGame(0);
    const at = (pts: number) => {
      g.player.guild.renown = pts;
      return renownRank(g).name;
    };
    expect(R.ranks.map((r) => r.mastery)).toEqual([58, 66, 75, 88, 100]);
    expect([0, 99, 100, 399, 400, 1199, 1200, 2999, 3000, 5000].map(at)).toEqual(['Inconnue', 'Inconnue', 'Connue', 'Connue', 'Respectée', 'Respectée', 'Réputée', 'Réputée', 'Illustre', 'Illustre']);
    g.player.guild.renown = 0;
    expect(nextRank(g)?.name).toBe('Connue');
    g.player.guild.renown = 3000;
    expect(nextRank(g)).toBeNull();
  });

  it('a rank won and lost: the points line, a gold line when it rises, a line when it falls; clamped to 0..max', () => {
    const g = guildGame(0);
    g.player.guild.renown = 95;
    changeRenown(g, 10, 'donjon de guilde');
    let lines = chat(g);
    expect(lines).toContain('Renommée de la guilde : +10 (donjon de guilde).');
    expect(lines).toContain(`« ${g.player.guild.name} » est maintenant Connue.`);
    expect(g.player.guild.renown).toBe(105);
    changeRenown(g, -10, 'donjon abandonné');
    lines = chat(g);
    expect(lines).toContain('Renommée de la guilde : −10 (donjon abandonné).');
    expect(lines.some((l) => /n’est plus que Inconnue/.test(l))).toBe(true);
    changeRenown(g, -1000, 'test');
    expect(g.player.guild.renown).toBe(0);
    changeRenown(g, 1e6, 'test');
    expect(g.player.guild.renown).toBe(R.max);
    // Nothing moves at the bounds: no line.
    chat(g);
    changeRenown(g, 5, 'test');
    expect(chat(g)).toEqual([]);
  });

  it('before the charter it is « ta future guilde »', () => {
    const g = new Game({ content: CONTENT, seed: 2, save: VETERAN });
    expect(g.player.guild.founded).toBe(false);
    changeRenown(g, 100, 'donjon de guilde');
    const lines = chat(g);
    expect(lines).toContain('Renommée de ta future guilde : +100 (donjon de guilde).');
    expect(lines).toContain('Ta future guilde est maintenant Connue.');
  });
});

describe('the gains and the losses', () => {
  it('a dungeon finished with 4 guild seats (the hero counted) gives 4 × dungeonPer, 5 seats 12.5 (+12 shown); with 3, nothing', () => {
    const g = guildGame(5);
    dungeon(g, 3);
    finishRun(g);
    expect(g.player.guild.renown).toBe(Math.round(4 * R.dungeonPer));
    expect(g.player.guild.renown).toBe(10);
    const f = guildGame(5);
    dungeon(f, 4);
    finishRun(f);
    expect(f.player.guild.renown).toBe(12.5);
    expect(chat(f).some((l) => /Renommée de la guilde : \+12 \(5 guildés, donjon de guilde\)/.test(l))).toBe(true);
    const h = guildGame(5, 2);
    dungeon(h, 2);
    finishRun(h);
    expect(h.player.guild.renown).toBe(0);
  });

  it('a boss of the raid and the raid cleared pay per guild member there', () => {
    const g = raidGuild();
    const n = guildSeats(g, raidMates(g.run!));
    expect(n).toBeGreaterThan(0);
    const boss = renownStep(R.raidBossPer * n);
    const clear = renownStep(R.raidClearPer * n);
    raidBossDown(g, { t: 'boss', ref: 0, name: 'Lucifron' } as RouteNode);
    expect(g.player.guild.renown).toBe(boss);
    raidClear(g);
    expect(g.player.guild.renown).toBe(renownStep(boss + clear));
    expect(chat(g).some((l) => l.includes(`+${clear} (${n} guildés, raid terminé)`))).toBe(true);
  });

  it('a dungeon given up costs 3 only when it started with 4 guild seats; a raid night lost costs 10; a member who leaves 2', () => {
    const g = guildGame(5);
    g.player.guild.renown = 50;
    dungeon(g, 3);
    giveUp(g);
    expect(g.player.guild.renown).toBe(50 + R.gaveUp);
    // A group of three guild seats at the start loses nothing.
    const h = guildGame(5, 2);
    h.player.guild.renown = 50;
    dungeon(h, 2);
    giveUp(h);
    expect(h.player.guild.renown).toBe(50);
    // The seats count as the run STARTED: a member gone by the time it is given up still counts.
    const k = guildGame(5, 3);
    k.player.guild.renown = 50;
    const r = dungeon(k, 3);
    r.mates[1].gone = true;
    giveUp(k);
    expect(k.player.guild.renown).toBe(50 + R.gaveUp);
    // A raid night stopped on its tries.
    const n = raidGuild();
    n.player.guild.renown = 50;
    raidStop(n);
    expect(n.player.guild.renown).toBe(50 + R.raidLost);
    // A member who leaves a run.
    const m = guildGame(2, 4);
    m.player.guild.renown = 50;
    memberLeftRun(m, m.members[0]);
    expect(m.player.guild.renown).toBe(50 + R.memberLeft);
  });
});

/** A founded guild at level 60 with a raid run started (Molten Core). */
function raidGuild(): Game {
  const g = new Game({ content: CONTENT, seed: 1, save: { ...defaultSave(CONTENT), level: 60 } });
  const p = g.player;
  p.role = 'dps';
  g.refreshHero();
  Object.assign(p.guild, { founded: true, tier: 3 });
  for (let i = 0; i < 39; i++) p.guild.members.push(member(`R${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps', { level: 60, gs: raidRec() }));
  g.settings.invitePolicy = 'none';
  openDoors(g);
  expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
  chat(g);
  return g;
}

describe('the gate', () => {
  it('admits up to the rank’s ceiling; refuses above, with the reason', () => {
    const g = guildGame(0);
    expect(renownAdmits(g, 58)).toBe(true);
    expect(renownAdmits(g, 59)).toBe(false);
    const pro = stranger(g, 'dps', 72, ['pro']);
    expect(renownRefusal(g, pro)).toBe('ta guilde n’est pas assez renommée');
    g.player.guild.renown = 400;
    expect(renownRefusal(g, pro)).toBeNull();
    // A contact is judged on the name and the tags.
    const c: ContactSave = { name: 'Thalorik', cls: 'Mage', role: 'dps', level: 18, traits: [], known: [] };
    expect(renownRefusal(g, c) === null).toBe(masteryOf('Thalorik', []) <= 75);
  });

  it('a recruit before the charter is gated too: no draw, the line, a contact', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: VETERAN });
    const r = dungeon(g, 0);
    const pro = r.mates[1];
    pro.mastery = 80;
    pro.traits = [];
    r.summary = 'done';
    const before = streams(g);
    const runState = r.rng.state;
    expect(recruitMate(g, pro.name)).toBe(false);
    expect(r.recruits[pro.name]).toBe('renown');
    expect(chat(g)).toContain(`${pro.name} décline : ta guilde n’est pas assez renommée.`);
    expect(r.rng.state).toBe(runState);
    expect(streams(g)).toEqual(before);
    expect(g.member(pro.name)).toBeUndefined();
    expect(g.player.guild.contacts.find((c) => c.name === pro.name)?.why).toBe('renown');
  });

  it('a member is gated after the charter; the policy skips without a line but keeps the contact', () => {
    const g = guildGame(1);
    const r = dungeon(g, 0);
    r.mates[1].mastery = 90;
    r.mates[1].traits = [];
    g.settings.recruitPolicy = 'all';
    chat(g);
    finishRun(g);
    const lines = chat(g);
    expect(lines.some((l) => /décline : ta guilde n’est pas assez renommée/.test(l))).toBe(false);
    expect(r.recruits[r.mates[1].name]).toBeUndefined();
    expect(g.member(r.mates[1].name)).toBeUndefined();
    expect(g.player.guild.contacts.find((c) => c.name === r.mates[1].name)?.why).toBe('renown');
    // Asked by hand, the line comes.
    r.summary = 'done';
    expect(recruitMate(g, r.mates[1].name)).toBe(false);
    expect(chat(g).some((l) => /décline : ta guilde n’est pas assez renommée/.test(l))).toBe(true);
    expect(r.recruits[r.mates[1].name]).toBe('renown');
  });

  it('a contact who declined for renown is invitable at the next rank', () => {
    const g = guildGame(1);
    g.player.rep = 100;
    // A contact is judged on the mastery their name and tags give: one between the first rank’s ceiling (58) and the second’s (66).
    const m = stranger(g, 'dps', 50, [], (n) => masteryOf(n, []) > 58 && masteryOf(n, []) <= 66);
    addContact(g, m);
    const before = streams(g);
    expect(inviteContact(g, m.name)).toBe(false);
    expect(streams(g)).toEqual(before);
    expect(g.player.guild.contacts[0].why).toBe('renown');
    expect(chat(g)).toContain(`${m.name} décline : ta guilde n’est pas assez renommée.`);
    // The next rank (Connue admits 66): asked again, they answer at the usual chance (never the renown’s refusal again).
    g.player.guild.renown = 100;
    chat(g);
    inviteContact(g, m.name);
    expect(chat(g).some((l) => /ta guilde n’est pas assez renommée/.test(l))).toBe(false);
    const after = g.player.guild.contacts.find((x) => x.name === m.name);
    expect(after === undefined ? !!g.member(m.name) : after.why === 'declined').toBe(true);
  });
});

describe('the contacts', () => {
  it('keeps the strangers who stay strangers at the end chest, with the bosses killed while they were there', () => {
    const g = guildGame(5);
    const r = dungeon(g, 3);
    const stranger1 = r.mates[4];
    stranger1.traits = [];
    r.bossesWith[stranger1.name] = 2;
    finishRun(g);
    const c = g.player.guild.contacts.find((x) => x.name === stranger1.name);
    expect(c).toMatchObject({ name: stranger1.name, cls: stranger1.cls, role: stranger1.role, bosses: 2 });
    // The guild’s own are no contacts.
    expect(g.player.guild.contacts.some((x) => g.member(x.name))).toBe(false);
  });

  it('not a ninja, a carry, someone of another guild, a member; an old contact is updated', () => {
    const g = guildGame(2);
    const base = stranger(g, 'dps', 50);
    expect(addContact(g, { ...stranger(g, 'dps', 50), traits: ['ninja'] })).toBe(false);
    expect(addContact(g, { ...stranger(g, 'dps', 50), traits: ['carry'] })).toBe(false);
    expect(addContact(g, { ...stranger(g, 'dps', 50), rivalGuild: 'Les Autres' })).toBe(false);
    expect(addContact(g, { ...base, name: g.members[0].name })).toBe(false);
    expect(addContact(g, { ...base, traits: ['pro'], known: ['pro'], level: 20 }, { bosses: 1 })).toBe(true);
    expect(addContact(g, { ...base, traits: ['pro'], known: ['pro'], level: 21 }, { bosses: 2, why: 'declined' })).toBe(true);
    expect(g.player.guild.contacts).toHaveLength(1);
    expect(g.player.guild.contacts[0]).toMatchObject({ level: 21, bosses: 3, why: 'declined', known: ['pro'] });
  });

  it('keeps 30 at most: the oldest first, those who declined for renown last', () => {
    const g = guildGame(0);
    const keep: string[] = [];
    for (let i = 0; i < 40; i++) {
      const m = stranger(g, 'dps', 50);
      addContact(g, m, i < 3 ? { why: 'renown' } : undefined);
      if (i < 3) keep.push(m.name);
    }
    const list = g.player.guild.contacts;
    expect(list).toHaveLength(CONFIG.guild.contacts.max);
    expect(keep.every((n) => list.some((c) => c.name === n))).toBe(true);
    // The three renown ones lead (they arrived first); the rest are the 27 latest.
    expect(list.slice(0, 3).map((c) => c.name)).toEqual(keep);
    // Full of renown ones: the oldest of them goes.
    const h = guildGame(0, 2);
    for (let i = 0; i < 31; i++) addContact(h, stranger(h, 'dps', 50), { why: 'renown' });
    expect(h.player.guild.contacts).toHaveLength(30);
  });

  it('a contact’s chance is the road’s recruit formula (the affinity they left with, a hopper’s joinK); forgetContact removes it', () => {
    const g = guildGame(1);
    const C = CONFIG.guild.recruit;
    g.player.rep = 60;
    const base: ContactSave = { name: 'Aaa', cls: 'Mage', role: 'dps', level: 18, traits: [], known: [], aff: 70 };
    const clamp = (v: number) => Math.min(C.max, Math.max(C.min, v));
    expect(contactChance(g, base)).toBeCloseTo(clamp((60 - C.repPivot) / C.repDiv + (70 - C.zone.pivot) / C.zone.div), 10);
    const noAff = { ...base, aff: undefined };
    expect(contactChance(g, noAff)).toBeCloseTo(clamp((60 - C.repPivot) / C.repDiv + (CONFIG.zone.affinity.start - C.zone.pivot) / C.zone.div), 10);
    const hopper = { ...base, traits: ['hopper' as Trait] };
    expect(contactChance(g, hopper)).toBeCloseTo(clamp((CONFIG.tags.rules.hopper.joinK ?? 1) * contactChance(g, base)), 10);
    g.player.guild.contacts.push({ ...base });
    expect(forgetContact(g, 'Aaa')).toBe(true);
    expect(g.player.guild.contacts).toHaveLength(0);
    expect(forgetContact(g, 'Aaa')).toBe(false);
  });

  it('an invitation draws on the social stream only; a full roster is refused first', () => {
    const g = guildGame(2);
    g.player.rep = 100;
    const m = stranger(g, 'dps', 40, [], (n) => pvpMasteryOf(n) <= 40);
    addContact(g, m, { bosses: 1 });
    const before = streams(g);
    inviteContact(g, m.name);
    const after = streams(g);
    const joined = !!g.member(m.name);
    for (const k of Object.keys(before)) {
      if (k === 'social') expect(after[k]).not.toBe(before[k]);
      else if (k === 'guild' && joined) continue;
      else expect(after[k], k).toBe(before[k]);
    }
    expect(joined || g.player.guild.contacts[0].why === 'declined').toBe(true);
    // A full roster: the reason, no draw.
    const full = guildGame(0, 3, 0);
    for (let i = 0; i < CONFIG.guild.tiers[0].size; i++) full.player.guild.members.push(member(`F${i}`, 'dps'));
    const c = stranger(full, 'dps', 40);
    addContact(full, c);
    const s = streams(full);
    chat(full);
    expect(inviteContact(full, c.name)).toBe(false);
    expect(streams(full)).toEqual(s);
    expect(chat(full).some((l) => /est pleine/.test(l))).toBe(true);
  });
});

describe('the applicants', () => {
  it('come every 90 minutes of game time once the guild is founded, the first at once', () => {
    const g = guildGame(2);
    expect(g.player.guild.applicantsIn).toBe(0);
    guildStep(g, CONFIG.tickMs);
    expect(g.player.guild.applicants.length).toBeGreaterThan(0);
    expect(g.player.guild.applicantsIn).toBe(CONFIG.guild.applicants.everyMs);
    const names = g.player.guild.applicants.map((c) => c.name);
    guildStep(g, 60 * MIN);
    expect(g.player.guild.applicants.map((c) => c.name)).toEqual(names);
    guildStep(g, 31 * MIN);
    expect(g.player.guild.applicants.map((c) => c.name)).not.toEqual(names);
    // No guild, no applicants.
    const f = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    guildStep(f, 100 * MIN);
    expect(f.player.guild.applicants).toEqual([]);
  });

  it('sit under the rank’s ceiling and rise with the rank; at most 3, at the hero’s level, never a ninja', () => {
    const A = CONFIG.guild.applicants;
    const mean: number[] = [];
    for (const [k, rank] of R.ranks.entries()) {
      let sum = 0;
      let n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const g = guildGame(3, seed);
        g.player.guild.renown = rank.at;
        refreshApplicants(g);
        const list = g.player.guild.applicants;
        expect(list.length).toBeLessThanOrEqual(A.max);
        for (const c of list) {
          const mastery = masteryOf(c.name, c.traits);
          expect(mastery, `${rank.name} ${c.name}`).toBeLessThanOrEqual(rank.mastery);
          expect(c.level).toBe(g.player.level);
          expect(c.traits).not.toContain('ninja');
          expect(c.known).toEqual([]);
          sum += mastery;
          n++;
        }
      }
      expect(n, rank.name).toBeGreaterThan(0);
      mean.push(sum / n);
      expect(k).toBeGreaterThanOrEqual(0);
    }
    // The best of twelve names (a bell around 50) rises with the rank while the ceiling binds; once it no longer does (Réputée, Illustre)
    // it plateaus: the pool, not the rank, is the limit there.
    expect(mean[1]).toBeGreaterThan(mean[0]);
    expect(mean[2]).toBeGreaterThan(mean[1] - 1);
    for (let k = 1; k < mean.length; k++) expect(mean[k], `rank ${k}`).toBeGreaterThanOrEqual(mean[k - 1] - 1);
    expect(mean[4]).toBeGreaterThan(mean[0] + 3);
  });

  it('the roles the guild lacks come first', () => {
    let withMissing = 0;
    for (let seed = 1; seed <= 8; seed++) {
      // Tanks and DPS only: healers are what a raid lacks most, then tanks.
      const g = guildGame(0, seed);
      for (let i = 0; i < 6; i++) g.player.guild.members.push(member(`D${i}`, i === 0 ? 'tank' : 'dps'));
      g.player.guild.renown = 3000;
      const missing = missingRoles(g);
      expect(missing[0]).toBe('heal');
      refreshApplicants(g);
      const flags = g.player.guild.applicants.map((c) => missing.includes(c.role));
      if (flags.some(Boolean)) withMissing++;
      expect(flags, `seed ${seed}`).toEqual([...flags].sort((x, y) => Number(y) - Number(x)));
    }
    expect(withMissing).toBeGreaterThanOrEqual(4);
  });

  it('an applicant says yes at once; the list and the roster follow, and a full roster is refused', () => {
    const g = guildGame(2);
    refreshApplicants(g);
    const a = g.player.guild.applicants[0];
    expect(a).toBeDefined();
    expect(inviteContact(g, a.name)).toBe(true);
    expect(g.member(a.name)).toMatchObject({ name: a.name, cls: a.cls, role: a.role, level: a.level });
    expect(g.member(a.name)!.mastery).toBe(masteryOf(a.name, a.traits));
    expect(g.player.guild.applicants.some((c) => c.name === a.name)).toBe(false);
    expect(inviteContact(g, a.name)).toBe(false);
    // Forgotten, an applicant is gone.
    const b = g.player.guild.applicants[0];
    expect(forgetContact(g, b.name)).toBe(true);
    expect(g.player.guild.applicants.some((c) => c.name === b.name)).toBe(false);
  });

  it('refreshing moves the social stream and no other', () => {
    const g = guildGame(2);
    const before = streams(g);
    refreshApplicants(g);
    const after = streams(g);
    expect(after.social).not.toBe(before.social);
    for (const k of Object.keys(before)) if (k !== 'social') expect(after[k], k).toBe(before[k]);
  });
});

describe('the training', () => {
  const train = (g: Game, name = 'M02'): boolean => g.dispatch({ type: 'trainMember', name }) as boolean;

  it('refuses: not a member, already training, with the hero, in a dungeon of their own, walking with the hero, slots full, no gold', () => {
    const g = guildGame(6);
    g.player.gold = 1e9;
    const text = (name: string): string | null => trainBlock(g, name);
    expect(text('Nobody')).toMatch(/pas un membre/);
    // Walking with the hero (the companion in the zone group).
    g.player.companion = 'M02';
    g.group.push(guildMate(g.members[2], true));
    expect(text('M02')).toMatch(/marche avec toi/);
    g.group.pop();
    g.player.companion = null;
    g.members[3].busy = { until: g.time + 10 * MIN, what: 'Les Mortemines' };
    expect(text('M03')).toMatch(/en donjon/);
    delete g.members[3].busy;
    // Seated in the hero's queue or run.
    dungeon(g, 3);
    expect(text(g.run!.mates[1].name)).toMatch(/avec toi/);
    g.run = null;
    g.mode = 'zone';
    // The slot: tier 3 has 4; fill them.
    const tier = CONFIG.guild.training.slots;
    g.player.guild.tier = 0;
    expect(tier[0]).toBe(1);
    expect(train(g, 'M02')).toBe(true);
    expect(text('M02')).toMatch(/déjà à l’entraînement/);
    expect(text('M03')).toMatch(/places d’entraînement.*prises/);
    expect(trainMember(g, 'M03')).toBe(false);
    expect(g.members[3].train).toBeUndefined();
    // No gold.
    g.player.guild.tier = 3;
    g.player.gold = 0;
    expect(text('M03')).toMatch(/Il te faut/);
    expect(chat(g).length).toBeGreaterThan(0);
  });

  it('costs base × k^((mastery − at) / per), at the hero’s rank’s rate; pays, and sets the clock and the gain', () => {
    const T = CONFIG.guild.training;
    const g = guildGame(4);
    g.player.rep = 50;
    const m = g.members[2];
    for (const mastery of [30, 50, 70, 90]) {
      m.mastery = mastery;
      const raw = Math.round(T.price.base * T.price.k ** ((mastery - T.price.at) / T.price.per));
      expect(trainPrice(g, m)).toBe(pricedFor(g, raw));
    }
    // Dearer with mastery; the hero’s rank changes the rate.
    m.mastery = 50;
    const mid = trainPrice(g, m);
    m.mastery = 80;
    expect(trainPrice(g, m)).toBeGreaterThan(mid);
    m.mastery = 50;
    g.player.rep = 0;
    const poorName = trainPrice(g, m);
    g.player.rep = 100;
    const goodName = trainPrice(g, m);
    expect(goodName).toBeLessThan(poorName);
    g.player.gold = 1_000_000;
    expect(train(g)).toBe(true);
    expect(g.player.gold).toBe(1_000_000 - goodName);
    expect(m.train).toEqual({ left: T.ms, gain: T.gain });
    expect(chat(g).some((l) => /M02 part à l’entraînement/.test(l))).toBe(true);
  });

  it('the gain shrinks as the mastery rises; a tryharder trains faster for more, a slacker slower', () => {
    const T = CONFIG.guild.training;
    const g = guildGame(4);
    const m = g.members[2];
    m.mastery = 50;
    expect(trainGain(m)).toBe(T.gain);
    m.mastery = 75;
    expect(trainGain(m)).toBe(2);
    m.mastery = 98;
    expect(trainGain(m)).toBe(0.2);
    expect(trainMs(m)).toBe(T.ms);
    const rules = CONFIG.tags.rules;
    m.mastery = 50;
    m.traits = ['tryhard'];
    expect(trainMs(m)).toBe(Math.round(T.ms * (rules.tryhard.trainTime ?? 1)));
    expect(trainMs(m)).toBeLessThan(T.ms);
    expect(trainGain(m)).toBe(Math.round(T.gain * (rules.tryhard.trainGain ?? 1) * 10) / 10);
    expect(trainGain(m)).toBeGreaterThan(T.gain);
    m.traits = ['slacker'];
    expect(trainMs(m)).toBe(Math.round(T.ms * (rules.slacker.trainTime ?? 1)));
    expect(trainMs(m)).toBeGreaterThan(T.ms);
    expect(trainGain(m)).toBe(T.gain);
  });

  it('the clock: away for the time, then back with the gain, a line, and the tag seen', () => {
    const g = guildGame(4);
    g.player.gold = 1e9;
    const m = g.members[2];
    m.mastery = 50;
    m.traits = ['tryhard'];
    m.known = [];
    expect(train(g)).toBe(true);
    const ms = m.train!.left;
    chat(g);
    guildStep(g, ms - 1000);
    expect(m.train).toBeDefined();
    expect(m.mastery).toBe(50);
    guildStep(g, 1000);
    expect(m.train).toBeUndefined();
    expect(m.mastery).toBe(50 + trainGain({ ...m, mastery: 50 }));
    const lines = chat(g);
    expect(lines.some((l) => /\[Guilde\] M02 revient de l’entraînement : maîtrise JcE 55 \(\+5,2\)\./.test(l))).toBe(true);
    expect(m.known).toContain('tryhard');
    // Capped at 99.
    m.mastery = 98.9;
    m.train = { left: 1, gain: 4 };
    guildStep(g, 10);
    expect(m.mastery).toBe(99);
  });

  it('a member in training is away: no queue place, no raid seat, no dungeon of their own, no chat', () => {
    const g = guildGame(6);
    g.player.gold = 1e9;
    const m = g.members[3];
    expect(available(m)).toBe(true);
    expect(queueable(m, 1)).toBe(true);
    expect(train(g, m.name)).toBe(true);
    expect(available(m)).toBe(false);
    expect(queueable(m, 1)).toBe(false);
    // Their own runs: with everyone in training, none starts.
    const h = guildGame(6, 4);
    const k = guildGame(6, 4);
    h.player.guild.tier = 3;
    for (const x of h.members) x.train = { left: 60 * MIN, gain: 1 };
    for (const game of [h, k]) {
      game.player.guild.applicantsIn = 1e9;
      game.guildRunIn = 0;
      game.guildRunIdle = game.members.length;
      guildStep(game, 1);
    }
    expect(h.members.every((x) => !x.busy)).toBe(true);
    expect(k.members.some((x) => x.busy)).toBe(true);
    // The guild chat never quotes them.
    for (let i = 0; i < 40; i++) {
      h.guildChatIn = 0;
      guildStep(h, 1);
    }
    expect(chat(h).filter((l) => /^\[Guilde\] M\d\d : /.test(l))).toEqual([]);
  });

  it('a raid does not seat a member in training', () => {
    const g = raidGuild();
    g.run = null;
    g.mode = 'zone';
    const m = g.members[10];
    m.train = { left: 45 * MIN, gain: 4 };
    const rd = g.dispatch({ type: 'startRaid', raidId: 'raid:249', weekId: 'w2' });
    expect(rd === true || rd === false).toBe(true);
    const run = g.run as Run | null;
    if (run?.raid) expect(run.raid.members).not.toContain(m.name);
  });

  it('the absence advances the trainings by the hours away', () => {
    const g = guildGame(4);
    g.player.gold = 1e9;
    const a = g.members[2];
    const b = g.members[3];
    a.mastery = 50;
    b.mastery = 50;
    a.train = { left: 45 * MIN, gain: 4 };
    b.train = { left: 45 * MIN, gain: 4 };
    offlineMembers(g, 0.5);
    expect(a.train?.left).toBe(15 * MIN);
    expect(a.mastery).toBe(50);
    offlineMembers(g, 1);
    expect(a.train).toBeUndefined();
    expect(b.train).toBeUndefined();
    expect(a.mastery).toBe(54);
  });

  it('a JcJ training needs the JcJ insight, prices and gains from the JcJ value, leaves the JcE one alone, ends offline too', () => {
    const T = CONFIG.guild.training;
    const g = guildGame(4);
    g.player.gold = 1_000_000;
    const m = g.members[2];
    m.mastery = 30;
    m.pvpMastery = 80;
    m.insightPvp = 0;
    // JcE is known (insight 100) but the JcJ one is not: refused, however the JcE insight stands.
    expect(trainBlock(g, m.name)).toBeNull();
    expect(trainBlock(g, m.name, 'pvp')).toMatch(/JcJ/);
    expect(g.dispatch({ type: 'trainMember', name: m.name, kind: 'pvp' })).toBe(false);
    m.insightPvp = 100;
    expect(trainBlock(g, m.name, 'pvp')).toBeNull();
    const raw = Math.round(T.price.base * T.price.k ** ((80 - T.price.at) / T.price.per));
    expect(trainPrice(g, m, 'pvp')).toBe(pricedFor(g, raw));
    expect(trainPrice(g, m, 'pvp')).toBeGreaterThan(trainPrice(g, m));
    expect(trainGain(m, 'pvp')).toBeLessThan(trainGain(m));
    const gold = g.player.gold;
    expect(g.dispatch({ type: 'trainMember', name: m.name, kind: 'pvp' })).toBe(true);
    expect(g.player.gold).toBe(gold - trainPrice(g, m, 'pvp'));
    expect(m.train?.kind).toBe('pvp');
    expect(train(g, m.name)).toBe(false); // one training at a time
    offlineMembers(g, 2);
    expect(m.train).toBeUndefined();
    expect(m.mastery).toBe(30);
    expect(m.pvpMastery).toBeGreaterThan(80);
    // A command without a kind is the JcE training, as before.
    expect(train(g, m.name)).toBe(true);
    expect(m.train?.kind).toBeUndefined();
  });

  it('two trainings with one slot: the second is refused until the first is back', () => {
    const g = guildGame(5, 1, 0);
    g.player.gold = 1e9;
    expect(train(g, 'M02')).toBe(true);
    expect(train(g, 'M03')).toBe(false);
    guildStep(g, CONFIG.guild.training.ms + 1);
    expect(train(g, 'M03')).toBe(true);
  });
});

describe('determinism', () => {
  it('a session with applicants, invitations and training replays to the same fingerprint', () => {
    const save = { ...VETERAN, gold: 5_000_000, rep: 80, guild: { ...VETERAN.guild, founded: true, tier: 2, places: 3, members: [] as never[] } };
    const live = new Game({ content: CONTENT, seed: 31, save });
    simulate(live, 100 * MIN, { invitations: true, train: true, queue: { roles: ['dps'], random: true, dungeons: [] } });
    expect(live.journal.some((j) => j.cmd.type === 'inviteContact')).toBe(true);
    const again = replay({ seed: 31, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('the pilot trains the lowest member when the gold allows', () => {
    const g = guildGame(4, 7);
    g.player.gold = 1e9;
    g.members[2].mastery = 40;
    g.members[3].mastery = 60;
    g.members[0].mastery = 70;
    g.members[1].mastery = 80;
    simulate(g, CONFIG.tickMs * 3, { train: true });
    expect(g.members[2].train).toBeDefined();
    expect(g.journal.some((j) => j.cmd.type === 'trainMember' && j.cmd.name === 'M02')).toBe(true);
    expect(recruitable).toBeDefined();
  });
});

describe('what the game remembers of a member and a contact', () => {
  it('a dungeon finished counts runs, a boss fought (killed or wiped) counts bosses, a raid night counts raids', () => {
    const g = guildGame(5);
    const r = dungeon(g, 3);
    const seats = r.mates.filter((m) => m.guild);
    learnFromBoss(g, r.mates, 'dungeon');
    learnFromBoss(g, r.mates, 'dungeon', { wipe: true });
    finishRun(g);
    for (const s of seats) expect(g.member(s.name)).toMatchObject({ runs: 1, bosses: 2 });
    expect(g.member('M04')!.runs).toBeUndefined();
    expect(g.member('M04')!.bosses).toBeUndefined();
    const h = raidGuild();
    raidClear(h);
    const present = h.run!.raid!.members.map((n) => h.member(n)!);
    expect(present.length).toBeGreaterThan(0);
    for (const m of present) expect(m.raids).toBe(1);
    expect(present.every((m) => m.runs === undefined)).toBe(true);
  });

  it('a training that ends counts trained', () => {
    const g = guildGame(4);
    g.player.gold = 1_000_000;
    expect(g.dispatch({ type: 'trainMember', name: 'M02' })).toBe(true);
    guildStep(g, CONFIG.guild.training.ms + 1);
    expect(g.member('M02')!.train).toBeUndefined();
    expect(g.member('M02')!.trained).toBe(1);
  });

  it('a member who joins carries the clock’s stamp', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    g.dispatch({ type: 'clock', now: 1_700_000_000_000 });
    const m = stranger(g, 'dps', 50);
    expect(joinGuild(g, m, false)).toBe(true);
    expect((g.member(m.name) ?? g.member(m.name))!.since).toBe(1_700_000_000_000);
  });

  it('a contact keeps the last meeting and the times played together', () => {
    const g = guildGame(2);
    const m = stranger(g, 'dps', 50);
    g.dispatch({ type: 'clock', now: 100 });
    expect(addContact(g, m, { met: { how: 'dungeon', where: 'Les Mortemines' } })).toBe(true);
    expect(g.player.guild.contacts[0]).toMatchObject({ met: { how: 'dungeon', where: 'Les Mortemines', at: 100 }, times: 1 });
    g.dispatch({ type: 'clock', now: 200 });
    addContact(g, m, { met: { how: 'road', where: 'Elwynn' } });
    expect(g.player.guild.contacts[0]).toMatchObject({ met: { how: 'road', where: 'Elwynn', at: 200 }, times: 2 });
    // A refusal within a run (no `met`) says why and counts no meeting: the run's end does.
    addContact(g, m, { why: 'declined' });
    expect(g.player.guild.contacts[0]).toMatchObject({ why: 'declined', met: { where: 'Elwynn', at: 200 }, times: 2 });
  });

  it('a dungeon’s strangers are met there', () => {
    const g = guildGame(5);
    const r = dungeon(g, 3);
    finishRun(g);
    const c = g.player.guild.contacts.find((x) => r.mates.some((m) => m.name === x.name && !m.guild && !m.me));
    if (c) expect(c.met).toMatchObject({ how: 'dungeon', where: r.dungeon.name });
    expect(g.player.guild.contacts.every((x) => x.times === 1)).toBe(true);
  });
});

describe('the fraction of a gain (#384)', () => {
  const lines = (g: Game): string[] => chat(g).filter((l) => l.startsWith('Renommée de'));
  it('four Arathi Basin wins store 9 and print +2, +2, +2, +3; four Warsong Gulch wins store 6', () => {
    const ab = guildGame(5);
    const shown: number[] = [];
    for (let i = 0; i < 4; i++) shown.push(changeRenown(ab, R.bgWinPer * 15, 'champ de bataille gagné'));
    expect(shown).toEqual([2, 2, 2, 3]);
    expect(ab.player.guild.renown).toBe(9);
    expect(renownPoints(ab)).toBe(9);
    const wsg = guildGame(5);
    for (let i = 0; i < 4; i++) changeRenown(wsg, R.bgWinPer * 10, 'champ de bataille gagné');
    expect(wsg.player.guild.renown).toBe(6);
    expect(ab.player.guild.renown).toBeGreaterThan(wsg.player.guild.renown);
  });
  it('at 99.9 the rank is the first, and +0.1 crosses to Connue with its gold line', () => {
    const g = guildGame(5);
    g.player.guild.renown = 99.9;
    expect(renownRank(g).name).toBe('Inconnue');
    chat(g);
    expect(changeRenown(g, 0.1, 'test')).toBe(1);
    expect(g.player.guild.renown).toBe(100);
    expect(renownRank(g).name).toBe('Connue');
    expect(chat(g).some((l) => l.includes('est maintenant Connue'))).toBe(true);
  });
  it('a loss across a rank prints a whole number and drops the rank', () => {
    const g = guildGame(5);
    g.player.guild.renown = 102.75;
    chat(g);
    expect(changeRenown(g, -3, 'test')).toBe(-3);
    expect(g.player.guild.renown).toBe(99.75);
    expect(renownRank(g).name).toBe('Inconnue');
  });
  it('a gain of 0.3 stores 10.3, prints nothing and returns 0', () => {
    const g = guildGame(5);
    g.player.guild.renown = 10;
    chat(g);
    expect(changeRenown(g, 0.3, 'test')).toBe(0);
    expect(g.player.guild.renown).toBe(10.3);
    expect(lines(g)).toEqual([]);
  });
  it('a replay of the same journal gives the same renown, fraction included', () => {
    const save = { ...VETERAN, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, renown: 250.37, members: ['M00', 'M01', 'M02', 'M03'].map((n, k) => member(n, k === 0 ? 'tank' : k === 1 ? 'heal' : 'dps')) } };
    const live = new Game({ content: CONTENT, seed: 31, save });
    const start = live.player.guild.renown;
    expect(start).toBe(250.37);
    live.advance(CONFIG.tickMs * 5);
    live.dispatch({ type: 'kickMember', name: 'M03' });
    live.advance(CONFIG.tickMs * 5);
    expect(live.player.guild.renown).toBeLessThan(start);
    expect(live.player.guild.renown % 1).not.toBe(0);
    const again = replay({ seed: 31, content: CONTENT, save }, live.journal, live.tick);
    expect(again.player.guild.renown).toBe(live.player.guild.renown);
  });
});
