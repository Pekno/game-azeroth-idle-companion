import { describe, expect, it } from 'vitest';
import { dj } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT } from './helpers/no-positions.ts';
import { veteranSave } from './helpers/gear.ts';
import { asKill, onlyQuest } from './helpers/quests.ts';
import type { DungeonDef } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { available, companionBlock, grayTop, guildStep, initPresence, onlineShare, seated, xpSplit } from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { spawnRoll } from '../../src/sim/loot.ts';
import { conOf } from '../../src/sim/levels.ts';
import { meMate, newMember, strangerLevel } from '../../src/sim/members.ts';
import { createPlayer, defaultSave } from '../../src/sim/player.ts';
import { guildFloor, joins, outgrown } from '../../src/sim/queue.ts';
import { repRank } from '../../src/sim/rep.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun, nodeLevel, type Run } from '../../src/sim/run.ts';
import { minutesPerLevel, xpToLevel } from '../../src/sim/scale.ts';
import type { ClassId, GuildMember, Item, Mate, MemberSave, Role } from '../../src/sim/types.ts';
import { planQuest, questXp, zoneGroupInit, type OutingNode, type QuestPlan } from '../../src/sim/zone.ts';


/*
 * The guild lives without the hero (2026-10-24, CONFIG.guild): sessions at each member's pace (the companion too, between
 * two steps of the road), the loyalty drifting with the hero's reputation until they leave, dungeons of their own (busy
 * meanwhile), their own climb on the target pace past the hero (away from them: with the hero, the XP of what they share
 * at their level), and what their levels do in a group with the hero (the fights, WoW's XP split, the queue's floor and
 * order). Split from guild.test.ts, which keeps the roster's economy.
 */

const MIN = 60_000;
const G = CONFIG.guild;
/** The default hero at level 18 in Westfall (a new hero can’t queue yet). */
const VETERAN = veteranSave(CONTENT);

/** A recruit or a member as the roster holds them. */
const member = (name: string, role: Role, cls: ClassId, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls, race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** As saved (no presence, no looks). */
const saved = ({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace }: GuildMember): MemberSave => ({ name, cls, role, level, loyalty, gs, xp, traits, dkp, pace });

/** A level-18 hero with a founded guild in the save; the companion, when named, walks along from the start. */
function guildGame(members: GuildMember[], companion: string | null = null, seed = 1, over: Partial<typeof VETERAN> = {}): Game {
  const save = { ...VETERAN, ...over, companion, guild: { ...VETERAN.guild, founded: true, tier: 3, places: 4, members: members.map(saved) } };
  const g = new Game({ content: CONTENT, seed, save });
  g.settings.invitePolicy = 'none';
  // Presence as the test sets it: everyone online, nobody toggles unless asked.
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
}

/** A level-18 hero whose guild is not founded yet: the members are the recruits of the guild-to-be. */
function recruitGame(members: GuildMember[], companion: string | null = null, seed = 1): Game {
  const g = new Game({ content: CONTENT, seed, save: { ...VETERAN, companion, guild: { ...VETERAN.guild, members: members.map(saved) } } });
  g.settings.invitePolicy = 'none';
  for (const m of g.members) Object.assign(m, { online: true, nextToggle: 1e12 });
  return g;
}

/** The chat's lines since the last call. */
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

function runUntil(g: Game, done: () => boolean, limit = 3 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > limit) throw new Error(`still waiting (phase ${g.zone.phase})`);
    g.step();
  }
}

/** Every step of the road a fight (no giver, no visitor). */
const fightsOnly = (g: Game) => {
  g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
};

/** A guild member as a run's or a zone group's mate. */
const asMate = (g: Game, m: GuildMember): Mate => ({ ...meMate(g, m.role), me: undefined, name: m.name, cls: m.cls, guild: true, level: m.level });

