import { describe, expect, it, vi } from 'vitest';
import { dj, trainedSave, openDoors } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { fell, hurt, noRetreat } from './helpers/fight.ts';
import { dollOf, veteranSave } from './helpers/gear.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { guildPlaces } from '../../src/sim/queue.ts';
import { charterPrice, MAX_PLACES, memberGain, memberLeftRoad, queueable, roadReady, nextTier, placePrice, policyRecruits, recruitBlock, rosterSize } from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { wants } from '../../src/sim/items.ts';
import { generateGear, gearScoreOf, memberGear, personUnit } from '../../src/sim/mate-gear.ts';
import { rollsStep, spawnRoll } from '../../src/sim/loot.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { buildParty } from '../../src/sim/combat-party.ts';
import { companionMate, guildMate, meMate, newMember } from '../../src/sim/members.ts';
import { createPlayer, defaultSave, gainXP } from '../../src/sim/player.ts';
import { pricedFor } from '../../src/sim/rep.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun, recruitable, type Run } from '../../src/sim/run.ts';
import { durOf, xpToLevel } from '../../src/sim/scale.ts';
import { fallenMs, ghostRunMs, heroGhost, zoneGroupInit, waitLeftMs, type ZoneFight } from '../../src/sim/zone.ts';
import { zoneRez } from '../../src/sim/zone/trip.ts';
import { masteryOf, pvpMasteryOf } from '../../src/sim/mastery.ts';
import { isGoodTrait, type ClassId, type GuildMember, type Item, type Mate, type RecruitPolicy, type Role, type Trait } from '../../src/sim/types.ts';


/*
 * Phase E (the guild as a money sink and a roster: the recruits of the guild-to-be, the charter, the tiers, the places, members who progress)
 * and Phase F (group play: the hero's role in the zone and in runs, the good traits, the top tier's difficulty).
 */

const MIN = 60_000;
const G = CONFIG.guild;
/** The default hero at level 18 in Westfall (a new hero can’t queue yet). */
const VETERAN = veteranSave(CONTENT);

/** A recruit or a member as the roster holds them. */
const member = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** Five recruits, enough for the charter. */
const FIVE = [member('Bouclidur', 'tank', 'Guerrier'), member('Lumifoi', 'heal', 'Prêtre'), member('Flèchevive', 'dps', 'Chasseur'), member('Ombrelame', 'dps', 'Voleur'), member('Pyrofou', 'dps', 'Mage')];

/** The Town window open (the registrar's purchases only happen there, like the innkeeper's). */
const atTown = (g: Game) => {
  g.zone.shop = { t: 0 };
};

