import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/index.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { guildTagOf } from '../../src/sim/guild.ts';
import { companionMate, meMate, newMember } from '../../src/sim/members.ts';
import { playerName } from '../../src/sim/names.ts';
import { enemyGuild, type PvpEnemy } from '../../src/sim/pvp.ts';
import { rivalGuild } from '../../src/sim/rivals.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import { curve } from '../../src/sim/scale.ts';
import type { GuildMember, Mate } from '../../src/sim/types.ts';
import { cloneContent, CONTENT, dj, game, trainedSave } from './helpers/content.ts';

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
        if (t > 8 * 60_000) throw new Error('still in the group');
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