/** A game inside a run of the Deadmines: the hero (DPS), `guild` members, clean strangers for the rest. */
function inRun(seed: number, guild: GuildMember[], over: Partial<typeof VETERAN> = {}): { g: Game; r: Run } {
  const g = guildGame(guild, null, seed, over);
  const ms = [meMate(g, 'dps'), ...g.members.map((m) => asMate(g, m))];
  const roles: Role[] = ['tank', 'heal', 'dps', 'dps'];
  for (const m of ms.slice(1)) roles.splice(roles.indexOf(m.role) >= 0 ? roles.indexOf(m.role) : 0, 1);
  const mates = [...ms, ...roles.map((role) => newMember(g, g.rng.queue, role, true))];
  g.run = createRun(g, dj('dungeon:36'), 777, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

describe('presence: sessions', () => {
  it('a member toggles with both lines, a recruit of the guild-to-be quietly', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier')]);
    const m = g.member('Bouclidur')!;
    chat(g);
    for (let i = 0; i < 400; i++) {
      m.nextToggle = 0;
      g.step();
    }
    const lines = chat(g);
    // The member's looks (and so the words' gender) come from their name.
    const e = m.gender === 'f' ? 'e' : '';
    expect(lines).toContain(`[Guilde] Bouclidur s’est connecté${e}.`);
    expect(lines).toContain(`[Guilde] Bouclidur s’est déconnecté${e}.`);
    // Before the charter, a recruit came and went too, without a word.
    const r = recruitGame([member('Racinelle', 'heal', 'Druide')]);
    const f = r.members[0];
    chat(r);
    const states = new Set<boolean>();
    for (let i = 0; i < 400; i++) {
      f.nextToggle = 0;
      r.step();
      states.add(f.online);
    }
    expect(states).toEqual(new Set([true, false]));
    expect(chat(r).some((l) => l.includes('Racinelle'))).toBe(false);
  });

  it('a member seated in the hero’s queue stays online until the run ends', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier')]);
    g.settings.autoAccept = true;
    const m = g.member('Bouclidur')!;
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    expect(g.queue!.slots.some((s) => s.who?.name === 'Bouclidur')).toBe(true);
    let queued = 0;
    let inRunTicks = 0;
    let ran = false;
    for (let t = 0; t < 60 * MIN && !(ran && g.mode === 'zone'); t += CONFIG.tickMs) {
      m.nextToggle = 0;
      simulate(g, CONFIG.tickMs, {});
      if (g.run) ran = true;
      if (seated(g, m.name)) {
        expect(m.online).toBe(true);
        if (g.queue) queued++;
        if (g.run) inRunTicks++;
      }
    }
    expect(ran && g.mode === 'zone').toBe(true);
    expect(queued).toBeGreaterThan(0);
    expect(inRunTicks).toBeGreaterThan(0);
    // Back in the zone, their sessions go on.
    let off = false;
    for (let i = 0; i < 200 && !off; i++) {
      m.nextToggle = 0;
      g.step();
      off = !m.online;
    }
    expect(off).toBe(true);
  });

  it('the share online follows the pace within its bounds; the companion’s is at least companionShare', () => {
    const g = guildGame([]);
    const at = (pace: number, name = 'X') => onlineShare(g, member(name, 'dps', 'Mage', { pace }));
    expect(at(1)).toBeCloseTo(G.onlineChance, 9);
    expect(at(1.4)).toBeCloseTo(G.onlineChance * 1.4, 9);
    expect(at(0.3)).toBe(G.onlineShare.min);
    expect(at(2)).toBe(G.onlineShare.max);
    g.player.companion = 'Compagnon';
    expect(at(0.6, 'Compagnon')).toBe(G.companionShare);
    // Rolled at that share at the start of a session.
    for (let i = 0; i < 300; i++) g.player.guild.members.push(member(`Lent${i}`, 'dps', 'Mage', { pace: 0.6 }), member(`Assidu${i}`, 'dps', 'Mage', { pace: 1.4 }));
    initPresence(g);
    const share = (p: string) => g.members.filter((m) => m.name.startsWith(p) && m.online).length / 300;
    expect(share('Lent')).toBeCloseTo(G.onlineChance * 0.6, 1);
    expect(share('Assidu')).toBeCloseTo(G.onlineChance * 1.4, 1);
  });
});

describe('the companion comes and goes', () => {
  const withCompanion = (seed = 2) => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier')], 'Bouclidur', seed);
    fightsOnly(g);
    return { g, c: g.member('Bouclidur')! };
  };
  const walks = (g: Game) => g.group.some((x) => x.name === 'Bouclidur');

  it('online at the start of a session, whatever the draw, and walking along', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { g, c } = withCompanion(seed);
      expect(c.online).toBe(true);
      expect(walks(g)).toBe(true);
    }
  });

  it('logged off, they leave the zone group between two steps, never in a fight; back on, they walk back in', () => {
    const { g, c } = withCompanion();
    runUntil(g, () => g.zone.phase === 'fight');
    // Their toggle waits for the end of the fight.
    c.nextToggle = 0;
    g.step();
    expect(c.nextToggle).toBe(0);
    c.nextToggle = 1e12;
    c.online = false;
    chat(g);
    while (g.zone.phase !== 'wait' && g.zone.phase !== 'rest') {
      expect(walks(g)).toBe(true);
      g.step();
    }
    g.step();
    expect(walks(g)).toBe(false);
    expect(chat(g)).toContain('[Groupe] Bouclidur : je dois y aller, à plus !');
    c.online = true;
    runUntil(g, () => walks(g));
    expect(['wait', 'rest']).toContain(g.zone.phase);
    expect(chat(g)).toContain('Bouclidur est de retour.');
    expect(g.group.find((x) => x.name === 'Bouclidur')).toMatchObject({ comp: true, guild: true, level: c.level });
  });

  it('their session’s clock runs on the road, fights included: a recruit walking along logs off now and then', () => {
    const save = { ...VETERAN, guild: { ...VETERAN.guild, members: [saved(member('Racinelle', 'heal', 'Druide'))] }, companion: 'Racinelle' };
    const g = new Game({ content: CONTENT, seed: 4, save });
    g.settings.invitePolicy = 'none';
    const c = g.member('Racinelle')!;
    const along = () => g.group.some((x) => x.name === c.name);
    let toggles = 0;
    let left = 0;
    for (let t = 0; t < 120 * MIN; t += CONFIG.tickMs) {
      const [was, walked] = [c.nextToggle, along()];
      simulate(g, CONFIG.tickMs, { loot: 'take' });
      if (c.nextToggle > was) toggles++;
      if (walked && !along()) {
        left++;
        expect(['wait', 'rest']).toContain(g.zone.phase);
      }
    }
    // A toggle every toggleMs (2-6 min) of game time; until 2026-10-27 the clock stopped but between two steps
    // (≈ 2-6 % of the road), and a 2-6 min session lasted hours.
    expect(toggles).toBeGreaterThanOrEqual(120 / 6);
    expect(left).toBeGreaterThan(0);
  });

  it('in a dungeon of their own, they say where they go', () => {
    const { g, c } = withCompanion();
    runUntil(g, () => g.zone.phase === 'fight');
    c.busy = { until: g.time + 10 * MIN, what: 'Les Mines' };
    chat(g);
    runUntil(g, () => !walks(g));
    expect(['wait', 'rest']).toContain(g.zone.phase);
    expect(chat(g)).toContain('[Groupe] Bouclidur : go Les Mines, je reviens !');
  });

  it('nobody logs on for the hero: one offline is refused with the reason, and stays offline', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier')], null, 2);
    fightsOnly(g);
    const c = g.member('Bouclidur')!;
    c.nextToggle = 1e12;
    c.online = false;
    chat(g);
    expect(companionBlock(g, c.name)).toBe('Bouclidur est hors ligne : tu ne peux pas l’emmener.');
    g.dispatch({ type: 'toggleCompanion', name: c.name });
    expect(g.player.companion).toBeNull();
    expect(c.online).toBe(false);
    expect(walks(g)).toBe(false);
    expect(chat(g)).toContain('Bouclidur est hors ligne : tu ne peux pas l’emmener.');
    // Back online, they can be called in.
    c.online = true;
    expect(companionBlock(g, c.name)).toBeNull();
    g.dispatch({ type: 'toggleCompanion', name: c.name });
    expect(g.player.companion).toBe(c.name);
    expect(walks(g)).toBe(true);
  });

  it('« Laisser » still works on a companion who logged off; one at the trainer’s can be called in, without logging on', () => {
    const { g, c } = withCompanion();
    c.nextToggle = 1e12;
    c.online = false;
    expect(companionBlock(g, c.name)).toBeNull();
    g.dispatch({ type: 'toggleCompanion', name: c.name });
    expect(g.player.companion).toBeNull();
    c.train = { left: 10 * MIN, gain: 1 };
    expect(companionBlock(g, c.name)).toBeNull();
    g.dispatch({ type: 'toggleCompanion', name: c.name });
    expect(g.player.companion).toBe(c.name);
    expect(c.online).toBe(false);
  });

  it('the zone group anew (back from a dungeon) leaves an unavailable companion out', () => {
    const { g, c } = withCompanion();
    c.online = false;
    zoneGroupInit(g);
    expect(walks(g)).toBe(false);
    c.online = true;
    c.busy = { until: g.time + MIN, what: 'Les Mines' };
    expect(available(c)).toBe(false);
    zoneGroupInit(g);
    expect(walks(g)).toBe(false);
    delete c.busy;
    zoneGroupInit(g);
    expect(walks(g)).toBe(true);
  });
});

