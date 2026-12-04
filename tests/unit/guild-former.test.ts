import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { veteranSave } from './helpers/gear.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { addContact, guildStep, inviteContact, kickMember, quitGuild, refreshApplicants, rejectTrial, reckonedMastery, setMemberNote, trainBlock, trainGain, trainMember, trainPrice } from '../../src/sim/guild.ts';
import { masteryOf, masteryRange } from '../../src/sim/mastery.ts';
import { newMember } from '../../src/sim/members.ts';
import { playerName } from '../../src/sim/names.ts';
import type { ClassId, FormerSave, GuildMember, Role, Trait } from '../../src/sim/types.ts';

/*
 * The former members (#76, 2026-11-15): a rejected trial and a recruit removed before the charter are kept in `guild.former` and can be invited
 * again; the notes (#75); the training from the range (the reckoned mastery); « Masquer hors ligne ».
 */

const VETERAN = veteranSave(CONTENT);
const G = CONFIG.guild;
const CLASSES: Record<Role, ClassId[]> = { tank: ['Guerrier'], heal: ['Prêtre'], dps: ['Mage', 'Voleur'] };
const member = (name: string, role: Role, over: Partial<GuildMember> = {}): GuildMember => ({
  name, cls: CLASSES[role][name.length % CLASSES[role].length], race: 'humain', gender: 'm', role, level: 18, loyalty: 60, gs: 150, xp: 0, traits: [],
  online: true, nextToggle: 1e12, dkp: 0, pace: 1, ...over,
});

