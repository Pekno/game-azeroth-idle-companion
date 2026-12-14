import { initCrafts, personCrafts } from '../../../src/sim/artisans.ts';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeRoster, sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { type SaveV4 } from '../../../src/save/schema.ts';
import { addHero, emptyRoster, joinSave, splitSave } from '../../../src/save/roster.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { masteryOf } from '../../../src/sim/mastery.ts';
import { DEFAULTS } from './shared.ts';

/** A save whose guild holds `members` and is not founded: the recruits of the guild-to-be (extra guild fields in `g`). */
const recruits = (members: unknown[], g: Record<string, unknown> = {}): SaveV4 => ({ ...DEFAULTS, guild: { ...DEFAULTS.guild, members, ...g } }) as SaveV4;

describe('the guild’s fields (Phase E, no version bump)', () => {
  it('a new hero has no guild; the recruits of the guild-to-be, the guild’s state and the members’ gear, progress and good traits round-trip', () => {
    expect(DEFAULTS.guild).toMatchObject({ founded: false, tier: 0, places: 1, members: [] });
    expect(DEFAULTS).not.toHaveProperty('friends');
    // (A `gs` in a save is an input only: it is kept for the gear made without any, never written back.)
    const friend = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 12, loyalty: 70, gs: 99, xp: 0.5, traits: ['generous' as const], dkp: 0, pace: 1 };
    const s = sanitizeV4({ ...recruits([friend]), companion: 'Lumifoi' }, DEFAULTS);
    expect(s.guild.members).toEqual([friend]);
    expect(s.guild.founded).toBe(false);
    expect(s.companion).toBe('Lumifoi');
    const back = toSave(createPlayer(CONTENT, s));
    const { gs: _gs, ...kept } = friend;
    // (Their mastery, from their name, is written at the first save, and the tags of theirs the hero has seen: all of them.)
    const probe: { name: string; level: number; crafts?: Record<string, number> } = { name: friend.name, level: friend.level };
    initCrafts(probe);
    const wantCrafts = probe.crafts;
    expect(back.guild.members).toEqual([{ ...kept, gear: expect.any(Object), mastery: expect.any(Number), known: ['generous'], ...(personCrafts(friend.name).length ? { crafts: wantCrafts } : {}) }]);
    expect(Object.keys(back.guild.members[0].gear!).length).toBeGreaterThan(3);
    expect(back.guild).toEqual({ ...s.guild, members: back.guild.members });
    // The second trip keeps the gear as it is.
    expect(toSave(createPlayer(CONTENT, back)).guild.members).toEqual(back.guild.members);
    // A founded guild keeps its tier and places, within their bounds.
    const g = sanitizeV4({ ...DEFAULTS, guild: { name: 'Les Testeurs', founded: true, tier: 9, places: 0, members: [] } }, DEFAULTS);
    expect(g.guild).toMatchObject({ founded: true, tier: CONFIG.guild.tiers.length - 1, places: 1 });
  });
});

describe('the recruits of the guild-to-be (2026-11-15: no friends list any more)', () => {
  it('a legacy `friends` list is dropped, never folded into the guild, and `founded` is the saved flag alone', () => {
    const friend = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 12, loyalty: 70, xp: 0, traits: [], dkp: 0, pace: 1 };
    const s = sanitizeV4({ ...recruits([]), friends: [friend], companion: 'Lumifoi' }, DEFAULTS);
    expect(s).not.toHaveProperty('friends');
    expect(s.guild.members).toEqual([]);
    expect(s.companion).toBeNull();
    // Members without the flag are recruits (not founded); with it, a founded guild.
    expect(sanitizeV4(recruits([friend]), DEFAULTS).guild.founded).toBe(false);
    expect(sanitizeV4(recruits([friend], { founded: true }), DEFAULTS).guild.founded).toBe(true);
    expect(toSave(createPlayer(CONTENT, sanitizeV4(recruits([friend]), DEFAULTS)))).not.toHaveProperty('friends');
  });

  it('the recruits are capped by the roster’s tier like the members: the first tier’s size before the charter', () => {
    expect(CONFIG.guild.tiers[0].size).toBe(10);
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `R${i}`, cls: 'Mage', role: 'dps' as const, level: 12, loyalty: 70, xp: 0, traits: [], dkp: 0, pace: 1 }));
    const s = sanitizeV4(recruits(many), DEFAULTS);
    expect(s.guild.members).toHaveLength(12);
    expect(s.guild).toMatchObject({ founded: false, tier: 1 });
  });
});

