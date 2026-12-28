import { describe, expect, it } from 'vitest';
import { BG_AV_BOX, bgAvModel, locName, npcShort, bgNightLine, BG_MAP_BOX, BG_MAP_EDGE, BG_MAP_MARK, BG_MAP_CROP, bgMapModel, bgMapPoint, bgBracketText, bgButton, bgHeroLine, bgOrderLine, bgScoreLines, bgTrackerLines, bgChat, bgGuildText, bgPrepStep, bgReloadLine, bgRows, bgScoreHeads, bgScoreRows, bgScoreTexts } from '../../src/ui/bg-model.ts';
import { guildCandidates } from '../../src/sim/bg/queue.ts';
import type { GuildMember } from '../../src/sim/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { game, CLIENT } from './helpers/content.ts';
import { initAssets } from '../../src/assets/index.ts';
import { placesOf } from '../../src/sim/bg/map.ts';
import { matchView } from '../../src/sim/bg/engine.ts';
import type { MatchView, Match } from '../../src/sim/bg/types.ts';
import { alterac } from '../../src/sim/bg/alterac.ts';
import { createMatch } from '../../src/sim/bg/engine.ts';
import { rollTeams } from '../../src/sim/bg/roster.ts';
import { initZoneMaps } from '../../src/assets/zone-maps.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { Game } from '../../src/sim/game.ts';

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

  it('reads the hero’s own bracket from level 10, and Arathi’s row stays at its own', () => {
    const g = game(1, { level: 15 });
    expect(bgBracketText(g)).toBe('Ta tranche : niveaux 10-19');
    expect(bgRows(g).find((r) => r.id === BG)!.sub).toBe('niveau 20 requis');
    expect(bgBracketText(g, BG)).toBe('Niveau 20 requis');
    expect(bgButton(g, BG)).toEqual({ label: 'Niveau 20 requis', disabled: true });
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

  it('counts a level 55 guildmate for a level 60 hero (Alterac Valley’s bracket), not a level 45 one', () => {
    const g = game(1, { level: 60 });
    Object.assign(g.player.guild, { founded: true, name: 'Les Rats' });
    g.player.guild.members.push(member('Low', 45));
    expect(bgGuildText(g)).toBe('Aucun membre de « Les Rats » en ligne dans ta tranche.');
    g.player.guild.members.push(member('Vet', 55));
    expect(bgGuildText(g)).toBe('1 membre de « Les Rats » en ligne dans ta tranche viendra avec toi.');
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
    expect(c({ type: 'bgDeclined', bg: BG, expired: true })).toBe("Proposition expirée : tu as quitté la file (Arathi Basin).");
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

describe('the score lines and the tracker block', () => {
  const inMatch = () => {
    const g = game(1, { level: 25 });
    g.dispatch({ type: 'bgQueue', bg: BG });
    for (let t = 0; t < 600_000 && g.mode !== 'bg'; t += 1000) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    expect(g.mode).toBe('bg');
    return g;
  };

  it('counts the preparation, then drops its line once the gates open', () => {
    const g = inMatch();
    const a = bgScoreLines(matchView(g.match!));
    expect(a.lines.map((l) => l.text)).toEqual(['Bases : 0  Ressources : 0/2000', 'Bases : 0  Ressources : 0/2000']);
    expect(a.lines.map((l) => l.side)).toEqual(['alliance', 'horde']);
    expect(a.prep).toMatch(/^Ouverture des portes dans \d+:\d\d$/);
    expect(bgHeroLine(matchView(g.match!))).toMatch(/^Préparation : ouverture dans /);
    for (let t = 0; t < 130_000; t += 5000) g.advance(5000);
    expect(bgScoreLines(matchView(g.match!)).prep).toBeNull();
  });

  it('reads the order and the hero’s line', () => {
    const g = inMatch();
    const v = matchView(g.match!);
    expect(bgOrderLine(v)).toBe(`Aucun ordre : ${v.players.find((p) => p.me)!.name} choisit seul`);
    const base = v.places.find((p) => p.kind === 'base')!;
    expect(bgOrderLine({ ...v, order: { place: base.id, attack: true } })).toBe(`Ordre : attaquer ${base.name}`);
    expect(bgOrderLine({ ...v, order: { place: base.id, attack: false } })).toBe(`Ordre : défendre ${base.name}`);
    const me = v.players.findIndex((p) => p.me);
    const as = (state: MatchView['players'][number]['state'], extra = {}): MatchView => ({
      ...v, open: true, prepLeft: 0, nextWave: 18_000,
      players: v.players.map((p, i) => (i === me ? { ...p, state, ...extra } : p)),
    });
    expect(bgHeroLine(as('dead'))).toBe('Mort : résurrection dans 0:18');
    expect(bgHeroLine(as('walk', { to: base.id }))).toBe(`En route vers ${base.name}`);
    expect(bgHeroLine(as('idle', { place: base.id }))).toBe(`À ${base.name}`);
    expect(bgHeroLine(as('fight', { place: base.id }))).toMatch(new RegExp(`^Combat à ${base.name} : \\d+ contre \\d+$`));
    expect(bgTrackerLines(v, 'Arathi Basin').title).toBe('Arathi Basin · 0:' + String(Math.floor(v.time / 1000) % 60).padStart(2, '0'));
  });

  it('counts the bases each side holds', () => {
    const v = matchView(inMatch().match!);
    const [b1, b2] = v.places.filter((p) => p.kind === 'base');
    const w = { ...v, score: { alliance: 1240, horde: 10 }, bases: [{ place: b1!.id, holder: 'alliance' as const, assault: null, left: 0 }, { place: b2!.id, holder: 'alliance' as const, assault: null, left: 0 }] };
    expect(bgScoreLines(w).lines.map((l) => l.text)).toEqual(['Bases : 2  Ressources : 1240/2000', 'Bases : 0  Ressources : 10/2000']);
  });
});

describe('the map window', () => {
  const inMatch = () => {
    const g = game(1, { level: 25 });
    g.dispatch({ type: 'bgQueue', bg: BG });
    for (let t = 0; t < 600_000 && g.mode !== 'bg'; t += 1000) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    expect(g.mode).toBe('bg');
    return matchView(g.match!);
  };
  const crop = BG_MAP_CROP[BG]!;

  it('turns a map fraction into pixels of the box, kept BG_MAP_EDGE px inside it (8 on the AV strip)', () => {
    const E = BG_MAP_EDGE;
    const [x, y] = bgMapPoint(crop, [0.5, 0.4]);
    expect(x).toBeGreaterThan(E);
    expect(x).toBeLessThan(BG_MAP_BOX.w - E);
    expect(y).toBeGreaterThan(E);
    expect(y).toBeLessThan(BG_MAP_BOX.h - E);
    expect(bgMapPoint(crop, [0, 0])).toEqual([E, E]);
    expect(bgMapPoint(crop, [1, 1])).toEqual([BG_MAP_BOX.w - E, BG_MAP_BOX.h - E]);
    expect(bgMapPoint(BG_MAP_CROP['bg:1']!, [0, 0], BG_AV_BOX)).toEqual([8, 8]);
  });

  it('keeps the edge at least half a start emblem (18 px × the marks’ scale)', () => {
    expect(BG_MAP_EDGE).toBeGreaterThanOrEqual(Math.round(18 * BG_MAP_MARK) / 2);
  });

  it('keeps the box in the former ratio, so the crops stay undistorted', () => {
    expect(Math.abs(BG_MAP_BOX.w / BG_MAP_BOX.h - 384 / 278)).toBeLessThan(0.01);
  });

  it('keeps each start at least BG_MAP_EDGE px inside the box', () => {
    const m = bgMapModel(inMatch());
    for (const s of m.starts) {
      expect(s.x).toBeGreaterThanOrEqual(BG_MAP_EDGE);
      expect(s.y).toBeGreaterThanOrEqual(BG_MAP_EDGE);
      expect(BG_MAP_BOX.w - s.x).toBeGreaterThanOrEqual(BG_MAP_EDGE);
      expect(BG_MAP_BOX.h - s.y).toBeGreaterThanOrEqual(BG_MAP_EDGE);
    }
  });

  it('draws 5 bases, 2 starts and a dot for each of the 30 players, the hero’s and the guild’s marked', () => {
    const v = inMatch();
    const m = bgMapModel(v);
    expect(m.bases).toHaveLength(5);
    expect(m.starts.map((s) => s.side)).toEqual(['alliance', 'horde']);
    expect(m.dots).toHaveLength(30);
    const me = v.players.find((p) => p.me)!;
    expect(m.dots.filter((d) => d.me).map((d) => d.cls)).toEqual([me.cls]);
    expect(m.dots.find((d) => d.me)!.team).toBe(v.hero);
    const gm = { ...v, players: v.players.map((p, i) => (i === 3 && !p.me ? { ...p, guild: true } : p)) };
    expect(bgMapModel(gm).dots.filter((d) => d.guild)).toHaveLength(1);
    // Players on one start are spread, not stacked.
    const at = new Set(m.dots.map((d) => `${d.x},${d.y}`));
    expect(at.size).toBeGreaterThan(2);
  });

  it('marks the ordered base and the line from the hero’s dot to it, or from his start when he is dead', () => {
    const v = inMatch();
    const base = v.places.find((p) => p.kind === 'base')!;
    expect(bgMapModel(v).order).toBeNull();
    const w: MatchView = { ...v, order: { place: base.id, attack: true } };
    const m = bgMapModel(w);
    const b = m.bases.find((q) => q.id === base.id)!;
    const me = m.dots.find((d) => d.me)!;
    expect(m.bases.filter((q) => q.ordered).map((q) => q.id)).toEqual([base.id]);
    expect(m.order).toEqual({ place: base.id, attack: true, from: [me.x, me.y], to: [b.x, b.y] });
    expect(m.orderLine).toBe(`Ordre : attaquer ${base.name}`);
    const dead: MatchView = { ...w, players: w.players.map((p) => (p.me ? { ...p, state: 'dead' as const } : p)) };
    const s = bgMapModel(dead).starts.find((q) => q.side === v.hero)!;
    expect(bgMapModel(dead).order!.from).toEqual([s.x, s.y]);
  });

  it('leaves the dead without a dot and lists them at their graveyard', () => {
    const v = inMatch();
    const mine = v.players.filter((p) => p.team === v.hero && !p.me).slice(0, 3);
    const gy = v.places.find((p) => p.kind === 'base')!.id;
    const w: MatchView = {
      ...v, nextWave: 12_000,
      players: v.players.map((p) => (mine.includes(p) ? { ...p, state: 'dead' as const, rise: gy } : p)),
    };
    const m = bgMapModel(w);
    expect(m.dots).toHaveLength(27);
    expect(m.bases.find((b) => b.id === gy)!.grave).toBe('✝ 3 · 0:12');
    expect(m.bases.filter((b) => b.grave)).toHaveLength(1);
  });

  it('tells the five states of a base and counts who stands at it', () => {
    const v = inMatch();
    const ids = v.places.filter((p) => p.kind === 'base').map((p) => p.id);
    const foe: 'alliance' | 'horde' = v.hero === 'alliance' ? 'horde' : 'alliance';
    const bases: MatchView['bases'][number][] = [
      { place: ids[0]!, holder: null, assault: null, left: 0 },
      { place: ids[1]!, holder: v.hero, assault: null, left: 0 },
      { place: ids[2]!, holder: foe, assault: null, left: 0 },
      { place: ids[3]!, holder: null, assault: v.hero, left: 42_000 },
      { place: ids[4]!, holder: foe, assault: v.hero, left: 15_000 },
    ];
    const here = (team: 'alliance' | 'horde', n: number) => v.players.filter((p) => p.team === team).slice(0, n).map((p) => p.name);
    const mineAt = new Set(here(v.hero, 3));
    const foesAt = new Set(here(foe, 2));
    const w: MatchView = {
      ...v, bases, order: { place: ids[3]!, attack: true },
      players: v.players.map((p) => (mineAt.has(p.name) || foesAt.has(p.name) ? { ...p, state: 'idle' as const, place: ids[3]! } : p)),
    };
    const m = bgMapModel(w);
    expect(m.bases.map((b) => b.emblem)).toEqual([null, v.hero, foe, v.hero, v.hero]);
    expect(m.bases[3]!.bar).toEqual({ share: 0.7, text: '0:42', side: v.hero });
    expect(m.bases[4]!.bar!.text).toBe('0:15');
    expect(m.bases[1]!.bar).toBeNull();
    expect([m.bases[3]!.mine, m.bases[3]!.theirs]).toEqual([3, 2]);
    expect(m.bases.map((b) => b.ordered)).toEqual([false, false, false, true, false]);
  });
});

describe('the score board', () => {
  const view = (): MatchView => {
    const g = game(1, { level: 25 });
    g.dispatch({ type: 'bgQueue', bg: BG });
    for (let t = 0; t < 600_000 && g.mode !== 'bg'; t += 1000) {
      g.advance(1000);
      g.dispatch({ type: 'bgAccept' });
    }
    const v = matchView(g.match!);
    // Distinct counters, one tie on killing blows broken by deaths, one by name.
    return {
      ...v, honorPts: 412, honorKills: 9, time: 1182_000, score: { alliance: 2000, horde: 1430 }, winner: 'alliance',
      players: v.players.map((p, i) => ({ ...p, kills: i === 0 ? 7 : i === 1 ? 7 : i === 2 ? 7 : i % 3, deaths: i === 0 ? 4 : i === 1 ? 2 : 2 })),
    };
  };

  it('sorts by killing blows, then fewer deaths, then name, over three tabs', () => {
    const v = view();
    const all = bgScoreRows(v, 'all');
    expect(all).toHaveLength(v.players.length);
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1]!, b = all[i]!;
      expect(a.kills > b.kills || (a.kills === b.kills && (a.deaths < b.deaths || (a.deaths === b.deaths && a.full.localeCompare(b.full) <= 0)))).toBe(true);
    }
    const a = bgScoreRows(v, 'alliance');
    const h = bgScoreRows(v, 'horde');
    expect(a.length + h.length).toBe(all.length);
    expect(a.every((r) => r.team === 'alliance' && r.full.endsWith('(A)'))).toBe(true);
    expect(h.every((r) => r.team === 'horde' && r.full.endsWith('(H)'))).toBe(true);
    expect(all.filter((r) => r.me)).toHaveLength(1);
  });

  it('cuts a long name with an ellipsis and keeps the whole one for the title', () => {
    const v = view();
    const long = { ...v, players: v.players.map((p, i) => (i === 0 ? { ...p, name: 'Abcdefghijklmnopqrstuvwxyz' } : p)) };
    const r = bgScoreRows(long, 'all').find((x) => x.full.startsWith('Abcdefghijklmnopqrstuvwxyz'))!;
    expect(r.name).toContain('…');
    expect(r.name.length).toBeLessThan(r.full.length);
  });

  it('names the two counter columns by the rules\' ids', () => {
    expect(bgScoreHeads({ feats: ['assaults', 'defends'] })).toEqual(['Attaquées', 'Défendues']);
    expect(bgScoreHeads({ feats: ['captures', 'returns'] })).toEqual(['Drapeaux capturés', 'Drapeaux ramenés']);
    expect(() => bgScoreHeads({ feats: ['nope', 'defends'] })).toThrow();
  });

  it('says a draw', () => {
    const v = view();
    expect(bgScoreTexts({ ...v, winner: 'draw' }, 'Warsong Gulch', true).title).toBe('Match nul');
    expect(bgChat({ type: 'bgEnd', bg: BG, won: false, quit: false, score: [2, 2], view: { ...v, winner: 'draw' } }, game(1))).toBe("Match nul : aucun camp ne l'emporte.");
  });

  it('says the winner, both scores with the duration, and the honor line', () => {
    const v = view();
    expect(bgScoreTexts(v, 'Arathi Basin', true)).toEqual({
      title: "L'Alliance gagne !", head: 'Alliance 2000 · Horde 1430 · durée 19:42', foot: 'Honneur gagné : 412 · Victoires honorables : 9',
    });
    expect(bgScoreTexts({ ...v, winner: 'horde' }, 'Arathi Basin', true).title).toBe('La Horde gagne !');
    expect(bgScoreTexts(v, 'Arathi Basin', false).title).toBe('Arathi Basin');
  });
});

describe('a battleground night on the HUD', () => {
  const AT = Date.UTC(2026, 11, 1, 21);
  const nightGame = () => {
    const g = game(3, { level: 60 });
    Object.assign(g.player.guild, { founded: true, name: 'Les Rats', tier: 3 });
    for (let i = 0; i < 20; i++) g.player.guild.members.push({ ...member(`Mate${String(i).padStart(2, '0')}`, 60), role: i < 4 ? 'tank' : 'dps' });
    g.dispatch({ type: 'clock', now: Date.UTC(2026, 10, 30, 12) });
    g.dispatch({ type: 'planEvent', kind: 'bg', bg: BG, at: AT, tz: 0, repeat: false });
    for (let t = g.clock; t < AT + 60_000; t += 60_000) g.dispatch({ type: 'clock', now: Math.min(AT + 60_000, t + 60_000) });
    return g;
  };

  it('has no night line out of a window', () => {
    expect(bgNightLine(game(1, { level: 60 }))).toBeNull();
  });

  it('says « en file » between two matches, then the match number, with the end of the window', () => {
    const g = nightGame();
    expect(bgNightLine(g)).toBe('Soirée JcJ · en file · fin 00:00');
    for (let t = 0; t < 30 * 60_000 && g.mode !== 'bg'; t += 1000) g.advance(1000);
    expect(g.mode).toBe('bg');
    expect(bgNightLine(g)).toBe('Soirée JcJ · match 1 · fin 00:00');
  });

  it('turns the finder’s button and guild line into the night’s stop', () => {
    const g = nightGame();
    expect(bgButton(g, BG)).toEqual({ label: 'Arrêter la soirée', disabled: false });
    expect(bgGuildText(g)).toMatch(/^Soirée JcJ en cours : (\d+ inscrits? en ligne viendr(ont|a)|aucun inscrit en ligne ne vient) avec toi\.$/);
    expect(g.dispatch({ type: 'nightStop' })).toBe(true);
    expect(bgNightLine(g)).toBeNull();
    expect(bgButton(g, BG).label).not.toBe('Arrêter la soirée');
  });
});

describe('Warsong Gulch’s texts', () => {
  const W = 'bg:2';
  const wview = (): MatchView => {
    const g = game(4);
    g.player.level = 60;
    g.dispatch({ type: 'bgQueue', bg: W });
    for (let i = 0; i < 6 * 60 && g.mode !== 'bg'; i++) {
      g.advance(10_000);
      g.dispatch({ type: 'bgAccept' });
    }
    expect(g.mode).toBe('bg');
    return matchView(g.match!);
  };
  const home = { state: 'home', carrier: null, place: '', left: 0, pos: [0, 0] } as const;
  const withFlags = (v: MatchView, flags: Partial<Record<'alliance' | 'horde', Partial<NonNullable<MatchView['flags']>['horde']>>>, over: Partial<MatchView> = {}): MatchView =>
    ({ ...v, open: true, ...over, flags: { alliance: { ...home, ...flags.alliance }, horde: { ...home, ...flags.horde } } }) as MatchView;
  const hero = (v: MatchView) => v.players.find((p) => p.me)!;

  it('has the rows, the crop margins and the scene', () => {
    const v = wview();
    expect(v.bg).toBe(W);
    const crop = BG_MAP_CROP[W]!;
    const [a, h] = [v.places.find((p) => p.id === 'room:alliance')!, v.places.find((p) => p.id === 'room:horde')!];
    const [ax, ay] = bgMapPoint(crop, a.map);
    const [hx, hy] = bgMapPoint(crop, h.map);
    for (const x of [ax, hx]) {
      expect(x).toBeGreaterThanOrEqual(60);
      expect(BG_MAP_BOX.w - x).toBeGreaterThanOrEqual(60);
    }
    expect(ay).toBeGreaterThanOrEqual(30);
    expect(BG_MAP_BOX.h - hy).toBeGreaterThanOrEqual(56);
    // Undistorted: the box's ratio against the crop's, as the picture's own (Arathi's 0.56 ÷ 0.61).
    const ratio = (c: readonly number[]) => (c[2]! - c[0]!) / (c[3]! - c[1]!);
    expect(ratio(crop)).toBeCloseTo(ratio(BG_MAP_CROP['bg:3']!), 1);
  });

  it('keeps Warsong’s starts at least BG_MAP_EDGE px inside the box', () => {
    for (const s of bgMapModel(wview()).starts) {
      expect(Math.min(s.x, s.y, BG_MAP_BOX.w - s.x, BG_MAP_BOX.h - s.y)).toBeGreaterThanOrEqual(BG_MAP_EDGE);
    }
  });

  it('keeps Warsong’s bases and its order’s line inside the box', () => {
    const v = wview();
    const inside = (x: number, y: number) => expect(x >= 0 && y >= 0 && x <= BG_MAP_BOX.w && y <= BG_MAP_BOX.h).toBe(true);
    const own = v.hero;
    const m = bgMapModel({ ...v, order: { place: `flag:${own === 'alliance' ? 'horde' : 'alliance'}`, attack: true } } as MatchView);
    for (const b of m.bases) inside(b.x, b.y);
    expect(m.order).not.toBeNull();
    inside(m.order!.from[0], m.order!.from[1]);
    inside(m.order!.to[0], m.order!.to[1]);
  });

  it('writes each side’s score line with its own flag’s state, and cuts a long carrier’s name', () => {
    const v = wview();
    const lines = (f: Parameters<typeof withFlags>[1], over?: Partial<MatchView>) => bgScoreLines(withFlags({ ...v, score: { alliance: 1, horde: 0 } }, f, over)).lines.map((l) => l.text);
    expect(lines({})).toEqual(['Drapeaux : 1/3 · drapeau à la base', 'Drapeaux : 0/3 · drapeau à la base']);
    expect(lines({ horde: { state: 'carried', carrier: 'Elwyna' } })[1]).toBe('Drapeaux : 0/3 · drapeau pris par Elwyna');
    expect(lines({ horde: { state: 'carried', carrier: 'Abcdefghijklmnopqrstuvwxyz' } })[1]).toBe('Drapeaux : 0/3 · drapeau pris par Abcdefghijk…');
    expect(lines({ alliance: { state: 'dropped', left: 7000 } })[0]).toBe('Drapeaux : 1/3 · drapeau au sol 0:07');
    expect(lines({ alliance: { state: 'back', left: 18_000 } })[0]).toBe('Drapeaux : 1/3 · drapeau de retour dans 0:18');
  });

  it('says « Match long » past the cue, and only there', () => {
    const v = wview();
    const long = (time: number) => bgScoreLines(withFlags(v, {}, { time })).long;
    expect(long(CONFIG.bg.warsong.longMs - 1)).toBeNull();
    expect(long(CONFIG.bg.warsong.longMs + 1000)).toBe('Match long : fin forcée dans 90 min');
    expect(long(CONFIG.bg.warsong.capMs - 1000)).toBe('Match long : fin forcée dans 1 min');
    expect(bgScoreLines({ ...v, flags: null, time: CONFIG.bg.warsong.longMs + 1000 }).long).toBeNull();
  });

  it('writes the order by its aim and the flag’s state', () => {
    const v = wview();
    const me = hero(v);
    const foe = me.team === 'alliance' ? 'horde' : 'alliance';
    const own = me.team;
    const foeWord = foe === 'horde' ? 'la Horde' : "l'Alliance";
    const ord = (place: string, flags: Parameters<typeof withFlags>[1], players?: MatchView['players']) =>
      bgOrderLine(withFlags({ ...v, hero: own, ...(players ? { players } : {}), order: { place, attack: place === `flag:${foe}` } }, flags));
    expect(ord(`flag:${foe}`, {})).toBe(`Ordre : prendre le drapeau de ${foeWord}`);
    expect(ord(`flag:${foe}`, { [foe]: { state: 'carried', carrier: 'Elwyna' } })).toBe(`Ordre : escorter Elwyna (drapeau de ${foeWord})`);
    expect(ord(`flag:${foe}`, { [foe]: { state: 'dropped', left: 5000 } })).toBe('Ordre : ramasser le drapeau');
    expect(ord(`flag:${own}`, {})).toBe(`Ordre : défendre ${own === 'alliance' ? 'le fort d’Aile-argent' : 'la scierie des Chanteguerres'}`);
    expect(ord(`flag:${own}`, { [own]: { state: 'carried', carrier: 'Grukk' } })).toBe('Ordre : poursuivre Grukk');
    expect(ord(`flag:${foe}`, { [foe]: { state: 'carried', carrier: me.name } })).toBe('Ordre : ramener le drapeau');
    expect(ord('mid', {})).toBe('Ordre : tenir le milieu');
  });

  it('says the hero carries, and names the middle', () => {
    const v = wview();
    const me = hero(v);
    const foe = me.team === 'alliance' ? 'horde' : 'alliance';
    const carry = withFlags({ ...v, hero: me.team }, { [foe]: { state: 'carried', carrier: me.name } });
    expect(bgHeroLine(carry)).toBe(`Tu portes le drapeau de ${foe === 'horde' ? 'la Horde' : "l'Alliance"}`);
    const at = { ...v, open: true, players: v.players.map((p) => (p.me ? { ...p, state: 'idle' as const, place: 'mid' } : p)) };
    expect(bgHeroLine(at)).toBe('Au milieu');
  });

  it('says the four flag events in the chat', () => {
    const g = game(1);
    const say = (e: object) => bgChat({ bg: W, ...e } as never, g);
    expect(say({ type: 'bgFlagTaken', flag: 'horde', by: 'Elwyna' })).toBe('Elwyna a pris le drapeau de la Horde !');
    expect(say({ type: 'bgFlagDropped', flag: 'horde', by: 'Elwyna' })).toBe('Le drapeau de la Horde a été lâché par Elwyna !');
    expect(say({ type: 'bgFlagReturned', flag: 'alliance', by: 'Grukk' })).toBe("Grukk a ramené le drapeau de l'Alliance à sa base !");
    expect(say({ type: 'bgFlagReturned', flag: 'horde', by: null })).toBe('Le drapeau de la Horde est retourné à sa base.');
    expect(say({ type: 'bgCapture', flag: 'horde', side: 'alliance', by: 'Elwyna' })).toBe('Elwyna a capturé le drapeau de la Horde !');
  });

  it('puts the flags on the map: on its room, on its carrier, on the ground with a bar, and the order follows', () => {
    const v = wview();
    const me = hero(v);
    const own = me.team;
    const foe = own === 'alliance' ? 'horde' : 'alliance';
    const crop = BG_MAP_CROP[W]!;
    const room = (s: string) => bgMapPoint(crop, v.places.find((p) => p.id === `room:${s}`)!.map);
    const at = (s: string) => ({ pos: v.places.find((p) => p.id === `room:${s}`)!.map as [number, number] });
    // Home: each flag sits on its room; the rooms wear their side's emblem; the middle is a grey ring named « Le milieu ».
    const m0 = bgMapModel(withFlags(v, { alliance: at('alliance'), horde: at('horde') }));
    expect(m0.flags.map((f) => [f.side, f.x, f.y])).toEqual([['alliance', ...room('alliance')], ['horde', ...room('horde')]]);
    expect(m0.bases.find((b) => b.id === `room:${own}`)).toMatchObject({ kind: 'flag', holder: own, emblem: own, bar: null });
    expect(m0.bases.find((b) => b.id === 'mid')).toMatchObject({ kind: 'mid', name: 'Le milieu', emblem: null });
    // Carried by an ally: on his dot (his pos); the order on the flag ends at the flag, and follows the carrier.
    const ally = v.players.find((p) => p.team === own && !p.me)!;
    const carried = withFlags({ ...v, hero: own, order: { place: `flag:${foe}`, attack: true } }, { [foe]: { state: 'carried', carrier: ally.name, pos: ally.pos as [number, number] } });
    const mc = bgMapModel(carried);
    const f = mc.flags.find((q) => q.side === foe)!;
    expect(f).toMatchObject({ state: 'carried', text: ally.name, bar: null, ordered: true });
    expect(mc.order!.to).toEqual([f.x, f.y]);
    expect(mc.carryLine).toBeNull();
    // Dropped: the bar is the share of the drop's time left; coming back: the clock, no bar.
    const md = bgMapModel(withFlags(v, { [foe]: { state: 'dropped', left: CONFIG.bg.warsong.dropMs / 2, pos: [0.5, 0.5] } }));
    expect(md.flags.find((q) => q.side === foe)).toMatchObject({ state: 'dropped', bar: 0.5, text: '0:05' });
    const mb = bgMapModel(withFlags(v, { [foe]: { state: 'back', left: 18_000 } }));
    expect(mb.flags.find((q) => q.side === foe)).toMatchObject({ state: 'back', bar: null, text: '0:18' });
    // The hero carries: the way home leads.
    const hc = bgMapModel(withFlags({ ...v, hero: own }, { [foe]: { state: 'carried', carrier: me.name } }));
    expect(hc.carryLine).toBe(`Tu portes le drapeau : retour ${own === 'alliance' ? 'au fort d’Aile-argent' : 'à la scierie des Chanteguerres'}`);
  });
});

describe('Alterac Valley counters and bracket (#236)', () => {
  it('names the four counters of Alterac Valley', () => {
    expect(bgScoreHeads({ feats: ['gyAssaults', 'gyDefends', 'towerAssaults', 'towerDefends'] })).toEqual(['Cimetières attaqués', 'Cimetières défendus', 'Tours attaquées', 'Tours défendues']);
  });
});

describe('Alterac Valley’s texts', () => {
  const AV = 'bg:1';
  const def = (g: Game) => g.content.pvp!.battlegrounds.find((b) => b.id === AV)!;
  const make = (hero: 'alliance' | 'horde' = 'alliance'): { g: Game; match: Match } => {
    const g = game(1, hero === 'horde' ? { race: 'orc', cls: 'Guerrier', level: 60 } : { level: 60 });
    const match = createMatch(g, def(g), alterac, 1, rollTeams(g, new Rng(1), def(g)));
    match.open = true;
    match.openedAt = CONFIG.bg.prepMs;
    match.time = CONFIG.bg.prepMs;
    return { g, match };
  };
  const view = (m: Match): MatchView => matchView(m);

  it('lists it in the finder from level 51 with its own bracket', () => {
    const g = game(1, { level: 60 });
    const row = bgRows(g).find((r) => r.id === AV)!;
    expect(row.name).toBe('Alterac Valley');
    expect(row.levels).toBe('niv. 51-60');
    expect(row.teams).toBe('40 contre 40');
    expect(row.sub).toBe('tranche 51-60 · attente 1 à 5 min');
    expect(bgButton(game(1, { level: 50 }), AV)).toEqual({ label: 'Niveau 51 requis', disabled: true });
    expect(bgButton(game(1, { level: 51 }), AV)).toEqual({ label: 'Rejoindre la file', disabled: false });
    expect(bgBracketText(g, AV)).toBe('Ta tranche : niveaux 51-60');
    expect(bgBracketText(g, BG)).toBe('Ta tranche : niveaux 60');
  });

  it('writes each side’s defence on its score line, the general’s marshals in the side’s own word', () => {
    const { match } = make();
    const v = view(match);
    expect(bgScoreLines(v).lines.map((l) => l.text)).toEqual([
      'Tours 4/4 · Capit. en vie · Gén. 4 maréchaux',
      'Tours 4/4 · Capit. en vie · Gén. 4 maîtres',
    ]);
    for (const n of match.npcs) if (n.side === 'horde' && n.kind === 'marshal') n.dead = true;
    match.npcs.find((n) => n.kind === 'marshal' && n.side === 'horde')!.dead = false;
    match.npcs.find((n) => n.kind === 'captain' && n.side === 'alliance')!.dead = true;
    match.av!.destroyed['tower:8'] = true;
    const t = bgScoreLines(view(match)).lines.map((l) => l.text);
    expect(t[0]).toBe('Tours 3/4 · Capit. mort · Gén. 4 maréchaux');
    expect(t[1]).toBe('Tours 4/4 · Capit. en vie · Gén. 1 maître');
    match.npcs.find((n) => n.kind === 'general' && n.side === 'horde')!.dead = true;
    expect(bgScoreLines(view(match)).lines[1]!.text).toContain('Gén. mort');
  });

  it('says « Match long » past av.longMs, and never before the gates, nor once won', () => {
    const { match } = make();
    const long = (time: number, over: Partial<MatchView> = {}) => bgScoreLines({ ...view(match), time, ...over }).long;
    expect(long(CONFIG.bg.av.longMs - 1000)).toBeNull();
    expect(long(CONFIG.bg.av.longMs)).toBe("Match long : seule la mort d'un général y met fin");
    expect(long(CONFIG.bg.av.longMs, { winner: 'alliance' })).toBeNull();
    expect(long(CONFIG.bg.av.longMs, { open: false })).toBeNull();
  });

  it('writes the chat lines with the dump’s names', () => {
    const { g } = make();
    expect(bgChat({ type: 'bgAssault', bg: AV, place: 'av:tower:12', side: 'alliance', name: 'Iceblood Tower' }, g)).toBe("L'Alliance attaque Iceblood Tower !");
    expect(bgChat({ type: 'bgTower', bg: AV, tower: 'tower:11', name: 'Iceblood Tower', side: 'horde', state: 'destroyed' }, g)).toBe('Iceblood Tower est détruite !');
    expect(bgChat({ type: 'bgTaken', bg: AV, place: 'av:gy:169', side: 'horde', name: 'Snowfall Grave' }, g)).toBe('La Horde a pris Snowfall Grave.');
    expect(bgChat({ type: 'bgDefended', bg: AV, place: 'av:gy:169', side: 'alliance', name: 'Snowfall Grave' }, g)).toBe("L'Alliance a défendu Snowfall Grave.");
    // The French names take their article, and a bunker its gender.
    expect(bgChat({ type: 'bgAssault', bg: AV, place: 'x', side: 'horde', name: 'Écuries' }, g)).toBe('La Horde attaque les écuries !');
    expect(bgChat({ type: 'bgTaken', bg: AV, place: 'x', side: 'horde', name: 'Antre des Profanateurs' }, g)).toBe('La Horde a pris l’antre des Profanateurs.');
    expect(bgChat({ type: 'bgTower', bg: AV, tower: 'x', name: 'Fortin de Gîtepierre', side: 'alliance', state: 'destroyed' }, g)).toBe('Le fortin de Gîtepierre est détruit !');
    expect(bgChat({ type: 'bgTower', bg: AV, tower: 'x', name: 'Tour de Glace-sang', side: 'horde', state: 'destroyed' }, g)).toBe('La tour de Glace-sang est détruite !');
    expect(bgChat({ type: 'bgNpcDead', bg: AV, npc: 'x', name: 'Captain Galvangar', kind: 'captain', side: 'horde' }, g)).toBe('Le capitaine Galvangar est mort !');
    expect(bgChat({ type: 'bgNpcDead', bg: AV, npc: 'x', name: 'Slidore', kind: 'guard', side: 'horde' }, g)).toBeNull();
    const general = bgChat({ type: 'bgGeneral', bg: AV, side: 'horde' }, g)!;
    expect(general).toMatch(/ est attaqué !$/);
    expect(general).toContain(npcShort(g.content.creatures[def(g).av!.generals.horde.npc]!.name));
    expect(bgChat({ type: 'bgEnd', bg: AV, won: true, quit: false, score: [1, 0], view: { winner: 'alliance' } as MatchView }, g)).toBe("L'Alliance gagne !");
    // The two others keep their own lines.
    expect(bgChat({ type: 'bgAssault', bg: BG, place: 'x', side: 'horde' }, g)).toContain('Sans réaction');
  });

  it('cuts a captain’s name to the one a player says', () => {
    expect(npcShort('Captain Galvangar')).toBe('Galvangar');
    expect(npcShort('Balinda Stonehearth')).toBe('Balinda');
    expect(npcShort("Drek'Thar")).toBe("Drek'Thar");
  });

  it('writes the order and the hero’s line with the objective’s name', () => {
    const { g, match } = make();
    const me = match.players.find((p) => p.me)!;
    expect(bgOrderLine(view(match))).toMatch(/^Aucun ordre/);
    match.order = { place: 'av:gy:169', attack: true };
    expect(bgOrderLine(view(match))).toBe(`Ordre : attaquer ${match.places.find((p) => p.id === 'av:gy:169')!.name}`);
    match.order = { place: 'av:gy:689', attack: false };
    expect(bgOrderLine(view(match))).toMatch(/^Ordre : défendre /);
    Object.assign(me, { state: 'idle', place: 'av:gy:169' });
    expect(bgHeroLine(view(match))).toBe(`À ${match.places.find((p) => p.id === 'av:gy:169')!.name}`);
    expect(g.mode).not.toBe('bg');
  });

  it('names the four counters', () => {
    const { match } = make();
    expect(bgScoreHeads(view(match))).toEqual(['Cimetières attaqués', 'Cimetières défendus', 'Tours attaquées', 'Tours défendues']);
  });

  describe('the list and the strip', () => {
    const park = (match: Match): void => { for (const p of match.players) Object.assign(p, { state: 'dead' }); };
    const stand = (match: Match, side: 'alliance' | 'horde', at: string, n: number): void => {
      for (const p of match.players.filter((x) => x.team === side && x.state === 'dead').slice(0, n)) Object.assign(p, { state: 'idle', place: at, to: null });
    };

    it('has the box’s crop with every place inside it', () => {
      const { match } = make();
      const v = view(match);
      const crop = BG_MAP_CROP[AV]!;
      for (const p of v.places) {
        const [x, y] = bgMapPoint(crop, p.map, BG_AV_BOX);
        expect(x).toBeGreaterThanOrEqual(12);
        expect(BG_AV_BOX.w - x).toBeGreaterThanOrEqual(12);
        expect(y).toBeGreaterThanOrEqual(24);
        expect(BG_AV_BOX.h - y).toBeGreaterThanOrEqual(24);
      }
      // Undistorted on a 900 × 600 picture.
      expect(((crop[2] - crop[0]) * 900) / ((crop[3] - crop[1]) * 600)).toBeCloseTo(BG_AV_BOX.w / BG_AV_BOX.h, 2);
    });

    it('lists the 13 places in the road’s order with the marks, counts and facts', () => {
      const { match } = make();
      park(match);
      const m0 = bgAvModel(view(match));
      expect(m0.rows.map((r) => r.id)).toEqual(['av:keep:alliance', 'av:tower:8', 'av:gy:689', 'av:tower:9', 'av:captain:alliance', 'av:tower:10', 'av:gy:169', 'av:gy:749', 'av:captain:horde', 'av:tower:12', 'av:gy:690', 'av:tower:13', 'av:keep:horde']);
      const row = (id: string) => m0.rows.find((r) => r.id === id)!;
      expect(row('av:gy:689').mark).toBe('[A]');
      expect(row('av:keep:horde').subs.map((s) => s.text)).toContain('Général · 4 maîtres de guerre');
      expect(row('av:keep:alliance').subs.map((s) => s.text)).toContain('Général · 4 maréchaux');
      expect(row('av:tower:9').subs.map((s) => s.text)).toEqual(['Gardes : 4/4']);
      expect(row('av:captain:alliance').subs.map((s) => s.text)[0]).toBe('Balinda : en vie');
      expect(row('av:captain:horde').subs.map((s) => s.text)).toContain('Galvangar : en vie');
      expect(row('av:tower:9').count).toBe('0 – 0');
      // Two objectives at a place: each named, one fact a line.
      expect(row('av:tower:10').subs.map((s) => s.text)).toEqual(expect.arrayContaining([expect.stringMatching(/ : \[[AH-]\]$/)]));
    });

    it('shows the guards’ note only while a guard lives and an enemy stands there, and the burn’s bar', () => {
      const { match } = make();
      park(match);
      const t = match.av!.objectives.find((o) => o.id === 'tower:9')!;
      stand(match, 'horde', t.place, 3);
      stand(match, 'alliance', 'av:gy:689', 2);
      const m1 = bgAvModel(view(match));
      const r = m1.rows.find((x) => x.id === t.place)!;
      expect(r.count).toBe('0 – 3');
      expect(r.subs).toEqual([{ text: 'Gardes : 4/4', dim: false, bar: null }, { text: 'imprenable tant que les gardes vivent', dim: true, bar: null }]);
      for (const n of match.npcs) if (n.tower === 'tower:9') n.dead = true;
      match.bases['tower:9']!.assault = 'horde';
      match.bases['tower:9']!.left = CONFIG.bg.av.burnMs / 2;
      const r2 = bgAvModel(view(match)).rows.find((x) => x.id === t.place)!;
      expect(r2.subs.map((s) => s.text)).toEqual(['Gardes : 0/4', '2:00']);
      expect(r2.subs[1]!.bar).toEqual({ share: 0.5, side: 'horde' });
      expect(r2.mark).toBe('[H>A]');
      match.av!.destroyed['tower:9'] = true;
      const r3 = bgAvModel(view(match)).rows.find((x) => x.id === t.place)!;
      expect(r3.mark).toBe('[✕]');
      expect(r3.subs).toEqual([]);
    });

    it('says the hero’s side seated against a boss, his dead and the captain’s death', () => {
      const { match } = make();
      park(match);
      const v = view(match);
      const dead = match.players.filter((p) => p.team === 'alliance').slice(0, 3);
      for (const p of dead) Object.assign(p, { state: 'dead', place: 'av:gy:689' });
      const m = bgAvModel(view(match));
      const rise = view(match).players.find((p) => p.team === 'alliance')!.rise!;
      expect(m.rows.find((r) => r.id === rise)!.grave).toMatch(/^✝ 3 · /);
      expect(v.av).not.toBeNull();
      const seatedView = { ...view(match), av: { ...view(match).av!, places: view(match).av!.places.map((p) => p.place === 'av:keep:horde' ? { ...p, here: { alliance: 9, horde: 2 }, seated: { alliance: { n: 9, max: 15 }, horde: { n: 2, max: 5 } } } : p) } };
      const r = bgAvModel(seatedView).rows.find((x) => x.id === 'av:keep:horde')!;
      expect(r.subs.map((s) => s.text)).toContain('Ton camp : 9 / 15');
      expect(r.count).toBe('9 – 2');
      match.npcs.find((n) => n.kind === 'captain' && n.side === 'horde')!.dead = true;
      expect(bgAvModel(view(match)).rows.find((x) => x.id === 'av:captain:horde')!.subs.map((s) => s.text)).toContain('Galvangar : mort');
    });

    it('draws the objectives with the client’s icon for their state, the starts, the dots and the order’s ends', () => {
      const { match } = make();
      park(match);
      stand(match, 'alliance', 'av:gy:689', 5);
      match.order = { place: 'av:tower:9', attack: false };
      const m = bgAvModel(view(match));
      const icon = (id: string) => m.icons.find((i) => i.id === id)!;
      expect(icon('tower:9').icon).toBe('bgPoi:tower:alliance');
      expect(icon('tower:9').ordered).toBe(true);
      expect(icon('gy:169').icon).toBe('bgPoi:graveyard:neutral');
      match.bases['gy:689']!.assault = 'horde';
      match.av!.destroyed['tower:12'] = true;
      const m2 = bgAvModel(view(match));
      expect(m2.icons.find((i) => i.id === 'gy:689')!.icon).toBe('bgPoi:graveyard:assault-horde');
      expect(m2.icons.find((i) => i.id === 'tower:12')!.icon).toBe('bgPoi:tower:destroyed');
      expect(m2.icons.filter((i) => i.place === 'av:tower:8').map((i) => i.x)).toHaveLength(2);
      expect(new Set(m2.icons.filter((i) => i.place === 'av:tower:8').map((i) => i.x)).size).toBe(2);
      expect(m.starts.map((s) => s.side)).toEqual(['alliance', 'horde']);
      expect(m.dots.length).toBe(5);
      for (const d of m.dots) { expect(d.x).toBeLessThanOrEqual(BG_AV_BOX.w); expect(d.y).toBeLessThanOrEqual(BG_AV_BOX.h); }
      expect(m.order).toMatchObject({ place: 'av:tower:9', attack: false });
      expect(m.orderLine).toMatch(/^Ordre : défendre /);
    });
  });
});

describe('the name over the minimap', () => {
  it('is the battleground’s during a match, the zone’s with none', () => {
    const g = game(1, { level: 60 });
    const zone = g.zoneDef().name;
    expect(locName(g)).toBe(zone);
    const def = g.content.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
    g.match = createMatch(g, def, alterac, 1, rollTeams(g, new Rng(1), def));
    expect(locName(g)).toBe('Alterac Valley');
    g.match = null;
    expect(locName(g)).toBe(zone);
  });
});

describe('the minimap in a battleground', () => {
  it('draws the battleground’s own map with the hero at his place, the zone’s map with no match', async () => {
    const { battlegroundMap } = await import('../../src/render/minimap.ts');
    const g = game(1, { level: 60 });
    expect(battlegroundMap(g)).toBeNull();
    const def = g.content.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
    g.match = createMatch(g, def, alterac, 1, rollTeams(g, new Rng(1), def));
    g.mode = 'bg';
    const me = matchView(g.match).players.find((p) => p.me)!;
    expect(battlegroundMap(g)).toEqual({ id: `zoneMap:${def.area}`, at: [me.pos[0], me.pos[1]] });
    g.mode = 'zone';
    expect(battlegroundMap(g)).toBeNull();
  });

  it('draws the match’s picture with its window centred on the hero’s fraction of it', async () => {
    const { drawMinimap, zoneWindow } = await import('../../src/render/minimap.ts');
    const g = game(1, { level: 60 });
    const def = g.content.pvp!.battlegrounds.find((b) => b.id === 'bg:1')!;
    g.match = createMatch(g, def, alterac, 1, rollTeams(g, new Rng(1), def));
    g.mode = 'bg';
    const me = matchView(g.match).players.find((p) => p.me)!;
    const made: { src: string; naturalWidth: number; naturalHeight: number; onload?: () => void; onerror?: () => void }[] = [];
    class FakeImage {
      naturalWidth = 900;
      naturalHeight = 600;
      complete = true;
      onload?: () => void;
      onerror?: () => void;
      private s = '';
      get src(): string { return this.s; }
      set src(v: string) { this.s = v; made.push(this as never); }
    }
    (globalThis as { Image?: unknown }).Image = FakeImage;
    const fakeCanvas = () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}, drawImage() {} }), toDataURL: () => 'data:' });
    (globalThis as { document?: unknown }).document = { createElement: fakeCanvas };
    initAssets(CLIENT);
    initZoneMaps({ [`${def.area}.png`]: 'maps/bg.png' });
    const calls: unknown[][] = [];
    const ctx = {
      canvas: { width: 168, height: 168, classList: { add() {} } },
      clearRect() {}, fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {},
      drawImage: (...a: unknown[]) => { calls.push(a); },
    };
    try {
      // The arrow's twin is the atlas's (not loaded here): the map is drawn before it, which is what this checks.
      try { drawMinimap(ctx as never, g, null); } catch (e) { if (!/ui:minimapArrow/.test(String(e))) throw e; }
      expect(made.length).toBeGreaterThan(0);
      const drawn = calls.find((a) => a.length === 9);
      expect(drawn).toBeDefined();
      expect(drawn![0]).toBe(made[0]);
      const k = 3;
      const [sx, sy, side] = zoneWindow(me.pos[0] * (900 / k), me.pos[1] * (600 / k), k);
      expect(drawn!.slice(1, 4)).toEqual([sx, sy, side]);
    } finally {
      delete (globalThis as { Image?: unknown }).Image;
      delete (globalThis as { document?: unknown }).document;
    }
  });
});