/** A guild of `n` members (M00…), founded or not, the hero at level 18. */
function guildGame(n: number, founded: boolean, seed = 1, over: Partial<GuildMember> = {}): Game {
  const g = new Game({ content: CONTENT, seed, save: VETERAN });
  Object.assign(g.player.guild, founded ? { founded: true, tier: 3, places: 4 } : {});
  for (let i = 0; i < n; i++) g.player.guild.members.push(member(`M${String(i).padStart(2, '0')}`, i === 0 ? 'tank' : i === 1 ? 'heal' : 'dps', over));
  g.settings.invitePolicy = 'none';
  return g;
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** A former member whose mastery (from the name and the tags) is at most / over the renown rank's ceiling. */
function formerWith(g: Game, admitted: boolean, over: Partial<FormerSave> = {}): FormerSave {
  const ceiling = G.renown.ranks[0].mastery;
  for (let i = 0; ; i++) {
    const name = `Ancien${i}`;
    if ((masteryOf(name, []) <= ceiling) === admitted) {
      const f: FormerSave = { name, cls: 'Mage', role: 'dps', level: 18, traits: [], known: [], left: 5, was: 'trial', ...over };
      g.player.guild.former.unshift(f);
      return f;
    }
  }
}

describe('former members', () => {
  it('a rejected trial is kept, newest first, with what the hero knew; no contact or applicant any more', () => {
    const g = guildGame(3, true, 2, { trial: true });
    g.members[1].traits = ['ninja' as Trait];
    g.members[1].known = ['ninja' as Trait];
    g.members[1].note = 'à surveiller';
    g.members[1].insight = 64;
    g.player.guild.renown = 500;
    g.clock = 12_345;
    addContact(g, { ...newMember(g, g.rng.queue, 'dps', true), name: 'M01' });
    chat(g);
    expect(rejectTrial(g, 'M01')).toBe(true);
    expect(rejectTrial(g, 'M00')).toBe(true);
    expect(g.player.guild.former.map((f) => f.name)).toEqual(['M00', 'M01']);
    expect(g.player.guild.former[1]).toEqual({ name: 'M01', cls: g.player.guild.former[1].cls, role: 'heal', level: 18, traits: ['ninja'], known: ['ninja'], note: 'à surveiller', insight: 64, left: 12_345, was: 'trial' });
    expect(g.player.guild.contacts.some((c) => c.name === 'M01')).toBe(false);
    expect(g.player.guild.renown).toBe(500);
  });

  it('the list holds CONFIG.guild.former.max: the oldest goes', () => {
    const n = G.former.max + 2;
    const g = guildGame(n, true, 3, { trial: true });
    for (let i = 0; i < n; i++) rejectTrial(g, `M${String(i).padStart(2, '0')}`);
    expect(g.player.guild.former).toHaveLength(G.former.max);
    expect(g.player.guild.former[0].name).toBe(`M${String(n - 1).padStart(2, '0')}`);
    expect(g.player.guild.former.some((f) => f.name === 'M00')).toBe(false);
  });

  it('a recruit removed before the charter goes there; an excluded member or one who left on low loyalty does not', () => {
    const g = guildGame(2, false, 4);
    kickMember(g, 'M00');
    expect(g.player.guild.former.map((f) => [f.name, f.was])).toEqual([['M00', 'recruit']]);
    quitGuild(g, g.members[0]);
    expect(g.player.guild.former).toHaveLength(1);
    const f = guildGame(3, true, 4);
    f.player.guild.renown = 500;
    kickMember(f, 'M01');
    expect(f.player.guild.former).toEqual([]);
    expect(f.member('M01')).toBeUndefined();
  });

  it('inviting one asks like a contact: the renown gate first, then the recruit chance; a yes keeps their note and evaluation and takes them out of the list', () => {
    const g = guildGame(2, true, 5);
    const high = formerWith(g, false);
    chat(g);
    expect(inviteContact(g, high.name)).toBe(false);
    expect(g.player.guild.former.find((f) => f.name === high.name)?.why).toBe('renown');
    expect(chat(g)).toContain(`${high.name} décline : ta guilde n’est pas assez renommée.`);
    // A no at the chance.
    const ok = formerWith(g, true, { note: 'bon dps', insight: 70, traits: [], known: [] });
    const spy = vi.spyOn(g.rng.social, 'chance').mockReturnValue(false);
    expect(inviteContact(g, ok.name)).toBe(false);
    expect(g.player.guild.former.find((f) => f.name === ok.name)?.why).toBe('declined');
    expect(chat(g)).toContain(`${ok.name} a décliné ta demande.`);
    // A yes.
    spy.mockReturnValue(true);
    expect(g.dispatch({ type: 'inviteContact', name: ok.name })).toBe(true);
    const m = g.member(ok.name)!;
    expect(m).toMatchObject({ note: 'bon dps', insight: 70, trial: true });
    expect(g.player.guild.former.some((f) => f.name === ok.name)).toBe(false);
    spy.mockRestore();
  });

  it('before the charter they come back as recruits (no trial); a full roster refuses first', () => {
    const g = guildGame(G.tiers[0].size, false, 6);
    const f = formerWith(g, true);
    chat(g);
    expect(inviteContact(g, f.name)).toBe(false);
    expect(chat(g)[0]).toMatch(/complète/);
    g.player.guild.members.pop();
    vi.spyOn(g.rng.social, 'chance').mockReturnValue(true);
    expect(inviteContact(g, f.name)).toBe(true);
    expect(g.member(f.name)?.trial).toBeUndefined();
  });

  it('forgetContact removes a former member; addContact, the applicants and new strangers never bring the name back', () => {
    const g = guildGame(1, true, 7);
    const f = formerWith(g, true);
    expect(addContact(g, { ...newMember(g, g.rng.queue, 'dps', true), name: f.name })).toBe(false);
    // The faction's next name is the former member's: nobody takes it.
    const side = CONTENT.races.find((r) => r.id === g.player.race)!.faction;
    g.player.guild.former[0] = { ...f, name: playerName(CONTENT, g.player.namesMet, side) };
    expect(newMember(g, g.rng.queue, 'dps', true).name).not.toBe(g.player.guild.former[0].name);
    g.player.namesMet = Math.max(0, g.player.namesMet - 1);
    refreshApplicants(g);
    expect(g.player.guild.applicants.some((a) => a.name === g.player.guild.former[0].name)).toBe(false);
    expect(g.dispatch({ type: 'forgetContact', name: g.player.guild.former[0].name })).toBe(true);
    expect(g.player.guild.former).toEqual([]);
    expect(g.dispatch({ type: 'forgetContact', name: 'Nobody' })).toBe(false);
  });
});

describe('the notes and « Masquer hors ligne »', () => {
  it('a note is trimmed and cut to the limit, an empty one deletes it, a former member has one too, an unknown name is refused', () => {
    const g = guildGame(1, true, 8);
    const f = formerWith(g, true);
    chat(g);
    expect(setMemberNote(g, 'M00', '  tank de confiance  ')).toBe(true);
    expect(g.members[0].note).toBe('tank de confiance');
    expect(g.dispatch({ type: 'setMemberNote', name: 'M00', note: 'x'.repeat(G.noteMax + 10) })).toBeFalsy();
    expect(g.members[0].note).toHaveLength(G.noteMax);
    setMemberNote(g, 'M00', '   ');
    expect('note' in g.members[0]).toBe(false);
    expect(setMemberNote(g, f.name, 'revient peut-être')).toBe(true);
    expect(g.player.guild.former[0].note).toBe('revient peut-être');
    expect(setMemberNote(g, 'Nobody', 'x')).toBe(false);
    // No chat line.
    expect(chat(g)).toEqual([]);
    const changes = g.takeChanges();
    expect(changes.has('guild') || changes.has('save')).toBe(true);
  });

  it('setHideOffline sets the setting and flags the save', () => {
    const g = guildGame(0, false, 9);
    expect(g.settings.hideOffline).toBe(false);
    g.takeChanges();
    g.dispatch({ type: 'setHideOffline', on: true });
    expect(g.settings.hideOffline).toBe(true);
    expect(g.takeChanges().has('save')).toBe(true);
    g.dispatch({ type: 'setHideOffline', on: false });
    expect(g.settings.hideOffline).toBe(false);
  });
});

describe('the training from the range', () => {
  const trainee = (insight: number, mastery = 50): { g: Game; m: GuildMember } => {
    const g = guildGame(4, true, 11);
    g.player.gold = 1e9;
    const m = g.members[2];
    m.mastery = mastery;
    m.insight = insight;
    return { g, m };
  };

  it('is allowed from the range (insight 60) and refused under it', () => {
    const a = G.audit;
    for (const insight of [0, a.word, a.range - 1]) {
      const { g, m } = trainee(insight);
      expect(trainBlock(g, m.name), String(insight)).toBe(`Évalue d’abord ${m.name} : il faut au moins une fourchette de sa maîtrise JcE pour choisir son entraînement.`);
    }
    for (const insight of [a.range, 99, 100]) {
      const { g, m } = trainee(insight);
      expect(trainBlock(g, m.name), String(insight)).toBeNull();
    }
  });

  it('while only the range is known the price and the gain are reckoned at the range’s middle, so the true mastery stays hidden', () => {
    const { g, m } = trainee(60, 52);
    const [lo, hi] = masteryRange(m.name, 52);
    expect(reckonedMastery(m)).toBe(Math.round((lo + hi) / 2));
    // As if the hero knew a member of that mastery.
    const twin = { ...m, mastery: reckonedMastery(m), insight: 100 };
    expect(trainPrice(g, m)).toBe(trainPrice(g, twin));
    expect(trainGain(m)).toBe(trainGain(twin));
    // Two members of the same range price the same whatever their true values.
    const other = { ...m, mastery: 52.4 };
    expect(masteryRange(m.name, other.mastery)[0]).toBe(lo);
    expect(trainPrice(g, other)).toBe(trainPrice(g, m));
    // Known: the true value.
    expect(reckonedMastery({ ...m, insight: 100 })).toBe(52);
  });

  it('the return line says the mastery rose without its number at the range; with it once known; the true mastery rises by the gain', () => {
    const { g, m } = trainee(60, 52);
    chat(g);
    expect(trainMember(g, m.name)).toBe(true);
    const gain = m.train!.gain;
    m.train!.left = 1;
    guildStep(g, 20);
    expect(m.train).toBeUndefined();
    expect(m.mastery).toBe(Math.round((52 + gain) * 100) / 100);
    const line = chat(g).find((l) => l.includes('revient de l’entraînement'))!;
    expect(line).toBe(`[Guilde] ${m.name} revient de l’entraînement : sa maîtrise JcE a progressé.`);
    expect(line).not.toMatch(/maîtrise \d|\(\+/);
    // Known: the number.
    const k = trainee(100, 52);
    k.g.player.gold = 1e9;
    chat(k.g);
    trainMember(k.g, k.m.name);
    k.m.train!.left = 1;
    guildStep(k.g, 20);
    expect(chat(k.g).find((l) => l.includes('revient de l’entraînement'))).toMatch(/maîtrise JcE 5\d \(\+/);
  });
});