describe('what the members won (no version bump)', () => {
  it('round-trips; ids once each (the latest kept), the last CONFIG.loot.gotMax; none is no field', () => {
    const member = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 60, loyalty: 70, gs: 1100, xp: 0, traits: [], dkp: 0, pace: 1 };
    const many = Array.from({ length: CONFIG.loot.gotMax + 5 }, (_, i) => `item:${i}`);
    const s = sanitizeV4(
      {
        ...DEFAULTS,
        guild: { ...DEFAULTS.guild, founded: true, members: [{ ...member, got: many }, { ...member, name: 'Neuf' }, { ...member, name: 'Ami', got: ['item:1', 'item:2', 'item:1', 7, '', 'x'.repeat(50)] }] },
      },
      DEFAULTS,
      CONTENT,
    );
    expect(s.guild.members[2].got).toEqual(['item:2', 'item:1']);
    expect(s.guild.members[0].got).toEqual(many.slice(-CONFIG.loot.gotMax));
    expect('got' in s.guild.members[1]).toBe(false);
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.members[2].got).toEqual(['item:2', 'item:1']);
    expect(back.guild.members[0].got).toHaveLength(CONFIG.loot.gotMax);
    expect('got' in back.guild.members[1]).toBe(false);
  });
});

describe('what the members wear (no version bump)', () => {
  const member = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 40, loyalty: 70, xp: 0, traits: [], dkp: 0, pace: 1 };
  const ids = Object.keys(CONTENT.items);

  it('keeps string ids under the known slots only; none is no field; the score is not written', () => {
    const raw = { ...member, gs: 640, gear: { head: ids[0], chest: ids[1], cape: ids[2], back: 7, wrist: '', feet: 'x'.repeat(50), hands: null } };
    const s = sanitizeV4(recruits([raw, { ...member, name: 'Nu', gear: { weapon: 5 } }, { ...member, name: 'Vide', gear: 'x' }]), DEFAULTS, CONTENT);
    expect(s.guild.members[0].gear).toEqual({ head: ids[0], chest: ids[1] });
    expect(s.guild.members[0].gs).toBe(640);
    expect('gear' in s.guild.members[1]).toBe(false);
    expect('gear' in s.guild.members[2]).toBe(false);
    expect('gs' in s.guild.members[1]).toBe(false);
    const back = toSave(createPlayer(CONTENT, s));
    expect('gs' in back.guild.members[0]).toBe(false);
  });

  it('hydration drops the ids the content lacks; one left with none gets gear made at the share its saved score stands for', () => {
    const real = Object.entries(CONTENT.items).find(([, it]) => it.slot === 'head' && it.use.includes('Prêtre') && it.level <= 40)![0];
    const s = sanitizeV4(recruits([{ ...member, gear: { head: real, chest: 'item:99999999' } }, { ...member, name: 'Pauvre', gs: 20 }, { ...member, name: 'Riche', gs: 700 }]), DEFAULTS, CONTENT);
    const p = createPlayer(CONTENT, s);
    const [a, poor, rich] = p.guild.members;
    expect(a.gear).toEqual({ head: real });
    expect(a.gs).toBeGreaterThan(0);
    // Made gear differs with the score: the poor one wears less than the rich one, and both have a body.
    expect(Object.keys(poor.gear!).length).toBeGreaterThan(3);
    expect(rich.gs).toBeGreaterThan(poor.gs);
  });
});

