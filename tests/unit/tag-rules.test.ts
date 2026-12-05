import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT, dj, openDoors } from './helpers/content.ts';
import { crushRun, easyDungeon } from './helpers/fight.ts';
import { dollOf } from './helpers/gear.ts';
import { assertContent } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { guildStep, joinGuild, knowMember, leaveFloor, disloyal, memberLeftRun, onlineShare, runFailed } from '../../src/sim/guild.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { rollsStep, spawnRoll } from '../../src/sim/loot.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { pvpMasteryOf } from '../../src/sim/mastery.ts';
import { defaultSave, ME } from '../../src/sim/player.ts';
import { backToZone, createRun, ragequit, startFight, type Run } from '../../src/sim/run.ts';
import type { GuildMember, Item, Mate, Role, Trait } from '../../src/sim/types.ts';

/*
 * The tags that act (phase 3): in a dungeon run (the tryharder's and the quitter's leaving, the ragequit, the greedy Need, the toxic
 * wipe, the laggy disconnection, the boss that shows the play tags) and in the guild's life (loyal, hopper, casual, no-life, what
 * a member who leaves a run costs). The chances are read from CONFIG.tags.rules and set to 1 where a test wants the leaving.
 * The unchanged stream of a run without them is in tags.test.ts.
 */

const MIN = 60_000;
const D = CONFIG.dungeon;
const R = CONFIG.tags.rules;
const DEADMINES = dj('dungeon:36');
const EASY = assertContent(easyDungeon(CONTENT, DEADMINES.id));
const saved = { tryhard: R.tryhard.leaveOnWipe, quitter: R.quitter.leaveOnWipe, ragequit: R.ragequit.leaveOnLostNeed };
afterEach(() => {
  R.tryhard.leaveOnWipe = saved.tryhard;
  R.quitter.leaveOnWipe = saved.quitter;
  R.ragequit.leaveOnLostNeed = saved.ragequit;
});

type Spec = { name?: string; role: Role; traits?: Trait[]; guild?: boolean };

