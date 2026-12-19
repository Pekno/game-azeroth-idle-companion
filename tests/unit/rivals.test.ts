import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { guildTagOf } from '../../src/sim/guild.ts';
import { companionMate, meMate, newMember } from '../../src/sim/members.ts';
import { playerName } from '../../src/sim/names.ts';
import { enemyGuild, type PvpEnemy } from '../../src/sim/pvp.ts';
import { foughtBosses } from '../../src/sim/draws.ts';
import { guildTiers, progression, ranking, recordRaidFirst, rivalBosses, rivalFirstWeek, rivalGuild, rivalRate, weekOrdinal, weeksSince } from '../../src/sim/rivals.ts';
import { gameWeek } from '../../src/sim/raid.ts';
import { veteranSave } from './helpers/gear.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import { curve } from '../../src/sim/scale.ts';
import type { GuildMember, Mate } from '../../src/sim/types.ts';
import { dj, trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, flatGame as game, cloneFlat as cloneContent } from './helpers/no-positions.ts';


/* The world's other guilds (sim/rivals.ts): some players already belong to one, and those can't be recruited. */

const NAMES = Array.from({ length: 4000 }, (_, i) => playerName(CONTENT, i, 'alliance'));
const guildedAt = (level: number): (string | undefined)[] => NAMES.map((n) => rivalGuild(CONTENT, n, 'alliance', level));

/** A stranger of the hero's game, in another guild or in none. */
function stranger(g: Game, guild?: string): Mate {
  const m = newMember(g, new Rng(5), 'dps', true);
  delete m.rivalGuild;
  if (guild) m.rivalGuild = guild;
  return m;
}

describe('the other guilds: who is in one', () => {
  it('is the share of the config at the hero’s level, few at the start and most at 60', () => {
    for (const level of [1, 10, 20, 40, 60]) {
      const share = guildedAt(level).filter(Boolean).length / NAMES.length;
      expect(share).toBeCloseTo(curve(CONFIG.guild.rivals.share, level), 1);
    }
    expect(curve(CONFIG.guild.rivals.share, 1)).toBeLessThan(curve(CONFIG.guild.rivals.share, 60));
  });

  it('is the same every time for the same person, and only their guild once they are in one', () => {
    expect(guildedAt(60)).toEqual(guildedAt(60));
    // A higher level only adds people: nobody changes guild as the hero grows.
    const low = guildedAt(20);
    guildedAt(60).forEach((name, i) => {
      if (low[i]) expect(name).toBe(low[i]);
    });
  });

  it('wears a guild of the person’s faction, with a few big ones and every one met in time', () => {
    const met = guildedAt(60).filter((x): x is string => !!x);
    const pool = CONTENT.rivalGuilds.alliance;
    for (const name of met) expect(pool).toContain(name);
    expect(new Set(met).size).toBe(pool.length);
    const count = (name: string) => met.filter((x) => x === name).length;
    expect(count(pool[0])).toBeGreaterThan(3 * count(pool[pool.length - 1]));
    const horde = NAMES.map((n) => rivalGuild(CONTENT, n, 'horde', 60)).filter((x): x is string => !!x);
    for (const name of horde) expect(CONTENT.rivalGuilds.horde).toContain(name);
  });

  it('a stranger is stamped as they are met, with no draw of the stream that made them', () => {
    const a = game(3);
    const b = game(3);
    a.player.level = 60;
    b.player.level = 60;
    const met = Array.from({ length: 200 }, () => newMember(a, a.rng.queue, 'dps'));
    for (const m of met) expect(m.rivalGuild).toBe(rivalGuild(CONTENT, m.name, 'alliance', 60));
    expect(met.some((m) => m.rivalGuild)).toBe(true);
    expect(met.some((m) => !m.rivalGuild)).toBe(true);
    // The other game draws the same people, whatever the guilds say.
    Array.from({ length: 200 }, () => newMember(b, b.rng.queue, 'dps'));
    expect(a.rng.queue.next()).toBe(b.rng.queue.next());
  });
});