/** A game inside a run of the Deadmines with `mates` (clean strangers by default). */
function inRun(seed = 1, setup?: (g: Game) => Mate[]): { g: Game; r: Run } {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  const mates = setup?.(g) ?? [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

function runUntil(g: Game, done: () => boolean, limit = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > limit) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

/** A new member the renown's ceiling admits by their JcJ Maîtrise too (the ceiling reads the better of the two). */
function lowJcJ(g: Game, rng: Rng, role: Role): Mate {
  let m = newMember(g, rng, role, true);
  while (pvpMasteryOf(m.name) > 40) m = newMember(g, rng, role, true);
  return m;
}

describe('recruits, before the charter', () => {
  it('a new hero has no guild: a recruit joins the guild-to-be, the first one walks along, and never queues', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    expect(g.player.guild.founded).toBe(false);
    const m = lowJcJ(g, g.rng.zone, 'heal');
    m.affinity = 70;
    g.zone.offer = m;
    g.player.rep = 100;
    g.dispatch({ type: 'recruitOffer' });
    // A member of the guild-to-be, on no trial, in no chat of the guild.
    expect(g.member(m.name)).toBeDefined();
    expect(g.member(m.name)?.trial).toBeUndefined();
    expect(g.player.guild.founded).toBe(false);
    expect(g.player.companion).toBe(m.name);
    const walking = g.group.find((x) => x.name === m.name)!;
    expect(walking).toMatchObject({ comp: true, guild: true });
    expect(JSON.stringify(g.takeEvents())).toContain('rejoint ta future guilde');
    // A recruit stays in the zone: the finder fills every slot.
    const v = new Game({ content: CONTENT, seed: 3, save: { ...VETERAN, guild: { ...toSave(g.player).guild }, companion: m.name } });
    expect(v.companion()?.name).toBe(m.name);
    expect(v.group.find((x) => x.name === m.name)).toMatchObject({ comp: true, guild: true });
    v.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    expect(v.queue!.slots.filter((s) => s.who && !s.who.me)).toHaveLength(0);
  });

  it('recruits never queue before the charter, whatever the places say; the founding makes them members who do', () => {
    const g = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    g.player.guild.members.push(...FIVE.map((m) => ({ ...m })));
    g.player.guild.places = 4;
    g.player.companion = 'Lumifoi';
    expect(g.player.guild.founded).toBe(false);
    expect(guildPlaces(g)).toBe(0);
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    expect(g.queue!.slots.filter((s) => s.who && !s.who.me)).toHaveLength(0);
    g.dispatch({ type: 'leaveQueue' });
    g.player.gold = 5000;
    atTown(g);
    expect(g.dispatch({ type: 'charter' })).toBe(true);
    expect(guildPlaces(g)).toBe(4);
    expect(g.members.every((m) => !m.trial)).toBe(true);
  });

  it('the guild-to-be holds ten recruits, the first tier’s size; the eleventh is refused with the reason', () => {
    const g = new Game({ content: CONTENT, seed: 4 });
    for (let i = 0; i < G.tiers[0].size; i++) g.player.guild.members.push(member(`Ami${i}`, 'dps', 'Mage'));
    expect(recruitBlock(g)).toMatch(/future guilde est complète \(10\/10\)/);
    expect(G.tiers[0].size).toBe(10);
    const m = newMember(g, g.rng.zone, 'dps', true);
    g.zone.offer = m;
    g.player.rep = 100;
    g.dispatch({ type: 'recruitOffer' });
    expect(g.member(m.name)).toBeUndefined();
    expect(g.members).toHaveLength(G.tiers[0].size);
    expect(JSON.stringify(g.takeEvents())).toContain('fonde-la au registre');
  });
});

describe('« Recrutement »: the recruit policy', () => {
  /**
   * A run of the Deadmines played to its summary under the policy `pol`, its strangers' traits set by `setup` (none by
   * default) and their names told apart (the fixture draws them without the queue's care); reputation 100 puts the
   * recruit chance at its cap (CONFIG.guild.recruit.max).
   */
  function endOfRun(pol: RecruitPolicy, seed: number, setup?: (g: Game, r: Run) => void): { g: Game; r: Run; chat: string } {
    const { g, r } = inRun(seed);
    g.player.rep = 100;
    g.dispatch({ type: 'setRecruitPolicy', policy: pol });
    r.mates.filter((m) => !m.me).forEach((m, i) => Object.assign(m, { name: FIVE[i].name, traits: [], known: [], rivalGuild: undefined }));
    setup?.(g, r);
    g.takeEvents();
    runUntil(g, () => r.summary === 'done', 40 * MIN);
    return { g, r, chat: JSON.stringify(g.takeEvents()) };
  }

  /** A road partner (`traits`, found out as they play) who stays for one quest, under `pol`; the game once they left. */
  function roadLeave(pol: RecruitPolicy, traits: Trait[], setup?: (g: Game) => void): { g: Game; mate: Mate; chat: string } {
    const g = new Game({ content: CONTENT, seed: 14, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
    g.settings.invitePolicy = 'none';
    g.player.rep = 100;
    g.dispatch({ type: 'setRecruitPolicy', policy: pol });
    setup?.(g);
    const mate: Mate = { ...lowJcJ(g, new Rng(5), 'dps'), rivalGuild: undefined, traits, known: [], temp: true, questsLeft: 1 };
    g.zone.invite = { mate, quest: 'Essai', t: 0, dur: 15_000 };
    g.dispatch({ type: 'acceptInvite' });
    g.takeEvents();
    runUntil(g, () => !g.group.includes(mate), 8 * MIN);
    return { g, mate, chat: JSON.stringify(g.takeEvents()) };
  }

  it('is « Je décide » by default; its command keeps a known policy, else falls back to it (the invitations’ too)', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    expect(g.settings.recruitPolicy).toBe('manual');
    g.takeChanges();
    g.dispatch({ type: 'setRecruitPolicy', policy: 'good' });
    expect(g.settings.recruitPolicy).toBe('good');
    expect(g.takeChanges().has('save')).toBe(true);
    g.dispatch({ type: 'setRecruitPolicy', policy: 'everyone' as RecruitPolicy });
    expect(g.settings.recruitPolicy).toBe('manual');
    g.dispatch({ type: 'setInvitePolicy', policy: 'support' });
    expect(g.settings.invitePolicy).toBe('support');
    g.dispatch({ type: 'setInvitePolicy', policy: 'everyone' as never });
    expect(g.settings.invitePolicy).toBe('manual');
  });

  it('whom it asks: `all` anyone, `good` a good trait found out and no bad one shown, `manual` nobody', () => {
    const asks = (pol: RecruitPolicy, known: Trait[]) => policyRecruits(pol, { known });
    for (const t of ['pro', 'generous', 'steady'] as const) expect(asks('good', [t]), t).toBe(true);
    expect(asks('good', [])).toBe(false);
    expect(asks('good', ['leeroy'])).toBe(false);
    expect(asks('good', ['pro', 'afk'])).toBe(false);
    // A carry is a good trait, but never recruited.
    expect(asks('good', ['carry'])).toBe(false);
    // The new tags: a good one asks, a bad one refuses, a mixed one (CONFIG.tags.rules[t].tone) counts for neither.
    expect(asks('good', ['mentor'])).toBe(true);
    expect(asks('good', ['mentor', 'tunnel'])).toBe(true);
    expect(asks('good', ['mentor', 'noob'])).toBe(false);
    expect(asks('good', ['tunnel'])).toBe(false);
    expect(asks('all', [])).toBe(true);
    expect(asks('all', ['ninja'])).toBe(true);
    for (const known of [[], ['pro']] as Trait[][]) expect(asks('manual', known)).toBe(false);
  });

  it('`all` at a dungeon’s end: every stranger is asked, those who say yes are recruits, and the summary knows it', () => {
    const { g, r, chat } = endOfRun('all', 1);
    const strangers = recruitable(r);
    expect(strangers).toHaveLength(4);
    for (const m of strangers) {
      expect(r.recruits[m.name], m.name).toBeDefined();
      expect(!!g.member(m.name), m.name).toBe(r.recruits[m.name] === 'joined');
    }
    const joined = strangers.filter((m) => r.recruits[m.name] === 'joined');
    expect(joined.length).toBeGreaterThanOrEqual(3);
    expect(g.members.map((f) => f.name)).toEqual(joined.map((m) => m.name));
    for (const m of joined) expect(chat).toContain(`${m.name} rejoint ta future guilde`);
    // No click was needed; the pilot's « Inviter » on someone asked already does nothing.
    expect(g.journal.some((j) => j.cmd.type === 'recruitMate')).toBe(false);
    expect(g.dispatch({ type: 'recruitMate', name: joined[0].name })).toBeNull();
    expect(g.members).toHaveLength(joined.length);
  });

  it('`all` stops at a full roster of recruits, quietly (the summary greys « Inviter » with the reason)', () => {
    const { g, r, chat } = endOfRun('all', 1, (g) => {
      for (let i = 0; i < G.tiers[0].size - 1; i++) g.player.guild.members.push(member(`Ami${i}`, 'dps', 'Mage'));
    });
    expect(g.members).toHaveLength(G.tiers[0].size);
    expect(recruitBlock(g)).not.toBeNull();
    const asked = recruitable(r).filter((m) => r.recruits[m.name]);
    expect(asked.filter((m) => r.recruits[m.name] === 'joined')).toHaveLength(1);
    expect(asked.length).toBeLessThan(4);
    expect(chat).not.toContain('future guilde est complète');
  });

  it('`good` at a dungeon’s end: a good trait found out joins; a bad one shown, or a good one never seen, doesn’t', () => {
    const { g, r } = endOfRun('good', 1, (_, r) => {
      // The tank is a pro (found out on the first fight), then a leeroy who pulled already, a generous one found out (by
      // hand here), a steady one who never had the chance to show it.
      r.mates[1].traits = ['pro'];
      Object.assign(r.mates[2], { traits: ['leeroy'], known: ['leeroy'] });
      Object.assign(r.mates[3], { traits: ['generous'], known: ['generous'] });
      r.mates[4].traits = ['steady'];
    });
    expect(r.mates[1].known).toContain('pro');
    expect(Object.keys(r.recruits).sort()).toEqual([r.mates[1].name, r.mates[3].name].sort());
    expect(r.recruits[r.mates[1].name]).toBe('joined');
    expect(r.recruits[r.mates[3].name]).toBe('joined');
    expect(g.member(r.mates[1].name)?.traits).toEqual(['pro']);
    expect(g.member(r.mates[3].name)?.traits).toEqual(['generous']);
    expect(g.member(r.mates[2].name)).toBeUndefined();
    expect(g.member(r.mates[4].name)).toBeUndefined();
  });

  it('`manual`: nobody joins without « Inviter », which still works', () => {
    const { g, r } = endOfRun('manual', 1);
    expect(r.recruits).toEqual({});
    expect(g.members).toHaveLength(0);
    const name = recruitable(r)[0].name;
    g.dispatch({ type: 'recruitMate', name });
    expect(r.recruits[name]).toBeDefined();
    expect(!!g.member(name)).toBe(r.recruits[name] === 'joined');
  });

  it('a raid recruits nobody by policy, even the strangers of the hero’s group', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...defaultSave(CONTENT), level: 60 } });
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    // Twenty-five DPS: the raid opens, and its tank and healer of the hero's group are strangers.
    for (let i = 0; i < 25; i++) g.player.guild.members.push(member(`M${i}`, 'dps', 'Mage', { level: 60, gs: 2000 }));
    g.settings.invitePolicy = 'none';
    g.dispatch({ type: 'setRecruitPolicy', policy: 'all' });
    openDoors(g);
    expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
    const r = g.run!;
    expect(recruitable(r).length).toBeGreaterThan(0);
    // Straight to the last boss's chest: the raid's end, cleared.
    r.i = r.map.route.length - 2;
    r.mode = 'move';
    runUntil(g, () => !!r.summary, 10 * MIN);
    expect(r.raid!.ended).toBe('clear');
    expect(r.recruits).toEqual({});
    expect(g.members).toHaveLength(25);
  });

  it('on the road, `good`: a partner whose good trait was found out joins as they leave; the others go, no popup', () => {
    const pro = roadLeave('good', ['pro']);
    expect(pro.mate.known).toContain('pro');
    expect(pro.g.zone.offer).toBeNull();
    expect(pro.g.member(pro.mate.name)).toBeDefined();
    expect(pro.chat).toContain(`${pro.mate.name} (${CONTENT.traits.pro}) rejoint ta future guilde`);
    const plain = roadLeave('good', []);
    expect(plain.g.zone.offer).toBeNull();
    expect(plain.g.member(plain.mate.name)).toBeUndefined();
    expect(plain.chat).not.toContain('décline');
  });

  it('on the road, `manual`: the offer waits for the player, who recruits with a click', () => {
    const { g, mate } = roadLeave('manual', ['pro']);
    expect(g.zone.offer?.name).toBe(mate.name);
    expect(g.member(mate.name)).toBeUndefined();
    g.dispatch({ type: 'recruitOffer' });
    expect(g.zone.offer).toBeNull();
    expect(g.member(mate.name)).toBeDefined();
  });

  it('on the road, `all`: the offer is answered at once; a full roster of recruits lets them go quietly', () => {
    const any = roadLeave('all', []);
    expect(any.g.zone.offer).toBeNull();
    expect(any.g.member(any.mate.name)).toBeDefined();
    const full = roadLeave('all', [], (g) => {
      for (let i = 0; i < G.tiers[0].size; i++) g.player.guild.members.push(member(`Ami${i}`, 'dps', 'Mage'));
    });
    expect(full.g.zone.offer).toBeNull();
    expect(full.g.member(full.mate.name)).toBeUndefined();
    expect(full.g.members).toHaveLength(G.tiers[0].size);
    expect(full.chat).not.toContain('future guilde est complète');
  });

  it('a session under `all` replays to the same recruits', () => {
    const save = { ...VETERAN, rep: 100 };
    const live = new Game({ content: CONTENT, seed: 23, save });
    live.dispatch({ type: 'setRecruitPolicy', policy: 'all' });
    simulate(live, 100 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] } });
    expect(live.player.runs).toBeGreaterThan(0);
    expect(live.members.length).toBeGreaterThan(0);
    expect(live.journal.some((j) => j.cmd.type === 'recruitMate')).toBe(false);
    const again = replay({ seed: 23, content: CONTENT, save }, live.journal, live.tick);
    expect(again.members.map((f) => f.name)).toEqual(live.members.map((f) => f.name));
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});