/** A run of the Deadmines of a level-18 hero and the given teammates (clean strangers, or members of the guild), `chat` its lines. */
function runOf(specs: readonly Spec[], seed = 1, content = CONTENT): { g: Game; r: Run; mates: Mate[] } {
  const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', cls: 'Paladin', role: 'dps' as Role, equipment: dollOf(CONTENT, 'Paladin', 18, 'green', 'dps') };
  const g = new Game({ content, seed, save });
  const mates = [meMate(g, 'dps')];
  specs.forEach((s, i) => {
    const m = newMember(g, g.rng.queue, s.role, true);
    m.level = 18;
    if (s.name) m.name = s.name;
    m.traits = [...(s.traits ?? [])];
    if (s.guild) {
      m.guild = true;
      Object.assign(g.player.guild, { founded: true });
      g.player.guild.members.push({ name: m.name, cls: m.cls, race: m.race, gender: m.gender, role: m.role, level: 18, loyalty: 60, gs: 0, xp: 0, traits: [...m.traits], known: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
    }
    mates.push(m);
    void i;
  });
  g.run = createRun(g, DEADMINES, 700 + seed, mates, false);
  g.run.incidents = [];
  g.mode = 'dungeon';
  return { g, r: g.run, mates };
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const member = (g: Game, name: string): GuildMember => g.member(name)!;

/** Everyone full and rested, the run in its rest after a wipe, `chance` recording the draws of the run's stream (answering `answer`). */
function rested(g: Game, r: Run, answer = true): number[] {
  const drawn: number[] = [];
  const real = r.rng.chance.bind(r.rng);
  r.rng.chance = (p: number) => {
    drawn.push(p);
    return answer ? real(1) : real(0);
  };
  for (const m of r.mates) m.hp = m.mana = 100;
  r.att = 1;
  r.i = r.map.route.findIndex((n) => n.t === 'pack');
  r.mode = 'rest';
  r.t = 0;
  g.takeEvents();
  g.step();
  return drawn;
}

describe('a tryharder after a wipe', () => {
  it('may leave the dungeon at leaveOnWipe: the tag is learned, a bark, a stranger takes the seat after a wait', () => {
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'heal' }, { role: 'dps', traits: ['tryhard'], name: 'Chronomètre' }]);
    const drawn = rested(g, r);
    expect(drawn).toEqual([R.tryhard.leaveOnWipe]);
    const tryhard = mates[3];
    expect(tryhard.gone).toBe(true);
    expect(tryhard.known).toContain('tryhard');
    expect(r.mode).toBe('wait');
    expect(r.waitDur).toBe(D.quitter.waitMs);
    expect(r.replacements).toHaveLength(1);
    const lines = chat(g);
    expect(lines).toContain('Chronomètre joue pour le chrono : tryharder.');
    expect(lines.some((l) => CONTENT.barks.tryhardLeaves.some((b) => l === `[Groupe] Chronomètre : ${b}`))).toBe(true);
    expect(lines).toContain('Chronomètre a quitté le groupe.');
  });

  it('stays when the roll fails, and when a loyal or a casual one: no draw for them', () => {
    const a = runOf([{ role: 'tank' }, { role: 'dps', traits: ['tryhard'] }]);
    expect(rested(a.g, a.r, false)).toEqual([R.tryhard.leaveOnWipe]);
    expect(a.r.mode).toBe('fight');
    expect(a.mates[2].gone).toBeFalsy();
    for (const stay of ['loyal', 'casual'] as const) {
      const b = runOf([{ role: 'tank' }, { role: 'dps', traits: ['tryhard', stay] }]);
      expect(rested(b.g, b.r)).toEqual([]);
      expect(b.r.mode).toBe('fight');
    }
  });

  it('a guild member leaves at memberLeaveK of the chance and loses leaveRunLoyalty through memberLeftRun', () => {
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'dps', traits: ['tryhard'], name: 'Lucide', guild: true }]);
    const before = member(g, 'Lucide').loyalty;
    expect(rested(g, r)).toEqual([R.tryhard.leaveOnWipe * CONFIG.tags.memberLeaveK]);
    expect(mates[2].gone).toBe(true);
    expect(member(g, 'Lucide').loyalty).toBe(before + CONFIG.guild.leaveRunLoyalty);
    // The member's saved record keeps what the player saw.
    expect(member(g, 'Lucide').known).toContain('tryhard');
    expect(r.replacements).toHaveLength(1);
  });

  it('at most one person leaves per wipe: the quitter tank first, else the first tryharder whose roll succeeds', () => {
    const q = runOf([{ role: 'tank', traits: ['quitter'], name: 'Fuyard' }, { role: 'dps', traits: ['tryhard'] }, { role: 'dps', traits: ['tryhard'] }]);
    const drawnQ = rested(q.g, q.r);
    expect(drawnQ).toEqual([R.quitter.leaveOnWipe]);
    expect(q.mates.filter((m) => m.gone)).toHaveLength(1);
    expect(q.mates[1].gone).toBe(true);
    const t = runOf([{ role: 'tank' }, { role: 'dps', traits: ['tryhard'] }, { role: 'dps', traits: ['tryhard'] }]);
    expect(rested(t.g, t.r)).toEqual([R.tryhard.leaveOnWipe]);
    expect(t.mates.filter((m) => m.gone)).toHaveLength(1);
    expect(t.mates[2].gone).toBe(true);
  });

  it('the quitter’s chance is CONFIG.tags.rules.quitter.leaveOnWipe, a member’s half of it, and a loyal quitter stays', () => {
    const a = runOf([{ role: 'tank', traits: ['quitter'] }]);
    expect(rested(a.g, a.r, false)).toEqual([0.55]);
    const m = runOf([{ role: 'tank', traits: ['quitter'], guild: true, name: 'Vieux' }]);
    expect(rested(m.g, m.r, false)).toEqual([0.55 * CONFIG.tags.memberLeaveK]);
    const l = runOf([{ role: 'tank', traits: ['quitter', 'loyal'] }]);
    expect(rested(l.g, l.r)).toEqual([]);
    expect('chance' in D.quitter).toBe(false);
  });
});