describe('mastery, tags seen, trainings, renown, contacts and applicants in the save (no version bump)', () => {
  const member = (name: string, over: Record<string, unknown> = {}) => ({ name, cls: 'Guerrier', role: 'tank' as const, level: 20, loyalty: 50, xp: 0, traits: ['pro', 'steady'], dkp: 0, pace: 1, ...over });
  const contact = (name: string, over: Record<string, unknown> = {}) => ({ name, cls: 'Mage', role: 'dps', level: 30, traits: ['noob', 'toxic'], known: ['noob'], ...over });
  const guilded = (members: unknown[], g: Record<string, unknown> = {}): unknown => ({ ...DEFAULTS, guild: { ...DEFAULTS.guild, founded: true, members, ...g } });

  it('round-trip: the hero’s mastery, a member’s mastery, tags seen and training, the guild’s renown, contacts and applicants', () => {
    const raw = guilded(
      [member('Ferblanc', { mastery: 63.25, known: ['pro'], train: { left: 600_000, gain: 3.5 } })],
      {
        renown: 450,
        contacts: [contact('Alpha', { aff: 42.5, bosses: 7, why: 'renown' }), contact('Beta')],
        applicants: [contact('Gamma', { why: 'declined' })],
        applicantsIn: 1_234_000,
      },
    );
    const s = sanitizeV4({ ...(raw as object), mastery: 71.5 }, DEFAULTS, CONTENT);
    expect(s.mastery).toBe(71.5);
    expect(s.guild.members[0]).toMatchObject({ mastery: 63.25, known: ['pro'], train: { left: 600_000, gain: 3.5 } });
    expect(s.guild).toMatchObject({ renown: 450, applicantsIn: 1_234_000 });
    expect(s.guild.contacts.map((c) => c.name)).toEqual(['Alpha', 'Beta']);
    expect(s.guild.contacts[0]).toEqual({ name: 'Alpha', cls: 'Mage', role: 'dps', level: 30, traits: ['noob', 'toxic'], known: ['noob'], aff: 42.5, bosses: 7, why: 'renown' });
    expect(s.guild.contacts[1]).not.toHaveProperty('aff');
    expect(s.guild.applicants[0].why).toBe('declined');
    // The runtime player and back: the same fields, written as copies.
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    expect(g.player.mastery).toBe(71.5);
    const saved = toSave(g.player);
    expect(saved).toMatchObject({ mastery: 71.5, guild: { renown: 450, applicantsIn: 1_234_000, contacts: s.guild.contacts, applicants: s.guild.applicants } });
    expect(saved.guild.members[0]).toMatchObject({ mastery: 63.25, known: ['pro'], train: { left: 600_000, gain: 3.5 } });
    expect(saved.guild.contacts[0]).not.toBe(g.player.guild.contacts[0]);
    expect(sanitizeV4(JSON.parse(JSON.stringify(saved)), DEFAULTS, CONTENT)).toEqual(saved);
  });

  it('a member’s sulk round-trips, and junk is coerced', () => {
    const s = sanitizeV4(guilded([member('Ferblanc', { sulk: 300_000 })]) as object, DEFAULTS, CONTENT);
    expect(s.guild.members[0].sulk).toBe(300_000);
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    expect(toSave(g.player).guild.members[0].sulk).toBe(300_000);
    for (const bad of [0, -5, 'x', CONFIG.guild.roadSulkMs + 1]) {
      expect(sanitizeV4(guilded([member('Ferblanc', { sulk: bad })]) as object, DEFAULTS, CONTENT).guild.members[0]).not.toHaveProperty('sulk');
    }
    expect(sanitizeV4(guilded([member('Ferblanc', { sulk: 600_000.4 })]) as object, DEFAULTS, CONTENT).guild.members[0].sulk).toBe(600_000);
  });

  it('a v4 save without any of them loads with the defaults', () => {
    const old = JSON.parse(JSON.stringify(guilded([member('Ferblanc')])));
    delete old.mastery;
    const s = sanitizeV4(old, DEFAULTS, CONTENT);
    expect(s.mastery).toBe(CONFIG.mastery.start);
    expect(s.guild).toMatchObject({ renown: 0, contacts: [], applicants: [], applicantsIn: 0 });
    expect(s.guild.members[0]).not.toHaveProperty('mastery');
    expect(s.guild.members[0]).not.toHaveProperty('known');
    expect(s.guild.members[0]).not.toHaveProperty('train');
    expect(DEFAULTS).toMatchObject({ mastery: CONFIG.mastery.start, guild: { renown: 0, contacts: [], applicants: [], applicantsIn: 0 } });
  });

  it('a member’s missing mastery is derived at hydration (their name and tags), all their tags are known, and the next save writes both', () => {
    const s = sanitizeV4(guilded([member('Ferblanc'), member('Ami', { traits: [] })]), DEFAULTS, CONTENT);
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    const m = g.player.guild.members[0];
    expect(m.mastery).toBe(masteryOf('Ferblanc', ['pro', 'steady']));
    expect(m.known).toEqual(['pro', 'steady']);
    expect(g.player.guild.members[1].mastery).toBe(masteryOf('Ami', []));
    const saved = toSave(g.player);
    expect(saved.guild.members[0]).toMatchObject({ mastery: m.mastery, known: ['pro', 'steady'] });
    // No tag, none seen: nothing to write for `known`.
    expect(saved.guild.members[1]).not.toHaveProperty('known');
    expect(saved.guild.members[1].mastery).toBe(masteryOf('Ami', []));
  });

  it('coerces junk: mastery 0..100 in two decimals (junk: the start; the member’s: absent), known a unique subset of the traits, a training of whole ms 1..8 h and 0..10 points', () => {
    const s = sanitizeV4({ ...(guilded([
      member('A', { mastery: 'x', known: ['pro', 'pro', 'ninja', 'carry', 7], train: { left: 600_000.4, gain: 99 } }),
      member('B', { mastery: 150.456, known: 'pro', train: { left: 0, gain: 2 } }),
      member('C', { mastery: -4, known: [], train: { left: 9 * 3_600_000, gain: 2 } }),
      member('D', { mastery: 33.339, train: { left: 'soon', gain: 2 } }),
    ]) as object), mastery: NaN }, DEFAULTS, CONTENT);
    expect(s.mastery).toBe(CONFIG.mastery.start);
    const [a, b, c, d] = s.guild.members;
    expect(a).not.toHaveProperty('mastery');
    expect(a.known).toEqual(['pro']);
    expect(a.train).toEqual({ left: 600_000, gain: 10 });
    expect(b.mastery).toBe(100);
    expect(b).not.toHaveProperty('known');
    expect(b).not.toHaveProperty('train');
    expect(c.mastery).toBe(0);
    expect(c.known).toEqual([]);
    expect(c).not.toHaveProperty('train');
    expect(d.mastery).toBe(33.34);
    expect(d).not.toHaveProperty('train');
    // An empty list of tags seen survives a save of a member who has tags (it says none seen, not all).
    const g = new Game({ content: CONTENT, seed: 1, save: s });
    expect(toSave(g.player).guild.members[2].known).toEqual([]);
  });

  it('coerces the guild’s: a renown 0..max to the hundredth, contacts and applicants capped, unique, shaped, none a member', () => {
    const many = Array.from({ length: CONFIG.guild.contacts.max + 8 }, (_, i) => contact(`Contact${i}`));
    const s = sanitizeV4(guilded(
      [member('Ferblanc'), member('Ami', { traits: [] })],
      {
        renown: 1e9,
        contacts: [
          contact('Ferblanc'), contact('Ami'), contact('Dup'), contact('Dup'), contact(''), contact('x'.repeat(25)), contact('Lvl', { level: 999, role: 'zzz' }),
          contact('Tags', { traits: ['noob', 'noob', 'bogus', 5, 'pro'], known: ['pro', 'toxic', 'noob', 'noob'], aff: 500, bosses: 99_999.6, why: 'else' }),
          contact('Aff', { aff: -5, bosses: -3 }), 'junk', null, { name: 'NoClass' },
        ],
        applicants: many,
        applicantsIn: 1e12,
      },
    ), DEFAULTS, CONTENT);
    expect(s.guild.renown).toBe(CONFIG.guild.renown.max);
    expect(s.guild.contacts.map((c) => c.name)).toEqual(['Dup', 'Lvl', 'Tags', 'Aff']);
    expect(s.guild.contacts[1]).toMatchObject({ level: CONFIG.levels.max, role: 'dps' });
    expect(s.guild.contacts[2]).toEqual({ name: 'Tags', cls: 'Mage', role: 'dps', level: 30, traits: ['noob', 'pro'], known: ['pro', 'noob'], aff: 100, bosses: 9999 });
    expect(s.guild.contacts[3]).toMatchObject({ aff: 0, bosses: 0 });
    expect(s.guild.applicants).toHaveLength(CONFIG.guild.applicants.max);
    expect(s.guild.applicantsIn).toBe(CONFIG.guild.applicants.everyMs);
    expect(sanitizeV4(guilded([], { contacts: many }), DEFAULTS, CONTENT).guild.contacts).toHaveLength(CONFIG.guild.contacts.max);
    const rn = (renown: unknown) => sanitizeV4(guilded([], { renown }), DEFAULTS, CONTENT).guild.renown;
    expect(rn(102.756)).toBe(102.76);
    expect(rn(200)).toBe(200);
    expect(rn(Number.NaN)).toBe(0);
    expect(rn(-3)).toBe(0);
    expect(rn(CONFIG.guild.renown.max + 50)).toBe(CONFIG.guild.renown.max);
    expect(sanitizeV4(guilded([], { renown: -5.5, applicantsIn: 'x', contacts: 'x', applicants: {} }), DEFAULTS, CONTENT).guild).toMatchObject({ renown: 0, applicantsIn: 0, contacts: [], applicants: [] });
  });

  it('the roster’s sides carry the guild’s renown, contacts and applicants: heroes of one faction share them, the other faction has its own', () => {
    const withGuild = (name: string, race: string, g: Record<string, unknown>): SaveV4 => ({ ...DEFAULTS, name, race, guild: { ...DEFAULTS.guild, ...g } } as SaveV4);
    let roster = addHero(emptyRoster(), withGuild('Premier', 'humain', { renown: 120, contacts: [contact('Alpha')], applicants: [contact('Gamma')], applicantsIn: 5000 }), 'a', CONTENT);
    roster = addHero(roster, withGuild('Second', 'gnome', {}), 'b', CONTENT);
    roster = addHero(roster, { ...DEFAULTS, name: 'Orque', race: 'orc' }, 'c', CONTENT);
    const second = joinSave(roster, 'b', CONTENT);
    expect(second.guild).toMatchObject({ renown: 120, applicantsIn: 5000 });
    expect(second.guild.contacts.map((c) => c.name)).toEqual(['Alpha']);
    expect(second.guild.applicants.map((c) => c.name)).toEqual(['Gamma']);
    expect(joinSave(roster, 'c', CONTENT).guild).toMatchObject({ renown: 0, contacts: [], applicants: [], applicantsIn: 0 });
    // What the second hero does to them is the first hero's too, and the sides share no array.
    const grown = splitSave(roster, 'b', { ...second, guild: { ...second.guild, renown: 200, contacts: [...second.guild.contacts, contact('Beta') as never] } }, CONTENT);
    expect(joinSave(grown, 'a', CONTENT).guild.contacts.map((c) => c.name)).toEqual(['Alpha', 'Beta']);
    expect(joinSave(grown, 'a', CONTENT).guild.renown).toBe(200);
    expect(joinSave(grown, 'c', CONTENT).guild.contacts).toEqual([]);
    expect(grown.sides.alliance!.guild.contacts[0]).not.toBe(roster.sides.alliance!.guild.contacts[0]);
    // A roster through the sanitizer keeps them.
    const back = sanitizeRoster(JSON.parse(JSON.stringify(grown)), CONTENT);
    expect(back.sides.alliance!.guild).toMatchObject({ renown: 200, applicantsIn: 5000 });
    expect(back.sides.alliance!.guild.contacts.map((c) => c.name)).toEqual(['Alpha', 'Beta']);
  });
});

