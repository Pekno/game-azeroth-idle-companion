import { describe, expect, it } from 'vitest';
import { bgNightLine, BG_MAP_BOX, BG_MAP_CROP, bgMapModel, bgMapPoint, bgBracketText, bgButton, bgHeroLine, bgOrderLine, bgScoreLines, bgTrackerLines, bgChat, bgGuildText, bgPrepStep, bgReloadLine, bgRows, bgScoreHeads, bgScoreRows, bgScoreTexts } from '../../src/ui/bg-model.ts';
import { guildCandidates } from '../../src/sim/bg/queue.ts';
import type { GuildMember } from '../../src/sim/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { game } from './helpers/content.ts';
import { placesOf } from '../../src/sim/bg/map.ts';
import { matchView } from '../../src/sim/bg/engine.ts';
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

  it('reads the hero’s own bracket from level 10, and Arathi’s row stays at its own', () => {
    const g = game(1, { level: 15 });
    expect(bgBracketText(g)).toBe('Ta tranche : niveaux 10-19');
    expect(bgRows(g).find((r) => r.id === BG)!.sub).toBe('tranche 20-29 · attente 1 à 5 min');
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

  it('turns a map fraction into pixels of the box, kept 8 px inside it', () => {
    const [x, y] = bgMapPoint(crop, [0.5, 0.4]);
    expect(x).toBeGreaterThan(8);
    expect(x).toBeLessThan(BG_MAP_BOX.w - 8);
    expect(y).toBeGreaterThan(8);
    expect(y).toBeLessThan(BG_MAP_BOX.h - 8);
    expect(bgMapPoint(crop, [0, 0])).toEqual([8, 8]);
    expect(bgMapPoint(crop, [1, 1])).toEqual([BG_MAP_BOX.w - 8, BG_MAP_BOX.h - 8]);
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
    expect(ord(`flag:${own}`, {})).toBe(`Ordre : défendre ${own === 'alliance' ? 'Silverwing Hold' : 'Warsong Lumber Mill'}`);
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
    expect(hc.carryLine).toBe(`Tu portes le drapeau : retour à ${own === 'alliance' ? 'Silverwing Hold' : 'Warsong Lumber Mill'}`);
  });
});

describe('Alterac Valley counters and bracket (#236)', () => {
  it('names the four counters of Alterac Valley', () => {
    expect(bgScoreHeads({ feats: ['gyAssaults', 'gyDefends', 'towerAssaults', 'towerDefends'] })).toEqual(['Cimetières attaqués', 'Cimetières défendus', 'Tours attaquées', 'Tours défendues']);
  });
});
