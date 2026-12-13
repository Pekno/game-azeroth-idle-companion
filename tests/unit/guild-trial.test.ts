import { describe, expect, it } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { addContact, guildStep, joinGuild, kickCost, kickMember, rejectTrial, titularise } from '../../src/sim/guild.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { createRun, finishRun } from '../../src/sim/run.ts';
import type { ClassId, GuildMember, Mate, Role, Trait } from '../../src/sim/types.ts';

/*
 * The trial (2026-11-07): every recruit of a founded guild joins « à l'essai »; rejecting one is free and forgets them, titularising
 * gives loyalty, a dungeon's renown counts the titularised only, and excluding a titularised member costs renown on a heat ladder.
 */

const VETERAN = veteranSave(CONTENT);
const G = CONFIG.guild;

const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** A founded guild of `n` titularised members (M00…), the hero at level 18; `over` laid on each. */
function guildGame(n = 5, seed = 1, over: Partial<GuildMember> = {}): Game {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  Object.assign(g.player.guild, { founded: true, tier: 3, places: 4 });
  for (let i = 0; i < n; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i === 0 ? 'tank' : i === 1 ? 'heal' : 'dps', over));
  g.settings.invitePolicy = 'none';
  return g;
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A clean stranger (not of another guild) to recruit. */
function stranger(g: Game, role: Role = 'dps'): Mate {
  let m = newMember(g, g.rng.queue, role, true);
  while (m.rivalGuild) m = newMember(g, g.rng.queue, role, true);
  m.traits = [];
  return m;
}

describe('joining on trial', () => {
  it('a recruit of a founded guild joins on trial; a recruit of the guild-to-be does not', () => {
    const g = guildGame(0, 3);
    expect(joinGuild(g, stranger(g), false)).toBe(true);
    expect(g.members[0].trial).toBe(true);
    const f = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    expect(f.player.guild.founded).toBe(false);
    expect(joinGuild(f, stranger(f), false)).toBe(true);
    expect(f.members[0].trial).toBeUndefined();
  });

  it('the charter keeps the recruits as full members, none on trial', () => {
    const g = new Game({ content: CONTENT, seed: 5, save: VETERAN });
    for (let i = 0; i < G.charter.signatures; i++) g.player.guild.members.push(member(`Ami${i}`, 'dps', { traits: [] }));
    g.player.gold = 100_000;
    g.zone.shop = { t: 0 };
    expect(g.dispatch({ type: 'charter' })).toBe(true);
    expect(g.members).toHaveLength(G.charter.signatures);
    expect(g.members.every((m) => !m.trial)).toBe(true);
  });
});

describe('titularising and rejecting', () => {
  it('titularise removes the trial, adds the loyalty (clamped), and says it in the guild chat with the right gender', () => {
    const g = guildGame(2, 4, { trial: true });
    g.members[1].gender = 'f';
    g.members[1].loyalty = 95;
    const before = g.members[0].loyalty;
    chat(g);
    expect(titularise(g, 'M00')).toBe(true);
    expect(g.members[0].trial).toBeUndefined();
    expect(g.members[0].loyalty).toBe(before + G.trial.promoteLoyalty);
    expect(titularise(g, 'M01')).toBe(true);
    expect(g.members[1].loyalty).toBe(100);
    const lines = chat(g);
    expect(lines).toContain(`[Guilde] M00 est titularisé dans « ${g.player.guild.name} ».`);
    expect(lines).toContain(`[Guilde] M01 est titularisée dans « ${g.player.guild.name} ».`);
    // Nothing to do for a titularised member or a stranger.
    expect(titularise(g, 'M00')).toBe(false);
    expect(titularise(g, 'Nobody')).toBe(false);
    expect(g.dispatch({ type: 'titularise', name: 'M00' })).toBeFalsy();
  });

  it('rejecting a trial is free and forgets them: no renown, no contact, no applicant', () => {
    const g = guildGame(3, 6, { trial: true });
    g.player.guild.renown = 500;
    g.player.guild.kickHeat = 2;
    addContact(g, { ...stranger(g), name: 'M01' });
    g.player.guild.applicants.push({ name: 'M01', cls: 'Mage', role: 'dps', level: 18, traits: [], known: [] });
    chat(g);
    expect(rejectTrial(g, 'M01')).toBe(true);
    expect(g.member('M01')).toBeUndefined();
    expect(g.player.guild.contacts.some((c) => c.name === 'M01')).toBe(false);
    expect(g.player.guild.applicants.some((c) => c.name === 'M01')).toBe(false);
    expect(g.player.guild.renown).toBe(500);
    expect(g.player.guild.kickHeat).toBe(2);
    expect(chat(g)).toContain('Tu as mis fin à l’essai de M01.');
    // A titularised member is not a trial.
    delete g.members[0].trial;
    expect(rejectTrial(g, 'M00')).toBe(false);
    expect(g.member('M00')).toBeDefined();
  });

  it('kickMember on a trial delegates to rejectTrial (free, no heat)', () => {
    const g = guildGame(2, 6, { trial: true });
    g.player.guild.renown = 500;
    kickMember(g, 'M00');
    expect(g.member('M00')).toBeUndefined();
    expect(g.player.guild.renown).toBe(500);
    expect(g.player.guild.kickHeat).toBeUndefined();
  });
});

