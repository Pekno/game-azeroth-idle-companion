import { describe, expect, it, vi } from 'vitest';
import { CONTENT, dj, openDoors } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { castVotes, kickBlock, voteChance } from '../../src/sim/group-kick.ts';
import { simulate } from '../../src/sim/headless.ts';
import { spawnRoll } from '../../src/sim/loot.ts';
import { guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import type { ClassId, GuildMember, Item, Mate, Role } from '../../src/sim/types.ts';

/*
 * « Exclure du groupe » (the unit menu, issue #145) and the kick votes: the zone's group at once, the finder's vote by each
 * member's judgment (the same count when the group votes on the hero), the raid's seat filled from the guild.
 */

const V = CONFIG.loot.vote;
const CLASSES: Record<Role, ClassId> = { tank: 'Guerrier', heal: 'Prêtre', dps: 'Mage' };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role], race: 'humain', gender: 'm', role, level: 60, loyalty: 60,
  gs: raidRec(), xp: 0, traits: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12, mastery: 50, ...over,
});

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A plain stranger of mastery 50 with no tags (the judgment's neutral voter). */
const plain = (g: Game, role: Role, over: Partial<Mate> = {}): Mate => ({ ...newMember(g, g.rng.queue, role, true), traits: [], known: [], mastery: 50, ...over });

/** A Deadmines run: the hero (DPS) and four plain strangers, or the mates given. */
function inRun(seed = 1, others?: (g: Game) => Mate[]): { g: Game; r: Run; me: Mate } {
  const g = new Game({ content: CONTENT, seed });
  g.player.mastery = 50;
  const me = meMate(g, 'dps');
  const mates = [me, ...(others ? others(g) : (['tank', 'heal', 'dps', 'dps'] as const).map((role) => plain(g, role)))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.run.arrived = mates.length;
  g.run.mode = 'move';
  g.mode = 'dungeon';
  return { g, r: g.run, me };
}

/**
 * Plays the vote out: its time (CONFIG.loot.kickNinja.voteMs), then until the person is out. The authored routes put the first pack a few
 * seconds from the start, so the group is usually in a fight when the vote ends, and the person leaves once it is over (`whenCalm`).
 */
function voteOut(g: Game, m: Mate | undefined): void {
  simulate(g, CONFIG.loot.kickNinja.voteMs + 100);
  for (let t = 0; t < 120_000 && m && !m.gone; t += 250) simulate(g, 250);
}

describe('the judgment of a vote', () => {
  it('a reason or none, the voter’s tags, the sides, the patience, the mastery', () => {
    const { g, r, me } = inRun();
    const [, a, b] = r.mates;
    r.patience = 50;
    expect(voteChance(g, r, a, me, b, true)).toBeCloseTo(V.reason, 5);
    expect(voteChance(g, r, a, me, b, false)).toBeCloseTo(V.none, 5);
    expect(voteChance(g, r, { ...a, traits: ['toxic'] }, me, b, false)).toBeCloseTo(V.none + 0.25, 5);
    expect(voteChance(g, r, { ...a, traits: ['mentor'] }, me, b, false)).toBeCloseTo(V.none - 0.2, 5);
    // A member of the hero's guild follows the hero; one of the target's side defends them.
    expect(voteChance(g, r, { ...a, guild: true }, me, b, false)).toBeCloseTo(V.none + V.follow, 5);
    expect(voteChance(g, r, { ...a, guild: true }, me, { ...b, guild: true }, false)).toBeCloseTo(V.none + V.follow + V.defend, 5);
    expect(voteChance(g, r, { ...a, rivalGuild: 'Les Autres', traits: ['toxic'] }, me, { ...b, rivalGuild: 'Les Autres' }, false)).toBeCloseTo(V.none + 0.25 + V.defend, 5);
    // A group pleased with the hero follows them, and spares them when the vote is on them.
    r.patience = 100;
    expect(voteChance(g, r, a, me, b, false)).toBeCloseTo(V.none + 50 / V.patienceDiv, 5);
    expect(voteChance(g, r, a, b, me, false)).toBeCloseTo(V.none - 50 / V.patienceDiv, 5);
    r.patience = 50;
    // A skilled voter sees a weak target; the chance stays within its bounds.
    expect(voteChance(g, r, { ...a, mastery: 90 }, me, { ...b, mastery: 30 }, false)).toBeCloseTo(V.none + 60 / V.masteryDiv, 5);
    expect(voteChance(g, r, { ...a, traits: ['toxic'] }, me, b, true)).toBe(V.max);
    expect(voteChance(g, r, { ...a, traits: ['mentor', 'generous'] }, me, { ...b, guild: true }, false)).toBe(V.min);
  });

  it('three votes of four pass (the caller’s among them), two fail; fewer present must all agree', () => {
    const { g, r, me } = inRun();
    const target = r.mates[1];
    const draws = vi.spyOn(r.rng, 'chance');
    draws.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(castVotes(g, r, me, target, false)).toEqual({ yes: 3, of: 4, passed: true });
    draws.mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(false);
    expect(castVotes(g, r, me, target, false)).toEqual({ yes: 2, of: 4, passed: false });
    r.mates[4].gone = true;
    r.mates[3].gone = true;
    draws.mockReturnValueOnce(true);
    expect(castVotes(g, r, me, target, false)).toEqual({ yes: 2, of: 2, passed: true });
    draws.mockRestore();
  });
});

describe('the finder’s vote', () => {
  it('passed: the person leaves, a stranger comes from the queue, no reputation or patience spent', () => {
    const { g, r } = inRun();
    const target = r.mates[2];
    const rep = g.player.rep;
    vi.spyOn(r.rng, 'chance').mockReturnValue(true);
    chat(g);
    expect(g.dispatch({ type: 'kickFromGroup', name: target.name })).toBe(true);
    expect(r.kickVote).toBe(target.name);
    expect(kickBlock(g, r.mates[3].name)).toBe('Un vote est en cours.');
    voteOut(g, target);
    expect(target.gone).toBe(true);
    expect(r.kickVote).toBeNull();
    const lines = chat(g);
    expect(lines).toContain(`Tu as lancé un vote pour exclure ${target.name}.`);
    expect(lines.some((l) => l.startsWith(`${target.name} est exclu`) && l.endsWith('du groupe (4 voix sur 4).'))).toBe(true);
    simulate(g, CONFIG.loot.kickNinja.replaceMs + 100);
    expect(r.mates[2]).not.toBe(target);
    expect(r.mates[2].gone).toBeFalsy();
    // (The draws held true for the whole run play its incidents too: the patience is not this test's to read.)
    expect(g.player.rep).toBeCloseTo(rep, 1);
  });

  it('failed: the person stays, and no other vote on them for vote.againMs', () => {
    const { g, r } = inRun();
    const target = r.mates[1];
    vi.spyOn(r.rng, 'chance').mockReturnValue(false);
    chat(g);
    g.dispatch({ type: 'kickFromGroup', name: target.name });
    simulate(g, CONFIG.loot.kickNinja.voteMs + 100);
    expect(target.gone).toBeFalsy();
    expect(chat(g)).toContain(`Le vote pour exclure ${target.name} a échoué (1 voix sur 4).`);
    expect(kickBlock(g, target.name)).toMatch(/vient d’échouer/);
    expect(g.dispatch({ type: 'kickFromGroup', name: target.name })).toBe(false);
    expect(kickBlock(g, r.mates[2].name)).toBeNull();
    r.el += V.againMs;
    expect(kickBlock(g, target.name)).toBeNull();
  });

  it('a tag seen on them is the reason: said, and each member’s chance is vote.reason', () => {
    const { g, r, me } = inRun();
    const target = r.mates[3];
    target.known.push('afk');
    chat(g);
    g.dispatch({ type: 'kickFromGroup', name: target.name });
    expect(chat(g)).toContain(`Tu as lancé un vote pour exclure ${target.name}. Raison : ${CONTENT.traits.afk}.`);
    r.patience = 50;
    expect(voteChance(g, r, r.mates[1], me, target, true)).toBeCloseTo(V.reason, 5);
  });

  it('a guild member put out loses loyalty.kickedOut (−5), with a line in the guild’s chat', () => {
    expect(CONFIG.loot.loyalty.kickedOut).toBe(-5);
    let gm!: GuildMember;
    const { g, r } = inRun(3, (game) => {
      gm = member('Bouclidur', 'tank');
      game.player.guild.members.push(gm);
      return [guildMate(game.member('Bouclidur')!, false), plain(game, 'heal'), plain(game, 'dps'), plain(game, 'dps')];
    });
    vi.spyOn(r.rng, 'chance').mockReturnValue(true);
    chat(g);
    g.dispatch({ type: 'kickFromGroup', name: 'Bouclidur' });
    voteOut(g, r.mates.find((m) => m.name === 'Bouclidur'));
    expect(g.member('Bouclidur')!.loyalty).toBe(55);
    expect(chat(g)).toContain('[Guilde] Bouclidur : -5 de loyauté (exclu par toi).');
  });

  it('the ninja offer starts the same vote, its reason the ninja; the patience bonus when it passes', () => {
    const { g, r } = inRun();
    const target = r.mates[2];
    r.patience = 80;
    // (The first pack is cleared, so no fight is under way when the vote passes: a fight would move the patience this test reads.)
    r.map.route.find((n) => n.t === 'pack')!.cleared = true;
    r.kickOffer = { mate: target, item: { name: 'Objet test', quality: 'blue', kind: 'mace', slot: 'weapon', use: ['Druide'], level: 20, price: 1, stats: [] } };
    vi.spyOn(r.rng, 'chance').mockReturnValue(true);
    chat(g);
    g.dispatch({ type: 'voteKick' });
    expect(chat(g)).toContain(`Tu as lancé un vote pour exclure ${target.name}. Raison : ninja.`);
    simulate(g, CONFIG.loot.kickNinja.voteMs + 100);
    expect(target.gone).toBe(true);
    expect(r.patience).toBe(80 + CONFIG.loot.patience.kickNinjaBonus);
    expect(g.player.stats.ninjas).toBe(1);
  });
});

describe('the group’s vote on the hero', () => {
  const sword: Item = { name: 'Épée test', quality: 'green', kind: 'sword', slot: 'weapon', use: ['Guerrier'], level: 20, price: 100, stats: [] };

  it('counted member by member: passed, the hero is out with the count', () => {
    const { g, r } = inRun();
    r.patience = 35;
    vi.spyOn(r.rng, 'chance').mockReturnValue(true);
    chat(g);
    spawnRoll(g, sword);
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.voting).toBe(true);
    simulate(g, V.startMs + V.resolveMs + 100);
    expect(r.summary).toBe('kick');
    expect(chat(g).some((l) => /^Tu as été exclue? du groupe \(4 voix sur 4\)\.$/.test(l))).toBe(true);
  });

  it('failed: the last warning, with the count', () => {
    const { g, r } = inRun();
    r.patience = 35;
    spawnRoll(g, sword);
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    vi.spyOn(r.rng, 'chance').mockReturnValue(false);
    chat(g);
    simulate(g, V.startMs + V.resolveMs + 100);
    expect(r.mode).not.toBe('over');
    expect(chat(g)).toContain('Le vote a échoué (1 voix sur 4). Dernier avertissement.');
  });
});

describe('the zone’s group', () => {
  it('a partner leaves at once, with no recruitment offer; the companion stops walking along', () => {
    const g = openDoors(new Game({ content: CONTENT, seed: 4, save: { ...defaultSave(CONTENT), level: 20 } }));
    g.player.guild.members.push(member('Racinelle', 'heal', { level: 20 }));
    g.player.companion = 'Racinelle';
    const partner: Mate = { ...newMember(g, g.rng.zone, 'tank', false, true), temp: true, questsLeft: 3 };
    const comp: Mate = guildMate(g.member('Racinelle')!, true);
    g.group.push(partner, comp);
    g.zone.phase = 'wait';
    chat(g);
    expect(kickBlock(g, partner.name)).toBeNull();
    g.dispatch({ type: 'kickFromGroup', name: partner.name });
    expect(g.group).not.toContain(partner);
    expect(g.zone.offer).toBeNull();
    expect(chat(g)).toContain(`Tu as exclu ${partner.name} du groupe.`);
    g.dispatch({ type: 'kickFromGroup', name: 'Racinelle' });
    expect(g.group.map((m) => m.name)).not.toContain('Racinelle');
    expect(g.player.companion).toBeNull();
    expect(chat(g)).toContain('Racinelle ne t’accompagne plus.');
  });

  it('nobody leaves in the middle of a fight: they wait for its end', () => {
    const g = new Game({ content: CONTENT, seed: 6 });
    const partner: Mate = { ...newMember(g, g.rng.zone, 'tank', false, true), temp: true, questsLeft: 3 };
    g.group.push(partner);
    g.zone.phase = 'fight';
    g.dispatch({ type: 'kickFromGroup', name: partner.name });
    expect(g.group).toContain(partner);
    g.zone.phase = 'wait';
    g.step();
    for (let t = 0; t < 300; t += CONFIG.tickMs) g.step();
    expect(g.group).not.toContain(partner);
  });

  it('nobody to put out: the hero, a stranger not in the group', () => {
    const g = new Game({ content: CONTENT, seed: 5 });
    expect(kickBlock(g, g.group[0].name)).toBe('Personne à exclure.');
    expect(g.dispatch({ type: 'kickFromGroup', name: 'Inconnu' })).toBe(false);
  });
});

describe('the raid', () => {
  function raidGame(n: number, seed = 1): Game {
    const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
    const p = g.player;
    p.role = 'dps';
    g.refreshHero();
    Object.assign(p.guild, { founded: true, tier: 3 });
    for (let i = 0; i < n; i++) p.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps'));
    g.settings.invitePolicy = 'none';
    openDoors(g);
    expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
    g.run!.arrived = g.run!.mates.length;
    g.run!.mode = 'move';
    return g;
  }

  it('no vote: the seat goes to a member free for it, the best geared first, in the same place', () => {
    const g = raidGame(30);
    const r = g.run!;
    const rr = r.raid!;
    g.player.guild.members.push(member('Libre', 'dps', { gs: raidRec() + 50 }), member('Moins', 'dps'), member('Loin', 'dps', { online: false }));
    const out = rr.others.find((m) => !m.guild && m.role === 'dps')!;
    const k = rr.others.indexOf(out);
    chat(g);
    expect(kickBlock(g, out.name)).toBeNull();
    g.dispatch({ type: 'kickFromGroup', name: out.name });
    expect(out.gone).toBe(true);
    simulate(g, CONFIG.loot.kickNinja.replaceMs + 100);
    expect(rr.others[k].name).toBe('Libre');
    expect(rr.others[k].role).toBe('dps');
    expect(rr.members).toContain('Libre');
    const lines = chat(g);
    expect(lines.some((l) => l.startsWith(`${out.name} est retiré`) && l.endsWith('du raid.'))).toBe(true);
    expect(lines).toContain(`Libre (membre de ta guilde) prend la place de ${out.name}.`);
  });

  it('nobody free: a stranger; a member put out loses loyalty.kickedOut and leaves the members (no DKP)', () => {
    const g = raidGame(30, 2);
    const r = g.run!;
    const rr = r.raid!;
    const out = rr.others.find((m) => m.guild)!;
    const k = rr.others.indexOf(out);
    g.dispatch({ type: 'kickFromGroup', name: out.name });
    expect(rr.members).not.toContain(out.name);
    expect(g.member(out.name)!.loyalty).toBe(55);
    simulate(g, CONFIG.loot.kickNinja.replaceMs + 100);
    expect(rr.others[k].guild).toBeFalsy();
    expect(rr.others[k].gone).toBeFalsy();
    expect(rr.others[k].role).toBe(out.role);
    // The stranger comes in the leaver's class (the raid's composition, issue #21).
    expect(rr.others[k].cls).toBe(out.cls);
  });

  it('a seat of the hero’s own group of five is filled in that group', () => {
    const g = raidGame(30, 3);
    const r = g.run!;
    const out = r.mates.find((m) => !m.me)!;
    const k = r.mates.indexOf(out);
    g.dispatch({ type: 'kickFromGroup', name: out.name });
    simulate(g, CONFIG.loot.kickNinja.replaceMs + 100);
    expect(r.mates[k]).not.toBe(out);
    expect(r.mates[k].role).toBe(out.role);
  });
});