describe('the charter', () => {
  it('needs five signatures, 10 pa and the Town; it founds the guild and keeps the recruits as full members', () => {
    const g = new Game({ content: CONTENT, seed: 5 });
    g.player.guild.members.push(...FIVE.slice(0, 4).map((m) => ({ ...m })));
    g.player.gold = 5000;
    expect(G.charter.price).toBe(1000);
    expect(g.dispatch({ type: 'charter' })).toBe(false);
    atTown(g);
    // Four recruits: one signature short.
    expect(g.dispatch({ type: 'charter' })).toBe(false);
    expect(JSON.stringify(g.takeEvents())).toContain('4/5 recrues');
    g.player.guild.members.push({ ...FIVE[4] });
    g.player.companion = 'Lumifoi';
    g.group.push({ ...meMate(g, 'heal'), name: 'Lumifoi', me: undefined, comp: true, guild: true });
    expect(g.dispatch({ type: 'charter' })).toBe(true);
    expect(g.player.gold).toBe(5000 - charterPrice(g));
    expect(g.player.guild.founded).toBe(true);
    expect(g.members.map((m) => m.name)).toEqual(FIVE.map((m) => m.name));
    expect(g.members.some((m) => m.trial)).toBe(false);
    // The companion walking along is a member of the founded guild now, and comes to dungeons.
    expect(g.group.find((m) => m.name === 'Lumifoi')).toMatchObject({ guild: true });
    expect(g.takeEvents().some((e) => e.type === 'guildFounded')).toBe(true);
    // Bought once.
    expect(g.dispatch({ type: 'charter' })).toBe(false);
  });

  it('its price, like every registrar price, follows the reputation rank', () => {
    const g = new Game({ content: CONTENT, seed: 5 });
    expect(charterPrice(g)).toBe(1000);
    g.player.rep = 75;
    expect(charterPrice(g)).toBe(900);
    g.player.rep = 10;
    expect(charterPrice(g)).toBe(1400);
    expect(placePrice(g)).toBe(pricedFor(g, G.places[0]));
  });

  it('the registrar opens the Town window for its news, once a session: the charter once five recruits and the gold are there', () => {
    const g = new Game({ content: CONTENT, seed: 6 });
    g.player.guild.members.push(...FIVE.map((m) => ({ ...m })));
    g.player.gold = 50_000;
    const night = () => {
      g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
      Object.assign(g.zone, { outing: g.zone.track.length - 1, phase: 'wait', t: 0 });
      runUntil(g, () => g.zone.phase === 'inn');
      runUntil(g, () => g.zone.shopDone);
    };
    night();
    expect(g.zone.shop?.registrar).toBe(true);
    g.dispatch({ type: 'closeShop' });
    runUntil(g, () => g.zone.phase !== 'inn');
    night();
    expect(g.zone.shop).toBeNull();
  });
});

describe('the roster’s tiers and the places', () => {
  it('ten members at founding, then 20 / 30 / 40 at 1 po / 20 po / 200 po; a full roster refuses recruits', () => {
    const g = new Game({ content: CONTENT, seed: 7, save: VETERAN });
    g.player.guild.founded = true;
    for (let i = 0; i < 10; i++) g.player.guild.members.push(member(`Membre${i}`, 'dps', 'Mage'));
    expect(rosterSize(g)).toBe(10);
    expect(recruitBlock(g)).toMatch(/est pleine \(10\/10\)/);
    expect(G.tiers.map((t) => [t.size, t.price])).toEqual([[10, 0], [20, 10_000], [30, 200_000], [40, 2_000_000]]);
    g.player.gold = 3_000_000;
    expect(g.dispatch({ type: 'buyTier' })).toBe(false);
    atTown(g);
    for (const size of [20, 30, 40]) {
      expect(nextTier(g)?.size).toBe(size);
      expect(g.dispatch({ type: 'buyTier' })).toBe(true);
      expect(rosterSize(g)).toBe(size);
    }
    expect(g.player.gold).toBe(3_000_000 - 2_210_000);
    expect(nextTier(g)).toBeNull();
    expect(g.dispatch({ type: 'buyTier' })).toBe(false);
    expect(recruitBlock(g)).toBeNull();
  });

  it('places: 1 at founding (the companion), the 2nd, 3rd and 4th at 50 pa / 10 po / 100 po; the queue takes at most that many members', () => {
    const g = new Game({ content: CONTENT, seed: 8, save: VETERAN });
    expect(G.places).toEqual([5_000, 100_000, 1_000_000]);
    g.player.guild.founded = true;
    g.player.guild.members.push(member('Bouclidur', 'tank', 'Guerrier'), member('Lumifoi', 'heal', 'Prêtre'), member('Flèchevive', 'dps', 'Chasseur'), member('Ombrelame', 'dps', 'Voleur'));
    const fromGuild = () => {
      const q = new Game({ content: CONTENT, seed: 8, save: toSave(g.player) });
      for (const m of q.members) m.online = true;
      q.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
      return q.queue!.slots.filter((s) => s.who?.guild).length;
    };
    expect(g.player.guild.places).toBe(1);
    expect(fromGuild()).toBe(1);
    g.player.gold = 2_000_000;
    atTown(g);
    for (let k = 2; k <= MAX_PLACES; k++) {
      expect(g.dispatch({ type: 'buyPlace' })).toBe(true);
      expect(g.player.guild.places).toBe(k);
      expect(fromGuild()).toBe(k);
    }
    expect(g.player.gold).toBe(2_000_000 - 1_105_000);
    expect(g.dispatch({ type: 'buyPlace' })).toBe(false);
    // Four places: a whole guild group, nobody to wait for.
    const q = new Game({ content: CONTENT, seed: 8, save: toSave(g.player) });
    for (const m of q.members) m.online = true;
    q.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    expect(q.queue!.slots.every((s) => s.who)).toBe(true);
  });
});

describe('members progress on their own', () => {
  it('the hero’s level-up no longer lifts them; a shared run gives them XP, not a gear score; their levels go up to the cap (past the hero)', () => {
    const g = new Game({ content: CONTENT, seed: 9, save: VETERAN });
    g.player.guild.founded = true;
    const m = member('Bouclidur', 'tank', 'Guerrier', { level: 16 });
    g.player.guild.members.push(m);
    gainXP(g, xpToLevel(18) + 10);
    expect(g.player.level).toBe(19);
    expect(m.level).toBe(16);
    // (The gear score is derived from what they wear: it moves with the gear and the level, not with the runs.)
    memberGear(CONTENT, m);
    expect(m.gs).toBe(gearScoreOf(CONTENT, m, m.gear!));
    expect(m.xp).toBe(0);
    // Shares of a level (their own climb, the absence's).
    expect(memberGain(m, 0.5)).toBe(false);
    expect(memberGain(m, 0.5)).toBe(true);
    expect(m.level).toBe(17);
    // Past the hero, up to the game's cap only.
    for (let i = 0; i < 20; i++) memberGain(m, 1);
    expect(m.level).toBe(37);
    for (let i = 0; i < 40; i++) memberGain(m, 1);
    expect(m.level).toBe(CONFIG.levels.max);
    expect(m.xp).toBe(0);
  });

  it('a member who wins an item on a Need wears the real item: their gear and score follow', () => {
    // A warrior in a bare breastplate, hands to fill: the best gauntlets of the world a warrior can wear at 18.
    const helm = Object.entries(CONTENT.items)
      .filter(([, x]) => x.slot === 'hands' && x.quality !== 'gray' && wants(x, CONTENT, 'Guerrier', 'tank', 18) && x.level <= 18)
      .sort((a, b) => b[1].level - a[1].level)[0];
    expect(helm).toBeDefined();
    const { g, r } = inRun(2, (g) => {
      g.player.guild.founded = true;
      const gm = member('Bouclidur', 'tank', 'Guerrier', { gs: 100, gear: { chest: Object.entries(CONTENT.items).find(([, x]) => x.slot === 'chest' && x.use.includes('Guerrier') && x.level <= 10)![0] } });
      g.player.guild.members.push(gm);
      return [meMate(g, 'dps'), { ...meMate(g, 'tank'), me: undefined, name: gm.name, cls: gm.cls, guild: true }];
    });
    const gm = g.member('Bouclidur')!;
    const gs0 = gearScoreOf(CONTENT, gm, memberGear(CONTENT, gm));
    const it: Item = { ...instantiate(CONTENT, helm[0])!, id: helm[0] };
    spawnRoll(g, it);
    const roll = g.rolls[0];
    roll.plan.find((p) => p.name === 'Bouclidur')!.u = 0;
    g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    for (let t = 0; t < 20_000 && !roll.done; t += CONFIG.tickMs) rollsStep(g, CONFIG.tickMs);
    expect(roll.winner).toBe('Bouclidur');
    expect(gm.gear!.hands).toBe(helm[0]);
    // (Their score is derived: refreshed by the win, with the new piece in it.)
    expect(gm.gs).toBe(gearScoreOf(CONTENT, gm, gm.gear!));
    expect(gm.gs).toBeGreaterThan(gs0);
    expect(r.won).toHaveLength(0);
  });

  it('a member’s unit in a run wears exactly their saved items, and better gear makes a stronger unit', () => {
    const who = { name: 'Bouclidur', cls: 'Guerrier' as const, role: 'tank' as const, level: 18 };
    // The same warrior in the gear of a poor stranger (k 0.4) and a rich one (k 2): one name, two sets of real items.
    const poorGear = generateGear(CONTENT, who, 0.4);
    const richGear = generateGear(CONTENT, who, 2);
    const unit = (gear: typeof poorGear) => {
      const { g, r } = inRun(3, (g) => {
        g.player.guild.founded = true;
        const gm = member('Bouclidur', 'tank', 'Guerrier', { gear: { ...gear } });
        g.player.guild.members.push(gm);
        return [meMate(g, 'dps'), guildMate(gm, false)];
      });
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      const mate = r.mates.find((m) => m.name === 'Bouclidur')!;
      // The mate carries the member's items (by value); the fight's unit was built from them.
      expect(mate.gear).toEqual(gear);
      expect(g.member('Bouclidur')!.gear).toEqual(gear);
      return r.fight!.combat.units.get('m:Bouclidur')!;
    };
    const poor = unit(poorGear);
    const rich = unit(richGear);
    expect(poorGear).not.toEqual(richGear);
    expect(rich.stats.hpMax).toBeGreaterThan(poor.stats.hpMax);
    expect(rich.stats.armor).toBeGreaterThan(poor.stats.armor);
    // Exactly their items: the unit is the person's unit of the same items (mate-gear.ts personUnit).
    expect(poor.base.hpMax).toBe(personUnit(CONTENT, { ...who, race: 'humain', rotation: [] }, poorGear).base.hpMax);
  });
});