describe('the dungeon renown', () => {
  /** A dungeon run with the hero and the first `n` members of the roster. */
  const dungeon = (g: Game, n: number): void => {
    const mates: Mate[] = [meMate(g, 'dps'), ...g.members.slice(0, n).map((m) => guildMate(m, false))];
    const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
    while (mates.length < 5) mates.push(stranger(g, roles[mates.length - 1]));
    g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
    g.mode = 'dungeon';
  };

  it('counts the titularised only: three trials with the hero are one seat, three full members are four', () => {
    const t = guildGame(5, 1, { trial: true });
    dungeon(t, 3);
    finishRun(t);
    expect(t.player.guild.renown).toBe(0);
    const f = guildGame(5, 1);
    dungeon(f, 3);
    finishRun(f);
    expect(f.player.guild.renown).toBe(Math.round(4 * G.renown.dungeonPer));
    // A trial who is titularised counts from then on.
    const m = guildGame(5, 2, { trial: true });
    for (const x of m.members.slice(0, 3)) titularise(m, x.name);
    dungeon(m, 3);
    finishRun(m);
    expect(m.player.guild.renown).toBe(Math.round(4 * G.renown.dungeonPer));
  });
});

describe('the exclusions', () => {
  it('cost 5, 10, 20, 40 and no more, by the heat; the heat decays by 1 per 12 h of game time', () => {
    const g = guildGame(8, 9);
    g.player.guild.renown = 2000;
    expect(kickCost(g, g.members[0])).toEqual({ points: 5, free: null });
    const paid: number[] = [];
    for (let i = 0; i < 5; i++) {
      const was = g.player.guild.renown;
      kickMember(g, `M0${i}`);
      paid.push(was - g.player.guild.renown);
    }
    expect(paid).toEqual([5, 10, 20, 40, 40]);
    expect(g.player.guild.kickHeat).toBe(5);
    // One decay unit later the heat is 4 (still capped), three more and it costs 20 again.
    guildStep(g, 3 * G.kick.decayMs);
    expect(g.player.guild.kickHeat).toBeCloseTo(2, 3);
    expect(kickCost(g, g.members[0]).points).toBe(20);
    guildStep(g, 2 * G.kick.decayMs);
    expect(g.player.guild.kickHeat).toBeUndefined();
    expect(kickCost(g, g.members[0]).points).toBe(5);
    expect(g.player.guild.renown).toBe(2000 - 115);
    expect(chat(g).join('\n')).toContain('exclusion d’un membre');
  });

  it('are free when a behaviour tag has been seen on them, and do not heat up', () => {
    const g = guildGame(4, 9);
    g.player.guild.renown = 500;
    for (const tag of G.kick.freeTags) {
      expect(kickCost(g, { traits: [tag], known: [tag] })).toEqual({ points: 0, free: tag });
      // Not seen yet: it costs.
      expect(kickCost(g, { traits: [tag], known: [] }).points).toBe(5);
    }
    // Known absent: every trait counts as seen.
    expect(kickCost(g, { traits: ['ninja'] as Trait[] }).free).toBe('ninja');
    g.members[0].traits = ['ninja'];
    g.members[0].known = ['ninja'];
    kickMember(g, 'M00');
    expect(g.player.guild.renown).toBe(500);
    expect(g.player.guild.kickHeat).toBeUndefined();
  });

  it('are not free for a noob, even seen: the hero invests in them', () => {
    const g = guildGame(2, 9);
    g.members[0].traits = ['noob'];
    g.members[0].known = ['noob'];
    expect(kickCost(g, g.members[0])).toEqual({ points: 5, free: null });
  });

  it('a recruit of the guild-to-be is dropped for nothing', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    joinGuild(g, stranger(g), false);
    const name = g.members[0].name;
    g.player.guild.renown = 300;
    kickMember(g, name);
    expect(g.member(name)).toBeUndefined();
    expect(g.player.guild.renown).toBe(300);
    expect(g.player.guild.kickHeat).toBeUndefined();
  });
});
