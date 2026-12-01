import { describe, expect, it } from 'vitest';
import { CONTENT, saveWith } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { guildStep } from '../../src/sim/guild.ts';
import { courtBar, poachStep, talkBlock, talkCourted } from '../../src/sim/rivals.ts';
import type { ClassId, GuildMember, Role } from '../../src/sim/types.ts';
import { toSave } from '../../src/save/migrate.ts';

/* Poaching (#25): a rival guild courts one free member under 40 loyalty; they decide within an hour; « Lui parler ». */

const P = CONFIG.rivals.poach;
const VETERAN = veteranSave(CONTENT);
const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES.dps[0], race: 'humain', gender: 'm', role: 'dps', level: 18, loyalty: 35, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** A founded guild whose members have the given loyalties (named M0…). */
function game(loyalties: number[], over: Partial<GuildMember> = {}, seed = 1): Game {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  Object.assign(g.player.guild, { founded: true, tier: 3, places: 4 });
  loyalties.forEach((l, i) => g.player.guild.members.push(member(`M${i}`, { loyalty: l, ...over })));
  g.settings.invitePolicy = 'none';
  return g;
}
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
/** Runs the clock to the first courtship. */
const court = (g: Game): void => poachStep(g, P.everyMs);
const names = (g: Game): string[] => g.player.guild.members.map((m) => m.name);