describe('the hero’s role in the zone', () => {
  /** A hero's first ordinary fight, in their start zone. */
  const firstFight = (cls: ClassId, race = 'humain') => {
    const g = new Game({ content: CONTENT, seed: 11, save: trainedSave(CONTENT, { name: 'Testeur', race, cls }) });
    g.settings.invitePolicy = 'none';
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight');
    return g;
  };

  it('a tank-style hero pulls two like a partner tank; the others one', () => {
    expect(firstFight('Guerrier').zone.fight!.mobs).toBe(CONFIG.combat.pull.tank);
    expect(firstFight('Mage', 'gnome').zone.fight!.mobs).toBe(1);
    expect(firstFight('Druide', 'elfe-de-la-nuit').zone.fight!.mobs).toBe(1);
  });

  it('a quest elite is the monster’s own for anyone: no factor on its blows for a hero without a tank', () => {
    // (It was ×1.75 on a hero who was not a tank. The engine's elite hits as hard as the dump says.)
    for (const cls of ['Guerrier', 'Mage'] as const) {
      const g = firstFight(cls, cls === 'Mage' ? 'gnome' : 'humain');
      const foe = g.zone.fight!.combat.units.get('foe0')!;
      expect(foe.base.damageDone.all ?? 0, cls).toBe(0);
      expect(foe.swingK, cls).toBe(foe.creature!.dmgK || 1);
    }
  });

  it('a healer heals a partner tank with their mana, like a partner healer', () => {
    const g = new Game({ content: CONTENT, seed: 12, save: trainedSave(CONTENT, { name: 'Testeur', race: 'elfe-de-la-nuit', cls: 'Druide', role: 'heal' }) });
    g.settings.invitePolicy = 'none';
    const tank = { ...newMember(g, g.rng.zone, 'tank', true), temp: true, questsLeft: 9 };
    g.group.push(tank);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    const me = g.group[0];
    expect(f.units.get(`m:${tank.name}`)).toBe(tank);
    const healer = f.combat.units.get('hero')!;
    expect(healer.healer).toBe(true);
    // The tank is hurt: the druid's heals (a unit of the healer's rotation, paid in mana) go to him.
    runUntil(g, () => f.target === tank);
    hurt(g, tank, 40);
    const mana0 = healer.mana;
    runUntil(g, () => healer.meter.healed > 0 || f.combat.over !== null);
    expect(healer.meter.healed).toBeGreaterThan(0);
    expect(healer.mana).toBeLessThan(mana0);
    expect(me.hp).toBeGreaterThan(50);
  });
});

/*
 * Each member has their own life in a zone fight: the monsters hit the tank first, then the dps, then the healer; a
 * member who falls is resurrected by a healer, else the group waits for the ghost run; a wipe only when nobody stands.
 */