describe('loyalty drifts with the hero’s reputation', () => {
  it('each rank’s drift an hour, on members and recruits', () => {
    // Inside each rank, far enough from its edges that an hour's decay toward 60 keeps it.
    for (const rep of [5, 25, 50, 80, 99]) {
      const g = guildGame([member('Bouclidur', 'tank', 'Guerrier', { loyalty: 50 })], null, 3, { rep });
      g.player.guild.members.push(member('Racinelle', 'heal', 'Druide', { loyalty: 50 }));
      guildStep(g, 3_600_000);
      const want = 50 + repRank(rep).loyalty;
      expect(g.member('Bouclidur')!.loyalty).toBeCloseTo(want, 9);
      expect(g.members[0].loyalty).toBeCloseTo(want, 9);
    }
    expect(CONFIG.rep.ranks.map((r) => r.loyalty)).toEqual([-6, -3, 0, 1, 2]);
  });

  it('under 25 they say so, once, and again only after being back over it; a recruit whispers it', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier', { loyalty: 26 })], null, 4, { rep: 5 });
    const r = recruitGame([member('Racinelle', 'heal', 'Druide', { loyalty: 26 })], null, 4);
    r.player.rep = 5;
    chat(g);
    chat(r);
    guildStep(g, 30 * MIN);
    guildStep(r, 30 * MIN);
    const m = g.member('Bouclidur')!;
    expect(m.loyalty).toBeCloseTo(23, 9);
    const said = (l: string, who: string) => g.content.barks.loyaltyWarn.some((b) => l === `${who}${b}`);
    let lines = chat(g);
    expect(lines.filter((l) => said(l, '[Guilde] Bouclidur : '))).toHaveLength(1);
    expect(chat(r).filter((l) => said(l, 'Racinelle te chuchote : '))).toHaveLength(1);
    guildStep(g, MIN);
    expect(chat(g).filter((l) => said(l, '[Guilde] Bouclidur : '))).toHaveLength(0);
    m.loyalty = 30;
    guildStep(g, 20);
    m.loyalty = 20;
    guildStep(g, 20);
    lines = chat(g);
    expect(lines.filter((l) => said(l, '[Guilde] Bouclidur : '))).toHaveLength(1);
  });

  it('under 10, a member, the companion and a recruit leave at their presence toggle', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier', { loyalty: 5 }), member('Lumifoi', 'heal', 'Prêtre', { loyalty: 5 })], 'Lumifoi', 5);
    fightsOnly(g);
    // No rival courts them first (poachStep's clock, which starts at 0): this is the toggle's leave.
    g.player.guild.poachIn = 1e12;
    chat(g);
    g.member('Bouclidur')!.nextToggle = 0;
    g.step();
    expect(g.member('Bouclidur')).toBeUndefined();
    expect(chat(g)).toContain('Bouclidur a quitté la guilde.');
    // The companion goes between two steps, out of the group too.
    runUntil(g, () => g.zone.phase === 'fight');
    g.member('Lumifoi')!.nextToggle = 0;
    runUntil(g, () => !g.member('Lumifoi'));
    expect(['wait', 'rest']).toContain(g.zone.phase);
    expect(g.player.companion).toBeNull();
    expect(g.group.some((x) => x.name === 'Lumifoi')).toBe(false);
    // A recruit, before the charter.
    const f = recruitGame([member('Racinelle', 'heal', 'Druide', { loyalty: 5 })], null, 6);
    f.members[0].nextToggle = 0;
    chat(f);
    f.step();
    expect(f.members).toHaveLength(0);
    expect(chat(f)).toContain('Racinelle ne signera pas ta charte.');
  });

  it('after a run, everyone under 10 leaves; the others stay', () => {
    const { g, r } = inRun(7, [member('Bouclidur', 'tank', 'Guerrier', { loyalty: 5 })]);
    g.player.guild.members.push(member('Absent', 'dps', 'Mage', { loyalty: 8 }), member('Fidèle', 'dps', 'Mage', { loyalty: 50 }));
    r.summary = 'done';
    g.dispatch({ type: 'backToZone' });
    expect(g.members.map((m) => m.name)).toEqual(['Fidèle']);
    expect(g.mode).toBe('zone');
  });

  it('voted out under their eyes: each member there loses loot.loyalty.kicked', () => {
    const { g, r } = inRun(8, [member('Bouclidur', 'tank', 'Guerrier'), member('Lumifoi', 'heal', 'Prêtre')]);
    g.player.guild.members.push(member('Ailleurs', 'dps', 'Mage'));
    r.patience = 35;
    const sword: Item = { name: 'Épée test', quality: 'green', kind: 'sword', slot: 'weapon', use: ['Guerrier'], level: 20, price: 100, stats: [] };
    chat(g);
    spawnRoll(g, sword);
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    simulate(g, CONFIG.loot.vote.startMs + CONFIG.loot.vote.resolveMs + 100);
    expect(r.summary).toBe('kick');
    expect(CONFIG.loot.loyalty.kicked).toBe(-10);
    // Voted out, the hero is Douteux: a few seconds of its drift on top (−3 an hour).
    expect(g.member('Bouclidur')!.loyalty).toBeCloseTo(50, 2);
    expect(g.member('Lumifoi')!.loyalty).toBeCloseTo(50, 2);
    expect(g.member('Ailleurs')!.loyalty).toBeCloseTo(60, 2);
    expect(chat(g)).toContain('[Guilde] Bouclidur, Lumifoi : −10 de loyauté (exclu sous leurs yeux).');
  });
});

