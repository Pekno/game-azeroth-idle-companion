import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { budgetOf, cancelEvent, draftEvent, expectedSignups, isoWeekAt, planBlock, signCount, signedUp, wouldSign } from '../../src/sim/calendar.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { defaultSave } from '../../src/sim/player.ts';
import type { GuildMember, Trait } from '../../src/sim/types.ts';
import { isoWeek } from '../../src/ui/raid.ts';

describe('isoWeekAt', () => {
  it('2026-W01 starts on Monday 29 December 2025', () => {
    expect(isoWeekAt(Date.UTC(2025, 11, 28, 12), 0)).toBe('2025-W52');
    expect(isoWeekAt(Date.UTC(2025, 11, 29, 0, 0), 0)).toBe('2026-W01');
    expect(isoWeekAt(Date.UTC(2026, 0, 4, 23, 59), 0)).toBe('2026-W01');
    expect(isoWeekAt(Date.UTC(2026, 0, 5, 0, 0), 0)).toBe('2026-W02');
  });

  it('the week follows the local date: the same instant falls in two weeks at two offsets', () => {
    // Sunday 6 December 2026, 23:30 UTC+1 = 22:30 UTC = 17:30 at UTC-5 (still Sunday W49 there).
    const sunday = Date.UTC(2026, 11, 6, 22, 30);
    expect(isoWeekAt(sunday, 60)).toBe('2026-W49');
    expect(isoWeekAt(sunday, -300)).toBe('2026-W49');
    // 30 minutes later it is Monday at +60 (W50) and still Sunday at -300.
    const later = sunday + 60 * 60_000;
    expect(isoWeekAt(later, 60)).toBe('2026-W50');
    expect(isoWeekAt(later, -300)).toBe('2026-W49');
  });

  it('isoWeek(ms) is isoWeekAt with the machine’s offset', () => {
    for (const ms of [Date.UTC(2026, 0, 1), Date.UTC(2026, 5, 15, 3), Date.UTC(2026, 11, 31, 23)]) {
      expect(isoWeek(ms)).toBe(isoWeekAt(ms, -new Date(ms).getTimezoneOffset()));
    }
  });
});

const NOW = Date.UTC(2026, 10, 30, 12);
const MC = 'raid:409';
/** 21:00 UTC, `d` days after NOW's day. */
const at = (d: number): number => Date.UTC(2026, 10, 30 + d, 21);

const mate = (i: number, over: Partial<GuildMember> = {}): GuildMember => ({
  name: `Mate${String(i).padStart(2, '0')}`, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level: 60, loyalty: 60,
  gs: 0, xp: 0, traits: [], dkp: 0, pace: 1, online: false, nextToggle: 1e12, ...over,
});

function guildOf(n: number, over: (i: number) => Partial<GuildMember> = () => ({}), seed = 1): Game {
  const g = new Game({ seed, content: CONTENT, save: { ...defaultSave(CONTENT), level: 60 } });
  Object.assign(g.player.guild, { founded: true, tier: 3 });
  for (let i = 0; i < n; i++) g.player.guild.members.push(mate(i, over(i)));
  g.dispatch({ type: 'clock', now: NOW });
  return g;
}

const plan = (g: Game, d: number, repeat = false): boolean => g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at: at(d), tz: 0, repeat }) as boolean;