describe('partial deaths in the zone', () => {
  /** A hero (a Mage unless said) with partners [role, name], at their first fight; its monster always drops coins. */
  /** A healer partner who knows Resurrection (rank 1, from level 10). */
  const PRIEST: Partial<Mate> = { cls: 'Prêtre', level: 12 };
  const fightWith = (partners: Array<[Role, string, Partial<Mate>?]>, cls: ClassId = 'Mage', race = 'gnome', seed = 21, level = 1) => {
    const g = new Game({ content: CONTENT, seed, save: { ...trainedSave(CONTENT, { name: 'Testeur', race, cls, role: cls === 'Druide' ? 'heal' : undefined }), level } });
    g.settings.invitePolicy = 'none';
    for (const [role, name, over] of partners) g.group.push({ ...newMember(g, g.rng.zone, role, true), name, gender: 'm' as const, temp: true, questsLeft: 9, traits: [], ...over });
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    runUntil(g, () => g.zone.phase === 'fight');
    const f = g.zone.fight!;
    f.mob = { ...f.mob!, gold: [50, 50] };
    return { g, f };
  };
  /** What the game said, and how many times the hero died, since the last reset. */
  const log = { lines: [] as string[], deaths: 0 };
  const drain = (g: Game) => {
    for (const e of g.takeEvents()) {
      if (e.type === 'chat') log.lines.push(e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join(''));
      else if (e.type === 'death') log.deaths++;
    }
  };
  const play = (g: Game, done: () => boolean) => {
    for (let t = 0; !done(); t += CONFIG.tickMs) {
      if (t > 3 * MIN) throw new Error(`still waiting (phase ${g.zone.phase})`);
      g.step();
      drain(g);
    }
  };
  const said = (re: RegExp) => log.lines.filter((l) => re.test(l));
  /** The monsters live long enough to reach the group: the opener would kill them before the blow that fells a member. */
  const outlast = (f: { combat: { foes: Array<{ hp: number; base: { hpMax: number }; stats: { hpMax: number } }> } }) => {
    for (const u of f.combat.foes) u.hp = u.base.hpMax = u.stats.hpMax = 1e7;
  };
  const reset = (g: Game) => {
    g.takeEvents();
    log.lines = [];
    log.deaths = 0;
  };

  it('the monsters hit the tank first, each member has their own life; the tank falls, the fight goes on', () => {
    const { g, f } = fightWith([['tank', 'Bouclidur'], ['dps', 'Flèchevive']], 'Mage', 'gnome', 22);
    reset(g);
    const [me, tank, dps] = g.group;
    // The threat order is the engine's: a tank role holds the monsters (×1.3 on all its threat) while he stands.
    expect(f.units.get('m:Bouclidur')).toBe(tank);
    play(g, () => f.target === tank || f.combat.over !== null);
    expect(f.target).toBe(tank);
    play(g, () => tank.hp < 100 || f.combat.over !== null);
    expect(tank.hp).toBeLessThan(100);
    expect([me.hp, dps.hp]).toEqual([100, 100]);
    // The tank falls mid-fight: the fight goes on with the others, the monsters turn to the dps partner or the hero.
    fell(g, tank);
    play(g, () => tank.hp === 0);
    expect(said(/^Bouclidur est mort\.$/)).toHaveLength(1);
    expect(g.zone.phase).toBe('fight');
    expect(f.combat.over).toBeNull();
    play(g, () => f.target !== tank);
    expect([dps, me]).toContain(f.target);
    // The hero is the last of them: the dps partner falls, the monsters are on the hero.
    fell(g, dps);
    play(g, () => dps.hp === 0 || f.combat.over !== null);
    if (f.combat.over === null) {
      play(g, () => f.target === me || f.combat.over !== null);
      if (f.combat.over === null) expect(f.target).toBe(me);
    }
  });

  it('the hero falls and the partners win: no XP, one death, the gear paid once, the pile held, then the rez and a meal', () => {
    const { g } = fightWith([['tank', 'Bouclidur'], ['heal', 'Lumina', PRIEST]], 'Mage');
    reset(g);
    const me = g.group[0];
    const weapon = g.player.equipment.weapon!;
    const dur0 = durOf(weapon);
    const { xp, level, zone } = { xp: g.player.xp, level: g.player.level, zone: g.zone.outing };
    fell(g, me);
    play(g, () => g.zone.phase === 'fallen');
    expect(said(/^Tu es mort\.$/)).toHaveLength(1);
    expect(said(/^Ton équipement a souffert/)).toHaveLength(1);
    expect(log.deaths).toBe(1);
    expect(durOf(weapon)).toBeLessThan(dur0);
    expect(said(/Tu étais mort : aucune XP\.$/)).toHaveLength(1);
    expect([g.player.xp, g.player.level]).toEqual([xp, level]);
    expect(g.zone.outing).toBe(zone + 1);
    expect(said(/^Lumina te ressuscite\.$/)).toHaveLength(1);
    // The pile waits on the corpse; it doesn't tick.
    expect(g.loot?.held).toBe(true);
    const pile = g.loot!;
    const t = pile.t;
    for (let i = 0; i < 40; i++) g.step();
    expect(g.zone.phase).toBe('fallen');
    expect(pile.t).toBe(t);
    g.dispatch({ type: 'lootAll' });
    expect(g.loot).toBe(pile);
    // The cast over, the hero stands with the rank's amounts and the pile opens.
    const { rise } = zoneRez(g)!;
    play(g, () => g.zone.phase !== 'fallen');
    expect(g.zone.phase).toBe('loot');
    expect(g.loot).toBe(pile);
    expect(pile.held).toBe(false);
    expect(me.hp).toBe(rise.hp);
    expect(me.mana).toBe(rise.mana);
    // Then a meal, whoever is low.
    g.dispatch({ type: 'lootAll' });
    // (A cast out of a fight, a posture or a utility, may come first: the rest is decided again when it ends.)
    play(g, () => g.zone.phase === 'rest');
    expect(g.zone.phase).toBe('rest');
    expect(said(/^Le groupe se repose après la résurrection/)).toHaveLength(1);
    expect(g.zone.rezzed).toBe(false);
  });

  it('without a healer the group waits for the ghost run; a won fight is no wipe, so a dead quitter tank stays', () => {
    const { g } = fightWith([['tank', 'Fuyard', { traits: ['quitter'] }]]);
    const chance = vi.spyOn(g.rng.zone, 'chance').mockReturnValue(true);
    reset(g);
    const quitter = g.group[1];
    fell(g, quitter);
    play(g, () => g.zone.phase === 'fallen');
    expect(said(/^Fuyard est mort\.$/)).toHaveLength(1);
    expect(said(/^Le fantôme de Fuyard repart de l’auberge : le groupe l’attend\.$/)).toHaveLength(1);
    expect(log.deaths).toBe(0);
    expect(g.group[0].hp).toBeGreaterThan(0);
    let ms = 0;
    for (; g.zone.phase === 'fallen'; ms += CONFIG.tickMs) g.step();
    expect(Math.abs(ms - ghostRunMs(g))).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    expect(g.group.includes(quitter)).toBe(true);
    expect(quitter.known).not.toContain('quitter');
    expect(g.zone.phase).toBe('loot');
    expect(g.loot?.held).toBe(false);
    chance.mockRestore();
  });

  it('a wipe: a quitter tank leaves at its lever, stays when its roll fails; a casual or a loyal one stays; a dps quitter never leaves', () => {
    for (const [traits, role, roll, leaves] of [
      [['quitter'], 'tank', false, false], [['quitter'], 'tank', true, true], [['quitter', 'casual'], 'tank', true, false], [['quitter', 'loyal'], 'tank', true, false], [['quitter'], 'dps', true, false],
    ] as Array<[Trait[], Role, boolean, boolean]>) {
      // (A warrior: a partner mage casts Fireball from level 1 and would kill the monster before the blows that fell the group.)
      const { g, f } = fightWith([[role, 'Fuyard', { traits, cls: 'Guerrier' }], ['heal', 'Lumina']]);
      outlast(f);
      // (Staging: the survivors of a felled group would break off, #573; this test is about who leaves after a wipe. Set again at each pass, put back with the test.)
      noRetreat();
      vi.spyOn(g.rng.zone, 'chance').mockReturnValue(roll);
      reset(g);
      const m = g.group[1];
      for (const x of [...g.group].reverse()) fell(g, x);
      play(g, () => g.zone.phase === 'dead');
      play(g, () => g.zone.phase !== 'dead');
      expect(g.group.includes(m), `${traits} ${role} ${roll}`).toBe(!leaves);
      if (leaves) expect(m.known).toContain('quitter');
    }
  });

  it('a wipe: a tryharder leaves at its lever (once, the first whose roll succeeds), a casual one stays; the tag is learned', () => {
    const { g, f } = fightWith([['dps', 'Presse', { traits: ['tryhard'] }], ['dps', 'Calme', { traits: ['tryhard', 'casual'] }]]);
    outlast(f);
    // (Staging: the survivors of a felled group would break off, #573; this test is about who leaves after a wipe.)
    noRetreat();
    const chance = vi.spyOn(g.rng.zone, 'chance').mockReturnValue(true);
    reset(g);
    const [me, a, b] = g.group;
    for (const m of [a, b, me]) fell(g, m);
    play(g, () => g.zone.phase === 'dead');
    play(g, () => g.zone.phase !== 'dead');
    expect(g.group.includes(a)).toBe(false);
    expect(g.group.includes(b)).toBe(true);
    expect(a.known).toContain('tryhard');
    expect(said(/^\[Groupe\] Presse : /)).toHaveLength(1);
    expect(said(/^Presse a quitté le groupe\.$/)).toHaveLength(1);
    chance.mockRestore();
    // A failed roll: nobody leaves.
    const h = fightWith([['dps', 'Presse', { traits: ['tryhard'] }]]);
    outlast(h.f);
    vi.spyOn(h.g.rng.zone, 'chance').mockReturnValue(false);
    reset(h.g);
    for (const m of [...h.g.group].reverse()) fell(h.g, m);
    play(h.g, () => h.g.zone.phase === 'dead');
    play(h.g, () => h.g.zone.phase !== 'dead');
    expect(h.g.group).toHaveLength(2);
  });

  it('a wipe: a tryhard or quitter-tank companion leaves at memberLeaveK of the lever, loses the run’s loyalty (no renown), sulks and gets no offer; a loyal or casual one makes no draw', () => {
    for (const [traits, role, tag, lever] of [
      [['tryhard'], 'dps', 'tryhard', CONFIG.tags.rules.tryhard.leaveOnWipe],
      [['quitter'], 'tank', 'quitter', CONFIG.tags.rules.quitter.leaveOnWipe],
    ] as Array<[Trait[], Role, Trait, number | undefined]>) {
      const { g, f } = fightWith([['heal', 'Lumina']]);
      outlast(f);
      noRetreat();
      const gm = member('Pressecomp', role, 'Guerrier', { loyalty: 60, traits, known: [] });
      g.player.guild.members.push(gm);
      g.group.push(companionMate(gm));
      const chance = vi.spyOn(g.rng.zone, 'chance').mockReturnValue(true);
      reset(g);
      const renown = g.player.guild.renown;
      const c = g.group[g.group.length - 1];
      for (const m of [...g.group].reverse()) fell(g, m);
      play(g, () => g.zone.phase === 'dead');
      play(g, () => g.zone.phase !== 'dead');
      expect(g.group.includes(c), tag).toBe(false);
      expect(chance).toHaveBeenCalledWith((lever ?? 0) * CONFIG.tags.memberLeaveK);
      expect(gm.known).toContain(tag);
      expect(gm.loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty);
      expect(g.player.guild.renown).toBe(renown);
      expect(gm.sulk).toBeGreaterThan(CONFIG.guild.roadSulkMs - 2 * CONFIG.tickMs);
      expect(g.zone.offer).toBeNull();
      chance.mockRestore();
    }
    for (const traits of [['tryhard', 'loyal'], ['tryhard', 'casual']] as Trait[][]) {
      const { g, f } = fightWith([['heal', 'Lumina']]);
      outlast(f);
      noRetreat();
      const gm = member('Calmecomp', 'dps', 'Guerrier', { loyalty: 60, traits, known: [] });
      g.player.guild.members.push(gm);
      g.group.push(companionMate(gm));
      const chance = vi.spyOn(g.rng.zone, 'chance').mockReturnValue(true);
      reset(g);
      for (const m of [...g.group].reverse()) fell(g, m);
      play(g, () => g.zone.phase === 'dead');
      play(g, () => g.zone.phase !== 'dead');
      expect(g.group.some((m) => m.name === 'Calmecomp')).toBe(true);
      expect(chance).not.toHaveBeenCalled();
      expect(gm.sulk).toBeUndefined();
    }
  });

  it('a wipe: a toxic partner blames the group, and the guild member walking along who is not toxic loses the wipe’s loyalty; the tag is learned', () => {
    const { g, f } = fightWith([['dps', 'Acide', { traits: ['toxic'] }]]);
    outlast(f);
    noRetreat();
    const gm = member('Lumifoi', 'heal', 'Prêtre', { loyalty: 60 });
    const gm2 = member('Aigri', 'dps', 'Mage', { loyalty: 60, traits: ['toxic'] });
    g.player.guild.members.push(gm, gm2);
    g.group.push(companionMate(gm), { ...companionMate(gm2) });
    reset(g);
    const acid = g.group[1];
    for (const m of [...g.group].reverse()) fell(g, m);
    play(g, () => g.zone.phase === 'dead');
    play(g, () => g.zone.phase !== 'dead');
    const R = CONFIG.tags.rules.toxic;
    // Each toxic one in the group (the partner and the toxic member) looks for someone to blame: the non-toxic member loses it twice.
    expect(gm.loyalty).toBe(60 + 2 * (R.wipeLoyalty ?? 0));
    expect(gm2.loyalty).toBe(60);
    expect(acid.known).toContain('toxic');
    expect(said(/^\[Groupe\] Acide : /)).toHaveLength(1);
  });

  it('the under-geared tank is a road incident at CONFIG.zone.incidents.gear: short of armor and life for that fight, learned with the dungeon’s line, never with another incident', () => {
    expect(CONFIG.zone.incidents.gear).toBe(CONFIG.zone.incidents.afk);
    let seen = 0;
    for (let seed = 1; seed <= 60 && !seen; seed++) {
      const { g, f } = fightWith([['tank', 'Vieilarme', { traits: ['gear'] }]], 'Mage', 'gnome', seed);
      if (f.inc !== 'gear') {
        expect(['leeroy', 'afk', null]).toContain(f.inc);
        continue;
      }
      seen++;
      const tank = g.group[1];
      expect(f.who).toBe(tank);
      expect(tank.known).toContain('gear');
      const unit = f.combat.party.find((u) => f.units.get(u.id) === tank)!;
      const fresh = buildParty(g, null).party.find((u) => u.id === unit.id)!;
      const I = CONFIG.dungeon.incidents.gear;
      expect(unit.base.hpMax).toBe(Math.max(1, Math.round(fresh.base.hpMax * I.hpK)));
      expect(unit.base.armor).toBeCloseTo(fresh.base.armor * I.armorK, 5);
      reset(g);
    }
    expect(seen).toBe(1);
  });

  it('a fallen partner is resurrected by the healing hero; a woman falls as « morte »', () => {
    const { g } = fightWith([['tank', 'Bouclidur', { cls: 'Guerrier' }], ['dps', 'Flèchevive', { gender: 'f' }]], 'Druide', 'elfe-de-la-nuit', 21, 20);
    reset(g);
    const dps = g.group[2];
    // (At level 20 the monsters would die before the blow: they outlast it, then die at the next. Nobody breaks off, #573.)
    outlast(g.zone.fight!);
    noRetreat();
    // (At level 20 the hero's heals would save her: she is left a hair from death until a blow lands.)
    play(g, () => {
      if (dps.hp > 0) fell(g, dps);
      return dps.hp <= 0;
    });
    // (No mana for the hero's Rebirth in the fight. A reinforcement may join: whatever foe stands is left a hair from death.)
    play(g, () => {
      const me = g.zone.fight?.combat.units.get('hero');
      if (me) me.mana = 0;
      for (const u of g.zone.fight?.combat.foes ?? []) u.hp = Math.min(u.hp, 1);
      return g.zone.phase === 'fallen';
    });
    expect(said(/^Flèchevive est morte\.$/)).toHaveLength(1);
    expect(said(/^Tu ressuscites Flèchevive\.$/)).toHaveLength(1);
    expect(heroGhost(g)).toBe(false);
    expect(fallenMs(g)).toBe(CONFIG.zone.death.rebirthCastMs);
    // (A full pool: the cast waits for no drink.)
    g.group[0].mana = 100;
    const { rise } = zoneRez(g)!;
    play(g, () => g.zone.phase !== 'fallen');
    expect(dps.hp).toBe(rise.hp);
  });

  it('a healing hero raises two fallen partners one cast at a time, the pile held until the last stands', () => {
    const { g } = fightWith([['tank', 'Bouclidur'], ['dps', 'Flèchevive']], 'Druide', 'elfe-de-la-nuit', 21, 20);
    reset(g);
    const [, a, b] = g.group;
    const cast = CONFIG.zone.death.rebirthCastMs;
    const tick = CONFIG.tickMs;
    fell(g, a);
    fell(g, b);
    play(g, () => g.zone.phase === 'fallen');
    // (A pool for two casts: no drink between them.)
    g.group[0].mana = 100;
    const { rise, costPct } = zoneRez(g)!;
    expect(2 * costPct).toBeLessThan(100);
    // (The tank may fall first or second: the group's order is the order of the bodies.)
    expect(a.hp).toBe(0);
    expect(b.hp).toBe(0);
    expect(waitLeftMs(g)).toBeGreaterThan(2 * cast - 4 * tick);
    const outing = g.zone.outing;
    const fight = g.zone.fight;
    const pile = g.loot!;
    const t0 = pile.t;
    expect(pile.held).toBe(true);
    let ticks = 0;
    while (a.hp <= 0) {
      g.step();
      ticks++;
      expect(g.zone.phase).toBe('fallen');
      expect(g.zone.outing).toBe(outing);
      expect(g.zone.fight).toBe(fight);
    }
    expect(Math.abs(ticks * tick - cast)).toBeLessThanOrEqual(2 * tick);
    expect(a.hp).toBe(rise.hp);
    expect(b.hp).toBe(0);
    expect(g.zone.phase).toBe('fallen');
    expect(g.zone.rezzed).toBeFalsy();
    expect(waitLeftMs(g)).toBeGreaterThan(cast - 4 * tick);
    expect(waitLeftMs(g)).toBeLessThanOrEqual(cast);
    while (b.hp <= 0) {
      g.step();
      ticks++;
      expect(g.zone.phase === 'fallen' || b.hp > 0).toBe(true);
      expect(g.zone.outing).toBe(outing);
      if (b.hp <= 0) expect(g.loot?.t).toBe(t0);
    }
    expect(Math.abs(ticks * tick - 2 * cast)).toBeLessThanOrEqual(4 * tick);
    expect(g.zone.phase).toBe('loot');
    expect(g.zone.rezzed).toBe(true);
    expect(g.loot!.held).toBe(false);
  });

  it('a living healer partner raises the fallen hero first, after one cast', () => {
    const { g, f } = fightWith([['heal', 'Soigneur', PRIEST], ['dps', 'Flèchevive']]);
    outlast(f);
    noRetreat();
    reset(g);
    const [me, , dps] = g.group;
    fell(g, me);
    fell(g, dps);
    play(g, () => me.hp <= 0 && dps.hp <= 0);
    // (Both down: the monsters may die now, and the healer raise them.)
    for (const u of f.combat.foes) u.hp = 1;
    play(g, () => g.zone.phase === 'fallen');
    expect(heroGhost(g)).toBe(false);
    g.group[1].mana = 100;
    const { rise, ms } = zoneRez(g)!;
    let ticks = 0;
    while (me.hp <= 0) {
      g.step();
      ticks++;
    }
    expect(Math.abs(ticks * CONFIG.tickMs - ms)).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    expect(me.hp).toBe(rise.hp);
    expect(dps.hp).toBe(0);
  });

  it('the wait is nil on the road and the ghost run in phase dead', () => {
    const { g } = fightWith([['tank', 'Bouclidur']]);
    expect(waitLeftMs(g)).toBe(0);
    g.zone.phase = 'dead';
    g.zone.t = 1000;
    expect(waitLeftMs(g)).toBe(Math.max(0, ghostRunMs(g) - 1000));
  });

  it('everyone down is a wipe: the group is beaten and the ghosts run', () => {
    const { g } = fightWith([['tank', 'Bouclidur']]);
    reset(g);
    const [me, tank] = g.group;
    // Both fall: the last fall is the wipe (the groups' units are all down).
    fell(g, tank);
    fell(g, me);
    play(g, () => g.zone.phase === 'dead');
    expect(said(/^Bouclidur est mort\.$/)).toHaveLength(1);
    expect(said(/^Tu es mort\.$/)).toHaveLength(1);
    expect(said(/^Le groupe a été vaincu\.$/)).toHaveLength(1);
    expect(log.deaths).toBe(1);
    expect(g.group.every((m) => m.hp === 0)).toBe(true);
    expect(heroGhost(g)).toBe(true);
  });
});