describe('what the game remembers of a member and a contact (no version bump)', () => {
  const friend = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 12, loyalty: 70, xp: 0.5, traits: [] as never[], dkp: 0, pace: 1 };
  const contact = { name: 'Passant', cls: 'Mage', role: 'dps' as const, level: 20, traits: [] as never[], known: [] as never[] };
  const memory = { since: 1_700_000_000_000, runs: 4, raids: 2, bosses: 9, trained: 1 };
  const met = { how: 'dungeon' as const, where: 'Les Mortemines', at: 1_700_000_000_000 };

  it('round-trips the counts, the last meeting and the times', () => {
    const s = sanitizeV4(recruits([{ ...friend, ...memory }], { contacts: [{ ...contact, met, times: 3 }] }), DEFAULTS);
    expect(s.guild.members[0]).toMatchObject(memory);
    expect(s.guild.contacts[0]).toMatchObject({ met, times: 3 });
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.members[0]).toMatchObject(memory);
    expect(back.guild.contacts[0]).toMatchObject({ met, times: 3 });
  });

  it('drops a malformed meeting and coerces a bad count', () => {
    const bad = { how: 'tavern', where: 'x', at: 1 };
    const s = sanitizeV4(recruits([{ ...friend, runs: -3.4, raids: 'x', bosses: 7.6 }], { contacts: [{ ...contact, met: bad, times: 'y' }] }), DEFAULTS);
    expect(s.guild.members[0].runs).toBe(0);
    expect(s.guild.members[0].raids).toBeUndefined();
    expect(s.guild.members[0].bosses).toBe(8);
    expect(s.guild.contacts[0].met).toBeUndefined();
    expect(s.guild.contacts[0].times).toBeUndefined();
    expect(sanitizeV4({ ...DEFAULTS, guild: { ...DEFAULTS.guild, contacts: [{ ...contact, met: { how: 'raid', where: '', at: 1 } }] } }, DEFAULTS).guild.contacts[0].met).toBeUndefined();
  });

  it('an old save without them loads as before', () => {
    const s = sanitizeV4(recruits([friend], { contacts: [contact] }), DEFAULTS);
    for (const k of ['since', 'runs', 'raids', 'bosses', 'trained'] as const) expect(s.guild.members[0][k]).toBeUndefined();
    expect(s.guild.contacts[0].met).toBeUndefined();
    expect(s.guild.contacts[0].times).toBeUndefined();
  });
});