describe('poaching', () => {
  it('draws nothing before the charter or with no member', () => {
    const a = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    const before = a.rng.rivals.next();
    const b = new Game({ content: CONTENT, seed: 3, save: VETERAN });
    poachStep(b, P.everyMs * 3);
    b.player.guild.founded = true;
    poachStep(b, P.everyMs * 3);
    expect(b.rng.rivals.next()).toBe(before);
    expect(b.player.guild.courtship).toBeNull();
  });

  it('courts only a free member under 40, never a loyal or a seated one', () => {
    const g = game([35, 35, 35, 50]);
    g.player.guild.members[0].traits = ['loyal'];
    g.player.guild.members[1].online = false;
    court(g);
    expect(g.player.guild.courtship?.name).toBe('M2');
    expect(chat(g).some((l) => l.startsWith('M2 te chuchote : la guilde «'))).toBe(true);
    const h = game([35]);
    h.player.guild.members[0].traits = ['loyal'];
    court(h);
    expect(h.player.guild.courtship).toBeNull();
    const s = game([35]);
    s.queue = { slots: [{ who: { name: 'M0' } }] } as unknown as Game['queue'];
    court(s);
    expect(s.player.guild.courtship).toBeNull();
    expect(s.player.guild.poachIn).toBe(P.everyMs);
  });

  it('under their floor they leave at once, and are not among the former members', () => {
    const g = game([5]);
    g.player.companion = 'M0';
    court(g);
    expect(names(g)).toEqual([]);
    expect(g.player.guild.former).toHaveLength(0);
    expect(g.player.companion).toBeNull();
    expect(chat(g).some((l) => /^M0 a rejoint « .+ »\.$/.test(l))).toBe(true);
    expect(g.takeEvents().length).toBe(0);
  });

  it('at the timer’s end 28 leaves and 35 stays', () => {
    for (const [loyalty, leaves] of [[28, true], [35, false]] as const) {
      const g = game([loyalty]);
      court(g);
      expect(g.player.guild.courtship).toMatchObject({ name: 'M0', left: P.decideMs });
      g.takeEvents();
      poachStep(g, P.decideMs - 1);
      expect(g.player.guild.courtship).not.toBeNull();
      poachStep(g, 1);
      expect(g.player.guild.courtship).toBeNull();
      expect(names(g)).toEqual(leaves ? [] : ['M0']);
      const ev = g.takeEvents().filter((e) => e.type === 'poach');
      expect(ev).toMatchObject([{ name: 'M0', outcome: leaves ? 'left' : 'stayed' }]);
    }
    expect(courtBar({ traits: [] })).toBe(P.leaveBelow);
    expect(courtBar({ traits: ['hopper'] })).toBe(Math.max(P.leaveBelow, CONFIG.tags.rules.hopper.leaveBelow ?? 0));
  });

  it('the countdown waits while the member is away, and a missing member drops the courtship', () => {
    const g = game([35]);
    court(g);
    g.player.guild.members[0].busy = { until: 1e12, what: 'x' } as GuildMember['busy'];
    poachStep(g, P.decideMs * 2);
    expect(g.player.guild.courtship?.left).toBe(P.decideMs);
    g.player.guild.members.length = 0;
    g.player.guild.members.push(member('Autre'));
    poachStep(g, 1);
    expect(g.player.guild.courtship).toBeNull();
  });

  it('a talk adds 10, costs 5 po, refuses a second time and with no gold; the member then stays (kept)', () => {
    const g = game([25]);
    court(g);
    g.player.gold = 100_000;
    g.takeEvents();
    expect(talkBlock(g)).toBeNull();
    expect(talkCourted(g)).toBe(true);
    expect(g.player.gold).toBe(100_000 - P.talkCost);
    expect(g.player.guild.members[0].loyalty).toBe(35);
    expect(chat(g)).toContain('Tu parles à M0 : +10 loyauté (5 po).');
    expect(talkBlock(g)).not.toBeNull();
    expect(talkCourted(g)).toBe(false);
    expect(g.player.gold).toBe(100_000 - P.talkCost);
    poachStep(g, P.decideMs);
    expect(names(g)).toEqual(['M0']);
    expect(g.takeEvents().filter((e) => e.type === 'poach')).toMatchObject([{ outcome: 'kept' }]);
    const poor = game([25]);
    court(poor);
    poor.player.gold = P.talkCost - 1;
    expect(talkBlock(poor)).not.toBeNull();
    expect(talkCourted(poor)).toBe(false);
    expect(talkBlock(game([25]))).not.toBeNull();
  });

  it('the companion leaves the zone group with them', () => {
    const g = game([5]);
    g.player.companion = 'M0';
    g.group.push({ name: 'M0' } as Game['group'][number]);
    court(g);
    expect(g.group.some((x) => x.name === 'M0')).toBe(false);
  });

  it('a reload mid-courtship keeps it', () => {
    const g = game([35]);
    court(g);
    poachStep(g, 600_000);
    const save = toSave(g.player);
    const h = new Game({ content: CONTENT, seed: 2, save: saveWith(save) });
    expect(h.player.guild.courtship).toEqual(g.player.guild.courtship);
    expect(h.player.guild.poachIn).toBe(g.player.guild.poachIn);
  });

  it('poachLeft 0 starts no courtship but resolves a pending one; a cap of one counts down', () => {
    const g = game([35, 35]);
    court(g);
    g.poachLeft = 0;
    poachStep(g, P.decideMs);
    expect(g.player.guild.courtship).toBeNull();
    court(g);
    expect(g.player.guild.courtship).toBeNull();
    const h = game([35, 35]);
    h.poachLeft = 1;
    court(h);
    expect(h.poachLeft).toBe(0);
    expect(h.player.guild.courtship).not.toBeNull();
  });

  it('a courtship draws on rng.rivals alone: rng.guild’s sequence is the same, and an unfounded guild draws nothing', () => {
    const a = game([35, 35], {}, 9);
    const b = game([35, 35], {}, 9);
    court(a);
    expect(a.player.guild.courtship).not.toBeNull();
    expect(a.rng.guild.next()).toBe(b.rng.guild.next());
    const c = new Game({ content: CONTENT, seed: 9, save: VETERAN });
    const fresh = new Game({ content: CONTENT, seed: 9, save: VETERAN });
    for (let i = 0; i < 50; i++) guildStep(c, 1000);
    expect(c.rng.rivals.next()).toBe(fresh.rng.rivals.next());
  });

  it('the pilot talks only when the talk can keep the member, and spends nothing otherwise', () => {
    const run = (loyalty: number) => {
      const g = game([loyalty]);
      g.player.gold = 1_000_000;
      court(g);
      expect(g.player.guild.courtship).not.toBeNull();
      autopilot(g);
      const talked = g.player.guild.courtship?.talked ?? false;
      poachStep(g, P.decideMs);
      return { g, talked };
    };
    const a = run(25);
    expect(a.talked).toBe(true);
    expect(a.g.player.gold).toBe(1_000_000 - P.talkCost);
    expect(names(a.g)).toContain('M0');
    const b = run(15);
    expect(b.talked).toBe(false);
    expect(b.g.player.gold).toBe(1_000_000);
    expect(names(b.g)).not.toContain('M0');
  });
});