describe('members run dungeons on their own', () => {
  const three = () => guildGame([member('Bouclidur', 'tank', 'Guerrier'), member('Lumifoi', 'heal', 'Prêtre'), member('Pyrofou', 'dps', 'Mage')], null, 9);

  it('an idle member leads one of their level with idle members of a level for it', () => {
    const g = three();
    g.guildRunIn = 1;
    chat(g);
    g.step();
    const busy = g.members.filter((m) => m.busy);
    expect(busy).toHaveLength(3);
    const what = busy[0].busy!.what;
    const d = g.content.dungeons.find((x) => x.name === what)!;
    expect(18).toBeGreaterThanOrEqual(d.minLevel - CONFIG.queue.lockMargin);
    expect(18).toBeLessThanOrEqual(d.maxLevel + CONFIG.queue.randomMaxMargin);
    expect(busy.every((m) => m.busy === busy[0].busy)).toBe(true);
    const until = busy[0].busy!.until - g.time;
    expect(until).toBeGreaterThanOrEqual(G.own.runMs[0] - CONFIG.tickMs);
    expect(until).toBeLessThanOrEqual(G.own.runMs[1]);
    expect(chat(g).some((l) => /^\[Guilde\] \S+ : go .+ avec \S+ et \S+, à toute !$/.test(l))).toBe(true);
    expect(g.guildRunIn).toBeGreaterThan(0);
  });

  it('busy members are not queued; the free ones are', () => {
    const g = three();
    for (const n of ['Bouclidur', 'Lumifoi']) g.member(n)!.busy = { until: g.time + 10 * MIN, what: 'Les Mines' };
    g.dispatch({ type: 'startQueue', roles: ['tank'], random: true, dungeons: [] });
    const fromGuild = g.queue!.slots.filter((s) => s.who?.guild).map((s) => s.who!.name);
    expect(fromGuild).toEqual(['Pyrofou']);
  });

  it('its end rolls the dungeon’s real boss tables for the five seats: a member who gets an upgrade wears it (no purple), with one line a group', () => {
    const g = guildGame(Array.from({ length: 40 }, (_, i) => member(`M${i}`, 'dps', 'Mage')), null, 10);
    const dm = dj('dungeon:36');
    const a = { until: g.time + CONFIG.tickMs, what: dm.name };
    const b = { until: g.time + CONFIG.tickMs, what: dm.name };
    g.members.forEach((m, i) => (m.busy = i % 2 ? a : b));
    const was = new Map(g.members.map((m) => [m.name, { ...m.gear }]));
    chat(g);
    g.step();
    expect(g.members.every((m) => !m.busy)).toBe(true);
    const changed = g.members.filter((m) => JSON.stringify(m.gear) !== JSON.stringify(was.get(m.name)));
    expect(changed.length).toBeGreaterThan(0);
    // Only the first own.seats of a group can be reached by a drop (the rest of the five are people the guild doesn't know).
    for (const grp of [0, 1]) {
      const members = g.members.filter((_, i) => i % 2 === grp);
      expect(members.slice(G.own.seats).every((m) => JSON.stringify(m.gear) === JSON.stringify(was.get(m.name)))).toBe(true);
    }
    for (const m of changed) {
      const news = Object.entries(m.gear!).filter(([slot, id]) => was.get(m.name)![slot as keyof typeof m.gear] !== id).map(([, id]) => CONTENT.items[id!]);
      expect(news.every((it) => it.quality !== 'purple')).toBe(true);
      expect(m.gs).toBeGreaterThan(0);
    }
    expect(chat(g).filter((l) => l.endsWith(`${dm.name} nettoyé, gg !`))).toHaveLength(2);
  });

  it('in a dungeon of their own they stay online until it ends (their toggle waits); then they may log off', () => {
    const g = three();
    const m = g.member('Bouclidur')!;
    m.busy = { until: g.time + 2 * MIN, what: 'Les Mines' };
    // Two minutes of toggles due every tick: none fires while the run goes on.
    for (let t = 0; t < 2 * MIN - CONFIG.tickMs; t += CONFIG.tickMs) {
      m.nextToggle = 0;
      g.step();
    }
    expect(m.online).toBe(true);
    expect(m.busy).toBeDefined();
    // The run over, the toggles fire again: at their share, they log off soon.
    for (let i = 0; i < 2000 && m.online; i++) {
      m.nextToggle = 0;
      g.step();
    }
    expect(m.busy).toBeUndefined();
    expect(m.online).toBe(false);
  });

  it('the companion walking with the hero never starts one', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier')], 'Bouclidur', 11);
    g.guildRunIn = 1;
    chat(g);
    g.step();
    expect(g.member('Bouclidur')!.busy).toBeUndefined();
    expect(chat(g).some((l) => l.includes(' : go '))).toBe(false);
  });
});

