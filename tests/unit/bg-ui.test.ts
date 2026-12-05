import { describe, expect, it } from 'vitest';
import { bgBracketText, bgButton, bgChat, bgGuildText, bgPrepStep, bgReloadLine, bgRows } from '../../src/ui/bg-model.ts';
import { guildCandidates } from '../../src/sim/bg/queue.ts';
import type { GuildMember } from '../../src/sim/types.ts';
import { game } from './helpers/content.ts';
import { placesOf } from '../../src/sim/bg/map.ts';
import type { MatchView } from '../../src/sim/bg/types.ts';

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

describe('the chat of a match', () => {
  const side = 'alliance' as const;
  it('writes a line for each event and none for a death or a wave', () => {
    const g = game(1, { level: 25 });
    const c = (e: Parameters<typeof bgChat>[0]) => bgChat(e, g);
    expect(c({ type: 'bgProposal', bg: BG, auto: true })).toBe('Proposition acceptée automatiquement : Arathi Basin.');
    expect(c({ type: 'bgProposal', bg: BG, auto: false })).toBeNull();
    expect(c({ type: 'bgDeclined', bg: BG, expired: true })).toBe("Proposition expirée : tu as quitté la file d'Arathi Basin.");
    expect(c({ type: 'bgDeclined', bg: BG, expired: false })).toBeNull();
    expect(c({ type: 'bgStart', bg: BG })).toBe('La bataille pour Arathi Basin commence dans 2 minutes.');
    expect(c({ type: 'bgGates', bg: BG })).toBe('La bataille pour Arathi Basin a commencé !');
    expect(c({ type: 'bgAssault', bg: BG, place: 'stables', side })).toMatch(/^L'Alliance attaque \S.* ! Sans réaction, elle en prendra le contrôle dans 1 minute\.$/);
    expect(c({ type: 'bgTaken', bg: BG, place: 'farm', side: 'horde' })).toMatch(/^La Horde a pris .+ !$/);
    expect(c({ type: 'bgDefended', bg: BG, place: 'farm', side })).toMatch(/^L'Alliance a défendu .+ !$/);
    expect(c({ type: 'bgNear', bg: BG, side })).toBe("L'Alliance est proche de la victoire !");
    expect(c({ type: 'bgDeath', bg: BG, name: 'x', me: false })).toBeNull();
    expect(c({ type: 'bgWave', bg: BG })).toBeNull();
  });

  it('names the real bases, from the content', () => {
    const g = game(1, { level: 25 });
    const places = g.content.pvp!.battlegrounds.find((b) => b.id === BG)!;
    const id = placesOf(places).find((p) => p.kind === 'base')!;
    expect(bgChat({ type: 'bgTaken', bg: BG, place: id.id, side }, g)).toBe(`L'Alliance a pris ${id.name} !`);
  });

  it('ends on the winner or on a desertion', () => {
    const g = game(1, { level: 25 });
    const view = { winner: 'horde' } as MatchView;
    expect(bgChat({ type: 'bgEnd', bg: BG, won: false, quit: false, score: [0, 2000], view }, g)).toBe('La Horde gagne !');
    expect(bgChat({ type: 'bgEnd', bg: BG, won: false, quit: true, score: [0, 0], view }, g)).toBe('Tu as quitté le champ de bataille. Déserteur pendant 15 min.');
  });

  it('counts the preparation down and writes the reload’s line', () => {
    const g = game(1, { level: 25 });
    g.dispatch({ type: 'bgQueue', bg: BG });
    for (let t = 0; t < 600_000 && g.mode !== 'bg'; t += 1000) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    expect(g.mode).toBe('bg');
    expect(bgPrepStep(g, 2).line).toBeNull();
    for (let t = 0; t < 65_000; t += 5000) g.advance(5000);
    const a = bgPrepStep(g, 2);
    expect(a).toEqual({ said: 1, line: 'La bataille pour Arathi Basin commence dans 1 minute.' });
    for (let t = 0; t < 30_000; t += 5000) g.advance(5000);
    expect(bgPrepStep(g, 1)).toEqual({ said: 0, line: 'La bataille pour Arathi Basin commence dans 30 secondes.' });
    expect(bgPrepStep(g, 0).line).toBeNull();
    const r = game(1, { level: 25 });
    expect(bgReloadLine(r)).toBeNull();
    r.player.bg.deserterMs = 860_000;
    expect(bgReloadLine(r)).toBe('Tu as quitté le champ de bataille : match perdu. Déserteur pendant 14:20.');
  });
});