describe('the hero’s role and the traits in runs', () => {
  it('the hero’s seat is their role in the fight: a tank holds the threat, a healer is the healer', () => {
    const unitOf = (role: Role) => {
      // Queued in their spec (off-spec, the seat's rotation and power are another test: offspec.test.ts).
      const { g, r } = inRun(4, (g) => {
        g.player.role = role;
        g.refreshHero();
        const others: Role[] = ['tank', 'heal'].filter((x) => x !== role) as Role[];
        while (others.length < 4) others.push('dps');
        return [meMate(g, role), ...others.map((x) => newMember(g, g.rng.queue, x, true))];
      });
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      return r.fight!.combat.units.get('hero')!;
    };
    expect(unitOf('tank').role).toBe('tank');
    expect(unitOf('heal').role).toBe('heal');
    expect(unitOf('dps').role).toBe('dps');
  });

  it('a pro: a better player, not a lift for the party; found out on the first fight', () => {
    const fight = (pro: boolean) => {
      const { g, r } = inRun(5);
      const mate = r.mates[1];
      mate.traits = pro ? ['pro'] : [];
      mate.mastery = masteryOf(mate.name, mate.traits);
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      const units = r.fight!.combat.units;
      return { hero: units.get('hero')!.base.damageDone.all ?? 0, own: units.get(`m:${mate.name}`)!.base.damageDone.all ?? 0, mastery: mate.mastery, known: mate.known.includes('pro') };
    };
    const plain = fight(false);
    const pro = fight(true);
    // The hero's unit is untouched by a pro in the group; the pro's own damage moves by their 20 points (CONFIG.mastery.play).
    expect(pro.hero).toBeCloseTo(plain.hero, 9);
    expect(pro.mastery - plain.mastery).toBe(CONFIG.tags.rules.pro.mastery);
    expect(pro.own - plain.own).toBeCloseTo((pro.mastery - plain.mastery) * CONFIG.mastery.play.damage, 9);
    expect(pro.known).toBe(true);
    expect(plain.known).toBe(false);
  });

    it('a generous one passes on what the hero Needs and can use', () => {
    const { g, r } = inRun(6);
    const mate = r.mates[4];
    mate.traits = ['generous'];
    mate.cls = g.player.cls;
    const it: Item = { name: 'Bâton test', quality: 'blue', kind: 'staff', slot: 'weapon', hand: 'two', use: [g.player.cls], level: 40, price: 100, stats: [{ stat: 'Intelligence', v: 60 }, { stat: 'Agilité', v: 40 }, { stat: 'Force', v: 40 }, { stat: 'Endurance', v: 60 }], combat: { healing: 80, sp: 40, ap: 60, dodge: 2, defense: 6 }, dmg: { min: 150, max: 250, speed: 3.2 } };
    spawnRoll(g, it);
    const roll = g.rolls[0];
    roll.plan.find((p) => p.name === mate.name)!.u = 0;
    g.dispatch({ type: 'roll', rollId: roll.id, choice: 'need' });
    for (let t = 0; t < 20_000 && !roll.done; t += CONFIG.tickMs) rollsStep(g, CONFIG.tickMs);
    expect(roll.choices[mate.name]).toBe('pass');
    expect(mate.known).toContain('generous');
  });

  it('a steady one never disconnects: the incident doesn’t happen, and they are found out', () => {
    const { g, r } = inRun(7);
    for (const m of r.mates) if (!m.me) m.traits = ['steady'];
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    r.incidents = [{ at: boss, inc: 'dc', played: false }];
    r.i = boss - 1;
    r.mode = 'move';
    runUntil(g, () => r.mode === 'fight' && r.i === boss);
    expect(r.fight!.inc).toBeNull();
    expect(r.incidents[0].played).toBe(true);
    expect(r.mates.some((m) => m.known.includes('steady'))).toBe(true);
  });

  it('a stranger has a good trait at their hero’s rank’s chance, and then no bad one; a carry only on the road', () => {
    const rate = (rep: number, zone: boolean) => {
      const g = new Game({ content: CONTENT, seed: 13, save: { ...VETERAN, rep } });
      const rng = new Rng(99);
      let good = 0;
      let carry = 0;
      for (let i = 0; i < 4000; i++) {
        const m = newMember(g, rng, rng.pick(['tank', 'heal', 'dps'] as const), false, zone);
        // (The tags of the hash come on top of the rolled ones: only the old traits are looked at here.)
        const ts: Trait[] = m.traits.filter((t) => ['leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry'].includes(t));
        if (ts.some(isGoodTrait)) {
          good++;
          expect(ts).toHaveLength(1);
        }
        if (ts.includes('carry')) {
          carry++;
          expect(m.level).toBe(VETERAN.level + CONFIG.traits.carry.levels);
        }
      }
      return { good: good / 4000, carry };
    };
    expect(rate(95, false).good).toBeGreaterThan(0.22);
    expect(rate(95, false).good).toBeLessThan(0.28);
    expect(rate(95, false).carry).toBe(0);
    expect(rate(5, false).good).toBeLessThan(0.04);
    expect(rate(50, true).carry).toBeGreaterThan(0);
  });

  it('a carry on the road: faster fights, found out on arrival, never recruited', () => {
    /** The first fight with a DPS partner, plain or a carry, who joined by an invitation. */
    const withPartner = (traits: Trait[]) => {
      const g = new Game({ content: CONTENT, seed: 14, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
      g.settings.invitePolicy = 'none';
      g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
      const mate: Mate = { ...lowJcJ(g, new Rng(5), 'dps'), traits, temp: true, questsLeft: traits.includes('carry') ? 1 : 3, level: 6 };
      g.zone.invite = { mate, quest: 'Essai', t: 0, dur: 15_000 };
      g.dispatch({ type: 'acceptInvite' });
      runUntil(g, () => g.zone.phase === 'fight');
      return { g, mate, f: g.zone.fight! };
    };
    const plain = withPartner([]);
    const carry = withPartner(['carry']);
    // (A modifier on the whole party's damage, not a ratio of the fight's length: CONFIG.combat.mods.)
    const dealt = (x: { f: ZoneFight }) => x.f.combat.units.get('hero')!.base.damageDone.all ?? 0;
    expect(dealt(plain)).toBe(0);
    expect(dealt(carry)).toBe(CONFIG.combat.mods.carry.damageDone);
    expect(carry.f.combat.units.get(`m:${carry.mate.name}`)!.level).toBe(6);
    expect(carry.mate.known).toContain('carry');
    expect(plain.mate.known).toHaveLength(0);
    // Gone after their quest: nobody to recruit (a plain partner who leaves is offered).
    const leaves = (traits: Trait[]) => {
      const g = new Game({ content: CONTENT, seed: 14, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
      g.settings.invitePolicy = 'none';
      const mate: Mate = { ...lowJcJ(g, new Rng(5), 'dps'), traits, temp: true, questsLeft: 1, level: 6 };
      g.zone.invite = { mate, quest: 'Essai', t: 0, dur: 15_000 };
      g.dispatch({ type: 'acceptInvite' });
      runUntil(g, () => !g.group.includes(mate), 8 * MIN);
      return g.zone.offer?.name ?? null;
    };
    expect(leaves([])).not.toBeNull();
    expect(leaves(['carry'])).toBeNull();
  });

  it('a road partner does their own quests: alongside the hero’s, else on their own once the zone has none left', () => {
    /** A partner staying for two quests, the steps counted until they leave, and the chat meanwhile. */
    const partner = (allDone: boolean) => {
      // (In a doll of blues: the engine's fights are the monsters' own, and a bare level-1 mage gives its quests up.)
      const s = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }), equipment: dollOf(CONTENT, 'Mage', 1, 'blue') };
      if (allDone) s.questsDone = CONTENT.zones.flatMap((z) => z.quests.map((q) => Number(q.id!.slice(6)))).sort((a, b) => a - b);
      const g = new Game({ content: CONTENT, seed: 14, save: s });
      g.settings.invitePolicy = 'none';
      const mate: Mate = { ...lowJcJ(g, new Rng(5), 'dps'), traits: [], temp: true, questsLeft: 2 };
      g.zone.invite = { mate, quest: 'Essai', t: 0, dur: 15_000 };
      g.dispatch({ type: 'acceptInvite' });
      let steps = 0;
      let at = g.zone.outing;
      runUntil(g, () => {
        if (g.zone.outing > at) steps += g.zone.outing - at;
        at = g.zone.outing;
        return !g.group.includes(mate);
      }, 20 * MIN);
      return { g, steps, chat: JSON.stringify(g.takeEvents()) };
    };
    // Quests left in the zone: the hero's two turn-ins are theirs too, before their own timer.
    const rich = partner(false);
    expect(rich.g.zone.quests).toBe(2);
    expect(rich.chat).not.toContain('termine une de ses quêtes');
    // None left: no giver on the road, and they finish theirs every encounter.questSteps steps, then leave (recruitable).
    const spent = partner(true);
    expect(spent.g.zone.quests).toBe(0);
    expect(spent.chat).toContain('termine une de ses quêtes (encore 1)');
    expect(spent.steps).toBe(2 * CONFIG.zone.encounter.questSteps);
    expect(spent.g.zone.offer?.name).toBeTruthy();
  });
});

describe('the guild in the save', () => {
  it('keeps the recruits, the guild’s state and the members’ gear score, progress and good traits', () => {
    const g = new Game({ content: CONTENT, seed: 15 });
    Object.assign(g.player.guild, { founded: true, tier: 2, places: 3 });
    const gear = generateGear(CONTENT, { name: 'Bouclidur', cls: 'Guerrier', role: 'tank', level: 18 }, 1.2);
    g.player.guild.members.push(member('Bouclidur', 'tank', 'Guerrier', { gs: 321, gear, xp: 0.25, traits: ['pro', 'steady'] }));
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT));
    expect(s.guild).toMatchObject({ founded: true, tier: 2, places: 3 });
    // (Their score is not saved: it is derived from the gear.)
    expect(s.guild.members[0]).toEqual({ name: 'Bouclidur', cls: 'Guerrier', role: 'tank', level: 18, loyalty: 60, gear, xp: 0.25, traits: ['pro', 'steady'], dkp: 0, pace: 1 });
    const back = createPlayer(CONTENT, s);
    expect(back.guild.members[0]).toMatchObject({ gear, gs: gearScoreOf(CONTENT, back.guild.members[0], gear), xp: 0.25, traits: ['pro', 'steady'] });
  });

  it('a save with members and no flag is a guild-to-be of recruits, at the smallest tier that holds them, with one place; every tag is kept but a carry', () => {
    const d = defaultSave(CONTENT);
    const members = Array.from({ length: 13 }, (_, i) => ({ name: `M${i}`, cls: 'Mage', role: 'dps', level: 20, loyalty: 50 }));
    const s = sanitizeV4({ ...d, guild: { name: 'Vieille', members } }, d);
    expect(s.guild).toMatchObject({ founded: false, tier: 1, places: 1 });
    // (No score and no gear in an older save: createPlayer makes the gear of its level, and the score follows.)
    expect(s.guild.members[0].gs).toBeUndefined();
    expect(s.guild.members[0].gear).toBeUndefined();
    const made = createPlayer(CONTENT, s).guild.members[0];
    expect(Object.keys(made.gear!).length).toBeGreaterThan(3);
    expect(made.gs).toBe(gearScoreOf(CONTENT, made, made.gear!));
    // (A member keeps every tag, bad ones included, so the player can curate the roster; a carry is never recruited; a repeat is one.)
    const t = sanitizeV4({ ...d, guild: { members: [{ name: 'A', cls: 'Mage', role: 'dps', level: 3, loyalty: 50, traits: ['pro', 'ninja', 'carry', 'pro', 'noob', 'bogus'] }] }, companion: 'A' }, d);
    expect(t.guild.members[0].traits).toEqual(['pro', 'ninja', 'noob']);
    expect(t.companion).toBe('A');
    expect(t.guild.founded).toBe(false);
  });
});