describe('budgets and sign-ups', () => {
  it('the budget follows the tag, then the pace', () => {
    expect(budgetOf({ traits: ['nolife'], pace: 1 })).toBe(4);
    expect(budgetOf({ traits: ['tryhard'], pace: 0.6 })).toBe(3);
    expect(budgetOf({ traits: ['casual'], pace: 1.4 })).toBe(1);
    expect(budgetOf({ traits: [], pace: 0.6 })).toBe(1);
    expect(budgetOf({ traits: [], pace: 1 })).toBe(2);
    expect(budgetOf({ traits: [], pace: 1.2 })).toBe(3);
  });

  it('a casual signs one event of a week and not the second, a nolife both', () => {
    for (const [tag, second] of [['casual', 0], ['nolife', 1]] as const) {
      const g = guildOf(40, () => ({ traits: [tag as Trait], loyalty: 100 }));
      // Everyone signs at loyalty 100 (0.4 + 0.667 → 0.95 max), so use a lot of events and count who is in both.
      expect(plan(g, 1)).toBe(true);
      expect(plan(g, 2)).toBe(true);
      const [a, b] = g.player.calendar.events;
      const inA = new Set(signedUp(g, a).map((m) => m.name));
      const inB = signedUp(g, b).filter((m) => inA.has(m.name)).length;
      expect(inA.size).toBeGreaterThan(20);
      const both = g.player.guild.members.filter((m) => inA.has(m.name) && wouldSign(m, b));
      if (second) expect(inB).toBe(both.length);
      else { expect(inB).toBe(0); expect(both.length).toBeGreaterThan(0); }
    }
  });

  it('a guild of casuals fills a second raid of the week far less than a guild of tryhards', () => {
    const fill = (tag: Trait): number => {
      const g = guildOf(40, () => ({ traits: [tag] }));
      plan(g, 1);
      plan(g, 2);
      return signCount(g, g.player.calendar.events[1]);
    };
    expect(fill('casual')).toBeLessThan(fill('tryhard') - 5);
  });

  it('the companion and the online partners sign through the same roll as any member', () => {
    const g = guildOf(40);
    plan(g, 1);
    const ev = g.player.calendar.events[0];
    const names = (): string[] => signedUp(g, ev).map((m) => m.name);
    const base = names();
    expect(base.length).toBeGreaterThan(0);
    expect(base.length).toBeLessThan(40);
    const signer = g.player.guild.members.find((m) => base.includes(m.name))!;
    const other = g.player.guild.members.find((m) => !base.includes(m.name))!;
    // Being the companion, or online, changes nobody's sign-up either way.
    for (const m of [signer, other]) {
      g.player.companion = m.name;
      m.online = true;
      expect(names()).toEqual(base);
    }
    g.player.companion = null;
    expect(names()).toEqual(base);
    expect(wouldSign(signer, ev)).toBe(true);
    expect(wouldSign(other, ev)).toBe(false);
  });

  it('a lower loyalty never signs more members', () => {
    const g = guildOf(40);
    plan(g, 1);
    const ev = g.player.calendar.events[0];
    let last = Infinity;
    for (const loyalty of [100, 80, 60, 40, 20, 0]) {
      for (const m of g.player.guild.members) m.loyalty = loyalty;
      const n = signedUp(g, ev).length;
      expect(n).toBeLessThanOrEqual(last);
      last = n;
    }
    expect(last).toBeLessThan(40);
  });
});

