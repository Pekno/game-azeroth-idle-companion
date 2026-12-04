import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { toggleAudit } from '../../src/sim/guild.ts';
import { gainInsight, learnFromPvp, pvpMasteryOf } from '../../src/sim/mastery.ts';
import { companionMate, guildMate, meMate } from '../../src/sim/members.ts';
import type { GuildMember, Mate } from '../../src/sim/types.ts';

/* The JcJ Maîtrise grows, and is found out, from the road's PvP fights (mastery.ts learnFromPvp). */

const A = CONFIG.guild.audit;
const member = (name: string, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, mastery: 62, ...over,
});

function setup(): { g: Game; seats: Mate[] } {
  const g = new Game({ content: CONTENT, seed: 1, save: veteranSave(CONTENT) });
  Object.assign(g.player.guild, { founded: true, tier: 3, places: 4 });
  g.player.guild.members.push(member('M00', { pvpMastery: 50 }), member('M01', { pvpMastery: 50 }));
  g.player.companion = 'M01';
  const seats: Mate[] = [meMate(g, 'dps'), companionMate(g.member('M01')!), guildMate(g.member('M00')!, false)];
  return { g, seats };
}

describe('learnFromPvp', () => {
  it('gives 0.1 at 50, half on a loss, to the hero and the saved members', () => {
    const { g, seats } = setup();
    g.player.pvpMastery = 50;
    learnFromPvp(g, seats);
    expect(g.player.pvpMastery).toBeCloseTo(50.1, 5);
    expect(g.member('M01')!.pvpMastery).toBeCloseTo(50.1, 5);
    expect(g.member('M01')!.mastery).toBe(62);
    learnFromPvp(g, seats, { wipe: true });
    expect(g.player.pvpMastery).toBeCloseTo(50.15, 3);
    expect(g.player.mastery).toBe(CONFIG.mastery.start);
  });

  it('a JcE evaluation adds 10 per fight (5 on a loss) without ending it; a member not under evaluation and not known gains none', () => {
    const { g, seats } = setup();
    toggleAudit(g, 'M00');
    learnFromPvp(g, seats);
    expect(g.member('M00')!.insightPvp).toBe(A.pvpFight);
    learnFromPvp(g, seats, { wipe: true });
    expect(g.member('M00')!.insightPvp).toBe(A.pvpFight * (1 + A.wipe));
    expect(g.member('M01')!.insightPvp).toBeUndefined();
    expect(g.member('M00')!.audit).toBe(true);
  });

  it('a member whose JcE is known still learns the JcJ one, and it ends at 100 with its line, the slot untouched', () => {
    const { g, seats } = setup();
    const m = g.member('M00')!;
    m.insight = 100;
    m.insightPvp = 95;
    g.takeEvents();
    learnFromPvp(g, seats);
    expect(m.insightPvp).toBe(100);
    expect(m.audit).toBeUndefined();
    const said = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
    expect(said).toContain('[Guilde] Tu connais maintenant la maîtrise JcJ de M00 : 50.');
    gainInsight(g, m, 5, 'pvp');
    expect(m.insightPvp).toBe(100);
  });

  it('keeps rising near the cap: a hero at 98 and a member at 98 still gain from a fight', () => {
    const { g, seats } = setup();
    g.player.pvpMastery = 98;
    g.member('M01')!.pvpMastery = 98;
    learnFromPvp(g, seats);
    expect(g.player.pvpMastery).toBeGreaterThan(98);
    expect(g.member('M01')!.pvpMastery).toBeGreaterThan(98);
  });

  it('a stranger learns nothing and the caps hold', () => {
    const { g, seats } = setup();
    const stranger = { ...guildMate(g.member('M00')!, false), name: 'Zed', guild: false, comp: false } as Mate;
    g.player.pvpMastery = 99.99;
    g.member('M01')!.pvpMastery = 98.99;
    for (let i = 0; i < 5000; i++) learnFromPvp(g, [...seats, stranger]);
    expect(g.player.pvpMastery).toBeLessThanOrEqual(100);
    expect(g.member('M01')!.pvpMastery).toBeLessThanOrEqual(99);
    expect(g.member('Zed')).toBeUndefined();
    expect(pvpMasteryOf('Zed')).toBe(pvpMasteryOf('Zed'));
  });

  it('draws no stream', () => {
    const a = setup();
    const b = setup();
    learnFromPvp(a.g, a.seats);
    expect(a.g.rng.guild.next()).toBe(b.g.rng.guild.next());
    expect(a.g.rng.zone.next()).toBe(b.g.rng.zone.next());
  });
});