describe('a ragequitter who loses a roll', () => {
  /** A roll of an item the two Needed (the ragequitter and a stranger), settled; the loser is who the seed made it. */
  function lost(seed: number, extra: Trait[] = [], guild = false) {
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'dps', traits: ['ragequit', ...extra], name: 'Claqueur', guild }, { role: 'dps', name: 'Gagnant' }], seed);
    const paladin = mates.filter((m) => m.role !== 'dps' || !m.me);
    void paladin;
    const it: Item = { id: 'item:1', name: 'Épée test', quality: 'blue', kind: 'sword', slot: 'weapon', hand: 'one', use: mates.map((m) => m.cls), level: 18, price: 100, stats: [{ stat: 'Force', v: 40 }, { stat: 'Agilité', v: 40 }, { stat: 'Intelligence', v: 40 }, { stat: 'Endurance', v: 30 }], combat: { sp: 60, healing: 80, ap: 80 }, dmg: { min: 60, max: 100, speed: 2 } };
    spawnRoll(g, it);
    const roll = g.rolls[0];
    roll.plan = [];
    for (const m of r.mates) roll.choices[m.name] = m.name === ME ? 'pass' : m.name === 'Claqueur' || m.name === 'Gagnant' ? 'need' : 'pass';
    const drawn: number[] = [];
    const real = r.rng.chance.bind(r.rng);
    r.rng.chance = (p) => (drawn.push(p), real(1));
    g.takeEvents();
    rollsStep(g, 0);
    return { g, r, roll, mates, drawn, rager: mates[2] };
  }

  it('may leave the dungeon at leaveOnLostNeed (the loser only), with a bark and the tag learned', () => {
    let seen = false;
    for (let seed = 1; seed <= 20 && !seen; seed++) {
      const x = lost(seed);
      if (x.roll.winner === 'Claqueur') {
        expect(x.rager.gone).toBeFalsy();
        continue;
      }
      seen = true;
      expect(x.drawn.filter((p) => p === R.ragequit.leaveOnLostNeed)).toHaveLength(1);
      expect(x.rager.gone).toBe(true);
      expect(x.rager.known).toContain('ragequit');
      const lines = chat(x.g);
      expect(lines).toContain('Claqueur part en claquant la porte : ragequitter.');
      expect(lines.some((l) => CONTENT.barks.ragequitLeaves.some((b) => l === `[Groupe] Claqueur : ${b}`))).toBe(true);
      expect(x.r.replacements).toHaveLength(1);
    }
    expect(seen).toBe(true);
  });

  it('a loyal one never does (no draw), a member leaves at memberLeaveK of the chance', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const x = lost(seed, ['loyal']);
      expect(x.drawn.filter((p) => p === R.ragequit.leaveOnLostNeed)).toHaveLength(0);
      expect(x.rager.gone).toBeFalsy();
    }
    let seen = false;
    for (let seed = 1; seed <= 20 && !seen; seed++) {
      const x = lost(seed, [], true);
      if (x.roll.winner === 'Claqueur') continue;
      seen = true;
      expect(x.drawn.filter((p) => p === R.ragequit.leaveOnLostNeed * CONFIG.tags.memberLeaveK)).toHaveLength(1);
      expect(member(x.g, 'Claqueur').loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty + CONFIG.loot.loyalty.leftNeeded);
    }
    expect(seen).toBe(true);
  });
});

describe('a greedy one', () => {
  const sword = (use: string[]): Item => ({ id: 'item:2', name: 'Lame test', quality: 'green', kind: 'sword', slot: 'weapon', hand: 'one', use, level: 10, price: 100, stats: [{ stat: 'Force', v: 3 }] });

  it('Needs any item their class can wear, and the player learns it; never one they can’t', () => {
    // A healer of the group (whose role has no use for a sword) is greedy: the Need comes anyway.
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'heal', traits: ['greedy'], name: 'Gratteux' }]);
    const heal = mates[2];
    spawnRoll(g, sword([heal.cls]));
    const pl = g.rolls[0].plan.find((p) => p.name === 'Gratteux')!;
    expect(pl.greedy).toBe(true);
    expect(pl.usable).toBe(true);
    // (The draw that Needs whatever their mastery: a piece that is no upgrade is Needed only as often as they know no better, loot.ts.)
    pl.u = 0;
    g.rolls[0].t = pl.at;
    g.takeEvents();
    rollsStep(g, 0);
    expect(g.rolls[0].choices.Gratteux).toBe('need');
    expect(heal.known).toContain('greedy');
    expect(chat(g)).toContain('Gratteux jette Besoin sur tout ce qu’il peut porter : gratteur.');
    // An item their class can't wear stays the ninja's: they don't Need it.
    spawnRoll(g, sword(['Guerrier'].filter((c) => c !== heal.cls)));
    const other = g.rolls[1].plan.find((p) => p.name === 'Gratteux')!;
    expect(other.usable).toBe(false);
    void r;
  });
});

