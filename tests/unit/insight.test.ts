import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { auditBlock, auditing, guildStep, toggleAudit, trainBlock } from '../../src/sim/guild.ts';
import { claimBand, claimPhrase, gainInsight, insightStage, learnFromBoss, learnFromPvp, masteryBand, masteryKnown, masteryOf, masteryRange } from '../../src/sim/mastery.ts';
import { companionMate, guildMate, meMate } from '../../src/sim/members.ts';
import type { ClassId, GuildMember, Mate, Role, Trait } from '../../src/sim/types.ts';

/*
 * The evaluation (2026-11-07): a member's mastery is hidden until the hero has played with them. `insight` grows on the road (per
 * minute walking with the hero) and with the bosses fought together; at 100 the number is known. Pure helpers: bands, stages, ranges,
 * claims.
 */

const VETERAN = veteranSave(CONTENT);
const A = CONFIG.guild.audit;
const MIN = 60_000;

const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

function guildGame(n = 6, seed = 1): Game {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  Object.assign(g.player.guild, { founded: true, tier: 3, places: 4 });
  for (let i = 0; i < n; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i === 0 ? 'tank' : i === 1 ? 'heal' : 'dps', { mastery: 62 }));
  g.settings.invitePolicy = 'none';
  return g;
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** `g` in the zone with M01 the companion walking along. */
function walking(g: Game, name = 'M01'): GuildMember {
  const m = g.member(name)!;
  g.player.companion = name;
  g.mode = 'zone';
  g.group = [meMate(g, 'dps'), companionMate(m)];
  return m;
}

describe('the slots and the blocks', () => {
  it('four evaluations at once, then « Les 4 évaluations sont prises. »; stopping frees a slot and keeps the insight', () => {
    const g = guildGame(6);
    for (let i = 0; i < A.slots; i++) expect(g.dispatch({ type: 'toggleAudit', name: `M0${i}` })).toBe(true);
    expect(auditing(g)).toHaveLength(A.slots);
    expect(auditBlock(g, 'M04')).toBe(`Les ${A.slots} évaluations sont prises.`);
    expect(g.dispatch({ type: 'toggleAudit', name: 'M04' })).toBe(false);
    expect(chat(g)).toContain('Les 4 évaluations sont prises.');
    g.members[0].insight = 40;
    // The evaluated one can always be stopped.
    expect(auditBlock(g, 'M00')).toBeNull();
    expect(toggleAudit(g, 'M00')).toBe(true);
    expect(g.members[0].audit).toBeUndefined();
    expect(g.members[0].insight).toBe(40);
    expect(auditBlock(g, 'M04')).toBeNull();
  });

  it('refuses a stranger and someone already known', () => {
    const g = guildGame(2);
    expect(auditBlock(g, 'Nobody')).toMatch(/pas un membre/);
    g.members[0].insight = 100;
    expect(auditBlock(g, 'M00')).toBe('Tu connais déjà sa maîtrise JcE : sa maîtrise JcJ se découvre en combattant des joueurs avec lui.');
    expect(masteryKnown(g.members[0])).toBe(true);
  });

  it('recruits of the guild-to-be can be evaluated too', () => {
    const g = new Game({ content: CONTENT, seed: 2, save: VETERAN });
    g.player.guild.members.push(member('Ami', 'dps', { mastery: 55 }));
    expect(toggleAudit(g, 'Ami')).toBe(true);
    expect(g.members[0].audit).toBe(true);
  });
});

