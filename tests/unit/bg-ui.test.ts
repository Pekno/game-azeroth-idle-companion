import { describe, expect, it } from 'vitest';
import { bgBracketText, bgButton, bgGuildText, bgRows } from '../../src/ui/bg-model.ts';
import { guildCandidates } from '../../src/sim/bg/queue.ts';
import type { GuildMember } from '../../src/sim/types.ts';
import { game } from './helpers/content.ts';

/* What the battlegrounds' windows say, from the game alone. */

const BG = 'bg:3';
const member = (name: string, level: number): GuildMember => ({
  name, cls: 'Mage', race: 'humain', gender: 'm', role: 'dps', level, loyalty: 80, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1,
});

describe('the finder’s battleground tab', () => {
  it('lists Arathi Basin with its levels, its teams and its wait', () => {
    const rows = bgRows(game(1, { level: 25 }));
    const ab = rows.find((r) => r.id === BG)!;
    expect(ab.name).toBe('Arathi Basin');
    expect(ab.levels).toBe('niv. 20-60');
    expect(ab.teams).toBe('15 contre 15');
    expect(ab.sub).toBe('tranche 20-29 · attente 1 à 5 min');
  });

  it('names the hero’s bracket', () => {
    expect(bgBracketText(game(1, { level: 25 }))).toBe('Ta tranche : niveaux 20-29');
    expect(bgBracketText(game(1, { level: 45 }))).toBe('Ta tranche : niveaux 40-49');
  });

  it('greys the button under level 20 and with a deserter’s wait', () => {
    expect(bgButton(game(1, { level: 19 }), BG)).toEqual({ label: 'Niveau 20 requis', disabled: true });
    expect(bgButton(game(1, { level: 25 }), BG)).toEqual({ label: 'Rejoindre la file', disabled: false });
    const d = game(1, { level: 25 });
    d.player.bg.deserterMs = 754_000;
    expect(bgButton(d, BG)).toEqual({ label: 'Déserteur : 12:34', disabled: true });
  });

  it('offers to leave once queued', () => {
    const g = game(1, { level: 25 });
    expect(g.dispatch({ type: 'bgQueue', bg: BG })).toBe(true);
    expect(bgButton(g, BG)).toEqual({ label: 'Quitter la file', disabled: false });
  });

  it('counts the guild members of the hero’s bracket only', () => {
    const g = game(1, { level: 25 });
    expect(bgGuildText(g)).toBe('');
    Object.assign(g.player.guild, { founded: true, name: 'Les Rats' });
    g.player.guild.members.push(member('Aria', 25));
    expect(bgGuildText(g)).toBe('1 membre de « Les Rats » en ligne dans ta tranche viendra avec toi.');
    g.player.guild.members.push(member('Low', 45));
    expect(guildCandidates(g)).toHaveLength(1);
    g.player.guild.members.push(member('Bob', 22));
    expect(bgGuildText(g)).toBe('2 membres de « Les Rats » en ligne dans ta tranche viendront avec toi.');
  });
});

describe('the queue indicator’s battleground lines', () => {
  it('says nothing with no queue, then names the battleground and its wait', async () => {
    const { bgQueueLines, bgProposalTitle } = await import('../../src/ui/bg-model.ts');
    const g = game(1, { level: 25 });
    expect(bgQueueLines(g)).toBeNull();
    g.dispatch({ type: 'bgQueue', bg: BG });
    expect(bgQueueLines(g)).toEqual({ pill: 'Arathi Basin', title: 'Arathi Basin · tranche 20-29', status: 'En file · attente 1 à 5 min' });
    g.bgQueue!.phase = 'prop';
    expect(bgQueueLines(g)!.status).toBe('Proposition en cours…');
    expect(bgProposalTitle('Arathi Basin')).toBe('Ton champ de bataille est prêt !<br>Arathi Basin');
  });
});