describe('a toxic one at a wipe', () => {
  it('costs the dungeon’s patience, each member present loyalty, and says a line', () => {
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'heal', guild: true, name: 'Doux' }, { role: 'dps', traits: ['toxic'], name: 'Vipère' }]);
    const p0 = r.patience;
    const l0 = member(g, 'Doux').loyalty;
    let crushed: object | null = null;
    for (let t = 0; t < 10 * MIN && r.wipes === 0; t += CONFIG.tickMs) {
      g.step();
      if (r.mode === 'fight' && r.fight !== crushed) {
        crushed = r.fight;
        crushRun(g);
      }
    }
    expect(r.wipes).toBe(1);
    // (The wipe's own costs aside, the toxic one's is the rule's.)
    expect(r.patience).toBe(p0 + R.toxic.wipePatience!);
    expect(member(g, 'Doux').loyalty).toBe(l0 + R.toxic.wipeLoyalty!);
    expect(mates[3].known).toContain('toxic');
    const lines = chat(g);
    expect(lines).toContain('Vipère cherche un coupable : toxique.');
    void lines;
  });
});

describe('a laggy one', () => {
  it('is the one the disconnection picks, whatever the draw, and the stream still draws', () => {
    const { g, r, mates } = runOf([{ role: 'tank' }, { role: 'heal' }, { role: 'dps', traits: ['laggy'], name: 'Gelé' }, { role: 'dps' }], 3);
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    r.incidents = [{ at: boss, inc: 'dc', played: false }];
    r.i = boss - 1;
    r.mode = 'move';
    for (let t = 0; t < 10 * MIN && (r.mode as string) !== 'fight'; t += CONFIG.tickMs) g.step();
    expect(r.fight!.inc).toBe('dc');
    expect(r.fight!.who).toBe(mates[3]);
    expect(mates[3].known).toContain('laggy');
    expect(chat(g)).toContain('Gelé a encore gelé : lagueur.');
  });
});

describe('a boss killed together', () => {
  it('shows each teammate’s play tags, one dim line a teammate, and writes them on a member’s record', () => {
    const { g, r, mates } = runOf([{ role: 'tank', traits: ['noob', 'tunnel'], name: 'Novice' }, { role: 'heal', traits: ['mentor'], name: 'Sage', guild: true }, { role: 'dps', name: 'Muet' }], 2, EASY);
    const boss = r.map.route.findIndex((n) => n.t === 'boss');
    r.i = boss - 1;
    r.mode = 'move';
    g.takeEvents();
    for (let t = 0; t < 20 * MIN && !r.map.route[boss].cleared; t += CONFIG.tickMs) {
      g.step();
      for (const roll of g.rolls) if (!roll.choices[ME]) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
    }
    expect(r.map.route[boss].cleared).toBe(true);
    const lines = chat(g);
    expect(lines).toContain('Novice découvre encore ses sorts : noob. Novice ne regarde que le compteur de dégâts : tunnel vision.');
    expect(lines).toContain('Sage explique le combat aux autres : pédagogue.');
    expect(mates[2].known).toContain('mentor');
    expect(member(g, 'Sage').known).toContain('mentor');
    expect(lines.filter((l) => l.includes('Muet'))).toHaveLength(0);
  });
});