describe('the gains', () => {
  it('on the road: audit.roadPerMin per minute of game time, only for the evaluated one walking with the hero in the zone', () => {
    const g = guildGame(4);
    const c = walking(g);
    toggleAudit(g, 'M01');
    toggleAudit(g, 'M02');
    for (let t = 0; t < MIN; t += CONFIG.tickMs) guildStep(g, CONFIG.tickMs);
    expect(c.insight).toBeCloseTo(A.roadPerMin, 3);
    // Evaluated but not walking, walking but not evaluated: nothing.
    expect(g.member('M02')!.insight).toBeUndefined();
    toggleAudit(g, 'M01');
    guildStep(g, MIN);
    expect(c.insight).toBeCloseTo(A.roadPerMin, 3);
    // In a dungeon the road does not count.
    toggleAudit(g, 'M01');
    g.mode = 'dungeon';
    guildStep(g, MIN);
    expect(c.insight).toBeCloseTo(A.roadPerMin, 3);
  });

  it('a dungeon boss gives +10, a raid boss +20, a wipe half; only to the evaluated, even at a capped mastery', () => {
    const g = guildGame(3);
    toggleAudit(g, 'M00');
    g.members[0].mastery = 99;
    const seats: Mate[] = [meMate(g, 'dps'), guildMate(g.members[0], false), guildMate(g.members[1], false)];
    learnFromBoss(g, seats, 'dungeon');
    expect(g.members[0].insight).toBe(A.dungeonBoss);
    learnFromBoss(g, seats, 'raid');
    expect(g.members[0].insight).toBe(A.dungeonBoss + A.raidBoss);
    learnFromBoss(g, seats, 'dungeon', { wipe: true });
    learnFromBoss(g, seats, 'raid', { wipe: true });
    expect(g.members[0].insight).toBe(A.dungeonBoss + A.raidBoss + (A.dungeonBoss + A.raidBoss) * A.wipe);
    expect(g.members[1].insight).toBeUndefined();
  });

  it('ends at 100 by itself: the slot frees, the number is said and shown from then on', () => {
    const g = guildGame(2);
    toggleAudit(g, 'M00');
    g.members[0].insight = 95;
    chat(g);
    gainInsight(g, g.members[0], 20);
    expect(g.members[0].insight).toBe(100);
    expect(g.members[0].audit).toBeUndefined();
    expect(auditing(g)).toHaveLength(0);
    expect(chat(g)).toContain('[Guilde] Tu connais maintenant la maîtrise JcE de M00 : 62.');
    // No more gain once known.
    gainInsight(g, g.members[0], 5);
    expect(g.members[0].insight).toBe(100);
  });

  it('a PvE-only member brought to JcE 100 frees the slot, and a PvP fight still adds to the JcJ half', () => {
    const g = guildGame(2);
    toggleAudit(g, 'M00');
    g.members[0].insight = 95;
    gainInsight(g, g.members[0], 20);
    expect(g.members[0].insight).toBe(100);
    expect(g.members[0].audit).toBeUndefined();
    expect(g.members[0].insightPvp ?? 0).toBe(0);
    expect(auditing(g)).toHaveLength(0);
    const seats: Mate[] = [meMate(g, 'dps'), guildMate(g.members[0], false)];
    learnFromPvp(g, seats);
    expect(g.members[0].insightPvp).toBe(A.pvpFight);
    learnFromPvp(g, seats, { wipe: true });
    expect(g.members[0].insightPvp).toBe(A.pvpFight * (1 + A.wipe));
    expect(g.members[0].audit).toBeUndefined();
  });

  it('nothing for someone not under evaluation', () => {
    const g = guildGame(2);
    gainInsight(g, g.members[0], 50);
    expect(g.members[0].insight).toBeUndefined();
  });
});