describe('planning', () => {
  it('expectedSignups(draft) equals signCount of the event once planned', () => {
    const g = guildOf(40, (i) => ({ traits: i % 3 ? [] : ['casual'] }));
    plan(g, 1);
    const draft = draftEvent(g, { kind: 'raid', raidId: MC }, at(2), 0, false);
    const expected = expectedSignups(g, draft);
    expect(plan(g, 2)).toBe(true);
    expect(signCount(g, g.player.calendar.events[1])).toBe(expected);
    expect(expected).toBeGreaterThan(1);
    expect(expected).toBeLessThanOrEqual(40);
  });

  it('refuses a week the raid has ended, a past hour, a taken day, a day beyond 28, an unknown raid and no guild', () => {
    const g = guildOf(10);
    const raid = CONTENT.raids.find((r) => r.id === MC)!;
    const draft = draftEvent(g, { kind: 'raid', raidId: MC }, at(3), 0, false);
    g.player.raidLocks[MC] = { weekId: draft.weekId, down: [], ended: true };
    expect(planBlock(g, draft)).toBe(`${raid.name} est verrouillé cette semaine-là.`);
    expect(plan(g, 3)).toBe(false);
    delete g.player.raidLocks[MC];
    expect(g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at: NOW - 1, tz: 0, repeat: false })).toBe(false);
    expect(plan(g, 3)).toBe(true);
    expect(plan(g, 3)).toBe(false);
    expect(g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at: at(3) + 3600_000, tz: 0, repeat: false })).toBe(false);
    expect(plan(g, 27)).toBe(true);
    expect(plan(g, 29)).toBe(false);
    expect(g.dispatch({ type: 'planEvent', kind: 'raid', raidId: 'raid:nope', at: at(5), tz: 0, repeat: false })).toBe(false);
    expect(g.dispatch({ type: 'planEvent', kind: 'raid', raidId: MC, at: 1.5, tz: 0, repeat: false })).toBe(false);
    g.player.guild.founded = false;
    expect(plan(g, 6)).toBe(false);
  });

  it('refuses while the clock is unknown, and a 41st event', () => {
    const g = guildOf(10);
    g.dispatch({ type: 'clock', now: 0 });
    expect(plan(g, 3)).toBe(false);
    g.dispatch({ type: 'clock', now: NOW });
    for (let i = 0; i < 40; i++) g.player.calendar.events.push({ id: 100 + i, kind: 'raid', raidId: MC, at: at(1000 + i), tz: 0, weekId: `x${i}` });
    expect(plan(g, 4)).toBe(false);
  });

  it('cancels a future event (a repeating one whole), never a past one', () => {
    const g = guildOf(10);
    plan(g, 1, true);
    plan(g, 2);
    const [a, b] = g.player.calendar.events;
    b.missed = true;
    expect(g.dispatch({ type: 'cancelEvent', id: b.id })).toBe(false);
    expect(g.dispatch({ type: 'cancelEvent', id: a.id })).toBe(true);
    expect(g.player.calendar.events.map((e) => e.id)).toEqual([b.id]);
    expect(cancelEvent(g, 999)).toBe(false);
  });

  it('the same seed, save and journal replayed give the same events and sign-ups', () => {
    const members = Array.from({ length: 40 }, (_, i) => mate(i, { traits: i % 4 === 0 ? ['casual'] : [] }));
    const save = { ...defaultSave(CONTENT), level: 60 };
    Object.assign(save.guild, { founded: true, tier: 3, members });
    const init = { seed: 1, content: CONTENT, save };
    const g = new Game(init);
    g.dispatch({ type: 'clock', now: NOW });
    plan(g, 1);
    plan(g, 2, true);
    g.step(20);
    const h = replay(init, g.journal, g.tick);
    expect(h.player.calendar.events.length).toBe(2);
    expect(h.player.calendar).toEqual(g.player.calendar);
    expect(h.player.calendar.events.map((e) => signedUp(h, e).map((m) => m.name))).toEqual(g.player.calendar.events.map((e) => signedUp(g, e).map((m) => m.name)));
    expect(fingerprint(h)).toBe(fingerprint(g));
  });
});