describe('members level on their own', () => {
  it('the target pace by level (CONFIG.scale.climb)', () => {
    expect([1, 10, 11, 20, 21, 35, 50, 55, 60].map(minutesPerLevel)).toEqual([4, 4, 12, 12, 20, 45, 80, 180, 180]);
    expect(minutesPerLevel(0)).toBe(4);
    expect(minutesPerLevel(70)).toBe(180);
  });

  it('N minutes online give N × pace / the minutes of their level; offline nothing', () => {
    const g = new Game({ content: CONTENT, seed: 12, save: VETERAN });
    g.player.guild.members.push(member('Racinelle', 'heal', 'Druide', { level: 21, pace: 1.2 }), member('Absente', 'dps', 'Mage', { level: 21, online: false }));
    for (let i = 0; i < 10; i++) guildStep(g, MIN);
    expect(g.members[0].xp).toBeCloseTo((10 * 1.2) / 20, 6);
    expect(g.members[1].xp).toBe(0);
  });

  it('a member passes the hero, and stops at 60', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier', { xp: 0.95 }), member('Ancien', 'dps', 'Mage', { level: 59, xp: 0.999, pace: 1.4 })], null, 13);
    chat(g);
    guildStep(g, MIN);
    expect(g.member('Bouclidur')!.level).toBe(19);
    expect(g.member('Ancien')).toMatchObject({ level: 60, xp: 0 });
    expect(chat(g)).toContain('[Guilde] Niveau supérieur : Bouclidur (19), Ancien (60).');
    guildStep(g, MIN);
    expect(g.member('Ancien')).toMatchObject({ level: 60, xp: 0 });
  });

  it('no climb of their own with the hero: walking along, or seated in their run (the others climb on)', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier'), member('Pyrofou', 'dps', 'Mage')], 'Bouclidur', 21);
    expect(g.group.some((x) => x.name === 'Bouclidur')).toBe(true);
    for (let i = 0; i < 10; i++) guildStep(g, MIN);
    expect(g.member('Bouclidur')).toMatchObject({ level: 18, xp: 0 });
    // Away from the hero: 10 minutes at 12 a level.
    const p = g.member('Pyrofou')!;
    expect(p.level + p.xp).toBeCloseTo(18 + 10 / 12, 2);
    const { g: h } = inRun(22, [member('Bouclidur', 'tank', 'Guerrier')]);
    for (let i = 0; i < 10; i++) guildStep(h, MIN);
    expect(h.member('Bouclidur')).toMatchObject({ level: 18, xp: 0 });
  });

  it('a kill gives them its XP at their level: the hero’s at an even one, less over it, nothing once gray to them or at 60', () => {
    const kill = (level: number) => {
      const g = guildGame([member('Bouclidur', 'dps', 'Mage', { level })], 'Bouclidur', 23);
      fightsOnly(g);
      runUntil(g, () => g.zone.phase === 'fight');
      const f = g.zone.fight!;
      // Past the monster's fall (phase `die`): the kill's XP.
      runUntil(g, () => g.zone.phase !== 'fight' && g.zone.phase !== 'die');
      expect(g.player).toMatchObject({ level: 18 });
      const line = chat(g).find((l) => l.includes(f.name) && l.includes('XP')) ?? '';
      return { hero: g.player.xp, pts: g.player.xp * xpToLevel(18), m: g.member('Bouclidur')!, mob: f.level, mobs: f.mobs, line };
    };
    const even = kill(18);
    expect(even.hero).toBeGreaterThan(0);
    expect(even.m.level).toBe(18);
    expect(even.m.xp).toBeCloseTo(even.hero, 9);
    expect(even.line).not.toContain('moitié');
    const over = kill(20);
    expect(over.m.xp).toBeGreaterThan(0);
    expect(over.m.xp).toBeLessThan(over.hero);
    // Shared by the levels (Classic's group XP): the hero's 18 against 18 + 20, not 18 + 18.
    expect([over.mob, over.mobs]).toEqual([even.mob, even.mobs]);
    expect(Math.abs(over.pts - even.pts * (36 / 38))).toBeLessThanOrEqual(1);
    const gray = kill(30);
    expect(conOf(30, gray.mob)).toBe('gray');
    expect(gray.m).toMatchObject({ level: 30, xp: 0 });
    // Gray to the group's highest member: the hero's share (18 / 48) is halved (Classic's rule), and the line says why.
    expect([gray.mob, gray.mobs]).toEqual([even.mob, even.mobs]);
    expect(Math.abs(gray.pts - even.pts * (36 / 48) * CONFIG.levels.grayGroup)).toBeLessThanOrEqual(1);
    expect(gray.line).toContain('XP (moitié : gris pour Bouclidur).');
    expect(kill(60).m).toMatchObject({ level: 60, xp: 0 });
  });

  it('a zone kill is shared like Classic’s: two of a level earn half each, three 1.166 / 3, the hero alone all of it', () => {
    const kill = (companion: string | null) => {
      const g = guildGame([member('Bouclidur', 'dps', 'Mage')], companion, 23);
      fightsOnly(g);
      runUntil(g, () => g.zone.phase === 'fight');
      const f = g.zone.fight!;
      runUntil(g, () => g.zone.phase !== 'fight' && g.zone.phase !== 'die');
      return { pts: g.player.xp * xpToLevel(18), mob: f.mob!.id, level: f.level, mobs: f.mobs };
    };
    const solo = kill(null);
    const duo = kill('Bouclidur');
    expect([duo.mob, duo.level, duo.mobs]).toEqual([solo.mob, solo.level, solo.mobs]);
    expect(Math.abs(duo.pts - solo.pts / 2)).toBeLessThanOrEqual(1);
    expect(duo.pts).toBeGreaterThan(0);
    // The rate by members standing (CMaNGOS xp_in_group_rate), times the hero's level over the sum.
    const rate = CONFIG.zone.xpGroupRate;
    expect([rate[1], rate[2], rate[3]]).toEqual([1, 1, 1.166]);
    const me = { me: true as const };
    expect((rate[3] * xpSplit(18, [me, { level: 18 }, { level: 18 }])) / 3).toBeCloseTo(1.166 / 3, 9);
  });

  it('the group’s highest member standing sees the monster gray, the others not: they earn half (grayTop)', () => {
    const me = { me: true as const, name: 'Toi' };
    const at = (level?: number) => ({ name: `n${level}`, level });
    expect(grayTop(39, [me, at(60)], 39)?.name).toBe('n60');
    // Not gray to the highest: whole.
    expect(grayTop(39, [me, at(45)], 39)).toBeNull();
    expect(grayTop(18, [me, at(), at(18)], 18)).toBeNull();
    // Gray to everyone: nobody earns anything anyway.
    expect(grayTop(50, [me, at(60)], 20)).toBeNull();
    // The hero over a stranger without a level (at the hero's): nobody else to halve.
    expect(grayTop(30, [me, at()], 15)).toBeNull();
    // The hero the highest: their partner earns half.
    expect(grayTop(45, [me, at(39)], 35)?.name).toBe('Toi');
  });

  it('a quest gives them its XP at their level: what it is still worth to them', () => {
    const turnIn = (level: number) => {
      const g = guildGame([member('Bouclidur', 'dps', 'Mage', { level })], 'Bouclidur', 25);
      const zd = g.zoneDef();
      const target = zd.mobs.find((m) => (m.rank ?? 'normal') === 'normal' && m.level[0] <= 18 && m.level[1] >= 18)!;
      const def = asKill(zd.quests[0], target.id);
      onlyQuest(g, def);
      const plan: QuestPlan = planQuest(g, def);
      const fights: OutingNode[] = Array.from({ length: 7 }, () => ({ kind: 'fight' }));
      Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'quest', plan }, ...fights], outing: 0, task: null, phase: 'wait', t: 0, event: null });
      runUntil(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin');
      const m = g.member('Bouclidur')!;
      const was = { hero: g.player.xp, m: m.xp };
      const pts = { hero: questXp(g, plan), m: questXp(g, plan, g.zone.outing, level) };
      expect(g.dispatch({ type: 'completeQuest' })).toBe(true);
      return { hero: g.player.xp - was.hero, m: m.xp - was.m, pts };
    };
    const even = turnIn(18);
    expect(even.hero).toBeGreaterThan(0);
    expect(even.m).toBeCloseTo(even.hero, 9);
    const over = turnIn(30);
    expect(over.pts.m).toBeLessThan(over.pts.hero);
    expect(over.m).toBeCloseTo(over.pts.m / xpToLevel(30), 9);
  });

  it('a run’s pack gives them its XP at their level, split by the group’s levels; gray to them nothing', () => {
    const pack = (level: number) => {
      const { g, r } = inRun(24, [member('Bouclidur', 'tank', 'Guerrier', { level })]);
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      const n = r.fight!.node;
      // (The XP pays the creatures the pull brought, and a stronger group pulls more of them: the points are told per creature.)
      const pulled = r.fight!.counts!.reduce((a, b) => a + b, 0);
      n.left = [...r.fight!.taken!];
      runUntil(g, () => r.mode !== 'fight');
      expect(n.cleared).toBe(true);
      return { hero: g.player.xp, pts: (g.player.xp * xpToLevel(18)) / pulled, m: g.member('Bouclidur')!, level: nodeLevel(n), lines: chat(g) };
    };
    const even = pack(18);
    expect(even.hero).toBeGreaterThan(0);
    expect(even.m.xp).toBeCloseTo(even.hero, 9);
    const gray = pack(30);
    expect(conOf(30, gray.level)).toBe('gray');
    expect(gray.m).toMatchObject({ level: 30, xp: 0 });
    // The hero's share is split by the 30's level (90/102), then halved: the pack is gray to the 30.
    expect(Math.abs(gray.pts - even.pts * (90 / 102) * CONFIG.levels.grayGroup)).toBeLessThanOrEqual(1);
    expect(gray.lines.some((l) => l.endsWith('XP (moitié : gris pour Bouclidur).'))).toBe(true);
  });

  it('their level weighs on a zone fight: their unit is at their own level, stronger over the hero’s and weaker under it', () => {
    // The fights are the engine's: the member's unit is built at their level (no factor), from the dump's tables.
    const unit = (level: number) => {
      const g = guildGame([member('Bouclidur', 'dps', 'Mage', { level })], 'Bouclidur', 14);
      fightsOnly(g);
      runUntil(g, () => g.zone.phase === 'fight');
      return g.zone.fight!.combat.units.get('m:Bouclidur')!;
    };
    const even = unit(18);
    expect(even.level).toBe(18);
    expect(unit(23).level).toBe(23);
    expect(unit(23).stats.hpMax).toBeGreaterThan(even.stats.hpMax);
    expect(unit(13).stats.hpMax).toBeLessThan(even.stats.hpMax);
    expect(unit(30).level).toBe(30);
  });

  it('and on a run’s fight', () => {
    const unit = (level: number) => {
      const { g, r } = inRun(15, [member('Bouclidur', 'tank', 'Guerrier', { level })]);
      r.mode = 'move';
      runUntil(g, () => r.mode === 'fight');
      return r.fight!.combat.units.get('m:Bouclidur')!;
    };
    const even = unit(18);
    expect(even.level).toBe(18);
    expect(unit(23).level).toBe(23);
    expect(unit(23).stats.hpMax).toBeGreaterThan(even.stats.hpMax);
    expect(unit(13).stats.hpMax).toBeLessThan(even.stats.hpMax);
  });

    it('the dungeon’s XP is split by the group’s levels (WoW’s rule), said as the run starts', () => {
    expect(xpSplit(18, [{ me: true }, { level: 60 }, {}, {}, {}])).toBeCloseTo(90 / 132, 9);
    expect(xpSplit(18, [{ me: true }, { level: 18 }, {}])).toBe(1);
    expect(xpSplit(18, [{ me: true }, { level: 13 }])).toBeCloseTo(36 / 31, 9);
    // The Deadmines (16-21) are gray to a 60 and to a 30: half of the split, for every fight.
    const { g } = inRun(16, [member('Ancien', 'tank', 'Guerrier', { level: 60 })]);
    expect(chat(g)).toContain('Ancien est niveau 60 : l’XP du donjon est partagée par niveau, puis divisée par deux : ses monstres sont gris pour Ancien (−66 %).');
    const thirty = inRun(16, [member('Ancien', 'tank', 'Guerrier', { level: 30 })]);
    expect(chat(thirty.g)).toContain('Ancien est niveau 30 : l’XP du donjon est partagée par niveau, puis divisée par deux : ses monstres sont gris pour Ancien (−56 %).');
    // To a 27, only its monsters up to 20: the split alone is counted.
    const some = inRun(16, [member('Ancien', 'tank', 'Guerrier', { level: 27 })]);
    expect(chat(some.g)).toContain('Ancien est niveau 27 : l’XP du donjon est partagée par niveau, et divisée par deux sur les monstres gris pour Ancien (−9 %).');
    // An even group says nothing.
    const even = inRun(16, [member('Bouclidur', 'tank', 'Guerrier')]);
    expect(chat(even.g).some((l) => l.includes('partagée par niveau'))).toBe(false);
  });

  it('the queue takes those of a level for it (none under its floor), the closest to the hero’s first', () => {
    const g = guildGame([
      member('Bas', 'tank', 'Guerrier', { level: 12 }),
      member('Haut', 'tank', 'Guerrier', { level: 30 }),
      member('Proche', 'tank', 'Guerrier', { level: 19 }),
      member('Ancien', 'dps', 'Mage', { level: 40 }),
      member('Pareil', 'dps', 'Mage', { level: 18 }),
      member('Moyen', 'dps', 'Mage', { level: 25 }),
    ], null, 17);
    expect(guildFloor(g, { random: true })).toBe(18 - G.levelBehind);
    const list: DungeonDef[] = [dj('dungeon:43'), dj('dungeon:36')];
    expect(guildFloor(g, { random: false, list })).toBe(Math.min(list[0].minLevel, list[1].minLevel) - CONFIG.queue.lockMargin);
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: true, dungeons: [] });
    const names = g.queue!.slots.filter((s) => s.who?.guild).map((s) => s.who!.name).sort();
    // Four places, two DPS seats left by the hero and a tank's: the nearest levels; the level 12 is under the floor.
    expect(names).toEqual(['Moyen', 'Pareil', 'Proche']);
  });

  it('a member doesn’t come to a dungeon under their level (every monster gray to them), and passes when one is proposed', () => {
    const dm = dj('dungeon:36');
    expect(outgrown(18, dm)).toBe(false);
    expect(outgrown(40, dm)).toBe(true);
    const g = guildGame([member('Vieux', 'tank', 'Guerrier', { level: 40 }), member('Jeune', 'heal', 'Prêtre', { level: 18 })], null, 3, { level: 40 });
    expect(joins(g, g.member('Vieux')!, { random: false, list: [dm] })).toBe(false);
    g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [dm.id] });
    expect(g.queue!.slots.filter((s) => s.who?.guild).map((s) => s.who!.name)).toEqual(['Jeune']);
    // Seated at 18, at 40 by the proposal: they pass, and their place goes back to the finder.
    g.member('Jeune')!.level = 40;
    chat(g);
    runUntil(g, () => g.queue!.slots.every((s) => !s.who?.guild), 30 * MIN);
    expect(chat(g)).toContain(`[Guilde] Jeune : ${dm.name} ? Plus rien à y gagner à mon niveau, je passe.`);
    expect(g.queue!.phase).toBe('queue');
  });

  it('the finder’s strangers are of the dungeon’s level: the hero’s in its range, across it for a hero over it', () => {
    const dm = dj('dungeon:36');
    const strangers = (level: number) => {
      const g = guildGame([], null, 5, { level });
      g.dispatch({ type: 'startQueue', roles: ['dps'], random: false, dungeons: [dm.id] });
      runUntil(g, () => g.queue?.phase === 'prop', 30 * MIN);
      return g.queue!.slots.filter((s) => !s.who!.me).map((s) => s.who!.level!);
    };
    expect(strangers(18)).toEqual([18, 18, 18, 18]);
    const over = strangers(60);
    for (const l of over) expect(l).toBeGreaterThanOrEqual(dm.minLevel), expect(l).toBeLessThanOrEqual(dm.maxLevel);
    const g = guildGame([], null, 5, { level: 1 });
    expect(strangerLevel(g, new Rng(1), dm)).toBe(dm.minLevel);
  });
});