describe('failed runs and the hopper', () => {
  it('a dungeon the group gives up costs a hopper of the guild failLoyalty, seen the first time', () => {
    const { g, r } = runOf([{ role: 'tank' }, { role: 'dps', traits: ['hopper'], name: 'Passant', guild: true }]);
    member(g, 'Passant').known = [];
    const l0 = member(g, 'Passant').loyalty;
    let crushed: object | null = null;
    for (let t = 0; t < 30 * MIN && !r.summary; t += CONFIG.tickMs) {
      g.step();
      if (r.mode === 'fight' && r.fight !== crushed) {
        crushed = r.fight;
        crushRun(g);
      }
    }
    expect(r.summary).toBe('gaveUp');
    expect(member(g, 'Passant').loyalty).toBe(l0 + R.hopper.failLoyalty!);
    expect(member(g, 'Passant').known).toContain('hopper');
    expect(chat(g)).toContain('[Guilde] Passant va où tombe le butin : mercenaire.');
  });

  it('leaves the guild under leaveBelow (25), not the ordinary 10; says yes joinK times as easily', () => {
    const a: Pick<GuildMember, 'traits' | 'loyalty'> = { traits: ['hopper'], loyalty: 20 };
    expect(leaveFloor(a)).toBe(25);
    expect(disloyal(a)).toBe(true);
    expect(disloyal({ traits: [], loyalty: 20 })).toBe(false);
    expect(disloyal({ traits: [], loyalty: 9 })).toBe(true);
    expect(disloyal({ traits: ['loyal'], loyalty: 0 })).toBe(false);
    expect(disloyal({ traits: ['hopper', 'loyal'], loyalty: 0 })).toBe(false);
  });

  it('the recruit chance of a hopper is joinK times the others’ (in a dungeon’s summary and on the road)', () => {
    const asked = (traits: Trait[]): number[] => {
      const { g, r } = runOf([{ role: 'tank', traits, name: 'Candidat' }]);
      g.player.rep = 40;
      Object.assign(g.player.guild, { founded: true });
      r.summary = 'done';
      const drawn: number[] = [];
      const real = r.rng.chance.bind(r.rng);
      r.rng.chance = (p) => (drawn.push(p), real(p));
      g.dispatch({ type: 'recruitMate', name: 'Candidat' });
      return drawn;
    };
    const [plain] = asked([]);
    const [hop] = asked(['hopper']);
    expect(hop).toBeCloseTo(Math.min(plain * R.hopper.joinK!, CONFIG.guild.recruit.max), 10);
    expect(hop).toBeGreaterThan(plain);
  });
});