describe('what the insight shows', () => {
  it('stages: unknown under 25, the word under 60, a range under 100, the number at 100', () => {
    expect(insightStage(0)).toBe('unknown');
    expect(insightStage(A.word - 0.01)).toBe('unknown');
    expect(insightStage(A.word)).toBe('word');
    expect(insightStage(A.range - 0.01)).toBe('word');
    expect(insightStage(A.range)).toBe('range');
    expect(insightStage(99.99)).toBe('range');
    expect(insightStage(100)).toBe('known');
  });

  it('bands follow the five words of the mastery', () => {
    expect([0, 34.9, 35, 49.9, 50, 64.9, 65, 79.9, 80, 100].map(masteryBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('the range is rangeWidth wide, holds the value, stays in 0..100 and is not always centred on it', () => {
    const offsets = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const name = `Joueur${i}`;
      for (const v of [0, 3, 37.5, 62, 90, 99, 100]) {
        const [lo, hi] = masteryRange(name, v);
        expect(hi - lo).toBe(A.rangeWidth);
        expect(lo).toBeGreaterThanOrEqual(0);
        expect(hi).toBeLessThanOrEqual(100);
        expect(lo).toBeLessThanOrEqual(v);
        expect(hi).toBeGreaterThanOrEqual(v);
        if (v === 62) offsets.add(Math.round(62 - lo));
      }
    }
    expect(offsets.size).toBeGreaterThan(8);
    expect(masteryRange('Same', 62)).toEqual(masteryRange('Same', 62));
  });
});

describe('the claim', () => {
  const names = Array.from({ length: 1500 }, (_, i) => `Pers${i}x`);

  it('is honest about 70 % of the time without a tag, otherwise one band off, half each way', () => {
    let same = 0, up = 0, down = 0;
    for (const n of names) {
      const b = claimBand(n, [], 60);
      expect(Math.abs(b - masteryBand(60))).toBeLessThanOrEqual(1);
      if (b === masteryBand(60)) same++;
      else if (b > masteryBand(60)) up++;
      else down++;
    }
    expect(same / names.length).toBeGreaterThan(0.64);
    expect(same / names.length).toBeLessThan(0.76);
    expect(up).toBeGreaterThan(names.length * 0.1);
    expect(down).toBeGreaterThan(names.length * 0.1);
  });

  it('a tag moves the claim: boosted +2, noob and toxic and tryhard +1, careful and casual -1; clamped to the bands', () => {
    const t = (tags: Trait[], v: number) => claimBand('Anyone', tags, v);
    expect(t(['boosted'], 20)).toBe(2);
    expect(t(['noob'], 20)).toBe(1);
    expect(t(['toxic'], 20)).toBe(1);
    expect(t(['tryhard'], 20)).toBe(1);
    expect(t(['careful'], 60)).toBe(1);
    expect(t(['casual'], 60)).toBe(1);
    expect(t(['boosted'], 90)).toBe(4);
    expect(t(['careful'], 10)).toBe(0);
    expect(t(['boosted', 'careful'], 20)).toBe(1);
  });

  it('claimPhrase is stable per name, comes from the claimed band, and is never a number', () => {
    for (const n of names.slice(0, 200)) {
      const p = claimPhrase(CONTENT, n, [], 60);
      expect(p).toBe(claimPhrase(CONTENT, n, [], 60));
      expect(CONTENT.claims[claimBand(n, [], 60)]).toContain(p);
      expect(p).not.toMatch(/\d/);
    }
    expect(new Set(names.map((n) => claimPhrase(CONTENT, n, [], masteryOf(n, [])))).size).toBeGreaterThan(5);
  });
});

describe('the training waits for the evaluation', () => {
  it('trainBlock refuses a member whose mastery is not known to the range, right after « not a member »', () => {
    const g = guildGame(3);
    g.player.gold = 1e9;
    expect(trainBlock(g, 'Nobody')).toMatch(/pas un membre/);
    expect(trainBlock(g, 'M02')).toBe('Évalue d’abord M02 : il faut au moins une fourchette de sa maîtrise JcE pour choisir son entraînement.');
    g.members[2].insight = CONFIG.guild.audit.range - 1;
    expect(trainBlock(g, 'M02')).toMatch(/Évalue d’abord/);
    // From the range on, they can train (the price and the gain are reckoned at the range's middle: guild-former.test.ts).
    g.members[2].insight = 99;
    expect(trainBlock(g, 'M02')).toBeNull();
    g.members[2].insight = 100;
    expect(trainBlock(g, 'M02')).toBeNull();
  });
});