describe('a companion who sulks', () => {
  /** A hero in the zone with Lumifoi walking along. */
  const walking = () => {
    const g = new Game({ content: CONTENT, seed: 5, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
    g.settings.invitePolicy = 'none';
    const gm = member('Lumifoi', 'heal', 'Prêtre', { loyalty: 60 });
    g.player.guild.members.push(gm);
    g.player.companion = gm.name;
    zoneGroupInit(g);
    return { g, gm: g.member('Lumifoi')! };
  };
  const inGroup = (g: Game) => g.group.some((m) => m.name === 'Lumifoi');
  const said = (g: Game) => g.takeEvents().filter((e) => e.type === 'chat').map((e) => (e.type === 'chat' ? e.segs.join('') : ''));

  it('memberLeftRoad costs the run’s loyalty and no renown, and sets the sulk', () => {
    const { g, gm } = walking();
    const renown = g.player.guild.renown;
    memberLeftRoad(g, gm);
    expect(gm.loyalty).toBe(60 + G.leaveRunLoyalty);
    expect(g.player.guild.renown).toBe(renown);
    expect(gm.sulk).toBe(G.roadSulkMs);
    expect(said(g).some((l) => /Lumifoi boude et reviendra plus tard\./.test(l))).toBe(true);
  });

  it('a sulker is not re-added until the sulk is over, then is back with a line', () => {
    const { g, gm } = walking();
    expect(inGroup(g)).toBe(true);
    g.group = g.group.filter((m) => m.name !== 'Lumifoi');
    memberLeftRoad(g, gm);
    gm.nextToggle = 1e15;
    g.takeEvents();
    const until = (ms: number) => {
      for (let t = 0; t < ms; t += CONFIG.tickMs) {
        g.step();
        if (g.group.some((m) => m.name === 'Lumifoi')) return t;
      }
      return -1;
    };
    const back = until(G.roadSulkMs - 60_000);
    expect(back).toBe(-1);
    expect(roadReady(g.member('Lumifoi')!)).toBe(false);
    const later = until(3 * 60_000);
    expect(later).toBeGreaterThan(0);
    expect(g.member('Lumifoi')!.sulk).toBeUndefined();
    expect(said(g).some((l) => /Lumifoi est de retour\./.test(l))).toBe(true);
  });

  it('zoneGroupInit leaves a sulker out, and a sulker is still queueable', () => {
    const { g, gm } = walking();
    memberLeftRoad(g, gm);
    zoneGroupInit(g);
    expect(inGroup(g)).toBe(false);
    expect(queueable(gm, 1)).toBe(true);
    expect(gm.online).toBe(true);
  });

  it('toggling the companion off and on does not bring a sulker back', () => {
    const { g, gm } = walking();
    memberLeftRoad(g, gm);
    g.dispatch({ type: 'toggleCompanion', name: 'Lumifoi' });
    g.dispatch({ type: 'toggleCompanion', name: 'Lumifoi' });
    expect(g.player.companion).toBe('Lumifoi');
    expect(inGroup(g)).toBe(false);
  });
});

describe('determinism with the registrar', () => {
  it('a session where the pilot buys the charter and a place at the Town replays exactly', () => {
    // Five recruits and the gold: the first night at the Town opens the registrar's window, the pilot buys there.
    const save = { ...VETERAN, gold: 500_000, guild: { ...defaultSave(CONTENT).guild, members: FIVE.map(({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace }) => ({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace })) } };
    const live = new Game({ content: CONTENT, seed: 21, save });
    simulate(live, 10 * MIN, { guild: true });
    expect(live.player.guild.founded).toBe(true);
    expect(live.player.guild.places).toBeGreaterThanOrEqual(2);
    expect(live.journal.some((j) => j.cmd.type === 'charter')).toBe(true);
    expect(live.journal.some((j) => j.cmd.type === 'buyPlace')).toBe(true);
    const again = replay({ seed: 21, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});