describe('the guild in the save', () => {
  it('pace round-trips and is sanitized (1 when missing, 0.5 to 1.5, two decimals); a level is 60 at most; a dungeon of their own is not saved', () => {
    const g = guildGame([member('Bouclidur', 'tank', 'Guerrier', { pace: 1.23 })]);
    g.member('Bouclidur')!.busy = { until: 999, what: 'Les Mines' };
    g.member('Bouclidur')!.warned = true;
    const s = toSave(g.player);
    expect(JSON.stringify(s)).not.toMatch(/busy|warned|Les Mines/);
    const back = sanitizeV4(JSON.parse(JSON.stringify(s)), defaultSave(CONTENT));
    expect(back.guild.members[0].pace).toBe(1.23);
    expect(createPlayer(CONTENT, back).guild.members[0].pace).toBe(1.23);
    const d = defaultSave(CONTENT);
    const raw = (over: Record<string, unknown>) => ({ name: 'A', cls: 'Mage', role: 'dps', level: 20, loyalty: 50, ...over });
    const t = sanitizeV4({ ...d, guild: { name: 'G', members: [raw({}), raw({ name: 'B', pace: 3 }), raw({ name: 'C', pace: 0.1 }), raw({ name: 'D', pace: 1.234 }), raw({ name: 'E', level: 75 })] } }, d);
    expect(t.guild.members.map((m) => m.pace)).toEqual([1, 1.5, 0.5, 1.23, 1]);
    expect(t.guild.members[4].level).toBe(CONFIG.levels.max);
  });
});