describe('the trial, the evaluation and the exclusions’ heat in the save (2026-11-07, no version bump)', () => {
  const base = { name: 'Bouclidur', cls: 'Guerrier', role: 'tank' as const, level: 18, loyalty: 60, xp: 0, traits: [], dkp: 0, pace: 1 };
  const guildOf = (members: unknown[], extra: Record<string, unknown> = {}) =>
    sanitizeV4({ ...DEFAULTS, guild: { ...DEFAULTS.guild, founded: true, members, ...extra } }, DEFAULTS).guild;

  it('keeps trial and audit when true and insight in 0..100; drops anything else', () => {
    const g = guildOf([
      { ...base, name: 'A', trial: true, audit: true, insight: 41.256 },
      { ...base, name: 'B', trial: false, audit: 'yes', insight: 0 },
      { ...base, name: 'C', trial: 1, insight: 250 },
      { ...base, name: 'D', insight: -3 },
      { ...base, name: 'E', insight: Number.NaN },
      { ...base, name: 'F', insight: '40' },
    ]);
    const by = (n: string) => g.members.find((m) => m.name === n)!;
    expect(by('A')).toMatchObject({ trial: true, audit: true, insight: 41.26 });
    for (const n of ['B', 'D', 'E', 'F']) {
      expect(by(n).trial).toBeUndefined();
      expect(by(n).audit).toBeUndefined();
      expect(by(n).insight).toBeUndefined();
    }
    expect(by('C').trial).toBeUndefined();
    expect(by('C').insight).toBe(100);
  });

  it('keeps kickHeat when a finite number above 0; absent otherwise', () => {
    expect(guildOf([], { kickHeat: 2.5 }).kickHeat).toBe(2.5);
    for (const bad of [0, -1, Number.NaN, 'hot', null]) expect(guildOf([], { kickHeat: bad }).kickHeat).toBeUndefined();
  });

  it('round-trips through the player and back', () => {
    const s = sanitizeV4({ ...DEFAULTS, guild: { ...DEFAULTS.guild, founded: true, kickHeat: 1.5, members: [{ ...base, trial: true, audit: true, insight: 12.5 }] } }, DEFAULTS);
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.kickHeat).toBe(1.5);
    expect(back.guild.members[0]).toMatchObject({ trial: true, audit: true, insight: 12.5 });
  });
});