describe('the other guilds: what it changes', () => {
  /** A run at its summary, the group's strangers set by `setup`; reputation 100 puts the recruit chance at its cap. */
  function summary(setup: (g: Game, mates: Mate[]) => void): { g: Game; mates: Mate[] } {
    const g = new Game({ content: CONTENT, seed: 1, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
    g.player.rep = 100;
    const mates = (['tank', 'heal', 'dps', 'dps'] as const).map((role) => stranger(g, role === 'tank' ? 'Les Veilleurs' : undefined));
    mates.forEach((m) => (m.role = m.role));
    setup(g, mates);
    g.run = createRun(g, dj('dungeon:36'), 777, [meMate(g, 'dps'), ...mates], false);
    g.mode = 'dungeon';
    g.run.summary = 'done';
    return { g, mates };
  }

  it('« Inviter » can’t take someone from their guild: nothing is asked, nothing drawn, nothing kept', () => {
    const { g, mates } = summary(() => {});
    const before = g.player.guild.members.length;
    expect(g.dispatch({ type: 'recruitMate', name: mates[0].name })).toBeNull();
    expect(g.run!.recruits[mates[0].name]).toBeUndefined();
    expect(g.player.guild.members.length).toBe(before);
  });

  it('a stranger in no guild still says yes', () => {
    const { g, mates } = summary(() => {});
    let joined = false;
    for (let i = 1; i < mates.length && !joined; i++) joined = g.dispatch({ type: 'recruitMate', name: mates[i].name }) === true;
    expect(joined).toBe(true);
  });

  it('a road partner of another guild leaves with no offer, under every policy', () => {
    for (const policy of ['manual', 'good', 'all'] as const) {
      const g = new Game({ content: CONTENT, seed: 14, save: trainedSave(CONTENT, { name: 'Testeur', race: 'gnome', cls: 'Mage' }) });
      g.settings.invitePolicy = 'none';
      g.dispatch({ type: 'setRecruitPolicy', policy });
      const mate: Mate = { ...stranger(g, 'Les Veilleurs'), temp: true, questsLeft: 1 };
      g.zone.invite = { mate, quest: 'Essai', t: 0, dur: 15_000 };
      g.dispatch({ type: 'acceptInvite' });
      for (let t = 0; g.group.includes(mate); t += CONFIG.tickMs) {
        // 20 minutes since step 9 of #481: the route's first quest is handed in after a walk to its hub and its camp.
        if (t > 20 * 60_000) throw new Error('still in the group');
        g.step();
      }
      expect(g.zone.offer).toBeNull();
      expect(g.member(mate.name)).toBeUndefined();
    }
  });
});

describe('the other guilds: who wears what over their head', () => {
  it('the hero and their members wear the hero’s guild once founded, a recruit nothing before it, a stranger their own', () => {
    const g = game(1);
    const me = meMate(g, 'dps');
    const member = { name: 'Lumifoi', cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', level: 10, traits: [] } as unknown as GuildMember;
    expect(guildTagOf(g, me)).toBeUndefined();
    expect(guildTagOf(g, companionMate(member))).toBeUndefined();
    g.player.guild.founded = true;
    g.player.guild.name = 'Les Égarés';
    expect(guildTagOf(g, me)).toBe('Les Égarés');
    expect(guildTagOf(g, companionMate(member))).toBe('Les Égarés');
    expect(guildTagOf(g, stranger(g, 'Les Veilleurs'))).toBe('Les Veilleurs');
    expect(guildTagOf(g, stranger(g))).toBeUndefined();
    expect(guildTagOf(g, { ...stranger(g), pet: true })).toBeUndefined();
  });

  it('an enemy player wears a guild of the other faction, the same every frame', () => {
    const g = game(1);
    const seen = Array.from({ length: 300 }, (_, i): PvpEnemy => ({ name: playerName(CONTENT, i, 'alliance'), race: 'orc', cls: 'Guerrier', gender: 'm', role: 'dps', level: 60 }))
      .map((e) => [enemyGuild(g, e), enemyGuild(g, e)]);
    for (const [a, b] of seen) {
      expect(a).toBe(b);
      if (a) expect(CONTENT.rivalGuilds.horde).toContain(a);
    }
    expect(seen.some(([a]) => a)).toBe(true);
  });
});

describe('the other guilds: the base', () => {
  const problems = (edit: (lists: Record<string, string[]>) => void): string[] => {
    const c = cloneContent();
    edit(c.rivalGuilds);
    return validateContent(c).filter((x) => x.includes('rivalGuilds'));
  };

  it('holds as it is', () => {
    expect(problems(() => {})).toEqual([]);
  });

  it('refuses a faction without guilds, a name twice, a name too long and the hero’s default name', () => {
    expect(problems((l) => (l.horde = []))).not.toEqual([]);
    expect(problems((l) => l.horde.push(l.alliance[0]))).not.toEqual([]);
    expect(problems((l) => l.horde.push('x'.repeat(CONFIG.guild.nameMax + 1)))).not.toEqual([]);
    expect(problems((l) => l.horde.push(CONTENT.guildDefaultName))).not.toEqual([]);
  });
});

describe('the week clock', () => {
  it('counts ISO weeks across a year of 53 weeks', () => {
    expect(weekOrdinal('2027-W01')! - weekOrdinal('2026-W53')!).toBe(1);
    expect(weekOrdinal('2026-W02')! - weekOrdinal('2026-W01')!).toBe(1);
    expect(weekOrdinal('2025-W01')! - weekOrdinal('2024-W52')!).toBe(1);
    expect(weeksSince('2026-W53', '2027-W02')).toBe(2);
    expect(weeksSince('2026-W10', '2026-W08')).toBe(0);
  });

  it('reads a digits id as its number and anything else as unknown', () => {
    expect(weekOrdinal('12')).toBe(12);
    expect(weekOrdinal('hier')).toBeNull();
    expect(weekOrdinal('2026-W54')).toBeNull();
    expect(weeksSince('3', '10')).toBe(7);
    expect(weeksSince('3', '2026-W10')).toBe(0);
    expect(weeksSince(undefined, '10')).toBe(0);
  });

  const found = (weekId?: string): Game => {
    const g = new Game({ content: CONTENT, seed: 3, save: veteranSave(CONTENT) });
    for (let i = 0; i < CONFIG.guild.charter.signatures; i++) g.player.guild.members.push(meMateless(g, i));
    g.player.gold = 10_000;
    g.zone.shop = { t: 0 };
    expect(g.dispatch(weekId ? { type: 'charter', weekId } : { type: 'charter' })).toBe(true);
    return g;
  };
  const meMateless = (g: Game, i: number) => {
    const m = newMember(g, new Rng(i + 1), 'dps', true);
    return { ...m, loyalty: 70, online: true, trial: false, dkp: 0, pace: 1, level: m.level } as never;
  };

  it('the charter founds the guild in the given week, or in the game’s own week without one', () => {
    expect(found('2026-W20').player.guild.foundedWeek).toBe('2026-W20');
    const g = found();
    expect(g.player.guild.foundedWeek).toBe(gameWeek(g.time));
  });
});

describe('the rivals\' progress and ranking', () => {
  const side = 'alliance';
  const guilds = CONTENT.rivalGuilds[side];
  const total = progression(CONTENT).length;

  it('fills slots raid by raid in the content\'s order', () => {
    const order = CONTENT.raids.map((r) => r.id);
    const seq = progression(CONTENT).map((s) => order.indexOf(s.raidId));
    expect(seq).toEqual([...seq].sort((a, b) => a - b));
    expect(total).toBe(CONTENT.raids.reduce((s, r) => s + foughtBosses(r), 0));
  });

  it('never decreases, is capped at the total and never above the week count', () => {
    for (const name of guilds) {
      let prev = 0;
      for (let w = 0; w < 400; w++) {
        const b = rivalBosses(CONTENT, side, name, w);
        expect(b).toBeGreaterThanOrEqual(prev);
        expect(b).toBeLessThanOrEqual(Math.min(total, w));
        prev = b;
      }
    }
    expect(rivalBosses(CONTENT, side, guilds[0], 0)).toBe(0);
  });

  it('the median guild\'s rate is half the top\'s, within the jitter', () => {
    const J = CONFIG.rivals.pace.jitter;
    const n = guilds.length;
    const mid = guilds[Math.round((n - 1) / 2)];
    const ratio = rivalRate(CONTENT, side, mid) / CONFIG.rivals.pace.top;
    expect(ratio).toBeGreaterThan(0.5 * (1 - J) - 0.06);
    expect(ratio).toBeLessThan(0.5 * (1 + J) + 0.06);
  });

  it('ranks a founded guild at its place, leaves an unfounded one out and shows it below the top', () => {
    const g = game(3);
    expect(ranking(g, '10').some((r) => r.hero)).toBe(false);
    expect(ranking(g, '10')).toHaveLength(CONFIG.rivals.shown);
    g.player.guild.founded = true;
    g.player.guild.name = 'Les Tests';
    g.player.guild.foundedWeek = '0';
    const firsts: Record<string, string> = {};
    progression(CONTENT).slice(0, 3).forEach((s) => (firsts[`${s.raidId}:${s.refs[0]}`] = '0'));
    g.player.guild.raidFirsts = firsts;
    const rows = ranking(g, '0');
    expect(rows).toHaveLength(CONFIG.rivals.shown + 1);
    const hero = rows.find((r) => r.hero)!;
    expect(hero.bosses).toBe(3);
    expect(hero.rank).toBe(1);
    const late = ranking(g, '500');
    expect(late.find((r) => r.hero)!.rank).toBeGreaterThan(CONFIG.rivals.shown);
    expect(late).toHaveLength(CONFIG.rivals.shown + 1);
    expect(late[late.length - 1].hero).toBe(true);
    const t = guildTiers(g, 'Les Tests', '0');
    expect(t.tiers.reduce((s, x) => s + x.down, 0)).toBe(3);
    expect(t.firsts).toHaveLength(3);
  });
});

describe('the guild\'s raid firsts', () => {
  const chatOf = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
  const founded = (): Game => {
    const g = game(3);
    Object.assign(g.player.guild, { founded: true, name: 'Les Tests', foundedWeek: '10' });
    g.takeEvents();
    return g;
  };
  const slot = progression(CONTENT)[0];
  const key = `${slot.raidId}:${slot.refs[0]}`;

  it('keeps the first week of a kill and leaves it when the boss falls again', () => {
    const g = founded();
    recordRaidFirst(g, slot.raidId, slot.refs[0], '10');
    recordRaidFirst(g, slot.raidId, slot.refs[0], '14');
    expect(g.player.guild.raidFirsts[key]).toBe('10');
  });

  it('says « première de la faction » once, for a kill in the founding week', () => {
    const g = founded();
    recordRaidFirst(g, slot.raidId, slot.refs[0], '10');
    recordRaidFirst(g, slot.raidId, slot.refs[0], '10');
    const lines = chatOf(g).filter((l) => /première de la faction/.test(l));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(slot.name);
  });

  it('says nothing for a slot the rivals reached earlier', () => {
    const g = founded();
    const k = 3;
    const s = progression(CONTENT)[k];
    const late = String(10 + rivalFirstWeek(CONTENT, 'alliance', k)!.week + 1);
    recordRaidFirst(g, s.raidId, s.refs[0], late);
    expect(g.player.guild.raidFirsts[`${s.raidId}:${s.refs[0]}`]).toBe(late);
    expect(chatOf(g).filter((l) => /première de la faction/.test(l))).toEqual([]);
  });
});