describe('determinism', () => {
  it('a 30-minute session with a twenty-member guild (toggles, own runs and climb, the queue) replays exactly', () => {
    const roles: Array<[Role, ClassId]> = [['tank', 'Guerrier'], ['heal', 'Prêtre'], ['dps', 'Mage'], ['dps', 'Voleur'], ['dps', 'Chasseur']];
    const members = Array.from({ length: 20 }, (_, i) => member(`Membre${i}`, roles[i % 5][0], roles[i % 5][1], { level: 15 + (i % 10), pace: Math.round((0.6 + 0.04 * i) * 100) / 100 }));
    const save = { ...VETERAN, rep: 30, companion: 'Membre0', guild: { ...VETERAN.guild, founded: true, tier: 1, places: 2, members: members.map(saved) } };
    const live = new Game({ content: CONTENT, seed: 31, save });
    simulate(live, 30 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] }, rolls: 'fair' });
    const lines = chat(live);
    expect(lines.some((l) => /s’est (dé)?connecté/.test(l))).toBe(true);
    expect(lines.some((l) => / : go .+, à toute !$/.test(l))).toBe(true);
    const was = new Map(members.map((m) => [m.name, m.level]));
    expect(live.members.some((m) => m.xp > 0 || m.level > (was.get(m.name) ?? 99))).toBe(true);
    const again = replay({ seed: 31, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});