describe('the former members and the notes (2026-11-15, no version bump)', () => {
  const member = { name: 'Lumifoi', cls: 'Prêtre', role: 'heal' as const, level: 12, loyalty: 70, xp: 0, traits: [], dkp: 0, pace: 1 };
  const former = (name: string, over: object = {}) => ({ name, cls: 'Mage', role: 'dps' as const, level: 14, traits: ['ninja'], known: ['ninja'], left: 5000, was: 'trial' as const, ...over });

  it('a member’s note round-trips, trimmed and cut to the limit; an empty or non-text one is no field', () => {
    const long = 'x'.repeat(CONFIG.guild.noteMax + 9);
    const s = sanitizeV4(recruits([{ ...member, note: '  bon heal  ' }, { ...member, name: 'B', note: long }, { ...member, name: 'C', note: '   ' }, { ...member, name: 'D', note: 7 }]), DEFAULTS);
    expect(s.guild.members[0].note).toBe('bon heal');
    expect(s.guild.members[1].note).toBe('x'.repeat(CONFIG.guild.noteMax));
    expect('note' in s.guild.members[2]).toBe(false);
    expect('note' in s.guild.members[3]).toBe(false);
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.members[0].note).toBe('bon heal');
    expect('note' in back.guild.members[2]).toBe(false);
    expect(createPlayer(CONTENT, s).guild.members[0].note).toBe('bon heal');
  });

  it('the former members round-trip, newest first, with their note, insight, when and how they left', () => {
    const f = [former('Alpha', { note: ' pas fiable ', insight: 64.123, met: { how: 'dungeon', where: 'Les Mortemines', at: 9 }, times: 2 }), former('Beta', { was: 'recruit' })];
    const s = sanitizeV4(recruits([member], { former: f }), DEFAULTS);
    expect(s.guild.former).toEqual([
      { ...f[0], note: 'pas fiable', insight: 64.12 },
      f[1],
    ]);
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.former).toEqual(s.guild.former);
    expect(sanitizeV4(JSON.parse(JSON.stringify(back)), DEFAULTS).guild.former).toEqual(s.guild.former);
    // A save without them has none.
    expect(sanitizeV4(recruits([member]), DEFAULTS).guild.former).toEqual([]);
    expect(DEFAULTS.guild.former).toEqual([]);
  });

  it('bad values: not an array, malformed rows, a bad `was`, duplicates, a member’s name, more than the limit', () => {
    for (const junk of [undefined, null, 'x', 3, {}]) expect(sanitizeV4(recruits([], { former: junk }), DEFAULTS).guild.former, String(junk)).toEqual([]);
    const rows = [
      former('Ok'), former('Ok', { level: 40 }), former('Lumifoi'), { name: '', cls: 'Mage' }, 'x', former('Sans', { was: 'kicked' }), former('Neg', { left: -5, insight: 250 }),
      former('Vide', { note: '' }), former('Long', { note: 'y'.repeat(60) }),
    ];
    const s = sanitizeV4(recruits([member], { former: rows }), DEFAULTS).guild.former!;
    expect(s.map((x) => x.name)).toEqual(['Ok', 'Neg', 'Vide', 'Long']);
    expect(s[0].level).toBe(14);
    expect(s[1]).toMatchObject({ left: 0, insight: 100 });
    expect('note' in s[2]).toBe(false);
    expect(s[3].note).toHaveLength(CONFIG.guild.noteMax);
    const many = Array.from({ length: CONFIG.guild.former.max + 4 }, (_, i) => former(`F${i}`));
    expect(sanitizeV4(recruits([], { former: many }), DEFAULTS).guild.former).toHaveLength(CONFIG.guild.former.max);
  });

  it('a contact or an applicant never holds a former member’s name', () => {
    const contact = (name: string) => ({ name, cls: 'Mage', role: 'dps' as const, level: 14, traits: [], known: [] });
    const s = sanitizeV4(recruits([], { former: [former('Alpha')], contacts: [contact('Alpha'), contact('Gamma')], applicants: [contact('Alpha'), contact('Delta')] }), DEFAULTS);
    expect(s.guild.contacts.map((c) => c.name)).toEqual(['Gamma']);
    expect(s.guild.applicants.map((c) => c.name)).toEqual(['Delta']);
  });

  it('the roster keeps each side’s former members apart', () => {
    const s = sanitizeV4(recruits([], { former: [former('Alpha')] }), DEFAULTS);
    const roster = splitSave(emptyRoster(), 'h1', s, CONTENT);
    const side = Object.values(roster.sides)[0]!;
    expect(side.guild.former).toEqual(s.guild.former);
    expect(joinSave(roster, 'h1', CONTENT).guild.former).toEqual(s.guild.former);
    expect(Object.values(sanitizeRoster(JSON.parse(JSON.stringify(roster)), CONTENT).sides)[0]?.guild.former).toEqual(s.guild.former);
  });
});