describe('battleground nights (issue #245): planning and sign-ups by kind', () => {
  const BG = 'bg:3';
  const planBg = (g: Game, d: number, bg = BG): boolean => g.dispatch({ type: 'planEvent', kind: 'bg', bg, at: at(d), tz: 0, repeat: false }) as boolean;
  const draftBg = (g: Game, d: number, bg = BG) => draftEvent(g, { kind: 'bg', bg }, at(d), 0, false);
  const MINDS = {
    pve: { mastery: 95, pvpMastery: 5 },
    hybrid: { mastery: 95, pvpMastery: 95 },
    pvp: { mastery: 5, pvpMastery: 95 },
  } as const;
  const minded = (mind: keyof typeof MINDS): Game => guildOf(200, () => ({ ...MINDS[mind], loyalty: 100 }));
  const share = (g: Game, kind: 'raid' | 'bg'): number => {
    const ev = draftEvent(g, kind === 'bg' ? { kind: 'bg', bg: BG } : { kind: 'raid', raidId: MC }, at(1), 0, false);
    return g.player.guild.members.filter((m) => wouldSign(m, ev)).length / g.player.guild.members.length;
  };

  it('plans a battleground night, with no raid in it', () => {
    const g = guildOf(10);
    expect(planBg(g, 1)).toBe(true);
    const ev = g.player.calendar.events[0];
    expect(ev).toMatchObject({ kind: 'bg', bg: BG, raidId: '' });
  });

  it('refuses an unknown battleground, a hero under its level, and the common reasons', () => {
    const g = guildOf(10);
    expect(planBlock(g, draftBg(g, 1, 'bg:nope'))).toBe('Ce champ de bataille n’existe pas.');
    g.player.level = 10;
    expect(planBlock(g, draftBg(g, 1))).toMatch(/^Niveau \d+ requis\.$/);
    expect(planBlock(g, draftBg(g, 1, 'bg:1'))).toMatch(/^Niveau \d+ requis\.$/);
    g.player.level = 50;
    expect(planBlock(g, draftBg(g, 1, 'bg:1'))).toMatch(/^Niveau 51 requis\.$/);
    g.player.level = 60;
    expect(planBlock(g, draftBg(g, 1, 'bg:1'))).toBeNull(); // Alterac Valley has its rules since #236
    g.player.level = 10;
    g.player.level = 60;
    expect(planBlock(g, draftBg(g, 1))).toBeNull();
    g.player.guild.founded = false;
    expect(planBlock(g, draftBg(g, 1))).toBe('Tu n’as pas de guilde.');
    g.player.guild.founded = true;
    expect(planBlock(g, draftEvent(g, { kind: 'bg', bg: BG }, NOW - 1, 0, false))).toBe('Cette heure est passée.');
    expect(planBlock(g, draftBg(g, 40))).toMatch(/plus de 28 jours/);
  });

  it('one event a day whatever the kinds', () => {
    const g = guildOf(10);
    expect(plan(g, 2)).toBe(true);
    expect(planBg(g, 2)).toBe(false);
    expect(planBlock(g, draftBg(g, 2))).toBe('Il y a déjà un événement ce jour-là.');
    expect(planBg(g, 3)).toBe(true);
    expect(plan(g, 3)).toBe(false);
  });

  it('a PvP-minded member signs for a raid at about half the chance, a hybrid for both at full', () => {
    const pvp = minded('pvp');
    const hybrid = minded('hybrid');
    const pve = minded('pve');
    // loyalty 100: the base chance is the config's max (0.95)
    expect(share(pvp, 'bg')).toBeGreaterThan(0.85);
    expect(share(pvp, 'raid')).toBeGreaterThan(0.35);
    expect(share(pvp, 'raid')).toBeLessThan(0.6);
    expect(share(hybrid, 'raid')).toBeGreaterThan(0.85);
    expect(share(hybrid, 'bg')).toBeGreaterThan(0.85);
    expect(share(pve, 'raid')).toBeGreaterThan(0.85);
    expect(share(pve, 'bg')).toBeGreaterThan(0.35);
    expect(share(pve, 'bg')).toBeLessThan(0.6);
  });

  it('a budget of 2 is spent by a raid then a battleground night, in date order', () => {
    const g = guildOf(60, () => ({ ...MINDS.hybrid, loyalty: 100, pace: 1 }));
    expect(budgetOf(g.player.guild.members[0])).toBe(2);
    expect(plan(g, 1)).toBe(true);
    expect(planBg(g, 2)).toBe(true);
    expect(plan(g, 3)).toBe(true);
    const [a, b, c] = g.player.calendar.events;
    const inA = new Set(signedUp(g, a).map((m) => m.name));
    const inB = new Set(signedUp(g, b).map((m) => m.name));
    const inC = signedUp(g, c).map((m) => m.name);
    expect(inA.size).toBeGreaterThan(30);
    expect(inB.size).toBeGreaterThan(30);
    // the third one's signers had budget left: nobody who signed both earlier ones
    for (const n of inC) expect(inA.has(n) && inB.has(n)).toBe(false);
  });

  it('signCount of a battleground night counts the hero’s bracket only', () => {
    const g = guildOf(0);
    for (let i = 0; i < 30; i++) g.player.guild.members.push(mate(i, { level: i < 15 ? 60 : 30, loyalty: 100, ...MINDS.pvp }));
    expect(planBg(g, 1)).toBe(true);
    const ev = g.player.calendar.events[0];
    const inBracket = signedUp(g, ev).filter((m) => m.level === 60).length;
    expect(inBracket).toBeGreaterThan(0);
    expect(signCount(g, ev)).toBe(Math.min(CONTENT.pvp!.battlegrounds.find((b) => b.id === BG)!.maxPlayers, 1 + inBracket));
    expect(signedUp(g, ev).some((m) => m.level === 30)).toBe(true);
    expect(signCount(g, ev)).toBeLessThanOrEqual(1 + 15);
  });
});