describe('the guild’s life', () => {
  function guildOf(traits: Trait[], loyalty = 60): { g: Game; m: GuildMember } {
    const g = new Game({ content: CONTENT, seed: 5, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
    Object.assign(g.player.guild, { founded: true });
    const m: GuildMember = { name: 'Fidèle', cls: 'Guerrier', race: 'humain', gender: 'm', role: 'tank', level: 18, loyalty, gs: 0, xp: 0, traits, known: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 };
    g.player.guild.members.push(m);
    return { g, m };
  }

  it('casual is online half as often and a no-life one 1.6 times', () => {
    const base = onlineShare(guildOf([]).g, guildOf([]).m);
    const c = guildOf(['casual']);
    const n = guildOf(['nolife']);
    expect(onlineShare(c.g, c.m)).toBeCloseTo(Math.max(CONFIG.guild.onlineShare.min, base * R.casual.online!), 10);
    expect(onlineShare(n.g, n.m)).toBeCloseTo(Math.min(CONFIG.guild.onlineShare.max, base * R.nolife.online!), 10);
    expect(onlineShare(c.g, c.m)).toBeLessThan(base);
    expect(onlineShare(n.g, n.m)).toBeGreaterThan(base);
  });

  it('casual and no-life are seen at joining', () => {
    const g = new Game({ content: CONTENT, seed: 6, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
    Object.assign(g.player.guild, { founded: true });
    const mate = newMember(g, g.rng.queue, 'dps', true);
    mate.traits = ['casual', 'noob', 'toxic'];
    expect(joinGuild(g, mate, false)).toBe(true);
    const gm = g.members[0];
    expect(gm.known).toContain('casual');
    expect(gm.known).not.toContain('noob');
    expect(gm.known).not.toContain('toxic');
  });

  it('a loyal one’s loyalty does not drift down with a bad name, and the first time it is seen; others drift', () => {
    const l = guildOf(['loyal']);
    const o = guildOf([]);
    for (const x of [l, o]) x.g.player.rep = 0;
    expect(CONFIG.rep.ranks[0].loyalty).toBeLessThan(0);
    for (let i = 0; i < 600; i++) {
      guildStep(l.g, 6000);
      guildStep(o.g, 6000);
      l.m.nextToggle = o.m.nextToggle = 1e12;
    }
    expect(l.m.loyalty).toBe(60);
    expect(o.m.loyalty).toBeLessThan(60);
    expect(l.m.known).toContain('loyal');
    expect(chat(l.g).filter((x) => x === '[Guilde] Fidèle reste quoi qu’il arrive : fidèle.')).toHaveLength(1);
  });

  it('a loyal one never leaves the guild on their own, even at 0; a hopper leaves under 25 after a run', () => {
    const l = guildOf(['loyal'], 0);
    const h = guildOf(['hopper'], 20);
    const p = guildOf([], 20);
    for (const x of [l, h, p]) {
      x.g.run = createRun(x.g, DEADMINES, 1, [meMate(x.g, 'dps')], false);
      x.g.mode = 'dungeon';
      backToZone(x.g);
    }
    expect(l.g.members).toHaveLength(1);
    expect(h.g.members).toHaveLength(0);
    expect(p.g.members).toHaveLength(1);
  });

  it('knowMember writes the discovery on the record once, memberLeftRun costs leaveRunLoyalty, runFailed hits only hoppers', () => {
    const { g, m } = guildOf(['tryhard', 'loyal']);
    g.takeEvents();
    expect(knowMember(g, m, 'tryhard')).toBe(true);
    expect(knowMember(g, m, 'tryhard')).toBe(false);
    expect(knowMember(g, m, 'hopper')).toBe(false);
    expect(m.known).toEqual(['tryhard']);
    expect(chat(g)).toEqual(['[Guilde] Fidèle joue pour le chrono : tryharder.']);
    memberLeftRun(g, m);
    expect(m.loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty);
    const mate: Mate = { name: 'Fidèle', cls: 'Guerrier', race: 'humain', gender: 'm', role: 'tank', traits: ['tryhard'], known: [], hp: 100, mana: 100, guild: true };
    runFailed(g, [mate]);
    expect(m.loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty);
  });
});

describe('determinism with the tags', () => {
  it('a session with a tryharder who leaves replays to the same fingerprint', () => {
    const run = (): Game => {
      const { g, r } = runOf([{ role: 'tank' }, { role: 'heal' }, { role: 'dps', traits: ['tryhard', 'toxic'] }, { role: 'dps', traits: ['laggy'] }], 8);
      R.tryhard.leaveOnWipe = 1;
      let crushed: object | null = null;
      for (let t = 0; t < 40 * MIN && !r.summary; t += CONFIG.tickMs) {
        g.step();
        if (r.mode === 'fight' && r.fight !== crushed) {
          crushed = r.fight;
          if (r.wipes < 2) crushRun(g);
        }
        for (const roll of g.rolls) if (!roll.choices[ME]) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
      }
      return g;
    };
    const a = run();
    const b = run();
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(a.run!.mates.some((m) => m.gone) || a.run!.replacements.length > 0 || a.run!.wipes > 0).toBe(true);
    void replay;
    void simulate;
    void startFight;
  });
});

describe('in a raid', () => {
  /** A guild of 39 at 60 whose DPS are all tryharders, in a raid of Molten Core, everyone rested after a wipe. */
  function raidNight(traits: Trait[] = ['tryhard']) {
    const g = new Game({ seed: 3, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
    g.player.role = 'dps';
    g.refreshHero();
    Object.assign(g.player.guild, { founded: true, tier: 3 });
    for (let i = 0; i < 39; i++) {
      const role: Role = i < 4 ? 'tank' : i < 14 ? 'heal' : 'dps';
      const cls = role === 'tank' ? 'Guerrier' : role === 'heal' ? 'Prêtre' : 'Mage';
      g.player.guild.members.push({ name: `M${String(i).padStart(2, '0')}`, cls, race: 'humain', gender: 'm', role, level: 60, loyalty: 60, gs: 3000, xp: 0, traits: role === 'dps' ? [...traits] : [], known: [], dkp: 0, pace: 1, online: true, nextToggle: 1e12 });
    }
    g.settings.invitePolicy = 'none';
    openDoors(g);
    expect(g.dispatch({ type: 'startRaid', raidId: 'raid:409', weekId: 'w1' })).toBe(true);
    return { g, r: g.run! };
  }

  it('a tryharder who leaves after a wipe leaves the seat empty: nobody takes it, the night goes on', () => {
    const { g, r } = raidNight();
    const seats = (): Mate[] => [...r.mates, ...r.raid!.others];
    const before = seats().filter((m) => !m.gone).length;
    const first = seats().find((m) => !m.me && m.traits.includes('tryhard'))!;
    R.tryhard.leaveOnWipe = 1;
    for (const m of seats()) m.hp = m.mana = 100;
    r.att = 1;
    r.i = r.map.route.findIndex((n) => n.t === 'pack');
    r.mode = 'rest';
    r.t = 0;
    g.takeEvents();
    g.step();
    expect(first.gone).toBe(true);
    expect(seats().filter((m) => m.gone)).toHaveLength(1);
    expect(seats().filter((m) => !m.gone)).toHaveLength(before - 1);
    expect(r.replacements).toHaveLength(0);
    expect(r.mode).toBe('fight');
    const lines = chat(g);
    expect(lines).toContain(`${first.name} a quitté le raid.`);
    // A member of the guild lost leaveRunLoyalty for it.
    expect(member(g, first.name).loyalty).toBe(60 + CONFIG.guild.leaveRunLoyalty);
    expect(member(g, first.name).known).toContain('tryhard');
  });

  it('a loyal or a casual tryharder stays through the wipe; a ragequitter never leaves a raid', () => {
    const { g, r } = raidNight(['tryhard', 'loyal']);
    R.tryhard.leaveOnWipe = 1;
    for (const m of [...r.mates, ...r.raid!.others]) m.hp = m.mana = 100;
    r.att = 1;
    r.i = r.map.route.findIndex((n) => n.t === 'pack');
    r.mode = 'rest';
    r.t = 0;
    g.step();
    expect([...r.mates, ...r.raid!.others].some((m) => m.gone)).toBe(false);
    const rq = raidNight(['ragequit']);
    R.ragequit.leaveOnLostNeed = 1;
    const m = rq.r.raid!.others.find((x) => x.traits.includes('ragequit'))!;
    ragequit(rq.g, m);
    expect(m.gone).toBeFalsy();
  });
});

describe('a hopper on the road', () => {
  it('says yes to the road partner’s offer joinK times as easily', () => {
    const asked = (traits: Trait[]): number => {
      const g = new Game({ content: CONTENT, seed: 4, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40' } });
      let m = newMember(g, g.rng.queue, 'dps', true);
      while (pvpMasteryOf(m.name) > 40) m = newMember(g, g.rng.queue, 'dps', true);
      m.traits = traits;
      g.zone.offer = m;
      let p = -1;
      const real = g.rng.zone.chance.bind(g.rng.zone);
      g.rng.zone.chance = (x) => ((p = x), real(x));
      g.dispatch({ type: 'recruitOffer' });
      return p;
    };
    const plain = asked([]);
    expect(plain).toBeGreaterThan(0);
    expect(asked(['hopper'])).toBeCloseTo(Math.min(plain * R.hopper.joinK!, CONFIG.guild.recruit.max), 10);
  });
});

describe('a session with the tags replays', () => {
  it('a seed and its journal give the same fingerprint, with tryharders in the guild and every leaving certain', () => {
    R.tryhard.leaveOnWipe = 1;
    const members = Array.from({ length: 6 }, (_, i) => ({
      name: `Chrono${i}`, cls: ['Guerrier', 'Prêtre', 'Mage', 'Mage', 'Voleur', 'Chasseur'][i], race: 'humain', gender: 'm' as const, role: (['tank', 'heal', 'dps', 'dps', 'dps', 'dps'] as const)[i], level: 18, loyalty: 60,
      gs: 0, xp: 0, traits: ['tryhard', 'hopper'] as Trait[], known: [] as Trait[], dkp: 0, pace: 1,
    }));
    const save = { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', rep: 80, guild: { name: 'Les Testeurs', founded: true, tier: 1, places: 3, members, lootRule: 'dkp' as const, renown: 0, contacts: [], applicants: [], applicantsIn: 0 } };
    const live = new Game({ seed: 12, content: CONTENT, save });
    simulate(live, 100 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] } });
    expect(live.player.runs).toBeGreaterThan(0);
    const again = replay({ seed: 12, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  }, 60_000);
});