describe('the JcJ Maîtrise in the save (issue #238, no version bump)', () => {
  const member = (name: string, over: Record<string, unknown> = {}) => ({ name, cls: 'Guerrier', role: 'tank' as const, level: 20, loyalty: 50, xp: 0, traits: ['pro'], dkp: 0, pace: 1, ...over });
  const guilded = (members: unknown[], g: Record<string, unknown> = {}): unknown => ({ ...DEFAULTS, guild: { ...DEFAULTS.guild, founded: true, members, ...g } });

  it('the hero’s round-trips; missing or junk is the start', () => {
    const s = sanitizeV4({ ...DEFAULTS, pvpMastery: 71.456 }, DEFAULTS, CONTENT);
    expect(s.pvpMastery).toBe(71.456);
    expect(sanitizeV4({ ...DEFAULTS, pvpMastery: 'x' }, DEFAULTS, CONTENT).pvpMastery).toBe(CONFIG.mastery.start);
    expect(sanitizeV4({ ...DEFAULTS, pvpMastery: undefined }, DEFAULTS, CONTENT).pvpMastery).toBe(CONFIG.mastery.start);
    expect(sanitizeV4({ ...DEFAULTS, pvpMastery: 400 }, DEFAULTS, CONTENT).pvpMastery).toBe(100);
    expect(toSave(createPlayer(CONTENT, s)).pvpMastery).toBe(71.456);
  });

  it('a hero and a member at 97.6 still gain a road fight\'s tiny step after a reload', () => {
    const s = sanitizeV4({ ...DEFAULTS, pvpMastery: 97.6048 }, DEFAULTS, CONTENT);
    expect(s.pvpMastery).toBe(97.6048);
    const m = sanitizeV4({ ...DEFAULTS, guild: { ...DEFAULTS.guild, members: [member('A', { pvpMastery: 97.6048 })] } }, DEFAULTS, CONTENT);
    expect(m.guild.members[0].pvpMastery).toBe(97.6048);
  });

  it('a member’s pvpMastery, insightPvp and training kind round-trip; junk is coerced and a missing one stays absent', () => {
    const raw = guilded([
      member('A', { pvpMastery: 44.5, insightPvp: 33.333, train: { left: 600_000, gain: 3, kind: 'pvp' } }),
      member('B', { pvpMastery: 'x', insightPvp: -3, train: { left: 600_000, gain: 3, kind: 'pve' } }),
      member('C', { pvpMastery: 150, insightPvp: 999 }),
      member('D'),
    ]);
    const s = sanitizeV4(raw, DEFAULTS, CONTENT);
    const [a, b, c, d] = s.guild.members;
    expect(a).toMatchObject({ pvpMastery: 44.5, insightPvp: 33.33, train: { left: 600_000, gain: 3, kind: 'pvp' } });
    expect(b).not.toHaveProperty('pvpMastery');
    expect(b).not.toHaveProperty('insightPvp');
    expect(b.train).toEqual({ left: 600_000, gain: 3 });
    expect(c).toMatchObject({ pvpMastery: 100, insightPvp: 100 });
    expect(d).not.toHaveProperty('pvpMastery');
    const back = toSave(createPlayer(CONTENT, s));
    expect(back.guild.members[0]).toMatchObject({ pvpMastery: 44.5, insightPvp: 33.33, train: { kind: 'pvp' } });
    expect(back.guild.members[3]).not.toHaveProperty('pvpMastery');
    expect(toSave(createPlayer(CONTENT, back)).guild.members).toEqual(back.guild.members);
  });

  it('a former member’s insightPvp round-trips and is coerced', () => {
    const former = (name: string, insightPvp: unknown) => ({ name, cls: 'Mage', role: 'dps', level: 30, traits: ['noob'], known: ['noob'], insightPvp, left: 5, was: 'trial' });
    const s = sanitizeV4(guilded([], { former: [former('Aa', 42.126), former('Bb', 'x'), former('Cc', 500)] }), DEFAULTS, CONTENT);
    const [a, b, c] = s.guild.former!;
    expect(a.insightPvp).toBe(42.13);
    expect(b).not.toHaveProperty('insightPvp');
    expect(c.insightPvp).toBe(100);
    expect(toSave(createPlayer(CONTENT, s)).guild.former).toEqual(s.guild.former);
  });
});
